package service

import (
	"context"
	"errors"
	"fmt"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// TagService wraps tag CRUD and trick/tag assignment. New tags created
// through this service are always per-user (is_fixed = false); fixed
// (system) tags aren't created via the API in this pass.
type TagService struct {
	q *dbgen.Queries
}

// NewTagService constructs a TagService.
func NewTagService(q *dbgen.Queries) *TagService {
	return &TagService{q: q}
}

// Create adds a new per-user tag.
func (s *TagService) Create(ctx context.Context, owner, id pgtype.UUID, name string) (dbgen.Tag, error) {
	tag, err := s.q.CreateTag(ctx, dbgen.CreateTagParams{
		ID:        id,
		OwnerID:   owner,
		Name:      name,
		IsFixed:   false,
		CreatedAt: pgtype.Timestamptz{Time: time.Now(), Valid: true},
		CreatedBy: owner,
	})
	if err != nil {
		return dbgen.Tag{}, fmt.Errorf("tag: create: %w", err)
	}
	return tag, nil
}

// ListForOwner lists a user's own tags plus every fixed (system) tag.
func (s *TagService) ListForOwner(ctx context.Context, owner pgtype.UUID) ([]dbgen.Tag, error) {
	tags, err := s.q.ListTagsForOwner(ctx, owner)
	if err != nil {
		return nil, fmt.Errorf("tag: list: %w", err)
	}
	return tags, nil
}

// ListForTrick lists the live tags taggedBy assigned to a trick. A shared
// trick (one on a public list) carries every reader's tags, but each user
// only ever sees their own.
func (s *TagService) ListForTrick(ctx context.Context, trickID, taggedBy pgtype.UUID) ([]dbgen.Tag, error) {
	tags, err := s.q.ListTagsForTrick(ctx, dbgen.ListTagsForTrickParams{TrickID: trickID, TaggedBy: taggedBy})
	if err != nil {
		return nil, fmt.Errorf("tag: list for trick: %w", err)
	}
	return tags, nil
}

// Assignments lists every tag user put on a live trick, as (trick, tag)
// pairs.
func (s *TagService) Assignments(ctx context.Context, user pgtype.UUID) ([]dbgen.ListTagAssignmentsRow, error) {
	rows, err := s.q.ListTagAssignments(ctx, user)
	if err != nil {
		return nil, fmt.Errorf("tag: list assignments: %w", err)
	}
	return rows, nil
}

// AssignToTrick tags a trick, or refreshes a previously removed and
// re-added assignment (upsert on the (trick, tag, tagged_by) key).
func (s *TagService) AssignToTrick(ctx context.Context, trickID, tagID, taggedBy pgtype.UUID) error {
	_, err := s.q.AddTrickTag(ctx, dbgen.AddTrickTagParams{
		TrickID:   trickID,
		TagID:     tagID,
		TaggedBy:  taggedBy,
		CreatedAt: pgtype.Timestamptz{Time: time.Now(), Valid: true},
	})
	if err != nil {
		return fmt.Errorf("tag: assign: %w", err)
	}
	return nil
}

// RemoveFromTrick deletes a trick/tag assignment. Assignments carry no
// history worth keeping, so removal is a hard delete rather than a
// tombstone; re-assigning the same tag just inserts a fresh row.
func (s *TagService) RemoveFromTrick(ctx context.Context, trickID, tagID, taggedBy pgtype.UUID) error {
	if err := s.q.RemoveTrickTag(ctx, dbgen.RemoveTrickTagParams{
		TrickID:  trickID,
		TagID:    tagID,
		TaggedBy: taggedBy,
	}); err != nil {
		return fmt.Errorf("tag: remove: %w", err)
	}
	return nil
}

// Rename renames a tag owner owns. Fixed (system) tags have no owner, so
// getOwned's ownership check rejects renaming them too.
func (s *TagService) Rename(ctx context.Context, owner, id pgtype.UUID, name string) (dbgen.Tag, error) {
	if _, err := s.getOwned(ctx, owner, id); err != nil {
		return dbgen.Tag{}, err
	}
	updated, err := s.q.UpdateTagName(ctx, dbgen.UpdateTagNameParams{
		ID:        id,
		Name:      name,
		UpdatedAt: pgtype.Timestamptz{Time: time.Now(), Valid: true},
		UpdatedBy: owner,
	})
	if err != nil {
		return dbgen.Tag{}, fmt.Errorf("tag: rename: %w", err)
	}
	return updated, nil
}

// Delete soft-deletes a tag owner owns.
func (s *TagService) Delete(ctx context.Context, owner, id pgtype.UUID) error {
	if _, err := s.getOwned(ctx, owner, id); err != nil {
		return err
	}
	now := pgtype.Timestamptz{Time: time.Now(), Valid: true}
	if err := s.q.SoftDeleteTag(ctx, dbgen.SoftDeleteTagParams{
		ID:        id,
		DeletedAt: now,
		DeletedBy: owner,
	}); err != nil {
		return fmt.Errorf("tag: delete: %w", err)
	}
	return nil
}

// getOwned fetches a tag and confirms owner owns it, returning ErrNotFound
// or ErrForbidden as appropriate.
func (s *TagService) getOwned(ctx context.Context, owner, id pgtype.UUID) (dbgen.Tag, error) {
	tag, err := s.q.GetTag(ctx, id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return dbgen.Tag{}, ErrNotFound
		}
		return dbgen.Tag{}, fmt.Errorf("tag: get: %w", err)
	}
	if tag.OwnerID != owner {
		return dbgen.Tag{}, ErrForbidden
	}
	return tag, nil
}
