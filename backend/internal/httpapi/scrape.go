package httpapi

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/DanLang1/ustat-api/internal/roster"
)

const (
	scrapeRequestsPerWindow = 60
	scrapeRateLimitWindow   = time.Minute
	maxTargetURLLength      = 2048
)

type RosterScraper interface {
	Scrape(ctx context.Context, targetURL string) (roster.Result, error)
}

type scrapeErrorResponse struct {
	Detail scrapeErrorDetail `json:"detail"`
}

type scrapeErrorDetail struct {
	ErrorCode      string `json:"error_code"`
	Message        string `json:"message"`
	UpstreamStatus int    `json:"upstream_status,omitempty"`
}

type scrapeError struct {
	status         int
	code           string
	message        string
	upstreamStatus int
}

var (
	errMissingURL          = scrapeError{http.StatusBadRequest, "MISSING_URL", "URL parameter is required", 0}
	errInvalidFormat       = scrapeError{http.StatusBadRequest, "INVALID_FORMAT", "format must be one of: full, first, last", 0}
	errInvalidURLScheme    = scrapeError{http.StatusBadRequest, "INVALID_URL_SCHEME", "Only HTTPS URLs are allowed", 0}
	errInvalidURLHost      = scrapeError{http.StatusBadRequest, "INVALID_URL_HOST", "URL host must be " + roster.AllowedHost, 0}
	errURLTooLong          = scrapeError{http.StatusBadRequest, "URL_TOO_LONG", fmt.Sprintf("URL exceeds max length of %d", maxTargetURLLength), 0}
	errRateLimitExceeded   = scrapeError{http.StatusTooManyRequests, "RATE_LIMIT_EXCEEDED", "Rate limit exceeded. Please retry later.", 0}
	errUpstreamTimeout     = scrapeError{http.StatusGatewayTimeout, "USAU_TIMEOUT", "USA Ultimate did not respond in time.", 0}
	errRosterUnavailable   = scrapeError{http.StatusNotFound, "USAU_ROSTER_UNAVAILABLE", "No roster found - link may be invalid or team has no players", 0}
	allowedScrapeQueryKeys = []string{"url", "format"}
)

func unsupportedQueryParameter(keys []string) scrapeError {
	return scrapeError{
		http.StatusBadRequest, "UNSUPPORTED_QUERY_PARAMETER",
		"Unsupported query parameter(s): " + strings.Join(keys, ", "), 0,
	}
}

func upstreamError(upstreamStatus int) scrapeError {
	return scrapeError{
		http.StatusBadGateway, "USAU_UPSTREAM_ERROR", "USA Ultimate returned an upstream error.", upstreamStatus,
	}
}

func (s *Server) handleScrape(w http.ResponseWriter, r *http.Request) {
	quota := s.scrapeLimiter.take(clientKey(r))
	setRateLimitHeaders(w, quota)
	if !quota.allowed {
		w.Header().Set("Retry-After", strconv.Itoa(resetSeconds(quota)))
		s.writeScrapeError(w, errRateLimitExceeded)
		return
	}

	targetURL, format, requestErr := readScrapeQuery(r)
	if requestErr != nil {
		s.writeScrapeError(w, *requestErr)
		return
	}

	result, err := s.roster.Scrape(r.Context(), targetURL)
	if err != nil {
		s.writeScrapeError(w, s.scrapeFailure(targetURL, err))
		return
	}
	s.log.Info("roster scraped", "url", targetURL, "format", format, "players", len(result.Players))
	writeJSON(w, http.StatusOK, roster.BuildResponse(result, format))
}

func readScrapeQuery(r *http.Request) (string, roster.NameFormat, *scrapeError) {
	query := r.URL.Query()
	var unsupported []string
	for key := range query {
		if !slices.Contains(allowedScrapeQueryKeys, key) {
			unsupported = append(unsupported, key)
		}
	}
	if len(unsupported) > 0 {
		slices.Sort(unsupported)
		requestErr := unsupportedQueryParameter(unsupported)
		return "", "", &requestErr
	}

	targetURL := query.Get("url")
	if targetURL == "" {
		return "", "", &errMissingURL
	}
	if utf8.RuneCountInString(targetURL) > maxTargetURLLength {
		return "", "", &errURLTooLong
	}

	format := roster.FormatFull
	if query.Has("format") {
		parsed, isValid := roster.ParseNameFormat(query.Get("format"))
		if !isValid {
			return "", "", &errInvalidFormat
		}
		format = parsed
	}

	return targetURL, format, nil
}

func (s *Server) scrapeFailure(targetURL string, err error) scrapeError {
	if fetchErr, isFetchErr := errors.AsType[*roster.FetchError](err); isFetchErr {
		s.log.Warn("roster fetch failed", "url", targetURL, "error", err)
		return upstreamError(fetchErr.StatusCode)
	}
	switch {
	case errors.Is(err, roster.ErrNotHTTPS):
		return errInvalidURLScheme
	case errors.Is(err, roster.ErrHostNotAllowed):
		return errInvalidURLHost
	case errors.Is(err, roster.ErrTimeout):
		s.log.Warn("roster fetch timed out", "url", targetURL)
		return errUpstreamTimeout
	case errors.Is(err, roster.ErrRosterNotFound):
		s.log.Info("roster not found", "url", targetURL)
		return errRosterUnavailable
	default:
		s.log.Error("roster scrape failed", "url", targetURL, "error", err)
		return upstreamError(0)
	}
}

func (s *Server) writeScrapeError(w http.ResponseWriter, scrapeErr scrapeError) {
	writeJSON(w, scrapeErr.status, scrapeErrorResponse{Detail: scrapeErrorDetail{
		ErrorCode:      scrapeErr.code,
		Message:        scrapeErr.message,
		UpstreamStatus: scrapeErr.upstreamStatus,
	}})
}

func setRateLimitHeaders(w http.ResponseWriter, quota quota) {
	w.Header().Set("X-RateLimit-Limit", strconv.Itoa(quota.limit))
	w.Header().Set("X-RateLimit-Remaining", strconv.Itoa(quota.remaining))
	w.Header().Set("X-RateLimit-Reset", strconv.Itoa(resetSeconds(quota)))
}

func resetSeconds(quota quota) int {
	return max(1, int(quota.resetIn/time.Second))
}
