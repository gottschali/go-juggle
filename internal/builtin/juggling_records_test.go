package builtin

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/gottschali/go-juggle/internal/db/dbtest"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestSeedJugglingRecords(t *testing.T) {
	ctx := context.Background()
	pool := dbtest.NewPool(t)
	q := dbgen.New(pool)
	require.NoError(t, Seed(ctx, pool, q))

	var entries []recordsEntry
	require.NoError(t, json.Unmarshal(jugglingRecordsJSON, &entries))
	var tricks int
	require.NoError(t, pool.QueryRow(ctx,
		`SELECT count(*) FROM tricks WHERE popularity > 0 AND visibility = 'public'`).Scan(&tricks))
	assert.Equal(t, len(entries), tricks, "every popular siteswap has its own community trick")

	owner := must.OK(q.GetUserByEmail(ctx, pgtype.Text{String: JugglingRecordsEmail, Valid: true}))(t)
	list := must.OK(q.GetTrickListByOwnerName(ctx, dbgen.GetTrickListByOwnerNameParams{UserID: owner.ID, Name: PopularRecordsList}))(t)
	items := must.OK(q.ListTrickListItems(ctx, list.ID))(t)
	require.Len(t, items, popularRecordsSize)
	var first []string
	for _, item := range items[:2] {
		first = append(first, must.OK(q.GetTrick(ctx, item.TrickID))(t).Name.String)
	}
	assert.Equal(t, []string{"423", "Cascade"}, first, "easiest first")

	guest, _, err := service.NewAuthService(q).CreateGuest(ctx)
	require.NoError(t, err)
	catalogs := service.NewTrickService(q, pool)
	catalog := must.OK(catalogs.CommunityCatalog(ctx, guest.ID, service.CommunityCatalogParams{Limit: 1}))(t)
	require.Len(t, catalog, 1)
	top := catalog[0].Trick
	assert.Equal(t, "Five Ball Cascade", top.Name.String, "the most juggled ranks first")
	assert.Equal(t, entries[0].Jugglers, top.Popularity)
	assert.Equal(t, *entries[0].Difficulty, top.Difficulty.Int16, "replaces the Library of Juggling's rating")

	require.NoError(t, NewSeeder(q).jugglingRecords(ctx, owner.ID,
		must.OK(q.GetUserByEmail(ctx, pgtype.Text{String: LibraryOfJugglingEmail, Valid: true}))(t).ID, top.OwnerID))
	assert.Len(t, must.OK(q.ListTrickListItems(ctx, list.ID))(t), popularRecordsSize, "seeding again adds nothing")
}
