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

// parseNewUUID is parseUUID for a primary key the client is minting: the
// id in a create request's body. Those must be UUIDv7. The server takes
// the client's word for what a row is called, and v7's embedded
// timestamp is what keeps the primary-key index roughly append-ordered;
// a v4 gives that up with nothing failing, so it is worth rejecting at
// the edge rather than discovering it in a query plan.
//
// Ids that merely refer to an existing row keep using parseUUID: what is
// already stored is already named, and a bad one is a 404 anyway.
func parseNewUUID(s string) (pgtype.UUID, error) {
	u, err := parseUUID(s)
	if err != nil {
		return pgtype.UUID{}, err
	}
	// RFC 9562: version in the high nibble of octet 6, variant in the
	// top two bits of octet 8. The nil UUID fails the version check.
	if v := u.Bytes[6] >> 4; v != 7 {
		return pgtype.UUID{}, fmt.Errorf("invalid id %q: a new id must be a UUIDv7, got version %d", s, v)
	}
	if u.Bytes[8]>>6 != 0b10 {
		return pgtype.UUID{}, fmt.Errorf("invalid id %q: a new id must be an RFC 9562 variant UUID", s)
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
