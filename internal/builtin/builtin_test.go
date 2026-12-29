package builtin

import (
	"bytes"
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/db/dbtest"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/gottschali/go-juggle/pkg/siteswap"
)

func TestMain(m *testing.M) { os.Exit(dbtest.Main(m)) }

// TestSeed loads the built-in data against a real Postgres (gated on
// DATABASE_URL, which `make test` sets) and checks the lists exist, are
// public, and that a second run is a no-op.
func TestSeed(t *testing.T) {
	ctx := context.Background()
	pool := dbtest.NewPool(t)
	q := dbgen.New(pool)

	err := Seed(ctx, pool, q)
	require.NoError(t, err, "Seed")
	stored, err := q.GetBuiltinSeedChecksum(ctx, seedName)
	require.NoError(t, err)
	require.Equal(t, checksum(), stored, "checksum = %q, %v; want %q", stored, err, checksum())

	system, err := q.GetUserByEmail(ctx, pgtype.Text{String: SystemEmail, Valid: true})
	require.NoError(t, err, "system account")
	assert.True(t, system.IsSystem)
	assert.False(t, system.PasswordHash.Valid)
	assert.Equal(t, SystemUsername, system.Username)
	profile, err := q.GetPublicProfile(ctx, SystemUsername)
	require.NoError(t, err, "the system account's profile is public")
	assert.True(t, profile.IsSystem)
	assert.Equal(t, systemBio, profile.UserProfile.Bio)
	loj, err := q.GetUserByEmail(ctx, pgtype.Text{String: LibraryOfJugglingEmail, Valid: true})
	require.NoError(t, err, "Library of Juggling account")
	assert.True(t, loj.IsSystem, "its lists are built in")
	assert.False(t, loj.PasswordHash.Valid)
	assert.Equal(t, LibraryOfJugglingUsername, loj.Username)
	lojProfile, err := q.GetPublicProfile(ctx, LibraryOfJugglingUsername)
	require.NoError(t, err, "the Library of Juggling's profile is public")
	assert.Equal(t, []string{libraryOfJugglingSite}, lojProfile.UserProfile.Links)
	for name, owner := range map[string]dbgen.User{LibraryOfJugglingList: loj, ThreeBallSiteswapsList: system, service.CommunityBasicsList: system, MultiplexList: system} {
		minItems := map[string]int{LibraryOfJugglingList: 100, ThreeBallSiteswapsList: len(threeBallSiteswaps), service.CommunityBasicsList: len(communityStarters), MultiplexList: len(must.OK(parseMultiplex())(t))}[name]
		list, err := q.GetTrickListByOwnerName(ctx, dbgen.GetTrickListByOwnerNameParams{UserID: owner.ID, Name: name})
		require.NoError(t, err, "list %q", name)
		assert.Equal(t, dbgen.ListVisibilityPublic, list.Visibility, "list %q visibility = %s, want public", name, list.Visibility)
		items := must.OK(q.ListTrickListItems(ctx, list.ID))(t, "items of %q", name)
		assert.GreaterOrEqual(t, len(items), minItems, "list %q has %d items, want at least %d", name, len(items), minItems)
	}

	guest, _, err := service.NewAuthService(q).CreateGuest(ctx)
	require.NoError(t, err)
	tricks := service.NewTrickService(q, pool)
	firstPage := must.OK(tricks.CommunityCatalog(ctx, guest.ID, service.CommunityCatalogParams{Limit: 4}))(t)
	require.Len(t, firstPage, 4)
	for _, entry := range firstPage {
		assert.True(t, entry.Trick.Name.Valid, "the empty-library preview starts with named tricks")
	}
	require.NoError(t, tricks.AddCommunityBasics(ctx, guest.ID))
	require.NoError(t, tricks.AddCommunityBasics(ctx, guest.ID), "adding the basics can be retried")
	assert.Empty(t, must.OK(tricks.List(ctx, guest.ID))(t), "guests use the shared tricks without copies")
	library := must.OK(tricks.Library(ctx, guest.ID))(t)
	require.Len(t, library, len(communityStarters))
	lojList := must.OK(q.GetTrickListByOwnerName(ctx, dbgen.GetTrickListByOwnerNameParams{UserID: loj.ID, Name: LibraryOfJugglingList}))(t)
	lojItems := must.OK(q.ListTrickListItems(ctx, lojList.ID))(t)
	for _, trick := range library {
		assert.True(t, slices.ContainsFunc(lojItems, func(item dbgen.TrickListItem) bool {
			return item.TrickID == trick.ID
		}), "both lists use the same starter ID")
		assert.Equal(t, dbgen.TrickVisibilityPublic, trick.Visibility)
		assert.Equal(t, system.ID, trick.OwnerID)
		assert.True(t, trick.Description.Valid)
		for _, link := range must.OK(q.ListTrickLinks(ctx, trick.ID))(t) {
			assert.NotEqual(t, dbgen.LinkKindMedia, link.Kind, "no GIF: the site's images are blocked")
		}
	}
	picker := must.OK(service.NewStatsService(q).LeastRecentlyPracticed(ctx, guest.ID, 20, false))(t)
	assert.Len(t, picker, len(communityStarters), "the practice picker offers starter tricks before the first log")
	catches := 12.0
	log := must.OK(service.NewPracticeLogService(q, pool).Create(ctx, guest.ID, service.CreateLogParams{
		ID: NewUUID(), TrickID: library[0].ID, Metric: dbgen.MetricCatches, Grain: dbgen.GrainObservation,
		Attempts: 1, SumValue: &catches, MaxValue: &catches, MinValue: &catches, PerformedAt: time.Now(),
	}))(t)
	assert.Equal(t, library[0].ID, log.TrickID, "the first log belongs to the shared trick")

	tags, err := q.ListTagsForOwner(ctx, system.ID)
	require.NoError(t, err, "tags")
	// The left and right tags became a log's side (migration 00019).
	for _, tag := range tags {
		if tag.IsFixed && (tag.Name == "left" || tag.Name == "right") {
			t.Errorf("fixed tag %q still seeded", tag.Name)
		}
	}

	// The postal code 1115 and Bachtel (1115 m) are both rotations of 5111.
	trivia, err := q.ListTriviaByPattern(ctx, "5111")
	require.NoError(t, err, "trivia")
	keys := map[string]bool{}
	for _, tr := range trivia {
		keys[tr.BuiltinKey.String] = true
	}
	assert.True(t, keys["plz:1115"])
	assert.True(t, keys["mountain:Bachtel"])
	// A reload with changed data drops the facts it no longer has.
	staleID := NewUUID()
	must.OK(q.UpsertBuiltinTrivia(ctx, dbgen.UpsertBuiltinTriviaParams{
		ID: staleID, Notation: "3", Pattern: "3", Title: "stale", BuiltinKey: Text("test:stale"),
		CreatedAt: trivia[0].CreatedAt, CreatedBy: system.ID,
	}))(t, "add a stale fact")
	require.NoError(t, NewSeeder(q).trivia(ctx, system.ID), "reload trivia")
	rows, _ := q.ListTriviaByPattern(ctx, "3")
	assert.False(t, slices.ContainsFunc(rows, func(tr dbgen.Trivia) bool { return tr.BuiltinKey.String == "test:stale" }), "the reload kept a built-in fact the data doesn't have")

	checkMultiplexNaming(ctx, t, pool, q, system.ID, loj.ID)

	// Unchanged data: the second run returns before touching any row.
	before, err := q.GetTrickListByOwnerName(ctx, dbgen.GetTrickListByOwnerNameParams{UserID: system.ID, Name: ThreeBallSiteswapsList})
	require.NoError(t, err)
	require.NoError(t, Seed(ctx, pool, q), "Seed (second run)")
	after := must.OK(q.GetTrickListByOwnerName(ctx, dbgen.GetTrickListByOwnerNameParams{UserID: system.ID, Name: ThreeBallSiteswapsList}))(t)
	assert.Equal(t, before.ID, after.ID)
	assert.Equal(t, before.UpdatedAt, after.UpdatedAt)
}

// TestTriviaDataIsCurrent fails when data/trivia.json no longer matches
// the web app's PLZ and mountain datasets; `go run ./cmd/gentrivia`
// regenerates it.
func TestTriviaDataIsCurrent(t *testing.T) {
	want, err := TriviaFromPublicDir(filepath.Join("..", "..", "apps", "web", "public"))
	require.NoError(t, err, "build trivia")
	assert.True(t, bytes.Equal(triviaJSON, want), "data/trivia.json is stale; run `go run ./cmd/gentrivia`")
	trivia := must.OK(builtinTrivia())(t)
	seen := map[string]bool{}
	for _, tr := range trivia {
		if seen[tr.Key] {
			t.Errorf("duplicate key %q", tr.Key)
		}
		seen[tr.Key] = true
	}
}

// TestFactsAreComplete checks the hand-written trivia: a valid siteswap, a
// link to the source, and a credited picture the web app serves, if any.
func TestFactsAreComplete(t *testing.T) {
	var facts []Trivia
	require.NoError(t, json.Unmarshal(factsJSON, &facts))
	for _, f := range facts {
		_, _, err := service.TriviaPattern(f.Notation)
		require.NoError(t, err, f.Key)
		assert.True(t, strings.HasPrefix(f.LinkURL, "https://"), "%s has no source", f.Key)
		if f.ImagePath != "" {
			assert.FileExists(t, filepath.Join("..", "..", "apps", "web", "public", filepath.FromSlash(f.ImagePath)), f.Key)
			assert.Contains(t, f.ImageCredit, "CC0", f.Key)
			assert.NotEmpty(t, f.ImageSource, f.Key)
		}
	}
}

// TestBuiltinSiteswapsAreValid checks that every Library of Juggling
// siteswap is a valid pattern, so the seed links each trick to its
// siteswap instead of logging it as invalid. A wrong one gets a
// fix in scripts/gen-libraryofjuggling.py's SITESWAP_FIXES.
func TestBuiltinSiteswapsAreValid(t *testing.T) {
	var data struct {
		Tricks []lojTrick `json:"tricks"`
	}
	require.NoError(t, json.Unmarshal(libraryOfJugglingJSON, &data))
	for _, tr := range data.Tricks {
		if tr.Siteswap == nil {
			continue
		}
		notation := service.CanonicalNotation(*tr.Siteswap)
		if _, err := siteswap.New(notation); err != nil {
			t.Errorf("%s: invalid siteswap %q: %v", tr.Name, notation, err)
		}
	}
}

// TestSeedFixesBuiltinSiteswaps checks that a siteswap fixed in the data
// replaces the one a built-in trick was seeded with before.
func TestSeedFixesBuiltinSiteswaps(t *testing.T) {
	ctx := context.Background()
	pool := dbtest.NewPool(t)
	q := dbgen.New(pool)
	err := Seed(ctx, pool, q)
	require.NoError(t, err, "Seed")
	// As a database seeded before the fixes has them: Reverse Crossunder
	// without its asterisk, Pendulum Drop with a colliding siteswap.
	for name, notation := range map[string]string{
		"Reverse Crossunder": "(4x,4x)(4x,0)",
		"Pendulum Drop":      "(4x,2x)(4,2)",
	} {
		must.OK(pool.Exec(ctx, `WITH s AS (
				INSERT INTO siteswaps (id, notation, num_props, period, max_throw, is_excited, is_prime,
					is_multiplex, is_sync, is_passing, multiplex, jugglers, heights, orbits, info, analysis_version)
				SELECT gen_random_uuid(), $2, num_props, period, max_throw, is_excited, is_prime,
					is_multiplex, is_sync, is_passing, multiplex, jugglers, heights, orbits, info, analysis_version
				FROM siteswaps WHERE notation = '(4x,4x)(4x,0)*' RETURNING id)
			UPDATE tricks SET siteswap_id = (SELECT id FROM s) WHERE name = $1`, name, notation))(t, "seed %s's old siteswap", name)
	}
	must.OK(pool.Exec(ctx, "DELETE FROM builtin_seed"))(t)
	require.NoError(t, Seed(ctx, pool, q), "second Seed")

	fixed := service.CanonicalNotation("(4x,4x)(4x,0)*")
	for name, want := range map[string]string{"Reverse Crossunder": fixed, "Pendulum Drop": ""} {
		var notation *string
		require.NoError(t, pool.QueryRow(ctx, `SELECT s.notation FROM tricks t LEFT JOIN siteswaps s ON s.id = t.siteswap_id
			WHERE t.name = $1`, name).Scan(&notation), "%s", name)
		got := "" // no siteswap
		if notation != nil {
			got = *notation
		}
		assert.Equal(t, want, got, "%s's siteswap = %q, want %q", name, got, want)
	}
}

// TestSeedAnimatesBuiltinTricks checks the Library of Juggling tricks take
// their hand movement from the data, and a reload puts back one changed
// since.
func TestSeedAnimatesBuiltinTricks(t *testing.T) {
	ctx := context.Background()
	pool := dbtest.NewPool(t)
	q := dbgen.New(pool)
	require.NoError(t, Seed(ctx, pool, q), "Seed")
	system := must.OK(q.GetUserByEmail(ctx, pgtype.Text{String: SystemEmail, Valid: true}))(t)
	trick := func(owner pgtype.UUID, name string) dbgen.Trick {
		return must.OK(q.GetBuiltinTrickForSeed(ctx, dbgen.GetBuiltinTrickForSeedParams{
			OwnerID: owner, Name: name,
		}))(t, "%s", name)
	}
	assert.Equal(t, &service.TrickAnimation{Preset: new("bostonmess")}, service.DecodeAnimation(trick(system.ID, "Boston Mess").Animation))
	assert.Nil(t, trick(system.ID, "Cascade").Animation, "the cascade is the animator's default")

	must.OK(pool.Exec(ctx, `UPDATE tricks SET animation = '{"preset": "cascade"}' WHERE name = 'Boston Mess'`))(t)
	must.OK(pool.Exec(ctx, `UPDATE tricks SET animation = '{"preset": "windmill"}' WHERE name = 'Cascade'`))(t)
	must.OK(pool.Exec(ctx, "DELETE FROM builtin_seed"))(t)
	require.NoError(t, Seed(ctx, pool, q), "second Seed")
	assert.Equal(t, &service.TrickAnimation{Preset: new("bostonmess")}, service.DecodeAnimation(trick(system.ID, "Boston Mess").Animation))
	assert.Nil(t, trick(system.ID, "Cascade").Animation, "a built-in trick the data does not animate goes back to the defaults")

	tricks := service.NewTrickService(q, pool)
	before := must.OK(tricks.CommunityCatalog(ctx, pgtype.UUID{}, service.CommunityCatalogParams{Limit: 200}))(t)
	require.Greater(t, len(before), len(communityStarters))

	cascade := trick(system.ID, "Cascade")
	admin := must.OK(NewSeeder(q).User(ctx, "seed-moderator@example.test", "", false))(t)
	admin = must.OK(q.SetUserRoleByEmail(ctx, dbgen.SetUserRoleByEmailParams{Email: admin.Email, Role: dbgen.UserRoleAdmin}))(t)
	must.OK(tricks.UpdateAs(ctx, admin, cascade.ID, service.TrickFields{
		Name: new("Standard Cascade"), Siteswap: "3",
	}))(t)
	must.OK(pool.Exec(ctx, "DELETE FROM builtin_seed"))(t)
	require.NoError(t, Seed(ctx, pool, q), "reload after moderator rename")
	assert.Equal(t, cascade.ID, trick(system.ID, "Standard Cascade").ID)
	after := must.OK(tricks.CommunityCatalog(ctx, admin.ID, service.CommunityCatalogParams{Limit: 200}))(t)
	assert.Len(t, after, len(before), "the seed does not duplicate a renamed starter")
}

// TestSeedHandsTheLibraryOfJugglingOver checks a database seeded before the
// Library of Juggling had an account of its own: the list moves to that
// account and its tricks join the catalog, with their ids, rather than
// being seeded twice.
func TestSeedHandsTheLibraryOfJugglingOver(t *testing.T) {
	ctx := context.Background()
	pool := dbtest.NewPool(t)
	q := dbgen.New(pool)
	require.NoError(t, Seed(ctx, pool, q), "Seed")
	system := must.OK(q.GetUserByEmail(ctx, pgtype.Text{String: SystemEmail, Valid: true}))(t)
	loj := must.OK(q.GetUserByEmail(ctx, pgtype.Text{String: LibraryOfJugglingEmail, Valid: true}))(t)
	list := must.OK(q.GetTrickListByOwnerName(ctx, dbgen.GetTrickListByOwnerNameParams{UserID: loj.ID, Name: LibraryOfJugglingList}))(t)
	millsMess := must.OK(q.GetBuiltinTrickForSeed(ctx, dbgen.GetBuiltinTrickForSeedParams{OwnerID: system.ID, Name: "Mills Mess"}))(t)

	cascade := must.OK(q.GetBuiltinTrickForSeed(ctx, dbgen.GetBuiltinTrickForSeedParams{OwnerID: system.ID, Name: "Cascade"}))(t)
	columns := must.OK(q.GetBuiltinTrickForSeed(ctx, dbgen.GetBuiltinTrickForSeedParams{OwnerID: system.ID, Name: "Columns"}))(t)
	fountain := must.OK(q.GetBuiltinTrickForSeed(ctx, dbgen.GetBuiltinTrickForSeedParams{OwnerID: system.ID, Name: "Fountain"}))(t)

	items := must.OK(q.ListTrickListItems(ctx, list.ID))(t)
	// As an older seed left it: everything private on the system account.
	must.OK(pool.Exec(ctx, "UPDATE trick_lists SET user_id = $1 WHERE id = $2", system.ID, list.ID))(t)
	must.OK(pool.Exec(ctx, "UPDATE tricks SET visibility = 'private' WHERE id = $1", millsMess.ID))(t)
	// Cascade was published before the transfer. Columns is still private.
	// Fountain simulates an earlier transfer that picked up a public starter.
	must.OK(pool.Exec(ctx, "UPDATE tricks SET visibility = 'private' WHERE id = $1", columns.ID))(t)
	must.OK(pool.Exec(ctx, "UPDATE tricks SET owner_id = $1 WHERE id = $2", loj.ID, fountain.ID))(t)
	must.OK(pool.Exec(ctx, "DELETE FROM builtin_seed"))(t)
	require.NoError(t, Seed(ctx, pool, q), "second Seed")

	moved := must.OK(q.GetTrickListByOwnerName(ctx, dbgen.GetTrickListByOwnerNameParams{UserID: loj.ID, Name: LibraryOfJugglingList}))(t)
	assert.Equal(t, list.ID, moved.ID, "the same list, not a second one")
	again := must.OK(q.GetBuiltinTrickForSeed(ctx, dbgen.GetBuiltinTrickForSeedParams{OwnerID: system.ID, Name: "Mills Mess"}))(t)
	assert.Equal(t, millsMess.ID, again.ID, "the same trick")
	for _, starter := range []dbgen.Trick{cascade, columns, fountain, millsMess} {
		got := must.OK(q.GetTrick(ctx, starter.ID))(t)
		assert.Equal(t, system.ID, got.OwnerID)
		assert.Equal(t, dbgen.TrickVisibilityPublic, got.Visibility)
	}
	assert.Equal(t, items, must.OK(q.ListTrickListItems(ctx, moved.ID))(t))
	_, err := q.GetTrickListByOwnerName(ctx, dbgen.GetTrickListByOwnerNameParams{UserID: system.ID, Name: LibraryOfJugglingList})
	assert.ErrorIs(t, err, pgx.ErrNoRows, "nothing left behind on the system account")
}

// TestSeedLibraryOfJugglingIsALearningPath checks the Library of Juggling
// comes as a learning path made from its tricks' prerequisites, with no
// connection the others already imply.
func TestSeedLibraryOfJugglingIsALearningPath(t *testing.T) {
	ctx := context.Background()
	pool := dbtest.NewPool(t)
	q := dbgen.New(pool)
	require.NoError(t, Seed(ctx, pool, q), "Seed")
	loj := must.OK(q.GetUserByEmail(ctx, pgtype.Text{String: LibraryOfJugglingEmail, Valid: true}))(t)
	list := must.OK(q.GetTrickListByOwnerName(ctx, dbgen.GetTrickListByOwnerNameParams{UserID: loj.ID, Name: LibraryOfJugglingList}))(t)
	assert.Equal(t, dbgen.ListModePathway, list.Mode)
	rows := must.OK(q.ListTrickListEdges(ctx, list.ID))(t)
	require.NotEmpty(t, rows, "connections from the prerequisites")
	edges := make([][2]pgtype.UUID, len(rows))
	for i, r := range rows {
		edges[i] = [2]pgtype.UUID{r.FromItemID, r.ToItemID}
	}
	for i, e := range edges {
		rest := append(append([][2]pgtype.UUID{}, edges[:i]...), edges[i+1:]...)
		assert.False(t, reaches(rest, e[0], e[1]), "connection %d is implied by the others", i)
		assert.False(t, reaches(edges, e[1], e[0]), "connection %d closes a cycle", i)
	}

	// Seeding again adds nothing.
	must.OK(pool.Exec(ctx, "DELETE FROM builtin_seed"))(t)
	require.NoError(t, Seed(ctx, pool, q), "second Seed")
	assert.Len(t, must.OK(q.ListTrickListEdges(ctx, list.ID))(t), len(rows))
}

// TestSeedStoresVariationsOnTheirBase checks a Library of Juggling variation
// is stored on its base (Boston Mess lists Cherry Picker under Variations),
// and that seeding again turns round the references older seeds stored the
// other way, without duplicating one already the right way round.
func TestSeedStoresVariationsOnTheirBase(t *testing.T) {
	ctx := context.Background()
	pool := dbtest.NewPool(t)
	q := dbgen.New(pool)
	require.NoError(t, Seed(ctx, pool, q), "Seed")
	system := must.OK(q.GetUserByEmail(ctx, pgtype.Text{String: SystemEmail, Valid: true}))(t)
	trick := func(name string) pgtype.UUID {
		return must.OK(q.GetBuiltinTrickForSeed(ctx, dbgen.GetBuiltinTrickForSeedParams{OwnerID: system.ID, Name: name}))(t, "%s", name).ID
	}
	bostonMess, cherryPicker := trick("Boston Mess"), trick("Cherry Picker")
	variations := func(from pgtype.UUID) []pgtype.UUID {
		var to []pgtype.UUID
		for _, r := range must.OK(q.ListReferencesForTrick(ctx, from))(t) {
			if r.Kind == dbgen.RefKindVariation {
				to = append(to, r.ToTrickID)
			}
		}
		return to
	}
	countVariations := func() int {
		var n int
		require.NoError(t, pool.QueryRow(ctx,
			"SELECT count(*) FROM trick_references WHERE kind = 'variation' AND deleted_at IS NULL").Scan(&n))
		return n
	}
	check := func(when string) {
		assert.Contains(t, variations(bostonMess), cherryPicker, "%s: Boston Mess has Cherry Picker as a variation", when)
		assert.NotContains(t, variations(cherryPicker), bostonMess, "%s: Cherry Picker has no variation Boston Mess", when)
	}
	check("fresh seed")
	want := countVariations()
	require.Positive(t, want)

	// As a seed before version 10 left it: every Library of Juggling variation
	// stored on the variation, pointing at its base. Cherry Picker's has also
	// been added the right way round since.
	must.OK(pool.Exec(ctx, `UPDATE trick_references SET from_trick_id = to_trick_id, to_trick_id = from_trick_id
		WHERE kind = 'variation' AND created_by <> $1`, system.ID))(t)
	must.OK(q.CreateTrickReference(ctx, dbgen.CreateTrickReferenceParams{
		ID: NewUUID(), FromTrickID: bostonMess, ToTrickID: cherryPicker, Kind: dbgen.RefKindVariation,
		CreatedAt: pgtype.Timestamptz{Time: time.Now(), Valid: true}, CreatedBy: system.ID,
	}))(t)
	must.OK(pool.Exec(ctx, "DELETE FROM builtin_seed"))(t)
	require.NoError(t, Seed(ctx, pool, q), "second Seed")
	check("reseeded")
	assert.Equal(t, want, countVariations(), "each variation once, the right way round")
}
