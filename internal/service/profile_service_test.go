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

func TestProfileHighlightsAndPublication(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := t.Context()
	owner := createTestUser(t, q)
	other := createTestUser(t, q)
	profiles := NewProfileService(q)
	tricks := NewTrickService(q, pool)
	sessions := NewPracticeSessionService(pool, q)
	logs := NewPracticeLogService(q, pool)
	practicedAt := time.Date(2026, time.November, 28, 14, 0, 0, 0, time.UTC)

	empty := must.OK(profiles.Stats(ctx, owner.ID))(t)
	assert.Zero(t, empty.Highlights.Days)
	assert.False(t, empty.Highlights.LongestRun.Valid)
	_, err := profiles.Public(ctx, owner.Username)
	require.ErrorIs(t, err, ErrNotFound)

	trick := must.OK(tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Siteswap: "744", NumProps: new(int16(6))}))(t)
	session := must.OK(sessions.Create(ctx, owner.ID, newTestUUID(t), practicedAt, nil, nil))(t)
	catches, elapsed := 120.0, 75.0
	log := must.OK(logs.Create(ctx, owner.ID, CreateLogParams{
		ID: newTestUUID(t), SessionID: session.ID, TrickID: trick.ID, Metric: dbgen.MetricCatches,
		Grain: dbgen.GrainObservation, Attempts: 1, MaxValue: &catches, SumValue: &catches,
		DurationSeconds: &elapsed, PerformedAt: practicedAt,
	}))(t)
	stats := must.OK(profiles.Stats(ctx, owner.ID))(t)
	assert.InDelta(t, catches, stats.Highlights.Catches, 0.000001)
	assert.InDelta(t, elapsed, stats.Highlights.Seconds, 0.000001)
	assert.InDelta(t, elapsed, must.OK(stats.Highlights.LongestRun.Float64Value())(t).Float64, 0.000001)
	assert.Equal(t, log.ID, stats.Highlights.LongestLog)
	assert.Equal(t, session.ID, stats.Highlights.LongestSession)
	assert.EqualValues(t, 3, stats.Highlights.Period)
	assert.EqualValues(t, 6, stats.Highlights.Qualified)
	assert.EqualValues(t, 7, stats.Highlights.HighestThrow)
	assert.EqualValues(t, 1, stats.Highlights.Sessions)
	assert.EqualValues(t, 1, stats.Highlights.Days)
	assert.Zero(t, must.OK(profiles.Stats(ctx, other.ID))(t).Highlights.Catches)
	assert.Empty(t, must.OK(profiles.Badges(ctx, owner.ID))(t))
	require.NoError(t, profiles.RecalculateBadges(ctx))
	assert.NotEmpty(t, must.OK(profiles.Badges(ctx, owner.ID))(t))

	lat, lon := 47.3789, 8.5432
	_, err = profiles.SetCoordinates(ctx, other.ID, session.ID, &lat, &lon, false)
	require.ErrorIs(t, err, ErrNotFound)
	must.OK(profiles.SetCoordinates(ctx, owner.ID, session.ID, &lat, &lon, false))(t)
	privatePins := must.OK(profiles.Coordinates(ctx, owner.ID))(t)
	require.Len(t, privatePins, 1)
	assert.InDelta(t, lat, privatePins[0].Latitude, 0.000001)
	publicPins := must.OK(profiles.PublicCoordinates(ctx, owner.ID))(t)
	require.Len(t, publicPins, 1)
	assert.InDelta(t, 47.38, publicPins[0].Latitude, 0.000001)
	assert.InDelta(t, 8.54, publicPins[0].Longitude, 0.000001)

	settings := dbgen.PutUserProfileParams{UserID: owner.ID, Links: []string{}, ShowBadges: true, AutoLocation: true}
	must.OK(profiles.Save(ctx, settings))(t)
	must.OK(profiles.SetVisibility(ctx, owner.ID, true))(t)
	assert.Equal(t, owner.ID, must.OK(profiles.Public(ctx, owner.Username))(t).UserProfile.UserID)
	must.OK(profiles.SetCoordinates(ctx, owner.ID, session.ID, nil, nil, false))(t)
	_, err = profiles.SetCoordinates(ctx, owner.ID, session.ID, &lat, &lon, true)
	require.ErrorIs(t, err, ErrNotFound)
	assert.Empty(t, must.OK(profiles.Coordinates(ctx, owner.ID))(t))
	must.OK(profiles.SetVisibility(ctx, owner.ID, false))(t)
	_, err = profiles.Public(ctx, owner.Username)
	assert.ErrorIs(t, err, ErrNotFound)
}

func TestSignatureTrickRequiresAnonymousAccess(t *testing.T) {
	f := newListFixture(t, 1)
	ctx := t.Context()
	profiles := NewProfileService(f.q)
	id := f.items[0].ID

	_, err := profiles.SignatureTrick(ctx, id)
	require.ErrorIs(t, err, ErrNotFound)
	public := dbgen.ListVisibilityPublic
	must.OK(f.lists.Update(ctx, f.owner.ID, f.list.ID, ListPatch{Visibility: &public}))(t)
	assert.Equal(t, id, must.OK(profiles.SignatureTrick(ctx, id))(t).ID)
	private := dbgen.ListVisibilityPrivate
	must.OK(f.lists.Update(ctx, f.owner.ID, f.list.ID, ListPatch{Visibility: &private}))(t)
	_, err = profiles.SignatureTrick(ctx, id)
	require.ErrorIs(t, err, ErrNotFound)
	must.OK(profiles.Save(ctx, dbgen.PutUserProfileParams{
		UserID: f.owner.ID, SignatureTrickID: id, Links: []string{},
	}))(t)
	must.OK(profiles.SetVisibility(ctx, f.owner.ID, true))(t)
	assert.False(t, must.OK(profiles.SetVisibility(ctx, f.owner.ID, false))(t).Public)
	must.OK(profiles.Save(ctx, dbgen.PutUserProfileParams{
		UserID: f.owner.ID, Bio: "Saved after unpublishing", Links: []string{},
	}))(t)
	_, err = profiles.Public(ctx, f.owner.Username)
	require.ErrorIs(t, err, ErrNotFound)
}

func TestBadgeWorkerEvaluatesEditedLogsAndNewSessions(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := t.Context()
	user := createTestUser(t, q)
	profiles := NewProfileService(q)
	tricks := NewTrickService(q, pool)
	logs := NewPracticeLogService(q, pool)
	sessions := NewPracticeSessionService(pool, q)
	trick := must.OK(tricks.Create(ctx, user.ID, newTestUUID(t), TrickFields{Siteswap: "3"}))(t)
	now := time.Now()
	log := must.OK(logs.Create(ctx, user.ID, CreateLogParams{
		ID: newTestUUID(t), TrickID: trick.ID, PerformedAt: now,
		Metric: dbgen.MetricCatches, Grain: dbgen.GrainObservation, Attempts: 1,
		SumValue: new(10.0), MaxValue: new(10.0),
	}))(t)
	require.NoError(t, profiles.RecalculateBadges(ctx))
	assert.False(t, must.OK(profiles.BadgesPending(ctx, user.ID))(t))

	must.OK(logs.Update(ctx, user.ID, log.ID, UpdateLogParams{
		PerformedAt: now, Attempts: 1, SumValue: new(100.0), MaxValue: new(100.0),
	}))(t)
	for day := range 5 {
		must.OK(sessions.Create(ctx, user.ID, newTestUUID(t), now.AddDate(0, 0, -day), nil, nil))(t)
	}
	assert.True(t, must.OK(profiles.BadgesPending(ctx, user.ID))(t))
	require.NoError(t, profiles.RecalculateBadges(ctx))

	ids := make([]string, 0)
	for _, badge := range must.OK(profiles.Badges(ctx, user.ID))(t) {
		ids = append(ids, badge.ID)
	}
	assert.Contains(t, ids, "hundred-catches")
	assert.Contains(t, ids, "five-sessions")
	assert.False(t, must.OK(profiles.BadgesPending(ctx, user.ID))(t))
}

func TestExplorationBadgesProgressAndAnnouncementClaims(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := t.Context()
	user := createTestUser(t, q)
	profiles := NewProfileService(q)
	stats := must.OK(profiles.Stats(ctx, user.ID))(t)
	catalog := must.OK(profiles.BadgeCatalog(ctx, user.ID, stats.Highlights, user.CreatedAt.Time))(t)
	assert.Contains(t, catalog, BadgeProgress{ID: "first-goal", Target: 1})

	tricks := NewTrickService(q, pool)
	lists := NewListService(q, pool)
	goals := NewGoalService(q)
	trick := must.OK(tricks.Create(ctx, user.ID, newTestUUID(t), TrickFields{Siteswap: "3"}))(t)
	must.OK(lists.Create(ctx, user.ID, newTestUUID(t), ListFields{
		Name: "Training", Visibility: dbgen.ListVisibilityPrivate,
	}))(t)
	must.OK(goals.Create(ctx, user.ID, CreateGoalParams{
		ID: newTestUUID(t), TrickID: trick.ID, Description: new("Practise left-handed starts"),
	}))(t)
	require.NoError(t, profiles.RecalculateBadges(ctx))

	stats = must.OK(profiles.Stats(ctx, user.ID))(t)
	catalog = must.OK(profiles.BadgeCatalog(ctx, user.ID, stats.Highlights, user.CreatedAt.Time))(t)
	assert.Contains(t, catalog, BadgeProgress{ID: "first-goal", Target: 1, Value: 1})
	pending := must.OK(profiles.PendingBadgeAnnouncements(ctx, user.ID))(t)
	assert.Subset(t, pending, []string{"first-trick", "first-list", "first-goal"})
	assert.ElementsMatch(t, pending, must.OK(profiles.ClaimBadgeAnnouncements(ctx, user.ID, pending))(t))
	assert.Empty(t, must.OK(profiles.ClaimBadgeAnnouncements(ctx, user.ID, pending))(t))
	assert.Empty(t, must.OK(profiles.PendingBadgeAnnouncements(ctx, user.ID))(t))
}

func TestMapBadgeForNewAndExistingSessions(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := t.Context()
	profiles := NewProfileService(q)
	sessions := NewPracticeSessionService(pool, q)
	owner := createTestUser(t, q)
	pastOwner := createTestUser(t, q)
	now := time.Now()
	lat, lon := 47.37, 8.54

	session := must.OK(sessions.Create(ctx, owner.ID, newTestUUID(t), now, new("Zurich"), nil))(t)
	require.NoError(t, profiles.RecalculateBadges(ctx))
	assert.NotContains(t, must.OK(profiles.PendingBadgeAnnouncements(ctx, owner.ID))(t), "first-map-pin")

	must.OK(profiles.SetCoordinates(ctx, owner.ID, session.ID, &lat, &lon, false))(t)
	assert.True(t, must.OK(profiles.BadgesPending(ctx, owner.ID))(t))
	must.OK(sessions.CreatePast(ctx, pastOwner.ID, newTestUUID(t), now.Add(-time.Hour), now, nil, nil, nil, &lat, &lon))(t)
	require.NoError(t, profiles.RecalculateBadges(ctx))

	for _, user := range []pgtype.UUID{owner.ID, pastOwner.ID} {
		assert.Contains(t, must.OK(profiles.PendingBadgeAnnouncements(ctx, user))(t), "first-map-pin")
	}
}

// A juggler's props are kept in their order (doc/adr/0014).
func TestProfileKeepsTheProps(t *testing.T) {
	q, _ := newTestDB(t)
	ctx := t.Context()
	profiles := NewProfileService(q)
	owner := createTestUser(t, q)
	assert.Empty(t, must.OK(profiles.Settings(ctx, owner.ID))(t).Props)
	saved := must.OK(profiles.Save(ctx, dbgen.PutUserProfileParams{
		UserID: owner.ID, Links: []string{}, ShowBadges: true,
		Props: []string{"clubs", "balls"},
	}))(t)
	assert.Equal(t, []string{"clubs", "balls"}, saved.Props)
	assert.Equal(t, saved.Props, must.OK(profiles.Settings(ctx, owner.ID))(t).Props)
	_, err := profiles.Save(ctx, dbgen.PutUserProfileParams{UserID: owner.ID, Links: []string{}, Props: []string{"knives"}})
	require.Error(t, err, "a prop the app doesn't know")
}
