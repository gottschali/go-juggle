package service

import (
	"context"
	"testing"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/gottschali/go-juggle/internal/recordsync"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestRecordsShowOnlyOnThePlainPattern(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	tricks := NewTrickService(q, pool)
	owner := createTestUser(t, q)
	create := func(name *string) dbgen.Trick {
		return must.OK(tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Name: name, Siteswap: "3"}))(t)
	}
	plain, styled, linked := create(nil), create(new("Mills Mess")), create(new("Cascade"))
	must.OK(tricks.AddLink(ctx, owner.ID, linked.ID, newTestUUID(t), dbgen.LinkKindSource,
		"https://www.juggling-records.com/pattern?p=1", new("Juggling Records"), nil))(t)

	save := func(prop string, best int) {
		require.NoError(t, NewRecordService(q).Save(ctx, "3", prop, recordsync.Records{Catches: &recordsync.Best{
			Jugglers: 3, Median: 10, P75: 20, Best: best, Juggler: "Someone",
			Date: "2026-01-02", URL: "https://www.juggling-records.com/view_record?r=1",
		}}))
	}
	save("", 30)
	save("", 40)
	save("clubs", 25)

	for _, trick := range []dbgen.Trick{plain, linked} {
		rows := must.OK(tricks.Records(ctx, owner.ID, trick.ID))(t)
		require.Len(t, rows, 2, "one per prop")
		assert.Equal(t, dbgen.PropKindBalls, rows[0].Prop)
		assert.Equal(t, int32(40), rows[0].Best, "the newer figure replaces the old")
		assert.Equal(t, dbgen.PropKindClubs, rows[1].Prop)
		assert.Equal(t, int32(25), rows[1].Best)
	}
	assert.Empty(t, must.OK(tricks.Records(ctx, owner.ID, styled.ID))(t))
	require.Error(t, NewRecordService(q).Save(ctx, "3", "diabolo", recordsync.Records{}), "no list to read")
}
