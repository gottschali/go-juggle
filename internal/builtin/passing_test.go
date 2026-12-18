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
)

func TestParsePassing(t *testing.T) {
	patterns := must.OK(parsePassing(passingTXT))(t)
	byName := map[string]clubTrick{}
	for _, p := range patterns {
		byName[p.names[0]] = p
	}
	assert.Equal(t, "<3p33|3p33>", byName["3-count"].siteswap)
	assert.Equal(t, []string{"Pass pass self", "PPS"}, byName["Pass pass self"].names)
	assert.Equal(t, "<3p|3p>", byName["1-count"].siteswap)

	_, err := parsePassing([]byte("3B 3 3 | 3A 3 4; Broken\n"))
	require.ErrorContains(t, err, "Broken")
	_, err = parsePassing([]byte("3B 3 3 | 3A 3 3\n"))
	require.ErrorContains(t, err, "no name")
}

func TestSeedPassing(t *testing.T) {
	ctx := context.Background()
	pool := dbtest.NewPool(t)
	q := dbgen.New(pool)
	require.NoError(t, Seed(ctx, pool, q))

	system := must.OK(q.GetUserByEmail(ctx, pgtype.Text{String: SystemEmail, Valid: true}))(t)
	list := must.OK(q.GetTrickListByOwnerName(ctx, dbgen.GetTrickListByOwnerNameParams{UserID: system.ID, Name: PassingList}))(t)
	assert.Equal(t, dbgen.ListVisibilityPublic, list.Visibility)
	items := must.OK(q.ListTrickListItems(ctx, list.ID))(t)
	assert.Len(t, items, len(must.OK(parsePassing(passingTXT))(t)))

	pps := must.OK(q.GetTrick(ctx, items[slicesIndexName(t, q, items, "Pass pass self")].TrickID))(t)
	assert.Equal(t, "Also called PPS.", pps.Description.String)
	assert.Equal(t, int16(6), pps.NumProps.Int16)
	feed := must.OK(q.GetTrick(ctx, items[slicesIndexName(t, q, items, "3-count feed")].TrickID))(t)
	assert.Equal(t, int16(9), feed.NumProps.Int16)

	threeCount := items[slicesIndexName(t, q, items, "3-count")].TrickID
	refs := must.OK(q.ListReferencesForTrick(ctx, threeCount))(t)
	require.Len(t, refs, 1, "related to its four-handed cousin")
	assert.Equal(t, dbgen.RefKindRelated, refs[0].Kind)
	cousin := refs[0].ToTrickID
	if cousin == threeCount {
		cousin = refs[0].FromTrickID
	}
	cousinTrick := must.OK(q.GetTrick(ctx, cousin))(t)
	assert.Equal(t, "966", must.OK(q.GetSiteswap(ctx, cousinTrick.SiteswapID))(t).Notation, "the 7 club three count")

	fourHanded := must.OK(NewSeeder(q).fourHanded(ctx, system.ID))(t)
	require.NoError(t, NewSeeder(q).passing(ctx, system.ID, fourHanded), "seeding again")
	assert.Len(t, must.OK(q.ListReferencesForTrick(ctx, threeCount))(t), 1, "seeding again adds no references")
	assert.Len(t, must.OK(q.ListTrickListItems(ctx, list.ID))(t), len(items), "seeding again adds no tricks")
}
