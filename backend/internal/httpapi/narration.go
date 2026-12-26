package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"regexp"
	"time"

	"github.com/DanLang1/ustat-api/internal/narration"
)

const (
	maxRecordingBytes = 5 << 20

	narrationUploadTimeout  = 2 * time.Minute
	narrationReadingTimeout = 2 * time.Minute

	deviceIDHeader = "X-Device-Id"

	maxNarrationsPerClientPerHour = 100
	narrationRateLimitWindow      = time.Hour
)

var (
	deviceIDPattern = regexp.MustCompile(`^[A-Za-z0-9-]{1,64}$`)

	errRecordingTooLarge = errors.New("recording too large")
	errUnreadableUpload  = errors.New("unreadable upload")
	errUnsupportedAudio  = errors.New("unsupported or empty audio")
)

type narrationStatusResponse struct {
	Enabled      bool `json:"enabled"`
	LimitReached bool `json:"limitReached"`
}

func (s *Server) handleNarrationStatus(w http.ResponseWriter, r *http.Request) {
	if s.narration == nil {
		writeJSON(w, http.StatusOK, narrationStatusResponse{})
		return
	}
	deviceID, isValid := readDeviceID(r)
	if !isValid {
		writeError(w, http.StatusBadRequest, "invalid_device")
		return
	}

	err := s.narration.CheckLimits(r.Context(), deviceID)
	isLimitReached := errors.Is(err, narration.ErrDeviceLimit) || errors.Is(err, narration.ErrDailyLimit)
	if err != nil && !isLimitReached {
		s.writeNarrationError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, narrationStatusResponse{Enabled: true, LimitReached: isLimitReached})
}

type narrationResponse struct {
	Events []narration.Event `json:"events"`
}

func (s *Server) handleNarrate(w http.ResponseWriter, r *http.Request) {
	if s.narration == nil {
		writeError(w, http.StatusServiceUnavailable, "narration_off")
		return
	}
	if !s.narrationLimiter.allow(clientKey(r)) {
		writeError(w, http.StatusTooManyRequests, "rate_limited")
		return
	}
	deviceID, isValid := readDeviceID(r)
	if !isValid {
		writeError(w, http.StatusBadRequest, "invalid_device")
		return
	}
	if err := s.narration.CheckLimits(r.Context(), deviceID); err != nil {
		s.writeNarrationError(w, err)
		return
	}

	connection := http.NewResponseController(w)
	uploadDeadline := time.Now().Add(narrationUploadTimeout)
	_ = connection.SetReadDeadline(uploadDeadline)
	_ = connection.SetWriteDeadline(uploadDeadline.Add(narrationReadingTimeout))

	recording, lineup, err := readNarrationUpload(w, r)
	if err != nil {
		s.writeNarrationError(w, err)
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), narrationReadingTimeout)
	defer cancel()
	events, err := s.narration.Narrate(ctx, deviceID, recording, lineup)
	if err != nil {
		s.writeNarrationError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, narrationResponse{Events: events})
}

func readDeviceID(r *http.Request) (deviceID string, isValid bool) {
	deviceID = r.Header.Get(deviceIDHeader)
	return deviceID, deviceIDPattern.MatchString(deviceID)
}

func readNarrationUpload(
	w http.ResponseWriter, r *http.Request,
) (narration.Recording, narration.Lineup, error) {
	var recording narration.Recording
	var lineup narration.Lineup

	r.Body = http.MaxBytesReader(w, r.Body, maxRecordingBytes)
	if err := r.ParseMultipartForm(maxRecordingBytes); err != nil { //nolint:gosec // G120: capped above.
		return recording, lineup, uploadError(err)
	}
	if err := json.Unmarshal([]byte(r.PostFormValue("lineup")), &lineup); err != nil {
		return recording, lineup, narration.ErrInvalidLineup
	}
	file, _, err := r.FormFile("audio")
	if err != nil {
		return recording, lineup, uploadError(err)
	}
	defer func() { _ = file.Close() }()

	recording.Audio, err = io.ReadAll(file)
	if err != nil {
		return recording, lineup, uploadError(err)
	}
	recording.ContentType = detectAudioType(recording.Audio)
	if recording.ContentType == "" {
		return recording, lineup, errUnsupportedAudio
	}
	return recording, lineup, nil
}

func detectAudioType(audio []byte) string {
	if len(audio) < 12 {
		return ""
	}
	switch {
	case string(audio[4:8]) == "ftyp":
		return "audio/mp4"
	case string(audio[:4]) == "RIFF" && string(audio[8:12]) == "WAVE":
		return "audio/wav"
	default:
		return ""
	}
}

func uploadError(err error) error {
	if _, isTooLarge := errors.AsType[*http.MaxBytesError](err); isTooLarge {
		return errRecordingTooLarge
	}
	return errUnreadableUpload
}

func (s *Server) writeNarrationError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, errRecordingTooLarge):
		writeError(w, http.StatusRequestEntityTooLarge, "too_large")
	case errors.Is(err, errUnreadableUpload):
		writeError(w, http.StatusBadRequest, "unreadable_body")
	case errors.Is(err, errUnsupportedAudio):
		writeError(w, http.StatusUnsupportedMediaType, "unsupported_audio")
	case errors.Is(err, narration.ErrInvalidLineup):
		writeError(w, http.StatusBadRequest, "invalid_lineup")
	case errors.Is(err, narration.ErrDeviceLimit):
		writeError(w, http.StatusTooManyRequests, "device_limit")
	case errors.Is(err, narration.ErrDailyLimit):
		s.log.Warn("daily narration limit reached")
		writeError(w, http.StatusTooManyRequests, "daily_limit")
	default:
		s.log.Error("narration failed", "error", err)
		writeNarrationFailure(w, err)
	}
}

func writeNarrationFailure(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, narration.ErrSpeech):
		writeError(w, http.StatusBadGateway, "speech_failed")
	case errors.Is(err, narration.ErrReading):
		writeError(w, http.StatusBadGateway, "reading_failed")
	default:
		writeError(w, http.StatusInternalServerError, "internal")
	}
}
