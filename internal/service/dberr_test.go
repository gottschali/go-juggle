package service

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5/pgtype"
)

// TestConstraintErrors checks that a write the database refuses for a row
// already there comes back as the service's own error, not Postgres's.
func TestConstraintErrors(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	tags := NewTagService(q)
	templates := NewTemplateService(pool, q, tricks)
	ctx := context.Background()
	owner := createTestUser(t, q)

	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("cascade"))
	require.NoError(t, err, "create trick")
	other, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("mills mess"))
	require.NoError(t, err, "create trick")

	t.Run("trick name", func(t *testing.T) {
		_, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("cascade"))
		require.ErrorIs(t, err, ErrTrickNameTaken)
		_, err = tricks.Rename(ctx, owner.ID, other.ID, "cascade")
		require.ErrorIs(t, err, ErrTrickNameTaken)
	})

	t.Run("unnamed trick's siteswap", func(t *testing.T) {
		_, err := tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Siteswap: "441"})
		require.NoError(t, err, "create")
		_, err = tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Siteswap: "441"})
		require.ErrorIs(t, err, ErrTrickSiteswapTaken)
	})

	t.Run("link", func(t *testing.T) {
		const url = "https://example.com/cascade"
		_, err := tricks.AddLink(ctx, owner.ID, trick.ID, newTestUUID(t), dbgen.LinkKindMedia, url, nil, nil)
		require.NoError(t, err, "add link")
		_, err = tricks.AddLink(ctx, owner.ID, trick.ID, newTestUUID(t), dbgen.LinkKindMedia, url, nil, nil)
		require.ErrorIs(t, err, ErrLinkExists)
	})

	t.Run("reference", func(t *testing.T) {
		_, err := tricks.AddReference(ctx, owner.ID, other.ID, newTestUUID(t), trick.ID, dbgen.RefKindPrerequisite)
		require.NoError(t, err, "add reference")
		_, err = tricks.AddReference(ctx, owner.ID, other.ID, newTestUUID(t), trick.ID, dbgen.RefKindPrerequisite)
		require.ErrorIs(t, err, ErrReferenceExists)
		_, err = tricks.AddReference(ctx, owner.ID, trick.ID, newTestUUID(t), trick.ID, dbgen.RefKindRelated)
		require.ErrorIs(t, err, ErrSelfReference)
	})

	t.Run("tag name", func(t *testing.T) {
		_, err := tags.Create(ctx, owner.ID, newTestUUID(t), "warmup", nil)
		require.NoError(t, err, "create tag")
		_, err = tags.Create(ctx, owner.ID, newTestUUID(t), "warmup", nil)
		require.ErrorIs(t, err, ErrTagNameTaken)
	})

	t.Run("a second Up next plan", func(t *testing.T) {
		plans := NewPlanService(pool, q, tricks)
		_, err := plans.UpNext(ctx, owner.ID)
		require.NoError(t, err, "up next")
		_, err = plans.Create(ctx, owner.ID, newTestUUID(t), nil, nil, nil)
		require.ErrorIs(t, err, ErrUpNextTaken)
		day := time.Now()
		dated, err := plans.Create(ctx, owner.ID, newTestUUID(t), &day, nil, nil)
		require.NoError(t, err, "dated plan")
		_, err = plans.Reschedule(ctx, owner.ID, dated.ID, nil)
		require.ErrorIs(t, err, ErrUpNextTaken)
		tmpl, err := templates.Create(ctx, owner.ID, newTestUUID(t), TemplateFields{Name: "evening"})
		require.NoError(t, err, "template")
		_, err = templates.Stamp(ctx, owner.ID, tmpl.ID, newTestUUID(t), nil)
		require.ErrorIs(t, err, ErrUpNextTaken)
	})

	t.Run("template name", func(t *testing.T) {
		_, err := templates.Create(ctx, owner.ID, newTestUUID(t), TemplateFields{Name: "morning"})
		require.NoError(t, err, "create template")
		_, err = templates.Create(ctx, owner.ID, newTestUUID(t), TemplateFields{Name: "morning"})
		require.ErrorIs(t, err, ErrTemplateNameTaken)
	})
}

// TestPracticeLogErrors checks the errors a log is refused with: its values
// not fitting together, or a session that cannot take it beside the logs
// it holds.
func TestPracticeLogErrors(t *testing.T) {
	q, pool := newTestDB(t)
	sessions := NewPracticeSessionService(pool, q)
	logs := NewPracticeLogService(q, pool)
	tricks := NewTrickService(q, pool)
	ctx := context.Background()
	owner := createTestUser(t, q)

	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("cascade"))
	require.NoError(t, err, "create trick")
	session, err := sessions.Create(ctx, owner.ID, newTestUUID(t), time.Now().Add(-time.Hour), nil, nil)
	require.NoError(t, err, "create session")
	value, seconds := 40.0, 30.0
	observation := CreateLogParams{
		SessionID: session.ID, TrickID: trick.ID,
		Metric: dbgen.MetricCatches, Grain: dbgen.GrainObservation, Attempts: 1,
		SumValue: &value, MaxValue: &value, MinValue: &value, PerformedAt: time.Now(),
	}
	withID := func(p CreateLogParams) CreateLogParams {
		p.ID = newTestUUID(t)
		return p
	}

	run, err := logs.Create(ctx, owner.ID, withID(observation))
	require.NoError(t, err, "create observation")

	t.Run("observation of several attempts", func(t *testing.T) {
		p := withID(observation)
		p.Attempts = 3
		_, err := logs.Create(ctx, owner.ID, p)
		require.ErrorIs(t, err, ErrInvalidLog)
		update := UpdateLogParams{Attempts: 3, SumValue: &value, MaxValue: &value, MinValue: &value, PerformedAt: time.Now()}
		_, err = logs.Update(ctx, owner.ID, run.ID, update)
		require.ErrorIs(t, err, ErrInvalidLog)
	})

	t.Run("time on a duration log", func(t *testing.T) {
		p := withID(observation)
		p.Metric, p.DurationSeconds = dbgen.MetricDuration, &seconds
		_, err := logs.Create(ctx, owner.ID, p)
		require.ErrorIs(t, err, ErrInvalidLog)
	})

	t.Run("summary beside the session's runs", func(t *testing.T) {
		p := withID(observation)
		p.Grain, p.Attempts = dbgen.GrainSummary, 5
		_, err := logs.Create(ctx, owner.ID, p)
		require.ErrorIs(t, err, ErrLogConflict)
	})

	t.Run("attaching a summary beside the session's runs", func(t *testing.T) {
		p := withID(observation)
		p.SessionID = pgtype.UUID{}
		p.Grain, p.Attempts = dbgen.GrainSummary, 5
		summary, err := logs.Create(ctx, owner.ID, p)
		require.NoError(t, err, "create sessionless summary")
		_, err = sessions.AttachLogs(ctx, owner.ID, session.ID, []pgtype.UUID{summary.ID})
		require.ErrorIs(t, err, ErrLogConflict)
	})
}
