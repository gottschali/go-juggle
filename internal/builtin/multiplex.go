package builtin

import (
	"context"
	_ "embed"
	"encoding/json"
	"fmt"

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
// name where the wiki has one for it.
type multiplexPattern struct {
	Slug     string `json:"slug"`
	Siteswap string `json:"siteswap"`
	Name     string `json:"name"`
	Article  string `json:"article"`
}

// multiplexJSON is the list in order, by number of props. Left out are the
// shuffles that only write a hold as a multiplex (2T[32T]32), and the wiki's
// second notations for a pattern that is already here.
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
	bySlug := make(map[string]lojTrick, len(loj.Tricks))
	for _, t := range loj.Tricks {
		bySlug[t.Slug] = t
	}
	ids := make([]pgtype.UUID, 0, len(patterns))
	for _, p := range patterns {
		if p.Slug != "" {
			t, ok := bySlug[p.Slug]
			if !ok || t.Siteswap == nil {
				return fmt.Errorf("%s: no such trick with a siteswap", p.Slug)
			}
			trick, err := s.communityTrickFor(ctx, recordsEntry{Siteswap: *t.Siteswap, Name: t.Name, Props: t.Props}, &t, library, community)
			if err != nil {
				return fmt.Errorf("%s: %w", p.Slug, err)
			}
			ids = append(ids, trick.ID)
			continue
		}
		trick, err := s.wikiTrick(ctx, p, library, community)
		if err != nil {
			return fmt.Errorf("%s: %w", p.Siteswap, err)
		}
		ids = append(ids, trick.ID)
	}
	return s.List(ctx, owner, MultiplexList, multiplexDescription, "Sparkle", dbgen.ListVisibilityPublic, "", ids)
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
	trick, err := s.communityTrickFor(ctx, recordsEntry{Siteswap: p.Siteswap, Name: p.Name, Props: int16(saved.NumProps)}, nil, library, community)
	if err != nil {
		return dbgen.Trick{}, err
	}
	if p.Name != "" && !trick.Name.Valid {
		if err := s.Q.NameBuiltinTrick(ctx, dbgen.NameBuiltinTrickParams{ID: trick.ID, Name: Text(p.Name)}); err != nil {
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
