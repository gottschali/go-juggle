package service

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"slices"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// AchievementContent is the snapshot someone explicitly shares.
type AchievementContent struct {
	Kind        string   `json:"kind" enum:"record,goal,milestone"`
	Trick       string   `json:"trick"`
	Metric      string   `json:"metric,omitempty" enum:"catches,duration"`
	Value       *float64 `json:"value,omitempty"`
	Previous    *float64 `json:"previous,omitempty"`
	Stat        string   `json:"stat,omitempty" enum:"best,total,mean"`
	Target      *float64 `json:"target,omitempty"`
	Side        string   `json:"side,omitempty" enum:"left,right"`
	Description string   `json:"description,omitempty"`
}

// MilestoneCheckpoint is the measured progress after one contributing log.
type MilestoneCheckpoint struct {
	At    time.Time `json:"at"`
	Value float64   `json:"value"`
}

// MilestoneJourney is private practice history shown to the milestone owner.
type MilestoneJourney struct {
	GoalAddedAt    time.Time             `json:"goalAddedAt"`
	MilestoneSetAt *time.Time            `json:"milestoneSetAt,omitempty"`
	ReachedAt      time.Time             `json:"reachedAt"`
	Attempts       int64                 `json:"attempts"`
	Before         *float64              `json:"before,omitempty"`
	Checkpoints    []MilestoneCheckpoint `json:"checkpoints" nullable:"false"`
}

// AchievementCandidate is a shareable event and the owner-only source used to verify it.
type AchievementCandidate struct {
	AchievementContent
	Journey  *MilestoneJourney
	SourceID pgtype.UUID
	TrickID  pgtype.UUID
}

// AchievementShares detects practice achievements and stores shared snapshots.
type AchievementShares struct {
	q      *dbgen.Queries
	tricks *TrickService
	goals  *GoalService
}

// NewAchievementShares constructs the achievements service.
func NewAchievementShares(q *dbgen.Queries, tricks *TrickService, goals *GoalService) *AchievementShares {
	return &AchievementShares{q: q, tricks: tricks, goals: goals}
}

func (s *AchievementShares) trickLabel(ctx context.Context, owner, id pgtype.UUID) (string, error) {
	trick, err := s.tricks.GetReadable(ctx, owner, id)
	if err != nil {
		return "", err
	}
	if trick.Name.Valid && trick.Name.String != "" {
		return trick.Name.String, nil
	}
	view, err := s.tricks.View(ctx, trick)
	return view.Siteswap, err
}

func achievementGoal(goal dbgen.Goal, trick string) AchievementCandidate {
	kind := "goal"
	if goal.Milestone {
		kind = "milestone"
	}
	content := AchievementContent{Kind: kind, Trick: trick, Description: goal.Description.String}
	if goal.Metric.Valid {
		content.Metric = string(goal.Metric.Metric)
		content.Stat = string(goal.Stat.GoalStat)
		content.Target = numericToFloat64(goal.Target)
	}
	if goal.Side.Valid {
		content.Side = string(goal.Side.HandSide)
	}
	return AchievementCandidate{AchievementContent: content, SourceID: goal.ID, TrickID: goal.TrickID}
}

func achievementBest(log dbgen.PracticeLog, metric dbgen.Metric) *float64 {
	if log.Metric == metric {
		return numericToFloat64(log.MaxValue)
	}
	if metric == dbgen.MetricDuration && log.Grain == dbgen.GrainObservation {
		return numericToFloat64(log.DurationSeconds)
	}
	return nil
}

func milestoneJourney(goal dbgen.Goal, reached time.Time, logs []dbgen.PracticeLog, rate float64) *MilestoneJourney {
	if !goal.Milestone {
		return nil
	}
	start := goal.CreatedAt.Time
	journey := &MilestoneJourney{
		GoalAddedAt: start, ReachedAt: reached, Checkpoints: []MilestoneCheckpoint{},
	}
	if goal.MilestoneSetAt.Valid {
		start = goal.MilestoneSetAt.Time
		journey.MilestoneSetAt = &start
	}
	if !goal.Metric.Valid {
		for _, log := range logs {
			if !log.PerformedAt.Time.Before(start) && goalReadsSide(goal.Side, log.Side) {
				journey.Attempts += int64(log.Attempts)
			}
		}
		return journey
	}
	var checkpoints []MilestoneCheckpoint
	replayGoal(goal, logs, rate, func(log dbgen.PracticeLog, value *float64) {
		if log.PerformedAt.Time.Before(start) {
			if value != nil {
				journey.Before = new(*value)
			}
			return
		}
		journey.Attempts += int64(log.Attempts)
		if value != nil && (len(checkpoints) == 0 || checkpoints[len(checkpoints)-1].Value != *value || log.PerformedAt.Time.Equal(reached)) {
			checkpoints = append(checkpoints, MilestoneCheckpoint{At: log.PerformedAt.Time, Value: *value})
		}
	})
	if n := len(checkpoints); n > 3 {
		checkpoints = []MilestoneCheckpoint{checkpoints[0], checkpoints[n/2], checkpoints[n-1]}
	}
	journey.Checkpoints = append(journey.Checkpoints, checkpoints...)
	return journey
}

// ForMarkedGoal returns the private celebration for a goal explicitly marked reached.
func (s *AchievementShares) ForMarkedGoal(ctx context.Context, owner, id pgtype.UUID) (AchievementCandidate, error) {
	goal, err := s.goals.getOwned(ctx, owner, id)
	if err != nil {
		return AchievementCandidate{}, err
	}
	if !goal.AchievedAt.Valid {
		return AchievementCandidate{}, ErrNotFound
	}
	label, err := s.trickLabel(ctx, owner, goal.TrickID)
	if err != nil {
		return AchievementCandidate{}, err
	}
	candidate := achievementGoal(goal, label)
	if !goal.Milestone {
		return candidate, nil
	}
	logs, err := s.q.LogsThroughMarkedGoal(ctx, id)
	if err != nil {
		return AchievementCandidate{}, err
	}
	if err := countLogProps(ctx, s.q, goal.TrickID, logs); err != nil {
		return AchievementCandidate{}, err
	}
	var rate float64
	if goal.Metric.Valid {
		rates, err := trickRates(ctx, s.q, owner, []pgtype.UUID{goal.TrickID})
		if err != nil {
			return AchievementCandidate{}, err
		}
		rate = rates[goal.TrickID].CatchesPerMinute
	}
	candidate.Journey = milestoneJourney(goal, goal.AchievedAt.Time, logs, rate)
	return candidate, nil
}

// ForLog finds the records and goals reached by a particular run.
func (s *AchievementShares) ForLog(ctx context.Context, owner, id pgtype.UUID) ([]AchievementCandidate, error) {
	log, err := NewPracticeLogService(s.q, nil).getOwned(ctx, owner, id)
	if err != nil {
		return nil, err
	}
	label, err := s.trickLabel(ctx, owner, log.TrickID)
	if err != nil {
		return nil, err
	}
	goals, err := s.goals.ListByTrick(ctx, owner, log.TrickID)
	if err != nil {
		return nil, err
	}
	result := []AchievementCandidate{}
	if len(goals) > 0 {
		logs, err := s.q.LogsThroughAchievement(ctx, id)
		if err != nil || len(logs) == 0 {
			return nil, err
		}
		if err := countLogProps(ctx, s.q, log.TrickID, logs); err != nil {
			return nil, err
		}
		prior := logs[:len(logs)-1]
		views, err := s.goals.WithProgress(ctx, owner, goals)
		if err != nil {
			return nil, err
		}
		rates, err := trickRates(ctx, s.q, owner, []pgtype.UUID{log.TrickID})
		if err != nil {
			return nil, err
		}
		rate := rates[log.TrickID].CatchesPerMinute
		for _, view := range views {
			goal := view.Goal
			if !view.Achieved || goal.AchievedAt.Valid || !goal.Metric.Valid || goal.CreatedAt.Time.After(log.CreatedAt.Time) {
				continue
			}
			_, already := achievedSince(goal, prior, rate)
			if reachedAt, reached := achievedSince(goal, logs, rate); reached && !already {
				candidate := achievementGoal(goal, label)
				candidate.Journey = milestoneJourney(goal, reachedAt, logs, rate)
				result = append(result, candidate)
			}
		}
		slices.SortStableFunc(result, func(a, b AchievementCandidate) int {
			if a.Kind == b.Kind {
				return 0
			}
			if a.Kind == "milestone" {
				return -1
			}
			return 1
		})
	}
	records, err := s.q.PreviousAchievementRecords(ctx, id)
	if err != nil {
		return nil, err
	}
	for _, record := range records {
		current, previous := achievementBest(log, record.Metric), numericToFloat64(record.Best)
		if current != nil && previous != nil && *current > *previous {
			content := AchievementContent{
				Kind: "record", Trick: label, Metric: string(record.Metric), Value: current, Previous: previous,
			}
			result = append(result, AchievementCandidate{AchievementContent: content, SourceID: id, TrickID: log.TrickID})
		}
	}
	return result, nil
}

// Create verifies ownership and the achievement before publishing its snapshot.
func (s *AchievementShares) Create(ctx context.Context, owner, source pgtype.UUID, kind string) (dbgen.AchievementShare, error) {
	var candidate AchievementCandidate
	if kind == "goal" {
		g, err := s.goals.getOwned(ctx, owner, source)
		if err != nil {
			return dbgen.AchievementShare{}, err
		}
		views, err := s.goals.WithProgress(ctx, owner, []dbgen.Goal{g})
		if err != nil {
			return dbgen.AchievementShare{}, err
		}
		if !views[0].Achieved {
			return dbgen.AchievementShare{}, ErrNotFound
		}
		label, err := s.trickLabel(ctx, owner, g.TrickID)
		if err != nil {
			return dbgen.AchievementShare{}, err
		}
		candidate = achievementGoal(g, label)
	} else {
		options, err := s.ForLog(ctx, owner, source)
		if err != nil {
			return dbgen.AchievementShare{}, err
		}
		i := slices.IndexFunc(options, func(a AchievementCandidate) bool { return a.Kind == "record" && a.Metric == kind })
		if i < 0 {
			return dbgen.AchievementShare{}, ErrNotFound
		}
		candidate = options[i]
	}
	content, err := json.Marshal(candidate.AchievementContent)
	if err != nil {
		return dbgen.AchievementShare{}, err
	}
	return s.q.CreateAchievementShare(ctx, dbgen.CreateAchievementShareParams{
		Token: rand.Text(), UserID: owner, TrickID: candidate.TrickID, Content: content,
	})
}

// Get reads one link and resolves its trick as an anonymous visitor.
func (s *AchievementShares) Get(ctx context.Context, token string) (dbgen.AchievementShare, AchievementContent, pgtype.UUID, error) {
	row, err := s.q.GetAchievementShare(ctx, token)
	if errors.Is(err, pgx.ErrNoRows) {
		err = ErrNotFound
	}
	var content AchievementContent
	var publicTrick pgtype.UUID
	if err != nil {
		return row, content, publicTrick, err
	}
	if err := json.Unmarshal(row.Content, &content); err != nil {
		return row, content, publicTrick, err
	}
	if row.TrickID.Valid {
		_, err := s.tricks.GetReadable(ctx, pgtype.UUID{}, row.TrickID)
		switch {
		case err == nil:
			publicTrick = row.TrickID
		case !errors.Is(err, ErrNotFound):
			return row, content, publicTrick, err
		}
	}
	return row, content, publicTrick, nil
}

// Revoke removes a share owned by the caller.
func (s *AchievementShares) Revoke(ctx context.Context, owner pgtype.UUID, token string) error {
	n, err := s.q.RevokeAchievementShare(ctx, dbgen.RevokeAchievementShareParams{Token: token, UserID: owner})
	if err == nil && n == 0 {
		return ErrNotFound
	}
	return err
}
