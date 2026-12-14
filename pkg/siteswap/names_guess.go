package siteswap

import (
	"regexp"
	"strconv"
	"strings"
)

// propCountPrefix matches a trick name's leading prop count: "5 ball",
// "4 balls", "4b", "3 club", ...
var propCountPrefix = regexp.MustCompile(`(?i)^\s*(\d+)\s*(?:balls?|b|clubs?|rings?)\b`)

// notationToken matches a word that could be written siteswap: throws,
// sync and multiplex brackets, x, * and commas, with at least one digit
// (letter-only words like "box" are almost always valid patterns).
var notationToken = regexp.MustCompile(`^[0-9a-z()\[\],*!]*[0-9][0-9a-z()\[\],*!]*$`)

// nameWordSynonyms folds the ways trick names spell the same thing.
var nameWordSynonyms = map[string]string{
	"1": "one", "2": "two", "3": "three", "handed": "hand", "synchronous": "sync",
}

// nameStopWords carry no meaning for matching a name.
var nameStopWords = map[string]bool{
	"ball": true, "balls": true, "b": true, "in": true, "a": true, "the": true, "with": true,
	"async": true, "asynchronous": true, "pattern": true,
}

// nameWords is a name's meaningful words, lowercased and folded.
func nameWords(name string) map[string]bool {
	words := map[string]bool{}
	for _, w := range strings.FieldsFunc(strings.ToLower(name), func(r rune) bool {
		return (r < 'a' || r > 'z') && (r < '0' || r > '9')
	}) {
		if nameStopWords[w] {
			continue
		}
		if syn, ok := nameWordSynonyms[w]; ok {
			w = syn
		}
		words[w] = true
	}
	return words
}

// namedCandidates are siteswaps of a family names.go can name, for props
// props: what a name like "5 ball half shower" may refer to.
func namedCandidates(props int) []string {
	h := func(n int) string { return Height(n).String() }
	n := props
	candidates := []string{h(n), h(2*n) + "0"}
	for low := 1; low < n; low++ {
		candidates = append(candidates, h(2*n-low)+h(low))
	}
	if n%2 == 0 {
		candidates = append(candidates,
			"("+h(n)+","+h(n)+")",
			h(n+2)+h(n+2)+h(n-2)+h(n-2),
		)
	}
	if n == 3 {
		candidates = append(candidates, "(4,2x)(2x,4)")
	}
	if n >= 2 {
		candidates = append(candidates, h(n+2)+h(n-1)+h(n-1), strings.Repeat(h(n+1), n)+"0")
	}
	return candidates
}

// GuessFromName makes a best-effort guess at a trick's siteswap from its
// name, as jugglers write them ("5 ball 744", "4 ball shower", "3 ball 1
// hand async fountain"), returning "" when there's nothing to go on.
//
// A pattern written out in the name wins, as long as it takes the name's
// prop count (a bare repeat of the count next to other words, as in "5
// ball 5 half shower", isn't taken for the cascade). Otherwise the name is
// matched against the named families (cascade, fountain, shower, half
// shower, in one hand, sync fountain, box, ...) for its prop count,
// preferring the most specific: "4 ball sync fountain" is (4,4), not 4.
func GuessFromName(name string) string {
	return notationFromName(name, true)
}

// ExplicitNotationFromName reads a pattern written out in the name.
func ExplicitNotationFromName(name string) string {
	return notationFromName(name, false)
}

func notationFromName(name string, useFamilies bool) string {
	props := 0
	rest := name
	if m := propCountPrefix.FindStringSubmatchIndex(name); m != nil {
		props, _ = strconv.Atoi(name[m[2]:m[3]])
		rest = name[m[1]:]
	}

	tokens := strings.Fields(strings.ToLower(rest))
	for _, token := range tokens {
		token = strings.TrimRight(token, ".:;")
		if !notationToken.MatchString(token) {
			continue
		}
		if props > 0 && token == strconv.Itoa(props) && len(tokens) > 1 {
			continue
		}
		s, err := New(token)
		if err != nil || (props > 0 && s.Props != props) {
			continue
		}
		return token
	}

	if !useFamilies || props < 1 || props > 35 {
		return ""
	}
	words := nameWords(rest)
	best, bestScore := "", 0
	for _, candidate := range namedCandidates(props) {
		s, err := New(candidate)
		if err != nil || s.Name == "" || s.Props != props {
			continue
		}
		family := nameWords(strings.TrimPrefix(s.Name, strconv.Itoa(props)))
		if len(family) == 0 || len(family) <= bestScore {
			continue
		}
		matches := true
		for w := range family {
			if !words[w] {
				matches = false
				break
			}
		}
		if matches {
			best, bestScore = candidate, len(family)
		}
	}
	return best
}
