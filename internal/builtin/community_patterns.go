package builtin

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"maps"
	"slices"
	"strings"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/gottschali/go-juggle/pkg/siteswap"
	"github.com/jackc/pgx/v5/pgtype"
)

const (
	communityMinProps  = 2
	communityMaxProps  = 5
	communityMaxHeight = 7
	communityMaxPeriod = 4
)

// seedCommunityPatterns adds one plain entry per prime vanilla pattern not
// already represented in the catalog. Known patterns on the built-in list
// keep their existing trick IDs and practice history.
func (s *Seeder) seedCommunityPatterns(ctx context.Context, system pgtype.UUID) error {
	candidates := make(map[string]int16)
	for props := communityMinProps; props <= communityMaxProps; props++ {
		generator := siteswap.NewGenerator(props, 1, communityMaxHeight).
			WithPeriodRange(1, communityMaxPeriod).
			WithPatternFunc(func(pattern *siteswap.VanillaSiteswap) bool {
				facts := pattern.Dump()
				if facts.IsPrime {
					candidates[facts.Normalized] = int16(props)
				}
				return ctx.Err() == nil
			})
		if _, err := generator.Generate(); err != nil {
			return fmt.Errorf("generate prime patterns: %w", err)
		}
		if err := ctx.Err(); err != nil {
			return err
		}
	}
	if len(candidates) == 0 {
		return nil
	}

	notations := slices.Sorted(maps.Keys(candidates))
	public, err := s.Q.ListPublicTricksForPatterns(ctx, notations)
	if err != nil {
		return fmt.Errorf("read existing community patterns: %w", err)
	}
	// A variation juggled to the same siteswap ("441 Mills Mess") does not
	// stand for the plain pattern; an unnamed trick or the plain one's name does.
	plain, err := plainPatternNames()
	if err != nil {
		return err
	}
	for _, row := range public {
		if !row.Trick.Name.Valid || plain[row.Notation][strings.ToLower(row.Trick.Name.String)] {
			delete(candidates, row.Notation)
		}
	}
	if len(candidates) == 0 {
		return nil
	}

	owned, err := s.Q.ListTricksByOwner(ctx, system)
	if err != nil {
		return fmt.Errorf("read existing built-in tricks: %w", err)
	}
	nameless := make(map[pgtype.UUID]pgtype.UUID)
	for _, trick := range owned {
		if !trick.Name.Valid && trick.SiteswapID.Valid && trick.Visibility == dbgen.TrickVisibilityPrivate {
			nameless[trick.SiteswapID] = trick.ID
		}
	}
	for _, notation := range slices.Sorted(maps.Keys(candidates)) {
		siteswapID, err := service.GetOrCreateSiteswap(ctx, s.Q, notation)
		if err != nil {
			return err
		}
		id, exists := nameless[siteswapID]
		if !exists {
			props := candidates[notation]
			trick, err := s.Trick(ctx, system, "", siteswapID, nil, &props)
			if err != nil {
				return err
			}
			id = trick.ID
		}
		if err := s.promoteCommunityTrick(ctx, system, id, ""); err != nil {
			return fmt.Errorf("publish %s: %w", notation, err)
		}
	}
	log.Printf("seeded %d community siteswaps", len(candidates))
	return nil
}

// plainPatternNames are, by canonical notation, the lowercased names a
// trick juggling just that pattern goes by in the built-in data: the plain
// Library of Juggling tricks and Juggling Records' named patterns.
func plainPatternNames() (map[string]map[string]bool, error) {
	names := make(map[string]map[string]bool)
	add := func(notation, name string) {
		if name == "" {
			return
		}
		key := service.CanonicalNotation(notation)
		if names[key] == nil {
			names[key] = make(map[string]bool)
		}
		names[key][strings.ToLower(name)] = true
	}
	var loj struct {
		Tricks []lojTrick `json:"tricks"`
	}
	if err := json.Unmarshal(libraryOfJugglingJSON, &loj); err != nil {
		return nil, fmt.Errorf("parse Library of Juggling: %w", err)
	}
	for _, t := range loj.Tricks {
		for notation, slug := range plainLibraryTricks {
			if t.Slug == slug {
				add(notation, t.Name)
			}
		}
	}
	var records []recordsEntry
	if err := json.Unmarshal(jugglingRecordsJSON, &records); err != nil {
		return nil, fmt.Errorf("parse Juggling Records: %w", err)
	}
	for _, e := range records {
		if e.Variant != "" {
			continue // Cascade in doubles is not the plain 3
		}
		add(e.Siteswap, e.Name)
	}
	return names, nil
}

func (s *Seeder) promoteCommunityTrick(ctx context.Context, system, id pgtype.UUID, description string) error {
	promoted, err := s.Q.PromoteBuiltinCommunityTrick(ctx, dbgen.PromoteBuiltinCommunityTrickParams{
		ID: id, Community: system, Description: description,
	})
	if err != nil {
		return err
	}
	if promoted > 0 {
		return s.Q.RememberPublishedTrickUse(ctx, dbgen.RememberPublishedTrickUseParams{
			TrickID: id, Community: system,
		})
	}
	return nil
}
