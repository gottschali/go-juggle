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

// passingPattern is one pattern of the list.
type passingPattern struct {
	siteswap string // canonical, as the app stores it
	names    []string
}

// parsePassing reads the list, checking every pattern is valid.
func parsePassing(data []byte) ([]passingPattern, error) {
	var patterns []passingPattern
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
		p := passingPattern{siteswap: s.Normalized}
		for _, name := range fields[1:] {
			p.names = append(p.names, strings.TrimSpace(name))
		}
		patterns = append(patterns, p)
	}
	return patterns, sc.Err()
}

// passing seeds the passing patterns as private tricks of owner, each named
// by its first name, with clubs as the props, and the list holding them.
func (s *Seeder) passing(ctx context.Context, owner pgtype.UUID) error {
	patterns, err := parsePassing(passingTXT)
	if err != nil {
		return fmt.Errorf("parse data: %w", err)
	}
	existing, err := s.Q.ListTricksByOwner(ctx, owner)
	if err != nil {
		return fmt.Errorf("list tricks: %w", err)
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
	order := make([]pgtype.UUID, 0, len(patterns))
	for _, p := range patterns {
		siteswapID, err := service.GetOrCreateSiteswap(ctx, s.Q, p.siteswap)
		if err != nil {
			return err
		}
		trick, ok := have[key{siteswapID, p.names[0]}]
		if !ok {
			saved, err := s.Q.GetSiteswap(ctx, siteswapID)
			if err != nil {
				return err
			}
			props := int16(saved.NumProps)
			if trick, err = s.Trick(ctx, owner, p.names[0], siteswapID, nil, &props); err != nil {
				return err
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
				return fmt.Errorf("description of %q: %w", p.names[0], err)
			}
		}
		if err := s.animation(ctx, trick, service.TrickAnimation{Prop: &club}); err != nil {
			return fmt.Errorf("animation of %q: %w", p.names[0], err)
		}
		order = append(order, trick.ID)
	}
	return s.List(ctx, owner, PassingList, passingDescription, "UsersThree",
		dbgen.ListVisibilityPublic, order)
}
