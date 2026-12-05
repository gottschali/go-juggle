// Package dbtest gives each Postgres-backed test a database of its own.
// The first test to ask migrates a template database, once per test
// binary; tests then get clones of it (pgdbtemplate). A clone isn't dropped
// when its test ends but emptied and handed to the next test: cloning and
// dropping a database cost about 150ms, mostly forced checkpoints, and
// emptying one a few milliseconds. Either way a test sees only the rows it
// wrote itself, so it needs no unique names and no cleanup.
//
// The tests are gated on DATABASE_URL (`make test`), and skip without
// it. Its database is where the others are created and dropped from, so
// its user needs CREATEDB.
package dbtest

import (
	"context"
	"database/sql"
	"fmt"
	"os"
	"strings"
	"sync"
	"testing"

	"github.com/andrei-polukhin/pgdbtemplate"
	pgdbtemplatepgx "github.com/andrei-polukhin/pgdbtemplate-pgx"
	"github.com/gottschali/go-juggle/internal/db"
	"github.com/jackc/pgx/v5"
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

	freeMu sync.Mutex
	free   []*clone // emptied clones, ready for the next test
)

type clone struct {
	conn pgdbtemplate.DatabaseConnection
	pool *pgxpool.Pool
	name string
}

// Main runs a package's tests, then drops the template and any test
// database still left. Every package that uses NewPool calls it from
// TestMain:
//
//	func TestMain(m *testing.M) { os.Exit(dbtest.Main(m)) }
func Main(m *testing.M) int {
	code := m.Run()
	if manager != nil {
		for _, c := range free {
			_ = c.conn.Close()
		}
		free = nil
		if err := manager.Cleanup(context.Background()); err != nil {
			fmt.Fprintf(os.Stderr, "dbtest: drop the template: %v\n", err)
			code = max(code, 1)
		}
		provider.Close()
	}
	return code
}

// NewPool returns a pool on an empty, migrated database of t's own. It
// skips t when DATABASE_URL is not set.
func NewPool(t testing.TB) *pgxpool.Pool {
	t.Helper()
	if dsn == "" {
		t.Skip("DATABASE_URL not set; run `make test` to exercise this test")
	}
	setup.Do(func() { errSetup = initTemplate() })
	if errSetup != nil {
		t.Fatalf("dbtest: %v", errSetup)
	}

	ctx := context.Background()
	c := takeFree()
	if c == nil {
		conn, name, err := manager.CreateTestDatabase(ctx)
		if err != nil {
			t.Fatalf("dbtest: %v", err)
		}
		c = &clone{conn: conn, pool: conn.(*pgdbtemplatepgx.DatabaseConnection).Pool, name: name}
	}
	t.Cleanup(func() {
		if err := empty(context.Background(), c.pool); err != nil {
			// Not reusable: drop it as before.
			_ = c.conn.Close()
			if err := manager.DropTestDatabase(context.Background(), c.name); err != nil {
				t.Errorf("dbtest: %v", err)
			}
			return
		}
		freeMu.Lock()
		free = append(free, c)
		freeMu.Unlock()
	})
	return c.pool
}

func takeFree() *clone {
	freeMu.Lock()
	defer freeMu.Unlock()
	if len(free) == 0 {
		return nil
	}
	c := free[len(free)-1]
	free = free[:len(free)-1]
	return c
}

// empty deletes every row a test wrote, returning the database to the
// template's state: migrations create tables but insert no rows, and the
// schema has no sequences (ids are UUIDs). session_replication_role
// skips the foreign keys' triggers, so the tables can be emptied in any
// order; DELETE, not TRUNCATE, which swaps in new files for every table
// and is ten times slower on tables this small. Setting it takes a
// superuser, as the CI and devdb users are; for any other user, TRUNCATE.
func empty(ctx context.Context, pool *pgxpool.Pool) error {
	var tables []string
	rows, err := pool.Query(ctx, `SELECT format('%I.%I', schemaname, tablename) FROM pg_tables
		WHERE schemaname NOT IN ('pg_catalog', 'information_schema') AND tablename <> 'goose_db_version'`)
	if err != nil {
		return err
	}
	for rows.Next() {
		var table string
		if err := rows.Scan(&table); err != nil {
			return err
		}
		tables = append(tables, table)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	if len(tables) == 0 {
		return nil
	}

	batch := &pgx.Batch{}
	batch.Queue("BEGIN")
	batch.Queue("SET LOCAL session_replication_role = replica")
	for _, table := range tables {
		batch.Queue("DELETE FROM " + table)
	}
	batch.Queue("COMMIT")
	if err := pool.SendBatch(ctx, batch).Close(); err == nil {
		return nil
	}
	_, err = pool.Exec(ctx, "TRUNCATE "+strings.Join(tables, ", ")+" CASCADE")
	return err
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
