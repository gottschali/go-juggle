package service

import (
	"context"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
)

// patternTrick creates a trick of f's owner with a siteswap and,
// unless name is "", a name.
func (f listFixture) patternTrick(t *testing.T, notation, name string) dbgen.Trick {
	t.Helper()
	fields := TrickFields{Siteswap: notation}
	if name != "" {
		fields.Name = &name
	}
	return must.OK(f.tricks.Create(context.Background(), f.owner.ID, newTestUUID(t), fields))(t, "create trick")
}

// outcomes is each result's outcome, in order.
func outcomes(results []PatternResult) []PatternOutcome {
	out := make([]PatternOutcome, len(results))
	for i, r := range results {
		out[i] = r.Outcome
	}
	return out
}

func TestListService_AddPatternsMatchesByName(t *testing.T) {
	f := newListFixture(t, 0)
	ctx := context.Background()

	shower := f.patternTrick(t, "441", "Shower")    // matched by name, ignoring case
	bare531 := f.patternTrick(t, "531", "")         // the pattern's only trick, unnamed: named
	bare3 := f.patternTrick(t, "3", "")             // unnamed, but not the only one: left alone
	cascade := f.patternTrick(t, "3", "Cascade")    // another name for 3
	box := f.patternTrick(t, "(4,2x)(2x,4)", "Box") // a name another pattern's line takes
	onList := f.patternTrick(t, "51", "")           // on the list already: named in place
	require.NoError(t, f.lists.AddTrick(ctx, f.owner.ID, f.list.ID, onList.ID), "AddTrick")

	lines := []PatternLine{
		{Notation: " 144 ", Name: " shower "}, // a rotation, another case, spaces
		{Notation: "531", Name: "Flash fountain"},
		{Notation: "3", Name: "Reverse cascade"},
		{Notation: "3"},
		{Notation: "51", Name: "Snake"},
		{Notation: "54", Name: "Broken"},
		{Notation: "633", Name: "Box"},
		{Notation: "6316131", Name: "Shower"},
		{Notation: "423", Name: "Half shower"},
		{Notation: "423", Name: "HALF SHOWER"},
		{Notation: "71"},
	}

	plan := must.OK(f.lists.AddPatterns(ctx, f.owner.ID, f.list.ID, lines, true))(t, "dry run")
	want := []PatternOutcome{
		PatternReused, PatternRenamed, PatternCreated, PatternReused, PatternRenamedOnList,
		PatternInvalid, PatternNameTaken, PatternNameTaken, PatternCreated, PatternRepeated, PatternCreated,
	}
	assert.Equal(t, want, outcomes(plan))
	assert.Equal(t, PatternLine{Notation: "144", Name: "shower"}, plan[0].Line, "trimmed")
	assert.Equal(t, shower.ID, plan[0].Trick.ID)
	assert.Equal(t, "Flash fountain", plan[1].Trick.Name.String, "the name it would get")
	assert.False(t, plan[2].Trick.ID.Valid, "a trick a dry run would create has no id")
	assert.Equal(t, bare3.ID, plan[3].Trick.ID, "a bare line takes the unnamed trick")
	require.ErrorIs(t, plan[5].Err, ErrInvalidSiteswap)
	require.ErrorIs(t, plan[6].Err, ErrTrickNameTaken)
	assert.Equal(t, box.ID, plan[6].Trick.ID, "the trick that has the name")
	assert.Equal(t, shower.ID, plan[7].Trick.ID)

	// The dry run changed nothing.
	entries := must.OK(f.lists.Entries(ctx, f.owner.ID, f.list.ID))(t, "Entries")
	require.Len(t, entries, 1)
	assert.False(t, entries[0].Trick.Name.Valid, "dry run keeps the list trick unnamed")
	still := must.OK(f.tricks.Get(ctx, f.owner.ID, bare531.ID))(t, "Get")
	assert.False(t, still.Name.Valid, "not renamed by the dry run")

	// The real thing does what the dry run said.
	results := must.OK(f.lists.AddPatterns(ctx, f.owner.ID, f.list.ID, lines, false))(t, "AddPatterns")
	assert.Equal(t, want, outcomes(results))
	entries = must.OK(f.lists.Entries(ctx, f.owner.ID, f.list.ID))(t, "Entries")
	var got []string
	for _, e := range entries {
		got = append(got, e.Trick.Siteswap+" "+e.Trick.Name.String)
	}
	require.Equal(t, []string{"51 Snake", "441 Shower", "531 Flash fountain", "3 Reverse cascade", "3 ", "423 Half shower", "71 "}, got)
	assert.Equal(t, bare531.ID, entries[2].Trick.ID, "renamed, not replaced")
	assert.Equal(t, results[2].Trick.ID, entries[3].Trick.ID)
	assert.EqualValues(t, 3, entries[3].Trick.NumProps.Int16, "a created trick gets the pattern's prop count")
	assert.NotEqual(t, cascade.ID, entries[3].Trick.ID)
	assert.Equal(t, onList.ID, entries[0].Trick.ID, "the named trick stays in place")
	added, _ := AddedAndReused(results)
	assert.Equal(t, 6, added, "a trick named in place is not appended")

	// A second paste of the same lines adds nothing.
	again := must.OK(f.lists.AddPatterns(ctx, f.owner.ID, f.list.ID, lines[:5], false))(t, "AddPatterns again")
	assert.Equal(t, []PatternOutcome{PatternOnList, PatternOnList, PatternOnList, PatternOnList, PatternOnList}, outcomes(again))

	// Someone else can't paste into the list.
	other := createTestUser(t, f.q)
	_, err := f.lists.AddPatterns(ctx, other.ID, f.list.ID, lines, true)
	require.ErrorIs(t, err, ErrNotFound)
}

func TestListService_AddPatternsWithinABatch(t *testing.T) {
	f := newListFixture(t, 0)
	ctx := context.Background()

	// A bare line creates the unnamed trick a named line then comes to
	// and names in place, as an earlier line put it on the list; a named
	// line creates a trick a later bare line comes to; a name one line
	// gives is taken for the next.
	lines := []PatternLine{
		{Notation: "441"},
		{Notation: "441", Name: "Shower"},
		{Notation: "531", Name: "Fountain"},
		{Notation: "531"},
		{Notation: "71", Name: "Fountain"},
	}
	want := []PatternOutcome{PatternCreated, PatternRenamedOnList, PatternCreated, PatternRepeated, PatternNameTaken}
	plan := must.OK(f.lists.AddPatterns(ctx, f.owner.ID, f.list.ID, lines, true))(t, "dry run")
	assert.Equal(t, want, outcomes(plan))
	assert.False(t, plan[1].Trick.ID.Valid, "the planned trick still has no real id")
	assert.Equal(t, "Shower", plan[1].Trick.Name.String)
	results := must.OK(f.lists.AddPatterns(ctx, f.owner.ID, f.list.ID, lines, false))(t, "AddPatterns")
	assert.Equal(t, want, outcomes(results))
	assert.Equal(t, results[0].Trick.ID, results[1].Trick.ID)
	assert.Equal(t, "Shower", results[1].Trick.Name.String)
	assert.Equal(t, results[2].Trick.ID, results[3].Trick.ID)
	added, reused := AddedAndReused(results)
	assert.Equal(t, 2, added)
	assert.Empty(t, reused)
	entries := must.OK(f.lists.Entries(ctx, f.owner.ID, f.list.ID))(t, "Entries")
	require.Len(t, entries, 2)
	assert.Equal(t, "Shower", entries[0].Trick.Name.String)
	assert.Equal(t, results[0].Trick.ID, entries[0].Trick.ID)
}

func TestListService_AddPatternsPrefersUnambiguousCommunityTricks(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	f := listFixture{
		q: q, lists: NewListService(q, pool), tricks: NewTrickService(q, pool),
		owner: createTestUser(t, q),
	}
	f.list = must.OK(f.lists.Create(ctx, f.owner.ID, newTestUUID(t), ListFields{Name: "practice", Visibility: dbgen.ListVisibilityPrivate}))(t)
	catalog := createTestUser(t, q)
	communityTrick := func(notation, name string) dbgen.Trick {
		fields := TrickFields{Siteswap: notation}
		if name != "" {
			fields.Name = &name
		}
		trick := must.OK(f.tricks.Create(ctx, catalog.ID, newTestUUID(t), fields))(t)
		_, err := pool.Exec(ctx, "UPDATE tricks SET visibility = 'public' WHERE id = $1", trick.ID)
		require.NoError(t, err)
		return trick
	}
	shower := communityTrick("441", "Shower")
	communityTrick("441", "High shower")
	cascade := communityTrick("3", "Cascade")
	singles := communityTrick("3", "Cascade in singles")
	must.OK(pool.Exec(ctx, "UPDATE tricks SET prop = 'clubs' WHERE id = $1", singles.ID))(t)
	communityTrick("531", "High shower 531")
	nameless := communityTrick("51", "")
	deleted := communityTrick("71", "High")
	require.NoError(t, f.tricks.Delete(ctx, catalog.ID, deleted.ID))

	privateShower := f.patternTrick(t, "441", "Shower")
	privateFountain := f.patternTrick(t, "531", "Fountain")
	require.NoError(t, f.lists.AddTrick(ctx, f.owner.ID, f.list.ID, privateShower.ID))
	itemIDs, positions := f.order(t)

	lines := []PatternLine{
		{Notation: "144144", Name: " shower "}, // rotation and repeat of 441
		{Notation: "3"},                        // unique community match without a name: the clubs' own trick is no choice
		{Notation: "3"},                        // already picked by the preceding line
		{Notation: "531", Name: "Fountain"},    // no matching community name, use the personal trick
		{Notation: "441"},                      // multiple community choices, keeps personal entry
		{Notation: "51", Name: "Snake"},        // a name cannot rename a community trick
		{Notation: "71"},                       // deleted public tricks do not match
	}
	want := []PatternOutcome{
		PatternReused, PatternReused, PatternRepeated, PatternReused,
		PatternOnList, PatternCreated, PatternCreated,
	}

	preview := must.OK(f.lists.AddPatterns(ctx, f.owner.ID, f.list.ID, lines, true))(t)
	assert.Equal(t, want, outcomes(preview))
	assert.Equal(t, shower.ID, preview[0].Trick.ID)
	assert.Equal(t, "Shower", preview[0].Trick.Name.String)
	assert.Equal(t, dbgen.TrickVisibilityPublic, preview[0].Trick.Visibility)
	assert.Equal(t, cascade.ID, preview[1].Trick.ID)
	assert.Equal(t, privateFountain.ID, preview[3].Trick.ID)
	assert.Equal(t, privateShower.ID, preview[4].Trick.ID)
	assert.False(t, preview[5].Trick.ID.Valid)
	before := must.OK(f.lists.Entries(ctx, f.owner.ID, f.list.ID))(t)
	require.Len(t, before, 1)

	const inLibrary = "SELECT EXISTS (SELECT 1 FROM trick_library WHERE user_id = $1 AND trick_id = $2)"
	var saved bool
	require.NoError(t, pool.QueryRow(ctx, inLibrary, f.owner.ID, shower.ID).Scan(&saved))
	assert.False(t, saved, "preview does not add library membership")

	results := must.OK(f.lists.AddPatterns(ctx, f.owner.ID, f.list.ID, lines, false))(t)
	assert.Equal(t, want, outcomes(results))
	for i := range 5 {
		assert.Equal(t, preview[i].Trick, results[i].Trick)
	}
	assert.Equal(t, f.owner.ID, results[5].Trick.OwnerID)
	assert.Equal(t, dbgen.TrickVisibilityPrivate, results[5].Trick.Visibility)
	assert.False(t, must.OK(f.tricks.Get(ctx, catalog.ID, nameless.ID))(t).Name.Valid)
	require.NoError(t, pool.QueryRow(ctx, inLibrary, f.owner.ID, shower.ID).Scan(&saved))
	assert.True(t, saved, "saving the match adds it to the user's library")

	after := must.OK(f.lists.Entries(ctx, f.owner.ID, f.list.ID))(t)
	require.Len(t, after, 6)
	assert.Equal(t, itemIDs[0], after[0].ID)
	assert.Equal(t, positions[0], after[0].Position)
	assert.Equal(t, shower.ID, after[1].Trick.ID)
	assert.Equal(t, cascade.ID, after[2].Trick.ID)
}
