package service

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// GoalService wraps goal CRUD, enforcing that only a goal's owner can view
// or modify it, and that a goal is on a trick its owner may read.
type GoalService struct {
	q *dbgen.Queries
}

// NewGoalService constructs a GoalService.
func NewGoalService(q *dbgen.Queries) *GoalService {
	return &GoalService{q: q}
}

// ErrInvalidGoal is returned for a goal that is neither a complete stat
// goal nor a custom one.
var ErrInvalidGoal = errors.New("invalid goal")

// MaxOpenMilestones is how many milestones a user may have that aren't
// achieved yet: few enough that each one still stands out. Achieved ones
// don't count.
const MaxOpenMilestones = 5

// ErrTooManyMilestones is returned for a goal made a milestone while the
// user already has MaxOpenMilestones open ones.
var ErrTooManyMilestones = fmt.Errorf("you already have %d milestones you haven't achieved; achieve one, or make it a plain goal again, first", MaxOpenMilestones)

// MaxGoalDescription is how long a custom goal's text may be, matching the
// goal table's check.
const MaxGoalDescription = 200

// GoalTarget is what a stat goal asks for: stat >= target over the
// trick's logs of metric, e.g. best >= 100 catches. A goal is always
// something to reach, so unlike a practice bar it has no comparator.
type GoalTarget struct {
	Metric dbgen.Metric
	Stat   dbgen.GoalStat
	Target float64
}

// CreateGoalParams mirrors goal's columns. A goal is a stat goal (Target
// set) or a custom one (Description set), never both: a custom goal is a
// short text only its owner can tick off, since nothing logged meets it.
type CreateGoalParams struct {
	ID             pgtype.UUID
	TrickID        pgtype.UUID
	Target         *GoalTarget
	Description    *string
	WindowSessions *int32
	Deadline       *time.Time
	// Side limits the goal to logs on that hand, if set.
	Side dbgen.NullHandSide
	// Prop limits the goal to the logs that count as that prop, if set.
	Prop dbgen.NullPropKind
	// TrickListID, when valid, is the list the goal belongs to.
	TrickListID pgtype.UUID
}

// goalColumns validates a goal's kind and turns it into goal's nullable
// columns.
func goalColumns(target *GoalTarget, description *string, window *int32) (dbgen.CreateGoalParams, error) {
	var cols dbgen.CreateGoalParams
	switch {
	case (target == nil) == (description == nil):
		return cols, fmt.Errorf("%w: a goal has either a target or a description", ErrInvalidGoal)
	case description != nil:
		text, err := goalDescription(*description)
		if err != nil {
			return cols, err
		}
		if window != nil {
			return cols, fmt.Errorf("%w: a custom goal has no session window", ErrInvalidGoal)
		}
		cols.Description = pgtype.Text{String: text, Valid: true}
	default:
		n, err := numericFromFloat64(target.Target)
		if err != nil {
			return cols, fmt.Errorf("goal: target: %w", err)
		}
		cols.Metric = dbgen.NullMetric{Metric: target.Metric, Valid: true}
		cols.Stat = dbgen.NullGoalStat{GoalStat: target.Stat, Valid: true}
		cols.Target = n
	}
	return cols, nil
}

// goalDescription trims a custom goal's text and checks its length.
func goalDescription(text string) (string, error) {
	text = strings.TrimSpace(text)
	if text == "" || utf8.RuneCountInString(text) > MaxGoalDescription {
		return "", fmt.Errorf("%w: a custom goal's text is 1 to %d characters", ErrInvalidGoal, MaxGoalDescription)
	}
	return text, nil
}

// Create adds a goal owned by owner, on a trick owner may read.
func (s *GoalService) Create(ctx context.Context, owner pgtype.UUID, p CreateGoalParams) (dbgen.Goal, error) {
	cols, err := goalColumns(p.Target, p.Description, p.WindowSessions)
	if err != nil {
		return dbgen.Goal{}, err
	}
	if _, err := readableTrick(ctx, s.q, owner, p.TrickID); err != nil {
		return dbgen.Goal{}, err
	}
	now := requiredTimestamptz(time.Now())
	cols.ID = p.ID
	cols.UserID = owner
	cols.TrickID = p.TrickID
	cols.WindowSessions = optionalInt4(p.WindowSessions)
	cols.Deadline = optionalTimestamptz(p.Deadline)
	cols.CreatedAt = now
	cols.CreatedBy = owner
	cols.Side = p.Side
	cols.Prop = p.Prop
	cols.TrickListID = p.TrickListID
	goal, err := s.q.CreateGoal(ctx, cols)
	if err != nil {
		return dbgen.Goal{}, dbError("goal: create", err)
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

// ListByTrickList lists the goals visible to the viewer, oldest first.
func (s *GoalService) ListByTrickList(ctx context.Context, viewer, listID pgtype.UUID) ([]dbgen.Goal, error) {
	list, err := s.q.ListGoalsByTrickList(ctx, dbgen.ListGoalsByTrickListParams{ListID: listID, ViewerID: viewer})
	if err != nil {
		return nil, fmt.Errorf("goal: list by trick list: %w", err)
	}
	return list, nil
}

// ListOnLists loads the owner's private and link-shared list goals in one query.
func (s *GoalService) ListOnLists(ctx context.Context, owner pgtype.UUID) ([]dbgen.Goal, error) {
	list, err := s.q.ListTrickListGoalsByUser(ctx, owner)
	if err != nil {
		return nil, fmt.Errorf("goal: list on lists: %w", err)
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

// UpdateGoalParams edits an existing goal: a stat goal's stat, target
// and window, or a custom goal's description, and
// either one's deadline. The metric, and so the goal's kind, stays.
type UpdateGoalParams struct {
	Stat           dbgen.GoalStat
	Target         float64
	Description    *string
	WindowSessions *int32
	Deadline       *time.Time
	// Milestone, when set, makes the goal a milestone or a plain goal
	// again; nil leaves it as it is.
	Milestone *bool
	// Prop is a stat goal's prop, written as sent: unset, every log of
	// the trick counts.
	Prop dbgen.NullPropKind
}

// Update edits a goal owner owns.
func (s *GoalService) Update(ctx context.Context, owner, id pgtype.UUID, p UpdateGoalParams) (dbgen.Goal, error) {
	goal, err := s.getOwned(ctx, owner, id)
	if err != nil {
		return dbgen.Goal{}, err
	}
	milestone := goal.Milestone
	if p.Milestone != nil {
		if *p.Milestone && !goal.Milestone {
			if err := s.checkMilestoneRoom(ctx, owner, goal); err != nil {
				return dbgen.Goal{}, err
			}
		}
		milestone = *p.Milestone
	}
	now := requiredTimestamptz(time.Now())
	if goal.Description.Valid {
		if p.Description == nil {
			return dbgen.Goal{}, fmt.Errorf("%w: a custom goal keeps its text", ErrInvalidGoal)
		}
		text, err := goalDescription(*p.Description)
		if err != nil {
			return dbgen.Goal{}, err
		}
		updated, err := s.q.UpdateCustomGoal(ctx, dbgen.UpdateCustomGoalParams{
			ID:          id,
			Description: pgtype.Text{String: text, Valid: true},
			Deadline:    optionalTimestamptz(p.Deadline),
			UpdatedAt:   now,
			UpdatedBy:   owner,
			Milestone:   milestone,
		})
		if err != nil {
			return dbgen.Goal{}, fmt.Errorf("goal: update: %w", err)
		}
		return updated, nil
	}
	if p.Description != nil {
		return dbgen.Goal{}, fmt.Errorf("%w: a stat goal has no text", ErrInvalidGoal)
	}
	target, err := numericFromFloat64(p.Target)
	if err != nil {
		return dbgen.Goal{}, fmt.Errorf("goal: target: %w", err)
	}
	updated, err := s.q.UpdateGoal(ctx, dbgen.UpdateGoalParams{
		ID:             id,
		Stat:           dbgen.NullGoalStat{GoalStat: p.Stat, Valid: true},
		Target:         target,
		WindowSessions: optionalInt4(p.WindowSessions),
		Deadline:       optionalTimestamptz(p.Deadline),
		UpdatedAt:      now,
		UpdatedBy:      owner,
		Milestone:      milestone,
		Prop:           p.Prop,
	})
	if err != nil {
		return dbgen.Goal{}, fmt.Errorf("goal: update: %w", err)
	}
	return updated, nil
}

// checkMilestoneRoom returns ErrTooManyMilestones when making goal a
// milestone would leave owner with more than MaxOpenMilestones open ones.
// A goal already achieved never takes a place.
func (s *GoalService) checkMilestoneRoom(ctx context.Context, owner pgtype.UUID, goal dbgen.Goal) error {
	milestones, err := s.q.ListMilestonesByUser(ctx, owner)
	if err != nil {
		return fmt.Errorf("goal: list milestones: %w", err)
	}
	views, err := s.WithProgress(ctx, owner, append(milestones, goal))
	if err != nil {
		return err
	}
	if views[len(views)-1].Achieved {
		return nil
	}
	open := 0
	for _, v := range views[:len(views)-1] {
		if !v.Achieved {
			open++
		}
	}
	if open >= MaxOpenMilestones {
		return ErrTooManyMilestones
	}
	return nil
}

// MarkAchieved records when a goal was achieved.
func (s *GoalService) MarkAchieved(ctx context.Context, owner, id pgtype.UUID, achievedAt time.Time) (dbgen.Goal, error) {
	now := time.Now()
	if achievedAt.After(now.Add(time.Minute)) {
		return dbgen.Goal{}, fmt.Errorf("%w: a goal can't be achieved in the future", ErrInvalidGoal)
	}
	if _, err := s.getOwned(ctx, owner, id); err != nil {
		return dbgen.Goal{}, err
	}
	updated, err := s.q.MarkGoalAchieved(ctx, dbgen.MarkGoalAchievedParams{
		ID:         id,
		AchievedAt: requiredTimestamptz(achievedAt),
		UpdatedAt:  requiredTimestamptz(now),
		UpdatedBy:  owner,
	})
	if err != nil {
		return dbgen.Goal{}, fmt.Errorf("goal: mark achieved: %w", err)
	}
	return updated, nil
}

// UnmarkAchieved takes back a goal's tick, e.g. one ticked by mistake. A
// stat goal whose logs meet its target stays achieved regardless.
func (s *GoalService) UnmarkAchieved(ctx context.Context, owner, id pgtype.UUID) (dbgen.Goal, error) {
	if _, err := s.getOwned(ctx, owner, id); err != nil {
		return dbgen.Goal{}, err
	}
	updated, err := s.q.UnmarkGoalAchieved(ctx, dbgen.UnmarkGoalAchievedParams{
		ID:        id,
		UpdatedAt: requiredTimestamptz(time.Now()),
		UpdatedBy: owner,
	})
	if err != nil {
		return dbgen.Goal{}, fmt.Errorf("goal: unmark achieved: %w", err)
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
