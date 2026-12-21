package roster

import "testing"

func TestNormalizePosition(t *testing.T) {
	for raw, want := range map[string]string{
		"Handler":                  "Handler",
		"Cutter":                   "Cutter",
		"Handler/Cutter":           "Hybrid",
		" handler  /  CUTTER ":     "Hybrid",
		"Defense (Handler)":        "Handler",
		"Defense (Cutter)":         "Cutter",
		"Defense (Cutter/Handler)": "Hybrid",
		"Defense (Handler/Cutter)": "Hybrid",
		"Whatever":                 "",
		"":                         "",
	} {
		if got := normalizePosition(raw); got != want {
			t.Errorf("normalizePosition(%q) = %q, want %q", raw, got, want)
		}
	}
}

func TestNormalizePronouns(t *testing.T) {
	for raw, want := range map[string]string{"H": "H", " s ": "S", "T": "", "": ""} {
		if got := normalizePronouns(raw); got != want {
			t.Errorf("normalizePronouns(%q) = %q, want %q", raw, got, want)
		}
	}
}

func TestBuildPlayerSplitsName(t *testing.T) {
	for fullName, want := range map[string][2]string{
		"Jane  Van der Doe": {"Jane", "Van der Doe"},
		"Jane":              {"Jane", ""},
	} {
		player := buildPlayer(Player{FullName: fullName})
		if player.FirstName != want[0] || player.LastName != want[1] {
			t.Errorf("buildPlayer(%q) names = %q, %q; want %q, %q",
				fullName, player.FirstName, player.LastName, want[0], want[1])
		}
	}
}

func TestParseNameFormat(t *testing.T) {
	for raw, want := range map[string]NameFormat{"full": FormatFull, "First": FormatFirst, "LAST": FormatLast} {
		if got, isValid := ParseNameFormat(raw); !isValid || got != want {
			t.Errorf("ParseNameFormat(%q) = %q, %v; want %q", raw, got, isValid, want)
		}
	}
	for _, raw := range []string{"", "middle"} {
		if _, isValid := ParseNameFormat(raw); isValid {
			t.Errorf("ParseNameFormat(%q) accepted", raw)
		}
	}
}
