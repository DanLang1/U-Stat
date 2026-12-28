package narration

import "strings"

const punctuation = ".,!?;:"

type Word struct {
	AtSeconds float64 `json:"atSeconds"`
	Text      string  `json:"text"`
}

type Phrase struct {
	AtSeconds float64
	Text      string
}

// splitIntoPhrases gives each play its own time, even when several are said in one breath.
func splitIntoPhrases(words []Word) []Phrase {
	var phrases []Phrase
	for i, word := range words {
		if i == 0 || startsPhrase(words[i-1], word) {
			phrases = append(phrases, Phrase(word))
			continue
		}
		phrases[len(phrases)-1].Text += " " + word.Text
	}
	return phrases
}

// A repeated word is often the only sign of a new pass ("Ann to Beth Beth to Cara"), because
// speech recognition leaves out punctuation at times.
func startsPhrase(previous, word Word) bool {
	last := strings.TrimRight(previous.Text, punctuation)
	return last != previous.Text || strings.EqualFold(last, strings.TrimRight(word.Text, punctuation))
}
