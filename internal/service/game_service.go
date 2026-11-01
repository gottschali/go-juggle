package service

import (
	"context"
	"errors"
	"fmt"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// GameRecords are a user's bests in the Siteswap Game.
type GameRecords struct {
	// ClearedLevel is the highest level cleared (0 for none).
	ClearedLevel int32
	// HardcoreBest is the most levels cleared in a row in one hardcore run.
	HardcoreBest int32
}

// GameService keeps the current user's Siteswap Game records.
type GameService struct {
	q *dbgen.Queries
}

// NewGameService constructs a GameService.
func NewGameService(q *dbgen.Queries) *GameService {
	return &GameService{q: q}
}

// Get returns user's records: zeros if they never set any.
func (s *GameService) Get(ctx context.Context, user pgtype.UUID) (GameRecords, error) {
	row, err := s.q.GetGameRecords(ctx, user)
	if errors.Is(err, pgx.ErrNoRows) {
		return GameRecords{}, nil
	}
	if err != nil {
		return GameRecords{}, fmt.Errorf("game: get records: %w", err)
	}
	return GameRecords{ClearedLevel: row.ClearedLevel, HardcoreBest: row.HardcoreBest}, nil
}

// Raise lifts each record to the given value when that is higher than the
// stored one, and returns the records now. A lower value changes nothing, so
// a device with an old record cannot take a better one back.
func (s *GameService) Raise(ctx context.Context, user pgtype.UUID, records GameRecords) (GameRecords, error) {
	row, err := s.q.RaiseGameRecords(ctx, dbgen.RaiseGameRecordsParams{
		UserID: user, ClearedLevel: records.ClearedLevel, HardcoreBest: records.HardcoreBest,
	})
	if err != nil {
		return GameRecords{}, fmt.Errorf("game: raise records: %w", err)
	}
	return GameRecords{ClearedLevel: row.ClearedLevel, HardcoreBest: row.HardcoreBest}, nil
}
