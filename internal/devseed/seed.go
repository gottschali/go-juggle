// Package devseed populates a dev database with test users and example
// tags, tricks, and lists, on top of the built-in data every deployment
// gets (internal/builtin) — enough to poke at the trick library UI/API
// without data entry by hand every time. Safe to run repeatedly: every
// insert first checks whether its row already exists.
package devseed

import (
	"context"
	"database/sql"
	"fmt"
	"log"

	"github.com/gottschali/go-juggle/internal/builtin"
	"github.com/gottschali/go-juggle/internal/db"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"

	"github.com/jackc/pgx/v5/pgtype"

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

// Run migrates the database at dsn, loads the built-in data, then seeds
// the dev data.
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

	q := dbgen.New(pool)
	if err := builtin.Seed(ctx, pool, q); err != nil {
		return err
	}
	s := &seeder{builtin.NewSeeder(q)}

	system, err := s.User(ctx, builtin.SystemEmail, "", true)
	if err != nil {
		return fmt.Errorf("seed system account: %w", err)
	}
	var users []dbgen.User
	for _, u := range TestUsers {
		user, err := s.User(ctx, u.Email, u.Password, false)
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
		if err := s.List(ctx, dev.ID, spec.name, spec.description, spec.icon, spec.visibility, ids); err != nil {
			return fmt.Errorf("seed list %q: %w", spec.name, err)
		}
	}

	log.Println("seed complete; log in as:")
	for _, u := range TestUsers {
		log.Printf("  %s / %s", u.Email, u.Password)
	}
	return nil
}

type seeder struct {
	*builtin.Seeder
}

// fixedTags creates the system tags (owner_id NULL), attributed to the
// system account since created_by is NOT NULL.
func (s *seeder) fixedTags(ctx context.Context, system pgtype.UUID) (map[string]dbgen.Tag, error) {
	existing, err := s.Q.ListTagsForOwner(ctx, system)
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
		id, err := builtin.NewUUID()
		if err != nil {
			return nil, err
		}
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

// devTricks seeds the dev user's example tricks and returns their ids by
// name (by siteswap for nameless ones).
func (s *seeder) devTricks(
	ctx context.Context, owner pgtype.UUID, tagsByName map[string]dbgen.Tag,
) (map[string]pgtype.UUID, error) {
	existing, err := s.Q.ListTricksByOwner(ctx, owner)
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
		siteswapID, err := service.GetOrCreateSiteswap(ctx, s.Q, spec.notation)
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

		trick, err := s.Trick(ctx, owner, spec.name, siteswapID, nil, nil)
		if err != nil {
			return nil, err
		}
		ids[key] = trick.ID
		for _, tagName := range spec.tags {
			tag, ok := tagsByName[tagName]
			if !ok {
				continue
			}
			if _, err := s.Q.AddTrickTag(ctx, dbgen.AddTrickTagParams{
				TrickID: trick.ID, TagID: tag.ID, TaggedBy: owner, CreatedAt: s.Now,
			}); err != nil {
				return nil, fmt.Errorf("tag trick %q with %q: %w", key, tagName, err)
			}
		}
	}
	return ids, nil
}
