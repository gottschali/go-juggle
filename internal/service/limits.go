package service

import (
	"context"
	"fmt"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/limits"
	"github.com/jackc/pgx/v5/pgtype"
)

// Writes that add live rows hold the account_usage lock until commit. Check
// only the resources that grew so an older over-quota account can still edit.
func checkUsage(ctx context.Context, q *dbgen.Queries, owner pgtype.UUID, addedTricks, addedLogs bool) error {
	if !addedTricks && !addedLogs {
		return nil
	}
	u, err := q.AccountUsage(ctx, owner)
	if err != nil {
		return fmt.Errorf("account usage: %w", err)
	}
	if addedTricks && u.Tricks > limits.PersonalTricks {
		return limits.StorageError{Resource: "tricks", Capacity: limits.PersonalTricks}
	}
	if addedLogs && u.Logs > limits.PracticeLogs {
		return limits.StorageError{Resource: "practice logs", Capacity: limits.PracticeLogs}
	}
	return nil
}
