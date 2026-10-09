package main

import (
	"reflect"
	"testing"
)

// listWikitext is a cut-down copy of the list's sortable table, with the
// row shapes that need care: a template in the height, cells continued on
// the next line, a link with a suffix, attributes on cells.
const listWikitext = `== Die zehn höchsten Schweizer Berge ==
{| class="wikitable sortable"
|-
| [[Datei:Monte Rosa.jpg|80px]]|| [[Dufourspitze]] || style="text-align:center"|4634|||[[Kanton Wallis|Wallis]]||align="center"|[[Monte Rosa]]||
|}

== Sortierbare Liste ==
{| class="wikitable sortable"
|- class="hintergrundfarbe5"
! class="unsortable"| Bild
! Gipfel !!data-sort-type="number"| [[Meter über Meer|Höhe]] !! Typ !! Region !! Massiv
|-
| [[Datei:Albiskette.jpg|80px|Albiskette vom Uetliberg]]
| [[Albis]], Bürglen
|align="center"| {{0}}916 m
| Hauptgipfel
|align="center"| [[Mittelland (Schweiz)|Mittelland]]
|align="center"| [[Albis]]kette
|-
|[[Datei:Ober Gabelhorn depuis Sorebois.jpg|rahmenlos|80x80px]]
|[[Ober Gabelhorn]]
| align="center" |4063 m
|Nebengipfel
| align="center" |[[Walliser Alpen]]
| align="center" |[[Weisshorngruppe]]
| align="center" |3,1
[[Zinalrothorn]]
|-
|
| [[Rigi]]-Kulm
|align="center"| 1797 m
| Hauptgipfel
|align="center"| Voralpen
|align="center"| Rigi<ref>a source</ref>
|}

== Die höchsten Berge der Schweizer Kantone ==
`

func TestParseList(t *testing.T) {
	rows, err := parseList(listWikitext)
	if err != nil {
		t.Fatal(err)
	}
	want := []row{
		{name: "Albis, Bürglen", height: "916", region: "Mittelland", massif: "Albiskette", article: "Albis", imageFile: "Albiskette.jpg"},
		{name: "Ober Gabelhorn", height: "4063", region: "Walliser Alpen", massif: "Weisshorngruppe", article: "Ober Gabelhorn",
			imageFile: "Ober Gabelhorn depuis Sorebois.jpg"},
		{name: "Rigi-Kulm", height: "1797", region: "Voralpen", massif: "Rigi", article: "Rigi"},
	}
	if !reflect.DeepEqual(rows, want) {
		t.Errorf("parseList =\n%+v\nwant\n%+v", rows, want)
	}
}

func TestSlug(t *testing.T) {
	for in, want := range map[string]string{"Hüser": "hueser", "Rigi-Kulm": "rigi-kulm", "Monte San Salvatore": "monte-san-salvatore"} {
		if got := slug(in); got != want {
			t.Errorf("slug(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestSameName(t *testing.T) {
	if sameName("Rigi-Kulm") != sameName("Rigi  Kulm") {
		t.Error("a hyphen and a space should match")
	}
}
