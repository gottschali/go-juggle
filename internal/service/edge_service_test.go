package service

import (
	"testing"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestEdgeRole(t *testing.T) {
	assert.Equal(t, EdgeOrganiser, EdgeRole(1))
	assert.Equal(t, EdgeAttendee, EdgeRole(7))
	assert.Equal(t, EdgeOther, EdgeRole(3))
	assert.Equal(t, EdgeOther, EdgeRole(0))
}

func edgeEvent(t *testing.T, q *dbgen.Queries, id int32, lat, lng float64, src string) {
	t.Helper()
	require.NoError(t, q.UpsertEdgeEvent(t.Context(), dbgen.UpsertEdgeEventParams{
		EdgeEventID: id, Title: "Con", SeriesKey: "con", GeoSource: src,
		Latitude: pgtype.Float8{Float64: lat, Valid: true}, Longitude: pgtype.Float8{Float64: lng, Valid: true},
		FetchedAt: pgtype.Timestamptz{Time: time.Now(), Valid: true},
	}))
}

func TestEdgeImportDedupeAndReplace(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := t.Context()
	svc := NewEdgeService(q, pool)
	user := createTestUser(t, q)
	other := createTestUser(t, q)

	// A manual map entry of the same user is never touched.
	session := newTestUUID(t)
	start, lat, lon := time.Now().Add(-48*time.Hour), 47.0, 8.0
	_, err := NewPracticeSessionService(pool, q).CreatePast(ctx, user.ID, session, start, start.Add(time.Hour), nil, nil, nil, &lat, &lon)
	require.NoError(t, err)

	rows := []EdgeRow{{EventID: 100, RankID: 7}, {EventID: 101, RankID: 1}, {EventID: 102, RankID: 7, Hide: true}, {EventID: 100, RankID: 7}}
	res, err := svc.Import(ctx, user.ID, rows, false, false)
	require.NoError(t, err)
	assert.Equal(t, 4, res.Received)
	assert.Equal(t, 1, res.SkippedHidden, "hidden rows are skipped unless the user opts in")
	assert.Equal(t, 2, res.Changed, "a repeated id counts once")
	assert.Equal(t, 2, res.Total)

	// Importing the same file again changes nothing.
	res, err = svc.Import(ctx, user.ID, rows, false, false)
	require.NoError(t, err)
	assert.Zero(t, res.Changed)
	assert.Equal(t, 2, res.Total)

	// A later export adds a row, changes a role, and omits the others: nothing is deleted.
	res, err = svc.Import(ctx, user.ID, []EdgeRow{{EventID: 100, RankID: 1}, {EventID: 103, RankID: 7}}, false, false)
	require.NoError(t, err)
	assert.Equal(t, 2, res.Changed)
	assert.Zero(t, res.Removed)
	assert.Equal(t, 3, res.Total)

	// Opting in to hidden rows imports them, flagged.
	res, err = svc.Import(ctx, user.ID, rows, true, false)
	require.NoError(t, err)
	assert.Equal(t, 4, res.Total)

	// Another user's attendance is separate.
	_, err = svc.Import(ctx, other.ID, []EdgeRow{{EventID: 100, RankID: 7}}, false, false)
	require.NoError(t, err)

	// Only "replace" deletes, and only the user's own Edge rows.
	res, err = svc.Import(ctx, user.ID, []EdgeRow{{EventID: 100, RankID: 1}}, false, true)
	require.NoError(t, err)
	assert.Equal(t, 3, res.Removed)
	assert.Equal(t, 1, res.Total)
	sum, err := svc.Summary(ctx, other.ID)
	require.NoError(t, err)
	assert.Equal(t, 1, sum.Total)
	pins, err := q.UserSessionCoordinates(ctx, user.ID)
	require.NoError(t, err)
	assert.Len(t, pins, 1, "the manual pin survives every import")

	_, err = svc.Import(ctx, user.ID, []EdgeRow{{EventID: 0}}, false, false)
	assert.ErrorIs(t, err, ErrInvalidEdgeRow)
}

func TestEdgePinsFollowTheIndex(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := t.Context()
	svc := NewEdgeService(q, pool)
	user := createTestUser(t, q)
	_, err := svc.Import(ctx, user.ID, []EdgeRow{{EventID: 200000, RankID: 7}, {EventID: 200001, RankID: 1}}, false, false)
	require.NoError(t, err)

	pins, err := svc.Pins(ctx, user.ID)
	require.NoError(t, err)
	assert.Empty(t, pins, "events the index has not reached yet have no pin")
	missing, err := q.ListMissingEdgeEventIDs(ctx)
	require.NoError(t, err)
	assert.Contains(t, missing, int32(200000))

	edgeEvent(t, q, 200000, 47.1, 8.2, "geocoded")
	sum, err := svc.Summary(ctx, user.ID)
	require.NoError(t, err)
	assert.Equal(t, EdgeSummary{Total: 2, Indexed: 1, Placed: 1}, sum)
	pins, err = svc.Pins(ctx, user.ID)
	require.NoError(t, err)
	require.Len(t, pins, 1)
	assert.InDelta(t, 47.1, pins[0].Latitude, 1e-9)
	assert.Equal(t, EdgeAttendee, pins[0].Role)
}

// A guest and an account can both have imported the same event (ids are
// Edge's, not ours), so adopting the guest must not trip the primary key.
func TestGuestMergeKeepsEdgeAttendance(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := t.Context()
	edge := NewEdgeService(q, pool)
	account := createTestUser(t, q)
	guest, _, err := NewAuthService(q).CreateGuest(ctx)
	require.NoError(t, err)

	_, err = edge.Import(ctx, account.ID, []EdgeRow{{EventID: 300, RankID: 1}, {EventID: 301, RankID: 7}}, false, false)
	require.NoError(t, err)
	_, err = edge.Import(ctx, guest.ID, []EdgeRow{{EventID: 300, RankID: 7}, {EventID: 302, RankID: 7}}, false, false)
	require.NoError(t, err)

	require.NoError(t, NewGuestMergeService(q, pool).Adopt(ctx, guest.ID, account.ID))

	sum, err := edge.Summary(ctx, account.ID)
	require.NoError(t, err)
	assert.Equal(t, 3, sum.Total, "the guest's new event joins; the shared one counts once")
	var role string
	require.NoError(t, pool.QueryRow(ctx, "SELECT role FROM edge_attendance WHERE user_id=$1 AND edge_event_id=300", account.ID).Scan(&role))
	assert.Equal(t, EdgeOrganiser, role, "the account's own row wins")
}
