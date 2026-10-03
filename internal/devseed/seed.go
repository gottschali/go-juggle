// Package devseed populates a dev database with example users, siteswaps,
// tags, and tricks — enough to poke at the trick library UI/API without
// clicking through dev-login and data entry by hand every time. Safe to
// run repeatedly: every insert first checks whether its row already
// exists.
package devseed

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log"
	"time"

	"github.com/gottschali/go-juggle/internal/db"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/pkg/siteswap"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	// Registers the "pgx" database/sql driver Run migrates through.
	_ "github.com/jackc/pgx/v5/stdlib"
)

// devUserEmail is the account cmd/server's dev-login flow logs into by
// default; seeding data under it means an ordinary DEV_LOGIN_ENABLED
// session sees this data with no extra setup.
const devUserEmail = "dev@example.com"

// seedSiteswaps is a small, well-known assortment: an async cascade, some
// excited patterns, and a multiplex/sync pattern each, so the seeded
// tricks can showcase every is_* flag on the siteswaps table.
var seedSiteswaps = []string{"3", "441", "531", "97531", "534", "[33]33"}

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

// seedTricks is (name, siteswap notation or "" for none, tag names to
// apply). A name and a siteswap link aren't mutually exclusive; leaving
// tags empty is fine too.
var seedTricks = []struct {
	name     string
	notation string
	tags     []string
}{
	{name: "3 ball cascade", notation: "3", tags: []string{tagWarmup}},
	{name: "441 shower", notation: "441", tags: []string{tagTechnical}},
	{name: "", notation: "531", tags: []string{tagTechnical}},
	{name: "Backcrosses", notation: "", tags: []string{tagTechnical}},
	{name: "Two-count passing", notation: "", tags: []string{tagPassing}},
	{name: "Box (multiplex)", notation: "[33]33", tags: []string{tagMultiplex}},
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

	q := dbgen.New(pool)

	user, err := getOrCreateUser(ctx, q, devUserEmail)
	if err != nil {
		return fmt.Errorf("seed user: %w", err)
	}
	log.Printf("user: %s (%s)", user.Email, user.ID.String())

	siteswapsByNotation, err := getOrCreateSiteswaps(ctx, q, seedSiteswaps)
	if err != nil {
		return fmt.Errorf("seed siteswaps: %w", err)
	}

	tagsByName, err := getOrCreateFixedTags(ctx, q, user.ID, seedFixedTags)
	if err != nil {
		return fmt.Errorf("seed tags: %w", err)
	}

	if err := seedTrickRows(ctx, q, user.ID, siteswapsByNotation, tagsByName); err != nil {
		return fmt.Errorf("seed tricks: %w", err)
	}

	log.Println("seed complete")
	return nil
}

func newUUID() (pgtype.UUID, error) {
	id, err := uuid.NewV7()
	if err != nil {
		return pgtype.UUID{}, fmt.Errorf("generate id: %w", err)
	}
	return pgtype.UUID{Bytes: id, Valid: true}, nil
}

func getOrCreateUser(ctx context.Context, q *dbgen.Queries, email string) (dbgen.User, error) {
	user, err := q.GetUserByEmail(ctx, email)
	if err == nil {
		return user, nil
	}
	if !pgxNoRows(err) {
		return dbgen.User{}, fmt.Errorf("look up user: %w", err)
	}

	id, err := newUUID()
	if err != nil {
		return dbgen.User{}, err
	}
	user, err = q.CreateUser(ctx, dbgen.CreateUserParams{ID: id, Email: email})
	if err != nil {
		return dbgen.User{}, fmt.Errorf("create user: %w", err)
	}
	log.Printf("created user %s", email)
	return user, nil
}

func getOrCreateSiteswaps(
	ctx context.Context, q *dbgen.Queries, notations []string,
) (map[string]dbgen.Siteswap, error) {
	result := make(map[string]dbgen.Siteswap, len(notations))
	for _, notation := range notations {
		existing, err := q.GetSiteswapByNotation(ctx, notation)
		if err == nil {
			result[notation] = existing
			continue
		}
		if !pgxNoRows(err) {
			return nil, fmt.Errorf("look up siteswap %q: %w", notation, err)
		}

		info, err := siteswap.New(notation)
		if err != nil {
			log.Printf("skipping siteswap %q: %v", notation, err)
			continue
		}
		id, err := newUUID()
		if err != nil {
			return nil, err
		}
		created, err := q.CreateSiteswap(ctx, dbgen.CreateSiteswapParams{
			ID:          id,
			Notation:    notation,
			NumProps:    int32(info.Props),
			Period:      int32(info.Period),
			MaxThrow:    int32(info.MaxHeight),
			IsExcited:   info.IsExcited,
			IsPrime:     info.IsPrime,
			IsMultiplex: info.Flags.Multiplex,
			IsSync:      info.Flags.Sync,
		})
		if err != nil {
			return nil, fmt.Errorf("create siteswap %q: %w", notation, err)
		}
		log.Printf("created siteswap %s", notation)
		result[notation] = created
	}
	return result, nil
}

// getOrCreateFixedTags creates system tags (owner_id NULL), attributing
// them to owner as created_by/updated_by since a fixed tag still needs
// some user to satisfy those NOT NULL columns.
func getOrCreateFixedTags(
	ctx context.Context, q *dbgen.Queries, owner pgtype.UUID, names []string,
) (map[string]dbgen.Tag, error) {
	existing, err := q.ListTagsForOwner(ctx, owner)
	if err != nil {
		return nil, fmt.Errorf("list existing tags: %w", err)
	}
	result := make(map[string]dbgen.Tag, len(names))
	for _, tag := range existing {
		result[tag.Name] = tag
	}

	for _, name := range names {
		if _, ok := result[name]; ok {
			continue
		}
		id, err := newUUID()
		if err != nil {
			return nil, err
		}
		created, err := q.CreateTag(ctx, dbgen.CreateTagParams{
			ID:        id,
			OwnerID:   pgtype.UUID{},
			Name:      name,
			IsFixed:   true,
			CreatedAt: pgtype.Timestamptz{Time: time.Now(), Valid: true},
			CreatedBy: owner,
		})
		if err != nil {
			return nil, fmt.Errorf("create tag %q: %w", name, err)
		}
		log.Printf("created fixed tag %s", name)
		result[name] = created
	}
	return result, nil
}

func seedTrickRows(
	ctx context.Context, q *dbgen.Queries, owner pgtype.UUID,
	siteswapsByNotation map[string]dbgen.Siteswap, tagsByName map[string]dbgen.Tag,
) error {
	existing, err := q.ListTricksByOwner(ctx, owner)
	if err != nil {
		return fmt.Errorf("list existing tricks: %w", err)
	}
	haveName := make(map[string]bool, len(existing))
	haveSiteswap := make(map[pgtype.UUID]bool, len(existing))
	for _, trick := range existing {
		if trick.Name.Valid {
			haveName[trick.Name.String] = true
		}
		if trick.SiteswapID.Valid {
			haveSiteswap[trick.SiteswapID] = true
		}
	}

	for _, spec := range seedTricks {
		var siteswapID pgtype.UUID
		if spec.notation != "" {
			ss, ok := siteswapsByNotation[spec.notation]
			if !ok {
				log.Printf("skipping trick %q: siteswap %q wasn't seeded", spec.name, spec.notation)
				continue
			}
			siteswapID = ss.ID
		}

		switch {
		case spec.name != "" && haveName[spec.name]:
			continue
		case spec.name == "" && siteswapID.Valid && haveSiteswap[siteswapID]:
			continue
		}

		id, err := newUUID()
		if err != nil {
			return err
		}
		var name pgtype.Text
		if spec.name != "" {
			name = pgtype.Text{String: spec.name, Valid: true}
		}
		now := pgtype.Timestamptz{Time: time.Now(), Valid: true}
		trick, err := q.CreateTrick(ctx, dbgen.CreateTrickParams{
			ID:         id,
			OwnerID:    owner,
			Name:       name,
			SiteswapID: siteswapID,
			CreatedAt:  now,
			CreatedBy:  owner,
		})
		if err != nil {
			return fmt.Errorf("create trick %q: %w", spec.name, err)
		}
		log.Printf("created trick %q (siteswap %q)", spec.name, spec.notation)

		for _, tagName := range spec.tags {
			tag, ok := tagsByName[tagName]
			if !ok {
				log.Printf("skipping tag %q on trick %q: not seeded", tagName, spec.name)
				continue
			}
			if _, err := q.AddTrickTag(ctx, dbgen.AddTrickTagParams{
				TrickID:   trick.ID,
				TagID:     tag.ID,
				TaggedBy:  owner,
				CreatedAt: now,
			}); err != nil {
				return fmt.Errorf("tag trick %q with %q: %w", spec.name, tagName, err)
			}
		}
	}
	return nil
}

func pgxNoRows(err error) bool {
	return errors.Is(err, pgx.ErrNoRows)
}
