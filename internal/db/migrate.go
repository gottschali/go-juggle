// Package db wires up the application's database connection and schema
// migrations. Generated query code lives in the db/gen subpackage.
package db

import (
	"context"
	"database/sql"
	"embed"
	"fmt"
	"io/fs"

	"github.com/pressly/goose/v3"
	"github.com/pressly/goose/v3/lock"
)

//go:embed migrations/*.sql
var migrationsFS embed.FS

// Migrate applies any pending goose migrations to db, holding a Postgres
// session-level advisory lock for the duration so concurrently-starting
// instances (a rolling deploy, several replicas) serialize their migration
// attempts instead of racing.
func Migrate(ctx context.Context, db *sql.DB) error {
	migrationsDir, err := fs.Sub(migrationsFS, "migrations")
	if err != nil {
		return fmt.Errorf("db: locate embedded migrations: %w", err)
	}

	locker, err := lock.NewPostgresSessionLocker()
	if err != nil {
		return fmt.Errorf("db: create migration lock: %w", err)
	}

	provider, err := goose.NewProvider(goose.DialectPostgres, db, migrationsDir,
		goose.WithSessionLocker(locker))
	if err != nil {
		return fmt.Errorf("db: create migration provider: %w", err)
	}

	if _, err := provider.Up(ctx); err != nil {
		return fmt.Errorf("db: run migrations: %w", err)
	}
	return nil
}
