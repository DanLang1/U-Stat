package narration

import (
	"io"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"
)

func TestMacTranscriberSendsTheRecordingAndNames(t *testing.T) {
	speechServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		file, header, err := r.FormFile("audio")
		if err != nil {
			t.Error(err)
			return
		}
		audio, _ := io.ReadAll(file)
		if string(audio) != "sound" || header.Header.Get("Content-Type") != "audio/mp4" {
			t.Errorf("audio = %q (%s)", audio, header.Header.Get("Content-Type"))
		}
		if players := r.FormValue("players"); players != `["Ann","Zoë"]` {
			t.Errorf("players = %s", players)
		}
		_, _ = io.WriteString(w, `{"words":[{"atSeconds":1.5,"text":"Ann"},{"atSeconds":1.9,"text":"scores"}]}`)
	}))
	defer speechServer.Close()

	words, err := NewMacTranscriber(speechServer.URL).Transcribe(
		t.Context(), Recording{Audio: []byte("sound"), ContentType: "audio/mp4"}, []string{"Ann", "Zoë"},
	)
	if err != nil {
		t.Fatal(err)
	}
	if want := []Word{{1.5, "Ann"}, {1.9, "scores"}}; !slices.Equal(words, want) {
		t.Fatalf("words = %+v", words)
	}
}

func TestMacTranscriberReportsAFailedRequest(t *testing.T) {
	speechServer := httptest.NewServer(http.NotFoundHandler())
	defer speechServer.Close()

	if _, err := NewMacTranscriber(speechServer.URL).Transcribe(t.Context(), Recording{}, nil); err == nil {
		t.Fatal("Transcribe succeeded on HTTP 404")
	}
}
