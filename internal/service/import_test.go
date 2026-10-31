package service

import (
	"bytes"
	"context"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
)

func TestParseRecordsCSV(t *testing.T) {
	data, err := os.ReadFile("testdata/juggling-records.csv")
	require.NoError(t, err)
	records, skipped, err := ParseRecordsCSV(bytes.NewReader(data))
	require.NoError(t, err, "ParseRecordsCSV")
	require.Empty(t, skipped, "got %d records, skipped %+v; want 12 and none", len(records), skipped)
	require.Len(t, records, 12, "got %d records, skipped %+v; want 12 and none", len(records), skipped)
	first := records[0]
	assert.Equal(t, "5 ball cascade", first.TrickName)
	assert.NotNil(t, first.Catches)
	assert.InDelta(t, 325, *first.Catches, 1e-9)
	assert.Nil(t, first.Duration)
	assert.Equal(t, "2026-09-22", first.Date.Format(time.DateOnly))
	d := records[1].Duration
	assert.NotNil(t, d)
	assert.InDelta(t, 77, *d, 1e-9)
	v := records[10].VideoURL
	assert.Equal(t, "https://youtube.com/shorts/WfIDXaF2NQk?is=OlYOPNdApDXGI8tW", v)
	n := records[11].TrickName
	assert.Equal(t, "5 ball (6x,4)*", n)
}

func TestParseRecordsCSV_Variants(t *testing.T) {
	// Semicolons, other column names and order, a byte order mark, and
	// rows that can't be used.
	csv := "\xef\xbb\xbfdate;TRICK NAME;time;notes\n" +
		"2026-10-01;3 ball cascade;90;felt good\n" +
		"2026-10-02;4 ball fountain;;\n" +
		"yesterday;531;30;\n" +
		";;;\n"
	records, skipped, err := ParseRecordsCSV(strings.NewReader(csv))
	require.NoError(t, err, "ParseRecordsCSV")
	assert.Len(t, records, 1)
	assert.Equal(t, "3 ball cascade", records[0].TrickName)
	assert.InDelta(t, 90, *records[0].Duration, 1e-9)
	assert.Equal(t, "felt good", records[0].Note)
	assert.Len(t, skipped, 2)

	_, _, err = ParseRecordsCSV(strings.NewReader("catches,date\n3,2026-10-01\n"))
	assert.Error(t, err, "a file without a trick name column was accepted")
}

func TestParseDuration(t *testing.T) {
	for s, want := range map[string]float64{"0:01:17": 77, "2:10": 130, "45": 45, "1:00:00": 3600} {
		got, err := parseDuration(s)
		require.NoError(t, err)
		assert.InDelta(t, want, got, 1e-9, "parseDuration(%q) = %v, %v; want %v", s, got, err, want)
	}
	for _, s := range []string{"", "abc", "1:2:3:4", "0", "-5"} {
		_, err := parseDuration(s)
		assert.Error(t, err, "parseDuration(%q) accepted", s)
	}
}

func TestImportService_PlanAndCommit(t *testing.T) {
	q, pool := newTestDB(t)
	imports := NewImportService(q, pool)
	tricks := NewTrickService(q, pool)
	ctx := context.Background()
	owner := createTestUser(t, q)

	// The user already has the 5 ball cascade, under another casing.
	existing, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("5 Ball Cascade"))
	require.NoError(t, err, "create trick")

	data, err := os.ReadFile("testdata/juggling-records.csv")
	require.NoError(t, err)
	records, skipped, err := ParseRecordsCSV(bytes.NewReader(data))
	require.NoError(t, err)
	plan, err := imports.Plan(ctx, owner.ID, records, skipped, time.UTC)
	require.NoError(t, err, "Plan")
	require.Len(t, plan.Tricks, 10)
	byName := map[string]ImportTrick{}
	for _, tr := range plan.Tricks {
		byName[tr.Name] = tr
	}
	cascade := byName["5 ball cascade"]
	assert.Equal(t, existing.ID, cascade.Existing)
	assert.Len(t, cascade.Logs, 3)
	for name, want := range map[string]string{"5 ball 744": "744", "4 ball shower": "71", "8 ball async fountain": "8", "5 ball (6x,4)*": "(6x,4)*"} {
		got := byName[name].Siteswap
		assert.Equal(t, want, got, "%q guessed as %q, want %q", name, got, want)
	}

	result, err := imports.Commit(ctx, owner.ID, plan.Tricks, "juggling-records")
	require.NoError(t, err, "Commit")
	assert.Equal(t, (ImportResult{TricksCreated: 9, TricksUpdated: 1, LogsAdded: 12, LinksAdded: 2}), result)
	trick744, err := tricks.FindForSiteswap(ctx, owner.ID, "744")
	require.NoError(t, err, "744's trick = %+v", trick744)
	require.Equal(t, "5 ball 744", trick744.Name.String, "744's trick = %+v, %v", trick744, err)
	tags, err := NewTagService(q).ListForTrick(ctx, trick744.ID, owner.ID)
	require.NoError(t, err)
	assert.Len(t, tags, 1, "new trick's tags = %+v, %v; want the import tag", tags, err)
	assert.Equal(t, "juggling-records", tags[0].Name, "new trick's tags = %+v, %v; want the import tag", tags, err)

	// Planning the same file again finds every result already logged.
	again, err := imports.Plan(ctx, owner.ID, records, nil, time.UTC)
	require.NoError(t, err, "second Plan")
	for _, tr := range again.Tricks {
		assert.True(t, tr.Existing.Valid, "%q not matched on the second import", tr.Name)
		for _, l := range tr.Logs {
			assert.True(t, l.Duplicate, "%q's %s %g not marked as already imported", tr.Name, l.Metric, l.Value)
		}
	}

	// A plan naming someone else's trick is refused, and nothing is written.
	other := createTestUser(t, q)
	foreign := []ImportTrick{{Name: "x", Existing: existing.ID, Logs: []ImportLog{{Metric: dbgen.MetricCatches, Value: 1, PerformedAt: time.Now()}}}}
	_, err = imports.Commit(ctx, other.ID, foreign, "")
	assert.Error(t, err, "Commit into another user's trick was accepted")
}
