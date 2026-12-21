package roster

import (
	"bytes"
	"context"
	"errors"
	"net"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func newTestScraper(t *testing.T, upstream http.HandlerFunc) *Scraper {
	t.Helper()
	server := httptest.NewTLSServer(upstream)
	t.Cleanup(server.Close)

	scraper := NewScraper()
	transport := scraper.client.Transport.(*http.Transport)
	transport.TLSClientConfig = server.Client().Transport.(*http.Transport).TLSClientConfig.Clone()
	transport.TLSClientConfig.ServerName = "example.com"
	transport.DialContext = func(ctx context.Context, network, _ string) (net.Conn, error) {
		return (&net.Dialer{}).DialContext(ctx, network, server.Listener.Addr().String())
	}
	return scraper
}

func TestScrapeFetchesAndParsesThePage(t *testing.T) {
	var gotUserAgent string
	scraper := newTestScraper(t, func(w http.ResponseWriter, r *http.Request) {
		gotUserAgent = r.UserAgent()
		_, _ = w.Write([]byte(`<span id='CT_Main_0_lblTeamName'>Example Team</span>` + singlePlayerTable))
	})

	result, err := scraper.Scrape(t.Context(), plainTeamURL)
	if err != nil {
		t.Fatal(err)
	}
	if result.Team.Name != "Example Team" || len(result.Players) != 1 {
		t.Fatalf("result = %+v, want team Example Team with one player", result)
	}
	if gotUserAgent != userAgent {
		t.Fatalf("User-Agent = %q, want the browser user agent", gotUserAgent)
	}
}

func TestScrapeReportsUpstreamHTTPStatus(t *testing.T) {
	scraper := newTestScraper(t, func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusServiceUnavailable)
	})

	_, err := scraper.Scrape(t.Context(), plainTeamURL)
	fetchErr, isFetchErr := errors.AsType[*FetchError](err)
	if !isFetchErr || fetchErr.StatusCode != http.StatusServiceUnavailable {
		t.Fatalf("err = %v, want FetchError with status 503", err)
	}
}

func TestScrapeConnectionFailureHasNoStatus(t *testing.T) {
	scraper := newTestScraper(t, func(http.ResponseWriter, *http.Request) {
		panic(http.ErrAbortHandler)
	})

	_, err := scraper.Scrape(t.Context(), plainTeamURL)
	fetchErr, isFetchErr := errors.AsType[*FetchError](err)
	if !isFetchErr || fetchErr.StatusCode != 0 {
		t.Fatalf("err = %v, want FetchError without status", err)
	}
}

func TestScrapeTimeout(t *testing.T) {
	release := make(chan struct{})
	scraper := newTestScraper(t, func(http.ResponseWriter, *http.Request) {
		<-release
	})
	defer close(release)

	scraper.client.Timeout = 50 * time.Millisecond
	if _, err := scraper.Scrape(t.Context(), plainTeamURL); !errors.Is(err, ErrTimeout) {
		t.Fatalf("err = %v, want ErrTimeout", err)
	}
}

func TestScrapeRejectsRedirectToAnotherHost(t *testing.T) {
	redirect := http.RedirectHandler("https://example.com/roster", http.StatusFound)
	scraper := newTestScraper(t, redirect.ServeHTTP)

	_, err := scraper.Scrape(t.Context(), plainTeamURL)
	fetchErr, isFetchErr := errors.AsType[*FetchError](err)
	if !isFetchErr || !errors.Is(err, ErrHostNotAllowed) {
		t.Fatalf("err = %v, want FetchError wrapping ErrHostNotAllowed", err)
	}
	if fetchErr.StatusCode != 0 {
		t.Fatalf("StatusCode = %d, want 0", fetchErr.StatusCode)
	}
}

func TestCheckRedirect(t *testing.T) {
	for name, tc := range map[string]struct {
		next     string
		previous int
		want     error
	}{
		"same host":           {"https://play.usaultimate.org/this/does/not/exist/", 1, nil},
		"another host":        {"https://example.com/", 1, ErrHostNotAllowed},
		"downgrade to http":   {"http://play.usaultimate.org/", 1, ErrNotHTTPS},
		"past redirect limit": {"https://play.usaultimate.org/", maxRedirects, errTooManyRedirects},
	} {
		t.Run(name, func(t *testing.T) {
			next := httptest.NewRequestWithContext(t.Context(), http.MethodGet, tc.next, nil)
			previous := make([]*http.Request, tc.previous)
			if err := checkRedirect(next, previous); !errors.Is(err, tc.want) {
				t.Fatalf("checkRedirect = %v, want %v", err, tc.want)
			}
		})
	}
}

func TestScrapeRejectsOversizedPage(t *testing.T) {
	scraper := newTestScraper(t, func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write(bytes.Repeat([]byte("x"), maxRosterPageBytes+1))
	})

	_, err := scraper.Scrape(t.Context(), plainTeamURL)
	_, isFetchErr := errors.AsType[*FetchError](err)
	_, isTooLarge := errors.AsType[*http.MaxBytesError](err)
	if !isFetchErr || !isTooLarge {
		t.Fatalf("err = %v, want FetchError wrapping http.MaxBytesError", err)
	}
}

func TestScrapeRefusesDisallowedURLsWithoutFetching(t *testing.T) {
	requests := 0
	scraper := newTestScraper(t, func(http.ResponseWriter, *http.Request) { requests++ })
	for target, want := range map[string]error{
		"http://play.usaultimate.org/":            ErrNotHTTPS,
		"https://example.com/":                    ErrHostNotAllowed,
		"https://evil.com[play.usaultimate.org]/": ErrHostNotAllowed,
	} {
		if _, err := scraper.Scrape(t.Context(), target); !errors.Is(err, want) {
			t.Errorf("Scrape(%q) = %v, want %v", target, err, want)
		}
	}
	if requests != 0 {
		t.Fatalf("made %d requests, want 0", requests)
	}
}

func TestScrapeFetchesTheNormalizedURL(t *testing.T) {
	var gotQuery string
	scraper := newTestScraper(t, func(w http.ResponseWriter, r *http.Request) {
		gotQuery = r.URL.RawQuery
		_, _ = w.Write([]byte(singlePlayerTable))
	})
	if _, err := scraper.Scrape(t.Context(), "https://play.usaultimate.org/teams/?T=P&TeamId=dQ7+Ot/w="); err != nil {
		t.Fatal(err)
	}
	if want := "T=P&TeamId=dQ7%2BOt%2Fw%3D"; gotQuery != want {
		t.Fatalf("fetched query %q, want %q", gotQuery, want)
	}
}

func TestScrapeFollowsRedirectOnTheAllowedHost(t *testing.T) {
	scraper := newTestScraper(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/moved/" {
			http.Redirect(w, r, "/moved/", http.StatusFound)
			return
		}
		_, _ = w.Write([]byte(singlePlayerTable))
	})
	result, err := scraper.Scrape(t.Context(), plainTeamURL)
	if err != nil {
		t.Fatal(err)
	}
	if len(result.Players) != 1 {
		t.Fatalf("players = %+v, want one from the redirected page", result.Players)
	}
}
