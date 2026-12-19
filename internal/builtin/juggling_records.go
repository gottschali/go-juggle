package builtin

import (
	"cmp"
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// PopularRecordsList names Juggling Records' built-in list.
const PopularRecordsList = "Popular on Juggling Records"

const popularRecordsSize = 50

// Written by `go run ./cmd/recordsync -seed`.
//
//go:embed data/jugglingrecords.json
var jugglingRecordsJSON []byte

type recordsEntry struct {
	Siteswap string `json:"siteswap"`
	// Prop is the list the entry is from, empty for balls. A trick serves
	// every prop (doc/adr/0014), so only ball entries make tricks; the club
	// and ring entries bring their records, through recordsync import.
	Prop       string  `json:"prop"`
	Props      int16   `json:"props"`
	Name       string  `json:"name"`
	Jugglers   int32   `json:"jugglers"`
	Difficulty *int16  `json:"difficulty"`
	Rating     float64 `json:"rating"`
	URL        string  `json:"url"`
}

// plainLibraryTricks are the Library of Juggling tricks that are a siteswap
// juggled plainly. A siteswap alone can't tell: it also writes 3 for
// Backcrosses and Boston Mess.
var plainLibraryTricks = map[string]string{
	"3":        "3balltricks/Cascade",
	"51":       "3balltricks/Shower",
	"423":      "3balltricks/423",
	"531":      "3balltricks/531",
	"4":        "4balltricks/Fountain",
	"71":       "4balltricks/FourBallShower",
	"534":      "4balltricks/534",
	"552":      "4balltricks/552",
	"5551":     "4balltricks/5551",
	"55550":    "4balltricks/55550",
	"(4,4)":    "4balltricks/SynchFountain",
	"(4x,4x)":  "4balltricks/Wimpy",
	"(6x,2x)*": "4balltricks/SprungCascade",
	"5":        "5balltricks/FiveBallCascade",
	"91":       "5balltricks/FiveBallShower",
	"6":        "6balltricks/SixBallFountain",
}

// jugglingRecords makes sure every popular siteswap has a community trick,
// with its popularity and difficulty, and lists the most popular ones,
// easiest first. The numbers are set once: rerunning with newer data only
// fills what is missing.
func (s *Seeder) jugglingRecords(ctx context.Context, owner, library, community pgtype.UUID) error {
	var entries []recordsEntry
	if err := json.Unmarshal(jugglingRecordsJSON, &entries); err != nil {
		return fmt.Errorf("parse data: %w", err)
	}
	entries = slices.DeleteFunc(entries, func(e recordsEntry) bool { return e.Prop != "" })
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

	type listed struct {
		id    pgtype.UUID
		entry recordsEntry
	}
	var top []listed
	for i, e := range entries {
		var plain *lojTrick
		if t, ok := bySlug[plainLibraryTricks[e.Siteswap]]; ok {
			plain = &t
			e.Name = t.Name
		}
		trick, err := s.communityTrickFor(ctx, e, plain, library, community)
		if err != nil {
			return fmt.Errorf("%s: %w", e.Siteswap, err)
		}
		if trick.Visibility != dbgen.TrickVisibilityPublic {
			continue
		}
		// The Library of Juggling's ratings are one author's: replace them.
		var replaces *int16
		if plain != nil {
			replaces = plain.Difficulty
		}
		if err := s.Q.SeedTrickStats(ctx, dbgen.SeedTrickStatsParams{
			ID: trick.ID, Popularity: e.Jugglers, Difficulty: int2(e.Difficulty), Replaces: int2(replaces),
		}); err != nil {
			return fmt.Errorf("%s: popularity: %w", e.Siteswap, err)
		}
		existing, err := s.Q.ListTrickLinks(ctx, trick.ID)
		if err != nil {
			return fmt.Errorf("%s: links: %w", e.Siteswap, err)
		}
		if _, err := s.links(ctx, community, trick.ID, existing, []dbgen.TrickLink{
			{Kind: dbgen.LinkKindSource, Url: e.URL, Label: Text("Juggling Records")},
		}); err != nil {
			return fmt.Errorf("%s: link: %w", e.Siteswap, err)
		}
		// The file is ordered by jugglers, so these are the most popular.
		if i < popularRecordsSize {
			top = append(top, listed{trick.ID, e})
		}
	}

	// Unrated patterns go last; the sort is stable, so ties stay by jugglers.
	slices.SortStableFunc(top, func(a, b listed) int {
		rating := func(l listed) float64 { return cmp.Or(l.entry.Rating, 11) }
		return cmp.Compare(rating(a), rating(b))
	})
	ids := make([]pgtype.UUID, len(top))
	for i, l := range top {
		ids[i] = l.id
	}
	return s.List(ctx, owner, PopularRecordsList,
		"The patterns most jugglers have records for on juggling-records.com, easiest first.",
		"Trophy", dbgen.ListVisibilityPublic, ids)
}

// communityTrickFor finds or makes the community trick of a popular
// siteswap. In order: a public one of the same name, the unnamed public one,
// the plain Library of Juggling trick, the only public one, and else a new
// one.
func (s *Seeder) communityTrickFor(
	ctx context.Context, e recordsEntry, plain *lojTrick, library, community pgtype.UUID,
) (dbgen.Trick, error) {
	siteswapID, err := service.GetOrCreateSiteswap(ctx, s.Q, e.Siteswap)
	if err != nil {
		return dbgen.Trick{}, err
	}
	saved, err := s.Q.GetSiteswap(ctx, siteswapID)
	if err != nil {
		return dbgen.Trick{}, err
	}
	public, err := s.Q.ListPublicTricksForPatterns(ctx, []string{saved.Notation})
	if err != nil {
		return dbgen.Trick{}, fmt.Errorf("read community tricks: %w", err)
	}
	for _, row := range public {
		if e.Name != "" && strings.EqualFold(row.Trick.Name.String, e.Name) {
			return row.Trick, nil
		}
	}
	for _, row := range public {
		if !row.Trick.Name.Valid {
			return row.Trick, nil
		}
	}
	if plain != nil {
		trick, err := s.Q.GetBuiltinTrickForSeed(ctx, dbgen.GetBuiltinTrickForSeedParams{
			OwnerID: library, Community: community, Name: plain.Name, SourceUrl: plain.URL,
		})
		if err == nil {
			return s.promoted(ctx, community, trick.ID)
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return dbgen.Trick{}, fmt.Errorf("look up %q: %w", plain.Name, err)
		}
	}
	if len(public) == 1 {
		return public[0].Trick, nil
	}

	// An unnamed private trick of the community account, such as one on the
	// 3-ball siteswaps list, is published rather than duplicated.
	if e.Name == "" {
		own, err := s.Q.GetOwnedTrickForSiteswap(ctx, dbgen.GetOwnedTrickForSiteswapParams{
			OwnerID: community, SiteswapID: siteswapID,
		})
		if err == nil && !own.Name.Valid {
			return s.promoted(ctx, community, own.ID)
		}
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return dbgen.Trick{}, fmt.Errorf("look up own trick: %w", err)
		}
	}
	trick, err := s.Trick(ctx, community, e.Name, siteswapID, e.Difficulty, &e.Props)
	if err != nil {
		return dbgen.Trick{}, err
	}
	return s.promoted(ctx, community, trick.ID)
}

// promoted publishes a built-in trick to the community and returns it, still
// private if a community trick already stands in its way.
func (s *Seeder) promoted(ctx context.Context, community, id pgtype.UUID) (dbgen.Trick, error) {
	if err := s.promoteCommunityTrick(ctx, community, id, ""); err != nil {
		return dbgen.Trick{}, err
	}
	return s.Q.GetTrick(ctx, id)
}

// JugglingRecordsSeed is the embedded data, for cmd/recordsync to refresh
// the records of the same siteswaps.
func JugglingRecordsSeed() []byte { return jugglingRecordsJSON }
