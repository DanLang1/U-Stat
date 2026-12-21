package roster

import (
	"errors"
	"fmt"
	"net/url"
	"strings"
)

const AllowedHost = "play.usaultimate.org"

var (
	ErrNotHTTPS       = errors.New("roster: target URL is not https")
	ErrHostNotAllowed = errors.New("roster: target URL host is not allowed")
)

func parseTargetURL(raw string) (*url.URL, error) {
	target, err := url.Parse(strings.TrimSpace(raw))
	if err != nil {
		return nil, fmt.Errorf("%w: %w", ErrHostNotAllowed, err)
	}
	if err := checkTarget(target); err != nil {
		return nil, err
	}
	target.RawQuery = normalizeQuery(target.Query())
	return target, nil
}

func checkTarget(target *url.URL) error {
	if target.Scheme != "https" {
		return ErrNotHTTPS
	}
	if !strings.EqualFold(target.Hostname(), AllowedHost) {
		return ErrHostNotAllowed
	}
	return nil
}

func normalizeQuery(query url.Values) string {
	for key, values := range query {
		if isTeamIDKey(key) {
			query.Set(key, strings.ReplaceAll(values[0], " ", "+"))
		}
	}
	return query.Encode()
}

func isTeamIDKey(key string) bool {
	lowered := strings.ToLower(key)
	return lowered == "teamid" || lowered == "eventteamid"
}
