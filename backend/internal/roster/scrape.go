package roster

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"time"
)

const (
	connectTimeout     = 5 * time.Second
	fetchTimeout       = 20 * time.Second
	maxRosterPageBytes = 5 << 20
	maxRedirects       = 10
	userAgent          = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) " +
		"Chrome/91.0.4472.124 Safari/537.36"
)

var (
	ErrTimeout = errors.New("roster: timed out fetching the roster page")

	errTooManyRedirects = fmt.Errorf("roster: stopped after %d redirects", maxRedirects)
)

type FetchError struct {
	StatusCode int
	Err        error
}

func (e *FetchError) Error() string {
	if e.StatusCode != 0 {
		return fmt.Sprintf("roster: upstream returned HTTP %d", e.StatusCode)
	}
	return fmt.Sprintf("roster: fetch roster page: %v", e.Err)
}

func (e *FetchError) Unwrap() error { return e.Err }

type Scraper struct {
	client *http.Client
}

func NewScraper() *Scraper {
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.DialContext = (&net.Dialer{Timeout: connectTimeout}).DialContext
	return &Scraper{client: &http.Client{
		Transport:     transport,
		Timeout:       fetchTimeout,
		CheckRedirect: checkRedirect,
	}}
}

func checkRedirect(next *http.Request, previous []*http.Request) error {
	if len(previous) >= maxRedirects {
		return errTooManyRedirects
	}
	return checkTarget(next.URL)
}

func (s *Scraper) Scrape(ctx context.Context, rawURL string) (Result, error) {
	target, err := parseTargetURL(rawURL)
	if err != nil {
		return Result{}, err
	}
	page, contentType, err := s.fetch(ctx, target)
	if err != nil {
		return Result{}, err
	}
	return Parse(bytes.NewReader(page), contentType, target)
}

func (s *Scraper) fetch(ctx context.Context, target *url.URL) (page []byte, contentType string, err error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, target.String(), nil)
	if err != nil {
		return nil, "", &FetchError{Err: err}
	}
	request.Header.Set("User-Agent", userAgent)

	response, err := s.client.Do(request) //nolint:gosec
	if err != nil {
		return nil, "", fetchFailure(err)
	}
	defer func() { _ = response.Body.Close() }()

	if response.StatusCode >= http.StatusBadRequest {
		return nil, "", &FetchError{StatusCode: response.StatusCode}
	}
	page, err = io.ReadAll(http.MaxBytesReader(nil, response.Body, maxRosterPageBytes))
	if err != nil {
		return nil, "", fetchFailure(err)
	}
	return page, response.Header.Get("Content-Type"), nil
}

func fetchFailure(err error) error {
	if netErr, isNetErr := errors.AsType[net.Error](err); isNetErr && netErr.Timeout() {
		return ErrTimeout
	}
	return &FetchError{Err: err}
}
