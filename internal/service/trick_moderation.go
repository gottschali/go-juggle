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
		if duplicate.NumProps != kept.NumProps {
			if duplicate.NumProps.Valid && kept.NumProps.Valid {
				return fmt.Errorf("%w: these tricks use different prop counts", ErrInvalidMerge)
			}
			inUse, err := q.CommunityTrickInUse(ctx, dbgen.CommunityTrickInUseParams{
				TrickID: source, CommunityID: community, PublisherID: duplicate.PublishedBy,
			})
			if err != nil {
				return fmt.Errorf("moderation: check library use: %w", err)
			}
			if inUse {
				return ErrCommunityPropsLocked
			}
		}
		return mergeTrickData(ctx, q, community, target, []pgtype.UUID{source}, requiredTimestamptz(time.Now()), true)
	})
	if err != nil {
		return dbgen.Trick{}, err
	}
	return kept, nil
}
