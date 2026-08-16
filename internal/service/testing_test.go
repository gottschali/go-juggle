package service

import (
	"context"
	"crypto/rand"
	"database/sql"
	"fmt"
	"os"
	"testing"

	"github.com/gottschali/go-juggle/internal/db"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5/pgtype"
	_ "github.com/jackc/pgx/v5/stdlib"
)

// newTestQueries opens a DB pool against DATABASE_URL, migrates it, and
// returns generated queries ready to use. Integration tests using this are
// gated on DATABASE_URL (see `make db-up`), skipped otherwise.
func newTestQueries(t *testing.T) *dbgen.Queries {
	t.Helper()
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL not set; run against `make db-up` to exercise this test")
	}

	ctx := context.Background()
	migrationDB, err := sql.Open("pgx", dsn)
	if err != nil {
		t.Fatalf("open migration connection: %v", err)
	}
	if err := db.Migrate(ctx, migrationDB); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	if err := migrationDB.Close(); err != nil {
		t.Fatalf("close migration connection: %v", err)
	}

	pool, err := db.NewPool(ctx, dsn)
	if err != nil {
		t.Fatalf("open pool: %v", err)
	}
	t.Cleanup(pool.Close)

	return dbgen.New(pool)
}

func newTestUUID(t *testing.T) pgtype.UUID {
	t.Helper()
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil {
		t.Fatalf("rand: %v", err)
	}
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	return pgtype.UUID{Bytes: b, Valid: true}
}

// uniqueName returns prefix suffixed with a random id, so tests using a
// real (not per-run-reset) Postgres don't collide with earlier runs on
// tricks' globally-unique name constraint.
func uniqueName(t *testing.T, prefix string) string {
	t.Helper()
	return fmt.Sprintf("%s-%x", prefix, newTestUUID(t).Bytes)
}

func createTestUser(t *testing.T, q *dbgen.Queries) dbgen.User {
	t.Helper()
	id := newTestUUID(t)
	user, err := q.CreateUser(context.Background(), dbgen.CreateUserParams{
		ID:    id,
		Email: fmt.Sprintf("%x@example.test", id.Bytes),
	})
	if err != nil {
		t.Fatalf("create user: %v", err)
	}
	return user
}
