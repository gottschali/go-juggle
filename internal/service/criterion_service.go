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

// ErrInvalidCriterion is returned for a bar that cannot be evaluated.
var ErrInvalidCriterion = errors.New("invalid practice criterion")

// CriterionService wraps practice_criterion: the baseline bar that says
// what counts as having practiced a trick ("50 catches", "10 minutes").
// One live row per (user, trick), so setting it again edits the one that
// is there.
type CriterionService struct {
	q      *dbgen.Queries
	tricks *TrickService
}

// NewCriterionService constructs a CriterionService. It needs the trick
// service to check the user may read the trick they are setting a bar on.
func NewCriterionService(q *dbgen.Queries, tricks *TrickService) *CriterionService {
	return &CriterionService{q: q, tricks: tricks}
}

// Bar is a criterion's four columns plus the side and the prop it applies
// to: the shape shared by a baseline criterion and a plan entry's override.
type Bar struct {
	Metric     dbgen.Metric
	Stat       dbgen.CriterionStat
	Comparator dbgen.Comparator
	Target     float64
	Side       *dbgen.HandSide
	// Prop limits the bar to the logs that count as this prop.
	Prop *dbgen.PropKind
}

// Validate rejects bars that cannot mean anything. The database has the
// same rules where it can express them; this is for the ones it cannot
// and for a readable error instead of a constraint violation.
func (b Bar) Validate() error {
	switch b.Metric {
	case dbgen.MetricCatches, dbgen.MetricDuration:
	default:
		return fmt.Errorf("%w: unknown metric %q", ErrInvalidCriterion, b.Metric)
	}
	switch b.Stat {
	case dbgen.CriterionStatBest, dbgen.CriterionStatMean, dbgen.CriterionStatTotal, dbgen.CriterionStatCount:
	default:
		return fmt.Errorf("%w: unknown stat %q", ErrInvalidCriterion, b.Stat)
	}
	if b.Comparator != dbgen.ComparatorGte && b.Comparator != dbgen.ComparatorLte {
		return fmt.Errorf("%w: unknown comparator %q", ErrInvalidCriterion, b.Comparator)
	}
	if b.Side != nil && *b.Side != dbgen.HandSideLeft && *b.Side != dbgen.HandSideRight && !b.bothHands() {
		return fmt.Errorf("%w: unknown hand requirement %q", ErrInvalidCriterion, *b.Side)
	}
	if b.Target <= 0 {
		// A target of zero is either already met or impossible to miss,
		// depending on the direction, so neither reading is useful.
		return fmt.Errorf("%w: target must be greater than zero", ErrInvalidCriterion)
	}
	if b.Stat == dbgen.CriterionStatCount && b.Target != float64(int64(b.Target)) {
		return fmt.Errorf("%w: a count of attempts is a whole number", ErrInvalidCriterion)
	}
	return nil
}

func (b Bar) bothHands() bool { return b.Side != nil && *b.Side == dbgen.HandSideBoth }

// Set creates or replaces owner's criterion for a trick they can read.
func (s *CriterionService) Set(ctx context.Context, owner, id, trickID pgtype.UUID, bar Bar) (dbgen.PracticeCriterion, error) {
	if err := bar.Validate(); err != nil {
		return dbgen.PracticeCriterion{}, err
	}
	if _, err := s.tricks.GetReadable(ctx, owner, trickID); err != nil {
		return dbgen.PracticeCriterion{}, err
	}
	target, err := numericFromFloat64(bar.Target)
	if err != nil {
		return dbgen.PracticeCriterion{}, fmt.Errorf("criterion: target: %w", err)
	}
	now := requiredTimestamptz(time.Now())
	c, err := s.q.UpsertPracticeCriterion(ctx, dbgen.UpsertPracticeCriterionParams{
		ID:         id,
		UserID:     owner,
		TrickID:    trickID,
		Metric:     bar.Metric,
		Stat:       bar.Stat,
		Comparator: bar.Comparator,
		Target:     target,
		Side:       nullHandSide(bar.Side),
		Prop:       nullPropKind(bar.Prop),
		CreatedAt:  now,
		CreatedBy:  owner,
	})
	if err != nil {
		return dbgen.PracticeCriterion{}, dbError("criterion: set", err)
	}
	return c, nil
}

// Get fetches owner's criterion for a trick. ErrNotFound when the trick
// has no bar yet, which is not an error state: most tricks never get one.
func (s *CriterionService) Get(ctx context.Context, owner, trickID pgtype.UUID) (dbgen.PracticeCriterion, error) {
	c, err := s.q.GetPracticeCriterion(ctx, dbgen.GetPracticeCriterionParams{UserID: owner, TrickID: trickID})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return dbgen.PracticeCriterion{}, ErrNotFound
		}
		return dbgen.PracticeCriterion{}, fmt.Errorf("criterion: get: %w", err)
	}
	return c, nil
}

// List is every criterion owner has set.
func (s *CriterionService) List(ctx context.Context, owner pgtype.UUID) ([]dbgen.PracticeCriterion, error) {
	list, err := s.q.ListPracticeCriteriaByUser(ctx, owner)
	if err != nil {
		return nil, fmt.Errorf("criterion: list: %w", err)
	}
	return list, nil
}

// Delete removes owner's bar for a trick. Deleting one that is not there
// is not an error: the end state is what was asked for.
func (s *CriterionService) Delete(ctx context.Context, owner, trickID pgtype.UUID) error {
	now := requiredTimestamptz(time.Now())
	if err := s.q.SoftDeletePracticeCriterion(ctx, dbgen.SoftDeletePracticeCriterionParams{
		UserID: owner, TrickID: trickID, DeletedAt: now, DeletedBy: owner,
	}); err != nil {
		return fmt.Errorf("criterion: delete: %w", err)
	}
	return nil
}

// Suggestion is a bar proposed from what the user has already logged,
// for a trick with no criterion yet. It is never stored until accepted.
type Suggestion struct {
	Bar      Bar
	Sessions int64
	Best     float64
	Typical  float64
}

// Suggest proposes a bar from the trick's last year of logs: the median
// of the user's per-session bests, which is a bar they clear in a
// typical session. An all-time best would set one they met once.
// Nothing is suggested from fewer than three sessions, where a median
// says more about luck than about the trick.
func (s *CriterionService) Suggest(ctx context.Context, owner, trickID pgtype.UUID, side *dbgen.HandSide) (*Suggestion, error) {
	if _, err := s.tricks.GetReadable(ctx, owner, trickID); err != nil {
		return nil, err
	}
	rows, err := s.q.SessionBestsForTrick(ctx, dbgen.SessionBestsForTrickParams{
		TrickID: trickID,
		UserID:  owner,
		Since:   requiredTimestamptz(time.Now().AddDate(-1, 0, 0)),
		OneSide: side != nil,
		Side:    nullHandSide(side),
	})
	if err != nil {
		return nil, fmt.Errorf("criterion: suggest: %w", err)
	}
	const minSessions = 3
	var best *Suggestion
	for _, r := range rows {
		typical, topped := numericToFloat64(r.Typical), numericToFloat64(r.Best)
		if r.Sessions < minSessions || typical == nil || topped == nil || *typical <= 0 {
			continue
		}
		if best != nil && !preferredSuggestion(r.Sessions, r.Metric, best.Sessions, best.Bar.Metric) {
			continue
		}
		best = &Suggestion{
			Bar: Bar{
				Metric:     r.Metric,
				Stat:       dbgen.CriterionStatBest,
				Comparator: dbgen.ComparatorGte,
				Target:     float64(int64(*typical)),
				Side:       side,
			},
			Sessions: r.Sessions,
			Best:     *topped,
			Typical:  *typical,
		}
	}
	if best == nil || best.Bar.Target <= 0 {
		return nil, nil
	}
	return best, nil
}

// preferredSuggestion reports whether a candidate metric should take over
// from the best one so far: the metric with the most sessions behind it
// wins, and catches breaks a tie, being the usual way a trick is
// measured. Written as a comparison rather than as a skip so the answer
// does not depend on the order GROUP BY happened to return the metrics
// in -- a metric appears once per trick, so this is a total order.
func preferredSuggestion(sessions int64, metric dbgen.Metric, bestSessions int64, bestMetric dbgen.Metric) bool {
	if sessions != bestSessions {
		return sessions > bestSessions
	}
	return metric == dbgen.MetricCatches && bestMetric != dbgen.MetricCatches
}

// nullPropKind wraps an optional prop for the generated params.
func nullPropKind(prop *dbgen.PropKind) dbgen.NullPropKind {
	if prop == nil {
		return dbgen.NullPropKind{}
	}
	return dbgen.NullPropKind{PropKind: *prop, Valid: true}
}

// propKindPtr reads an optional prop column back as a pointer.
func propKindPtr(prop dbgen.NullPropKind) *dbgen.PropKind {
	if !prop.Valid {
		return nil
	}
	return &prop.PropKind
}

// nullHandSide wraps an optional side for the generated params.
func nullHandSide(side *dbgen.HandSide) dbgen.NullHandSide {
	if side == nil {
		return dbgen.NullHandSide{}
	}
	return dbgen.NullHandSide{HandSide: *side, Valid: true}
}
