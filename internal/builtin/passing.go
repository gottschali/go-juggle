package builtin

import (
	"bufio"
	"bytes"
	"context"
	_ "embed"
	"fmt"
	"strings"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/gottschali/go-juggle/pkg/siteswap"
	"github.com/jackc/pgx/v5/pgtype"
)

// PassingList names the built-in list of passing patterns written as
// juggler rows.
const PassingList = "Passing patterns"

const passingDescription = "Club passing patterns for jugglers throwing together, written as juggler rows: " +
	"a line per juggler, A first, and after a pass the letter of the juggler who catches it."

// One pattern per line: its juggler rows, then its names, separated by
// semicolons.
//
//go:embed data/passing-patterns.txt
var passingTXT []byte

// parsePassing reads the list, checking every pattern is valid.
func parsePassing(data []byte) ([]clubTrick, error) {
	var patterns []clubTrick
	sc := bufio.NewScanner(bytes.NewReader(data))
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		fields := strings.Split(line, ";")
		if len(fields) < 2 {
			return nil, fmt.Errorf("%q: no name", line)
		}
		s, err := siteswap.New(fields[0])
		if err != nil {
			return nil, fmt.Errorf("%q: %w", line, err)
		}
		if !s.Valid {
			return nil, fmt.Errorf("%q: %s", line, s.Error)
		}
		p := clubTrick{siteswap: s.Normalized}
		for _, name := range fields[1:] {
			p.names = append(p.names, strings.TrimSpace(name))
		}
		patterns = append(patterns, p)
	}
	return patterns, sc.Err()
}

// clubTrick is a pattern seeded as a named trick on clubs.
type clubTrick struct {
	siteswap string // canonical
	names    []string
}

// clubTricks seeds patterns as private tricks of owner, each named by its
// first name and described by the others, with clubs as the props, and
// returns their ids in order. A trick already there is kept.
func (s *Seeder) clubTricks(ctx context.Context, owner pgtype.UUID, patterns []clubTrick) ([]pgtype.UUID, error) {
	existing, err := s.Q.ListTricksByOwner(ctx, owner)
	if err != nil {
		return nil, fmt.Errorf("list tricks: %w", err)
	}
	type key struct {
		siteswap pgtype.UUID
		name     string
	}
	have := make(map[key]dbgen.Trick, len(existing))
	for _, t := range existing {
		if t.Name.Valid && t.SiteswapID.Valid {
			have[key{t.SiteswapID, t.Name.String}] = t
		}
	}
	club := "club"
	ids := make([]pgtype.UUID, 0, len(patterns))
	for _, p := range patterns {
		siteswapID, err := service.GetOrCreateSiteswap(ctx, s.Q, p.siteswap)
		if err != nil {
			return nil, err
		}
		trick, ok := have[key{siteswapID, p.names[0]}]
		if !ok {
			saved, err := s.Q.GetSiteswap(ctx, siteswapID)
			if err != nil {
				return nil, err
			}
			props := int16(saved.NumProps)
			if trick, err = s.Trick(ctx, owner, p.names[0], siteswapID, nil, &props); err != nil {
				return nil, err
			}
		}
		var description string
		if len(p.names) > 1 {
			description = "Also called " + strings.Join(p.names[1:], ", ") + "."
		}
		if trick.Description.String != description {
			if err := s.Q.SetBuiltinTrickDescription(ctx, dbgen.SetBuiltinTrickDescriptionParams{
				ID: trick.ID, Description: Text(description),
			}); err != nil {
				return nil, fmt.Errorf("description of %q: %w", p.names[0], err)
			}
		}
		if err := s.animation(ctx, trick, service.TrickAnimation{Prop: &club}); err != nil {
			return nil, fmt.Errorf("animation of %q: %w", p.names[0], err)
		}
		if trick.Prop.PropKind != dbgen.PropKindClubs {
			if err := s.Q.SetBuiltinTrickProp(ctx, dbgen.SetBuiltinTrickPropParams{
				ID: trick.ID, Prop: dbgen.NullPropKind{PropKind: dbgen.PropKindClubs, Valid: true},
			}); err != nil {
				return nil, fmt.Errorf("prop of %q: %w", p.names[0], err)
			}
		}
		ids = append(ids, trick.ID)
	}
	return ids, nil
}

// passing seeds the passing patterns as club tricks of owner, related to
// their four-handed cousins, whose tricks fourHanded seeded (by canonical
// siteswap), and the list holding them.
func (s *Seeder) passing(ctx context.Context, owner pgtype.UUID, fourHanded map[string]pgtype.UUID) error {
	patterns, err := parsePassing(passingTXT)
	if err != nil {
		return fmt.Errorf("parse data: %w", err)
	}
	order, err := s.clubTricks(ctx, owner, patterns)
	if err != nil {
		return err
	}
	ids := map[string]pgtype.UUID{}
	var edges []fourHandedEdge
	for i, p := range patterns {
		written, ok := fourHandedCousins[p.names[0]]
		if !ok {
			continue
		}
		cousin := service.CanonicalNotation(written)
		if !fourHanded[cousin].Valid {
			return fmt.Errorf("%s: no four-handed %s", p.names[0], written)
		}
		ids[p.siteswap], ids[cousin] = order[i], fourHanded[cousin]
		edges = append(edges, fourHandedEdge{from: p.siteswap, to: cousin, kind: dbgen.RefKindRelated})
	}
	if err := s.references(ctx, owner, ids, edges); err != nil {
		return err
	}
	return s.List(ctx, owner, PassingList, passingDescription, "UsersThree",
		dbgen.ListVisibilityPublic, "", order)
}

// fourHandedCousins pairs a passing pattern, by its first name, with the
// named four-handed siteswap passers call the same, as the four-handed list
// writes it: the same count juggled in turn rather than together, which
// takes another number of clubs, so a pattern of its own.
var fourHandedCousins = map[string]string{
	"1-count":        "7",   // 7 club one count
	"3-count":        "966", // 7 club three count
	"Pass pass self": "996", // 8 club pps
}
