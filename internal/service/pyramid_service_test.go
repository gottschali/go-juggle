package service

import (
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/jackc/pgx/v5/pgtype"
)

// pyramidSession is a started session with one trick entry set up as a pyramid.
func (f planFixture) pyramidSession() (session, entry pgtype.UUID) {
	f.t.Helper()
	plan := must.OK(f.plans.UpNext(f.ctx, f.owner))(f.t, "UpNext")
	strict := true
	item := must.OK(f.plans.AddEntry(f.ctx, f.owner, plan.ID, newTestUUID(f.t), PlanEntry{
		Kind: dbgen.PlanItemKindTrick, TrickID: &f.trick, Pyramid: &PyramidSettings{StrictDrops: &strict},
	}))(f.t, "AddEntry")
	must.OK(f.plans.Start(f.ctx, f.owner, plan.ID, time.Now().Add(-time.Minute)))(f.t, "Start")
	return plan.ID, item.ID
}

func (f planFixture) pyramidLog(session, run pgtype.UUID, row int16, catches float64) error {
	_, err := f.logs.Create(f.ctx, f.owner, CreateLogParams{
		ID: newTestUUID(f.t), SessionID: session, TrickID: f.trick, Metric: dbgen.MetricCatches,
		Grain: dbgen.GrainObservation, Attempts: 1, SumValue: &catches, MaxValue: &catches, MinValue: &catches,
		PerformedAt: time.Now(), PyramidRunID: run, PyramidRow: &row,
	})
	return err
}

func TestPyramidService_RunTicksTheEntryOff(t *testing.T) {
	f := newPlanFixture(t)
	session, entry := f.pyramidSession()
	assert.NotNil(t, must.OK(ParsePyramid(f.entry(session).Item.Pyramid))(t, "ParsePyramid").StrictDrops)

	rows := []PyramidRow{{Catches: 3, Reps: 2}, {Catches: 10, Reps: 1}}
	run := SavePyramidRun{ID: newTestUUID(t), SessionID: session, PlanItemID: entry, Rows: rows}
	run.Result = []PyramidRowResult{{Attempts: []bool{true}}}
	saved := must.OK(f.pyramids.Save(f.ctx, f.owner, run))(t, "Save first attempt")
	require.NoError(t, f.pyramidLog(session, saved.ID, 0, 3), "log a made rep")

	// A row the run does not have, and a run that is not there, are refused.
	require.ErrorIs(t, f.pyramidLog(session, saved.ID, 2, 3), ErrInvalidLog)
	require.ErrorIs(t, f.pyramidLog(session, newTestUUID(t), 0, 3), ErrInvalidLog)
	// Nor is a log of another trick.
	other := must.OK(f.tricks.Create(f.ctx, f.owner, newTestUUID(t), named("other")))(t, "create trick")
	catches := 3.0
	row := int16(0)
	_, err := f.logs.Create(f.ctx, f.owner, CreateLogParams{
		ID: newTestUUID(t), SessionID: session, TrickID: other.ID, Metric: dbgen.MetricCatches,
		Grain: dbgen.GrainObservation, Attempts: 1, SumValue: &catches, MaxValue: &catches, MinValue: &catches,
		PerformedAt: time.Now(), PyramidRunID: saved.ID, PyramidRow: &row,
	})
	require.ErrorIs(t, err, ErrInvalidLog)

	// Sent again unchanged, as a replay would, it is the same run.
	must.OK(f.pyramids.Save(f.ctx, f.owner, run))(t, "replay")
	assert.False(t, f.entry(session).Done)

	run.Result = []PyramidRowResult{{Attempts: []bool{true, false, true, true}}, {Attempts: []bool{true}}}
	done := time.Now()
	run.CompletedAt = &done
	saved = must.OK(f.pyramids.Save(f.ctx, f.owner, run))(t, "Save the end")
	assert.True(t, saved.CompletedAt.Valid)
	assert.True(t, f.entry(session).Done, "a finished pyramid ticks its entry off")

	// A late send of an earlier state cannot reopen it, nor take attempts away.
	late := run
	late.CompletedAt = nil
	late.Result = []PyramidRowResult{{Attempts: []bool{true}}}
	assert.True(t, must.OK(f.pyramids.Save(f.ctx, f.owner, late))(t, "late send").CompletedAt.Valid)

	runs := must.OK(f.pyramids.ListBySession(f.ctx, f.owner, session))(t, "ListBySession")
	require.Len(t, runs, 1)
	_, result, err := ParsePyramidRun(runs[0])
	require.NoError(t, err)
	assert.Equal(t, run.Result, result)
}

func TestPyramidService_RefusesWhatIsNotARun(t *testing.T) {
	f := newPlanFixture(t)
	session, entry := f.pyramidSession()
	rows := []PyramidRow{{Catches: 3, Reps: 2}}

	_, err := f.pyramids.Save(f.ctx, f.owner, SavePyramidRun{ID: newTestUUID(t), SessionID: session, PlanItemID: entry})
	require.ErrorIs(t, err, ErrInvalidPyramid, "no rows")

	// Someone else's id.
	other := createTestUser(t, newTestQueries(t))
	id := newTestUUID(t)
	must.OK(f.pyramids.Save(f.ctx, f.owner, SavePyramidRun{ID: id, SessionID: session, PlanItemID: entry, Rows: rows}))(t, "Save")
	_, err = f.pyramids.Save(f.ctx, other.ID, SavePyramidRun{ID: id, SessionID: session, PlanItemID: entry, Rows: rows})
	require.ErrorIs(t, err, ErrIDTaken)

	// A plan that has not started has nothing to practise yet.
	plan := must.OK(f.plans.Create(f.ctx, f.owner, newTestUUID(t), new(time.Now()), nil, nil))(t, "Create")
	item := must.OK(f.plans.AddEntry(f.ctx, f.owner, plan.ID, newTestUUID(t), PlanEntry{Kind: dbgen.PlanItemKindTrick, TrickID: &f.trick}))(t, "AddEntry")
	_, err = f.pyramids.Save(f.ctx, f.owner, SavePyramidRun{ID: newTestUUID(t), SessionID: plan.ID, PlanItemID: item.ID, Rows: rows})
	require.ErrorIs(t, err, ErrInvalidPyramid)

	// A run is of an entry of its own session.
	_, err = f.pyramids.Save(f.ctx, f.owner, SavePyramidRun{ID: newTestUUID(t), SessionID: session, PlanItemID: item.ID, Rows: rows})
	require.ErrorIs(t, err, ErrInvalidPyramid)

	// Only a trick entry is a pyramid.
	note := "stretch"
	_, err = f.plans.AddEntry(f.ctx, f.owner, plan.ID, newTestUUID(t), PlanEntry{Kind: dbgen.PlanItemKindNote, Note: &note, Pyramid: &PyramidSettings{}})
	require.ErrorIs(t, err, ErrInvalidPyramid)
	cleared := must.OK(f.plans.SetEntryPyramid(f.ctx, f.owner, entry, nil))(t, "clear")
	assert.Nil(t, cleared.Pyramid)
}
