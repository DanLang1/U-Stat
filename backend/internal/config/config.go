// Package config reads the backend's settings from the environment.
package config

import (
	"cmp"
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
)

const (
	defaultPort         = "8080"
	defaultShareBaseURL = "https://u-stat.app/s"

	defaultNarrationDeviceDailyLimit = 2000
	defaultNarrationDailyLimit       = 5000
)

type Config struct {
	DatabaseURL  string
	Port         string
	ShareBaseURL string
	Narration    *Narration
}

type Narration struct {
	AnthropicAPIKey  string
	SpeechURL        string
	DeviceDailyLimit int
	DailyLimit       int
}

// Load reads DATABASE_URL (required), PORT (set by Cloud Run), SHARE_BASE_URL, and the narration
// settings.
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
	narration, err := loadNarration()
	if err != nil {
		return Config{}, err
	}
	cfg.Narration = narration
	return cfg, nil
}

func loadNarration() (*Narration, error) {
	isEnabled, err := strconv.ParseBool(cmp.Or(os.Getenv("NARRATION_ENABLED"), "false"))
	if err != nil {
		return nil, fmt.Errorf("NARRATION_ENABLED: %w", err)
	}
	if !isEnabled {
		return nil, nil
	}

	narration := Narration{
		AnthropicAPIKey: os.Getenv("ANTHROPIC_API_KEY"),
		SpeechURL:       strings.TrimRight(os.Getenv("NARRATION_SPEECH_URL"), "/"),
	}
	if narration.AnthropicAPIKey == "" || narration.SpeechURL == "" {
		return nil, errors.New("narration needs ANTHROPIC_API_KEY and NARRATION_SPEECH_URL")
	}
	narration.DeviceDailyLimit, err = limitSetting("NARRATION_DEVICE_DAILY_LIMIT", defaultNarrationDeviceDailyLimit)
	if err != nil {
		return nil, err
	}
	narration.DailyLimit, err = limitSetting("NARRATION_DAILY_LIMIT", defaultNarrationDailyLimit)
	if err != nil {
		return nil, err
	}
	return &narration, nil
}

func limitSetting(name string, defaultValue int) (int, error) {
	text := os.Getenv(name)
	if text == "" {
		return defaultValue, nil
	}
	value, err := strconv.Atoi(text)
	if err != nil {
		return 0, fmt.Errorf("%s: %w", name, err)
	}
	if value < 1 {
		return 0, fmt.Errorf("%s: must be at least 1, got %d", name, value)
	}
	return value, nil
}
