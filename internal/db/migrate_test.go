package db_test

import (
	"context"
	"database/sql"
	"os"
	"testing"

	"github.com/gottschali/go-juggle/internal/db"
	"github.com/gottschali/go-juggle/internal/db/dbtest"
	_ "github.com/jackc/pgx/v5/stdlib"
)

func TestMain(m *testing.M) { os.Exit(dbtest.Main(m)) }

// TestMigrationVersionsUnique builds the provider without a database: goose
// collects the embedded migrations up front and rejects two files sharing a
// version number, which otherwise only surfaces when the server starts. Two
// branches that each add the next-numbered migration merge cleanly in git,
// so this is the check that catches it.
func TestMigrationVersionsUnique(t *testing.T) {
	// sql.Open doesn't connect, so no Postgres is needed here.
	sqlDB, err := sql.Open("pgx", "")
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	defer func() {
		if err := sqlDB.Close(); err != nil {
			t.Errorf("close: %v", err)
		}
	}()

	if _, err := db.NewMigrationProvider(sqlDB); err != nil {
		t.Fatal(err)
	}
}

// TestMigrate checks the migrations against a real Postgres (gated on
// DATABASE_URL, see `make test-db`). dbtest already ran them on an empty
// database to build its template, so this one starts migrated.
func TestMigrate(t *testing.T) {
	sqlDB := openTestDB(t)

	// Running again should be a no-op, not an error: startup calls this on
	// every boot, including when nothing changed.
	if err := db.Migrate(context.Background(), sqlDB); err != nil {
		t.Fatalf("Migrate (second run): %v", err)
	}

	wantTables := []string{
		"users", "sessions",
		"tricks", "trick_lists", "trick_list_items",
		"siteswaps",
		"tags", "trick_tags", "trick_references",
		"builtin_seed",
	}
	const q = `SELECT count(*) FROM information_schema.tables WHERE table_name = $1`
	for _, table := range wantTables {
		var count int
		if err := sqlDB.QueryRow(q, table).Scan(&count); err != nil {
			t.Fatalf("verify %s exists: %v", table, err)
		}
		if count != 1 {
			t.Errorf("expected table %s to exist after migration, got count=%d", table, count)
		}
	}
}
