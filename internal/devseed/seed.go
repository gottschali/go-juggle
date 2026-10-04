// Package devseed populates a dev database with test users, the built-in
// lists, and example tags, tricks, and lists — enough to poke at the trick
// library UI/API without data entry by hand every time. Safe to run
// repeatedly: every insert first checks whether its row already exists.
package devseed

import (
	"context"
	"database/sql"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"time"

	"github.com/gottschali/go-juggle/internal/db"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/fracindex"
	"github.com/gottschali/go-juggle/internal/service"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"golang.org/x/crypto/bcrypt"

	// Registers the "pgx" database/sql driver Run migrates through.
	_ "github.com/jackc/pgx/v5/stdlib"
)

// TestUser is a seeded account for logging in locally. The passwords are
// public on purpose: these accounts only ever exist in dev databases.
type TestUser struct {
	Email    string
	Password string
}

// TestUsers are the accounts Run creates. The first owns the example
// tricks, tags, and lists; the second starts empty, for checking what one
// user can see of another's data.
var TestUsers = []TestUser{
	{Email: "dev@example.com", Password: "devpassword123"},
	{Email: "test@example.com", Password: "testpassword123"},
}

// systemEmail is the account that owns the built-in lists and fixed tags.
// It has no password, so nobody can log in as it. .invalid is reserved
// (RFC 2606), so it can never collide with a real address.
const systemEmail = "system@gojuggle.invalid"

// Tag names, shared between seedFixedTags and seedTricks below.
const (
	tagWarmup    = "Warmup"
	tagTechnical = "Technical"
	tagPassing   = "Passing"
	tagMultiplex = "Multiplex"
)

// seedFixedTags is a placeholder starter set of system tags, not a
// finalized taxonomy — adjust freely.
var seedFixedTags = []string{tagWarmup, tagTechnical, tagPassing, tagMultiplex}

// seedTrick is one of the dev user's example tricks: a name, a siteswap,
// or both, and the tags to apply.
type seedTrick struct {
	name     string
	notation string
	tags     []string
}

var seedTricks = []seedTrick{
	{name: "3 ball cascade", notation: "3", tags: []string{tagWarmup}},
	{name: "441 shower", notation: "441", tags: []string{tagTechnical}},
	{name: "", notation: "531", tags: []string{tagTechnical}},
	{name: "Backcrosses", notation: "", tags: []string{tagTechnical}},
	{name: "Two-count passing", notation: "", tags: []string{tagPassing}},
	{name: "Box (multiplex)", notation: "[33]33", tags: []string{tagMultiplex}},
}

// seedLists are the dev user's example lists, one private and one public,
// by trick name ("" names fall back to the siteswap).
var seedLists = []struct {
	name, description, icon string
	visibility              dbgen.ListVisibility
	tricks                  []string
}{
	{
		name: "Warmup routine", description: "What I run through before a session.", icon: "Fire",
		visibility: dbgen.ListVisibilityPrivate, tricks: []string{"3 ball cascade", "441 shower", "531"},
	},
	{
		name: "Show-offs", description: "Crowd pleasers.", icon: "Star",
		visibility: dbgen.ListVisibilityPublic, tricks: []string{"Box (multiplex)", "Backcrosses"},
	},
}

// threeBallSiteswaps backs the "3-ball siteswaps" built-in list: the
// common vanilla 3-ball patterns, as siteswap-only tricks.
var threeBallSiteswaps = []string{
	"3", "51", "423", "441", "531", "4413", "5313", "42423", "50505", "51414",
	"52512", "52440", "55500", "45141", "61251", "7131", "4440", "6316131",
}

//go:embed data/libraryofjuggling.json
var libraryOfJugglingJSON []byte

// lojTrick is one entry of data/libraryofjuggling.json (see
// scripts/gen-libraryofjuggling.py). Edges refer to other entries by slug.
type lojTrick struct {
	Slug       string  `json:"slug"`
	Name       string  `json:"name"`
	Props      int16   `json:"props"`
	Siteswap   *string `json:"siteswap"`
	Difficulty *int16  `json:"difficulty"`
	URL        string  `json:"url"`
	GIF        *string `json:"gif"`
	Tutorials  []struct {
		URL   string  `json:"url"`
		Label *string `json:"label"`
	} `json:"tutorials"`
	VariationOf   *string  `json:"variationOf"`
	Prerequisites []string `json:"prerequisites"`
	Related       []string `json:"related"`
}

// Run migrates the database at dsn, then seeds it.
func Run(ctx context.Context, dsn string) error {
	migrationDB, err := sql.Open("pgx", dsn)
	if err != nil {
		return fmt.Errorf("open migration connection: %w", err)
	}
	if err := db.Migrate(ctx, migrationDB); err != nil {
		return fmt.Errorf("migrate: %w", err)
	}
	if err := migrationDB.Close(); err != nil {
		return fmt.Errorf("close migration connection: %w", err)
	}

	pool, err := db.NewPool(ctx, dsn)
	if err != nil {
		return fmt.Errorf("open pool: %w", err)
	}
	defer pool.Close()

	s := &seeder{q: dbgen.New(pool), now: pgtype.Timestamptz{Time: time.Now(), Valid: true}}

	system, err := s.user(ctx, systemEmail, "", true)
	if err != nil {
		return fmt.Errorf("seed system account: %w", err)
	}
	var users []dbgen.User
	for _, u := range TestUsers {
		user, err := s.user(ctx, u.Email, u.Password, false)
		if err != nil {
			return fmt.Errorf("seed user %s: %w", u.Email, err)
		}
		users = append(users, user)
	}
	dev := users[0]

	tagsByName, err := s.fixedTags(ctx, system.ID)
	if err != nil {
		return fmt.Errorf("seed tags: %w", err)
	}
	tricksByName, err := s.devTricks(ctx, dev.ID, tagsByName)
	if err != nil {
		return fmt.Errorf("seed tricks: %w", err)
	}
	for _, spec := range seedLists {
		var ids []pgtype.UUID
		for _, name := range spec.tricks {
			if id, ok := tricksByName[name]; ok {
				ids = append(ids, id)
			}
		}
		if err := s.list(ctx, dev.ID, spec.name, spec.description, spec.icon, spec.visibility, ids); err != nil {
			return fmt.Errorf("seed list %q: %w", spec.name, err)
		}
	}

	if err := s.libraryOfJuggling(ctx, system.ID); err != nil {
		return fmt.Errorf("seed Library of Juggling: %w", err)
	}
	if err := s.threeBallSiteswaps(ctx, system.ID); err != nil {
		return fmt.Errorf("seed 3-ball siteswaps: %w", err)
	}

	log.Println("seed complete; log in as:")
	for _, u := range TestUsers {
		log.Printf("  %s / %s", u.Email, u.Password)
	}
	return nil
}

type seeder struct {
	q   *dbgen.Queries
	now pgtype.Timestamptz
}

// user gets or creates an account, making sure a test user's password is
// the documented one (an account first created through dev-login has
// none).
func (s *seeder) user(ctx context.Context, email, password string, system bool) (dbgen.User, error) {
	user, err := s.q.GetUserByEmail(ctx, email)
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
			if err := s.q.SetUserPassword(ctx, dbgen.SetUserPasswordParams{ID: user.ID, PasswordHash: hash}); err != nil {
				return dbgen.User{}, fmt.Errorf("set password: %w", err)
			}
			log.Printf("set password for %s", email)
		}
		return user, nil
	}

	id, err := newUUID()
	if err != nil {
		return dbgen.User{}, err
	}
	user, err = s.q.CreateUser(ctx, dbgen.CreateUserParams{ID: id, Email: email, PasswordHash: hash, IsSystem: system})
	if err != nil {
		return dbgen.User{}, fmt.Errorf("create user: %w", err)
	}
	log.Printf("created user %s", email)
	return user, nil
}

// fixedTags creates the system tags (owner_id NULL), attributed to the
// system account since created_by is NOT NULL.
func (s *seeder) fixedTags(ctx context.Context, system pgtype.UUID) (map[string]dbgen.Tag, error) {
	existing, err := s.q.ListTagsForOwner(ctx, system)
	if err != nil {
		return nil, fmt.Errorf("list existing tags: %w", err)
	}
	result := make(map[string]dbgen.Tag, len(seedFixedTags))
	for _, tag := range existing {
		result[tag.Name] = tag
	}
	for _, name := range seedFixedTags {
		if _, ok := result[name]; ok {
			continue
		}
		id, err := newUUID()
		if err != nil {
			return nil, err
		}
		created, err := s.q.CreateTag(ctx, dbgen.CreateTagParams{
			ID:        id,
			Name:      name,
			IsFixed:   true,
			CreatedAt: s.now,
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

// devTricks seeds the dev user's example tricks and returns their ids by
// name (by siteswap for nameless ones).
func (s *seeder) devTricks(
	ctx context.Context, owner pgtype.UUID, tagsByName map[string]dbgen.Tag,
) (map[string]pgtype.UUID, error) {
	existing, err := s.q.ListTricksByOwner(ctx, owner)
	if err != nil {
		return nil, fmt.Errorf("list existing tricks: %w", err)
	}
	ids := make(map[string]pgtype.UUID, len(existing))
	bySiteswap := make(map[pgtype.UUID]pgtype.UUID, len(existing))
	for _, trick := range existing {
		if trick.Name.Valid {
			ids[trick.Name.String] = trick.ID
		} else if trick.SiteswapID.Valid {
			bySiteswap[trick.SiteswapID] = trick.ID
		}
	}

	for _, spec := range seedTricks {
		key := spec.name
		if key == "" {
			key = spec.notation
		}
		siteswapID, err := service.GetOrCreateSiteswap(ctx, s.q, spec.notation)
		if err != nil {
			return nil, err
		}
		if _, ok := ids[spec.name]; ok && spec.name != "" {
			continue
		}
		if id, ok := bySiteswap[siteswapID]; ok && spec.name == "" {
			ids[key] = id
			continue
		}

		trick, err := s.trick(ctx, owner, spec.name, siteswapID, nil, nil)
		if err != nil {
			return nil, err
		}
		ids[key] = trick.ID
		for _, tagName := range spec.tags {
			tag, ok := tagsByName[tagName]
			if !ok {
				continue
			}
			if _, err := s.q.AddTrickTag(ctx, dbgen.AddTrickTagParams{
				TrickID: trick.ID, TagID: tag.ID, TaggedBy: owner, CreatedAt: s.now,
			}); err != nil {
				return nil, fmt.Errorf("tag trick %q with %q: %w", key, tagName, err)
			}
		}
	}
	return ids, nil
}

func (s *seeder) trick(
	ctx context.Context, owner pgtype.UUID, name string, siteswapID pgtype.UUID, difficulty, numProps *int16,
) (dbgen.Trick, error) {
	id, err := newUUID()
	if err != nil {
		return dbgen.Trick{}, err
	}
	var nameText pgtype.Text
	if name != "" {
		nameText = pgtype.Text{String: name, Valid: true}
	}
	trick, err := s.q.CreateTrick(ctx, dbgen.CreateTrickParams{
		ID:         id,
		OwnerID:    owner,
		Name:       nameText,
		SiteswapID: siteswapID,
		Difficulty: int2(difficulty),
		NumProps:   int2(numProps),
		CreatedAt:  s.now,
		CreatedBy:  owner,
	})
	if err != nil {
		return dbgen.Trick{}, fmt.Errorf("create trick %q: %w", name, err)
	}
	return trick, nil
}

// list gets or creates a list and makes sure it holds tricks, in order.
// Tricks already on it stay put; missing ones are appended.
func (s *seeder) list(
	ctx context.Context, owner pgtype.UUID, name, description, icon string,
	visibility dbgen.ListVisibility, tricks []pgtype.UUID,
) error {
	list, err := s.q.GetTrickListByOwnerName(ctx, dbgen.GetTrickListByOwnerNameParams{UserID: owner, Name: name})
	if errors.Is(err, pgx.ErrNoRows) {
		id, err := newUUID()
		if err != nil {
			return err
		}
		list, err = s.q.CreateTrickList(ctx, dbgen.CreateTrickListParams{
			ID:          id,
			UserID:      owner,
			Name:        name,
			Description: text(description),
			Icon:        text(icon),
			Visibility:  visibility,
			CreatedAt:   s.now,
			CreatedBy:   owner,
		})
		if err != nil {
			return fmt.Errorf("create list: %w", err)
		}
		log.Printf("created list %q", name)
	} else if err != nil {
		return fmt.Errorf("look up list: %w", err)
	}

	items, err := s.q.ListTrickListItems(ctx, list.ID)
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
		if _, err := s.q.AddTrickListItem(ctx, dbgen.AddTrickListItemParams{
			TrickListID: list.ID, TrickID: id, Position: positions[i], CreatedAt: s.now, CreatedBy: owner,
		}); err != nil {
			return fmt.Errorf("add item: %w", err)
		}
	}
	log.Printf("added %d tricks to list %q", len(missing), name)
	return nil
}

// libraryOfJuggling imports data/libraryofjuggling.json as system-owned
// tricks with their links and reference edges, and the built-in list
// holding them. Only factual metadata is imported: the site's
// descriptions are its authors' prose, so each trick links back to its
// page instead.
func (s *seeder) libraryOfJuggling(ctx context.Context, system pgtype.UUID) error {
	var data struct {
		Tricks []lojTrick `json:"tricks"`
	}
	if err := json.Unmarshal(libraryOfJugglingJSON, &data); err != nil {
		return fmt.Errorf("parse data: %w", err)
	}

	ids := make(map[string]pgtype.UUID, len(data.Tricks))
	order := make([]pgtype.UUID, 0, len(data.Tricks))
	created, links, refs := 0, 0, 0
	for _, t := range data.Tricks {
		trick, err := s.q.GetTrickByOwnerName(ctx, dbgen.GetTrickByOwnerNameParams{
			OwnerID: system, Name: pgtype.Text{String: t.Name, Valid: true},
		})
		if errors.Is(err, pgx.ErrNoRows) {
			var siteswapID pgtype.UUID
			if t.Siteswap != nil {
				siteswapID, err = service.GetOrCreateSiteswap(ctx, s.q, *t.Siteswap)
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
			props := t.Props
			trick, err = s.trick(ctx, system, t.Name, siteswapID, t.Difficulty, &props)
			if err != nil {
				return err
			}
			created++
		} else if err != nil {
			return fmt.Errorf("look up trick %q: %w", t.Name, err)
		}
		ids[t.Slug] = trick.ID
		order = append(order, trick.ID)

		existing, err := s.q.ListTrickLinks(ctx, trick.ID)
		if err != nil {
			return fmt.Errorf("list links of %q: %w", t.Name, err)
		}
		want := []dbgen.TrickLink{{Kind: dbgen.LinkKindSource, Url: t.URL, Label: text("Library of Juggling")}}
		if t.GIF != nil {
			want = append(want, dbgen.TrickLink{Kind: dbgen.LinkKindMedia, Url: *t.GIF, Label: text("Animation")})
		}
		for _, tut := range t.Tutorials {
			label := ""
			if tut.Label != nil {
				label = *tut.Label
			}
			want = append(want, dbgen.TrickLink{Kind: dbgen.LinkKindSource, Url: tut.URL, Label: text(label)})
		}
		n, err := s.links(ctx, system, trick.ID, existing, want)
		if err != nil {
			return fmt.Errorf("links of %q: %w", t.Name, err)
		}
		links += n
	}

	// Edges go in once every trick exists.
	for _, t := range data.Tricks {
		from := ids[t.Slug]
		existing, err := s.q.ListReferencesForTrick(ctx, from)
		if err != nil {
			return fmt.Errorf("list references of %q: %w", t.Name, err)
		}
		have := make(map[string]bool, len(existing))
		for _, r := range existing {
			have[string(r.Kind)+r.ToTrickID.String()] = true
		}
		add := func(kind dbgen.RefKind, slug string) error {
			to, ok := ids[slug]
			if !ok || have[string(kind)+to.String()] {
				return nil
			}
			id, err := newUUID()
			if err != nil {
				return err
			}
			if _, err := s.q.CreateTrickReference(ctx, dbgen.CreateTrickReferenceParams{
				ID: id, FromTrickID: from, ToTrickID: to, Kind: kind, CreatedAt: s.now, CreatedBy: system,
			}); err != nil {
				return fmt.Errorf("reference %s -> %s: %w", t.Slug, slug, err)
			}
			have[string(kind)+to.String()] = true
			refs++
			return nil
		}
		if t.VariationOf != nil {
			if err := add(dbgen.RefKindVariation, *t.VariationOf); err != nil {
				return err
			}
		}
		for _, slug := range t.Prerequisites {
			if err := add(dbgen.RefKindPrerequisite, slug); err != nil {
				return err
			}
		}
		for _, slug := range t.Related {
			if err := add(dbgen.RefKindRelated, slug); err != nil {
				return err
			}
		}
	}
	if created+links+refs > 0 {
		log.Printf("Library of Juggling: created %d tricks, %d links, %d references", created, links, refs)
	}

	return s.list(ctx, system, "Library of Juggling",
		"Tricks from libraryofjuggling.com, with links to each trick's tutorial and animation.",
		"BookOpen", dbgen.ListVisibilityPublic, order)
}

// links adds the links in want that trickID doesn't have yet.
func (s *seeder) links(ctx context.Context, owner, trickID pgtype.UUID, existing, want []dbgen.TrickLink) (int, error) {
	have := make(map[string]bool, len(existing))
	for _, l := range existing {
		have[string(l.Kind)+l.Url] = true
	}
	added := 0
	for _, l := range want {
		if have[string(l.Kind)+l.Url] {
			continue
		}
		id, err := newUUID()
		if err != nil {
			return added, err
		}
		if _, err := s.q.CreateTrickLink(ctx, dbgen.CreateTrickLinkParams{
			ID: id, TrickID: trickID, Kind: l.Kind, Url: l.Url, Label: l.Label, CreatedAt: s.now, CreatedBy: owner,
		}); err != nil {
			return added, err
		}
		have[string(l.Kind)+l.Url] = true
		added++
	}
	return added, nil
}

// threeBallSiteswaps seeds the "3-ball siteswaps" built-in list: one
// nameless, siteswap-only trick per pattern.
func (s *seeder) threeBallSiteswaps(ctx context.Context, system pgtype.UUID) error {
	existing, err := s.q.ListTricksByOwner(ctx, system)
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
		siteswapID, err := service.GetOrCreateSiteswap(ctx, s.q, notation)
		if err != nil {
			return err
		}
		id, ok := nameless[siteswapID]
		if !ok {
			trick, err := s.trick(ctx, system, "", siteswapID, nil, &props)
			if err != nil {
				return err
			}
			id = trick.ID
		}
		order = append(order, id)
	}
	return s.list(ctx, system, "3-ball siteswaps",
		"The common vanilla siteswaps for three balls, from the cascade up.",
		"NumberThree", dbgen.ListVisibilityPublic, order)
}

func newUUID() (pgtype.UUID, error) {
	id, err := uuid.NewV7()
	if err != nil {
		return pgtype.UUID{}, fmt.Errorf("generate id: %w", err)
	}
	return pgtype.UUID{Bytes: id, Valid: true}, nil
}

func text(s string) pgtype.Text {
	return pgtype.Text{String: s, Valid: s != ""}
}

func int2(i *int16) pgtype.Int2 {
	if i == nil {
		return pgtype.Int2{}
	}
	return pgtype.Int2{Int16: *i, Valid: true}
}
