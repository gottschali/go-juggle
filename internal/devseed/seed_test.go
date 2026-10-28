package devseed

import (
	"context"
	"os"
	"testing"

	"github.com/gottschali/go-juggle/internal/db/dbtest"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
)

func TestMain(m *testing.M) { os.Exit(dbtest.Main(m)) }

// TestRun seeds a fresh database twice: the second run adds nothing.
func TestRun(t *testing.T) {
	ctx := context.Background()
	pool := dbtest.NewPool(t)
	q := dbgen.New(pool)

	counts := func() map[string]int {
		t.Helper()
		got := map[string]int{}
		for _, table := range []string{
			"users", "tricks", "trick_lists", "trick_references", "trick_links", "trick_notes",
			"practice_session", "practice_log", "practice_criterion", "trick_rate", "goal",
			"practice_template", "practice_template_item",
		} {
			var n int
			if err := pool.QueryRow(ctx, "SELECT count(*) FROM "+table).Scan(&n); err != nil {
				t.Fatalf("count %s: %v", table, err)
			}
			got[table] = n
		}
		return got
	}

	if err := Run(ctx, pool.Config().ConnString()); err != nil {
		t.Fatalf("Run: %v", err)
	}
	first := counts()
	for table, n := range first {
		if n == 0 {
			t.Errorf("no rows seeded in %s", table)
		}
	}

	dev, err := q.GetUserByEmail(ctx, TestUsers[0].Email)
	if err != nil {
		t.Fatal(err)
	}
	goals, err := q.ListGoalsByUser(ctx, dev.ID)
	if err != nil {
		t.Fatal(err)
	}
	var milestones, achieved int
	for _, g := range goals {
		if g.Milestone {
			milestones++
		}
		if g.AchievedAt.Valid {
			achieved++
		}
	}
	if milestones != 1 || achieved != 1 {
		t.Errorf("%d milestones and %d achieved goals, want 1 each", milestones, achieved)
	}

	if err := Run(ctx, pool.Config().ConnString()); err != nil {
		t.Fatalf("Run (second time): %v", err)
	}
	for table, n := range counts() {
		if n != first[table] {
			t.Errorf("the second run changed %s from %d rows to %d", table, first[table], n)
		}
	}
}
