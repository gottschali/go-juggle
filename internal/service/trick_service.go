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

// ErrNotFound and ErrForbidden are returned by service methods that check
// resource ownership before mutating.
var (
	ErrNotFound  = errors.New("service: not found")
	ErrForbidden = errors.New("service: not owned by this user")
)

// TrickService wraps trick CRUD, enforcing that only a trick's owner can
// rename or delete it.
type TrickService struct {
	q *dbgen.Queries
}

// NewTrickService constructs a TrickService.
func NewTrickService(q *dbgen.Queries) *TrickService {
	return &TrickService{q: q}
}

// Create adds a new trick owned by owner.
func (s *TrickService) Create(ctx context.Context, owner, id pgtype.UUID, name string) (dbgen.Trick, error) {
	trick, err := s.q.CreateTrick(ctx, dbgen.CreateTrickParams{
		ID:        id,
		OwnerID:   owner,
		Name:      pgtype.Text{String: name, Valid: true},
		CreatedAt: pgtype.Timestamptz{Time: time.Now(), Valid: true},
		CreatedBy: owner,
	})
	if err != nil {
		return dbgen.Trick{}, fmt.Errorf("trick: create: %w", err)
	}
	return trick, nil
}

// List lists a user's live tricks.
func (s *TrickService) List(ctx context.Context, owner pgtype.UUID) ([]dbgen.Trick, error) {
	tricks, err := s.q.ListTricksByOwner(ctx, owner)
	if err != nil {
		return nil, fmt.Errorf("trick: list: %w", err)
	}
	return tricks, nil
}

// Get fetches a trick, confirming owner owns it.
func (s *TrickService) Get(ctx context.Context, owner, id pgtype.UUID) (dbgen.Trick, error) {
	return s.getOwned(ctx, owner, id)
}

// Rename renames a trick owner owns.
func (s *TrickService) Rename(ctx context.Context, owner, id pgtype.UUID, name string) (dbgen.Trick, error) {
	if _, err := s.getOwned(ctx, owner, id); err != nil {
		return dbgen.Trick{}, err
	}
	updated, err := s.q.UpdateTrickName(ctx, dbgen.UpdateTrickNameParams{
		ID:        id,
		Name:      pgtype.Text{String: name, Valid: true},
		UpdatedAt: pgtype.Timestamptz{Time: time.Now(), Valid: true},
		UpdatedBy: owner,
	})
	if err != nil {
		return dbgen.Trick{}, fmt.Errorf("trick: rename: %w", err)
	}
	return updated, nil
}

// Delete soft-deletes a trick owner owns.
func (s *TrickService) Delete(ctx context.Context, owner, id pgtype.UUID) error {
	if _, err := s.getOwned(ctx, owner, id); err != nil {
		return err
	}
	now := pgtype.Timestamptz{Time: time.Now(), Valid: true}
	if err := s.q.SoftDeleteTrick(ctx, dbgen.SoftDeleteTrickParams{
		ID:        id,
		DeletedAt: now,
		DeletedBy: owner,
	}); err != nil {
		return fmt.Errorf("trick: delete: %w", err)
	}
	return nil
}

// getOwned fetches a trick and confirms owner owns it, returning
// ErrNotFound or ErrForbidden otherwise so handlers can map them to the
// right HTTP status without leaking whether a trick exists to non-owners.
func (s *TrickService) getOwned(ctx context.Context, owner, id pgtype.UUID) (dbgen.Trick, error) {
	trick, err := s.q.GetTrick(ctx, id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return dbgen.Trick{}, ErrNotFound
		}
		return dbgen.Trick{}, fmt.Errorf("trick: get: %w", err)
	}
	if trick.OwnerID != owner {
		return dbgen.Trick{}, ErrForbidden
	}
	return trick, nil
}
