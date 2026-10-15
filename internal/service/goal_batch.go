package service

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// MaxGoalBatch caps how many goals one batch sets, so a request can't
// hold a transaction open indefinitely.
const MaxGoalBatch = 1000

// GoalBatchItem is one goal of a batch: on TrickID, or on the user's
// trick for Siteswap (created when they have none) when TrickID is unset.
// ID is used if the goal has to be created. A stat goal takes its target
// from Target, a custom goal its text from Description.
type GoalBatchItem struct {
	ID          pgtype.UUID
	TrickID     pgtype.UUID
	Siteswap    string
	Target      float64
	Description string
}

// GoalBatchParams sets one kind of goal (metric, stat, comparator) on many
// tricks at once, each with its own target, and optionally puts every one
// of them on a list. With Metric unset, every item is a custom goal
// instead, with its own text.
type GoalBatchParams struct {
	Metric     dbgen.Metric
	Stat       dbgen.GoalStat
	Comparator dbgen.Comparator
	Items      []GoalBatchItem
	// ListID, when valid, is a list of the user's to put the goals on;
	// each goal's trick joins the list if it isn't on it yet.
	ListID pgtype.UUID
	// ReplaceListGoals takes every other goal off the list, so it ends up
	// with exactly the batch's goals. The goals taken off stay on their
	// tricks, and so do the list's items.
	ReplaceListGoals bool
}

// custom reports whether the batch sets custom goals.
func (p GoalBatchParams) custom() bool { return p.Metric == "" }

// GoalBatchService sets the same goal on many tricks in one go: what a
// user otherwise does one trick page at a time, e.g. 100 catches for
// every trick on a list.
type GoalBatchService struct {
	q  *dbgen.Queries
	db TxBeginner
}

// NewGoalBatchService constructs a GoalBatchService. db makes a batch
// atomic: either every goal is set (and put on the list) or none is.
func NewGoalBatchService(q *dbgen.Queries, db TxBeginner) *GoalBatchService {
	return &GoalBatchService{q: q, db: db}
}

// Set creates the batch's goals, in item order. A trick that already has
// an equal goal (same metric, stat, comparator, and target, no window or
// deadline) keeps it rather than getting a duplicate; it is returned, and
// put on the list, like a new one.
func (s *GoalBatchService) Set(ctx context.Context, owner pgtype.UUID, p GoalBatchParams) ([]dbgen.Goal, error) {
	if len(p.Items) > MaxGoalBatch {
		return nil, fmt.Errorf("%w: at most %d goals at once", ErrInvalidBatch, MaxGoalBatch)
	}
	if p.ReplaceListGoals && !p.ListID.Valid {
		return nil, fmt.Errorf("%w: only a list's goals can be replaced", ErrInvalidBatch)
	}
	if !p.custom() && (p.Stat == "" || p.Comparator == "") {
		return nil, fmt.Errorf("%w: a stat goal needs a stat and a comparator", ErrInvalidBatch)
	}
	var goals []dbgen.Goal
	err := inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		if p.ListID.Valid {
			list, err := q.GetTrickList(ctx, p.ListID)
			if errors.Is(err, pgx.ErrNoRows) || (err == nil && list.UserID != owner) {
				return ErrNotFound
			}
			if err != nil {
				return fmt.Errorf("goal batch: get list: %w", err)
			}
		}
		tricks := NewTrickService(q, s.db)
		now := requiredTimestamptz(time.Now())
		goals = make([]dbgen.Goal, 0, len(p.Items))
		for _, item := range p.Items {
			trickID, err := batchTrick(ctx, q, tricks, owner, item)
			if err != nil {
				return err
			}
			if p.ListID.Valid {
				// A goal hangs off a list item, so the trick joins the list.
				if err := appendListItem(ctx, q, owner, p.ListID, trickID, now); err != nil {
					return err
				}
			}
			goal, err := setGoal(ctx, q, owner, trickID, item, p, now)
			if err != nil {
				return err
			}
			goals = append(goals, goal)
		}
		if p.ReplaceListGoals {
			keep := make([]pgtype.UUID, len(goals))
			for i, g := range goals {
				keep[i] = g.ID
			}
			if err := q.ClearTrickListGoals(ctx, dbgen.ClearTrickListGoalsParams{
				TrickListID: p.ListID, Keep: keep, UpdatedAt: now, UpdatedBy: owner,
			}); err != nil {
				return fmt.Errorf("goal batch: replace list goals: %w", err)
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return goals, nil
}

// ErrInvalidBatch is returned for a batch the service won't run.
var ErrInvalidBatch = errors.New("invalid goal batch")

// batchTrick resolves an item to the trick its goal goes on.
func batchTrick(ctx context.Context, q *dbgen.Queries, tricks *TrickService, owner pgtype.UUID, item GoalBatchItem) (pgtype.UUID, error) {
	if item.TrickID.Valid {
		if _, err := tricks.GetReadable(ctx, owner, item.TrickID); err != nil {
			return pgtype.UUID{}, err
		}
		return item.TrickID, nil
	}
	if strings.TrimSpace(item.Siteswap) == "" {
		return pgtype.UUID{}, fmt.Errorf("%w: every goal needs a trick or a siteswap", ErrInvalidBatch)
	}
	trick, _, err := trickForSiteswap(ctx, q, owner, item.Siteswap)
	if err != nil {
		return pgtype.UUID{}, err
	}
	return trick.ID, nil
}

// setGoal returns owner's equal goal on trickID (the same target, or for
// a custom goal the same text), creating it if needed. An existing goal
// moves onto the batch's list, which is how a goal set from a trick page
// gets gathered into one.
func setGoal(
	ctx context.Context, q *dbgen.Queries, owner, trickID pgtype.UUID,
	item GoalBatchItem, p GoalBatchParams, now pgtype.Timestamptz,
) (dbgen.Goal, error) {
	var cols dbgen.CreateGoalParams
	var err error
	if p.custom() {
		cols, err = goalColumns(nil, &item.Description, nil)
	} else {
		cols, err = goalColumns(&GoalTarget{Metric: p.Metric, Stat: p.Stat, Comparator: p.Comparator, Target: item.Target}, nil, nil)
	}
	if err != nil {
		return dbgen.Goal{}, err
	}
	var existing dbgen.Goal
	if p.custom() {
		existing, err = q.FindEqualCustomGoal(ctx, dbgen.FindEqualCustomGoalParams{
			UserID: owner, TrickID: trickID, Description: cols.Description, Side: cols.Side,
		})
	} else {
		existing, err = q.FindEqualGoal(ctx, dbgen.FindEqualGoalParams{
			UserID: owner, TrickID: trickID, Metric: cols.Metric, Stat: cols.Stat, Comparator: cols.Comparator, Target: cols.Target, Side: cols.Side,
		})
	}
	if err == nil {
		if !p.ListID.Valid || existing.TrickListID == p.ListID {
			return existing, nil
		}
		moved, err := q.SetGoalTrickList(ctx, dbgen.SetGoalTrickListParams{
			ID: existing.ID, TrickListID: p.ListID, UpdatedAt: now, UpdatedBy: owner,
		})
		if err != nil {
			return dbgen.Goal{}, fmt.Errorf("goal batch: move goal onto list: %w", err)
		}
		return moved, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return dbgen.Goal{}, fmt.Errorf("goal batch: find goal: %w", err)
	}
	cols.ID = item.ID
	cols.UserID = owner
	cols.TrickID = trickID
	cols.TrickListID = p.ListID
	cols.CreatedAt = now
	cols.CreatedBy = owner
	goal, err := q.CreateGoal(ctx, cols)
	if err != nil {
		return dbgen.Goal{}, fmt.Errorf("goal batch: create goal: %w", err)
	}
	return goal, nil
}
