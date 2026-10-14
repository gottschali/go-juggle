package service

import (
	"errors"
	"fmt"
	"strconv"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
)

// optionalText/optionalTimestamptz/optionalInt4/optionalNumeric convert an
// optional Go value to its nullable pgtype counterpart for sqlc params.
// requiredTimestamptz/numericFromFloat64 do the same for values that are
// always present. Practice logs/sessions/goals are the first tables with
// several nullable non-string/non-uuid columns (numeric, int4), hence the
// small helper set instead of inlining pgtype literals per call site.

func optionalText(s *string) pgtype.Text {
	if s == nil {
		return pgtype.Text{}
	}
	return pgtype.Text{String: *s, Valid: true}
}

func requiredTimestamptz(t time.Time) pgtype.Timestamptz {
	return pgtype.Timestamptz{Time: t, Valid: true}
}

func optionalTimestamptz(t *time.Time) pgtype.Timestamptz {
	if t == nil {
		return pgtype.Timestamptz{}
	}
	return requiredTimestamptz(*t)
}

func optionalInt4(i *int32) pgtype.Int4 {
	if i == nil {
		return pgtype.Int4{}
	}
	return pgtype.Int4{Int32: *i, Valid: true}
}

// numericFromFloat64 goes through pgtype.Numeric's text Scan path -- it's
// the only Scan format pgx's Numeric supports for a bare Go value, so
// there's no direct float64 constructor to call instead.
func numericFromFloat64(f float64) (pgtype.Numeric, error) {
	var n pgtype.Numeric
	err := n.Scan(strconv.FormatFloat(f, 'f', -1, 64))
	return n, err
}

func optionalNumericFromFloat64(f *float64) (pgtype.Numeric, error) {
	if f == nil {
		return pgtype.Numeric{}, nil
	}
	return numericFromFloat64(*f)
}

// numericToFloat64 is numericFromFloat64's inverse, for reading the
// profile_stats.sql aggregates back out. Every aggregate there is cast to
// ::numeric specifically so it round-trips through pgtype.Numeric (nullable
// via .Valid) rather than a primitive Go type that panics scanning a real
// NULL (see internal/db/queries/profile_stats.sql).
func numericToFloat64(n pgtype.Numeric) *float64 {
	if !n.Valid {
		return nil
	}
	f, err := n.Float64Value()
	if err != nil || !f.Valid {
		return nil
	}
	return &f.Float64
}

func optionalInt2(i *int16) pgtype.Int2 {
	if i == nil {
		return pgtype.Int2{}
	}
	return pgtype.Int2{Int16: *i, Valid: true}
}

// newV7 mints a server-side UUIDv7, for rows the server creates on the
// client's behalf (a fork's copied links, ...). Client-created rows bring
// their own id.
func newV7() (pgtype.UUID, error) {
	id, err := uuid.NewV7()
	if err != nil {
		return pgtype.UUID{}, fmt.Errorf("generate id: %w", err)
	}
	return pgtype.UUID{Bytes: id, Valid: true}, nil
}

// optionalDate converts a day a plan is scheduled for. A plan is for a
// day, not for 14:30, so scheduled_for is a date column; only the
// calendar part of t is kept.
func optionalDate(t *time.Time) pgtype.Date {
	if t == nil {
		return pgtype.Date{}
	}
	y, m, d := t.Date()
	return pgtype.Date{Time: time.Date(y, m, d, 0, 0, 0, 0, time.UTC), Valid: true}
}

// isUniqueViolation reports whether err is Postgres rejecting a row for
// a unique index (SQLSTATE 23505). Used where losing an insert race is a
// normal outcome rather than an error to report.
func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}
