package narration

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/textproto"
)

const maxTranscriptBytes = 1 << 20

type MacTranscriber struct {
	baseURL string
	client  *http.Client
}

func NewMacTranscriber(baseURL string) *MacTranscriber {
	return &MacTranscriber{baseURL: baseURL, client: &http.Client{}}
}

func (t *MacTranscriber) Transcribe(
	ctx context.Context, recording Recording, players []string,
) ([]Line, error) {
	body, contentType, err := buildTranscribeForm(recording, players)
	if err != nil {
		return nil, err
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, t.baseURL+"/transcribe", body)
	if err != nil {
		return nil, err
	}
	request.Header.Set("Content-Type", contentType)

	response, err := t.client.Do(request)
	if err != nil {
		return nil, err
	}
	defer func() { _ = response.Body.Close() }()
	if response.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("speech server returned HTTP %d", response.StatusCode)
	}

	var transcript struct {
		Lines []Line `json:"lines"`
	}
	limited := http.MaxBytesReader(nil, response.Body, maxTranscriptBytes)
	if err := json.NewDecoder(limited).Decode(&transcript); err != nil {
		return nil, fmt.Errorf("decode transcript: %w", err)
	}
	return transcript.Lines, nil
}

func buildTranscribeForm(recording Recording, players []string) (*bytes.Buffer, string, error) {
	playersJSON, err := json.Marshal(players)
	if err != nil {
		return nil, "", err
	}
	body := &bytes.Buffer{}
	form := multipart.NewWriter(body)
	if err := form.WriteField("players", string(playersJSON)); err != nil {
		return nil, "", err
	}
	audio, err := form.CreatePart(textproto.MIMEHeader{
		"Content-Disposition": {`form-data; name="audio"; filename="recording"`},
		"Content-Type":        {recording.ContentType},
	})
	if err != nil {
		return nil, "", err
	}
	if _, err := audio.Write(recording.Audio); err != nil {
		return nil, "", err
	}
	if err := form.Close(); err != nil {
		return nil, "", err
	}
	return body, form.FormDataContentType(), nil
}
