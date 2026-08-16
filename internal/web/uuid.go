package web

import (
	"fmt"

	"github.com/jackc/pgx/v5/pgtype"
)

// parseUUID parses a client-supplied UUID string (per the ADR, primary
// keys are minted client-side) into the pgtype.UUID the generated queries
// expect.
func parseUUID(s string) (pgtype.UUID, error) {
	var u pgtype.UUID
	if err := u.Scan(s); err != nil {
		return pgtype.UUID{}, fmt.Errorf("invalid id %q: %w", s, err)
	}
	return u, nil
}
