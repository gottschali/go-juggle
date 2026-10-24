package service

import (
	"bytes"
	"context"
	"encoding/csv"
	"slices"
	"testing"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
)

func TestWritePracticeCSV(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	owner := createTestUser(t, q)
	name := uniqueName(t, "Mills, \"mess\"")
	trick, err := NewTrickService(q, pool).Create(ctx, owner.ID, newTestUUID(t), TrickFields{Name: &name, Siteswap: "3"})
	if err != nil {
		t.Fatal(err)
	}
	location := "Park"
	session, err := NewPracticeSessionService(q).Create(ctx, owner.ID, newTestUUID(t), time.Date(2026, 5, 1, 17, 0, 0, 0, time.UTC), &location, nil)
	if err != nil {
		t.Fatal(err)
	}
	catches := 42.0
	if _, err := NewPracticeLogService(q).Create(ctx, owner.ID, CreateLogParams{
		ID: newTestUUID(t), SessionID: session.ID, TrickID: trick.ID, Metric: dbgen.MetricCatches, Grain: dbgen.GrainObservation,
		Attempts: 1, SumValue: &catches, MaxValue: &catches, MinValue: &catches,
		PerformedAt: time.Date(2026, 5, 1, 17, 5, 0, 0, time.UTC),
	}); err != nil {
		t.Fatal(err)
	}
	// Someone else's logs stay out of it.
	other := createTestUser(t, q)
	otherTrick, _, err := NewTrickService(q, pool).ForSiteswap(ctx, other.ID, "3")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := NewPracticeLogService(q).Create(ctx, other.ID, CreateLogParams{
		ID: newTestUUID(t), TrickID: otherTrick.ID, Metric: dbgen.MetricCatches, Grain: dbgen.GrainObservation,
		Attempts: 1, PerformedAt: time.Now(),
	}); err != nil {
		t.Fatal(err)
	}

	var buf bytes.Buffer
	if err := WritePracticeCSV(ctx, q, owner.ID, &buf); err != nil {
		t.Fatalf("WritePracticeCSV: %v", err)
	}
	records, err := csv.NewReader(&buf).ReadAll()
	if err != nil {
		t.Fatalf("parse CSV: %v", err)
	}
	if len(records) != 2 {
		t.Fatalf("got %d records, want a header and one row: %v", len(records), records)
	}
	if !slices.Equal(records[0], practiceCSVHeader) {
		t.Errorf("header = %v", records[0])
	}
	row := records[1]
	want := []string{
		"2026-05-01T17:05:00Z", name, "3", "catches", "observation", "1", "42", "42", "42", "", "",
		session.ID.String(), "2026-05-01T17:00:00Z", "Park",
	}
	if !slices.Equal(row[:len(want)], want) {
		t.Errorf("row = %v, want %v...", row, want)
	}
}
