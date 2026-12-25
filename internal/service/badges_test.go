package service

import (
	"testing"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// Each write must also queue the account: the worker only looks at those.
func TestBadgesFromWhatAJugglerDoes(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := t.Context()
	user := createTestUser(t, q)
	profiles := NewProfileService(q)
	tricks := NewTrickService(q, pool)
	logs := NewPracticeLogService(q, pool)
	lists := NewListService(q, pool)
	goals := NewGoalService(q)
	now := time.Now()

	trick := func(siteswap string, prop dbgen.PropKind) dbgen.Trick {
		return must.OK(tricks.Create(ctx, user.ID, newTestUUID(t), TrickFields{
			Siteswap: siteswap, Prop: dbgen.NullPropKind{PropKind: prop, Valid: prop != ""},
		}))(t)
	}
	catches := func(trick pgtype.UUID, n float64, prop dbgen.PropKind) {
		must.OK(logs.Create(ctx, user.ID, CreateLogParams{
			ID: newTestUUID(t), TrickID: trick, PerformedAt: now, Metric: dbgen.MetricCatches,
			Grain: dbgen.GrainObservation, Attempts: 1, SumValue: &n, MaxValue: &n,
			Prop: dbgen.NullPropKind{PropKind: prop, Valid: prop != ""},
		}))(t)
	}
	var cascade, seven dbgen.Trick
	steps := []struct {
		name   string
		do     func()
		earned []string
		not    []string
	}{
		{"a trick that names a prop", func() { cascade = trick("3", dbgen.PropKindRings) }, []string{"prop-ring"}, []string{"prop-ball", "prop-poly"}},
		{"a flash is no qualifier", func() { seven = trick("7", ""); catches(seven.ID, 13, "") }, []string{"flash-5", "flash-7"}, []string{"flash-8", "five-props", "qualify-7"}},
		{"a qualifier, logged with a prop", func() { catches(seven.ID, 14, dbgen.PropKindBalls) }, []string{"five-props", "qualify-6", "qualify-7", "prop-ball"}, []string{"qualify-8"}},
		{"a third prop", func() { catches(cascade.ID, 3, dbgen.PropKindClubs) }, []string{"prop-club", "prop-poly"}, nil},
		{"a multiplex", func() { catches(trick("[43]23", "").ID, 5, "") }, []string{"siteswap-multiplex"}, []string{"siteswap-sync"}},
		{"a sync pattern", func() { catches(trick("(4,4)", "").ID, 5, "") }, []string{"siteswap-sync"}, []string{"siteswap-passing"}},
		{"a passing pattern counts as no one's props", func() { catches(trick("<5p|5p><5p|5p>", "").ID, 100, "") }, []string{"siteswap-passing"}, []string{"flash-10", "qualify-10"}},
		{"a goal its logs met, unticked", func() {
			must.OK(goals.Create(ctx, user.ID, CreateGoalParams{
				ID: newTestUUID(t), TrickID: seven.ID,
				Target: &GoalTarget{Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest, Target: 14},
			}))(t)
		}, []string{"goals-1"}, []string{"milestone-1", "goal-record", "goals-10"}},
		{"a milestone", func() {
			goal := must.OK(goals.ListByUser(ctx, user.ID))(t)[0]
			milestone := true
			must.OK(goals.Update(ctx, user.ID, goal.ID, UpdateGoalParams{Stat: dbgen.GoalStatBest, Target: 14, Milestone: &milestone}))(t)
		}, []string{"milestone-1"}, []string{"milestone-5"}},
		{"a list by link", func() {
			must.OK(lists.Create(ctx, user.ID, newTestUUID(t), ListFields{Name: "Ours", Visibility: dbgen.ListVisibilityShared}))(t)
		}, []string{"list-share"}, []string{"list-public"}},
		{"a public list", func() {
			must.OK(lists.Create(ctx, user.ID, newTestUUID(t), ListFields{Name: "Everyone's", Visibility: dbgen.ListVisibilityPublic}))(t)
		}, []string{"list-public"}, nil},
		{"a plan for a day", func() {
			must.OK(NewPlanService(pool, q, tricks).Create(ctx, user.ID, newTestUUID(t), &now, nil, nil))(t)
		}, []string{"log-plan"}, []string{"log-routine"}},
		{"a routine", func() {
			must.OK(NewTemplateService(pool, q, tricks).Create(ctx, user.ID, newTestUUID(t), TemplateFields{Name: "Warmup"}))(t)
		}, []string{"log-routine"}, nil},
		{"feedback", func() {
			must.OK(NewFeedbackService(q, pool).Submit(ctx, user, newTestUUID(t), FeedbackFields{Message: "Hi"}))(t)
		}, []string{"app-feedback"}, nil},
		{"a profile with a picture and a link", func() {
			must.OK(profiles.Save(ctx, dbgen.PutUserProfileParams{
				UserID: user.ID, ShowBadges: true, PictureUrl: "data:image/jpeg;base64,", Links: []string{"https://example.com"},
			}))(t)
		}, []string{"app-picture", "app-link"}, []string{"app-public"}},
		{"a public profile", func() { must.OK(profiles.SetVisibility(ctx, user.ID, true))(t) }, []string{"app-public"}, nil},
		{"four hardcore levels cleared", func() {
			must.OK(NewGameService(q).Raise(ctx, user.ID, GameRecords{ClearedLevel: 12, HardcoreBest: 4}))(t)
		}, []string{"game-hardcore", "game-hardcore-5"}, []string{"game-hardcore-10", "game-numbers"}},
		{"the last level cleared", func() {
			must.OK(NewGameService(q).Raise(ctx, user.ID, GameRecords{ClearedLevel: 15, HardcoreBest: 14}))(t)
		}, []string{"game-numbers", "game-pro", "game-hardcore-15"}, nil},
	}
	for _, step := range steps {
		step.do()
		assert.True(t, must.OK(profiles.BadgesPending(ctx, user.ID))(t), step.name)
		require.NoError(t, profiles.RecalculateBadges(ctx))
		badges := must.OK(profiles.Badges(ctx, user.ID))(t)
		ids := make([]string, 0, len(badges))
		for _, badge := range badges {
			ids = append(ids, badge.ID)
		}
		assert.Subset(t, ids, step.earned, step.name)
		for _, id := range step.not {
			assert.NotContains(t, ids, id, step.name)
		}
	}
}

func TestARecordGoalAndTheCollectorsBadge(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := t.Context()
	user := createTestUser(t, q)
	profiles := NewProfileService(q)
	trick := must.OK(NewTrickService(q, pool).Create(ctx, user.ID, newTestUUID(t), TrickFields{Siteswap: "9"}))(t)
	require.NoError(t, q.UpsertPatternRecord(ctx, dbgen.UpsertPatternRecordParams{
		SiteswapID: trick.SiteswapID, Source: "juggling-records", Metric: dbgen.MetricCatches, Prop: dbgen.PropKindBalls,
		Jugglers: 1, Median: 50, P75: 50, Best: 50, Holder: "Someone", Url: "https://example.com", FetchedAt: requiredTimestamptz(time.Now()),
	}))
	goals := NewGoalService(q)
	goal := func(target float64) pgtype.UUID {
		return must.OK(goals.Create(ctx, user.ID, CreateGoalParams{
			ID: newTestUUID(t), TrickID: trick.ID,
			Target: &GoalTarget{Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest, Target: target},
		}))(t).ID
	}
	value := func(id string) float64 {
		stats := must.OK(profiles.Stats(ctx, user.ID))(t)
		for _, badge := range must.OK(profiles.BadgeCatalog(ctx, user.ID, stats.Highlights, user.CreatedAt.Time))(t) {
			if badge.ID == id {
				return badge.Value
			}
		}
		t.Fatalf("no badge %q", id)
		return 0
	}

	must.OK(goals.MarkAchieved(ctx, user.ID, goal(49), time.Now()))(t)
	assert.Zero(t, value("goal-record"))
	record := goal(50)
	assert.Zero(t, value("goal-record"), "not achieved yet")
	must.OK(goals.MarkAchieved(ctx, user.ID, record, time.Now()))(t)
	assert.InDelta(t, 1, value("goal-record"), 0)

	// 49 other badges are one short; the collector's own doesn't count.
	held := value(collectorBadge)
	ids := []string{collectorBadge}
	for n := int(held); n < 49; n++ {
		ids = append(ids, string(rune('A'+n)))
	}
	require.NoError(t, q.EarnBadges(ctx, dbgen.EarnBadgesParams{UserID: user.ID, Badges: ids}))
	assert.InDelta(t, 49, value(collectorBadge), 0)
}
