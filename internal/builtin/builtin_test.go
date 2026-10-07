package builtin

import (
	"context"
	"database/sql"
	"os"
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
