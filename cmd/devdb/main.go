// Command devdb manages the local dev Postgres: the container, its
// migrations, and seed data. The db-* Makefile targets wrap it.
package main

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/gottschali/go-juggle/internal/db"
	"github.com/gottschali/go-juggle/internal/devseed"
	"github.com/jackc/pgx/v5"
	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/joho/godotenv"
	"github.com/pressly/goose/v3"
	"github.com/spf13/cobra"
)

var (
	engineFlag string
	portFlag   string
	testFlag   bool
	noSeedFlag bool
)

var rootCmd = &cobra.Command{
	Use:   "devdb",
	Short: "Manage the local dev Postgres",
	Long: `devdb manages the local dev Postgres: a docker or podman container holding a
dev database (` + devDB + `) and a test database (` + testDB + `). A linked git
worktree gets a pair of its own, suffixed with its name, so that one branch's
migrations don't break another's.

Commands act on DATABASE_URL when set (also read from .env), otherwise on the
container's dev database. --test targets the test database instead:
TEST_DATABASE_URL when set, otherwise the test database on the dev one's server.`,
	SilenceUsage: true,
}

var upCmd = &cobra.Command{
	Use:   "up",
	Short: "Start the container, create the test database, migrate both",
	Args:  cobra.NoArgs,
	RunE: func(cmd *cobra.Command, _ []string) error {
		ctx := cmd.Context()
		dev := databaseURL(false)
		// A server that already answers is used as it is, whoever started it.
		if !reachable(ctx, dev) {
			c, err := newContainer(engineFlag, portFlag)
			if err != nil {
				return err
			}
			if err := c.start(); err != nil {
				return err
			}
			if err := waitReady(ctx, maintenanceURL(dev)); err != nil {
				return err
			}
		}
		test := databaseURL(true)
		for _, dsn := range []string{dev, test} {
			name, err := databaseName(dsn)
			if err != nil {
				return err
			}
			if _, err := createDatabase(ctx, dsn, name, false); err != nil {
				return err
			}
			if err := migrate(ctx, dsn, "up"); err != nil {
				return err
			}
		}
		// A database without the dev logins gets them and the examples:
		// a worktree's new one, or one made by scripts/with-postgres.
		ok, err := seeded(ctx, dev)
		if err != nil {
			return err
		}
		if !ok {
			if err := devseed.Run(ctx, dev); err != nil {
				return err
			}
		}
		fmt.Printf("dev:  %s\ntest: %s\n", redact(dev), redact(test))
		return nil
	},
}

var downCmd = &cobra.Command{
	Use:   "down",
	Short: "Stop the container, keeping its data",
	Args:  cobra.NoArgs,
	RunE: func(*cobra.Command, []string) error {
		c, err := newContainer(engineFlag, portFlag)
		if err != nil {
			return err
		}
		return c.stop()
	},
}

var destroyCmd = &cobra.Command{
	Use:   "destroy",
	Short: "Remove the container and its data volume",
	Args:  cobra.NoArgs,
	RunE: func(*cobra.Command, []string) error {
		c, err := newContainer(engineFlag, portFlag)
		if err != nil {
			return err
		}
		return c.destroy()
	},
}

var migrateCmd = &cobra.Command{
	Use:   "migrate",
	Short: "Apply pending migrations",
	Args:  cobra.NoArgs,
	RunE: func(cmd *cobra.Command, _ []string) error {
		return migrate(cmd.Context(), databaseURL(testFlag), "up")
	},
}

var rollbackCmd = &cobra.Command{
	Use:   "rollback",
	Short: "Roll back the latest migration",
	Args:  cobra.NoArgs,
	RunE: func(cmd *cobra.Command, _ []string) error {
		return migrate(cmd.Context(), databaseURL(testFlag), "down")
	},
}

var redoCmd = &cobra.Command{
	Use:   "redo",
	Short: "Roll back the latest migration and apply it again",
	Args:  cobra.NoArgs,
	RunE: func(cmd *cobra.Command, _ []string) error {
		return migrate(cmd.Context(), databaseURL(testFlag), "redo")
	},
}

var statusCmd = &cobra.Command{
	Use:   "status",
	Short: "List migrations and whether each is applied",
	Args:  cobra.NoArgs,
	RunE: func(cmd *cobra.Command, _ []string) error {
		return migrate(cmd.Context(), databaseURL(testFlag), "status")
	},
}

var seedCmd = &cobra.Command{
	Use:   "seed",
	Short: "Load dev data (idempotent)",
	Args:  cobra.NoArgs,
	RunE: func(cmd *cobra.Command, _ []string) error {
		return devseed.Run(cmd.Context(), databaseURL(testFlag))
	},
}

var resetCmd = &cobra.Command{
	Use:   "reset",
	Short: "Drop and recreate the database, migrate, and seed",
	Args:  cobra.NoArgs,
	RunE: func(cmd *cobra.Command, _ []string) error {
		ctx := cmd.Context()
		dsn := databaseURL(testFlag)
		name, err := databaseName(dsn)
		if err != nil {
			return err
		}
		if _, err := createDatabase(ctx, dsn, name, true); err != nil {
			return err
		}
		if err := migrate(ctx, dsn, "up"); err != nil {
			return err
		}
		if noSeedFlag {
			return nil
		}
		return devseed.Run(ctx, dsn)
	},
}

var urlCmd = &cobra.Command{
	Use:   "url",
	Short: "Print the database's URL",
	Args:  cobra.NoArgs,
	RunE: func(*cobra.Command, []string) error {
		fmt.Println(databaseURL(testFlag))
		return nil
	},
}

var psqlCmd = &cobra.Command{
	Use:   "psql",
	Short: "Open a psql shell in the container",
	Args:  cobra.NoArgs,
	RunE: func(*cobra.Command, []string) error {
		c, err := newContainer(engineFlag, portFlag)
		if err != nil {
			return err
		}
		name, err := databaseName(databaseURL(testFlag))
		if err != nil {
			return err
		}
		return c.psql(name)
	},
}

func main() {
	// .env is optional and gitignored, same as for cmd/server.
	if err := godotenv.Load(); err != nil && !os.IsNotExist(err) {
		log.Fatalf("load .env: %v", err)
	}

	flags := rootCmd.PersistentFlags()
	flags.StringVar(&engineFlag, "engine", "",
		"container engine: docker or podman (default: CONTAINER_ENGINE, else whichever is on PATH)")
	flags.StringVar(&portFlag, "port", "5432", "host port the container publishes Postgres on")
	flags.BoolVar(&testFlag, "test", false,
		"target the test database ("+testDB+") instead of the dev one")
	resetCmd.Flags().BoolVar(&noSeedFlag, "no-seed", false, "skip seeding after migrating")

	rootCmd.AddCommand(upCmd, downCmd, destroyCmd, migrateCmd, rollbackCmd, redoCmd, statusCmd, seedCmd, resetCmd, psqlCmd, urlCmd)
	if err := rootCmd.Execute(); err != nil {
		os.Exit(1)
	}
}

// databaseURL is DATABASE_URL, or the container's dev database when unset;
// with test set, TEST_DATABASE_URL, or else the dev database's server's test
// database.
func databaseURL(test bool) string {
	if dsn := os.Getenv("TEST_DATABASE_URL"); test && dsn != "" {
		return dsn
	}
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		dsn = fmt.Sprintf("postgres://%s:%s@localhost:%s/%s?sslmode=disable",
			pgUser, pgPassword, portFlag, devDB+worktreeSuffix())
	}
	if !test {
		return dsn
	}
	u, err := url.Parse(dsn)
	if err != nil {
		return dsn
	}
	u.Path = "/" + testDB + worktreeSuffix()
	return u.String()
}

func databaseName(dsn string) (string, error) {
	u, err := url.Parse(dsn)
	if err != nil {
		return "", fmt.Errorf("parse database url: %w", err)
	}
	name := strings.TrimPrefix(u.Path, "/")
	if name == "" {
		return "", errors.New("database url names no database")
	}
	return name, nil
}

// redact hides the password in dsn for printing.
func redact(dsn string) string {
	u, err := url.Parse(dsn)
	if err != nil {
		return dsn
	}
	return u.Redacted()
}

// waitReady pings dsn until Postgres accepts connections. A fresh
// container initializes its data directory before listening on TCP.
func waitReady(ctx context.Context, dsn string) error {
	deadline := time.Now().Add(60 * time.Second)
	for {
		conn, err := pgx.Connect(ctx, dsn)
		if err == nil {
			return conn.Close(ctx)
		}
		if time.Now().After(deadline) {
			return fmt.Errorf("postgres not ready: %w", err)
		}
		time.Sleep(500 * time.Millisecond)
	}
}

// maintenanceURL is dsn's server's own database, there before ours are.
func maintenanceURL(dsn string) string {
	u, err := url.Parse(dsn)
	if err != nil {
		return dsn
	}
	u.Path = "/postgres"
	return u.String()
}

// reachable reports whether dsn's server answers.
func reachable(ctx context.Context, dsn string) bool {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	conn, err := pgx.Connect(ctx, maintenanceURL(dsn))
	if err != nil {
		return false
	}
	_ = conn.Close(ctx)
	return true
}

// seeded reports whether the migrated database at dsn has the dev logins.
func seeded(ctx context.Context, dsn string) (bool, error) {
	conn, err := pgx.Connect(ctx, dsn)
	if err != nil {
		return false, fmt.Errorf("connect: %w", err)
	}
	defer func() { _ = conn.Close(ctx) }()
	var ok bool
	const query = "SELECT EXISTS (SELECT 1 FROM users WHERE email = $1)"
	if err := conn.QueryRow(ctx, query, devseed.TestUsers[0].Email).Scan(&ok); err != nil {
		return false, fmt.Errorf("look for the dev logins: %w", err)
	}
	return ok, nil
}

// createDatabase creates name on dsn's server if missing, and reports
// whether it did. With recreate, it drops name first, disconnecting anything
// still using it.
func createDatabase(ctx context.Context, dsn, name string, recreate bool) (bool, error) {
	conn, err := pgx.Connect(ctx, maintenanceURL(dsn))
	if err != nil {
		return false, fmt.Errorf("connect to maintenance database: %w", err)
	}
	defer func() { _ = conn.Close(ctx) }()

	ident := pgx.Identifier{name}.Sanitize()
	if recreate {
		if _, err := conn.Exec(ctx, "DROP DATABASE IF EXISTS "+ident+" WITH (FORCE)"); err != nil {
			return false, fmt.Errorf("drop database %s: %w", name, err)
		}
		log.Printf("dropped database %s", name)
	}

	var exists bool
	const existsQuery = "SELECT EXISTS (SELECT 1 FROM pg_database WHERE datname = $1)"
	if err := conn.QueryRow(ctx, existsQuery, name).Scan(&exists); err != nil {
		return false, fmt.Errorf("check database %s: %w", name, err)
	}
	if exists {
		return false, nil
	}
	if _, err := conn.Exec(ctx, "CREATE DATABASE "+ident); err != nil {
		return false, fmt.Errorf("create database %s: %w", name, err)
	}
	log.Printf("created database %s", name)
	return true, nil
}

// migrate runs one goose operation (up, down, redo, status) against dsn.
func migrate(ctx context.Context, dsn, op string) error {
	sqlDB, err := sql.Open("pgx", dsn)
	if err != nil {
		return fmt.Errorf("open database: %w", err)
	}
	defer func() { _ = sqlDB.Close() }()

	provider, err := db.NewMigrationProvider(sqlDB)
	if err != nil {
		return err
	}

	name, _ := databaseName(dsn)
	switch op {
	case "up":
		results, err := provider.Up(ctx)
		printResults(name, results...)
		if err == nil && len(results) == 0 {
			log.Printf("%s: no pending migrations", name)
		}
		return err
	case "down":
		result, err := provider.Down(ctx)
		printResults(name, result)
		return err
	case "redo":
		result, err := provider.Down(ctx)
		printResults(name, result)
		if err != nil {
			return err
		}
		result, err = provider.UpByOne(ctx)
		printResults(name, result)
		return err
	case "status":
		statuses, err := provider.Status(ctx)
		if err != nil {
			return err
		}
		for _, s := range statuses {
			applied := "pending"
			if s.State == goose.StateApplied {
				applied = s.AppliedAt.Local().Format(time.DateTime)
			}
			fmt.Printf("%-20s %s\n", applied, s.Source.Path)
		}
		return nil
	}
	return fmt.Errorf("unknown migration op %q", op)
}

func printResults(database string, results ...*goose.MigrationResult) {
	for _, r := range results {
		if r != nil {
			log.Printf("%s: %s", database, r)
		}
	}
}
