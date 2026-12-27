package builtin

import (
	"context"
	"encoding/json"
	"slices"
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
	own := map[string]bool{}
	for _, e := range entries {
		// A plain club or ring pattern is the ball pattern's trick, one just
		// reversed the Library of Juggling's, and any other variant its own.
		if e.Prop == "" {
			own[e.Siteswap] = true
		} else if e.Animation != nil && e.Animation.Spin != nil {
			own[e.URL] = true
		}
	}
	assert.Equal(t, len(own), tricks, "every popular siteswap and club or ring variant has its own community trick")

	owner := must.OK(q.GetUserByEmail(ctx, pgtype.Text{String: JugglingRecordsEmail, Valid: true}))(t)
	list := must.OK(q.GetTrickListByOwnerName(ctx, dbgen.GetTrickListByOwnerNameParams{UserID: owner.ID, Name: PopularBallsList}))(t)
	items := must.OK(q.ListTrickListItems(ctx, list.ID))(t)
	require.Len(t, items, popularRecordsSize)
	var first []string
	for _, item := range items[:2] {
		first = append(first, must.OK(q.GetTrick(ctx, item.TrickID))(t).Name.String)
	}
	assert.Equal(t, []string{"423", "Cascade"}, first, "easiest first")

	// A club list of tricks thrown their own way, each a variation of the plain one.
	clubs := must.OK(q.GetTrickListByOwnerName(ctx, dbgen.GetTrickListByOwnerNameParams{UserID: owner.ID, Name: PopularClubsList}))(t)
	clubItems := must.OK(q.ListTrickListItems(ctx, clubs.ID))(t)
	byName := map[string]dbgen.Trick{}
	for _, item := range clubItems {
		trick := must.OK(q.GetTrick(ctx, item.TrickID))(t)
		if trick.NumProps.Int16 == 3 {
			byName[trick.Name.String] = trick
		}
	}
	rings := must.OK(q.GetTrickListByOwnerName(ctx, dbgen.GetTrickListByOwnerNameParams{UserID: owner.ID, Name: PopularRingsList}))(t)
	ringItems := must.OK(q.ListTrickListItems(ctx, rings.ID))(t)
	assert.Equal(t, []dbgen.PropKind{dbgen.PropKindBalls, dbgen.PropKindClubs, dbgen.PropKindRings},
		[]dbgen.PropKind{list.Prop.PropKind, clubs.Prop.PropKind, rings.Prop.PropKind}, "each list is for its prop")
	i := slices.IndexFunc(ringItems, func(item dbgen.TrickListItem) bool {
		trick := must.OK(q.GetTrick(ctx, item.TrickID))(t)
		return trick.Name.String == "Cascade in flat fronts (rings)" && trick.NumProps.Int16 == 3
	})
	require.GreaterOrEqual(t, i, 0)
	assert.NotEqual(t, byName["Cascade in flat fronts"].ID, ringItems[i].TrickID, "clubs and rings turn differently under one name")
	assert.Equal(t, dbgen.PropKindClubs, byName["Cascade in flat fronts"].Prop.PropKind)
	doubles, ok := byName["Cascade in doubles"]
	require.True(t, ok, "the club cascade is listed by its spin")
	assert.Equal(t, dbgen.TrickVisibilityPublic, doubles.Visibility)
	assert.Equal(t, dbgen.PropKindClubs, doubles.Prop.PropKind)
	animation := service.DecodeAnimation(doubles.Animation)
	require.NotNil(t, animation)
	assert.InDelta(t, 2, *animation.Spin.Turns, 0)
	cascade := must.OK(q.GetTrick(ctx, items[1].TrickID))(t)
	assert.True(t, slices.ContainsFunc(must.OK(q.ListReferencesForTrick(ctx, cascade.ID))(t), func(r dbgen.TrickReference) bool {
		return r.Kind == dbgen.RefKindVariation && r.ToTrickID == doubles.ID
	}), "a variation of the Cascade")
	assert.False(t, cascade.Prop.Valid, "the plain Cascade stays every prop's")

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
	assert.Len(t, must.OK(q.ListTrickListItems(ctx, clubs.ID))(t), len(clubItems), "nor to the club list")
	assert.Len(t, must.OK(q.ListTrickListItems(ctx, rings.ID))(t), len(ringItems), "nor to the ring list")
}

// A juggler may have published any of the names before the variants are seeded.
func TestSeedJugglingRecordsWithNamesTaken(t *testing.T) {
	ctx := context.Background()
	pool := dbtest.NewPool(t)
	q := dbgen.New(pool)
	s := NewSeeder(q)
	community := must.OK(s.User(ctx, SystemEmail, "", true))(t)
	publish := func(name, siteswap string, props int16, prop dbgen.NullPropKind) pgtype.UUID {
		t.Helper()
		trick := must.OK(s.Trick(ctx, community.ID, name, must.OK(service.GetOrCreateSiteswap(ctx, q, siteswap))(t), nil, &props))(t)
		_, err := pool.Exec(ctx, `UPDATE tricks SET visibility = 'public', published_at = now(), prop = $2 WHERE id = $1`, trick.ID, prop)
		require.NoError(t, err)
		return trick.ID
	}
	clubs := dbgen.NullPropKind{PropKind: dbgen.PropKindClubs, Valid: true}
	publish("Cascade in flat fronts", "3", 3, dbgen.NullPropKind{})
	publish("Cascade in flat fronts (rings)", "3", 3, dbgen.NullPropKind{})
	publish("Cascade in triples", "3", 3, dbgen.NullPropKind{})
	publish("Cascade in triples", "7", 7, dbgen.NullPropKind{})
	doubles := publish("Cascade in doubles", "3", 3, clubs)

	require.NoError(t, Seed(ctx, pool, q))

	owner := must.OK(q.GetUserByEmail(ctx, pgtype.Text{String: JugglingRecordsEmail, Valid: true}))(t)
	listed := map[string]pgtype.UUID{}
	for _, name := range []string{PopularClubsList, PopularRingsList} {
		list := must.OK(q.GetTrickListByOwnerName(ctx, dbgen.GetTrickListByOwnerNameParams{UserID: owner.ID, Name: name}))(t)
		for _, item := range must.OK(q.ListTrickListItems(ctx, list.ID))(t) {
			trick := must.OK(q.GetTrick(ctx, item.TrickID))(t)
			assert.Equal(t, dbgen.TrickVisibilityPublic, trick.Visibility, trick.Name.String)
			listed[trick.Name.String] = trick.ID
		}
	}
	assert.Contains(t, listed, "Cascade in flat fronts (clubs)")
	assert.Contains(t, listed, "Cascade in flat fronts (3 rings)")
	assert.Contains(t, listed, "Cascade in triples (clubs)")
	assert.Equal(t, doubles, listed["Cascade in doubles"], "one that is the variant already is the one listed")
	assert.NotContains(t, listed, "Cascade in doubles (clubs)")
}
