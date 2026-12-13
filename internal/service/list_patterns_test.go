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
