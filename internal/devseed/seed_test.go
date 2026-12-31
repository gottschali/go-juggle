package devseed

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/db/dbtest"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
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
			"practice_template", "practice_template_item", "pyramid_run", "device", "recorded_run",
		} {
			var n int
			require.NoError(t, pool.QueryRow(ctx, "SELECT count(*) FROM "+table).Scan(&n), "count %s", table)
			got[table] = n
		}
		return got
	}

	err := Run(ctx, pool.Config().ConnString())
	require.NoError(t, err, "Run")
	first := counts()
	for table, n := range first {
		assert.NotEqual(t, 0, n, "no rows seeded in %s", table)
	}

	dev, err := q.GetUserByEmail(ctx, pgtype.Text{String: TestUsers[0].Email, Valid: true})
	require.NoError(t, err)

	for _, u := range TestUsers {
		user, err := q.GetUserByEmail(ctx, pgtype.Text{String: u.Email, Valid: true})
		require.NoError(t, err, u.Email)
		assert.Equal(t, u.Admin, user.Role == dbgen.UserRoleAdmin, "%s's admin role", u.Email)
	}
	goals, err := q.ListGoalsByUser(ctx, dev.ID)
	require.NoError(t, err)
	var milestones, achieved int
	for _, g := range goals {
		if g.Milestone {
			milestones++
		}
		if g.AchievedAt.Valid {
			achieved++
		}
	}
	assert.Equal(t, 1, milestones, "%d milestones and %d achieved goals, want 1 each", milestones, achieved)
	assert.Equal(t, 1, achieved, "%d milestones and %d achieved goals, want 1 each", milestones, achieved)

	_, err = service.NewTrickService(q, pool).WeeklyTrick(ctx, dev.ID, time.Now())
	require.NoError(t, err, "a trick of the week from the first day")

	require.NoError(t, Run(ctx, pool.Config().ConnString()), "Run (second time)")
	for table, n := range counts() {
		assert.Equal(t, first[table], n)
	}
}
