// Package dbtest gives each Postgres-backed test a database of its own.
// The first test to ask migrates a template database, once per test
// binary; every test then gets a clone of it (pgdbtemplate), dropped when
// the test ends. A test sees only the rows it wrote itself, so it needs no
// unique names and no cleanup.
//
// The tests are gated on DATABASE_URL (`make test-db`), and skip without
// it. Its database is where the others are created and dropped from, so
// its user needs CREATEDB.
package dbtest

import (
	"context"
	"database/sql"
	"fmt"
	"os"
	"sync"
	"testing"

	"github.com/andrei-polukhin/pgdbtemplate"
	pgdbtemplatepgx "github.com/andrei-polukhin/pgdbtemplate-pgx"
	"github.com/gottschali/go-juggle/internal/db"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	_ "github.com/jackc/pgx/v5/stdlib" // the "pgx" driver goose migrates through
)

var (
	dsn = os.Getenv("DATABASE_URL")

	setup    sync.Once
	provider *pgdbtemplatepgx.ConnectionProvider
	manager  *pgdbtemplate.TemplateManager
	errSetup error
)

// Main runs a package's tests, then drops the template and any test
// database still left. Every package that uses NewPool calls it from
// TestMain:
//
//	func TestMain(m *testing.M) { os.Exit(dbtest.Main(m)) }
func Main(m *testing.M) int {
	code := m.Run()
	if manager != nil {
		if err := manager.Cleanup(context.Background()); err != nil {
			fmt.Fprintf(os.Stderr, "dbtest: drop the template: %v\n", err)
			code = max(code, 1)
		}
		provider.Close()
	}
	return code
}

// NewPool returns a pool on a fresh, migrated database that is dropped
// when t ends. It skips t when DATABASE_URL is not set.
func NewPool(t testing.TB) *pgxpool.Pool {
	t.Helper()
	if dsn == "" {
		t.Skip("DATABASE_URL not set; run `make test-db` to exercise this test")
	}
	setup.Do(func() { errSetup = initTemplate() })
	if errSetup != nil {
		t.Fatalf("dbtest: %v", errSetup)
	}

	ctx := context.Background()
	conn, name, err := manager.CreateTestDatabase(ctx)
	if err != nil {
		t.Fatalf("dbtest: %v", err)
	}
	t.Cleanup(func() {
		_ = conn.Close()
		if err := manager.DropTestDatabase(context.Background(), name); err != nil {
			t.Errorf("dbtest: %v", err)
		}
	})
	return conn.(*pgdbtemplatepgx.DatabaseConnection).Pool
}

func initTemplate() error {
	cfg, err := pgconn.ParseConfig(dsn)
	if err != nil {
		return fmt.Errorf("parse DATABASE_URL: %w", err)
	}
	provider = pgdbtemplatepgx.NewConnectionProvider(func(name string) string {
		return pgdbtemplate.ReplaceDatabaseInConnectionString(dsn, name)
	})
	manager, err = pgdbtemplate.NewTemplateManager(pgdbtemplate.Config{
		ConnectionProvider: provider,
		MigrationRunner:    gooseRunner{},
		AdminDBName:        cfg.Database,
	})
	if err != nil {
		return err
	}
	return manager.Initialize(context.Background())
}

// gooseRunner migrates the template with the server's own migrations.
type gooseRunner struct{}

func (gooseRunner) RunMigrations(ctx context.Context, conn pgdbtemplate.DatabaseConnection) error {
	sqlDB, err := sql.Open("pgx", conn.(*pgdbtemplatepgx.DatabaseConnection).Pool.Config().ConnString())
	if err != nil {
		return err
	}
	defer func() { _ = sqlDB.Close() }()
	return db.Migrate(ctx, sqlDB)
}
