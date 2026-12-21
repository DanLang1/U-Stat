package roster

import (
	"errors"
	"fmt"
	"io"
	"net/url"
	"strings"

	"github.com/PuerkitoBio/goquery"
	"golang.org/x/net/html/charset"
)

const primaryTableID = "CT_Main_0_ucTeamDetails_gvList"

var ErrRosterNotFound = errors.New("roster: no roster table on the page")

type Player struct {
	FullName string
	Position string
	Pronouns string
}

type Team struct {
	Name     string `json:"teamname,omitempty"`
	Division string `json:"division,omitempty"`
}

type Result struct {
	Team    Team
	Players []Player
}

func Parse(page io.Reader, contentType string, source *url.URL) (Result, error) {
	decoded, err := charset.NewReader(page, contentType)
	if err != nil {
		return Result{}, fmt.Errorf("decode page: %w", err)
	}
	doc, err := goquery.NewDocumentFromReader(decoded)
	if err != nil {
		return Result{}, fmt.Errorf("parse page: %w", err)
	}

	teamName := extractTeamName(doc)
	if teamName == "" {
		teamName = extractTeamNameFromTeamLink(doc, source)
	}
	team := Team{Name: teamName, Division: extractDivision(doc)}

	table := doc.Find(`table[id="` + primaryTableID + `"]`).First()
	if table.Length() == 0 {
		table = findFallbackTable(doc)
	}
	if table.Length() == 0 {
		return Result{}, ErrRosterNotFound
	}
	return Result{Team: team, Players: readPlayers(table)}, nil
}

func findFallbackTable(doc *goquery.Document) *goquery.Selection {
	return doc.Find("table").FilterFunction(func(_ int, table *goquery.Selection) bool {
		mentionsPlayer := false
		table.Find("th, td").EachWithBreak(func(_ int, cell *goquery.Selection) bool {
			mentionsPlayer = strings.Contains(strings.ToLower(strippedText(cell)), "player")
			return !mentionsPlayer
		})
		return mentionsPlayer
	}).First()
}

type columns struct {
	player, position, pronouns int
}

func readColumns(table *goquery.Selection) columns {
	found := columns{player: 1, position: -1, pronouns: -1}
	table.Find("tr").First().Find("th, td").Each(func(i int, cell *goquery.Selection) {
		header := normalizeHeader(strippedText(cell))
		switch {
		case header == "player":
			found.player = i
		case strings.Contains(header, "position"):
			found.position = i
		case strings.Contains(header, "pronoun"), header == "gender", header == "genderidentity", header == "hst":
			found.pronouns = i
		}
	})
	return found
}

func normalizeHeader(text string) string {
	return strings.Map(func(r rune) rune {
		if isAlnum(r) {
			return r
		}
		return -1
	}, strings.ToLower(text))
}

func readPlayers(table *goquery.Selection) []Player {
	cols := readColumns(table)
	cellText := func(cells *goquery.Selection, index int) string {
		if index < 0 || cells.Length() <= index {
			return ""
		}
		return strippedText(cells.Eq(index))
	}

	players := []Player{}
	table.Find("tr").Each(func(_ int, row *goquery.Selection) {
		cells := row.Find("td")
		name := cellText(cells, cols.player)
		if name == "" || name == "Player" {
			return
		}
		players = append(players, Player{
			FullName: name,
			Position: cellText(cells, cols.position),
			Pronouns: cellText(cells, cols.pronouns),
		})
	})
	return players
}

func cleanTeamName(raw string) string {
	name := normalizeSpaces(raw)
	if hasLowerPrefix(name, "team:") {
		name = strings.TrimSpace(name[len("team:"):])
	}
	for _, suffix := range []string{"| USA Ultimate", "- USA Ultimate"} {
		if trimmed, found := strings.CutSuffix(name, suffix); found {
			name = strings.TrimSpace(trimmed)
		}
	}
	if hasLowerSuffix(name, " roster") {
		name = strings.TrimSpace(name[:len(name)-len(" roster")])
	}
	if hasLowerPrefix(name, "roster - ") {
		name = strings.TrimSpace(name[len("roster - "):])
	}
	return name
}

func hasLowerPrefix(s, lowerPrefix string) bool {
	return len(s) >= len(lowerPrefix) && strings.ToLower(s[:len(lowerPrefix)]) == lowerPrefix
}

func hasLowerSuffix(s, lowerSuffix string) bool {
	return len(s) >= len(lowerSuffix) && strings.ToLower(s[len(s)-len(lowerSuffix):]) == lowerSuffix
}

func firstCleanName(elements *goquery.Selection) string {
	name := ""
	elements.EachWithBreak(func(_ int, element *goquery.Selection) bool {
		name = cleanTeamName(strippedText(element))
		return name == ""
	})
	return name
}

func extractTeamName(doc *goquery.Document) string {
	for _, id := range []string{
		"CT_Main_0_ucTeamDetails_lblTeamName",
		"CT_Main_0_ucTeamDetails_lblName",
		"CT_Main_0_lblTeamName",
	} {
		if name := firstCleanName(doc.Find(`[id="` + id + `"]`).First()); name != "" {
			return name
		}
	}

	detailNodes := doc.Find(`[id^="CT_Main_0_ucTeamDetails_"]`).FilterFunction(
		func(_ int, element *goquery.Selection) bool {
			id, _ := element.Attr("id")
			return strings.Contains(id, "lblTeam") || strings.Contains(id, "hlTeam") || strings.Contains(id, "lblName")
		},
	)
	if name := firstCleanName(detailNodes); name != "" {
		return name
	}

	return firstCleanName(doc.Find("div.profile_area.event-profile div.profile_info h4").First())
}

func extractDivision(doc *goquery.Document) string {
	genderDivision := doc.Find(`[id="CT_Main_0_ucTeamDetails_dlGenderDivision"]`).First()
	if division := normalizeSpaces(strippedText(genderDivision.Find("dd").First())); division != "" {
		return division
	}

	division := ""
	doc.Find("div.profile_area.event-profile div.profile_info dl").EachWithBreak(
		func(_ int, list *goquery.Selection) bool {
			term, definition := list.Find("dt").First(), list.Find("dd").First()
			if term.Length() == 0 || definition.Length() == 0 {
				return true
			}
			label := strings.ToLower(strings.TrimRight(normalizeSpaces(strippedText(term)), ":"))
			if label == "gender division" {
				division = normalizeSpaces(strippedText(definition))
			}
			return division == ""
		},
	)
	if division != "" {
		return division
	}

	title := normalizeSpaces(strippedText(doc.Find("div.section_header h2.title").First()))
	if _, division, hasDash := strings.CutLast(title, "-"); hasDash {
		return normalizeSpaces(division)
	}
	return ""
}

type teamIdentifier struct {
	key, value string
}

func teamIdentifierFromURL(teamURL *url.URL) (teamIdentifier, bool) {
	for key, values := range teamURL.Query() {
		if !isTeamIDKey(key) {
			continue
		}
		value := strings.ToLower(strings.TrimSpace(strings.ReplaceAll(values[0], " ", "+")))
		if value != "" {
			return teamIdentifier{key: strings.ToLower(key), value: value}, true
		}
	}
	return teamIdentifier{}, false
}

func extractTeamNameFromTeamLink(doc *goquery.Document, source *url.URL) string {
	sourceTeam, hasIdentifier := teamIdentifierFromURL(source)
	if !hasIdentifier {
		return ""
	}
	teamLinks := doc.Find("a[href]").FilterFunction(func(_ int, anchor *goquery.Selection) bool {
		href, _ := anchor.Attr("href")
		link, err := url.Parse(href)
		if err != nil {
			return false
		}
		path := strings.ToLower(link.Path)
		isTeamPage := strings.Contains(path, "/teams/info/") ||
			strings.Contains(path, "/teams/events/eventteam/") ||
			strings.Contains(path, "/events/teams/")
		if !isTeamPage {
			return false
		}
		identifier, found := teamIdentifierFromURL(link)
		return found && identifier == sourceTeam
	})
	return firstCleanName(teamLinks)
}
