package builtin

import (
	"bufio"
	"bytes"
	"context"
	_ "embed"
	"encoding/json"
	"fmt"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/gottschali/go-juggle/pkg/siteswap"
	"github.com/jackc/pgx/v5/pgtype"
)

// FourHandedList names the built-in list of named four-handed siteswaps.
const FourHandedList = "Named four-handed siteswaps"

const fourHandedDescription = "Club passing patterns for two jugglers, written as four-handed siteswaps: " +
	"the jugglers throw in turn, so every odd throw is a pass. " +
	"Names compiled by Christian Kästner for Compatible Siteswaps: https://github.com/ckaestne/CompatSiteswaps"

// Copied from the source above, with its author's permission
// (ckaestne/CompatSiteswaps#9): one pattern per line, its siteswap and then
// its names, separated by semicolons.
//
//go:embed data/named-four-handed-siteswaps.txt
var fourHandedTXT []byte

// Written by scripts/gen-passingzone.py: the patterns passing.zone teaches.
//
//go:embed data/passingzone.json
var passingZoneJSON []byte

type passingZonePattern struct {
	Title    string   `json:"title"`
	URL      string   `json:"url"`
	Jugglers []string `json:"jugglers"`
}

// fourHandedPattern is one siteswap of the list with every name it goes by.
type fourHandedPattern struct {
	siteswap string // canonical, as the app stores it
	written  string // as the source first writes it, which jugglers know it by
	names    []string
}

// parseFourHanded reads the list, merging the lines that write the same
// pattern (777 is 7) and leaving out the few for more than four hands.
// Names are capitalised.
func parseFourHanded(data []byte) ([]fourHandedPattern, error) {
	var patterns []fourHandedPattern
	index := map[string]int{}
	sc := bufio.NewScanner(bytes.NewReader(data))
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" {
			continue
		}
		notation, rest, ok := strings.Cut(line, " ")
		if !ok {
			return nil, fmt.Errorf("no name on line %q", line)
		}
		if strings.Contains(rest, "handed siteswap)") {
			continue
		}
		canonical := service.CanonicalNotation(notation)
		i, seen := index[canonical]
		if !seen {
			i = len(patterns)
			index[canonical] = i
			patterns = append(patterns, fourHandedPattern{siteswap: canonical, written: notation})
		}
		for name := range strings.SplitSeq(rest, ";") {
			name = titleCase(strings.TrimSpace(name))
			if name != "" && !containsFold(patterns[i].names, name) {
				patterns[i].names = append(patterns[i].names, name)
			}
		}
	}
	if err := sc.Err(); err != nil {
		return nil, err
	}
	// A trick's name is unique to its owner, so a name several patterns share
	// ("7 Count Popcorn (variation)") says which siteswap it is.
	shared := map[string]int{}
	for _, p := range patterns {
		shared[strings.ToLower(p.names[0])]++
	}
	for i, p := range patterns {
		if shared[strings.ToLower(p.names[0])] > 1 {
			name := p.names[0]
			if base, ok := strings.CutSuffix(name, ")"); ok {
				patterns[i].names[0] = base + ", " + p.written + ")"
			} else {
				patterns[i].names[0] = name + " (" + p.written + ")"
			}
		}
	}
	return patterns, nil
}

// minorWords stay lowercase inside a name, as in "Ark of the Covenant".
var minorWords = []string{"a", "an", "and", "at", "by", "for", "in", "of", "on", "or", "the", "to", "vs"}

// titleCase capitalises each word of a name ("killer bunny" is "Killer
// Bunny"), leaving alone the minor words, a qualifier in parentheses
// ("(async)", "(variation)"), and words written in passing notation or
// with digits, which are notation rather than words (pps, a77).
func titleCase(name string) string {
	words := strings.Split(name, " ")
	for i, w := range words {
		if strings.HasPrefix(w, "(") || strings.ContainsAny(w, "0123456789") ||
			strings.Trim(w, "ps") == "" || (i > 0 && slices.Contains(minorWords, w)) {
			continue
		}
		parts := strings.Split(w, "-")
		for j, part := range parts {
			r, size := utf8.DecodeRuneInString(part)
			if unicode.IsLower(r) {
				parts[j] = string(unicode.ToUpper(r)) + part[size:]
			}
		}
		words[i] = strings.Join(parts, "-")
	}
	return strings.Join(words, " ")
}

func containsFold(names []string, name string) bool {
	for _, n := range names {
		if strings.EqualFold(n, name) {
			return true
		}
	}
	return false
}

// passist is the link to a pattern in Passist, which animates it for two
// jugglers, written as jugglers know it.
func passist(p fourHandedPattern) string {
	return "https://passist.org/siteswap/" + url.PathEscape(p.written) + "?jugglers=2"
}

var (
	// A siteswap in a title, as in "456 – Killer Bunny" or "Heffalot
	// (8882225)". Three throws at least, so "7 clubs" is no siteswap.
	titleSiteswap = regexp.MustCompile(`\b[0-9a-z]*[0-9][0-9a-z]*\b`)
	// What a title has around the name: dashes, brackets, punctuation.
	titleNoise = regexp.MustCompile(`[\s\p{Pd}()!?.,:]+`)
)

// passingZoneLinks matches the patterns passing.zone teaches to the
// four-handed patterns: one for two jugglers matches when its title holds
// the pattern's siteswap (in any rotation) or, without its siteswaps, is
// one of the pattern's names.
func passingZoneLinks(patterns []fourHandedPattern) (map[string][]passingZonePattern, error) {
	var data struct {
		Patterns []passingZonePattern `json:"patterns"`
	}
	if err := json.Unmarshal(passingZoneJSON, &data); err != nil {
		return nil, fmt.Errorf("parse passing.zone: %w", err)
	}
	normal := func(s string) string { return strings.TrimSpace(titleNoise.ReplaceAllString(strings.ToLower(s), " ")) }
	links := map[string][]passingZonePattern{}
	for _, pz := range data.Patterns {
		if !slices.Contains(pz.Jugglers, "2 Jugglers") {
			continue
		}
		title := strings.ToLower(pz.Title)
		var siteswaps []string
		for _, token := range titleSiteswap.FindAllString(title, -1) {
			if len(token) >= 3 {
				siteswaps = append(siteswaps, service.CanonicalNotation(token))
			}
		}
		name := normal(titleSiteswap.ReplaceAllStringFunc(title, func(token string) string {
			if len(token) >= 3 {
				return ""
			}
			return token
		}))
		for _, p := range patterns {
			matches := slices.Contains(siteswaps, p.siteswap) ||
				slices.ContainsFunc(p.names, func(n string) bool { return normal(n) == name })
			if matches {
				links[p.siteswap] = append(links[p.siteswap], pz)
			}
		}
	}
	return links, nil
}

// fourHanded seeds the named four-handed siteswaps as private tricks of
// owner, each named by its first name, with clubs as the props, and the
// list holding them. They stay out of the community catalog: their
// siteswaps read as solo patterns everywhere else in the app. Each links to
// Passist, and to passing.zone where it teaches the pattern.
func (s *Seeder) fourHanded(ctx context.Context, owner pgtype.UUID) error {
	patterns, err := parseFourHanded(fourHandedTXT)
	if err != nil {
		return fmt.Errorf("parse data: %w", err)
	}
	taught, err := passingZoneLinks(patterns)
	if err != nil {
		return err
	}
	existing, err := s.Q.ListTricksByOwner(ctx, owner)
	if err != nil {
		return fmt.Errorf("list tricks: %w", err)
	}
	type key struct {
		siteswap pgtype.UUID
		name     string
	}
	have := make(map[key]dbgen.Trick, len(existing))
	for _, t := range existing {
		if t.Name.Valid && t.SiteswapID.Valid {
			have[key{t.SiteswapID, t.Name.String}] = t
		}
	}
	club := "club"
	order := make([]pgtype.UUID, 0, len(patterns))
	for _, p := range patterns {
		siteswapID, err := service.GetOrCreateSiteswap(ctx, s.Q, p.siteswap)
		if err != nil {
			return err
		}
		trick, ok := have[key{siteswapID, p.names[0]}]
		if !ok {
			saved, err := s.Q.GetSiteswap(ctx, siteswapID)
			if err != nil {
				return err
			}
			props := int16(saved.NumProps)
			if trick, err = s.Trick(ctx, owner, p.names[0], siteswapID, nil, &props); err != nil {
				return err
			}
		}
		var description string
		if len(p.names) > 1 {
			description = "Also called " + strings.Join(p.names[1:], ", ") + "."
		}
		if trick.Description.String != description {
			if err := s.Q.SetBuiltinTrickDescription(ctx, dbgen.SetBuiltinTrickDescriptionParams{
				ID: trick.ID, Description: Text(description),
			}); err != nil {
				return fmt.Errorf("description of %q: %w", p.names[0], err)
			}
		}
		if err := s.animation(ctx, trick, service.TrickAnimation{Prop: &club}); err != nil {
			return fmt.Errorf("animation of %q: %w", p.names[0], err)
		}
		want := []dbgen.TrickLink{{Kind: dbgen.LinkKindMedia, Url: passist(p), Label: Text("Passist")}}
		for _, pz := range taught[p.siteswap] {
			want = append(want, dbgen.TrickLink{Kind: dbgen.LinkKindSource, Url: pz.URL, Label: Text("passing.zone: " + pz.Title)})
		}
		links, err := s.Q.ListTrickLinks(ctx, trick.ID)
		if err != nil {
			return err
		}
		if _, err := s.links(ctx, owner, trick.ID, links, want); err != nil {
			return fmt.Errorf("links of %q: %w", p.names[0], err)
		}
		order = append(order, trick.ID)
	}
	ids := make(map[string]pgtype.UUID, len(patterns))
	for i, p := range patterns {
		ids[p.siteswap] = order[i]
	}
	if err := s.fourHandedReferences(ctx, owner, ids, fourHandedEdges(patterns)); err != nil {
		return err
	}
	// The header photo is the web app's, keyed by the list's name
	// (TrickListsPanel's builtInHeaders).
	return s.List(ctx, owner, FourHandedList, fourHandedDescription, "UsersThree",
		dbgen.ListVisibilityPublic, order)
}

// fourHandedFamilies are patterns whose names make them one family, each
// related to the others, by siteswap as the source writes it.
var fourHandedFamilies = [][]string{
	{"77862", "77286", "78672", "79662", "96672"},              // the 6-club Why Not, Not Why, Maybe and Maybe Not
	{"77862", "86227", "9968926"},                              // Why Not with 5, 6 and 7 clubs
	{"77286", "86722", "9689962"},                              // Not Why with 5, 6 and 7 clubs
	{"78672", "9969268", "9968296", "9968278"},                 // Maybe with 6 and 7 clubs
	{"9968926", "9689962", "9969268", "9968296", "9669968926"}, // the 7-club Why Not family, Why Rei with it
	{"744", "726", "7", "9", "77772", "774"},                   // the one-counts
	{"774", "77466", "7746666", "9669964", "7747746677466"},    // Jim's counts
	{"7a666", "86867", "7868686"},                              // popcorn
	{"77722", "77222"},                                         // Parsnip, Inverted Parsnip
	{"77786", "96677", "64555"},                                // the funky ones
	{"9968978", "9968897"},                                     // Clean Finish, Real Fake Clean Finish
	{"8686777", "9797888"},                                     // Vitoria with 7 and 8 clubs
	{"7966786", "7966966", "8897926"},                          // Aspirin, Placebo or Good Night, Good Morning
	{"756", "945", "9557772", "97522", "95524"},                // the dragons
	{"645", "726", "756", "975", "945", "64645"},               // Monty Python and the Holy Grail, with Zap Intro
	{"b7575", "d757575"},                                       // Indiana Jones
	{"942", "7727788289247"},                                   // the elevators
	{"9522458", "5726258"},                                     // the 5-club patterns you cannot do
	{"7742744", "7525844", "5888222"},                          // Flipalot, Flip Vergessen, Heffalot
	{"7777786", "7777966", "9797926", "9969727", "9697882", "979a626", "6456455"}, // the cocktails
}

// fourHandedEdge is a reference between two patterns, by canonical siteswap.
type fourHandedEdge struct {
	from, to string
	kind     dbgen.RefKind
}

// fourHandedEdges relates the patterns: each named variation to the pattern
// it varies (to the numbered ones when there is no plain one, as with 7
// Club Maybe), each to its time reversal, and the families above. A pair is
// related once, and not when one is a variation of the other.
func fourHandedEdges(patterns []fourHandedPattern) []fourHandedEdge {
	var edges []fourHandedEdge
	linked := map[[2]string]bool{}
	pair := func(a, b string) [2]string {
		if a > b {
			a, b = b, a
		}
		return [2]string{a, b}
	}
	relate := func(a, b string, kind dbgen.RefKind) {
		if a == b || linked[pair(a, b)] {
			return
		}
		linked[pair(a, b)] = true
		edges = append(edges, fourHandedEdge{a, b, kind})
	}
	byName := map[string]string{}
	listed := map[string]bool{}
	for _, p := range patterns {
		byName[strings.ToLower(p.names[0])] = p.siteswap
		listed[p.siteswap] = true
	}
	for _, p := range patterns {
		base, _, ok := strings.Cut(p.names[0], " (variation")
		if !ok {
			continue
		}
		if from, ok := byName[strings.ToLower(base)]; ok {
			relate(from, p.siteswap, dbgen.RefKindVariation)
			continue
		}
		for _, q := range patterns {
			if strings.HasPrefix(q.names[0], base+" (") && !strings.Contains(q.names[0], "(variation") {
				relate(q.siteswap, p.siteswap, dbgen.RefKindRelated)
			}
		}
	}
	for _, p := range patterns {
		v, err := siteswap.NewVanilla(p.siteswap)
		if err != nil {
			continue
		}
		inverse := service.CanonicalNotation(v.Inverse().String())
		if listed[inverse] {
			relate(p.siteswap, inverse, dbgen.RefKindRelated)
		}
	}
	for _, family := range fourHandedFamilies {
		for i, a := range family {
			for _, b := range family[i+1:] {
				relate(service.CanonicalNotation(a), service.CanonicalNotation(b), dbgen.RefKindRelated)
			}
		}
	}
	return edges
}

// fourHandedReferences adds the edges that aren't there yet, either way
// round.
func (s *Seeder) fourHandedReferences(ctx context.Context, owner pgtype.UUID, ids map[string]pgtype.UUID, edges []fourHandedEdge) error {
	have := map[[2]pgtype.UUID]bool{}
	for _, id := range ids {
		refs, err := s.Q.ListReferencesForTrick(ctx, id)
		if err != nil {
			return fmt.Errorf("list references: %w", err)
		}
		for _, r := range refs {
			have[[2]pgtype.UUID{r.FromTrickID, r.ToTrickID}] = true
		}
	}
	for _, e := range edges {
		from, to := ids[e.from], ids[e.to]
		if !from.Valid || !to.Valid {
			return fmt.Errorf("reference %s -> %s: not on the list", e.from, e.to)
		}
		if have[[2]pgtype.UUID{from, to}] || have[[2]pgtype.UUID{to, from}] {
			continue
		}
		if _, err := s.Q.CreateTrickReference(ctx, dbgen.CreateTrickReferenceParams{
			ID: NewUUID(), FromTrickID: from, ToTrickID: to, Kind: e.kind, CreatedAt: s.Now, CreatedBy: owner,
		}); err != nil {
			return fmt.Errorf("reference %s -> %s: %w", e.from, e.to, err)
		}
		have[[2]pgtype.UUID{from, to}] = true
	}
	return nil
}
