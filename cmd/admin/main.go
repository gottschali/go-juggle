// Command admin grants or revokes the admin role, which the API never
// hands out itself. It acts on the database in DATABASE_URL (also read
// from .env), e.g. production's:
//
//	DATABASE_URL=postgres://... go run ./cmd/admin grant you@example.com
package main

import (
	"context"
	"errors"
	"fmt"
	"os"

	"github.com/gottschali/go-juggle/internal/db"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5"
	"github.com/joho/godotenv"
	"github.com/spf13/cobra"
)

func main() {
	root := &cobra.Command{
		Use:   "admin",
		Short: "Grant or revoke the admin role",
		Long: `admin grants or revokes the admin role of an account, by email. An admin
sees the Admin page (account statistics) and can ban accounts or reset their
passwords. Acts on DATABASE_URL (also read from .env).`,
		SilenceUsage: true,
	}
	root.AddCommand(roleCommand("grant", "Make an account an admin", dbgen.UserRoleAdmin))
	root.AddCommand(roleCommand("revoke", "Make an admin an ordinary account again", dbgen.UserRoleUser))
	if err := root.Execute(); err != nil {
		os.Exit(1)
	}
}

func roleCommand(use, short string, role dbgen.UserRole) *cobra.Command {
	return &cobra.Command{
		Use:   use + " <email>",
		Short: short,
		Args:  cobra.ExactArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			return setRole(cmd.Context(), args[0], role)
		},
	}
}

func setRole(ctx context.Context, email string, role dbgen.UserRole) error {
	if err := godotenv.Load(); err != nil && !os.IsNotExist(err) {
		return fmt.Errorf("load .env: %w", err)
	}
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		return errors.New("DATABASE_URL is not set")
	}
	pool, err := db.NewPool(ctx, dsn)
	if err != nil {
		return err
	}
	defer pool.Close()
	user, err := dbgen.New(pool).SetUserRoleByEmail(ctx, dbgen.SetUserRoleByEmailParams{Email: email, Role: role})
	if errors.Is(err, pgx.ErrNoRows) {
		return fmt.Errorf("no account with the email %s", email)
	}
	if err != nil {
		return fmt.Errorf("set role: %w", err)
	}
	fmt.Printf("%s (%s) is now %s\n", user.Email, user.Username, user.Role)
	return nil
}
