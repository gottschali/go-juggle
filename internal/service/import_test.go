package service

import (
	"bytes"
	"context"
	"os"
	"strings"
	"testing"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
)

func TestParseRecordsCSV(t *testing.T) {
	data, err := os.ReadFile("testdata/juggling-records.csv")
	if err != nil {
		t.Fatal(err)
	}
	records, skipped, err := ParseRecordsCSV(bytes.NewReader(data))
	if err != nil {
		t.Fatalf("ParseRecordsCSV: %v", err)
	}
	if len(skipped) != 0 || len(records) != 12 {
		t.Fatalf("got %d records, skipped %+v; want 12 and none", len(records), skipped)
	}
	first := records[0]
	if first.TrickName != "5 ball cascade" || first.Catches == nil || *first.Catches != 325 || first.Duration != nil ||
		first.Date.Format(time.DateOnly) != "2026-09-22" {
		t.Errorf("first record = %+v", first)
	}
	if d := records[1].Duration; d == nil || *d != 77 {
		t.Errorf("0:01:17 read as %v, want 77 seconds", d)
	}
	if v := records[10].VideoURL; v != "https://youtube.com/shorts/WfIDXaF2NQk?is=OlYOPNdApDXGI8tW" {
		t.Errorf("doubled-scheme video read as %q", v)
	}
	if n := records[11].TrickName; n != "5 ball (6x,4)*" {
		t.Errorf("quoted name read as %q", n)
	}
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
	if err != nil {
		t.Fatalf("ParseRecordsCSV: %v", err)
	}
	if len(records) != 1 || records[0].TrickName != "3 ball cascade" || *records[0].Duration != 90 || records[0].Note != "felt good" {
		t.Errorf("records = %+v", records)
	}
	if len(skipped) != 2 {
		t.Errorf("skipped = %+v, want the result-less and the badly dated row", skipped)
	}

	if _, _, err := ParseRecordsCSV(strings.NewReader("catches,date\n3,2026-10-01\n")); err == nil {
		t.Error("a file without a trick name column was accepted")
	}
}

func TestParseDuration(t *testing.T) {
	for s, want := range map[string]float64{"0:01:17": 77, "2:10": 130, "45": 45, "1:00:00": 3600} {
		if got, err := parseDuration(s); err != nil || got != want {
			t.Errorf("parseDuration(%q) = %v, %v; want %v", s, got, err, want)
		}
	}
	for _, s := range []string{"", "abc", "1:2:3:4", "0", "-5"} {
		if _, err := parseDuration(s); err == nil {
			t.Errorf("parseDuration(%q) accepted", s)
		}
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
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}

	data, err := os.ReadFile("testdata/juggling-records.csv")
	if err != nil {
		t.Fatal(err)
	}
	records, skipped, err := ParseRecordsCSV(bytes.NewReader(data))
	if err != nil {
		t.Fatal(err)
	}
	plan, err := imports.Plan(ctx, owner.ID, records, skipped, time.UTC)
	if err != nil {
		t.Fatalf("Plan: %v", err)
	}
	if len(plan.Tricks) != 10 {
		t.Fatalf("plan has %d tricks, want 10", len(plan.Tricks))
	}
	byName := map[string]ImportTrick{}
	for _, tr := range plan.Tricks {
		byName[tr.Name] = tr
	}
	cascade := byName["5 ball cascade"]
	if cascade.Existing != existing.ID || len(cascade.Logs) != 3 {
		t.Errorf("5 ball cascade planned as %+v, want the existing trick with 3 logs", cascade)
	}
	for name, want := range map[string]string{"5 ball 744": "744", "4 ball shower": "71", "8 ball async fountain": "8", "5 ball (6x,4)*": "(6x,4)*"} {
		if got := byName[name].Siteswap; got != want {
			t.Errorf("%q guessed as %q, want %q", name, got, want)
		}
	}

	result, err := imports.Commit(ctx, owner.ID, plan.Tricks, "juggling-records")
	if err != nil {
		t.Fatalf("Commit: %v", err)
	}
	if result != (ImportResult{TricksCreated: 9, TricksUpdated: 1, LogsAdded: 12, LinksAdded: 2}) {
		t.Errorf("Commit = %+v", result)
	}
	trick744, err := tricks.FindForSiteswap(ctx, owner.ID, "744")
	if err != nil || trick744.Name.String != "5 ball 744" {
		t.Fatalf("744's trick = %+v, %v", trick744, err)
	}
	tags, err := NewTagService(q).ListForTrick(ctx, trick744.ID, owner.ID)
	if err != nil || len(tags) != 1 || tags[0].Name != "juggling-records" {
		t.Errorf("new trick's tags = %+v, %v; want the import tag", tags, err)
	}

	// Planning the same file again finds every result already logged.
	again, err := imports.Plan(ctx, owner.ID, records, nil, time.UTC)
	if err != nil {
		t.Fatalf("second Plan: %v", err)
	}
	for _, tr := range again.Tricks {
		if !tr.Existing.Valid {
			t.Errorf("%q not matched on the second import", tr.Name)
		}
		for _, l := range tr.Logs {
			if !l.Duplicate {
				t.Errorf("%q's %s %g not marked as already imported", tr.Name, l.Metric, l.Value)
			}
		}
	}

	// A plan naming someone else's trick is refused, and nothing is written.
	other := createTestUser(t, q)
	foreign := []ImportTrick{{Name: "x", Existing: existing.ID, Logs: []ImportLog{{Metric: dbgen.MetricCatches, Value: 1, PerformedAt: time.Now()}}}}
	if _, err := imports.Commit(ctx, other.ID, foreign, ""); err == nil {
		t.Error("Commit into another user's trick was accepted")
	}
}
