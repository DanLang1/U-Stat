package narration

import (
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/anthropics/anthropic-sdk-go/v2"
	"github.com/anthropics/anthropic-sdk-go/v2/option"
)

const (
	readingModel     = anthropic.ModelClaudeHaiku5_5
	maxReadingTokens = 20000
	lowConfidence    = "low"
)

//go:embed rules.txt
var rules string

//go:embed play_results.txt
var playResults string

type ClaudeReader struct {
	client anthropic.Client
}

func NewClaudeReader(apiKey string, options ...option.RequestOption) *ClaudeReader {
	options = append([]option.RequestOption{option.WithAPIKey(apiKey)}, options...)
	return &ClaudeReader{client: anthropic.NewClient(options...)}
}

func (r *ClaudeReader) ReadPlays(ctx context.Context, phrases []Phrase, lineup Lineup) ([]Event, error) {
	message, err := r.client.Messages.New(ctx, anthropic.MessageNewParams{
		Model:     readingModel,
		MaxTokens: maxReadingTokens,
		System:    []anthropic.TextBlockParam{{Text: rules}},
		Messages: []anthropic.MessageParam{
			anthropic.NewUserMessage(anthropic.NewTextBlock(describePoint(phrases, lineup))),
		},
		OutputConfig: anthropic.OutputConfigParam{
			Effort: anthropic.OutputConfigEffortMedium,
			Format: anthropic.JSONOutputFormatParam{Schema: playsSchema(lineup.Players)},
		},
	})
	if err != nil {
		return nil, withoutRequestDetails(err)
	}
	if message.StopReason != anthropic.StopReasonEndTurn {
		return nil, fmt.Errorf("claude stopped early: %s", message.StopReason)
	}

	var answer struct {
		Events []Event `json:"events"`
	}
	if err := json.Unmarshal([]byte(messageText(message)), &answer); err != nil {
		return nil, errors.New("claude's answer was not a list of plays")
	}
	return dropRepeatedPasses(answer.Events), nil
}

func withoutRequestDetails(err error) error {
	apiErr, isAPIErr := errors.AsType[*anthropic.Error](err)
	if !isAPIErr {
		return err
	}
	return fmt.Errorf("claude returned HTTP %d (request %s)", apiErr.StatusCode, apiErr.RequestID)
}

func messageText(message *anthropic.Message) string {
	var text strings.Builder
	for _, block := range message.Content {
		if textBlock, isText := block.AsAny().(anthropic.TextBlock); isText {
			text.WriteString(textBlock.Text)
		}
	}
	return text.String()
}

func describePoint(phrases []Phrase, lineup Lineup) string {
	var text strings.Builder
	fmt.Fprintf(&text, "Start: %s\n", describeStart(lineup))
	fmt.Fprintf(&text, "Players on the field: %s\n", strings.Join(lineup.Players, ", "))
	text.WriteString("Transcript:")
	for _, phrase := range phrases {
		fmt.Fprintf(&text, " [%g] %s", phrase.AtSeconds, phrase.Text)
	}
	return text.String()
}

func describeStart(lineup Lineup) string {
	switch {
	case lineup.Holder != nil:
		return fmt.Sprintf("Our team has the disc; %s is holding it.", *lineup.Holder)
	case lineup.StartingSide == SideUs:
		return "Our team has the disc (nobody has picked it up yet)."
	default:
		return "The opponent has the disc."
	}
}

type eventProperties struct {
	Side       any `json:"side"`
	Result     any `json:"result"`
	Thrower    any `json:"thrower"`
	Receiver   any `json:"receiver"`
	Defender   any `json:"defender"`
	Huck       any `json:"huck"`
	Confidence any `json:"confidence"`
	Note       any `json:"note"`
	AtSeconds  any `json:"atSeconds"`
}

func playsSchema(players []string) map[string]any {
	playerName := nullable(map[string]any{"enum": players})
	event := map[string]any{
		"type": "object",
		"properties": eventProperties{
			Side:       map[string]any{"enum": []Side{SideUs, SideOpponent}},
			Result:     map[string]any{"enum": strings.Fields(playResults)},
			Thrower:    playerName,
			Receiver:   playerName,
			Defender:   playerName,
			Huck:       map[string]any{"type": "boolean"},
			Confidence: map[string]any{"enum": []string{"high", lowConfidence}},
			Note:       nullable(map[string]any{"type": "string"}),
			AtSeconds:  map[string]any{"type": "number"},
		},
		"required": []string{
			"side", "result", "thrower", "receiver", "defender",
			"huck", "confidence", "note", "atSeconds",
		},
		"additionalProperties": false,
	}
	return map[string]any{
		"type":                 "object",
		"properties":           map[string]any{"events": map[string]any{"type": "array", "items": event}},
		"required":             []string{"events"},
		"additionalProperties": false,
	}
}

func nullable(schema map[string]any) map[string]any {
	return map[string]any{"anyOf": []any{schema, map[string]any{"type": "null"}}}
}

func dropRepeatedPasses(events []Event) []Event {
	kept := make([]Event, 0, len(events))
	for _, event := range events {
		last := len(kept) - 1
		if last < 0 || kept[last].Result != "complete" || !isSameThrow(kept[last], event) {
			kept = append(kept, event)
			continue
		}
		pass := kept[last]
		event.Huck = event.Huck || pass.Huck
		if pass.Confidence == lowConfidence && event.Confidence != lowConfidence {
			event.Confidence, event.Note = pass.Confidence, pass.Note
		}
		kept[last] = event
	}
	return kept
}

func isSameThrow(pass, next Event) bool {
	return next.Side == SideUs && next.Result != "pickup" &&
		equalNames(pass.Thrower, next.Thrower) &&
		equalNames(pass.Receiver, next.Receiver)
}

func equalNames(a, b *string) bool {
	if a == nil || b == nil {
		return a == b
	}
	return *a == *b
}
