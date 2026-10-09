package builtin

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"github.com/gottschali/go-juggle/internal/db"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	_ "github.com/jackc/pgx/v5/stdlib"
)

// TestSeed loads the built-in data against a real Postgres (gated on
// DATABASE_URL, see `make test-db`) and checks the lists exist, are
// public, and that a second run is a no-op.
func TestSeed(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL not set; run against `make db-up` to exercise this test")
	}
	ctx := context.Background()
	migrationDB, err := sql.Open("pgx", dsn)
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	if err := db.Migrate(ctx, migrationDB); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	_ = migrationDB.Close()
	pool, err := db.NewPool(ctx, dsn)
	if err != nil {
		t.Fatalf("pool: %v", err)
	}
	t.Cleanup(pool.Close)
	q := dbgen.New(pool)

	// Forget any earlier run so this one actually loads.
	if _, err := pool.Exec(ctx, "DELETE FROM builtin_seed WHERE name = $1", seedName); err != nil {
		t.Fatalf("reset checksum: %v", err)
	}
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
	fixed := map[string]bool{}
	for _, tag := range tags {
		if tag.IsFixed {
			fixed[tag.Name] = true
		}
	}
	if !fixed[LeftTag] || !fixed[RightTag] {
		t.Errorf("fixed tags = %v, want %q and %q among them", fixed, LeftTag, RightTag)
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
