package builtin

import (
	"context"
	"testing"

	"github.com/gottschali/go-juggle/internal/db/dbtest"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/gottschali/go-juggle/pkg/siteswap"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestSeedCommunityPreservesExistingPatterns(t *testing.T) {
	ctx := context.Background()
	pool := dbtest.NewPool(t)
	q := dbgen.New(pool)
	seed := NewSeeder(q)
	system := must.OK(seed.User(ctx, SystemEmail, "", true))(t)
	require.NoError(t, seed.threeBallSiteswaps(ctx, system.ID))
	tricks := service.NewTrickService(q, pool)

	pattern := must.OK(service.GetOrCreateSiteswap(ctx, q, "441"))(t)
	legacy := must.OK(q.GetOwnedTrickForSiteswap(ctx, dbgen.GetOwnedTrickForSiteswapParams{
		OwnerID: system.ID, SiteswapID: pattern,
	}))(t)
	reader := must.OK(seed.User(ctx, "community-reader@example.test", "", false))(t)
	must.OK(q.UpsertTrickNote(ctx, dbgen.UpsertTrickNoteParams{
		UserID: reader.ID, TrickID: legacy.ID, Note: Text("My old practice note"), CreatedAt: seed.Now,
	}))(t)

	author := must.OK(seed.User(ctx, "community-author@example.test", "", false))(t)
	private := must.OK(tricks.Create(ctx, author.ID, NewUUID(), service.TrickFields{
		Name: new("Shower"), Siteswap: "51",
	}))(t)
	published := must.OK(tricks.Publish(ctx, author, private.ID, "Shower", ""))(t)

	require.NoError(t, Seed(ctx, pool, q))

	shared := must.OK(tricks.GetReadable(ctx, reader.ID, legacy.ID))(t)
	assert.Equal(t, dbgen.TrickVisibilityPublic, shared.Visibility)
	assert.Equal(t, "My old practice note", must.OK(tricks.GetNote(ctx, reader.ID, legacy.ID))(t).Note.String)
	assert.Equal(t, legacy.ID, must.OK(tricks.LibraryEntry(ctx, reader.ID, legacy.ID))(t).TrickID)

	catalog := must.OK(tricks.CommunityCatalog(ctx, reader.ID, service.CommunityCatalogParams{Limit: 200}))(t)
	require.Greater(t, len(catalog), 50, "a fresh seed should populate the catalog")
	seen := make(map[string]bool)
	for _, entry := range catalog {
		if entry.Trick.Name.Valid {
			continue
		}
		saved := must.OK(q.GetSiteswap(ctx, entry.Trick.SiteswapID))(t)
		assert.False(t, seen[saved.Notation], "%s", saved.Notation)
		seen[saved.Notation] = true
		if entry.Trick.Popularity > 0 {
			continue // from Juggling Records, which isn't bound to the generator's range
		}
		facts := must.OK(siteswap.New(saved.Notation))(t)
		assert.True(t, facts.IsPrime, "%s", saved.Notation)
		assert.False(t, facts.Flags.Sync, "%s", saved.Notation)
		assert.LessOrEqual(t, facts.Period, communityMaxPeriod, "%s", saved.Notation)
		assert.LessOrEqual(t, int(facts.MaxHeight), communityMaxHeight, "%s", saved.Notation)
		assert.GreaterOrEqual(t, facts.Props, communityMinProps, "%s", saved.Notation)
		assert.LessOrEqual(t, facts.Props, communityMaxProps, "%s", saved.Notation)
	}
	assert.True(t, seen["441"])
	assert.False(t, seen["51"], "an existing published name already represents the pattern")
	assert.False(t, seen["3"], "the named starters already represent the pattern")
	var showers []dbgen.Trick
	for _, row := range must.OK(q.ListPublicTricksForPatterns(ctx, []string{"51"}))(t) {
		if row.Trick.Name.String == "Shower" {
			showers = append(showers, row.Trick)
		}
	}
	require.Len(t, showers, 1, "the Library of Juggling's Shower stays off the catalog")
	assert.Equal(t, published.ID, showers[0].ID)
}
