package service

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

func (s *TrickService) editCommunityTrick(ctx context.Context, id pgtype.UUID, f TrickFields) (dbgen.Trick, error) {
	var updated dbgen.Trick
	err := inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		community, err := lockPublicationCommunity(ctx, q)
		if err != nil {
			return err
		}
		trick, err := q.LockLiveTrick(ctx, id)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("moderation: lock trick: %w", err)
		}
		if trick.Visibility != dbgen.TrickVisibilityPublic || trick.OwnerID != community {
			return ErrForbidden
		}
		siteswapID, err := GetOrCreateSiteswap(ctx, q, f.Siteswap)
		if err != nil {
			return err
		}
		pattern, err := publicationPattern(ctx, q, siteswapID)
		if err != nil {
			return err
		}
		if pattern.NumProps > 0 {
			props := int16(pattern.NumProps)
			if f.NumProps != nil && *f.NumProps != props {
				return fmt.Errorf("%w: the siteswap uses %d props", ErrInvalidPublication, props)
			}
			f.NumProps = &props
		}
		if trick.NumProps != optionalInt2(f.NumProps) {
			inUse, err := q.CommunityTrickInUse(ctx, dbgen.CommunityTrickInUseParams{
				TrickID: id, CommunityID: community, PublisherID: trick.PublishedBy,
			})
			if err != nil {
				return fmt.Errorf("moderation: check library use: %w", err)
			}
			if inUse {
				return ErrCommunityPropsLocked
			}
		}
		name, description, err := validateCommunityText(siteswapID, pattern.Notation, nonEmptyText(f.Name).String, nonEmptyText(f.Description).String)
		if err != nil {
			return err
		}
		f.Name, f.Description = nil, nil
		if name != "" {
			f.Name = &name
		}
		if description != "" {
			f.Description = &description
		}
		// The audit foreign key cascades on account deletion. Community
		// content stays associated with the community account.
		updated, err = saveTrickFields(ctx, q, id, community, siteswapID, f)
		return err
	})
	return updated, err
}

// MergeCommunity retires one public trick into another, keeping the
// surviving entry's catalog metadata and moving each user's own data.
func (s *TrickService) MergeCommunity(ctx context.Context, moderator dbgen.User, source, target pgtype.UUID) (dbgen.Trick, error) {
	if moderator.Role != dbgen.UserRoleAdmin {
		return dbgen.Trick{}, ErrForbidden
	}
	if source == target {
		return dbgen.Trick{}, fmt.Errorf("%w: choose a different trick", ErrInvalidMerge)
	}
	var kept dbgen.Trick
	err := inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		community, err := lockPublicationCommunity(ctx, q)
		if err != nil {
			return err
		}
		if _, err := q.LockListsForTrickMerge(ctx, []pgtype.UUID{source}); err != nil {
			return fmt.Errorf("moderation: lock merge lists: %w", err)
		}
		ids := []pgtype.UUID{source, target}
		slices.SortFunc(ids, compareUUIDs)
		var duplicate dbgen.Trick
		for _, id := range ids {
			trick, err := q.LockCommunityTrick(ctx, id)
			if errors.Is(err, pgx.ErrNoRows) && id == source {
				// An identical retry may find the source already retired.
				previous, err := q.GetOwnedMergeTarget(ctx, dbgen.GetOwnedMergeTargetParams{ID: source, OwnerID: community})
				if err == nil && previous == target {
					continue
				}
				if err != nil && !errors.Is(err, pgx.ErrNoRows) {
					return fmt.Errorf("moderation: read merge redirect: %w", err)
				}
				return ErrNotFound
			}
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrNotFound
			}
			if err != nil {
				return fmt.Errorf("moderation: lock community merge: %w", err)
			}
			if trick.OwnerID != community {
				return ErrForbidden
			}
			if id == target {
				kept = trick
			} else {
				duplicate = trick
			}
		}
		if !duplicate.ID.Valid {
			return nil
		}
		if err := checkCommunityMergeProps(ctx, q, community, duplicate, kept); err != nil {
			return err
		}
		return mergeTrickData(ctx, q, community, target, []pgtype.UUID{source}, requiredTimestamptz(time.Now()), true)
	})
	if err != nil {
		return dbgen.Trick{}, err
	}
	return kept, nil
}

// CommunityMergePreview compares the public entries using aggregate counts for their related data.
type CommunityMergePreview struct {
	Source TrickView
	Target TrickView
	Impact dbgen.CountCommunityMergeImpactRow
}

// PreviewCommunityMerge returns the two current catalog entries and aggregate
// counts of the source records a merge would affect.
func (s *TrickService) PreviewCommunityMerge(ctx context.Context, moderator dbgen.User, source, target pgtype.UUID) (CommunityMergePreview, error) {
	if moderator.Role != dbgen.UserRoleAdmin {
		return CommunityMergePreview{}, ErrForbidden
	}
	if source == target {
		return CommunityMergePreview{}, fmt.Errorf("%w: choose a different trick", ErrInvalidMerge)
	}
	community, err := s.q.GetCommunityAccount(ctx, pgtype.Text{String: SystemAccountEmail, Valid: true})
	if errors.Is(err, pgx.ErrNoRows) {
		return CommunityMergePreview{}, ErrNotFound
	}
	if err != nil {
		return CommunityMergePreview{}, fmt.Errorf("moderation: find community account: %w", err)
	}
	tricks := make([]dbgen.Trick, 0, 2)
	for _, id := range []pgtype.UUID{source, target} {
		trick, err := s.q.GetTrick(ctx, id)
		if errors.Is(err, pgx.ErrNoRows) {
			return CommunityMergePreview{}, ErrNotFound
		}
		if err != nil {
			return CommunityMergePreview{}, fmt.Errorf("moderation: read merge trick: %w", err)
		}
		if trick.Visibility != dbgen.TrickVisibilityPublic || trick.OwnerID != community {
			return CommunityMergePreview{}, ErrNotFound
		}
		tricks = append(tricks, trick)
	}
	if err := checkCommunityMergeProps(ctx, s.q, community, tricks[0], tricks[1]); err != nil {
		return CommunityMergePreview{}, err
	}
	views, err := s.Views(ctx, tricks)
	if err != nil {
		return CommunityMergePreview{}, err
	}
	impact, err := s.q.CountCommunityMergeImpact(ctx, dbgen.CountCommunityMergeImpactParams{Source: source, Target: target})
	if err != nil {
		return CommunityMergePreview{}, fmt.Errorf("moderation: count merge impact: %w", err)
	}
	return CommunityMergePreview{Source: views[0], Target: views[1], Impact: impact}, nil
}

func checkCommunityMergeProps(ctx context.Context, q *dbgen.Queries, community pgtype.UUID, source, target dbgen.Trick) error {
	sourceProps, err := effectiveTrickProps(ctx, q, source)
	if err != nil {
		return err
	}
	targetProps, err := effectiveTrickProps(ctx, q, target)
	if err != nil {
		return err
	}
	if sourceProps == targetProps {
		return nil
	}
	if sourceProps.Valid && targetProps.Valid {
		return fmt.Errorf("%w: these tricks use different prop counts", ErrInvalidMerge)
	}
	inUse, err := q.CommunityTrickInUse(ctx, dbgen.CommunityTrickInUseParams{
		TrickID: source.ID, CommunityID: community, PublisherID: source.PublishedBy,
	})
	if err != nil {
		return fmt.Errorf("moderation: check library use: %w", err)
	}
	if inUse {
		return ErrCommunityPropsLocked
	}
	return nil
}
