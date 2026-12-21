package roster

import (
	"strings"
	"unicode"

	"github.com/PuerkitoBio/goquery"
	"golang.org/x/net/html"
)

func normalizeSpaces(s string) string {
	return strings.Join(strings.Fields(s), " ")
}

func strippedText(selection *goquery.Selection) string {
	var b strings.Builder
	var visit func(node *html.Node)
	visit = func(node *html.Node) {
		switch node.Type {
		case html.TextNode:
			b.WriteString(strings.TrimSpace(node.Data))
			return
		case html.ElementNode:
			if node.Data == "script" || node.Data == "style" || node.Data == "template" {
				return
			}
		}
		for child := node.FirstChild; child != nil; child = child.NextSibling {
			visit(child)
		}
	}
	for _, node := range selection.Nodes {
		visit(node)
	}
	return b.String()
}

func isAlnum(r rune) bool {
	return unicode.IsLetter(r) || unicode.IsNumber(r)
}
