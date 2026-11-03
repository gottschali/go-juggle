package service

import (
	"context"
	"fmt"
	"os"
	"testing"

	"github.com/google/uuid"
	"github.com/gottschali/go-juggle/internal/db/dbtest"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestMain(m *testing.M) { os.Exit(dbtest.Main(m)) }

// newTestQueries returns generated queries on a database of the test's
// own (dbtest), skipping the test without DATABASE_URL.
func newTestQueries(t *testing.T) *dbgen.Queries {
	t.Helper()
	q, _ := newTestDB(t)
	return q
}

// newTestDB is newTestQueries plus the pool itself, for services that run
// transactions.
func newTestDB(t *testing.T) (*dbgen.Queries, *pgxpool.Pool) {
	t.Helper()
	pool := dbtest.NewPool(t)
	return dbgen.New(pool), pool
}

// named is TrickFields for a trick with just a name.
func named(name string) TrickFields {
	return TrickFields{Name: &name}
}

func newTestUUID(t *testing.T) pgtype.UUID {
	t.Helper()
	id := must.OK(uuid.NewRandom())(t, "uuid")
	return pgtype.UUID{Bytes: id, Valid: true}
}

func createTestUser(t *testing.T, q *dbgen.Queries) dbgen.User {
	t.Helper()
	id := newTestUUID(t)
	user := must.OK(q.CreateUser(context.Background(), dbgen.CreateUserParams{
		ID:       id,
		Email:    pgtype.Text{String: fmt.Sprintf("%x@example.test", id.Bytes), Valid: true},
		Username: fmt.Sprintf("u%x", id.Bytes[8:]),
	}))(t, "create user")
	return user
}
