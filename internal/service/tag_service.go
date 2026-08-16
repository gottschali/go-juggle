package service

import (
	"context"
	"fmt"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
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

// ListForTrick lists the live tags assigned to a trick.
func (s *TagService) ListForTrick(ctx context.Context, trickID pgtype.UUID) ([]dbgen.Tag, error) {
	tags, err := s.q.ListTagsForTrick(ctx, trickID)
	if err != nil {
		return nil, fmt.Errorf("tag: list for trick: %w", err)
	}
	return tags, nil
}

// AssignToTrick tags a trick, or un-tombstones a previously removed
// assignment (upsert on the (trick, tag, tagged_by) key).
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

// RemoveFromTrick tombstones a trick/tag assignment.
func (s *TagService) RemoveFromTrick(ctx context.Context, trickID, tagID, taggedBy pgtype.UUID) error {
	now := pgtype.Timestamptz{Time: time.Now(), Valid: true}
	if err := s.q.RemoveTrickTag(ctx, dbgen.RemoveTrickTagParams{
		TrickID:   trickID,
		TagID:     tagID,
		TaggedBy:  taggedBy,
		DeletedAt: now,
		DeletedBy: taggedBy,
	}); err != nil {
		return fmt.Errorf("tag: remove: %w", err)
	}
	return nil
}
