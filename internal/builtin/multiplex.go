package builtin

import (
	"context"
	_ "embed"
	"encoding/json"
	"fmt"
	"slices"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5/pgtype"
)

// MultiplexList names the built-in list of multiplex patterns.
const MultiplexList = "Multiplex patterns"

const multiplexDescription = "Patterns where one hand throws several props at once, from three balls up. " +
	"Collected from the Library of Juggling and Juggle Wiki: https://juggle.fandom.com/wiki/Multiplex"

const juggleWiki = "https://juggle.fandom.com/wiki/"

// multiplexPattern is one entry of the list: a Library of Juggling trick by
// its slug, or a siteswap from an article of Juggle Wiki, with the pattern's
// name where the wiki has one for it or it doubles a pattern that has one
// (a duplex shower), and the Library of Juggling trick it moves like, whose
// animation it gets.
type multiplexPattern struct {
	Slug     string `json:"slug"`
	Siteswap string `json:"siteswap"`
	Name     string `json:"name"`
	Article  string `json:"article"`
	Like     string `json:"like"`
}

// multiplexJSON is the list in order: the siteswaps, then the Library of
// Juggling's tricks, whose hand movements are the least certain, each by
// number of props. Left out are the shuffles that only write a hold as a
// multiplex (2T[32T]32), and the wiki's second notations for a pattern that is
// already here.
//
//go:embed data/multiplex.json
var multiplexJSON []byte

func parseMultiplex() ([]multiplexPattern, error) {
	var patterns []multiplexPattern
	if err := json.Unmarshal(multiplexJSON, &patterns); err != nil {
		return nil, fmt.Errorf("parse data: %w", err)
	}
	return patterns, nil
}

// multiplex seeds the multiplex patterns as community tricks, and the list
// holding them. A pattern the catalog already has keeps its trick; one
// without a name gets the wiki's.
func (s *Seeder) multiplex(ctx context.Context, owner, library, community pgtype.UUID) error {
	patterns, err := parseMultiplex()
	if err != nil {
		return err
	}
	var loj struct {
		Tricks []lojTrick `json:"tricks"`
	}
	if err := json.Unmarshal(libraryOfJugglingJSON, &loj); err != nil {
		return fmt.Errorf("parse Library of Juggling: %w", err)
	}
	animations, err := parseLojAnimations()
	if err != nil {
		return err
	}
	bySlug := make(map[string]lojTrick, len(loj.Tricks))
	for _, t := range loj.Tricks {
		bySlug[t.Slug] = t
	}
	ids := make([]pgtype.UUID, 0, len(patterns))
	// A trick that a community one kept private isn't for a public list.
	list := func(trick dbgen.Trick) {
		if trick.Visibility == dbgen.TrickVisibilityPublic {
			ids = append(ids, trick.ID)
		}
	}
	for _, p := range patterns {
		if p.Slug != "" {
			t, ok := bySlug[p.Slug]
			if !ok || t.Siteswap == nil {
				return fmt.Errorf("%s: no such trick with a siteswap", p.Slug)
			}
			// By its source: two of these can share a siteswap.
			trick, err := s.Q.GetBuiltinTrickForSeed(ctx, dbgen.GetBuiltinTrickForSeedParams{
				OwnerID: library, Community: community, Name: t.Name, SourceUrl: t.URL,
			})
			if err == nil {
				trick, err = s.promoted(ctx, community, trick.ID)
			}
			if err != nil {
				return fmt.Errorf("%s: %w", p.Slug, err)
			}
			list(trick)
			continue
		}
		trick, err := s.wikiTrick(ctx, p, library, community)
		if err != nil {
			return fmt.Errorf("%s: %w", p.Siteswap, err)
		}
		// A user's publication is theirs to animate.
		if p.Like != "" && !trick.PublishedAt.Valid {
			like, ok := animations[p.Like]
			if !ok {
				return fmt.Errorf("%s: no animation of %s", p.Siteswap, p.Like)
			}
			if err := s.animation(ctx, trick, like); err != nil {
				return fmt.Errorf("animation of %s: %w", p.Siteswap, err)
			}
		}
		list(trick)
	}
	return s.List(ctx, owner, MultiplexList, multiplexDescription, "Multiplex", dbgen.ListVisibilityPublic, "", ids)
}

// wikiTrick finds or makes the community trick of a pattern from Juggle
// Wiki, named and linked to its article.
func (s *Seeder) wikiTrick(ctx context.Context, p multiplexPattern, library, community pgtype.UUID) (dbgen.Trick, error) {
	siteswapID, err := service.GetOrCreateSiteswap(ctx, s.Q, p.Siteswap)
	if err != nil {
		return dbgen.Trick{}, err
	}
	saved, err := s.Q.GetSiteswap(ctx, siteswapID)
	if err != nil {
		return dbgen.Trick{}, err
	}
	// Names are unique in the catalog. If another trick has this one, the
	// pattern goes without.
	name := p.Name
	holding, err := s.Q.ListTricksHoldingName(ctx, dbgen.ListTricksHoldingNameParams{
		Name: name, NumProps: int16(saved.NumProps), Community: community,
	})
	if err != nil {
		return dbgen.Trick{}, fmt.Errorf("who is called %q: %w", name, err)
	}
	if len(holding) > 0 && !slices.ContainsFunc(holding, func(t dbgen.Trick) bool {
		return t.SiteswapID == siteswapID && t.Visibility == dbgen.TrickVisibilityPublic && !t.Prop.Valid
	}) {
		name = ""
	}
	trick, err := s.communityTrickFor(ctx, recordsEntry{Siteswap: p.Siteswap, Name: name, Props: int16(saved.NumProps)}, nil, library, community)
	if err != nil {
		return dbgen.Trick{}, err
	}
	if name != "" && !trick.Name.Valid {
		if err := s.Q.NameBuiltinTrick(ctx, dbgen.NameBuiltinTrickParams{ID: trick.ID, Name: Text(name)}); err != nil {
			return dbgen.Trick{}, fmt.Errorf("name: %w", err)
		}
	}
	existing, err := s.Q.ListTrickLinks(ctx, trick.ID)
	if err != nil {
		return dbgen.Trick{}, fmt.Errorf("links: %w", err)
	}
	if _, err := s.links(ctx, community, trick.ID, existing, []dbgen.TrickLink{
		{Kind: dbgen.LinkKindSource, Url: juggleWiki + p.Article, Label: Text("Juggle Wiki")},
	}); err != nil {
		return dbgen.Trick{}, fmt.Errorf("link: %w", err)
	}
	return trick, nil
}
