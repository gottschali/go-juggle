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

// Juggling Records' built-in lists: its ball patterns, and those of clubs
// and rings.
const (
	PopularBallsList = "Popular ball tricks"
	PopularClubsList = "Popular club tricks"
	PopularRingsList = "Popular ring tricks"
)

// popularRecordsSize is the most tricks one of the lists holds.
const popularRecordsSize = 50

// Written by `go run ./cmd/recordsync -seed`.
//
//go:embed data/jugglingrecords.json
var jugglingRecordsJSON []byte

type recordsEntry struct {
	Siteswap string `json:"siteswap"`
	// Prop is the list the entry is from, empty for balls. A trick serves
	// every prop (doc/adr/0014), so a plain club or ring entry is the ball
	// entry's trick.
	Prop string `json:"prop"`
	// Variant is how a club or ring entry is thrown ("in doubles"), and
	// Animation how that is shown: a trick of its own, a variation of the
	// plain siteswap's (doc/adr/0011, section 8).
	Variant    string                  `json:"variant"`
	Animation  *service.TrickAnimation `json:"animation"`
	Props      int16                   `json:"props"`
	Name       string                  `json:"name"`
	Jugglers   int32                   `json:"jugglers"`
	Difficulty *int16                  `json:"difficulty"`
	Rating     float64                 `json:"rating"`
	URL        string                  `json:"url"`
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

// jugglingRecords makes sure every popular siteswap and variant has a
// community trick, with its popularity and difficulty, and lists the most
// popular ones of each prop. The numbers are set once:
// rerunning with newer data only fills what is missing.
func (s *Seeder) jugglingRecords(ctx context.Context, owner, library, community pgtype.UUID) error {
	var entries []recordsEntry
	if err := json.Unmarshal(jugglingRecordsJSON, &entries); err != nil {
		return fmt.Errorf("parse data: %w", err)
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

	type listed struct {
		id    pgtype.UUID
		entry recordsEntry
	}
	top := map[string][]listed{} // by prop, most popular first as the file is
	list := func(id pgtype.UUID, e recordsEntry) {
		if len(top[e.Prop]) < popularRecordsSize {
			top[e.Prop] = append(top[e.Prop], listed{id, e})
		}
	}
	// The trick each siteswap got from the ball entries, which come first.
	plainTricks := map[string]pgtype.UUID{}
	for _, e := range entries {
		if e.Prop != "" {
			id, err := s.propTrick(ctx, e, plainTricks, bySlug, library, community)
			if err != nil {
				return fmt.Errorf("%s %s %s: %w", e.Prop, e.Siteswap, e.Variant, err)
			}
			list(id, e)
			continue
		}
		var plain *lojTrick
		if t, ok := bySlug[plainLibraryTricks[e.Siteswap]]; ok {
			plain = &t
			e.Name = t.Name
		}
		trick, err := s.communityTrickFor(ctx, e, plain, library, community)
		if err != nil {
			return fmt.Errorf("%s: %w", e.Siteswap, err)
		}
		plainTricks[e.Siteswap] = trick.ID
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
		list(trick.ID, e)
	}

	for _, l := range []struct {
		prop              string // as the entries have it
		kind              dbgen.PropKind
		name, description string
	}{
		{"", dbgen.PropKindBalls, PopularBallsList, "The ball patterns most jugglers have records for on juggling-records.com, easiest first."},
		{"clubs", dbgen.PropKindClubs, PopularClubsList, "The club patterns most jugglers have records for on juggling-records.com, most popular first."},
		{"rings", dbgen.PropKindRings, PopularRingsList, "The ring patterns most jugglers have records for on juggling-records.com, most popular first."},
	} {
		// The balls go easiest first; few club and ring patterns have a
		// rating, so those stay by jugglers. Unrated ones go last, and the sort
		// is stable, so ties stay by jugglers too.
		if l.prop == "" {
			slices.SortStableFunc(top[l.prop], func(a, b listed) int {
				rating := func(l listed) float64 { return cmp.Or(l.entry.Rating, 11) }
				return cmp.Compare(rating(a), rating(b))
			})
		}
		ids := make([]pgtype.UUID, len(top[l.prop]))
		for i, t := range top[l.prop] {
			ids[i] = t.id
		}
		if err := s.List(ctx, owner, l.name, l.description, "Trophy", dbgen.ListVisibilityPublic, l.kind, ids); err != nil {
			return fmt.Errorf("list %q: %w", l.name, err)
		}
	}
	return nil
}

// propTrick finds or makes the trick of a club or ring entry: the plain
// siteswap's, which every prop shares, or for a variant one of its own that
// is a variation of it.
func (s *Seeder) propTrick(
	ctx context.Context, e recordsEntry, plainTricks map[string]pgtype.UUID, bySlug map[string]lojTrick, library, community pgtype.UUID,
) (pgtype.UUID, error) {
	base, ok := plainTricks[e.Siteswap]
	if reversed := strings.HasPrefix(e.Variant, "reverse"); !ok || reversed {
		// The rating is of this prop, and the plain trick is for them all.
		of := recordsEntry{Siteswap: e.Siteswap, Props: e.Props}
		var plain *lojTrick
		if t, ok := bySlug[plainLibraryTricks[e.Siteswap]]; ok {
			plain = &t
		}
		if t, ok := bySlug[reverseLibraryTricks[e.Siteswap]]; reversed && ok {
			of.Name, plain = t.Name, &t
		}
		trick, err := s.communityTrickFor(ctx, of, plain, library, community)
		if err != nil {
			return pgtype.UUID{}, fmt.Errorf("plain trick: %w", err)
		}
		base = trick.ID
	}
	if e.Variant == "" || e.Animation == nil {
		return base, nil
	}
	// Just reversed, it is the Library of Juggling's, whatever the prop.
	if _, ok := reverseLibraryTricks[e.Siteswap]; ok && e.Animation.Spin == nil {
		return base, nil
	}
	return s.variantTrick(ctx, e, base, community)
}

// reverseLibraryTricks are the Library of Juggling tricks the reverse
// variants are, or vary.
var reverseLibraryTricks = map[string]string{
	"3": "3balltricks/ReverseCascade",
	"5": "5balltricks/FiveBallReverseCascade",
}

// variantTrick finds or makes the community trick of a siteswap thrown in a
// way of its own, with its prop, animation and numbers, as a variation of base.
func (s *Seeder) variantTrick(ctx context.Context, e recordsEntry, base, community pgtype.UUID) (pgtype.UUID, error) {
	siteswapID, err := service.GetOrCreateSiteswap(ctx, s.Q, e.Siteswap)
	if err != nil {
		return pgtype.UUID{}, err
	}
	// A spin is one prop's; a reverse cascade is any prop's.
	prop := dbgen.NullPropKind{}
	if e.Animation.Spin != nil {
		prop = dbgen.NullPropKind{PropKind: dbgen.PropKind(e.Prop), Valid: true}
	}
	// Its source is what tells it from the others: names repeat.
	trick, err := s.Q.GetCommunityTrickBySource(ctx, dbgen.GetCommunityTrickBySourceParams{Community: community, SourceUrl: e.URL})
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return pgtype.UUID{}, fmt.Errorf("look up %q: %w", e.Name, err)
	}
	if err != nil || trick.SiteswapID != siteswapID || trick.Prop != prop {
		if trick, err = s.namedVariant(ctx, e, siteswapID, prop, community); err != nil {
			return pgtype.UUID{}, err
		}
	}
	// A juggler's publication keeps what its author said.
	if !trick.PublishedAt.Valid {
		if err := s.Q.SetBuiltinTrickProp(ctx, dbgen.SetBuiltinTrickPropParams{ID: trick.ID, Prop: prop}); err != nil {
			return pgtype.UUID{}, fmt.Errorf("prop: %w", err)
		}
	}
	if !trick.PublishedAt.Valid || trick.Animation == nil {
		if err := s.animation(ctx, trick, *e.Animation); err != nil {
			return pgtype.UUID{}, fmt.Errorf("animation: %w", err)
		}
	}
	if _, err := s.promoted(ctx, community, trick.ID); err != nil {
		return pgtype.UUID{}, fmt.Errorf("publish: %w", err)
	}
	if err := s.Q.SeedTrickStats(ctx, dbgen.SeedTrickStatsParams{
		ID: trick.ID, Popularity: e.Jugglers, Difficulty: int2(e.Difficulty),
	}); err != nil {
		return pgtype.UUID{}, fmt.Errorf("popularity: %w", err)
	}
	existing, err := s.Q.ListTrickLinks(ctx, trick.ID)
	if err != nil {
		return pgtype.UUID{}, fmt.Errorf("links: %w", err)
	}
	if _, err := s.links(ctx, community, trick.ID, existing, []dbgen.TrickLink{
		{Kind: dbgen.LinkKindSource, Url: e.URL, Label: Text("Juggling Records")},
	}); err != nil {
		return pgtype.UUID{}, fmt.Errorf("link: %w", err)
	}
	return trick.ID, s.variation(ctx, community, base, trick.ID)
}

// namedVariant finds the catalog's trick that is the variant already, or
// makes one under the first name that is free. Names repeat: clubs and rings
// both have a Cascade in flat fronts, 3 and 5 one in doubles, and a juggler may
// have published any of them. The last name is of one entry only, so there
// is always one to take.
func (s *Seeder) namedVariant(
	ctx context.Context, e recordsEntry, siteswapID pgtype.UUID, prop dbgen.NullPropKind, community pgtype.UUID,
) (dbgen.Trick, error) {
	var name string
	for _, name = range []string{
		e.Name, fmt.Sprintf("%s (%s)", e.Name, e.Prop), fmt.Sprintf("%s (%d %s)", e.Name, e.Props, e.Prop),
	} {
		holding, err := s.Q.ListTricksHoldingName(ctx, dbgen.ListTricksHoldingNameParams{
			Name: name, NumProps: e.Props, Community: community,
		})
		if err != nil {
			return dbgen.Trick{}, fmt.Errorf("who is called %q: %w", name, err)
		}
		for _, t := range holding {
			if t.SiteswapID == siteswapID && t.Prop == prop {
				return t, nil
			}
		}
		if len(holding) == 0 {
			break
		}
	}
	return s.Trick(ctx, community, name, siteswapID, e.Difficulty, &e.Props)
}

// variation makes sure base lists the trick under its variations.
func (s *Seeder) variation(ctx context.Context, by, base, trick pgtype.UUID) error {
	refs, err := s.Q.ListReferencesForTrick(ctx, base)
	if err != nil {
		return fmt.Errorf("references: %w", err)
	}
	if slices.ContainsFunc(refs, func(r dbgen.TrickReference) bool {
		return r.Kind == dbgen.RefKindVariation && r.ToTrickID == trick
	}) {
		return nil
	}
	if _, err := s.Q.CreateTrickReference(ctx, dbgen.CreateTrickReferenceParams{
		ID: NewUUID(), FromTrickID: base, ToTrickID: trick, Kind: dbgen.RefKindVariation, CreatedAt: s.Now, CreatedBy: by,
	}); err != nil {
		return fmt.Errorf("variation: %w", err)
	}
	return nil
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
	// One prop's variant (55050 in doubles) never stands for the siteswap.
	public = slices.DeleteFunc(public, func(row dbgen.ListPublicTricksForPatternsRow) bool { return row.Trick.Prop.Valid })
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
