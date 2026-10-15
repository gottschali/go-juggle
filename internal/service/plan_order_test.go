package service

import (
	"context"
	"testing"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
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
		n := uniqueName(t, name)
		created, err := tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Name: &n, NumProps: &props})
		if err != nil {
			t.Fatalf("create %s: %v", name, err)
		}
		return created
	}
	five := trick("five-ball", 5)
	three := trick("three-ball", 3)
	seven := trick("seven-ball", 7)
	// A five-ball trick that needs the seven-ball one: the prerequisite
	// outranks the prop count.
	needsSeven := trick("after-seven", 5)
	if _, err := tricks.AddReference(ctx, owner.ID, needsSeven.ID, newTestUUID(t), seven.ID, dbgen.RefKindPrerequisite); err != nil {
		t.Fatalf("AddReference: %v", err)
	}

	plan, err := plans.Create(ctx, owner.ID, newTestUUID(t), nil, nil, nil)
	if err != nil {
		t.Fatalf("Create plan: %v", err)
	}
	note := "stretch"
	var added []pgtype.UUID
	for _, e := range []PlanEntry{
		{Kind: dbgen.PlanItemKindTrick, TrickID: &seven.ID},
		{Kind: dbgen.PlanItemKindNote, Note: &note},
		{Kind: dbgen.PlanItemKindTrick, TrickID: &needsSeven.ID},
		{Kind: dbgen.PlanItemKindTrick, TrickID: &five.ID},
		{Kind: dbgen.PlanItemKindTrick, TrickID: &three.ID},
	} {
		item, err := plans.AddEntry(ctx, owner.ID, plan.ID, newTestUUID(t), e)
		if err != nil {
			t.Fatalf("AddEntry: %v", err)
		}
		added = append(added, item.ID)
	}

	sorted, err := plans.SortEntries(ctx, owner.ID, plan.ID)
	if err != nil {
		t.Fatalf("SortEntries: %v", err)
	}

	var order []pgtype.UUID
	for _, it := range sorted {
		if it.Kind == dbgen.PlanItemKindNote {
			// The note held the second place and keeps it.
			if it.ID != added[1] {
				t.Errorf("the note moved: %v", it.ID)
			}
			continue
		}
		order = append(order, it.TrickID)
	}
	want := []pgtype.UUID{three.ID, five.ID, seven.ID, needsSeven.ID}
	for i, id := range want {
		if i >= len(order) {
			t.Fatalf("only %d trick entries came back, want %d", len(order), len(want))
		}
		if order[i] != id {
			t.Fatalf("order = %v, want three, five, seven, then the trick needing seven", order)
		}
	}
	if len(sorted) != 5 {
		t.Errorf("sorting returned %d entries, want the 5 the plan has", len(sorted))
	}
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
	if len(order) != 3 {
		t.Fatalf("order = %v, want every trick exactly once", order)
	}
	if order[0] != loose {
		t.Errorf("order = %v, want the three-ball trick first", order)
	}
}
