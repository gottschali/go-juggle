package builtin

import (
	"bytes"
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/db/dbtest"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/gottschali/go-juggle/internal/service"
)

func TestMain(m *testing.M) { os.Exit(dbtest.Main(m)) }

// TestSeed loads the built-in data against a real Postgres (gated on
// DATABASE_URL, which `make test` sets) and checks the lists exist, are
// public, and that a second run is a no-op.
func TestSeed(t *testing.T) {
	ctx := context.Background()
	pool := dbtest.NewPool(t)
	q := dbgen.New(pool)

	err := Seed(ctx, pool, q)
	require.NoError(t, err, "Seed")
	stored, err := q.GetBuiltinSeedChecksum(ctx, seedName)
	require.NoError(t, err)
	require.Equal(t, checksum(), stored, "checksum = %q, %v; want %q", stored, err, checksum())

	system, err := q.GetUserByEmail(ctx, pgtype.Text{String: SystemEmail, Valid: true})
	require.NoError(t, err, "system account")
	assert.True(t, system.IsSystem)
	assert.False(t, system.PasswordHash.Valid)
	for name, minItems := range map[string]int{LibraryOfJugglingList: 100, ThreeBallSiteswapsList: len(threeBallSiteswaps)} {
		list, err := q.GetTrickListByOwnerName(ctx, dbgen.GetTrickListByOwnerNameParams{UserID: system.ID, Name: name})
		require.NoError(t, err, "list %q", name)
		assert.Equal(t, dbgen.ListVisibilityPublic, list.Visibility, "list %q visibility = %s, want public", name, list.Visibility)
		items := must.OK(q.ListTrickListItems(ctx, list.ID))(t, "items of %q", name)
		assert.GreaterOrEqual(t, len(items), minItems, "list %q has %d items, want at least %d", name, len(items), minItems)
	}

	tags, err := q.ListTagsForOwner(ctx, system.ID)
	require.NoError(t, err, "tags")
	// The left and right tags became a log's side (migration 00019).
	for _, tag := range tags {
		if tag.IsFixed && (tag.Name == "left" || tag.Name == "right") {
			t.Errorf("fixed tag %q still seeded", tag.Name)
		}
	}

	// The postal code 1115 and Bachtel (1115 m) are both rotations of 5111.
	trivia, err := q.ListTriviaByPattern(ctx, "5111")
	require.NoError(t, err, "trivia")
	keys := map[string]bool{}
	for _, tr := range trivia {
		keys[tr.BuiltinKey.String] = true
	}
	assert.True(t, keys["plz:1115"])
	assert.True(t, keys["mountain:Bachtel"])
	// A reload with changed data drops the facts it no longer has.
	staleID := NewUUID()
	must.OK(q.UpsertBuiltinTrivia(ctx, dbgen.UpsertBuiltinTriviaParams{
		ID: staleID, Notation: "3", Pattern: "3", Title: "stale", BuiltinKey: Text("test:stale"),
		CreatedAt: trivia[0].CreatedAt, CreatedBy: system.ID,
	}))(t, "add a stale fact")
	require.NoError(t, NewSeeder(q).trivia(ctx, system.ID), "reload trivia")
	rows, _ := q.ListTriviaByPattern(ctx, "3")
	assert.False(t, slices.ContainsFunc(rows, func(tr dbgen.Trivia) bool { return tr.BuiltinKey.String == "test:stale" }), "the reload kept a built-in fact the data doesn't have")

	// Unchanged data: the second run returns before touching any row.
	before, err := q.GetTrickListByOwnerName(ctx, dbgen.GetTrickListByOwnerNameParams{UserID: system.ID, Name: ThreeBallSiteswapsList})
	require.NoError(t, err)
	require.NoError(t, Seed(ctx, pool, q), "Seed (second run)")
	after := must.OK(q.GetTrickListByOwnerName(ctx, dbgen.GetTrickListByOwnerNameParams{UserID: system.ID, Name: ThreeBallSiteswapsList}))(t)
	assert.Equal(t, before.ID, after.ID)
	assert.Equal(t, before.UpdatedAt, after.UpdatedAt)
}

// TestTriviaDataIsCurrent fails when data/trivia.json no longer matches
// the web app's PLZ and mountain datasets; `go run ./cmd/gentrivia`
// regenerates it.
func TestTriviaDataIsCurrent(t *testing.T) {
	want, err := TriviaFromPublicDir(filepath.Join("..", "..", "apps", "web", "public"))
	require.NoError(t, err, "build trivia")
	assert.True(t, bytes.Equal(triviaJSON, want), "data/trivia.json is stale; run `go run ./cmd/gentrivia`")
	var trivia []Trivia
	require.NoError(t, json.Unmarshal(triviaJSON, &trivia))
	seen := map[string]bool{}
	for _, tr := range trivia {
		if seen[tr.Key] {
			t.Errorf("duplicate key %q", tr.Key)
		}
		seen[tr.Key] = true
	}
}

// TestSeedFixesBuiltinSiteswaps checks that a siteswap fixed in the data
// replaces the one a built-in trick was seeded with before.
func TestSeedFixesBuiltinSiteswaps(t *testing.T) {
	ctx := context.Background()
	pool := dbtest.NewPool(t)
	q := dbgen.New(pool)
	err := Seed(ctx, pool, q)
	require.NoError(t, err, "Seed")
	// As a database seeded before the fixes has them: Reverse Crossunder
	// without its asterisk, Pendulum Drop with a colliding siteswap.
	for name, notation := range map[string]string{
		"Reverse Crossunder": "(4x,4x)(4x,0)",
		"Pendulum Drop":      "(4x,2x)(4,2)",
	} {
		must.OK(pool.Exec(ctx, `WITH s AS (
				INSERT INTO siteswaps (id, notation, num_props, period, max_throw, is_excited, is_prime,
					is_multiplex, is_sync, is_passing, multiplex, jugglers, heights, orbits, info, analysis_version)
				SELECT gen_random_uuid(), $2, num_props, period, max_throw, is_excited, is_prime,
					is_multiplex, is_sync, is_passing, multiplex, jugglers, heights, orbits, info, analysis_version
				FROM siteswaps WHERE notation = '(4x,4x)(4x,0)*' RETURNING id)
			UPDATE tricks SET siteswap_id = (SELECT id FROM s) WHERE name = $1`, name, notation))(t, "seed %s's old siteswap", name)
	}
	must.OK(pool.Exec(ctx, "DELETE FROM builtin_seed"))(t)
	require.NoError(t, Seed(ctx, pool, q), "second Seed")

	fixed := service.CanonicalNotation("(4x,4x)(4x,0)*")
	for name, want := range map[string]string{"Reverse Crossunder": fixed, "Pendulum Drop": ""} {
		var notation *string
		require.NoError(t, pool.QueryRow(ctx, `SELECT s.notation FROM tricks t LEFT JOIN siteswaps s ON s.id = t.siteswap_id
			WHERE t.name = $1`, name).Scan(&notation), "%s", name)
		got := "" // no siteswap
		if notation != nil {
			got = *notation
		}
		assert.Equal(t, want, got, "%s's siteswap = %q, want %q", name, got, want)
	}
}

// TestSeedAnimatesBuiltinTricks checks the Library of Juggling tricks take
// their hand movement from the data, and a reload puts back one changed
// since.
func TestSeedAnimatesBuiltinTricks(t *testing.T) {
	ctx := context.Background()
	pool := dbtest.NewPool(t)
	q := dbgen.New(pool)
	require.NoError(t, Seed(ctx, pool, q), "Seed")
	system := must.OK(q.GetUserByEmail(ctx, pgtype.Text{String: SystemEmail, Valid: true}))(t)
	trick := func(name string) dbgen.Trick {
		return must.OK(q.GetTrickByOwnerName(ctx, dbgen.GetTrickByOwnerNameParams{
			OwnerID: system.ID, Name: Text(name),
		}))(t, "%s", name)
	}
	assert.Equal(t, &service.TrickAnimation{Preset: new("millsmess")}, service.DecodeAnimation(trick("Mills Mess").Animation))
	assert.Nil(t, trick("Cascade").Animation, "the cascade is the animator's default")

	must.OK(pool.Exec(ctx, `UPDATE tricks SET animation = '{"preset": "cascade"}' WHERE name = 'Mills Mess'`))(t)
	must.OK(pool.Exec(ctx, `UPDATE tricks SET animation = '{"preset": "windmill"}' WHERE name = 'Cascade'`))(t)
	must.OK(pool.Exec(ctx, "DELETE FROM builtin_seed"))(t)
	require.NoError(t, Seed(ctx, pool, q), "second Seed")
	assert.Equal(t, &service.TrickAnimation{Preset: new("millsmess")}, service.DecodeAnimation(trick("Mills Mess").Animation))
	assert.Nil(t, trick("Cascade").Animation, "a built-in trick the data does not animate goes back to the defaults")
}

// TestSeedLibraryOfJugglingIsALearningPath checks the Library of Juggling
// comes as a learning path made from its tricks' prerequisites, with no
// connection the others already imply.
func TestSeedLibraryOfJugglingIsALearningPath(t *testing.T) {
	ctx := context.Background()
	pool := dbtest.NewPool(t)
	q := dbgen.New(pool)
	require.NoError(t, Seed(ctx, pool, q), "Seed")
	system := must.OK(q.GetUserByEmail(ctx, pgtype.Text{String: SystemEmail, Valid: true}))(t)
	list := must.OK(q.GetTrickListByOwnerName(ctx, dbgen.GetTrickListByOwnerNameParams{UserID: system.ID, Name: LibraryOfJugglingList}))(t)
	assert.Equal(t, dbgen.ListModePathway, list.Mode)
	rows := must.OK(q.ListTrickListEdges(ctx, list.ID))(t)
	require.NotEmpty(t, rows, "connections from the prerequisites")
	edges := make([][2]pgtype.UUID, len(rows))
	for i, r := range rows {
		edges[i] = [2]pgtype.UUID{r.FromItemID, r.ToItemID}
	}
	for i, e := range edges {
		rest := append(append([][2]pgtype.UUID{}, edges[:i]...), edges[i+1:]...)
		assert.False(t, reaches(rest, e[0], e[1]), "connection %d is implied by the others", i)
		assert.False(t, reaches(edges, e[1], e[0]), "connection %d closes a cycle", i)
	}

	// Seeding again adds nothing.
	must.OK(pool.Exec(ctx, "DELETE FROM builtin_seed"))(t)
	require.NoError(t, Seed(ctx, pool, q), "second Seed")
	assert.Len(t, must.OK(q.ListTrickListEdges(ctx, list.ID))(t), len(rows))
}
