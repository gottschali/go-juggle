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
	"github.com/gottschali/go-juggle/internal/must"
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
	assert.False(t, trick744.Name.Valid, "a name that only repeats the notation should be omitted")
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

func TestPracticeImportPrefersCommunityAndKeepsVideosPrivate(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	imports := NewImportService(q, pool)
	tricks := NewTrickService(q, pool)
	createTestCommunity(t, q)
	author, owner := createTestUser(t, q), createTestUser(t, q)
	publish := func(name, notation, description string) dbgen.Trick {
		trick := must.OK(tricks.Create(ctx, author.ID, newTestUUID(t), TrickFields{
			Name: new(name), Siteswap: notation,
		}))(t)
		return must.OK(tricks.Publish(ctx, author, trick.ID, name, description))(t)
	}
	cascade := publish("Cascade", "3", "")
	publish("Reverse Cascade", "3", "Throw over each incoming ball.")
	pattern := publish("", "531", "")
	mills := publish("Mills Mess", "", "")
	private := must.OK(tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{
		Name: new("3 ball cascade"), Siteswap: "3",
	}))(t)

	csv := "Trick,Catches,Date,Notes,Video\n" +
		"3 ball cascade,42,2026-10-01,Keep it low,https://example.com/private\n" +
		"3,9,2026-10-01,,\n" +
		"3 ball 315,20,2026-10-01,,\n" +
		"mills mess,12,2026-10-01,,\n" +
		"3 ball test variation,7,2026-10-01,,\n"
	records, skipped, err := ParseRecordsCSV(strings.NewReader(csv))
	require.NoError(t, err)
	require.Empty(t, skipped)
	plan := must.OK(imports.Plan(ctx, owner.ID, records, skipped, time.UTC))(t)
	require.Len(t, plan.Tricks, 5)
	assert.Equal(t, cascade.ID, plan.Tricks[0].Existing)
	assert.Equal(t, "Cascade", plan.Tricks[0].ExistingName)
	assert.True(t, plan.Tricks[0].Community)
	assert.Equal(t, private.ID, plan.Tricks[1].Existing, "ambiguous notation falls back to the personal trick")
	assert.False(t, plan.Tricks[1].Community)
	assert.Equal(t, pattern.ID, plan.Tricks[2].Existing)
	assert.Equal(t, "531", plan.Tricks[2].ExistingName)
	assert.Equal(t, mills.ID, plan.Tricks[3].Existing)
	assert.False(t, plan.Tricks[4].Existing.Valid)
	assert.Len(t, must.OK(tricks.Library(ctx, owner.ID))(t), 1, "preview leaves the library alone")

	result := must.OK(imports.Commit(ctx, owner.ID, plan.Tricks, ""))(t)
	assert.Equal(t, ImportResult{TricksCreated: 1, TricksUpdated: 4, LogsAdded: 5, LinksAdded: 1}, result)
	assert.Len(t, must.OK(tricks.Library(ctx, owner.ID))(t), 5)
	assert.Empty(t, must.OK(q.ListTrickLinks(ctx, cascade.ID))(t))
	assert.Equal(t, "2026-10-01: Keep it low\nVideo: https://example.com/private",
		must.OK(tricks.GetNote(ctx, owner.ID, cascade.ID))(t).Note.String)
	assert.False(t, must.OK(tricks.GetNote(ctx, author.ID, cascade.ID))(t).Note.Valid)

	again := must.OK(imports.Plan(ctx, owner.ID, records, nil, time.UTC))(t)
	assert.True(t, again.Tricks[0].Logs[0].Duplicate)
	retry := again.Tricks[0]
	retry.Logs = nil
	assert.Zero(t, must.OK(imports.Commit(ctx, owner.ID, []ImportTrick{retry}, ""))(t).LinksAdded)
	assert.Equal(t, "2026-10-01: Keep it low\nVideo: https://example.com/private",
		must.OK(tricks.GetNote(ctx, owner.ID, cascade.ID))(t).Note.String)
}

func TestPracticeImportKeepsHistoryOnTheOwnTrick(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	imports := NewImportService(q, pool)
	tricks := NewTrickService(q, pool)
	createTestCommunity(t, q)
	author, owner := createTestUser(t, q), createTestUser(t, q)
	own := must.OK(tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Name: new("Cascade"), Siteswap: "3"}))(t)
	records, _, err := ParseRecordsCSV(strings.NewReader("Trick,Catches,Date\nCascade,42,2026-10-01\n"))
	require.NoError(t, err)
	first := must.OK(imports.Plan(ctx, owner.ID, records, nil, time.UTC))(t)
	require.Equal(t, own.ID, first.Tricks[0].Existing)
	must.OK(imports.Commit(ctx, owner.ID, first.Tricks, ""))(t)

	// A community Cascade appears afterwards.
	published := must.OK(tricks.Create(ctx, author.ID, newTestUUID(t), TrickFields{Name: new("Cascade"), Siteswap: "3"}))(t)
	must.OK(tricks.Publish(ctx, author, published.ID, "Cascade", ""))(t)

	again := must.OK(imports.Plan(ctx, owner.ID, records, nil, time.UTC))(t)
	assert.Equal(t, own.ID, again.Tricks[0].Existing)
	assert.False(t, again.Tricks[0].Community)
	assert.True(t, again.Tricks[0].Logs[0].Duplicate)
}

func TestPracticeImportMatchesNamedCommunityTrickWhenGuessDiffers(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	imports := NewImportService(q, pool)
	tricks := NewTrickService(q, pool)
	createTestCommunity(t, q)
	author, owner := createTestUser(t, q), createTestUser(t, q)
	for _, props := range []int16{3, 5} {
		trick := must.OK(tricks.Create(ctx, author.ID, newTestUUID(t), TrickFields{
			Name: new("Cascade"), NumProps: new(props),
		}))(t)
		must.OK(tricks.Publish(ctx, author, trick.ID, "Cascade", ""))(t)
	}
	date := time.Date(2026, 10, 1, 0, 0, 0, 0, time.UTC)
	records := []ImportRecord{
		{TrickName: "3 ball Cascade", Catches: new(20.0), Date: date},
		{TrickName: "4 ball Cascade", Catches: new(10.0), Date: date},
		{TrickName: "Cascade", Catches: new(10.0), Date: date},
	}
	plan := must.OK(imports.Plan(ctx, owner.ID, records, nil, time.UTC))(t)
	require.Len(t, plan.Tricks, 3)
	assert.True(t, plan.Tricks[0].Community)
	assert.Equal(t, "Cascade", plan.Tricks[0].ExistingName)
	assert.False(t, plan.Tricks[1].Existing.Valid, "a known different count cannot match")
	assert.False(t, plan.Tricks[2].Existing.Valid, "a name shared by multiple counts is ambiguous")
}

func TestPracticeImportRejectsWithdrawnCommunityMatch(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	imports := NewImportService(q, pool)
	tricks := NewTrickService(q, pool)
	createTestCommunity(t, q)
	author, owner := createTestUser(t, q), createTestUser(t, q)
	trick := must.OK(tricks.Create(ctx, author.ID, newTestUUID(t), named("Windmill")))(t)
	must.OK(tricks.Publish(ctx, author, trick.ID, "Windmill", ""))(t)

	records := []ImportRecord{{TrickName: "Windmill", Catches: new(10.0), Date: time.Now()}}
	plan := must.OK(imports.Plan(ctx, owner.ID, records, nil, time.UTC))(t)
	require.Len(t, plan.Tricks, 1)
	require.Equal(t, trick.ID, plan.Tricks[0].Existing)
	must.OK(tricks.WithdrawPublication(ctx, author.ID, trick.ID))(t)

	_, err := imports.Commit(ctx, owner.ID, plan.Tricks, "Imported")
	require.ErrorIs(t, err, ErrInvalidImport)
	assert.Empty(t, must.OK(tricks.Library(ctx, owner.ID))(t))
	assert.Empty(t, must.OK(q.ListTagsForOwner(ctx, owner.ID))(t))
}

// A result takes its prop from the file's prop column, else from the trick
// name, and is logged with it (doc/adr/0014).
func TestPracticeImportKeepsTheProp(t *testing.T) {
	csv := "Trick Name,Catches,Date,Prop\n" +
		"3 club cascade,40,2026-01-02,\n" +
		"3 ball cascade,90,2026-01-02,\n" +
		"3 cascade,30,2026-01-03,Rings\n" +
		"Mills Mess,20,2026-01-03,\n"
	records, skipped, err := ParseRecordsCSV(strings.NewReader(csv))
	require.NoError(t, err)
	require.Empty(t, skipped)
	var props []dbgen.NullPropKind
	for _, r := range records {
		props = append(props, r.Prop)
	}
	assert.Equal(t, []dbgen.NullPropKind{
		propOf(dbgen.PropKindClubs), propOf(dbgen.PropKindBalls), propOf(dbgen.PropKindRings), {},
	}, props)

	q, pool := newTestDB(t)
	imports := NewImportService(q, pool)
	logs := NewPracticeLogService(q, pool)
	ctx := context.Background()
	owner := createTestUser(t, q)
	plan := must.OK(imports.Plan(ctx, owner.ID, records[:2], nil, time.UTC))(t)
	require.Len(t, plan.Tricks, 1, "club and ball cascades are one trick")
	assert.Equal(t, "3 cascade", plan.Tricks[0].Name, "named for every prop")
	must.OK(imports.Commit(ctx, owner.ID, plan.Tricks, ""))(t)
	trick := must.OK(NewTrickService(q, pool).FindForSiteswap(ctx, owner.ID, "3"))(t)
	got := map[dbgen.PropKind]float64{}
	for _, l := range must.OK(logs.ListByTrick(ctx, owner.ID, trick.ID, 10))(t) {
		got[l.Prop.PropKind] = *numericToFloat64(l.MaxValue)
	}
	assert.Equal(t, map[dbgen.PropKind]float64{dbgen.PropKindClubs: 40, dbgen.PropKindBalls: 90}, got)

	// A result logged before without a prop is one already imported.
	value := 30.0
	must.OK(logs.Create(ctx, owner.ID, CreateLogParams{
		ID: newTestUUID(t), TrickID: trick.ID, PerformedAt: records[2].Date,
		Metric: dbgen.MetricCatches, Grain: dbgen.GrainObservation, Attempts: 1,
		SumValue: &value, MaxValue: &value, MinValue: &value,
	}))(t)
	again := must.OK(imports.Plan(ctx, owner.ID, records[:3], nil, time.UTC))(t)
	require.Len(t, again.Tricks, 1)
	for _, l := range again.Tricks[0].Logs {
		assert.True(t, l.Duplicate, "%s %g not marked as already logged", l.Prop.PropKind, l.Value)
	}

	// A row that names no prop is one already imported whatever the log's,
	// and a row of another prop is not.
	plain := []ImportRecord{records[0], records[0]}
	plain[0].Prop, plain[1].Prop = dbgen.NullPropKind{}, propOf(dbgen.PropKindRings)
	rows := must.OK(imports.Plan(ctx, owner.ID, plain, nil, time.UTC))(t)
	require.Len(t, rows.Tricks, 1)
	require.Len(t, rows.Tricks[0].Logs, 2)
	assert.True(t, rows.Tricks[0].Logs[0].Duplicate, "no prop matches the clubs log")
	assert.False(t, rows.Tricks[0].Logs[1].Duplicate, "rings is not the clubs log")
}
