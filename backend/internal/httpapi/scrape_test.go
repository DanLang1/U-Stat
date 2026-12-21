package httpapi

import (
	"context"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/DanLang1/ustat-api/internal/roster"
)

const testRosterURL = "https://play.usaultimate.org/teams/events/Eventteam/" +
	"?TeamId=dQ7%2BOtwyGnEFjV8yjT70TgMN%2FEBfSxnQX1O9DC6WIiA%3D"

type fakeScraper struct {
	result roster.Result
	err    error
}

func (f *fakeScraper) Scrape(context.Context, string) (roster.Result, error) {
	return f.result, f.err
}

type scrapeRequest struct {
	query    url.Values
	clientIP string
}

func scrapeOf(query url.Values) scrapeRequest {
	return scrapeRequest{query: query}
}

func getScrape(t *testing.T, routes http.Handler, req scrapeRequest) *httptest.ResponseRecorder {
	t.Helper()
	request := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/scrape?"+req.query.Encode(), nil)
	if req.clientIP != "" {
		request.Header.Set("X-Forwarded-For", req.clientIP)
	}
	response := httptest.NewRecorder()
	routes.ServeHTTP(response, request)
	return response
}

func TestScrapeErrors(t *testing.T) {
	for name, tc := range map[string]struct {
		scraper            *fakeScraper
		request            scrapeRequest
		wantStatus         int
		wantCode           string
		wantMessage        string
		wantUpstreamStatus int
	}{
		"missing url": {
			&fakeScraper{}, scrapeOf(url.Values{}),
			http.StatusBadRequest, "MISSING_URL", "URL parameter is required", 0,
		},
		"unknown query parameters": {
			&fakeScraper{}, scrapeOf(url.Values{"url": {testRosterURL}, "zeta": {"1"}, "alpha": {""}}),
			http.StatusBadRequest, "UNSUPPORTED_QUERY_PARAMETER", "Unsupported query parameter(s): alpha, zeta", 0,
		},
		"invalid format": {
			&fakeScraper{}, scrapeOf(url.Values{"url": {testRosterURL}, "format": {"asdfjasfd"}}),
			http.StatusBadRequest, "INVALID_FORMAT", "format must be one of: full, first, last", 0,
		},
		"empty format": {
			&fakeScraper{}, scrapeOf(url.Values{"url": {testRosterURL}, "format": {""}}),
			http.StatusBadRequest, "INVALID_FORMAT", "format must be one of: full, first, last", 0,
		},
		"url too long": {
			&fakeScraper{}, scrapeOf(url.Values{"url": {testRosterURL + "&x=" + strings.Repeat("a", maxTargetURLLength)}}),
			http.StatusBadRequest, "URL_TOO_LONG", "URL exceeds max length of 2048", 0,
		},
		"http url": {
			&fakeScraper{err: roster.ErrNotHTTPS}, scrapeOf(url.Values{"url": {"http://play.usaultimate.org/teams/events/Eventteam/?TeamId=abc"}}),
			http.StatusBadRequest, "INVALID_URL_SCHEME", "Only HTTPS URLs are allowed", 0,
		},
		"other host": {
			&fakeScraper{err: roster.ErrHostNotAllowed}, scrapeOf(url.Values{"url": {"https://example.com/teams/events/Eventteam/?TeamId=abc"}}),
			http.StatusBadRequest, "INVALID_URL_HOST", "URL host must be play.usaultimate.org", 0,
		},
		"upstream timeout": {
			&fakeScraper{err: roster.ErrTimeout}, scrapeOf(url.Values{"url": {testRosterURL}}),
			http.StatusGatewayTimeout, "USAU_TIMEOUT", "USA Ultimate did not respond in time.", 0,
		},
		"upstream HTTP error": {
			&fakeScraper{err: &roster.FetchError{StatusCode: http.StatusServiceUnavailable}},
			scrapeOf(url.Values{"url": {testRosterURL}}),
			http.StatusBadGateway, "USAU_UPSTREAM_ERROR", "USA Ultimate returned an upstream error.", 503,
		},
		"redirect to another host": {
			&fakeScraper{err: &roster.FetchError{Err: roster.ErrHostNotAllowed}},
			scrapeOf(url.Values{"url": {testRosterURL}}),
			http.StatusBadGateway, "USAU_UPSTREAM_ERROR", "USA Ultimate returned an upstream error.", 0,
		},
		"roster table missing": {
			&fakeScraper{err: roster.ErrRosterNotFound}, scrapeOf(url.Values{"url": {testRosterURL}}),
			http.StatusNotFound, "USAU_ROSTER_UNAVAILABLE", "No roster found - link may be invalid or team has no players", 0,
		},
	} {
		t.Run(name, func(t *testing.T) {
			response := getScrape(t, newTestServer(&fakeStore{}, fakePinger{}, tc.scraper).Routes(), tc.request)
			if response.Code != tc.wantStatus {
				t.Fatalf("status = %d, want %d (body %q)", response.Code, tc.wantStatus, response.Body.String())
			}
			detail := decodeJSON[scrapeErrorResponse](t, response).Detail
			want := scrapeErrorDetail{ErrorCode: tc.wantCode, Message: tc.wantMessage, UpstreamStatus: tc.wantUpstreamStatus}
			if detail != want {
				t.Fatalf("detail = %+v, want %+v", detail, want)
			}
		})
	}
}

func TestScrapeUpstreamErrorWithoutStatusOmitsIt(t *testing.T) {
	scraper := &fakeScraper{err: &roster.FetchError{Err: context.Canceled}}
	response := getScrape(t, newTestServer(&fakeStore{}, fakePinger{}, scraper).Routes(),
		scrapeOf(url.Values{"url": {testRosterURL}}))
	if strings.Contains(response.Body.String(), "upstream_status") {
		t.Fatalf("body %q includes upstream_status", response.Body.String())
	}
}

var johnDoeRoster = roster.Result{
	Team:    roster.Team{Name: "Example Team", Division: "Mixed"},
	Players: []roster.Player{{FullName: "John (Johnny) Doe", Position: "Handler/Cutter", Pronouns: "S"}},
}

func TestScrapeResponseBodies(t *testing.T) {
	for name, tc := range map[string]struct {
		result roster.Result
		format string
		want   string
	}{
		"full": {
			roster.Result{
				Team: roster.Team{Name: "Example Team", Division: "Mixed"},
				Players: []roster.Player{
					{FullName: "Jane Doe", Position: "Handler", Pronouns: "H"},
					{FullName: "John (Johnny) Doe", Position: "Whatever", Pronouns: "T"},
				},
			},
			"",
			`{"count":2,"team":{"teamname":"Example Team","division":"Mixed"},"players":[` +
				`{"name":"Jane Doe","first_name":"Jane","last_name":"Doe","position":"Handler","pronouns":"H"},` +
				`{"name":"John (Johnny) Doe","first_name":"John","last_name":"(Johnny) Doe"}]}`,
		},
		"first": {
			johnDoeRoster, "first",
			`{"count":1,"format":"first","team":{"teamname":"Example Team","division":"Mixed"},` +
				`"players":[{"name":"John","position":"Hybrid","pronouns":"S"}]}`,
		},
		"last, in any case": {
			johnDoeRoster, "LAST",
			`{"count":1,"format":"last","team":{"teamname":"Example Team","division":"Mixed"},` +
				`"players":[{"name":"(Johnny) Doe","position":"Hybrid","pronouns":"S"}]}`,
		},
		"no roster and no team name": {
			roster.Result{Players: []roster.Player{}}, "full",
			`{"count":0,"team":{},"players":[]}`,
		},
	} {
		t.Run(name, func(t *testing.T) {
			query := url.Values{"url": {testRosterURL}}
			if tc.format != "" {
				query.Set("format", tc.format)
			}
			scraper := &fakeScraper{result: tc.result}
			response := getScrape(t, newTestServer(&fakeStore{}, fakePinger{}, scraper).Routes(), scrapeOf(query))
			if response.Code != http.StatusOK {
				t.Fatalf("status = %d, want 200 (body %q)", response.Code, response.Body.String())
			}
			if got := strings.TrimSpace(response.Body.String()); got != tc.want {
				t.Fatalf("body =\n%s\nwant\n%s", got, tc.want)
			}
		})
	}
}

func newRateLimitedScrapeRoutes(limit int) http.Handler {
	server := newTestServer(&fakeStore{}, fakePinger{}, &fakeScraper{result: roster.Result{Players: []roster.Player{}}})
	server.scrapeLimiter = newClientRateLimiter(limit, scrapeRateLimitWindow)
	return server.Routes()
}

func TestScrapeRateLimit(t *testing.T) {
	routes := newRateLimitedScrapeRoutes(1)
	request := scrapeOf(url.Values{"url": {testRosterURL}})
	request.clientIP = "2.2.2.2"

	first := getScrape(t, routes, request)
	if first.Header().Get("X-RateLimit-Limit") != "1" || first.Header().Get("X-RateLimit-Remaining") != "0" {
		t.Fatalf("rate limit headers = %v, want limit 1 and remaining 0", first.Header())
	}

	limited := getScrape(t, routes, request)
	if limited.Code != http.StatusTooManyRequests {
		t.Fatalf("status = %d past the limit, want 429", limited.Code)
	}
	if limited.Header().Get("Retry-After") == "" {
		t.Fatal("429 has no Retry-After header")
	}
	if got := decodeJSON[scrapeErrorResponse](t, limited).Detail.ErrorCode; got != "RATE_LIMIT_EXCEEDED" {
		t.Fatalf("error_code = %q, want RATE_LIMIT_EXCEEDED", got)
	}

	request.clientIP = "3.3.3.3"
	if response := getScrape(t, routes, request); response.Code != http.StatusOK {
		t.Fatalf("another client got status %d, want 200", response.Code)
	}
}

func TestScrapeRejectedRequestsCountTowardLimit(t *testing.T) {
	routes := newRateLimitedScrapeRoutes(2)
	request := scrapeRequest{query: url.Values{}, clientIP: "203.0.113.50"}
	for range 2 {
		if response := getScrape(t, routes, request); response.Code != http.StatusBadRequest {
			t.Fatalf("status = %d, want 400", response.Code)
		}
	}
	if response := getScrape(t, routes, request); response.Code != http.StatusTooManyRequests {
		t.Fatalf("status = %d, want 429", response.Code)
	}
}

func TestScrapeForgedForwardedForDoesNotResetBudget(t *testing.T) {
	routes := newRateLimitedScrapeRoutes(2)
	for _, forged := range []string{"1.1.1.1", "2.2.2.2"} {
		request := scrapeOf(url.Values{"url": {testRosterURL}})
		request.clientIP = forged + ", 203.0.113.60"
		if response := getScrape(t, routes, request); response.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200", response.Code)
		}
	}
	request := scrapeRequest{query: url.Values{"url": {testRosterURL}}, clientIP: "9.9.9.9, 203.0.113.60"}
	if response := getScrape(t, routes, request); response.Code != http.StatusTooManyRequests {
		t.Fatalf("status = %d, want 429", response.Code)
	}
}

func TestScrapeSuccessHasRateLimitHeaders(t *testing.T) {
	routes := newRateLimitedScrapeRoutes(2)
	request := scrapeOf(url.Values{"url": {testRosterURL}})
	request.clientIP = "203.0.113.70"
	response := getScrape(t, routes, request)
	if response.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", response.Code)
	}
	headers := response.Header()
	if headers.Get("X-RateLimit-Limit") != "2" || headers.Get("X-RateLimit-Remaining") != "1" ||
		headers.Get("X-RateLimit-Reset") != "60" {
		t.Fatalf("rate limit headers = %v, want limit 2, remaining 1, reset 60", headers)
	}
}

func TestResetSecondsIsAtLeastOne(t *testing.T) {
	if got := resetSeconds(quota{resetIn: 300 * time.Millisecond}); got != 1 {
		t.Fatalf("resetSeconds = %d, want 1", got)
	}
}
