package service

import (
	"context"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/jackc/pgx/v5/pgtype"
)

func TestCanonicalNotation(t *testing.T) {
	for in, want := range map[string]string{
		"1663":   "6631",
		" 3166 ": "6631", //nolint:gocritic // the padding is what this case tests
		"6631":   "6631",
		"144":    "441",
		"(4,4)":  "(4,4)",
		"531531": "531",
		"bogus":  "bogus",
		"":       "",
		// sync: the mirror is the same pattern, written with an asterisk
		"(2x,4)(4,2x)": "(4,2x)*",
		"(4,6x)*":      "(6x,4)*",
		"[34]3":        "[43]3",
	} {
		got := CanonicalNotation(in)
		assert.Equal(t, want, got, "CanonicalNotation(%q) = %q, want %q", in, got, want)
	}
}

func TestTrickService_SamePatternAndDuplicates(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	tricks := NewTrickService(q, pool)
	owner := createTestUser(t, q)

	// A new trick gets the canonical rotation.
	created, err := tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Siteswap: "1663"})
	require.NoError(t, err, "create")
	view, _ := tricks.View(ctx, created)
	assert.Equal(t, "6631", view.Siteswap)
	// So does an edit, so both tricks share the pattern's row.
	name := "PLZ 1663"
	old, err := tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Name: &name})
	require.NoError(t, err, "create named")
	old = must.OK(tricks.Update(ctx, owner.ID, old.ID, TrickFields{Name: &name, Siteswap: "3166"}))(t, "update")
	must.OK(tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Siteswap: "531"}))(t, "create 531")

	same, err := tricks.SamePattern(ctx, owner.ID, "6316")
	require.NoError(t, err)
	require.Len(t, same, 2, "SamePattern(6316) = %v, %v; want the siteswap-only trick, then the named one", ids(same), err)
	require.Equal(t, created.ID, same[0].ID, "SamePattern(6316) = %v, %v; want the siteswap-only trick, then the named one", ids(same), err)
	require.Equal(t, old.ID, same[1].ID, "SamePattern(6316) = %v, %v; want the siteswap-only trick, then the named one", ids(same), err)
	assert.Equal(t, created.SiteswapID, old.SiteswapID)
	for _, rotation := range []string{"3166", "6316"} {
		found, err := tricks.FindForSiteswap(ctx, owner.ID, rotation)
		require.NoError(t, err)
		assert.Equal(t, created.ID, found.ID, "FindForSiteswap(%s) = %v, %v; want the siteswap-only trick", rotation, found.ID, err)
	}

	dups, err := tricks.Duplicates(ctx, owner.ID)
	require.NoError(t, err)
	require.Len(t, dups, 1, "Duplicates = %+v, %v; want one group of two for 6631", dups, err)
	require.Equal(t, "6631", dups[0].Pattern, "Duplicates = %+v, %v; want one group of two for 6631", dups, err)
	require.Len(t, dups[0].Tricks, 2, "Duplicates = %+v, %v; want one group of two for 6631", dups, err)
}

func ids(tricks []dbgen.Trick) []pgtype.UUID {
	out := make([]pgtype.UUID, len(tricks))
	for i, t := range tricks {
		out[i] = t.ID
	}
	return out
}

// Only the user's own tricks are the same pattern or duplicates of each
// other: another user's trick for the pattern, or one deleted, is not.
func TestTrickService_SamePatternIsTheUsersOwn(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	tricks := NewTrickService(q, pool)
	owner, other := createTestUser(t, q), createTestUser(t, q)

	mine := must.OK(tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Siteswap: "531"}))(t, "create")
	must.OK(tricks.Create(ctx, other.ID, newTestUUID(t), TrickFields{Siteswap: "153"}))(t, "create other's")
	oldName := "old 531"
	gone := must.OK(tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Name: &oldName, Siteswap: "315"}))(t, "create")
	require.NoError(t, tricks.Delete(ctx, owner.ID, gone.ID))

	same := must.OK(tricks.SamePattern(ctx, owner.ID, "315"))(t, "SamePattern")
	assert.Equal(t, []pgtype.UUID{mine.ID}, ids(same), "neither the other user's trick nor the deleted one")
	assert.Empty(t, must.OK(tricks.Duplicates(ctx, owner.ID))(t, "Duplicates"), "one live trick for the pattern is not a duplicate")
	assert.Empty(t, must.OK(tricks.SamePattern(ctx, owner.ID, "bogus"))(t, "SamePattern of nothing"))
}
