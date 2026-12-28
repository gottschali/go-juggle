package builtin

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/gottschali/go-juggle/pkg/siteswap"
)

// TestMultiplexPatterns checks the data: every entry is a multiplex pattern,
// listed once, the siteswaps before the Library of Juggling's tricks and each
// by number of props.
func TestMultiplexPatterns(t *testing.T) {
	var loj struct {
		Tricks []lojTrick `json:"tricks"`
	}
	require.NoError(t, json.Unmarshal(libraryOfJugglingJSON, &loj))
	notations := map[string]string{}
	for _, trick := range loj.Tricks {
		if trick.Siteswap != nil {
			notations[trick.Slug] = *trick.Siteswap
		}
	}
	patterns := must.OK(parseMultiplex())(t)
	// Library of Juggling tricks may share a siteswap; a wiki entry may not
	// repeat any pattern.
	seen := map[string]bool{}
	for _, p := range patterns {
		if p.Slug != "" {
			seen[service.CanonicalNotation(notations[p.Slug])] = true
		}
	}
	animations := must.OK(parseLojAnimations())(t)
	last, tricks := 0, false
	for _, p := range patterns {
		if p.Slug != "" && !tricks {
			last, tricks = 0, true
		}
		assert.Equal(t, tricks, p.Slug != "", "%s is among the tricks", p.Siteswap)
		if p.Like != "" {
			assert.Contains(t, animations, p.Like, p.Siteswap)
		}
		notation := p.Siteswap
		if p.Slug != "" {
			notation = notations[p.Slug]
		}
		s, err := siteswap.New(service.CanonicalNotation(notation))
		require.NoError(t, err, "%s%s", p.Slug, p.Siteswap)
		assert.Contains(t, notation, "[", p.Slug)
		assert.GreaterOrEqual(t, s.Props, last, "%s is out of order", notation)
		last = s.Props
		if p.Slug == "" {
			assert.NotEmpty(t, p.Article, notation)
			assert.False(t, seen[service.CanonicalNotation(notation)], "%s is listed twice", notation)
			seen[service.CanonicalNotation(notation)] = true
		}
	}
}

// checkMultiplexNaming reseeds the list over a catalog that has the
// Gattoplex as a bare siteswap, as databases from before the list do.
func checkMultiplexNaming(ctx context.Context, t *testing.T, pool *pgxpool.Pool, q *dbgen.Queries, system, loj pgtype.UUID) {
	t.Helper()
	gattoplex := func() dbgen.Trick {
		rows := must.OK(q.ListPublicTricksForPatterns(ctx, []string{"[54]24"}))(t)
		require.Len(t, rows, 1, "one trick for the pattern")
		assert.Equal(t, "Gattoplex", rows[0].Trick.Name.String)
		return rows[0].Trick
	}
	before := gattoplex()
	burrage := must.OK(q.ListPublicTricksForPatterns(ctx, []string{"[44][22]3"}))(t)
	require.Len(t, burrage, 1)
	assert.NotNil(t, service.DecodeAnimation(burrage[0].Trick.Animation).Choreo, "it moves like Burke's Barrage")
	_, err := pool.Exec(ctx, "UPDATE tricks SET name = NULL WHERE id = $1", before.ID)
	require.NoError(t, err)
	require.NoError(t, NewSeeder(q).multiplex(ctx, system, loj, system))
	assert.Equal(t, before.ID, gattoplex().ID, "the trick is named, not replaced")
	list := must.OK(q.GetTrickListByOwnerName(ctx, dbgen.GetTrickListByOwnerNameParams{UserID: system, Name: MultiplexList}))(t)
	assert.Len(t, must.OK(q.ListTrickListItems(ctx, list.ID))(t), len(must.OK(parseMultiplex())(t)), "every pattern is its own trick, listed once")

	// Another trick has the name: the pattern stays unnamed, and the load goes on.
	tx := must.OK(pool.Begin(ctx))(t)
	defer func() { _ = tx.Rollback(ctx) }()
	_, err = tx.Exec(ctx, "UPDATE tricks SET name = NULL WHERE id = $1", before.ID)
	require.NoError(t, err)
	_, err = tx.Exec(ctx, "UPDATE tricks SET name = 'gattoplex' WHERE name = 'Martin'")
	require.NoError(t, err)
	require.NoError(t, NewSeeder(q.WithTx(tx)).multiplex(ctx, system, loj, system))
	assert.False(t, must.OK(q.WithTx(tx).GetTrick(ctx, before.ID))(t).Name.Valid)

	// A named one that never got published doesn't stop the next load either.
	_, err = tx.Exec(ctx, "UPDATE tricks SET visibility = 'private' WHERE name = 'Six Ball Gattoplex'")
	require.NoError(t, err)
	require.NoError(t, NewSeeder(q.WithTx(tx)).multiplex(ctx, system, loj, system))
	public := must.OK(q.WithTx(tx).ListPublicTricksForPatterns(ctx, []string{"[65]25"}))(t)
	assert.Len(t, public, 1, "the list has a public trick for the pattern")
}
