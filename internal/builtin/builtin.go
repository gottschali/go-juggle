// Package builtin loads the data every deployment ships with: the system
// account and the built-in public lists it owns (the Library of Juggling,
// the common 3-ball siteswaps) and the built-in siteswap trivia. The
// server runs Seed at startup, right after migrating; dev tooling
// (internal/devseed) builds on the same Seeder for its example data.
package builtin

import (
	"bytes"
	"context"
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"strings"
	"time"
	"uuid"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/fracindex"
	"github.com/gottschali/go-juggle/internal/service"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"golang.org/x/crypto/bcrypt"
)

// SystemEmail is the account that owns the built-in lists (and dev's fixed
// tags). It has no password, so nobody can log in as it. .invalid is
// reserved (RFC 2606), so it can never collide with a real address.
const SystemEmail = service.SystemAccountEmail

// SystemUsername is the system account's username: its public profile, Go
// Juggle's own, is found under it, and the built-in lists credit it. A
// reserved name, so no ordinary account can take it.
const SystemUsername = "gojuggle"

// systemBio is what the system account's profile says about it.
const systemBio = "Go Juggle’s community trick catalog and built-in lists, including Juggling basics and the common 3-ball siteswaps."

// The Library of Juggling's account owns that built-in list, so it credits
// the site it comes from rather than Go Juggle; its tricks, with their
// source links to the site, belong to the community catalog. Like the
// system account, it has no password and is_system makes its lists
// built-in; its username is reserved.
const (
	LibraryOfJugglingEmail    = "libraryofjuggling@gojuggle.invalid"
	LibraryOfJugglingUsername = "libraryofjuggling"
	libraryOfJugglingBio      = "Tricks from libraryofjuggling.com, the long-standing tutorial site, built into Go Juggle " +
		"with a link to each trick's tutorial and animation. The tutorials and animations are theirs."
	libraryOfJugglingSite = "https://www.libraryofjuggling.com"
)

// Juggling Records' account owns the list of what people there juggle most.
// Its tricks belong to the community catalog.
const (
	JugglingRecordsEmail    = "jugglingrecords@gojuggle.invalid"
	JugglingRecordsUsername = "jugglingrecords"
	jugglingRecordsBio      = "What jugglers on juggling-records.com log most, built into Go Juggle from the site's " +
		"data. The records are theirs; this account is not run by them."
	jugglingRecordsSite = "https://www.juggling-records.com"
)

// The built-in lists' names, unique among the system account's lists.
const (
	LibraryOfJugglingList  = "Library of Juggling"
	ThreeBallSiteswapsList = "3-ball siteswaps"
)

// seedName keys this data set's row in builtin_seed.
const seedName = "builtin-lists"

// seedVersion is folded into the checksum: bump it when Seed's logic
// changes in a way existing databases should pick up even though the
// embedded data didn't change.
const seedVersion = "16"

// fixedTags are the tags every deployment ships with, shared by every user
// (owner_id NULL). None right now: the left and right tags became a log's
// side (migration 00019).
var fixedTags []string

// threeBallSiteswaps backs the "3-ball siteswaps" built-in list: the
// common vanilla 3-ball patterns, as siteswap-only tricks.
var threeBallSiteswaps = []string{
	"3", "51", "423", "441", "531", "4413", "5313", "42423", "50505",
	"52512", "52440", "55500", "45141", "61251", "7131", "4440", "6316131",
}

// communityStarters reuses the built-in tricks, including their demonstrations and sources.
var communityStarters = []struct{ slug, description string }{
	{"3balltricks/Cascade", "Alternate throws between hands, letting each ball cross in front of you."},
	{"3balltricks/Columns", "Keep the balls in separate lanes and throw straight up. Two rise together while the third comes down."},
	{"3balltricks/ReverseCascade", "Throw each ball over the incoming one so it travels around the outside of the pattern."},
	{"4balltricks/Fountain", "Juggle two balls in each hand. Keep each pair on its own side."},
}

//go:embed data/libraryofjuggling.json
var libraryOfJugglingJSON []byte

// How the Library of Juggling tricks are animated, by slug: the hand
// movement that tells Mills Mess from the cascade both write as 3.
// Each entry also carries the choreography triage and review
// (needs, note, reviewed, comment), which decoding into
// service.TrickAnimation skips.
//
//go:embed data/libraryofjuggling-animation.json
var lojAnimationJSON []byte

// lojTrick is one entry of data/libraryofjuggling.json (see
// scripts/gen-libraryofjuggling.py). Edges refer to other entries by slug.
type lojTrick struct {
	Slug       string  `json:"slug"`
	Name       string  `json:"name"`
	Props      int16   `json:"props"`
	Siteswap   *string `json:"siteswap"`
	Difficulty *int16  `json:"difficulty"`
	URL        string  `json:"url"`
	Tutorials  []struct {
		URL   string  `json:"url"`
		Label *string `json:"label"`
	} `json:"tutorials"`
	VariationOf   *string  `json:"variationOf"`
	Prerequisites []string `json:"prerequisites"`
	Related       []string `json:"related"`
}

// checksum identifies the data Seed loads, so an unchanged boot can skip it.
func checksum() string {
	h := sha256.New()
	h.Write([]byte(seedVersion + "\n"))
	h.Write(libraryOfJugglingJSON)
	h.Write(lojAnimationJSON)
	h.Write(triviaJSON)
	h.Write(factsJSON)
	h.Write(jugglingRecordsJSON)
	h.Write(fourHandedTXT)
	h.Write(passingZoneJSON)
	h.Write(passingTXT)
	h.Write([]byte(strings.Join(threeBallSiteswaps, ",")))
	h.Write(multiplexJSON)
	h.Write([]byte(strings.Join(fixedTags, ",")))
	return hex.EncodeToString(h.Sum(nil))
}

// Seed makes sure the system account and the built-in lists exist and
// match the embedded data. It runs in one transaction under an advisory
// lock, so concurrently starting servers don't race, and it is a no-op
// when the data hasn't changed since the last successful run. Loading is
// additive: rows that are already there are kept, missing ones added.
func Seed(ctx context.Context, db service.TxBeginner, q *dbgen.Queries) error {
	tx, err := db.Begin(ctx)
	if err != nil {
		return fmt.Errorf("builtin: begin: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	qtx := q.WithTx(tx)

	if err := qtx.LockBuiltinSeed(ctx); err != nil {
		return fmt.Errorf("builtin: lock: %w", err)
	}
	sum := checksum()
	stored, err := qtx.GetBuiltinSeedChecksum(ctx, seedName)
	switch {
	case err == nil && stored == sum:
		return nil
	case err != nil && !errors.Is(err, pgx.ErrNoRows):
		return fmt.Errorf("builtin: read checksum: %w", err)
	}

	s := NewSeeder(qtx)
	system, err := s.User(ctx, SystemEmail, "", true)
	if err != nil {
		return fmt.Errorf("builtin: system account: %w", err)
	}
	if _, err := qtx.LockAccountUsage(ctx, system.ID); err != nil {
		return fmt.Errorf("builtin: lock the community account: %w", err)
	}
	if err := s.accountProfile(ctx, system, SystemUsername, systemBio, "https://juggle.ch"); err != nil {
		return fmt.Errorf("builtin: system profile: %w", err)
	}
	loj, err := s.User(ctx, LibraryOfJugglingEmail, "", true)
	if err != nil {
		return fmt.Errorf("builtin: Library of Juggling account: %w", err)
	}
	if err := s.accountProfile(ctx, loj, LibraryOfJugglingUsername, libraryOfJugglingBio, libraryOfJugglingSite); err != nil {
		return fmt.Errorf("builtin: Library of Juggling profile: %w", err)
	}
	// Seeds before version 5 gave the list to the system account: hand it
	// over, same ids, before seeding it under its own account.
	if list, err := qtx.GetTrickListByOwnerName(ctx, dbgen.GetTrickListByOwnerNameParams{UserID: system.ID, Name: LibraryOfJugglingList}); err == nil {
		if err := qtx.TransferBuiltinList(ctx, dbgen.TransferBuiltinListParams{ListID: list.ID, FromUser: system.ID, ToUser: loj.ID}); err != nil {
			return fmt.Errorf("builtin: hand over the Library of Juggling: %w", err)
		}
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return fmt.Errorf("builtin: look up the Library of Juggling: %w", err)
	}
	records, err := s.User(ctx, JugglingRecordsEmail, "", true)
	if err != nil {
		return fmt.Errorf("builtin: Juggling Records account: %w", err)
	}
	if err := s.accountProfile(ctx, records, JugglingRecordsUsername, jugglingRecordsBio, jugglingRecordsSite); err != nil {
		return fmt.Errorf("builtin: Juggling Records profile: %w", err)
	}
	if err := s.libraryOfJuggling(ctx, loj.ID, system.ID); err != nil {
		return fmt.Errorf("builtin: Library of Juggling: %w", err)
	}
	if err := s.threeBallSiteswaps(ctx, system.ID); err != nil {
		return fmt.Errorf("builtin: 3-ball siteswaps: %w", err)
	}
	fourHanded, err := s.fourHanded(ctx, system.ID)
	if err != nil {
		return fmt.Errorf("builtin: four-handed siteswaps: %w", err)
	}
	if err := s.passing(ctx, system.ID, fourHanded); err != nil {
		return fmt.Errorf("builtin: passing patterns: %w", err)
	}
	// Before the generated siteswaps, so those skip what is already named here.
	if err := s.jugglingRecords(ctx, records.ID, loj.ID, system.ID); err != nil {
		return fmt.Errorf("builtin: Juggling Records: %w", err)
	}
	if err := s.multiplex(ctx, system.ID, loj.ID, system.ID); err != nil {
		return fmt.Errorf("builtin: multiplex patterns: %w", err)
	}
	if err := s.seedCommunityPatterns(ctx, system.ID); err != nil {
		return fmt.Errorf("builtin: community siteswaps: %w", err)
	}
	if err := s.trivia(ctx, system.ID); err != nil {
		return fmt.Errorf("builtin: trivia: %w", err)
	}
	if _, err := s.FixedTags(ctx, system.ID, fixedTags); err != nil {
		return fmt.Errorf("builtin: tags: %w", err)
	}
	if err := qtx.SetBuiltinSeedChecksum(ctx, dbgen.SetBuiltinSeedChecksumParams{
		Name: seedName, Checksum: sum, AppliedAt: s.Now,
	}); err != nil {
		return fmt.Errorf("builtin: store checksum: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("builtin: commit: %w", err)
	}
	return nil
}

// Seeder writes rows idempotently: every insert first checks whether its
// row already exists, so seeding can be rerun.
type Seeder struct {
	Q   *dbgen.Queries
	Now pgtype.Timestamptz
}

// NewSeeder returns a Seeder stamping rows with the current time.
func NewSeeder(q *dbgen.Queries) *Seeder {
	return &Seeder{Q: q, Now: pgtype.Timestamptz{Time: time.Now(), Valid: true}}
}

// User gets or creates an account. A non-empty password is (re)set on it,
// so a test account's password is always the documented one; the system
// account has none.
func (s *Seeder) User(ctx context.Context, email, password string, system bool) (dbgen.User, error) {
	user, err := s.Q.GetUserByEmail(ctx, pgtype.Text{String: email, Valid: true})
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return dbgen.User{}, fmt.Errorf("look up user: %w", err)
	}
	var hash pgtype.Text
	if password != "" {
		if err == nil && user.PasswordHash.Valid &&
			bcrypt.CompareHashAndPassword([]byte(user.PasswordHash.String), []byte(password)) == nil {
			return user, nil
		}
		h, err := service.HashPassword(password)
		if err != nil {
			return dbgen.User{}, err
		}
		hash = pgtype.Text{String: h, Valid: true}
	}
	if err == nil {
		if hash.Valid {
			if err := s.Q.SetUserPassword(ctx, dbgen.SetUserPasswordParams{ID: user.ID, PasswordHash: hash}); err != nil {
				return dbgen.User{}, fmt.Errorf("set password: %w", err)
			}
			log.Printf("set password for %s", email)
		}
		return user, nil
	}

	id := NewUUID()
	username, err := service.UsernameForEmail(ctx, s.Q, email)
	if err != nil {
		return dbgen.User{}, err
	}
	user, err = s.Q.CreateUser(ctx, dbgen.CreateUserParams{
		ID: id, Email: pgtype.Text{String: email, Valid: true}, Username: username, PasswordHash: hash, IsSystem: system,
	})
	if err != nil {
		return dbgen.User{}, fmt.Errorf("create user: %w", err)
	}
	log.Printf("created user %s", email)
	return user, nil
}

// FixedTags gets or creates system tags (owner_id NULL, shared by every
// user) by name, attributed to the system account since created_by is NOT
// NULL. It returns every fixed tag by name, not only those asked for.
func (s *Seeder) FixedTags(ctx context.Context, system pgtype.UUID, names []string) (map[string]dbgen.Tag, error) {
	existing, err := s.Q.ListTagsForOwner(ctx, system)
	if err != nil {
		return nil, fmt.Errorf("list existing tags: %w", err)
	}
	result := make(map[string]dbgen.Tag, len(existing)+len(names))
	for _, tag := range existing {
		result[tag.Name] = tag
	}
	for _, name := range names {
		if _, ok := result[name]; ok {
			continue
		}
		id := NewUUID()
		created, err := s.Q.CreateTag(ctx, dbgen.CreateTagParams{
			ID:        id,
			Name:      name,
			IsFixed:   true,
			CreatedAt: s.Now,
			CreatedBy: system,
		})
		if err != nil {
			return nil, fmt.Errorf("create tag %q: %w", name, err)
		}
		log.Printf("created fixed tag %s", name)
		result[name] = created
	}
	return result, nil
}

// Trick creates a trick owned by owner. An empty name makes it
// siteswap-only.
func (s *Seeder) Trick(
	ctx context.Context, owner pgtype.UUID, name string, siteswapID pgtype.UUID, difficulty, numProps *int16,
) (dbgen.Trick, error) {
	id := NewUUID()
	var nameText pgtype.Text
	if name != "" {
		nameText = pgtype.Text{String: name, Valid: true}
	}
	trick, err := s.Q.CreateTrick(ctx, dbgen.CreateTrickParams{
		ID:         id,
		OwnerID:    owner,
		Name:       nameText,
		SiteswapID: siteswapID,
		Difficulty: int2(difficulty),
		NumProps:   int2(numProps),
		CreatedAt:  s.Now,
		CreatedBy:  owner,
	})
	if err != nil {
		return dbgen.Trick{}, fmt.Errorf("create trick %q: %w", name, err)
	}
	return trick, nil
}

// List gets or creates a list and makes sure it holds tricks, in order,
// with the data's description, icon and prop ("" for any). Tricks already on it stay put;
// missing ones are appended.
func (s *Seeder) List(
	ctx context.Context, owner pgtype.UUID, name, description, icon string,
	visibility dbgen.ListVisibility, prop dbgen.PropKind, tricks []pgtype.UUID,
) error {
	listProp := dbgen.NullPropKind{PropKind: prop, Valid: prop != ""}
	list, err := s.Q.GetTrickListByOwnerName(ctx, dbgen.GetTrickListByOwnerNameParams{UserID: owner, Name: name})
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		id := NewUUID()
		list, err = s.Q.CreateTrickList(ctx, dbgen.CreateTrickListParams{
			ID:          id,
			UserID:      owner,
			Name:        name,
			Description: Text(description),
			Icon:        Text(icon),
			Visibility:  visibility,
			Prop:        listProp,
			CreatedAt:   s.Now,
			CreatedBy:   owner,
		})
		if err != nil {
			return fmt.Errorf("create list: %w", err)
		}
		log.Printf("created list %q", name)
	case err != nil:
		return fmt.Errorf("look up list: %w", err)
	case list.Description != Text(description) || list.Icon != Text(icon) || list.Prop != listProp:
		// The data is the list's text, as it is a built-in trick's.
		if err := s.Q.SetBuiltinListText(ctx, dbgen.SetBuiltinListTextParams{
			ID: list.ID, Description: Text(description), Icon: Text(icon), Prop: listProp,
		}); err != nil {
			return fmt.Errorf("list text: %w", err)
		}
	}

	items, err := s.Q.ListTrickListItems(ctx, list.ID)
	if err != nil {
		return fmt.Errorf("list items: %w", err)
	}
	have := make(map[pgtype.UUID]bool, len(items))
	for _, it := range items {
		have[it.TrickID] = true
	}
	var missing []pgtype.UUID
	for _, id := range tricks {
		if !have[id] {
			missing = append(missing, id)
		}
	}
	if len(missing) == 0 {
		return nil
	}

	// An empty list gets evenly spread keys; otherwise append after the
	// current last item.
	var positions []string
	if len(items) == 0 {
		positions = fracindex.Spread(len(missing))
	} else {
		last := items[len(items)-1].Position
		for range missing {
			next, err := fracindex.After(last)
			if err != nil {
				return err
			}
			positions = append(positions, next)
			last = next
		}
	}
	for i, id := range missing {
		if _, err := s.Q.AddTrickListItem(ctx, dbgen.AddTrickListItemParams{
			ID: NewUUID(), TrickListID: list.ID, TrickID: id, Position: positions[i], CreatedAt: s.Now, CreatedBy: owner,
		}); err != nil {
			return fmt.Errorf("add item: %w", err)
		}
	}
	log.Printf("added %d tricks to list %q", len(missing), name)
	return nil
}

// parseLojAnimations reads the Library of Juggling tricks' animations, by slug.
func parseLojAnimations() (map[string]service.TrickAnimation, error) {
	var animations struct {
		Tricks map[string]service.TrickAnimation `json:"tricks"`
	}
	if err := json.Unmarshal(lojAnimationJSON, &animations); err != nil {
		return nil, fmt.Errorf("parse animations: %w", err)
	}
	return animations.Tricks, nil
}

// libraryOfJuggling imports data/libraryofjuggling.json as community
// tricks with their links and reference edges, and the built-in list
// holding them. Only factual metadata is imported: the site's
// descriptions are its authors' prose, so each trick links back to its
// page instead.
func (s *Seeder) libraryOfJuggling(ctx context.Context, library, community pgtype.UUID) error {
	var data struct {
		Tricks []lojTrick `json:"tricks"`
	}
	if err := json.Unmarshal(libraryOfJugglingJSON, &data); err != nil {
		return fmt.Errorf("parse data: %w", err)
	}

	animations, err := parseLojAnimations()
	if err != nil {
		return err
	}

	// Split variants can share a tutorial URL, so those lookups also need the name.
	sources := make(map[string]int, len(data.Tricks))
	for _, t := range data.Tricks {
		sources[t.URL]++
	}
	ids := make(map[string]pgtype.UUID, len(data.Tricks))
	order := make([]pgtype.UUID, 0, len(data.Tricks))
	created, links, refs := 0, 0, 0
	for _, t := range data.Tricks {
		var siteswapID pgtype.UUID
		var err error
		if t.Siteswap != nil {
			siteswapID, err = service.GetOrCreateSiteswap(ctx, s.Q, *t.Siteswap)
			if errors.Is(err, service.ErrInvalidSiteswap) {
				// The site sometimes lists alternatives ("73, 5, or
				// ..."); keep the trick, skip the link.
				log.Printf("%s: not linking siteswap: %v", t.Name, err)
				siteswapID, err = pgtype.UUID{}, nil
			}
			if err != nil {
				return err
			}
		}
		trick, err := s.Q.GetBuiltinTrickForSeed(ctx, dbgen.GetBuiltinTrickForSeedParams{
			OwnerID: library, Community: community, Name: t.Name, SourceUrl: t.URL,
			RequireName: sources[t.URL] > 1,
		})
		switch {
		case errors.Is(err, pgx.ErrNoRows):
			props := t.Props
			trick, err = s.Trick(ctx, library, t.Name, siteswapID, t.Difficulty, &props)
			if err != nil {
				return err
			}
			created++
		case err != nil:
			return fmt.Errorf("look up trick %q: %w", t.Name, err)
		case trick.SiteswapID != siteswapID:
			// A siteswap fixed in the data (scripts/gen-libraryofjuggling.py's
			// SITESWAP_FIXES) replaces the one the trick was seeded with. The
			// lookup never returns a user's publication.
			if err := s.Q.SetTrickSiteswap(ctx, dbgen.SetTrickSiteswapParams{ID: trick.ID, SiteswapID: siteswapID}); err != nil {
				return fmt.Errorf("fix siteswap of %q: %w", t.Name, err)
			}
		}
		if err := s.animation(ctx, trick, animations[t.Slug]); err != nil {
			return fmt.Errorf("animation of %q: %w", t.Name, err)
		}
		ids[t.Slug] = trick.ID
		order = append(order, trick.ID)

		existing, err := s.Q.ListTrickLinks(ctx, trick.ID)
		if err != nil {
			return fmt.Errorf("list links of %q: %w", t.Name, err)
		}
		// The data's GIFs are no links: our Content-Security-Policy blocks the
		// site's images, and the animator shows the pattern (migration 00066).
		want := []dbgen.TrickLink{{Kind: dbgen.LinkKindSource, Url: t.URL, Label: Text("Library of Juggling")}}
		for _, tut := range t.Tutorials {
			label := ""
			if tut.Label != nil {
				label = *tut.Label
			}
			want = append(want, dbgen.TrickLink{Kind: dbgen.LinkKindSource, Url: tut.URL, Label: Text(label)})
		}
		n, err := s.links(ctx, library, trick.ID, existing, want)
		if err != nil {
			return fmt.Errorf("links of %q: %w", t.Name, err)
		}
		links += n
	}

	// Edges go in once every trick exists. have holds the live ones, by
	// edgeKey, with their ids.
	have := make(map[string]pgtype.UUID)
	edgeKey := func(from pgtype.UUID, kind dbgen.RefKind, to pgtype.UUID) string {
		return from.String() + " " + string(kind) + " " + to.String()
	}
	for _, t := range data.Tricks {
		existing, err := s.Q.ListReferencesForTrick(ctx, ids[t.Slug])
		if err != nil {
			return fmt.Errorf("list references of %q: %w", t.Name, err)
		}
		for _, r := range existing {
			have[edgeKey(r.FromTrickID, r.Kind, r.ToTrickID)] = r.ID
		}
	}
	add := func(kind dbgen.RefKind, fromSlug, toSlug string) error {
		from, fromOK := ids[fromSlug]
		to, toOK := ids[toSlug]
		if !fromOK || !toOK {
			return nil
		}
		if _, exists := have[edgeKey(from, kind, to)]; exists {
			return nil
		}
		id := NewUUID()
		if _, err := s.Q.CreateTrickReference(ctx, dbgen.CreateTrickReferenceParams{
			ID: id, FromTrickID: from, ToTrickID: to, Kind: kind, CreatedAt: s.Now, CreatedBy: library,
		}); err != nil {
			return fmt.Errorf("reference %s -> %s: %w", fromSlug, toSlug, err)
		}
		have[edgeKey(from, kind, to)] = id
		refs++
		return nil
	}
	flipped := 0
	for _, t := range data.Tricks {
		if t.VariationOf != nil {
			// A variation reference points from the base to its variation:
			// the base lists it under Variations, the variation its base
			// under Variation of. Seeds before version 10 stored it the other
			// way round; that one goes.
			if base, ok := ids[*t.VariationOf]; ok {
				backwards := edgeKey(ids[t.Slug], dbgen.RefKindVariation, base)
				if id, ok := have[backwards]; ok {
					if err := s.Q.SoftDeleteTrickReference(ctx, dbgen.SoftDeleteTrickReferenceParams{
						ID: id, DeletedAt: s.Now, DeletedBy: library,
					}); err != nil {
						return fmt.Errorf("drop reference %s -> %s: %w", t.Slug, *t.VariationOf, err)
					}
					delete(have, backwards)
					flipped++
				}
			}
			if err := add(dbgen.RefKindVariation, *t.VariationOf, t.Slug); err != nil {
				return err
			}
		}
		for _, slug := range t.Prerequisites {
			if err := add(dbgen.RefKindPrerequisite, t.Slug, slug); err != nil {
				return err
			}
		}
		for _, slug := range t.Related {
			if err := add(dbgen.RefKindRelated, t.Slug, slug); err != nil {
				return err
			}
		}
	}
	if created+links+refs+flipped > 0 {
		log.Printf("Library of Juggling: created %d tricks, %d links, %d references; turned %d variations round",
			created, links, refs, flipped)
	}

	if err := s.List(ctx, library, LibraryOfJugglingList,
		"Tricks from libraryofjuggling.com, with links to each trick's tutorial.",
		"BookOpen", dbgen.ListVisibilityPublic, "", order); err != nil {
		return err
	}
	// The starters first, so they keep their descriptions; then the rest of
	// the site's tricks join the catalog under the same IDs, so the list and
	// the catalog share one Box. One whose name a community trick already
	// has stays private on the list.
	if err := s.seedCommunityBasics(ctx, community, ids); err != nil {
		return fmt.Errorf("community basics: %w", err)
	}
	for _, id := range order {
		if err := s.promoteCommunityTrick(ctx, community, id, ""); err != nil {
			return fmt.Errorf("publish: %w", err)
		}
	}
	var prerequisites [][2]pgtype.UUID
	for _, t := range data.Tricks {
		for _, slug := range t.Prerequisites {
			if from, ok := ids[slug]; ok {
				prerequisites = append(prerequisites, [2]pgtype.UUID{from, ids[t.Slug]})
			}
		}
	}
	return s.learningPath(ctx, library, LibraryOfJugglingList, prerequisites)
}

// learningPath makes a built-in list a learning path whose connections are
// the given prerequisites (trick before trick): each item after the tricks
// it needs. A prerequisite that would close a cycle is left out, and so is
// one the others already imply (a -> b -> c needs no a -> c), so the path
// reads as steps. Additive like the rest of the seed: connections already
// there stay.
func (s *Seeder) learningPath(ctx context.Context, owner pgtype.UUID, name string, prerequisites [][2]pgtype.UUID) error {
	list, err := s.Q.GetTrickListByOwnerName(ctx, dbgen.GetTrickListByOwnerNameParams{UserID: owner, Name: name})
	if err != nil {
		return fmt.Errorf("look up list: %w", err)
	}
	items, err := s.Q.ListTrickListItems(ctx, list.ID)
	if err != nil {
		return fmt.Errorf("list items: %w", err)
	}
	itemOf := make(map[pgtype.UUID]pgtype.UUID, len(items))
	for _, it := range items {
		if it.TrickID.Valid {
			itemOf[it.TrickID] = it.ID
		}
	}
	var edges [][2]pgtype.UUID
	for _, p := range prerequisites {
		from, to := itemOf[p[0]], itemOf[p[1]]
		if !from.Valid || !to.Valid || from == to || reaches(edges, to, from) {
			continue
		}
		edges = append(edges, [2]pgtype.UUID{from, to})
	}
	var steps [][2]pgtype.UUID
	for i, e := range edges {
		rest := append(append([][2]pgtype.UUID{}, edges[:i]...), edges[i+1:]...)
		if !reaches(rest, e[0], e[1]) {
			steps = append(steps, e)
		}
	}
	for _, e := range steps {
		if err := s.Q.AddTrickListEdge(ctx, dbgen.AddTrickListEdgeParams{
			TrickListID: list.ID, FromItemID: e[0], ToItemID: e[1], CreatedAt: s.Now, CreatedBy: owner,
		}); err != nil {
			return fmt.Errorf("connection: %w", err)
		}
	}
	if list.Mode != dbgen.ListModePathway {
		if _, err := s.Q.SetTrickListMode(ctx, dbgen.SetTrickListModeParams{
			ID: list.ID, Mode: dbgen.ListModePathway, UpdatedAt: s.Now, UpdatedBy: owner,
		}); err != nil {
			return fmt.Errorf("mode: %w", err)
		}
		log.Printf("%s: a learning path of %d connections", name, len(steps))
	}
	return nil
}

// reaches reports whether following edges from start leads to target.
func reaches(edges [][2]pgtype.UUID, start, target pgtype.UUID) bool {
	next := map[pgtype.UUID][]pgtype.UUID{}
	for _, e := range edges {
		next[e[0]] = append(next[e[0]], e[1])
	}
	seen := map[pgtype.UUID]bool{start: true}
	stack := []pgtype.UUID{start}
	for len(stack) > 0 {
		cur := stack[len(stack)-1]
		stack = stack[:len(stack)-1]
		if cur == target {
			return true
		}
		for _, n := range next[cur] {
			if !seen[n] {
				seen[n] = true
				stack = append(stack, n)
			}
		}
	}
	return false
}

// animation makes a built-in trick's animation the data's (none when the
// data has none), leaving one that already reads the same alone.
func (s *Seeder) animation(ctx context.Context, trick dbgen.Trick, want service.TrickAnimation) error {
	raw, err := service.EncodeAnimation(&want)
	if err != nil {
		return err
	}
	have, err := service.EncodeAnimation(service.DecodeAnimation(trick.Animation))
	if err != nil || bytes.Equal(have, raw) {
		return err
	}
	return s.Q.SetBuiltinTrickAnimation(ctx, dbgen.SetBuiltinTrickAnimationParams{ID: trick.ID, Animation: raw})
}

// links adds the links in want that trickID doesn't have yet. One that owner
// added before as the other kind is replaced.
func (s *Seeder) links(ctx context.Context, owner, trickID pgtype.UUID, existing, want []dbgen.TrickLink) (int, error) {
	kinds := make(map[string]dbgen.LinkKind, len(want))
	for _, l := range want {
		kinds[l.Url] = l.Kind
	}
	have := make(map[string]bool, len(existing))
	for _, l := range existing {
		if kind, ok := kinds[l.Url]; ok && kind != l.Kind && l.CreatedBy == owner {
			if err := s.Q.DeleteTrickLink(ctx, l.ID); err != nil {
				return 0, err
			}
			continue
		}
		if l.IsPublic {
			have[string(l.Kind)+l.Url] = true
		}
	}
	added := 0
	for _, l := range want {
		if have[string(l.Kind)+l.Url] {
			continue
		}
		id := NewUUID()
		if _, err := s.Q.CreateTrickLink(ctx, dbgen.CreateTrickLinkParams{
			IsPublic: true, ID: id, TrickID: trickID, Kind: l.Kind, Url: l.Url, Label: l.Label, CreatedAt: s.Now, CreatedBy: owner,
		}); err != nil {
			return added, err
		}
		have[string(l.Kind)+l.Url] = true
		added++
	}
	return added, nil
}

func (s *Seeder) seedCommunityBasics(ctx context.Context, system pgtype.UUID, ids map[string]pgtype.UUID) error {
	basics := make([]pgtype.UUID, 0, len(communityStarters))
	for _, starter := range communityStarters {
		id := ids[starter.slug]
		if !id.Valid {
			return fmt.Errorf("missing built-in starter %q", starter.slug)
		}
		if err := s.promoteCommunityTrick(ctx, system, id, starter.description); err != nil {
			return fmt.Errorf("promote %q: %w", starter.slug, err)
		}
		trick, err := s.Q.GetTrick(ctx, id)
		if err != nil {
			return err
		}
		if trick.Visibility == dbgen.TrickVisibilityPublic {
			basics = append(basics, id)
		}
	}
	return s.List(ctx, system, service.CommunityBasicsList, "Start with a few patterns and build from there.", "", dbgen.ListVisibilityPublic, "", basics)
}

// threeBallSiteswaps seeds a list with one plain trick per notation.
func (s *Seeder) threeBallSiteswaps(ctx context.Context, system pgtype.UUID) error {
	existing, err := s.Q.ListTricksByOwner(ctx, system)
	if err != nil {
		return fmt.Errorf("list system tricks: %w", err)
	}
	nameless := make(map[pgtype.UUID]pgtype.UUID)
	for _, t := range existing {
		if !t.Name.Valid && t.SiteswapID.Valid {
			nameless[t.SiteswapID] = t.ID
		}
	}
	props := int16(3)
	var order []pgtype.UUID
	for _, notation := range threeBallSiteswaps {
		siteswapID, err := service.GetOrCreateSiteswap(ctx, s.Q, notation)
		if err != nil {
			return err
		}
		id, ok := nameless[siteswapID]
		if !ok {
			trick, err := s.Trick(ctx, system, "", siteswapID, nil, &props)
			if err != nil {
				return err
			}
			id = trick.ID
		}
		order = append(order, id)
	}
	return s.List(ctx, system, ThreeBallSiteswapsList,
		"The common vanilla siteswaps for three balls, from the cascade up.",
		"NumberThree", dbgen.ListVisibilityPublic, "", order)
}

// NewUUID returns a fresh UUIDv7, the primary key format every table uses.
func NewUUID() pgtype.UUID {
	id := uuid.NewV7()
	return pgtype.UUID{Bytes: id, Valid: true}
}

// Text is a nullable text column: "" is NULL.
func Text(s string) pgtype.Text {
	return pgtype.Text{String: s, Valid: s != ""}
}

func int2(i *int16) pgtype.Int2 {
	if i == nil {
		return pgtype.Int2{}
	}
	return pgtype.Int2{Int16: *i, Valid: true}
}

// accountProfile names one of the app's accounts and gives it a public
// profile, which its built-in lists link to: a bio and a link to the site
// behind it, without badges or a practice map.
func (s *Seeder) accountProfile(ctx context.Context, account dbgen.User, username, bio, site string) error {
	if account.Username != username {
		if err := s.Q.SetSystemUsername(ctx, dbgen.SetSystemUsernameParams{ID: account.ID, Username: username}); err != nil {
			return fmt.Errorf("username: %w", err)
		}
	}
	if _, err := s.Q.PutUserProfile(ctx, dbgen.PutUserProfileParams{
		UserID: account.ID, Bio: bio, Links: []string{site},
	}); err != nil {
		return fmt.Errorf("profile: %w", err)
	}
	if _, err := s.Q.SetProfileVisibility(ctx, dbgen.SetProfileVisibilityParams{UserID: account.ID, Public: true}); err != nil {
		return fmt.Errorf("public: %w", err)
	}
	return nil
}
