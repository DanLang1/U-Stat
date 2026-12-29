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

// after moves the disc to where the events left it.
func (l Lineup) after(events []Event) Lineup {
	for _, event := range events {
		switch {
		case event.Side == SideOpponent && event.isTurnover():
			l.StartingSide, l.Holder = SideUs, nil
		case event.Side == SideOpponent:
			l.StartingSide, l.Holder = SideOpponent, nil
		case event.Result == "pickup":
			l.StartingSide, l.Holder = SideUs, event.Thrower
		case event.Result == "complete":
			l.StartingSide, l.Holder = SideUs, event.Receiver
		default:
			l.StartingSide, l.Holder = SideOpponent, nil
		}
	}
	return l
}

type Recording struct {
	Audio       []byte
	ContentType string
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

func (e Event) isTurnover() bool {
	return e.Result != "pickup" && e.Result != "complete" && e.Result != "goal"
}

// Progress is what was heard in the parts of a recording read so far.
type Progress struct {
	Seconds float64 `json:"seconds"`
	Events  []Event `json:"events"`
}

// settledEvents leaves out the plays after Seconds, which the next part has again.
func (p Progress) settledEvents() []Event {
	settledCount := len(p.Events)
	for settledCount > 0 && p.Events[settledCount-1].AtSeconds >= p.Seconds {
		settledCount--
	}
	return p.Events[:settledCount]
}

type Transcriber interface {
	Transcribe(ctx context.Context, recording Recording, players []string) ([]Word, error)
}

type PlayReader interface {
	ReadPlays(ctx context.Context, phrases []Phrase, lineup Lineup) ([]Event, error)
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

func (s *Service) countUpload(ctx context.Context, deviceID string) error {
	if err := s.CheckLimits(ctx, deviceID); err != nil {
		return err
	}
	if err := s.store.CountNarration(ctx, deviceID); err != nil {
		return fmt.Errorf("count narration: %w", err)
	}
	return nil
}

// HearWords only turns speech into words, so the narrator can see them within seconds.
func (s *Service) HearWords(
	ctx context.Context, deviceID string, recording Recording, lineup Lineup,
) ([]Word, error) {
	if err := lineup.validate(); err != nil {
		return nil, err
	}
	if err := s.countUpload(ctx, deviceID); err != nil {
		return nil, err
	}
	startedAt := time.Now()
	words, err := s.transcriber.Transcribe(ctx, recording, lineup.Players)
	if err != nil {
		return nil, fmt.Errorf("%w: %w", ErrSpeech, err)
	}
	s.log.Info("narration words heard",
		"audio_bytes", len(recording.Audio), "words", len(words),
		"speech_ms", time.Since(startedAt).Milliseconds(),
	)
	return words, nil
}

// Narrate reads the part of a recording that starts at progress.Seconds, and returns every play since
// the start of the recording, which is also when the lineup is from.
func (s *Service) Narrate(
	ctx context.Context, deviceID string, recording Recording, lineup Lineup, progress Progress,
) ([]Event, error) {
	if err := lineup.validate(); err != nil {
		return nil, err
	}
	settled := progress.settledEvents()
	currentLineup := lineup.after(settled)
	if err := currentLineup.validate(); err != nil {
		return nil, err
	}
	if err := s.countUpload(ctx, deviceID); err != nil {
		return nil, err
	}

	startedAt := time.Now()
	words, err := s.transcriber.Transcribe(ctx, recording, lineup.Players)
	if err != nil {
		return nil, fmt.Errorf("%w: %w", ErrSpeech, err)
	}
	transcribedAt := time.Now()

	phrases := splitIntoPhrases(delayWords(words, progress.Seconds))
	events := progress.Events
	if len(phrases) > 0 {
		newEvents, err := s.reader.ReadPlays(ctx, phrases, currentLineup)
		if err != nil {
			return nil, fmt.Errorf("%w: %w", ErrReading, err)
		}
		events = dropRepeatedPasses(slices.Concat(settled, newEvents))
	}
	s.log.Info("narration read",
		"start_seconds", progress.Seconds, "audio_bytes", len(recording.Audio),
		"phrases", len(phrases), "events", len(events),
		"speech_ms", transcribedAt.Sub(startedAt).Milliseconds(),
		"reading_ms", time.Since(transcribedAt).Milliseconds(),
	)
	return events, nil
}
