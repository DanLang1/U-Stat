package roster

import (
	"errors"
	"net/url"
	"reflect"
	"strings"
	"testing"
)

const (
	plainTeamURL   = "https://play.usaultimate.org/teams/events/Eventteam/?TeamId=abc"
	encodedTeamURL = "https://play.usaultimate.org/teams/events/Eventteam/" +
		"?TeamId=AUIJKvW%2b8kGEnJ2A05OnrrzyhU365Ar8DykGbgKHJ7A%3d"
)

func mustParseURL(t *testing.T, raw string) *url.URL {
	t.Helper()
	parsed, err := url.Parse(raw)
	if err != nil {
		t.Fatal(err)
	}
	return parsed
}

func parse(t *testing.T, page, sourceURL string) Result {
	t.Helper()
	result, err := Parse(strings.NewReader(page), "text/html; charset=utf-8", mustParseURL(t, sourceURL))
	if err != nil {
		t.Fatalf("Parse: %v", err)
	}
	return result
}

func TestParseReadsPrimaryTable(t *testing.T) {
	page := `
	<span id='CT_Main_0_ucTeamDetails_lblTeamName'>Example Team</span>
	<table id='CT_Main_0_ucTeamDetails_gvList'>
	  <tr><th>#</th><th>Player</th><th>Position</th><th>Pronouns</th></tr>
	  <tr><td>1</td><td>Jane Doe</td><td>Handler</td><td>H</td></tr>
	  <tr><td>2</td><td>John Doe</td><td>Cutter</td><td>S</td></tr>
	</table>`
	want := Result{
		Team: Team{Name: "Example Team"},
		Players: []Player{
			{FullName: "Jane Doe", Position: "Handler", Pronouns: "H"},
			{FullName: "John Doe", Position: "Cutter", Pronouns: "S"},
		},
	}
	if got := parse(t, page, plainTeamURL); !reflect.DeepEqual(got, want) {
		t.Fatalf("Parse = %+v, want %+v", got, want)
	}
}

func TestParseFallsBackToTableWithPlayerHeader(t *testing.T) {
	page := `
	<h1>Page Heading</h1>
	<a href='/teams/info/?TeamId=abc'>Example Team</a>
	<table id='other'>
	  <tr><th>Num</th><th>Player</th><th>Role</th><th>H/S/T</th></tr>
	  <tr><td>4</td><td>Jane Doe</td><td>O</td><td>T</td></tr>
	</table>`
	want := Result{
		Team:    Team{Name: "Example Team"},
		Players: []Player{{FullName: "Jane Doe", Pronouns: "T"}},
	}
	if got := parse(t, page, plainTeamURL); !reflect.DeepEqual(got, want) {
		t.Fatalf("Parse = %+v, want %+v", got, want)
	}
}

const singlePlayerTable = `
	<table id='CT_Main_0_ucTeamDetails_gvList'>
	  <tr><th>#</th><th>Player</th></tr>
	  <tr><td>1</td><td>Jane Doe</td></tr>
	</table>`

func TestParseTeamName(t *testing.T) {
	for name, tc := range map[string]struct {
		page      string
		sourceURL string
		want      string
	}{
		"link to the same team, not the page heading": {
			`<h1>Page Heading</h1>
			<a href='/teams/info/?TeamId=AUIJKvW%2b8kGEnJ2A05OnrrzyhU365Ar8DykGbgKHJ7A%3d'>Example Team</a>`,
			encodedTeamURL, "Example Team",
		},
		"ignores IDs that only mention a team name": {
			`<span id='Random_TeamName_Cell'>Page Heading</span>
			<a href='/teams/events/Eventteam/?TeamId=AUIJKvW%2b8kGEnJ2A05OnrrzyhU365Ar8DykGbgKHJ7A%3d'>Example Team</a>`,
			encodedTeamURL, "Example Team",
		},
		"ignores links to other teams": {
			`<a href='/teams/info/?TeamId=someoneelse'>Other</a>`,
			plainTeamURL, "",
		},
		"profile header": {
			`<div class='profile_area event-profile'><div class='profile_info'><h4>Example Team</h4></div></div>`,
			plainTeamURL, "Example Team",
		},
		"team details label with prefix and site suffix": {
			`<span id='CT_Main_0_ucTeamDetails_hlTeamLink'>Team:  Example   Team | USA Ultimate</span>`,
			plainTeamURL, "Example Team",
		},
		"roster wording around the name": {
			`<span id='CT_Main_0_lblTeamName'>Roster - Example Team Roster</span>`,
			plainTeamURL, "Example Team",
		},
	} {
		t.Run(name, func(t *testing.T) {
			if got := parse(t, tc.page+singlePlayerTable, tc.sourceURL).Team.Name; got != tc.want {
				t.Fatalf("team name = %q, want %q", got, tc.want)
			}
		})
	}
}

func TestParseDivision(t *testing.T) {
	for name, tc := range map[string]struct {
		page string
		want string
	}{
		"gender division list": {
			`<div class='profile_area event-profile'><div class='profile_info'><h4>Example Team</h4></div></div>
			<dl id='CT_Main_0_ucTeamDetails_dlGenderDivision'><dt>Gender Division:</dt><dd>Mixed</dd></dl>`,
			"Mixed",
		},
		"profile info list": {
			`<div class='profile_area event-profile'><div class='profile_info'>
			<dl><dt>Competition Level:</dt><dd>Club</dd></dl>
			<dl><dt>Gender  Division:</dt><dd> Women </dd></dl></div></div>`,
			"Women",
		},
		"section title": {
			`<div class='section_header'><h2 class='title'>Roster - Men</h2></div>`,
			"Men",
		},
	} {
		t.Run(name, func(t *testing.T) {
			if got := parse(t, tc.page+singlePlayerTable, plainTeamURL).Team.Division; got != tc.want {
				t.Fatalf("division = %q, want %q", got, tc.want)
			}
		})
	}
}

func TestParseJoinsCellTextWithoutSpaces(t *testing.T) {
	page := `
	<table id='CT_Main_0_ucTeamDetails_gvList'>
	  <tr><th>#</th><th>Player</th><th>Position</th></tr>
	  <tr><td>1</td><td> <a href='#'> Jane&nbsp;</a> <span>Doe</span><script>x()</script></td><td>Cutter</td></tr>
	  <tr><td>2</td><td>  </td><td>Handler</td></tr>
	</table>`
	want := []Player{{FullName: "JaneDoe", Position: "Cutter"}}
	if got := parse(t, page, plainTeamURL).Players; !reflect.DeepEqual(got, want) {
		t.Fatalf("players = %+v, want %+v", got, want)
	}
}

func TestParseMissingTableIsRosterNotFound(t *testing.T) {
	_, err := Parse(strings.NewReader("<html><body><p>No roster table</p></body></html>"), "", mustParseURL(t, plainTeamURL))
	if !errors.Is(err, ErrRosterNotFound) {
		t.Fatalf("err = %v, want ErrRosterNotFound", err)
	}
}

func TestParseDecodesDeclaredCharset(t *testing.T) {
	page := "<meta charset='windows-1252'>" +
		"<table id='CT_Main_0_ucTeamDetails_gvList'><tr><th>#</th><th>Player</th></tr>" +
		"<tr><td>1</td><td>Jos\xe9 Doe</td></tr></table>"
	result, err := Parse(strings.NewReader(page), "text/html", mustParseURL(t, plainTeamURL))
	if err != nil {
		t.Fatal(err)
	}
	if got := result.Players[0].FullName; got != "José Doe" {
		t.Fatalf("name = %q, want José Doe", got)
	}
}
