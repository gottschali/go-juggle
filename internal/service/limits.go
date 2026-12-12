package service

import (
	"context"
	"fmt"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/limits"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// inAccountTx runs write in one transaction for an operation that can grow
// what account has stored. It locks the account's counters first, so a
// concurrent request cannot consume the same capacity, and compares the
// final counters once before commit, whatever nested operations wrote. An
// account already above a limit can still keep or free space: only growth
// past the limit is refused.
func inAccountTx(ctx context.Context, db TxBeginner, q *dbgen.Queries, account pgtype.UUID, write func(*dbgen.Queries, pgx.Tx) error) error {
	tx, err := db.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin transaction: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	txq := q.WithTx(tx)
	before, err := txq.LockAccountUsage(ctx, account)
	if err != nil {
		return fmt.Errorf("lock account usage: %w", err)
	}
	if err := write(txq, tx); err != nil {
		return err
	}
	after, err := txq.AccountUsage(ctx, account)
	if err != nil {
		return fmt.Errorf("read final account usage: %w", err)
	}
	if after.Tricks > max(before.Tricks, limits.PersonalTricks) {
		return limits.StorageError{Resource: "tricks", Capacity: limits.PersonalTricks}
	}
	if after.Logs > max(before.Logs, limits.PracticeLogs) {
		return limits.StorageError{Resource: "practice logs", Capacity: limits.PracticeLogs}
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit transaction: %w", err)
	}
	return nil
}
