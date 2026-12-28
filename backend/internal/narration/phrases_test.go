package narration

import (
	"slices"
	"strings"
	"testing"
)

// timeWords gives each word the time of its place in the sentence: 0, 1, 2 and so on.
func timeWords(sentence string) []Word {
	var words []Word
	for i, text := range strings.Fields(sentence) {
		words = append(words, Word{AtSeconds: float64(i), Text: text})
	}
	return words
}

func TestSplitIntoPhrases(t *testing.T) {
	tests := map[string]struct {
		heard string
		want  []Phrase
	}{
		"nothing heard": {"", nil},
		"sentences": {
			"Ann to Beth. Beth scores!",
			[]Phrase{{0, "Ann to Beth."}, {3, "Beth scores!"}},
		},
		"commas": {
			"Ann to Beth, Beth to Cara",
			[]Phrase{{0, "Ann to Beth,"}, {3, "Beth to Cara"}},
		},
		"no punctuation": {
			"ann to beth Beth to cara cara throws it away",
			[]Phrase{{0, "ann to beth"}, {3, "Beth to cara"}, {6, "cara throws it away"}},
		},
	}
	for name, test := range tests {
		t.Run(name, func(t *testing.T) {
			if got := splitIntoPhrases(timeWords(test.heard)); !slices.Equal(got, test.want) {
				t.Fatalf("phrases = %+v, want %+v", got, test.want)
			}
		})
	}
}
