package narration

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"

	"github.com/anthropics/anthropic-sdk-go/v2/option"
)

func readPlaysFrom(t *testing.T, stopReason, answer string, lineup Lineup) ([]Event, string, error) {
	t.Helper()
	var requestBody string
	claude := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		requestBody = string(body)
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"type": "message", "role": "assistant", "stop_reason": stopReason,
			"content": []any{map[string]any{"type": "text", "text": answer}},
		})
	}))
	defer claude.Close()

	reader := NewClaudeReader("test-key", option.WithBaseURL(claude.URL))
	events, err := reader.ReadPlays(t.Context(), heardPhrases, lineup)
	return events, requestBody, err
}

func TestReadPlaysDecodesClaudesAnswer(t *testing.T) {
	answer := `{"events":[{"side":"us","result":"pickup","thrower":"Ann","receiver":null,"defender":null,"huck":false,"confidence":"low","note":"garbled","atSeconds":1.5}]}`

	events, _, err := readPlaysFrom(t, "end_turn", answer, testLineup)
	if err != nil {
		t.Fatal(err)
	}
	want := []Event{{
		Side: SideUs, Result: "pickup", Thrower: new("Ann"),
		Confidence: "low", Note: new("garbled"), AtSeconds: 1.5,
	}}
	if !reflect.DeepEqual(events, want) {
		t.Fatalf("events = %+v, want %+v", events, want)
	}
}

func TestReadPlaysDescribesThePoint(t *testing.T) {
	lineup := Lineup{StartingSide: SideUs, Holder: new("Beth"), Players: []string{"Ann", "Beth"}}

	_, request, err := readPlaysFrom(t, "end_turn", `{"events":[]}`, lineup)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{
		`Start: Our team has the disc; Beth is holding it.`,
		`Players on the field: Ann, Beth`,
		`[1.5] Ann to Beth`,
		`"enum":["Ann","Beth"]`,
	} {
		if !strings.Contains(request, want) {
			t.Errorf("request does not contain %q", want)
		}
	}
	if !strings.Contains(request, `"properties":{"side"`) {
		t.Error("the side is not the first field in the schema")
	}
}

func TestReadPlaysRejectsAnUnfinishedAnswer(t *testing.T) {
	for _, stopReason := range []string{"max_tokens", "refusal"} {
		if _, _, err := readPlaysFrom(t, stopReason, `{"events":[]}`, testLineup); err == nil {
			t.Errorf("ReadPlays accepted an answer that stopped with %q", stopReason)
		}
	}
}

func TestReadPlaysKeepsTheAPIsErrorTextOut(t *testing.T) {
	claude := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadRequest)
		_, _ = io.WriteString(w, `{"type":"error","error":{"type":"invalid_request_error","message":"bad enum: Ann, Beth"}}`)
	}))
	defer claude.Close()

	_, err := NewClaudeReader("test-key", option.WithBaseURL(claude.URL)).ReadPlays(t.Context(), heardPhrases, testLineup)

	if err == nil || strings.Contains(err.Error(), "Ann") || !strings.Contains(err.Error(), "400") {
		t.Fatalf("err = %v, want the status without the API's text", err)
	}
}

func TestDropRepeatedPassesKeepsTheHuckAndTheDoubt(t *testing.T) {
	pass := Event{
		Side: SideUs, Result: "complete", Thrower: new("Ann"), Receiver: new("Beth"),
		Huck: true, Confidence: "low", Note: new("garbled name"),
	}
	goal := Event{
		Side: SideUs, Result: "goal", Thrower: new("Ann"), Receiver: new("Beth"), Confidence: "high",
	}

	got := dropRepeatedPasses([]Event{pass, goal})

	want := pass
	want.Result = "goal"
	if !reflect.DeepEqual(got, []Event{want}) {
		t.Fatalf("got %+v, want one goal with the pass's huck and note", got)
	}
}

func TestDropRepeatedPasses(t *testing.T) {
	play := func(result, thrower, receiver string) Event {
		return Event{Side: SideUs, Result: result, Thrower: &thrower, Receiver: &receiver}
	}
	annToBeth := play("complete", "Ann", "Beth")
	for name, tc := range map[string]struct{ events, want []Event }{
		"pass that was then dropped": {
			[]Event{annToBeth, play("drop", "Ann", "Beth")},
			[]Event{play("drop", "Ann", "Beth")},
		},
		"pass that scored": {
			[]Event{annToBeth, play("goal", "Ann", "Beth")},
			[]Event{play("goal", "Ann", "Beth")},
		},
		"pass that was then blocked": {
			[]Event{annToBeth, play("block", "Ann", "Beth")},
			[]Event{play("block", "Ann", "Beth")},
		},
		"give and go": {
			[]Event{annToBeth, play("complete", "Beth", "Ann"), annToBeth},
			[]Event{annToBeth, play("complete", "Beth", "Ann"), annToBeth},
		},
	} {
		t.Run(name, func(t *testing.T) {
			if got := dropRepeatedPasses(tc.events); !reflect.DeepEqual(got, tc.want) {
				t.Fatalf("got %d plays, want %d", len(got), len(tc.want))
			}
		})
	}
}

func TestRulesExplainEveryResult(t *testing.T) {
	for result := range strings.FieldsSeq(playResults) {
		if !strings.Contains(rules, "\n- "+result+": ") {
			t.Errorf("rules.txt does not explain %q", result)
		}
	}
}
