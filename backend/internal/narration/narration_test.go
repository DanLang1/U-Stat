package narration

import (
	"context"
	"errors"
	"log/slog"
	"reflect"
	"strings"
	"testing"

	"github.com/DanLang1/ustat-api/internal/db"
)

const testDevice = "device-1"

type fakeStore struct {
	usage   db.NarrationUsageTodayRow
	counted []string
}

func (f *fakeStore) NarrationUsageToday(context.Context, string) (db.NarrationUsageTodayRow, error) {
	return f.usage, nil
}

func (f *fakeStore) CountNarration(_ context.Context, deviceID string) error {
	f.counted = append(f.counted, deviceID)
	return nil
}

type fakeTranscriber struct {
	words []Word
	err   error
}

func (f fakeTranscriber) Transcribe(context.Context, Recording, []string) ([]Word, error) {
	return f.words, f.err
}

type fakeReader struct {
	events []Event
	err    error
}

func (f fakeReader) ReadPlays(context.Context, []Phrase, Lineup) ([]Event, error) {
	return f.events, f.err
}

var (
	testLimits   = Limits{PerDevice: 2, Total: 10}
	testLineup   = Lineup{StartingSide: SideUs, Players: []string{"Ann", "Beth"}}
	heardWords   = []Word{{AtSeconds: 1.5, Text: "Ann"}, {AtSeconds: 1.9, Text: "scores"}}
	heardPhrases = []Phrase{{AtSeconds: 1.5, Text: "Ann to Beth"}}
)

func narrate(t *testing.T, store *fakeStore, transcriber Transcriber, reader PlayReader, lineup Lineup) ([]Event, error) {
	t.Helper()
	service := NewService(store, transcriber, reader, testLimits, slog.New(slog.DiscardHandler))
	return service.Narrate(t.Context(), testDevice, Recording{}, lineup)
}

func TestNarrateReturnsPlaysAndCountsTheRecording(t *testing.T) {
	store := &fakeStore{}
	want := []Event{{Side: SideUs, Result: "complete", Thrower: new("Ann"), Receiver: new("Beth")}}

	got, err := narrate(t, store, fakeTranscriber{words: heardWords}, fakeReader{events: want}, testLineup)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("events = %+v, want %+v", got, want)
	}
	if !reflect.DeepEqual(store.counted, []string{testDevice}) {
		t.Fatalf("counted = %v", store.counted)
	}
}

func TestNarrateSkipsReadingWhenNothingWasSaid(t *testing.T) {
	events, err := narrate(t, &fakeStore{}, fakeTranscriber{}, fakeReader{err: errors.New("was called")}, testLineup)
	if err != nil {
		t.Fatal(err)
	}
	if events == nil || len(events) != 0 {
		t.Fatalf("events = %#v, want an empty list", events)
	}
}

func TestNarrateRefusesPastTheLimits(t *testing.T) {
	for name, tc := range map[string]struct {
		usage db.NarrationUsageTodayRow
		want  error
	}{
		"device": {db.NarrationUsageTodayRow{Device: 2, Total: 2}, ErrDeviceLimit},
		"total":  {db.NarrationUsageTodayRow{Device: 0, Total: 10}, ErrDailyLimit},
	} {
		t.Run(name, func(t *testing.T) {
			store := &fakeStore{usage: tc.usage}
			_, err := narrate(t, store, fakeTranscriber{words: heardWords}, fakeReader{}, testLineup)
			if !errors.Is(err, tc.want) {
				t.Fatalf("err = %v, want %v", err, tc.want)
			}
			if len(store.counted) != 0 {
				t.Fatal("a refused recording was counted")
			}
		})
	}
}

func TestNarrateNamesTheStepThatFailed(t *testing.T) {
	down := errors.New("connection refused")
	for name, tc := range map[string]struct {
		transcriber fakeTranscriber
		reader      fakeReader
		want        error
	}{
		"speech":  {fakeTranscriber{err: down}, fakeReader{}, ErrSpeech},
		"reading": {fakeTranscriber{words: heardWords}, fakeReader{err: down}, ErrReading},
	} {
		t.Run(name, func(t *testing.T) {
			_, err := narrate(t, &fakeStore{}, tc.transcriber, tc.reader, testLineup)
			if !errors.Is(err, tc.want) || !errors.Is(err, down) {
				t.Fatalf("err = %v, want %v wrapping the cause", err, tc.want)
			}
		})
	}
}

func TestNarrateRejectsAnInvalidLineup(t *testing.T) {
	for name, lineup := range map[string]Lineup{
		"unknown side":        {StartingSide: "them", Players: []string{"Ann"}},
		"no players":          {StartingSide: SideUs},
		"too many players":    {StartingSide: SideUs, Players: strings.Split(strings.Repeat("Ann,", maxPlayers)+"Ann", ",")},
		"blank name":          {StartingSide: SideUs, Players: []string{""}},
		"overlong name":       {StartingSide: SideUs, Players: []string{strings.Repeat("a", maxNameLength+1)}},
		"holder not on field": {StartingSide: SideUs, Holder: new("Cara"), Players: []string{"Ann"}},
		"holder without disc": {StartingSide: SideOpponent, Holder: new("Ann"), Players: []string{"Ann"}},
	} {
		t.Run(name, func(t *testing.T) {
			store := &fakeStore{}
			_, err := narrate(t, store, fakeTranscriber{words: heardWords}, fakeReader{}, lineup)
			if !errors.Is(err, ErrInvalidLineup) {
				t.Fatalf("err = %v, want ErrInvalidLineup", err)
			}
			if len(store.counted) != 0 {
				t.Fatal("an invalid request was counted")
			}
		})
	}
}
