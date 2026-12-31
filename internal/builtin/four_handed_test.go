package builtin

import (
	"context"
	"testing"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/db/dbtest"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/gottschali/go-juggle/internal/service"
)

func TestParseFourHanded(t *testing.T) {
	patterns := must.OK(parseFourHanded([]byte(
		"975 Holy Grail; zap opus two\n" +
			"7 7 club one count\n777 7 club one count\n" +
			"7747746677466 Jim's ppsps (async)\n7747746677466 Brainstorming / Jim's pssps (async)\n" +
			"a37979999 Mayday Zap (6 handed siteswap)\n\n" +
			"744 5 club one count\n726 5 club one count\n" +
			"9668686 7 count popcorn (variation)\n7a66686 7 count popcorn (variation)\n",
	)))(t)
	assert.Equal(t, []fourHandedPattern{
		{siteswap: "975", written: "975", names: []string{"Holy Grail", "Zap Opus Two"}},
		{siteswap: "7", written: "7", names: []string{"7 Club One Count"}},
		{siteswap: "7747746677466", written: "7747746677466", names: []string{"Jim's ppsps (async)", "Brainstorming / Jim's pssps (async)"}},
		{siteswap: "744", written: "744", names: []string{"5 Club One Count (744)"}},
		{siteswap: "672", written: "726", names: []string{"5 Club One Count (726)"}},
		{siteswap: "9668686", written: "9668686", names: []string{"7 Count Popcorn (variation, 9668686)"}},
		{siteswap: "a666867", written: "7a66686", names: []string{"7 Count Popcorn (variation, 7a66686)"}},
	}, patterns, "one pattern per siteswap, every name kept, other hand counts left out, shared names told apart")

	all := must.OK(parseFourHanded(fourHandedTXT))(t)
	assert.Greater(t, len(all), 90, "the embedded file parses")
	for _, p := range all {
		assert.NotEmpty(t, p.names, p.siteswap)
	}
}

func TestTitleCase(t *testing.T) {
	for in, want := range map[string]string{
		"killer bunny":             "Killer Bunny",
		"holy hand-grenade":        "Holy Hand-Grenade",
		"Ark of the Covenant":      "Ark of the Covenant",
		"chill in the park":        "Chill in the Park",
		"8 club pps":               "8 Club pps",
		"Jim's 3 count (async)":    "Jim's 3 Count (async)",
		"a77 Warmup Pattern":       "a77 Warmup Pattern",
		"Double BANANA":            "Double BANANA",
		"the one to concentrate":   "The One to Concentrate",
		"Baco (Cuba Libre)":        "Baco (Cuba Libre)",
		"zap opus 1":               "Zap Opus 1",
		"dragons":                  "Dragons",
		"5 count popcorn (44)":     "5 Count Popcorn (44)",
		"Brainstorming / Jim's ps": "Brainstorming / Jim's ps",
	} {
		assert.Equal(t, want, titleCase(in), in)
	}
}

func TestPassingZoneLinks(t *testing.T) {
	patterns := must.OK(parseFourHanded(fourHandedTXT))(t)
	links := must.OK(passingZoneLinks(patterns))(t)
	urls := map[string][]string{}
	for siteswap, pzs := range links {
		for _, pz := range pzs {
			urls[siteswap] = append(urls[siteswap], pz.URL)
		}
	}
	assert.Equal(t, map[string][]string{
		"645":       {"https://passing.zone/pattern/456-killer-bunny/"},          // a rotation in the title
		"756":       {"https://passing.zone/pattern/567-2/"},                     // "Baby Dragon – 567"
		"77862":     {"https://passing.zone/pattern/why-not-86277/"},             // the name, not "5 Club Why Not"
		"996882777": {"https://passing.zone/pattern/grosses-chaos-2/"},           // the name alone
		"8882225":   {"https://passing.zone/pattern/heffalot-8882225-2/"},        // "Heffalot (8882225)"
		"966777777": {"https://passing.zone/pattern/966777777-double-banana-2/"}, // the siteswap alone
	}, urls)
	assert.Equal(t, "https://passist.org/siteswap/645?jugglers=2", passist(patterns[0]))
}

func TestFourHandedEdges(t *testing.T) {
	patterns := must.OK(parseFourHanded(fourHandedTXT))(t)
	listed := map[string]bool{}
	for _, p := range patterns {
		listed[p.siteswap] = true
	}
	for _, family := range fourHandedFamilies {
		for _, s := range family {
			assert.True(t, listed[service.CanonicalNotation(s)], "family member %s is on the list", s)
		}
	}

	edges := fourHandedEdges(patterns)
	pairs := map[[2]string]dbgen.RefKind{}
	for _, e := range edges {
		key := [2]string{min(e.from, e.to), max(e.from, e.to)}
		_, dup := pairs[key]
		assert.False(t, dup, "%s and %s are linked once", e.from, e.to)
		pairs[key] = e.kind
	}
	canon := service.CanonicalNotation
	assert.Contains(t, edges, fourHandedEdge{canon("7868686"), canon("9668686"), dbgen.RefKindVariation}, "from 7 Count Popcorn to a variation")
	for _, want := range []struct{ a, b, why string }{
		{"77862", "77286", "Why Not and Not Why, time reversed and in a family"},
		{"9968278", "9969268", "7 Club Maybe (variation) and 7 Club Maybe (1)"},
		{"9968278", "9968296", "7 Club Maybe (variation) and 7 Club Maybe (2)"},
		{"9968897", "9969788", "Real Fake Clean Finish and Poem, time reversed"},
		{"7777786", "6456455", "Mojito and Shirley Temple, cocktails"},
	} {
		a, b := canon(want.a), canon(want.b)
		assert.Equal(t, dbgen.RefKindRelated, pairs[[2]string{min(a, b), max(a, b)}], want.why)
	}
}

func TestSeedFourHanded(t *testing.T) {
	ctx := context.Background()
	pool := dbtest.NewPool(t)
	q := dbgen.New(pool)
	require.NoError(t, Seed(ctx, pool, q))

	system := must.OK(q.GetUserByEmail(ctx, pgtype.Text{String: SystemEmail, Valid: true}))(t)
	list := must.OK(q.GetTrickListByOwnerName(ctx, dbgen.GetTrickListByOwnerNameParams{UserID: system.ID, Name: FourHandedList}))(t)
	assert.Equal(t, dbgen.ListVisibilityPublic, list.Visibility)
	items := must.OK(q.ListTrickListItems(ctx, list.ID))(t)
	assert.Len(t, items, len(must.OK(parseFourHanded(fourHandedTXT))(t)))

	grail := must.OK(q.GetTrick(ctx, items[slicesIndexName(t, q, items, "Holy Grail")].TrickID))(t)
	assert.Equal(t, "Also called Zap Opus Two.", grail.Description.String)
	grailLinks := must.OK(q.ListTrickLinks(ctx, grail.ID))(t)
	require.Len(t, grailLinks, 1, "Passist only: passing.zone doesn't teach the Holy Grail")
	assert.Equal(t, "https://passist.org/siteswap/975?jugglers=2", grailLinks[0].Url)
	assert.Equal(t, dbgen.LinkKindSource, grailLinks[0].Kind, "a page to open, not a video to play")
	bunny := must.OK(q.GetTrick(ctx, items[slicesIndexName(t, q, items, "Killer Bunny")].TrickID))(t)
	assert.Len(t, must.OK(q.ListTrickLinks(ctx, bunny.ID))(t), 2, "Passist and passing.zone")

	stored := 0
	for _, it := range items {
		stored += len(must.OK(q.ListReferencesForTrick(ctx, it.TrickID))(t))
	}
	assert.Len(t, fourHandedEdges(must.OK(parseFourHanded(fourHandedTXT))(t)), stored, "every edge stored once")
	// A list seeded with older text, as in a database from before.
	require.NoError(t, q.SetBuiltinListText(ctx, dbgen.SetBuiltinListTextParams{
		ID: list.ID, Description: Text("An older description"), Icon: list.Icon,
	}))
	// Passist as a media link, public and not, as seeds before version 16 left it.
	require.NoError(t, q.DeleteTrickLink(ctx, grailLinks[0].ID))
	for _, public := range []bool{true, false} {
		must.OK(q.CreateTrickLink(ctx, dbgen.CreateTrickLinkParams{
			ID: NewUUID(), TrickID: grail.ID, Kind: dbgen.LinkKindMedia, Url: grailLinks[0].Url,
			CreatedAt: grail.CreatedAt, CreatedBy: system.ID, IsPublic: public,
		}))(t)
	}
	_, err := NewSeeder(q).fourHanded(ctx, system.ID)
	require.NoError(t, err, "seeding again")
	grailLinks = must.OK(q.ListTrickLinks(ctx, grail.ID))(t)
	require.Len(t, grailLinks, 1, "seeding again replaces the media links")
	assert.Equal(t, dbgen.LinkKindSource, grailLinks[0].Kind)
	assert.True(t, grailLinks[0].IsPublic)
	again := 0
	for _, it := range items {
		again += len(must.OK(q.ListReferencesForTrick(ctx, it.TrickID))(t))
	}
	assert.Equal(t, stored, again, "seeding again adds no edges")
	assert.Equal(t, fourHandedDescription,
		must.OK(q.GetTrickListByOwnerName(ctx, dbgen.GetTrickListByOwnerNameParams{UserID: system.ID, Name: FourHandedList}))(t).Description.String,
		"seeding again brings the description up to date")
	assert.Equal(t, int16(7), grail.NumProps.Int16)
	assert.Equal(t, dbgen.TrickVisibilityPrivate, grail.Visibility, "kept out of the community catalog")
	assert.Equal(t, "club", *service.DecodeAnimation(grail.Animation).Prop)
}

func slicesIndexName(t *testing.T, q *dbgen.Queries, items []dbgen.TrickListItem, name string) int {
	t.Helper()
	for i, it := range items {
		if trick, err := q.GetTrick(context.Background(), it.TrickID); err == nil && trick.Name.String == name {
			return i
		}
	}
	t.Fatalf("no item named %q", name)
	return -1
}
