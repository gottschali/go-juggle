package builtin

import (
	"bytes"
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"github.com/gottschali/go-juggle/internal/db/dbtest"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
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

	if err := Seed(ctx, pool, q); err != nil {
		t.Fatalf("Seed: %v", err)
	}
	stored, err := q.GetBuiltinSeedChecksum(ctx, seedName)
	if err != nil || stored != checksum() {
		t.Fatalf("checksum = %q, %v; want %q", stored, err, checksum())
	}

	system, err := q.GetUserByEmail(ctx, SystemEmail)
	if err != nil {
		t.Fatalf("system account: %v", err)
	}
	if !system.IsSystem || system.PasswordHash.Valid {
		t.Errorf("system account = %+v, want is_system and no password", system)
	}
	for name, minItems := range map[string]int{LibraryOfJugglingList: 100, ThreeBallSiteswapsList: len(threeBallSiteswaps)} {
		list, err := q.GetTrickListByOwnerName(ctx, dbgen.GetTrickListByOwnerNameParams{UserID: system.ID, Name: name})
		if err != nil {
			t.Fatalf("list %q: %v", name, err)
		}
		if list.Visibility != dbgen.ListVisibilityPublic {
			t.Errorf("list %q visibility = %s, want public", name, list.Visibility)
		}
		items, err := q.ListTrickListItems(ctx, list.ID)
		if err != nil {
			t.Fatalf("items of %q: %v", name, err)
		}
		if len(items) < minItems {
			t.Errorf("list %q has %d items, want at least %d", name, len(items), minItems)
		}
	}

	tags, err := q.ListTagsForOwner(ctx, system.ID)
	if err != nil {
		t.Fatalf("tags: %v", err)
	}
	// The left and right tags became a log's side (migration 00019).
	for _, tag := range tags {
		if tag.IsFixed && (tag.Name == "left" || tag.Name == "right") {
			t.Errorf("fixed tag %q still seeded", tag.Name)
		}
	}

	// The postal code 1115 and Bachtel (1115 m) are both rotations of 5111.
	trivia, err := q.ListTriviaByPattern(ctx, "5111")
	if err != nil {
		t.Fatalf("trivia: %v", err)
	}
	keys := map[string]bool{}
	for _, tr := range trivia {
		keys[tr.BuiltinKey.String] = true
	}
	if !keys["plz:1115"] || !keys["mountain:Bachtel"] {
		t.Errorf("trivia about 5111 = %v, want plz:1115 and mountain:Bachtel", keys)
	}
	// A reload with changed data drops the facts it no longer has.
	staleID, err := NewUUID()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := q.UpsertBuiltinTrivia(ctx, dbgen.UpsertBuiltinTriviaParams{
		ID: staleID, Notation: "3", Pattern: "3", Title: "stale", BuiltinKey: Text("test:stale"),
		CreatedAt: trivia[0].CreatedAt, CreatedBy: system.ID,
	}); err != nil {
		t.Fatalf("add a stale fact: %v", err)
	}
	if err := NewSeeder(q).trivia(ctx, system.ID); err != nil {
		t.Fatalf("reload trivia: %v", err)
	}
	if rows, _ := q.ListTriviaByPattern(ctx, "3"); slices.ContainsFunc(rows, func(tr dbgen.Trivia) bool { return tr.BuiltinKey.String == "test:stale" }) {
		t.Error("the reload kept a built-in fact the data doesn't have")
	}

	// Unchanged data: the second run returns before touching any row.
	before, err := q.GetTrickListByOwnerName(ctx, dbgen.GetTrickListByOwnerNameParams{UserID: system.ID, Name: ThreeBallSiteswapsList})
	if err != nil {
		t.Fatal(err)
	}
	if err := Seed(ctx, pool, q); err != nil {
		t.Fatalf("Seed (second run): %v", err)
	}
	after, err := q.GetTrickListByOwnerName(ctx, dbgen.GetTrickListByOwnerNameParams{UserID: system.ID, Name: ThreeBallSiteswapsList})
	if err != nil {
		t.Fatal(err)
	}
	if after.ID != before.ID || after.UpdatedAt != before.UpdatedAt {
		t.Errorf("second run changed the list: %+v -> %+v", before, after)
	}
}

// TestTriviaDataIsCurrent fails when data/trivia.json no longer matches
// the web app's PLZ and mountain datasets; `go run ./cmd/gentrivia`
// regenerates it.
func TestTriviaDataIsCurrent(t *testing.T) {
	want, err := TriviaFromPublicDir(filepath.Join("..", "..", "apps", "web", "public"))
	if err != nil {
		t.Fatalf("build trivia: %v", err)
	}
	if !bytes.Equal(triviaJSON, want) {
		t.Error("data/trivia.json is stale; run `go run ./cmd/gentrivia`")
	}
	var trivia []Trivia
	if err := json.Unmarshal(triviaJSON, &trivia); err != nil {
		t.Fatal(err)
	}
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
	if err := Seed(ctx, pool, q); err != nil {
		t.Fatalf("Seed: %v", err)
	}
	// As a database seeded before the fixes has them: Reverse Crossunder
	// without its asterisk, Pendulum Drop with a colliding siteswap.
	for name, notation := range map[string]string{
		"Reverse Crossunder": "(4x,4x)(4x,0)",
		"Pendulum Drop":      "(4x,2x)(4,2)",
	} {
		if _, err := pool.Exec(ctx, `WITH s AS (
				INSERT INTO siteswaps (id, notation, num_props, period, max_throw, is_excited, is_prime,
					is_multiplex, is_sync, is_passing, multiplex, jugglers, heights, orbits, info, analysis_version)
				SELECT gen_random_uuid(), $2, num_props, period, max_throw, is_excited, is_prime,
					is_multiplex, is_sync, is_passing, multiplex, jugglers, heights, orbits, info, analysis_version
				FROM siteswaps WHERE notation = '(4x,4x)(4x,0)*' RETURNING id)
			UPDATE tricks SET siteswap_id = (SELECT id FROM s) WHERE name = $1`, name, notation); err != nil {
			t.Fatalf("seed %s's old siteswap: %v", name, err)
		}
	}
	if _, err := pool.Exec(ctx, "DELETE FROM builtin_seed"); err != nil {
		t.Fatal(err)
	}
	if err := Seed(ctx, pool, q); err != nil {
		t.Fatalf("second Seed: %v", err)
	}

	fixed := service.CanonicalNotation("(4x,4x)(4x,0)*")
	for name, want := range map[string]string{"Reverse Crossunder": fixed, "Pendulum Drop": ""} {
		var notation *string
		if err := pool.QueryRow(ctx, `SELECT s.notation FROM tricks t LEFT JOIN siteswaps s ON s.id = t.siteswap_id
			WHERE t.name = $1`, name).Scan(&notation); err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		got := "" // no siteswap
		if notation != nil {
			got = *notation
		}
		if got != want {
			t.Errorf("%s's siteswap = %q, want %q", name, got, want)
		}
	}
}
