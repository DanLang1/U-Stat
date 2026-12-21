package roster

import (
	"strings"
)

type NameFormat string

const (
	FormatFull  NameFormat = "full"
	FormatFirst NameFormat = "first"
	FormatLast  NameFormat = "last"
)

func ParseNameFormat(raw string) (NameFormat, bool) {
	format := NameFormat(strings.ToLower(raw))
	switch format {
	case FormatFull, FormatFirst, FormatLast:
		return format, true
	}
	return "", false
}

type FullPlayer struct {
	Name      string `json:"name"`
	FirstName string `json:"first_name"`
	LastName  string `json:"last_name"`
	Position  string `json:"position,omitempty"`
	Pronouns  string `json:"pronouns,omitempty"`
}

type FullResponse struct {
	Count   int          `json:"count"`
	Team    Team         `json:"team"`
	Players []FullPlayer `json:"players"`
}

type FormattedPlayer struct {
	Name     string `json:"name"`
	Position string `json:"position,omitempty"`
	Pronouns string `json:"pronouns,omitempty"`
}

type FormattedResponse struct {
	Count   int               `json:"count"`
	Format  NameFormat        `json:"format"`
	Team    Team              `json:"team"`
	Players []FormattedPlayer `json:"players"`
}

func BuildResponse(result Result, format NameFormat) any {
	players := make([]FullPlayer, len(result.Players))
	for i, player := range result.Players {
		players[i] = buildPlayer(player)
	}
	if format == FormatFull {
		return FullResponse{Count: len(players), Team: result.Team, Players: players}
	}

	formatted := make([]FormattedPlayer, len(players))
	for i, player := range players {
		name := player.FirstName
		if format == FormatLast {
			name = player.LastName
		}
		formatted[i] = FormattedPlayer{Name: name, Position: player.Position, Pronouns: player.Pronouns}
	}
	return FormattedResponse{Count: len(formatted), Format: format, Team: result.Team, Players: formatted}
}

func buildPlayer(player Player) FullPlayer {
	words := strings.Fields(player.FullName)
	built := FullPlayer{
		Name:     strings.Join(words, " "),
		Position: normalizePosition(player.Position),
		Pronouns: normalizePronouns(player.Pronouns),
	}
	if len(words) > 0 {
		built.FirstName = words[0]
		built.LastName = strings.Join(words[1:], " ")
	}
	return built
}

var positionsByLabel = map[string]string{
	"handler":                    "Handler",
	"cutter":                     "Cutter",
	"handler/cutter":             "Hybrid",
	"handler / cutter":           "Hybrid",
	"defense (handler)":          "Handler",
	"defense (cutter)":           "Cutter",
	"defense (cutter/handler)":   "Hybrid",
	"defense (handler/cutter)":   "Hybrid",
	"defense (handler / cutter)": "Hybrid",
}

func normalizePosition(raw string) string {
	return positionsByLabel[strings.ToLower(normalizeSpaces(raw))]
}

func normalizePronouns(raw string) string {
	code := strings.ToUpper(strings.TrimSpace(raw))
	if code == "H" || code == "S" {
		return code
	}
	return ""
}
