package narration

import (
	"bytes"
	"encoding/binary"
	"errors"
	"math"
	"os"
	"testing"
)

func TestUnpackRecordingReadsTheAppsCompressedWAV(t *testing.T) {
	// Written by the app from the tone below; a test there keeps the two in step.
	upload, err := os.ReadFile("testdata/tone.wav")
	if err != nil {
		t.Fatal(err)
	}

	recording, err := UnpackRecording(upload)
	if err != nil {
		t.Fatal(err)
	}

	const wavHeaderBytes = 44
	samples := make([]int16, (len(recording.Audio)-wavHeaderBytes)/sampleBytes)
	if _, err := binary.Decode(recording.Audio[wavHeaderBytes:], binary.LittleEndian, samples); err != nil {
		t.Fatal(err)
	}
	if want := 2 * blockSamples; len(samples) != want {
		t.Fatalf("%d samples, want %d", len(samples), want)
	}
	var toneEnergy, errorEnergy float64
	for i, sample := range samples {
		tone := 12000 * math.Sin(2*math.Pi*440*float64(i)/sampleRate)
		toneEnergy += tone * tone
		errorEnergy += (float64(sample) - tone) * (float64(sample) - tone)
	}
	if errorEnergy > toneEnergy/100 {
		t.Fatalf("error is %.1f%% of the tone", 100*errorEnergy/toneEnergy)
	}
}

func TestUnpackRecordingRejectsOtherFiles(t *testing.T) {
	compressed, err := os.ReadFile("testdata/tone.wav")
	if err != nil {
		t.Fatal(err)
	}
	for name, upload := range map[string][]byte{
		"empty":          nil,
		"no audio":       compressed[:uploadHeaderBytes],
		"cut off":        compressed[:len(compressed)-1],
		"not a WAV":      bytes.Repeat([]byte("x"), len(compressed)),
		"not compressed": bytes.Replace(compressed, []byte{imaADPCMFormat, 0}, []byte{pcmFormat, 0}, 1),
	} {
		if _, err := UnpackRecording(upload); !errors.Is(err, ErrUnsupportedAudio) {
			t.Errorf("%s: got %v", name, err)
		}
	}
}
