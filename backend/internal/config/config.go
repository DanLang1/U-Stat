// Package config reads the backend's settings from the environment.
package config

import (
	"cmp"
	"errors"
	"os"
	"strings"
)

const (
	defaultPort         = "8080"
	defaultShareBaseURL = "https://u-stat.app/s"
)

type Config struct {
	DatabaseURL  string
	Port         string
	ShareBaseURL string
}

// Load reads DATABASE_URL (required), PORT (set by Cloud Run), and SHARE_BASE_URL.
func Load() (Config, error) {
	cfg := Config{
		DatabaseURL: os.Getenv("DATABASE_URL"),
		Port:        cmp.Or(os.Getenv("PORT"), defaultPort),
		// Share URLs are built as `<base>/<type>/<id>`, so drop any trailing slash here.
		ShareBaseURL: strings.TrimRight(cmp.Or(os.Getenv("SHARE_BASE_URL"), defaultShareBaseURL), "/"),
	}
	if cfg.DatabaseURL == "" {
		return Config{}, errors.New("DATABASE_URL is required")
	}
	return cfg, nil
}
