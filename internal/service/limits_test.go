package service

import (
	"fmt"
	"testing"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/limits"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// Start the counters near their real limits without a million fixture rows.
func TestStorageLimits(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := t.Context()
	owner := createTestUser(t, q)
	tricks := NewTrickService(q, pool)
	first := must.OK(tricks.Create(ctx, owner.ID, newTestUUID(t), named("first")))(t)
	_, err := pool.Exec(ctx, "UPDATE account_usage SET tricks=$2, logs=$3 WHERE user_id=$1", owner.ID, limits.PersonalTricks-1, limits.PracticeLogs-1)
	require.NoError(t, err)

	results := make(chan error, 2)
	for i := range 2 {
		id := newTestUUID(t)
		go func() {
			_, err := tricks.Create(ctx, owner.ID, id, named(fmt.Sprintf("extra %d", i)))
			results <- err
		}()
	}
	accepted := 0
	for range 2 {
		if err := <-results; err == nil {
			accepted++
		} else {
			require.ErrorAs(t, err, &limits.StorageError{})
		}
	}
	assert.Equal(t, 1, accepted)
	_, err = NewImportService(q, pool).Commit(ctx, owner.ID, []ImportTrick{{Name: "over quota"}}, "")
	require.ErrorAs(t, err, &limits.StorageError{})
	assert.Len(t, must.OK(tricks.List(ctx, owner.ID))(t), 2)
	require.NoError(t, tricks.Delete(ctx, owner.ID, first.ID))
	trick := must.OK(tricks.Create(ctx, owner.ID, newTestUUID(t), named("replacement")))(t)
	logs := NewPracticeLogService(q, pool)
	entry := ImportLog{Metric: dbgen.MetricCatches, Value: 10, PerformedAt: time.Now()}
	_, err = NewImportService(q, pool).Commit(ctx, owner.ID, []ImportTrick{{Existing: trick.ID, Logs: []ImportLog{entry, entry}}}, "")
	require.ErrorAs(t, err, &limits.StorageError{}, "an import cannot consume two remaining log slots when only one is free")
	value := 10.0
	params := CreateLogParams{
		ID: newTestUUID(t), TrickID: trick.ID, Metric: dbgen.MetricCatches, Grain: dbgen.GrainObservation,
		Attempts: 1, SumValue: &value, MaxValue: &value, MinValue: &value, PerformedAt: time.Now(),
	}
	must.OK(logs.Create(ctx, owner.ID, params))(t)
	must.OK(logs.Create(ctx, owner.ID, params))(t, "a replay still works at the limit")
	params.ID = newTestUUID(t)
	_, err = logs.Create(ctx, owner.ID, params)
	require.ErrorAs(t, err, &limits.StorageError{})
}

func TestGuestMergeAtCapacity(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := t.Context()
	owner := createTestUser(t, q)
	guest, _, err := NewAuthService(q).CreateGuest(ctx)
	require.NoError(t, err)
	tricks := NewTrickService(q, pool)
	must.OK(tricks.Create(ctx, owner.ID, newTestUUID(t), named("same")))(t)
	must.OK(tricks.Create(ctx, guest.ID, newTestUUID(t), named("same")))(t)
	unique := must.OK(tricks.Create(ctx, guest.ID, newTestUUID(t), named("another")))(t)
	_, err = pool.Exec(ctx, "UPDATE account_usage SET tricks=$2 WHERE user_id=$1", owner.ID, limits.PersonalTricks)
	require.NoError(t, err)
	merge := NewGuestMergeService(q, pool)
	err = merge.Adopt(ctx, guest.ID, owner.ID)
	require.ErrorAs(t, err, &limits.StorageError{})
	assert.Len(t, must.OK(tricks.List(ctx, guest.ID))(t), 2, "the refused merge rolled back")
	require.NoError(t, tricks.Delete(ctx, guest.ID, unique.ID))
	require.NoError(t, merge.Adopt(ctx, guest.ID, owner.ID), "the duplicate takes no extra slot")
}

func TestFeedbackRate(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := t.Context()
	owner := createTestUser(t, q)
	feedback := NewFeedbackService(q, pool)
	fields := FeedbackFields{Message: "A suggestion"}
	for range limits.FeedbackPerAccount {
		must.OK(feedback.Submit(ctx, owner, newTestUUID(t), fields))(t)
	}
	_, err := feedback.Submit(ctx, owner, newTestUUID(t), fields)
	var rate limits.RateError
	require.ErrorAs(t, err, &rate)
	assert.Positive(t, rate.RetryAfter)
	_, err = pool.Exec(ctx, "UPDATE feedback SET created_at=created_at-interval '2 days' WHERE user_id=$1", owner.ID)
	require.NoError(t, err)
	must.OK(feedback.Submit(ctx, owner, newTestUUID(t), fields))(t)
}

// Every path that creates a trick runs inside inAccountTx, so a full
// account is refused however the trick comes about.
func TestStorageLimitsEveryTrickPath(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := t.Context()
	owner := createTestUser(t, q)
	tricks := NewTrickService(q, pool)
	source := must.OK(tricks.Create(ctx, owner.ID, newTestUUID(t), named("source")))(t)
	list := must.OK(NewListService(q, pool).Create(ctx, owner.ID, newTestUUID(t), ListFields{Name: "full", Visibility: dbgen.ListVisibilityPrivate}))(t)
	_, err := pool.Exec(ctx, "UPDATE account_usage SET tricks=$2 WHERE user_id=$1", owner.ID, limits.PersonalTricks)
	require.NoError(t, err)

	_, err = tricks.Fork(ctx, owner.ID, source.ID, newTestUUID(t))
	require.ErrorAs(t, err, &limits.StorageError{}, "fork")
	_, _, err = tricks.ForSiteswap(ctx, owner.ID, "531")
	require.ErrorAs(t, err, &limits.StorageError{}, "for siteswap")
	_, _, err = NewListService(q, pool).AddSiteswaps(ctx, owner.ID, list.ID, []string{"441"})
	require.ErrorAs(t, err, &limits.StorageError{}, "list siteswaps")
	_, err = NewGoalBatchService(q, pool).Set(ctx, owner.ID, GoalBatchParams{
		Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest, Items: []GoalBatchItem{{ID: newTestUUID(t), Siteswap: "51", Target: 10}},
	})
	require.ErrorAs(t, err, &limits.StorageError{}, "goal batch")
	assert.Len(t, must.OK(tricks.List(ctx, owner.ID))(t), 1, "every refusal rolled back")
}
