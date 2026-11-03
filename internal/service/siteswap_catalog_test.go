package service

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/jackc/pgx/v5/pgtype"
)

func TestAnalyseSiteswap(t *testing.T) {
	a := must.OK(analyseSiteswap("[43]23"))(t)
	assert.True(t, a.IsMultiplex, "[43]23 kind = multiplex %v (%d), sync %v, passing %v", a.IsMultiplex, a.Multiplex, a.IsSync, a.IsPassing)
	assert.EqualValues(t, 2, a.Multiplex, "[43]23 kind = multiplex %v (%d), sync %v, passing %v", a.IsMultiplex, a.Multiplex, a.IsSync, a.IsPassing)
	assert.False(t, a.IsSync, "[43]23 kind = multiplex %v (%d), sync %v, passing %v", a.IsMultiplex, a.Multiplex, a.IsSync, a.IsPassing)
	assert.False(t, a.IsPassing, "[43]23 kind = multiplex %v (%d), sync %v, passing %v", a.IsMultiplex, a.Multiplex, a.IsSync, a.IsPassing)
	assert.Equal(t, []int32{2, 3, 4}, a.Heights)
	a, _ = analyseSiteswap("<3p|3p>")
	assert.True(t, a.IsPassing, "<3p|3p> passing %v, jugglers %d", a.IsPassing, a.Jugglers)
	assert.EqualValues(t, 2, a.Jugglers, "<3p|3p> passing %v, jugglers %d", a.IsPassing, a.Jugglers)
	// One entry per site orbit: two props share 5-1, one does the 3.
	a, _ = analyseSiteswap("531")
	assert.Equal(t, []string{"51", "3"}, a.Orbits)
}

func TestTrickViewsCarrySiteswapFacts(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	owner := createTestUser(t, q)
	svc := NewTrickService(q, pool)
	siteswap := "(4x,2x)"
	trick, err := svc.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Siteswap: siteswap})
	require.NoError(t, err)
	views, err := svc.Views(ctx, []dbgen.Trick{trick})
	require.NoError(t, err)
	p := views[0].Pattern
	require.NotNil(t, p, "pattern of %s = %+v", siteswap, p)
	require.True(t, p.IsSync, "pattern of %s = %+v", siteswap, p)
	require.False(t, p.IsMultiplex, "pattern of %s = %+v", siteswap, p)
	require.Equal(t, 1, p.Period, "pattern of %s = %+v", siteswap, p)
	require.Equal(t, []int{2, 4}, p.Heights, "pattern of %s = %+v", siteswap, p)

	// A row an older analysis filled is rewritten on refresh.
	must.OK(pool.Exec(ctx, "UPDATE siteswaps SET analysis_version = 0, heights = '{}' WHERE id = $1", trick.SiteswapID))(t)
	n, err := RefreshSiteswapAnalyses(ctx, pool, q)
	require.NoError(t, err, "refresh = %d", n)
	require.GreaterOrEqual(t, n, 1, "refresh = %d, %v", n, err)
	var version int
	var heights []int32
	require.NoError(t, pool.QueryRow(ctx, "SELECT analysis_version, heights FROM siteswaps WHERE id = $1", trick.SiteswapID).Scan(&version, &heights))
	assert.Equal(t, SiteswapAnalysisVersion, version, "after refresh: version %d, heights %v", version, heights)
	assert.Equal(t, []int32{2, 4}, heights, "after refresh: version %d, heights %v", version, heights)
}

// TestRefreshMovesRowsToCanonicalForm covers rows stored before every
// notation was canonical: a rotation, and a repeat (531531), of a pattern.
func TestRefreshMovesRowsToCanonicalForm(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	owner, other := createTestUser(t, q), createTestUser(t, q)
	now := requiredTimestamptz(time.Now())

	// legacy stores notation as it was given, as rows from before #51 are.
	legacy := func(notation string) pgtype.UUID {
		a, err := analyseSiteswap(notation)
		require.NoError(t, err)
		id := must.OK(q.CreateSiteswap(ctx, dbgen.CreateSiteswapParams{
			ID: newTestUUID(t), Notation: notation, NumProps: a.NumProps, Period: a.Period,
			MaxThrow: a.MaxThrow, Heights: a.Heights, Orbits: a.Orbits, Info: a.Info, AnalysisVersion: 1,
		}))(t)
		return id
	}
	trick := func(owner pgtype.UUID, name string, siteswapID pgtype.UUID) dbgen.Trick {
		tr := must.OK(q.CreateTrick(ctx, dbgen.CreateTrickParams{
			ID: newTestUUID(t), OwnerID: owner, Name: pgtype.Text{String: name, Valid: name != ""},
			SiteswapID: siteswapID, CreatedAt: now, CreatedBy: owner,
		}))(t)
		return tr
	}

	// No row has 531 yet: one of these is renamed, the other merged into it.
	rotated, repeated := legacy("315"), legacy("531531")
	named := trick(owner.ID, "cascade-ish", rotated)
	// 441 exists; the owner has a siteswap-only trick on it and on 144.
	canonical, err := GetOrCreateSiteswap(ctx, q, "441")
	require.NoError(t, err)
	stale := legacy("144")
	kept := trick(owner.ID, "", canonical)
	merged := trick(owner.ID, "", stale)
	othersOnly := trick(other.ID, "", stale)
	repeatOnly := trick(other.ID, "", repeated)

	must.OK(RefreshSiteswapAnalyses(ctx, pool, q))(t, "refresh")

	var notations []string
	rows, err := pool.Query(ctx, "SELECT notation FROM siteswaps ORDER BY notation")
	require.NoError(t, err)
	for rows.Next() {
		var n string
		require.NoError(t, rows.Scan(&n))
		notations = append(notations, n)
	}
	assert.Equal(t, []string{"441", "531"}, notations)

	notationOf := func(tr dbgen.Trick) (string, bool) {
		var n string
		var deleted pgtype.Timestamptz
		require.NoError(t, pool.QueryRow(ctx, `SELECT s.notation, t.deleted_at FROM tricks t
			JOIN siteswaps s ON s.id = t.siteswap_id WHERE t.id = $1`, tr.ID).Scan(&n, &deleted))
		return n, deleted.Valid
	}
	for _, tc := range []struct {
		trick   dbgen.Trick
		what    string
		want    string
		deleted bool
	}{
		{named, "a named trick on 315", "531", false},
		{repeatOnly, "a siteswap-only trick on 531531", "531", false},
		{kept, "the owner's siteswap-only trick on 441", "441", false},
		{merged, "the owner's siteswap-only trick on 144, merged into theirs", "441", true},
		{othersOnly, "another user's siteswap-only trick on 144", "441", false},
	} {
		got, deleted := notationOf(tc.trick)
		assert.Equal(t, tc.want, got, "%s: on %s, deleted %v; want %s, deleted %v", tc.what, got, deleted, tc.want, tc.deleted)
		assert.Equal(t, tc.deleted, deleted, "%s: on %s, deleted %v; want %s, deleted %v", tc.what, got, deleted, tc.want, tc.deleted)
	}
}

func TestRefreshTriviaPatterns(t *testing.T) {
	q, _ := newTestDB(t)
	ctx := context.Background()
	admin := createTestUser(t, q)
	// Filed before 4444 was reduced to 4.
	fact, err := q.CreateTrivia(ctx, dbgen.CreateTriviaParams{
		ID: newTestUUID(t), Notation: "4444", Pattern: "4444", Title: "A postal code",
		CreatedAt: requiredTimestamptz(time.Now()), CreatedBy: admin.ID,
	})
	require.NoError(t, err)
	n, err := RefreshTriviaPatterns(ctx, q)
	require.NoError(t, err)
	require.Equal(t, 1, n, "refresh = %d, %v; want 1", n, err)
	rows, err := q.ListTriviaByPattern(ctx, "4")
	require.NoError(t, err)
	assert.Len(t, rows, 1, "facts about 4 = %v, %v; want the one about 4444", rows, err)
	assert.Equal(t, fact.ID, rows[0].ID, "facts about 4 = %v, %v; want the one about 4444", rows, err)
}
