package narration

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"time"

	"github.com/DanLang1/ustat-api/internal/db"
)

var (
	ErrInvalidLineup = errors.New("invalid lineup")
	ErrDeviceLimit   = errors.New("device reached its daily narration limit")
	ErrDailyLimit    = errors.New("daily narration limit reached")
	ErrSpeech        = errors.New("could not transcribe the recording")
	ErrReading       = errors.New("could not read the plays")
)

const (
	maxPlayers    = 20
	maxNameLength = 100
)

type Side string

const (
	SideUs       Side = "us"
	SideOpponent Side = "opponent"
)

type Lineup struct {
	StartingSide Side     `json:"startingSide"`
	Holder       *string  `json:"holder"`
	Players      []string `json:"players"`
}

func (l Lineup) validate() error {
	if l.StartingSide != SideUs && l.StartingSide != SideOpponent {
		return fmt.Errorf("%w: unknown starting side", ErrInvalidLineup)
	}
	if len(l.Players) == 0 || len(l.Players) > maxPlayers {
		return fmt.Errorf("%w: %d players", ErrInvalidLineup, len(l.Players))
	}
	for _, name := range l.Players {
		if name == "" || len(name) > maxNameLength {
			return fmt.Errorf("%w: player name of %d bytes", ErrInvalidLineup, len(name))
		}
	}
	if l.Holder != nil && (l.StartingSide != SideUs || !slices.Contains(l.Players, *l.Holder)) {
		return fmt.Errorf("%w: holder is not one of our players with the disc", ErrInvalidLineup)
	}
	return nil
}

type Recording struct {
	Audio       []byte
	ContentType string
}

type Line struct {
	AtSeconds float64 `json:"atSeconds"`
	Text      string  `json:"text"`
}

type Event struct {
	Side       Side    `json:"side"`
	Result     string  `json:"result"`
	Thrower    *string `json:"thrower"`
	Receiver   *string `json:"receiver"`
	Defender   *string `json:"defender"`
	Huck       bool    `json:"huck"`
	Confidence string  `json:"confidence"`
	Note       *string `json:"note"`
	AtSeconds  float64 `json:"atSeconds"`
}

type Transcriber interface {
	Transcribe(ctx context.Context, recording Recording, players []string) ([]Line, error)
}

type PlayReader interface {
	ReadPlays(ctx context.Context, lines []Line, lineup Lineup) ([]Event, error)
}

type Store interface {
	NarrationUsageToday(ctx context.Context, deviceID string) (db.NarrationUsageTodayRow, error)
	CountNarration(ctx context.Context, deviceID string) error
}

type Limits struct {
	PerDevice int
	Total     int
}

type Service struct {
	store       Store
	transcriber Transcriber
	reader      PlayReader
	limits      Limits
	log         *slog.Logger
}

func NewService(
	store Store, transcriber Transcriber, reader PlayReader, limits Limits, log *slog.Logger,
) *Service {
	return &Service{store: store, transcriber: transcriber, reader: reader, limits: limits, log: log}
}

func (s *Service) CheckLimits(ctx context.Context, deviceID string) error {
	usage, err := s.store.NarrationUsageToday(ctx, deviceID)
	if err != nil {
		return fmt.Errorf("read narration usage: %w", err)
	}
	if usage.Total >= int64(s.limits.Total) {
		return ErrDailyLimit
	}
	if usage.Device >= int64(s.limits.PerDevice) {
		return ErrDeviceLimit
	}
	return nil
}

func (s *Service) Narrate(
	ctx context.Context, deviceID string, recording Recording, lineup Lineup,
) ([]Event, error) {
	if err := lineup.validate(); err != nil {
		return nil, err
	}
	if err := s.CheckLimits(ctx, deviceID); err != nil {
		return nil, err
	}
	if err := s.store.CountNarration(ctx, deviceID); err != nil {
		return nil, fmt.Errorf("count narration: %w", err)
	}

	startedAt := time.Now()
	lines, err := s.transcriber.Transcribe(ctx, recording, lineup.Players)
	if err != nil {
		return nil, fmt.Errorf("%w: %w", ErrSpeech, err)
	}
	transcribedAt := time.Now()

	events := []Event{}
	if len(lines) > 0 {
		events, err = s.reader.ReadPlays(ctx, lines, lineup)
		if err != nil {
			return nil, fmt.Errorf("%w: %w", ErrReading, err)
		}
	}
	s.log.Info("narration read",
		"audio_bytes", len(recording.Audio), "lines", len(lines), "events", len(events),
		"speech_ms", transcribedAt.Sub(startedAt).Milliseconds(),
		"reading_ms", time.Since(transcribedAt).Milliseconds(),
	)
	return events, nil
}
