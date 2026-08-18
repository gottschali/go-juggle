package web

import (
	"fmt"
	"time"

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

// parseTime parses a client-supplied RFC 3339 timestamp (practice log/
// session timestamps are always client-set, per the ADR's "client controls
// timestamps" convention -- there's no server-side now() fallback).
func parseTime(s string) (time.Time, error) {
	t, err := time.Parse(time.RFC3339, s)
	if err != nil {
		return time.Time{}, fmt.Errorf("invalid timestamp %q: %w", s, err)
	}
	return t, nil
}

// parseOptionalTime is parseTime for a request field the client may omit
// (goal.deadline).
func parseOptionalTime(s *string) (*time.Time, error) {
	if s == nil {
		return nil, nil
	}
	t, err := parseTime(*s)
	if err != nil {
		return nil, err
	}
	return &t, nil
}
