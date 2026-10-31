package service

import (
	"context"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/jackc/pgx/v5/pgtype"
)

func TestPlanService_SortEntriesWarmsUpFirst(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	plans := NewPlanService(pool, q, tricks)
	ctx := context.Background()
	owner := createTestUser(t, q)

	trick := func(name string, props int16) dbgen.Trick {
		t.Helper()
		n := name
		created := must.OK(tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Name: &n, NumProps: &props}))(t, "create %s", name)
		return created
	}
	five := trick("five-ball", 5)
	three := trick("three-ball", 3)
	seven := trick("seven-ball", 7)
	// A five-ball trick that needs the seven-ball one: the prerequisite
	// outranks the prop count.
	needsSeven := trick("after-seven", 5)
	_, err := tricks.AddReference(ctx, owner.ID, needsSeven.ID, newTestUUID(t), seven.ID, dbgen.RefKindPrerequisite)
	require.NoError(t, err, "AddReference")

	plan, err := plans.Create(ctx, owner.ID, newTestUUID(t), nil, nil, nil)
	require.NoError(t, err, "Create plan")
	note := "stretch"
	var added []pgtype.UUID
	for _, e := range []PlanEntry{
		{Kind: dbgen.PlanItemKindTrick, TrickID: &seven.ID},
		{Kind: dbgen.PlanItemKindNote, Note: &note},
		{Kind: dbgen.PlanItemKindTrick, TrickID: &needsSeven.ID},
		{Kind: dbgen.PlanItemKindTrick, TrickID: &five.ID},
		{Kind: dbgen.PlanItemKindTrick, TrickID: &three.ID},
	} {
		item := must.OK(plans.AddEntry(ctx, owner.ID, plan.ID, newTestUUID(t), e))(t, "AddEntry")
		added = append(added, item.ID)
	}

	sorted := must.OK(plans.SortEntries(ctx, owner.ID, plan.ID))(t, "SortEntries")

	var order []pgtype.UUID
	for _, it := range sorted {
		if it.Kind == dbgen.PlanItemKindNote {
			// The note held the second place and keeps it.
			assert.Equal(t, added[1], it.ID)
			continue
		}
		order = append(order, it.TrickID)
	}
	want := []pgtype.UUID{three.ID, five.ID, seven.ID, needsSeven.ID}
	for i, id := range want {
		require.Less(t, i, len(order), "only %d trick entries came back, want %d", len(order), len(want))
		require.Equal(t, id, order[i])
	}
	assert.Len(t, sorted, 5)
}

func TestWarmupOrderSurvivesAPrerequisiteCycle(t *testing.T) {
	a := pgtype.UUID{Bytes: [16]byte{1}, Valid: true}
	b := pgtype.UUID{Bytes: [16]byte{2}, Valid: true}
	loose := pgtype.UUID{Bytes: [16]byte{3}, Valid: true}
	props := func(n int16) pgtype.Int2 { return pgtype.Int2{Int16: n, Valid: true} }
	views := map[pgtype.UUID]TrickView{
		a:     {Trick: dbgen.Trick{ID: a, NumProps: props(5)}},
		b:     {Trick: dbgen.Trick{ID: b, NumProps: props(5)}},
		loose: {Trick: dbgen.Trick{ID: loose, NumProps: props(3)}},
	}
	edges := []dbgen.ListReferencesTouchingRow{
		{FromTrickID: a, ToTrickID: b, Kind: dbgen.RefKindPrerequisite},
		{FromTrickID: b, ToTrickID: a, Kind: dbgen.RefKindPrerequisite},
	}
	order := warmupOrder(views, edges)
	require.Len(t, order, 3)
	assert.Equal(t, loose, order[0])
}
