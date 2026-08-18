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

// GoalService wraps goal CRUD, enforcing that only a goal's owner can view
// or modify it. As with PracticeLogService, the caller verifies TrickID
// belongs to owner before Create.
type GoalService struct {
	q *dbgen.Queries
}

// NewGoalService constructs a GoalService.
func NewGoalService(q *dbgen.Queries) *GoalService {
	return &GoalService{q: q}
}

// CreateGoalParams mirrors goal's columns.
type CreateGoalParams struct {
	ID             pgtype.UUID
	TrickID        pgtype.UUID
	Metric         dbgen.Metric
	Stat           dbgen.GoalStat
	Comparator     dbgen.Comparator
	Target         float64
	WindowSessions *int32
	Deadline       *time.Time
}

// Create adds a goal owned by owner. The (stat = consistency) = (metric =
// qualify) CHECK surfaces as a *pgconn.PgError the handler maps to a 422.
func (s *GoalService) Create(ctx context.Context, owner pgtype.UUID, p CreateGoalParams) (dbgen.Goal, error) {
	target, err := numericFromFloat64(p.Target)
	if err != nil {
		return dbgen.Goal{}, fmt.Errorf("goal: target: %w", err)
	}
	now := requiredTimestamptz(time.Now())
	goal, err := s.q.CreateGoal(ctx, dbgen.CreateGoalParams{
		ID:             p.ID,
		UserID:         owner,
		TrickID:        p.TrickID,
		Metric:         p.Metric,
		Stat:           p.Stat,
		Comparator:     p.Comparator,
		Target:         target,
		WindowSessions: optionalInt4(p.WindowSessions),
		Deadline:       optionalTimestamptz(p.Deadline),
		CreatedAt:      now,
		CreatedBy:      owner,
	})
	if err != nil {
		return dbgen.Goal{}, fmt.Errorf("goal: create: %w", err)
	}
	return goal, nil
}

// ListByUser lists a user's live goals, newest first.
func (s *GoalService) ListByUser(ctx context.Context, owner pgtype.UUID) ([]dbgen.Goal, error) {
	list, err := s.q.ListGoalsByUser(ctx, owner)
	if err != nil {
		return nil, fmt.Errorf("goal: list: %w", err)
	}
	return list, nil
}

// ListByTrick lists a user's live goals for one trick.
func (s *GoalService) ListByTrick(ctx context.Context, owner, trickID pgtype.UUID) ([]dbgen.Goal, error) {
	list, err := s.q.ListGoalsByTrick(ctx, dbgen.ListGoalsByTrickParams{TrickID: trickID, UserID: owner})
	if err != nil {
		return nil, fmt.Errorf("goal: list by trick: %w", err)
	}
	return list, nil
}

// UpdateGoalParams edits an existing goal's target/window/deadline.
type UpdateGoalParams struct {
	Stat           dbgen.GoalStat
	Comparator     dbgen.Comparator
	Target         float64
	WindowSessions *int32
	Deadline       *time.Time
}

// Update edits a goal owner owns.
func (s *GoalService) Update(ctx context.Context, owner, id pgtype.UUID, p UpdateGoalParams) (dbgen.Goal, error) {
	if _, err := s.getOwned(ctx, owner, id); err != nil {
		return dbgen.Goal{}, err
	}
	target, err := numericFromFloat64(p.Target)
	if err != nil {
		return dbgen.Goal{}, fmt.Errorf("goal: target: %w", err)
	}
	updated, err := s.q.UpdateGoal(ctx, dbgen.UpdateGoalParams{
		ID:             id,
		Stat:           p.Stat,
		Comparator:     p.Comparator,
		Target:         target,
		WindowSessions: optionalInt4(p.WindowSessions),
		Deadline:       optionalTimestamptz(p.Deadline),
		UpdatedAt:      requiredTimestamptz(time.Now()),
		UpdatedBy:      owner,
	})
	if err != nil {
		return dbgen.Goal{}, fmt.Errorf("goal: update: %w", err)
	}
	return updated, nil
}

// MarkAchieved records when a goal was achieved.
func (s *GoalService) MarkAchieved(ctx context.Context, owner, id pgtype.UUID, achievedAt time.Time) (dbgen.Goal, error) {
	if _, err := s.getOwned(ctx, owner, id); err != nil {
		return dbgen.Goal{}, err
	}
	updated, err := s.q.MarkGoalAchieved(ctx, dbgen.MarkGoalAchievedParams{
		ID:         id,
		AchievedAt: requiredTimestamptz(achievedAt),
		UpdatedBy:  owner,
	})
	if err != nil {
		return dbgen.Goal{}, fmt.Errorf("goal: mark achieved: %w", err)
	}
	return updated, nil
}

// Delete soft-deletes a goal owner owns.
func (s *GoalService) Delete(ctx context.Context, owner, id pgtype.UUID) error {
	if _, err := s.getOwned(ctx, owner, id); err != nil {
		return err
	}
	now := requiredTimestamptz(time.Now())
	if err := s.q.SoftDeleteGoal(ctx, dbgen.SoftDeleteGoalParams{
		ID:        id,
		DeletedAt: now,
		DeletedBy: owner,
	}); err != nil {
		return fmt.Errorf("goal: delete: %w", err)
	}
	return nil
}

func (s *GoalService) getOwned(ctx context.Context, owner, id pgtype.UUID) (dbgen.Goal, error) {
	goal, err := s.q.GetGoal(ctx, id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return dbgen.Goal{}, ErrNotFound
		}
		return dbgen.Goal{}, fmt.Errorf("goal: get: %w", err)
	}
	if goal.UserID != owner {
		return dbgen.Goal{}, ErrForbidden
	}
	return goal, nil
}
