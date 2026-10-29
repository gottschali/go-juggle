package service

import (
	"context"
	"slices"
	"testing"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5/pgtype"
)

func TestAnalyseSiteswap(t *testing.T) {
	a, err := analyseSiteswap("[43]23")
	if err != nil {
		t.Fatal(err)
	}
	if !a.IsMultiplex || a.Multiplex != 2 || a.IsSync || a.IsPassing {
		t.Errorf("[43]23 kind = multiplex %v (%d), sync %v, passing %v", a.IsMultiplex, a.Multiplex, a.IsSync, a.IsPassing)
	}
	if !slices.Equal(a.Heights, []int32{2, 3, 4}) {
		t.Errorf("[43]23 heights = %v", a.Heights)
	}
	if a, _ := analyseSiteswap("<3p|3p>"); !a.IsPassing || a.Jugglers != 2 {
		t.Errorf("<3p|3p> passing %v, jugglers %d", a.IsPassing, a.Jugglers)
	}
	// One orbit per prop: two props share 5-1, one does the 3.
	if a, _ := analyseSiteswap("531"); !slices.Equal(a.Orbits, []string{"51", "3", "51"}) {
		t.Errorf("531 orbits = %v", a.Orbits)
	}
}

func TestTrickViewsCarrySiteswapFacts(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	owner := createTestUser(t, q)
	svc := NewTrickService(q, pool)
	siteswap := "(4x,2x)"
	trick, err := svc.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Siteswap: siteswap})
	if err != nil {
		t.Fatal(err)
	}
	views, err := svc.Views(ctx, []dbgen.Trick{trick})
	if err != nil {
		t.Fatal(err)
	}
	p := views[0].Pattern
	if p == nil || !p.IsSync || p.IsMultiplex || p.Period != 1 || !slices.Equal(p.Heights, []int{2, 4}) {
		t.Fatalf("pattern of %s = %+v", siteswap, p)
	}

	// A row an older analysis filled is rewritten on refresh.
	if _, err := pool.Exec(ctx, "UPDATE siteswaps SET analysis_version = 0, heights = '{}' WHERE id = $1", trick.SiteswapID); err != nil {
		t.Fatal(err)
	}
	if n, err := RefreshSiteswapAnalyses(ctx, pool, q); err != nil || n < 1 {
		t.Fatalf("refresh = %d, %v", n, err)
	}
	var version int
	var heights []int32
	if err := pool.QueryRow(ctx, "SELECT analysis_version, heights FROM siteswaps WHERE id = $1", trick.SiteswapID).Scan(&version, &heights); err != nil {
		t.Fatal(err)
	}
	if version != SiteswapAnalysisVersion || !slices.Equal(heights, []int32{2, 4}) {
		t.Errorf("after refresh: version %d, heights %v", version, heights)
	}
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
		if err != nil {
			t.Fatal(err)
		}
		id, err := q.CreateSiteswap(ctx, dbgen.CreateSiteswapParams{
			ID: newTestUUID(t), Notation: notation, NumProps: a.NumProps, Period: a.Period,
			MaxThrow: a.MaxThrow, Heights: a.Heights, Orbits: a.Orbits, Info: a.Info, AnalysisVersion: 1,
		})
		if err != nil {
			t.Fatal(err)
		}
		return id
	}
	trick := func(owner pgtype.UUID, name string, siteswapID pgtype.UUID) dbgen.Trick {
		tr, err := q.CreateTrick(ctx, dbgen.CreateTrickParams{
			ID: newTestUUID(t), OwnerID: owner, Name: pgtype.Text{String: name, Valid: name != ""},
			SiteswapID: siteswapID, CreatedAt: now, CreatedBy: owner,
		})
		if err != nil {
			t.Fatal(err)
		}
		return tr
	}

	// No row has 531 yet: one of these is renamed, the other merged into it.
	rotated, repeated := legacy("315"), legacy("531531")
	named := trick(owner.ID, "cascade-ish", rotated)
	// 441 exists; the owner has a siteswap-only trick on it and on 144.
	canonical, err := GetOrCreateSiteswap(ctx, q, "441")
	if err != nil {
		t.Fatal(err)
	}
	stale := legacy("144")
	kept := trick(owner.ID, "", canonical)
	merged := trick(owner.ID, "", stale)
	othersOnly := trick(other.ID, "", stale)
	repeatOnly := trick(other.ID, "", repeated)

	if _, err := RefreshSiteswapAnalyses(ctx, pool, q); err != nil {
		t.Fatalf("refresh: %v", err)
	}

	var notations []string
	rows, err := pool.Query(ctx, "SELECT notation FROM siteswaps ORDER BY notation")
	if err != nil {
		t.Fatal(err)
	}
	for rows.Next() {
		var n string
		if err := rows.Scan(&n); err != nil {
			t.Fatal(err)
		}
		notations = append(notations, n)
	}
	if !slices.Equal(notations, []string{"441", "531"}) {
		t.Errorf("siteswaps after refresh = %v, want just 441 and 531", notations)
	}

	notationOf := func(tr dbgen.Trick) (string, bool) {
		var n string
		var deleted pgtype.Timestamptz
		err := pool.QueryRow(ctx, `SELECT s.notation, t.deleted_at FROM tricks t
			JOIN siteswaps s ON s.id = t.siteswap_id WHERE t.id = $1`, tr.ID).Scan(&n, &deleted)
		if err != nil {
			t.Fatal(err)
		}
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
		if got, deleted := notationOf(tc.trick); got != tc.want || deleted != tc.deleted {
			t.Errorf("%s: on %s, deleted %v; want %s, deleted %v", tc.what, got, deleted, tc.want, tc.deleted)
		}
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
	if err != nil {
		t.Fatal(err)
	}
	if n, err := RefreshTriviaPatterns(ctx, q); err != nil || n != 1 {
		t.Fatalf("refresh = %d, %v; want 1", n, err)
	}
	if rows, err := q.ListTriviaByPattern(ctx, "4"); err != nil || len(rows) != 1 || rows[0].ID != fact.ID {
		t.Errorf("facts about 4 = %v, %v; want the one about 4444", rows, err)
	}
}
