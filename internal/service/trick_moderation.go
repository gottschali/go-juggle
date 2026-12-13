package service

import (
	"context"
	"errors"
	"fmt"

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
