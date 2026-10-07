package service

import (
	"context"
	"database/sql"
	"fmt"
	"os"
	"testing"

	"github.com/google/uuid"
	"github.com/gottschali/go-juggle/internal/db"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	_ "github.com/jackc/pgx/v5/stdlib"
)

// newTestQueries opens a DB pool against DATABASE_URL, migrates it, and
// returns generated queries ready to use. Integration tests using this are
// gated on DATABASE_URL (see `make db-up`), skipped otherwise.
func newTestQueries(t *testing.T) *dbgen.Queries {
	t.Helper()
	q, _ := newTestDB(t)
	return q
}

// newTestDB is newTestQueries plus the pool itself, for services that run
// transactions.
func newTestDB(t *testing.T) (*dbgen.Queries, *pgxpool.Pool) {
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

	return dbgen.New(pool), pool
}

// named is TrickFields for a trick with just a name.
func named(name string) TrickFields {
	return TrickFields{Name: &name}
}

func newTestUUID(t *testing.T) pgtype.UUID {
	t.Helper()
	id, err := uuid.NewRandom()
	if err != nil {
		t.Fatalf("uuid: %v", err)
	}
	return pgtype.UUID{Bytes: id, Valid: true}
}

// uniqueName returns prefix suffixed with a random id, so tests using a
// real (not per-run-reset) Postgres don't collide with earlier runs on
// per-owner unique names.
func uniqueName(t *testing.T, prefix string) string {
	t.Helper()
	return fmt.Sprintf("%s-%x", prefix, newTestUUID(t).Bytes)
}

func createTestUser(t *testing.T, q *dbgen.Queries) dbgen.User {
	t.Helper()
	id := newTestUUID(t)
	user, err := q.CreateUser(context.Background(), dbgen.CreateUserParams{
		ID:       id,
		Email:    fmt.Sprintf("%x@example.test", id.Bytes),
		Username: fmt.Sprintf("u%x", id.Bytes[8:]),
	})
	if err != nil {
		t.Fatalf("create user: %v", err)
	}
	return user
}
