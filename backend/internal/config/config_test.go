package config

import "testing"

func TestLoadRequiresDatabaseURL(t *testing.T) {
	t.Setenv("DATABASE_URL", "")
	if _, err := Load(); err == nil {
		t.Fatal("Load succeeded without DATABASE_URL")
	}
}

func TestLoadDefaults(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://localhost/test")
	t.Setenv("PORT", "")
	t.Setenv("SHARE_BASE_URL", "")

	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Port != defaultPort || cfg.ShareBaseURL != defaultShareBaseURL {
		t.Fatalf("cfg = %+v, want default port and share base URL", cfg)
	}
}

func TestLoadTrimsShareBaseURLTrailingSlash(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://localhost/test")
	t.Setenv("SHARE_BASE_URL", "https://staging.u-stat.app/s/")

	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.ShareBaseURL != "https://staging.u-stat.app/s" {
		t.Fatalf("ShareBaseURL = %q", cfg.ShareBaseURL)
	}
}

func TestLoadKeepsNarrationOffByDefault(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://localhost/test")
	t.Setenv("NARRATION_ENABLED", "")
	t.Setenv("ANTHROPIC_API_KEY", "")

	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Narration != nil {
		t.Fatalf("Narration = %+v, want nil", cfg.Narration)
	}
}

func TestLoadNarration(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://localhost/test")
	t.Setenv("NARRATION_ENABLED", "true")
	t.Setenv("ANTHROPIC_API_KEY", "")
	t.Setenv("NARRATION_SPEECH_URL", "http://localhost:8178/")
	t.Setenv("NARRATION_DEVICE_DAILY_LIMIT", "")
	t.Setenv("NARRATION_DAILY_LIMIT", "1000")

	if _, err := Load(); err == nil {
		t.Fatal("Load succeeded with narration on and no API key")
	}

	t.Setenv("ANTHROPIC_API_KEY", "test-key")
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	want := Narration{
		AnthropicAPIKey:  "test-key",
		SpeechURL:        "http://localhost:8178",
		DeviceDailyLimit: defaultNarrationDeviceDailyLimit,
		DailyLimit:       1000,
	}
	if *cfg.Narration != want {
		t.Fatalf("Narration = %+v, want %+v", *cfg.Narration, want)
	}

	t.Setenv("NARRATION_DAILY_LIMIT", "0")
	if _, err := Load(); err == nil {
		t.Fatal("Load succeeded with a daily limit of 0")
	}
}
