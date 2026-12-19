package service

import (
	"bytes"
	"context"
	"encoding/csv"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
)

func TestWritePracticeCSV(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	owner := createTestUser(t, q)
	name := "Mills, \"mess\""
	trick, err := NewTrickService(q, pool).Create(ctx, owner.ID, newTestUUID(t), TrickFields{Name: &name, Siteswap: "3"})
	require.NoError(t, err)
	location := "Park"
	session, err := NewPracticeSessionService(pool, q).Create(ctx, owner.ID, newTestUUID(t), time.Date(2026, 5, 1, 17, 0, 0, 0, time.UTC), &location, nil)
	require.NoError(t, err)
	catches := 42.0
	must.OK(NewPracticeLogService(q, pool).Create(ctx, owner.ID, CreateLogParams{
		ID: newTestUUID(t), SessionID: session.ID, TrickID: trick.ID, Metric: dbgen.MetricCatches, Grain: dbgen.GrainObservation,
		Attempts: 1, SumValue: &catches, MaxValue: &catches, MinValue: &catches,
		PerformedAt: time.Date(2026, 5, 1, 17, 5, 0, 0, time.UTC),
	}))(t)
	// Someone else's logs stay out of it.
	other := createTestUser(t, q)
	otherTrick, _, err := NewTrickService(q, pool).ForSiteswap(ctx, other.ID, "3")
	require.NoError(t, err)
	must.OK(NewPracticeLogService(q, pool).Create(ctx, other.ID, CreateLogParams{
		ID: newTestUUID(t), TrickID: otherTrick.ID, Metric: dbgen.MetricCatches, Grain: dbgen.GrainObservation,
		Attempts: 1, PerformedAt: time.Now(),
	}))(t)

	var buf bytes.Buffer
	require.NoError(t, WritePracticeCSV(ctx, q, owner.ID, &buf), "WritePracticeCSV")
	records := must.OK(csv.NewReader(&buf).ReadAll())(t, "parse CSV")
	require.Len(t, records, 2)
	assert.Equal(t, practiceCSVHeader, records[0])
	row := records[1]
	want := []string{
		"2026-05-01T17:05:00Z", name, "3", "catches", "observation", "1", "42", "42", "42", "", "", "",
		session.ID.String(), "2026-05-01T17:00:00Z", "Park",
	}
	assert.Equal(t, want, row[:len(want)])
}
