package service

import (
	"context"
	"errors"
	"fmt"
	"strings"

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
	Limit         int32
	Offset        int32
}

// CommunityCatalog lists public tricks by popularity with the viewer's library status.
func (s *TrickService) CommunityCatalog(ctx context.Context, viewer pgtype.UUID, p CommunityCatalogParams) ([]dbgen.ListCommunityCatalogRow, error) {
	rows, err := s.q.ListCommunityCatalog(ctx, dbgen.ListCommunityCatalogParams{
		ViewerID: viewer, Search: strings.TrimSpace(p.Search), Props: p.Props,
		MinDifficulty: p.MinDifficulty, MaxDifficulty: p.MaxDifficulty, RowLimit: p.Limit, RowOffset: p.Offset,
	})
	if err != nil {
		return nil, fmt.Errorf("trick: browse community catalog: %w", err)
	}
	return rows, nil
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
