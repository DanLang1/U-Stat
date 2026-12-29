package httpapi

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"log/slog"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/DanLang1/ustat-api/internal/db"
	"github.com/DanLang1/ustat-api/internal/narration"
)

const (
	validLineup = `{"startingSide":"us","holder":null,"players":["Ann","Beth"]}`
	noProgress  = `{"seconds":0,"events":[]}`
)

type fakeNarrationStore struct{ recordingsToday int64 }

func (f fakeNarrationStore) NarrationUsageToday(context.Context, string) (db.NarrationUsageTodayRow, error) {
	return db.NarrationUsageTodayRow{Device: f.recordingsToday, Total: f.recordingsToday}, nil
}

func (f fakeNarrationStore) CountNarration(context.Context, string) error { return nil }

type fakeSpeech struct {
	delay time.Duration
	err   error
}

func (f fakeSpeech) Transcribe(ctx context.Context, _ narration.Recording, _ []string) ([]narration.Word, error) {
	select {
	case <-time.After(f.delay):
		return []narration.Word{{AtSeconds: 1, Text: "Ann picks up"}}, f.err
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

type fakePlayReader struct{}

func (fakePlayReader) ReadPlays(context.Context, []narration.Phrase, narration.Lineup) ([]narration.Event, error) {
	return []narration.Event{{
		Side: narration.SideUs, Result: "pickup", Thrower: new("Ann"), Confidence: "high", AtSeconds: 1,
	}}, nil
}

var testRecording = []byte("\x00\x00\x00\x18ftypmp42")

func newNarrationRoutes(store fakeNarrationStore, speech fakeSpeech) http.Handler {
	server := newTestServer(&fakeStore{}, fakePinger{}, &fakeScraper{})
	server.narration = narration.NewService(
		store, speech, fakePlayReader{},
		narration.Limits{PerDevice: 5, Total: 100}, slog.New(slog.DiscardHandler),
	)
	return server.Routes()
}

func newNarrationRequest(t *testing.T, target, lineup string, audio []byte) *http.Request {
	t.Helper()
	body := &bytes.Buffer{}
	form := multipart.NewWriter(body)
	if err := form.WriteField("lineup", lineup); err != nil {
		t.Fatal(err)
	}
	if err := form.WriteField("progress", noProgress); err != nil {
		t.Fatal(err)
	}
	part, err := form.CreateFormFile("audio", "point")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := part.Write(audio); err != nil {
		t.Fatal(err)
	}
	if err := form.Close(); err != nil {
		t.Fatal(err)
	}
	request := httptest.NewRequestWithContext(t.Context(), http.MethodPost, target, body)
	request.Header.Set("Content-Type", form.FormDataContentType())
	request.Header.Set(deviceIDHeader, "device-1")
	return request
}

func respond(routes http.Handler, request *http.Request) *httptest.ResponseRecorder {
	response := httptest.NewRecorder()
	routes.ServeHTTP(response, request)
	return response
}

func TestNarrateReturnsEvents(t *testing.T) {
	request := newNarrationRequest(t, "/narrations", validLineup, testRecording)

	response := respond(newNarrationRoutes(fakeNarrationStore{}, fakeSpeech{}), request)

	want := `{"events":[{"side":"us","result":"pickup","thrower":"Ann","receiver":null,"defender":null,"huck":false,` +
		`"confidence":"high","note":null,"atSeconds":1}]}` + "\n"
	if response.Code != http.StatusOK || response.Body.String() != want {
		t.Fatalf("got %d %s", response.Code, response.Body.String())
	}
}

func TestNarrationWordsReturnsWords(t *testing.T) {
	request := newNarrationRequest(t, "/narrations/words", validLineup, testRecording)

	response := respond(newNarrationRoutes(fakeNarrationStore{}, fakeSpeech{}), request)

	want := `{"words":[{"atSeconds":1,"text":"Ann picks up"}]}` + "\n"
	if response.Code != http.StatusOK || response.Body.String() != want {
		t.Fatalf("got %d %s", response.Code, response.Body.String())
	}
}

func TestDetectAudioType(t *testing.T) {
	for audio, want := range map[string]string{
		"\x00\x00\x00\x18ftypmp42": "audio/mp4",
		"RIFF\x00\x00\x00\x00WAVE": "audio/wav",
		"<!DOCTYPE html>":          "",
		"":                         "",
	} {
		if got := detectAudioType([]byte(audio)); got != want {
			t.Errorf("%q: got %q, want %q", audio, got, want)
		}
	}
}

func TestNarrateErrors(t *testing.T) {
	on := newNarrationRoutes(fakeNarrationStore{}, fakeSpeech{})
	oversized := make([]byte, maxRecordingBytes+1)

	for name, tc := range map[string]struct {
		routes     http.Handler
		lineup     string
		audio      []byte
		wantStatus int
		wantError  string
	}{
		"switched off": {
			newTestRoutes(&fakeStore{}, fakePinger{}), validLineup, testRecording,
			http.StatusServiceUnavailable, "narration_off",
		},
		"invalid lineup": {on, `{`, testRecording, http.StatusBadRequest, "invalid_lineup"},
		"not audio":      {on, validLineup, []byte("<!DOCTYPE html>"), http.StatusUnsupportedMediaType, "unsupported_audio"},
		"empty audio":    {on, validLineup, nil, http.StatusUnsupportedMediaType, "unsupported_audio"},
		"over the size limit": {
			on, validLineup, oversized, http.StatusRequestEntityTooLarge, "too_large",
		},
		"over the device limit": {
			newNarrationRoutes(fakeNarrationStore{recordingsToday: 5}, fakeSpeech{}), validLineup, oversized,
			http.StatusTooManyRequests, "device_limit",
		},
		"speech service down": {
			newNarrationRoutes(fakeNarrationStore{}, fakeSpeech{err: &http.MaxBytesError{}}), validLineup, testRecording,
			http.StatusBadGateway, "speech_failed",
		},
	} {
		t.Run(name, func(t *testing.T) {
			response := respond(tc.routes, newNarrationRequest(t, "/narrations", tc.lineup, tc.audio))
			got := decodeJSON[errorResponse](t, response)
			if response.Code != tc.wantStatus || got.Error != tc.wantError {
				t.Fatalf("got %d %q, want %d %q", response.Code, got.Error, tc.wantStatus, tc.wantError)
			}
		})
	}
}

func TestNarrateRequiresADeviceID(t *testing.T) {
	request := newNarrationRequest(t, "/narrations", validLineup, nil)
	request.Header.Del(deviceIDHeader)

	response := respond(newNarrationRoutes(fakeNarrationStore{}, fakeSpeech{}), request)

	if response.Code != http.StatusBadRequest {
		t.Fatalf("status = %d", response.Code)
	}
}

func TestNarrateLimitsEachClientAcrossDeviceIDs(t *testing.T) {
	routes := newNarrationRoutes(fakeNarrationStore{}, fakeSpeech{})
	for i := range maxNarrationsPerClientPerHour + 1 {
		request := newNarrationRequest(t, "/narrations", validLineup, testRecording)
		request.Header.Set(deviceIDHeader, fmt.Sprintf("device-%d", i))
		response := respond(routes, request)

		wantStatus := http.StatusOK
		if i == maxNarrationsPerClientPerHour {
			wantStatus = http.StatusTooManyRequests
		}
		if response.Code != wantStatus {
			t.Fatalf("request %d: status = %d, want %d", i, response.Code, wantStatus)
		}
	}
}

func TestNarrationStatus(t *testing.T) {
	for name, tc := range map[string]struct {
		routes http.Handler
		want   narrationStatusResponse
	}{
		"off":           {newTestRoutes(&fakeStore{}, fakePinger{}), narrationStatusResponse{}},
		"on":            {newNarrationRoutes(fakeNarrationStore{}, fakeSpeech{}), narrationStatusResponse{Enabled: true}},
		"limit reached": {newNarrationRoutes(fakeNarrationStore{recordingsToday: 5}, fakeSpeech{}), narrationStatusResponse{Enabled: true, LimitReached: true}},
	} {
		t.Run(name, func(t *testing.T) {
			request := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/narration", nil)
			request.Header.Set(deviceIDHeader, "device-1")
			response := respond(tc.routes, request)
			if got := decodeJSON[narrationStatusResponse](t, response); response.Code != http.StatusOK || got != tc.want {
				t.Fatalf("got %d %+v, want %+v", response.Code, got, tc.want)
			}
		})
	}
}

type slowBody struct {
	parts []io.Reader
	pause time.Duration
}

func (b *slowBody) Read(p []byte) (int, error) {
	n, err := b.parts[0].Read(p)
	if err == io.EOF && len(b.parts) > 1 {
		b.parts = b.parts[1:]
		time.Sleep(b.pause)
		return 0, nil
	}
	return n, err
}

func TestNarrateOutlastsTheServersTimeouts(t *testing.T) {
	const serverTimeout = 50 * time.Millisecond
	server := httptest.NewUnstartedServer(newNarrationRoutes(fakeNarrationStore{}, fakeSpeech{delay: 4 * serverTimeout}))
	server.Config.ReadTimeout = serverTimeout
	server.Config.WriteTimeout = serverTimeout
	server.Start()
	defer server.Close()

	request := newNarrationRequest(t, server.URL+"/narrations", validLineup, testRecording)
	request.RequestURI = ""
	body, err := io.ReadAll(request.Body)
	if err != nil {
		t.Fatal(err)
	}
	half := len(body) / 2
	request.Body = io.NopCloser(&slowBody{
		parts: []io.Reader{bytes.NewReader(body[:half]), bytes.NewReader(body[half:])},
		pause: 4 * serverTimeout,
	})
	response, err := server.Client().Do(request)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	if response.StatusCode != http.StatusOK {
		t.Fatalf("status = %d", response.StatusCode)
	}
}
