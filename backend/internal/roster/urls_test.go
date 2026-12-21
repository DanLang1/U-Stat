package roster

import (
	"errors"
	"testing"
)

func TestParseTargetURLNormalizesTheQuery(t *testing.T) {
	for name, tc := range map[string]struct {
		raw  string
		want string
	}{
		"encoded team ID is kept": {
			"https://play.usaultimate.org/teams/events/Eventteam/?TeamId=dQ7%2BOtwyGnEFjV8yjT70TgMN%2FEBfSxnQX1O9DC6WIiA%3D",
			"https://play.usaultimate.org/teams/events/Eventteam/?TeamId=dQ7%2BOtwyGnEFjV8yjT70TgMN%2FEBfSxnQX1O9DC6WIiA%3D",
		},
		"lowercase escapes come back uppercase": {
			"https://play.usaultimate.org/events/teams/?EventTeamId=Whgao7iWlmSkfCsAmAT9SodSGb2I2xR4cRkqnWyEzew%3d",
			"https://play.usaultimate.org/events/teams/?EventTeamId=Whgao7iWlmSkfCsAmAT9SodSGb2I2xR4cRkqnWyEzew%3D",
		},
		"unencoded plus in a team ID survives": {
			"https://play.usaultimate.org/teams/events/Eventteam/?T=P&TeamId=dQ7+Ot/w=",
			"https://play.usaultimate.org/teams/events/Eventteam/?T=P&TeamId=dQ7%2BOt%2Fw%3D",
		},
		"space in a team ID becomes plus": {
			"https://play.usaultimate.org/teams/events/Eventteam/?TeamId=dQ7 Ot",
			"https://play.usaultimate.org/teams/events/Eventteam/?TeamId=dQ7%2BOt",
		},
		"plus elsewhere is a space": {
			"https://play.usaultimate.org/x?name=a+b&teamid=c+d",
			"https://play.usaultimate.org/x?name=a+b&teamid=c%2Bd",
		},
		"blank values, repeated keys, fragment": {
			"https://play.usaultimate.org/x?a=&a=2&b#top",
			"https://play.usaultimate.org/x?a=&a=2&b=#top",
		},
		"malformed escape dropped": {
			"https://play.usaultimate.org/x?a=%zz",
			"https://play.usaultimate.org/x",
		},
		"no query is unchanged": {
			"https://play.usaultimate.org/teams/",
			"https://play.usaultimate.org/teams/",
		},
	} {
		t.Run(name, func(t *testing.T) {
			got, err := parseTargetURL(tc.raw)
			if err != nil {
				t.Fatal(err)
			}
			if got.String() != tc.want {
				t.Fatalf("parseTargetURL = %q, want %q", got, tc.want)
			}
		})
	}
}

func TestParseTargetURLChecksSchemeAndHost(t *testing.T) {
	for raw, want := range map[string]error{
		"https://play.usaultimate.org/teams/events/Eventteam/?TeamId=abc": nil,
		"HTTPS://Play.USAUltimate.org:443/x":                              nil,
		"https://user@play.usaultimate.org/x":                             nil,
		"http://play.usaultimate.org/x":                                   ErrNotHTTPS,
		"play.usaultimate.org/x":                                          ErrNotHTTPS,
		"https://example.com/x":                                           ErrHostNotAllowed,
		"https://play.usaultimate.org.example.com/x":                      ErrHostNotAllowed,
		"https://play.usaultimate.org@example.com/x":                      ErrHostNotAllowed,
		"https:/play.usaultimate.org/x":                                   ErrHostNotAllowed,
		"https://evil.com[play.usaultimate.org]/":                         ErrHostNotAllowed,
		`https://evil.com\@play.usaultimate.org/`:                         ErrHostNotAllowed,
		"https://evil.com\t@play.usaultimate.org/":                        ErrHostNotAllowed,
	} {
		if _, got := parseTargetURL(raw); !errors.Is(got, want) {
			t.Errorf("parseTargetURL(%q) = %v, want %v", raw, got, want)
		}
	}
}
