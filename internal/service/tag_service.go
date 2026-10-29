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

// ErrInvalidTagColor rejects a color that is not a palette name.
var ErrInvalidTagColor = errors.New("a tag color is a palette name, lowercase letters only")

// ErrTagNameTaken is returned for a name another of the owner's tags
// already has.
var ErrTagNameTaken = errors.New("you already have a tag by that name")

// checkTagColor accepts the palette names the frontend offers (blue,
// grape, ...). The set itself is the frontend's, which falls back to the
// color derived from the tag's id for a name it does not know; the server
// only keeps the column to a short token, as its CHECK does.
func checkTagColor(color string) error {
	if len(color) < 2 || len(color) > 16 {
		return ErrInvalidTagColor
	}
	for i := 0; i < len(color); i++ {
		if c := color[i]; c < 'a' || c > 'z' {
			return ErrInvalidTagColor
		}
	}
	return nil
}

// Create adds a new per-user tag, in the given palette color if any.
func (s *TagService) Create(ctx context.Context, owner, id pgtype.UUID, name string, color *string) (dbgen.Tag, error) {
	tagColor := nonEmptyText(color)
	if tagColor.Valid {
		if err := checkTagColor(tagColor.String); err != nil {
			return dbgen.Tag{}, err
		}
	}
	tag, err := s.q.CreateTag(ctx, dbgen.CreateTagParams{
		ID:        id,
		OwnerID:   owner,
		Name:      name,
		Color:     tagColor,
		IsFixed:   false,
		CreatedAt: pgtype.Timestamptz{Time: time.Now(), Valid: true},
		CreatedBy: owner,
	})
	if err != nil {
		return dbgen.Tag{}, dbError("tag: create", err)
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

// ListForTrick lists the live tags taggedBy assigned to a trick they can
// read. A shared trick (one on a public list) carries every reader's
// tags, but each user only ever sees their own.
func (s *TagService) ListForTrick(ctx context.Context, trickID, taggedBy pgtype.UUID) ([]dbgen.Tag, error) {
	if _, err := readableTrick(ctx, s.q, taggedBy, trickID); err != nil {
		return nil, err
	}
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

// AssignToTrick puts one of taggedBy's tags, or a fixed one, on a trick
// they can read, or refreshes a previously removed and re-added
// assignment (upsert on the (trick, tag, tagged_by) key).
func (s *TagService) AssignToTrick(ctx context.Context, trickID, tagID, taggedBy pgtype.UUID) error {
	if _, err := readableTrick(ctx, s.q, taggedBy, trickID); err != nil {
		return err
	}
	if _, err := s.getUsable(ctx, taggedBy, tagID); err != nil {
		return err
	}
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
	if _, err := readableTrick(ctx, s.q, taggedBy, trickID); err != nil {
		return err
	}
	if err := s.q.RemoveTrickTag(ctx, dbgen.RemoveTrickTagParams{
		TrickID:  trickID,
		TagID:    tagID,
		TaggedBy: taggedBy,
	}); err != nil {
		return fmt.Errorf("tag: remove: %w", err)
	}
	return nil
}

// TagPatch is what can be changed about a tag: a nil field is left as it
// is, and an empty Color clears it back to the color derived from the id.
type TagPatch struct {
	Name  *string
	Color *string
}

// Update renames a tag owner owns and sets its color. Fixed (system) tags
// have no owner, so getOwned's ownership check rejects changing them too.
func (s *TagService) Update(ctx context.Context, owner, id pgtype.UUID, p TagPatch) (dbgen.Tag, error) {
	current, err := s.getOwned(ctx, owner, id)
	if err != nil {
		return dbgen.Tag{}, err
	}
	// The query writes the color it is given, so a patch that says
	// nothing about it carries the current one forward.
	color := current.Color
	if p.Color != nil {
		color = nonEmptyText(p.Color)
		if color.Valid {
			if err := checkTagColor(color.String); err != nil {
				return dbgen.Tag{}, err
			}
		}
	}
	updated, err := s.q.UpdateTag(ctx, dbgen.UpdateTagParams{
		ID:        id,
		Name:      nonEmptyText(p.Name),
		Color:     color,
		UpdatedAt: pgtype.Timestamptz{Time: time.Now(), Valid: true},
		UpdatedBy: owner,
	})
	if err != nil {
		return dbgen.Tag{}, dbError("tag: update", err)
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
	tag, err := s.getUsable(ctx, owner, id)
	if err != nil {
		return dbgen.Tag{}, err
	}
	if tag.OwnerID != owner {
		return dbgen.Tag{}, ErrForbidden
	}
	return tag, nil
}

// getUsable fetches a tag user may put on a trick: their own, or a fixed
// (system) one, which has no owner.
func (s *TagService) getUsable(ctx context.Context, user, id pgtype.UUID) (dbgen.Tag, error) {
	tag, err := s.q.GetTag(ctx, id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return dbgen.Tag{}, ErrNotFound
		}
		return dbgen.Tag{}, fmt.Errorf("tag: get: %w", err)
	}
	if tag.OwnerID.Valid && tag.OwnerID != user {
		return dbgen.Tag{}, ErrForbidden
	}
	return tag, nil
}
