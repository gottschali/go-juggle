package service

import (
	"math"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

func TestOptionalInts(t *testing.T) {
	assert.Equal(t, pgtype.Int4{}, optionalInt4(nil), "nil is a SQL null")
	assert.Equal(t, pgtype.Int4{Int32: 0, Valid: true}, optionalInt4(new(int32)), "zero is a value, not a null")
	assert.Equal(t, pgtype.Int4{Int32: -7, Valid: true}, optionalInt4(new(int32(-7))))

	assert.Equal(t, pgtype.Int2{}, optionalInt2(nil))
	assert.Equal(t, pgtype.Int2{Int16: 12, Valid: true}, optionalInt2(new(int16(12))))
}

func TestOptionalText(t *testing.T) {
	assert.Equal(t, pgtype.Text{}, optionalText(nil))
	assert.Equal(t, pgtype.Text{String: "", Valid: true}, optionalText(new("")), "an empty string is a value, not a null")
	assert.Equal(t, pgtype.Text{String: "the park", Valid: true}, optionalText(new("the park")))
}

func TestTimestamptz(t *testing.T) {
	at := time.Date(2026, 3, 1, 14, 30, 0, 0, time.UTC)
	assert.Equal(t, pgtype.Timestamptz{Time: at, Valid: true}, requiredTimestamptz(at))
	assert.Equal(t, pgtype.Timestamptz{}, optionalTimestamptz(nil))
	assert.Equal(t, pgtype.Timestamptz{Time: at, Valid: true}, optionalTimestamptz(&at))
}

func TestOptionalDate(t *testing.T) {
	assert.Equal(t, pgtype.Date{}, optionalDate(nil))

	// Only the calendar day is kept, in the zone the time is written in:
	// 23:30 in Tokyo is still that day there, though it is the 1st in UTC.
	tokyo := time.FixedZone("JST", 9*3600)
	late := time.Date(2026, 3, 2, 23, 30, 0, 0, tokyo)
	assert.Equal(t, pgtype.Date{Time: time.Date(2026, 3, 2, 0, 0, 0, 0, time.UTC), Valid: true}, optionalDate(&late))
}

func TestNumericRoundTrip(t *testing.T) {
	for _, f := range []float64{0, 1, 42, 0.5, 2.25, 193.33, 1e9, -3.5} {
		n := must.OK(numericFromFloat64(f))(t, "numericFromFloat64(%v)", f)
		got := numericToFloat64(n)
		require.NotNil(t, got, "%v", f)
		assert.InDelta(t, f, *got, 1e-9)
	}
	_, err := numericFromFloat64(math.NaN())
	assert.NoError(t, err, "NaN is a numeric value in Postgres")
}

func TestOptionalNumericFromFloat64(t *testing.T) {
	n := must.OK(optionalNumericFromFloat64(nil))(t, "nil")
	assert.False(t, n.Valid, "nil is a SQL null")
	assert.Nil(t, numericToFloat64(n), "and reads back as nil, not as zero")

	n = must.OK(optionalNumericFromFloat64(new(0.0)))(t, "zero")
	assert.True(t, n.Valid, "zero is a value, not a null")
	assert.InDelta(t, 0, *numericToFloat64(n), 1e-9)
}

func TestNumericToFloat64OfNothing(t *testing.T) {
	assert.Nil(t, numericToFloat64(pgtype.Numeric{}), "a NULL aggregate")
	inf := numericToFloat64(pgtype.Numeric{InfinityModifier: pgtype.Infinity, Valid: true})
	require.NotNil(t, inf)
	assert.True(t, math.IsInf(*inf, 1), "an infinite numeric reads as +Inf")
}

func TestNewV7(t *testing.T) {
	a, b := must.OK(newV7())(t, "newV7"), must.OK(newV7())(t, "newV7")
	assert.True(t, a.Valid)
	assert.NotEqual(t, a, b)
	assert.Equal(t, byte(7), a.Bytes[6]>>4, "version 7")
}
