package service

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// CommunityCatalogParams selects a page of the community catalog.
type CommunityCatalogParams struct {
	Search        string
	Props         []int16
	MinDifficulty int16
	MaxDifficulty int16
	// SortBy is name, siteswap, props, difficulty or popularity; without it,
	// the most popular come first.
	SortBy     string
	Descending bool
	Limit      int32
	Offset     int32
}

// CommunityCatalog lists public tricks, by popularity unless p sorts them otherwise, with the viewer's library status.
func (s *TrickService) CommunityCatalog(ctx context.Context, viewer pgtype.UUID, p CommunityCatalogParams) ([]dbgen.ListCommunityCatalogRow, error) {
	rows, err := s.q.ListCommunityCatalog(ctx, dbgen.ListCommunityCatalogParams{
		ViewerID: viewer, Search: strings.TrimSpace(p.Search), Props: p.Props,
		MinDifficulty: p.MinDifficulty, MaxDifficulty: p.MaxDifficulty, SortBy: p.SortBy, Descending: p.Descending,
		RowLimit: p.Limit, RowOffset: p.Offset,
	})
	if err != nil {
		return nil, fmt.Errorf("trick: browse community catalog: %w", err)
	}
	return rows, nil
}

// WeeklyTrick picks the community's trick of the week, a plain siteswap: the
// same for everyone all week, a different one each week, with the viewer's
// library status.
func (s *TrickService) WeeklyTrick(ctx context.Context, viewer pgtype.UUID, now time.Time) (dbgen.GetWeeklyCommunityTrickRow, error) {
	start := weekStart(now)
	week := start.Unix() / (7 * 24 * 60 * 60)
	// Knuth's multiplicative hash, so consecutive weeks land far apart.
	seed := int64(uint32(week) * 2654435761)
	row, err := s.q.GetWeeklyCommunityTrick(ctx, dbgen.GetWeeklyCommunityTrickParams{
		ViewerID: viewer, Seed: seed, WeekStart: pgtype.Timestamptz{Time: start, Valid: true},
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return row, ErrNotFound
	}
	if err != nil {
		return row, fmt.Errorf("trick: pick the trick of the week: %w", err)
	}
	return row, nil
}

// CommunityPropCounts lists the catalog's available prop counts.
func (s *TrickService) CommunityPropCounts(ctx context.Context) ([]int16, error) {
	return s.q.ListCommunityPropCounts(ctx)
}

// AddCommunityTrick adds a public trick or restores its archived membership.
func (s *TrickService) AddCommunityTrick(ctx context.Context, viewer, id pgtype.UUID) error {
	_, err := s.q.AddCommunityTrickToLibrary(ctx, dbgen.AddCommunityTrickToLibraryParams{
		UserID: viewer, TrickID: id,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("trick: add community trick to library: %w", err)
	}
	return nil
}

// CommunityBasicsList names the system-owned list used for one-click onboarding.
const CommunityBasicsList = "Juggling basics"

// AddCommunityBasics adds the starter list's community tricks in one write.
func (s *TrickService) AddCommunityBasics(ctx context.Context, viewer pgtype.UUID) error {
	community, err := s.q.GetCommunityAccount(ctx, pgtype.Text{String: SystemAccountEmail, Valid: true})
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("trick: find community account: %w", err)
	}
	list, err := s.q.GetTrickListByOwnerName(ctx, dbgen.GetTrickListByOwnerNameParams{UserID: community, Name: CommunityBasicsList})
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("trick: find the basics list: %w", err)
	}
	added, err := s.q.AddCommunityBasicsToLibrary(ctx, dbgen.AddCommunityBasicsToLibraryParams{UserID: viewer, ListID: list.ID})
	if err != nil {
		return fmt.Errorf("trick: add the basics: %w", err)
	}
	if added == 0 {
		return ErrNotFound
	}
	return nil
}
