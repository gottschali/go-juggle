package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// ErrInvalidPyramid is a pyramid's settings or run that do not describe
// one that can be practised.
var ErrInvalidPyramid = errors.New("invalid pyramid")

// PyramidSettings are a plan entry's pyramid (#556): the expert settings
// chosen for it, each nil when it takes its default. The app computes the
// defaults, and the props and best it lays the rows out from.
type PyramidSettings struct {
	StartPercent       *float64 `json:"startPercent,omitempty" minimum:"0" maximum:"50" doc:"The base row's run as a percentage of the best"`
	ImprovementPercent *float64 `json:"improvementPercent,omitempty" minimum:"-50" maximum:"100" doc:"How far the top row goes past the best, in percent"`
	TargetAccuracy     *float64 `json:"targetAccuracy,omitempty" minimum:"50" maximum:"100" doc:"The share of reps to make, in percent, below which the coach suggests lowering"`
	RoundToProps       *bool    `json:"roundToProps,omitempty" doc:"Round each row to whole rounds of the props"`
	StrictDrops        *bool    `json:"strictDrops,omitempty" doc:"A drop restarts the row instead of counting as a missed rep"`
}

func (p PyramidSettings) validate() error {
	in := func(v *float64, lo, hi float64) bool { return v == nil || (*v >= lo && *v <= hi) }
	if !in(p.StartPercent, 0, 50) || !in(p.ImprovementPercent, -50, 100) || !in(p.TargetAccuracy, 50, 100) {
		return fmt.Errorf("%w: a setting is out of range", ErrInvalidPyramid)
	}
	return nil
}

// pyramidJSON is the plan_item.pyramid column for settings; nil is none.
func pyramidJSON(p *PyramidSettings) ([]byte, error) {
	if p == nil {
		return nil, nil
	}
	if err := p.validate(); err != nil {
		return nil, err
	}
	raw, err := json.Marshal(p)
	if err != nil {
		return nil, fmt.Errorf("pyramid: encode: %w", err)
	}
	return raw, nil
}

// ParsePyramid reads a plan_item.pyramid column; NULL is no pyramid.
func ParsePyramid(raw []byte) (*PyramidSettings, error) {
	if len(raw) == 0 {
		return nil, nil
	}
	var p PyramidSettings
	if err := json.Unmarshal(raw, &p); err != nil {
		return nil, fmt.Errorf("pyramid: decode: %w", err)
	}
	return &p, nil
}

// PyramidRow is one row of a run, base first: a run of Catches, Reps times.
type PyramidRow struct {
	Catches int32 `json:"catches" minimum:"1" maximum:"100000"`
	Reps    int32 `json:"reps" minimum:"1" maximum:"100"`
}

// PyramidRowResult is what happened in one row: each attempt in order,
// true for a made rep and false for a drop.
type PyramidRowResult struct {
	Attempts []bool `json:"attempts" maxItems:"1000"`
}

// SavePyramidRun is a run as the app holds it: created on its first
// attempt and sent whole after every one, so a replay or a late send
// leaves it as the user left it.
type SavePyramidRun struct {
	ID          pgtype.UUID
	SessionID   pgtype.UUID
	PlanItemID  pgtype.UUID
	Rows        []PyramidRow
	Strict      bool
	Result      []PyramidRowResult
	CompletedAt *time.Time
}

const maxPyramidRows = 10

func (r SavePyramidRun) validate() error {
	if len(r.Rows) == 0 || len(r.Rows) > maxPyramidRows {
		return fmt.Errorf("%w: a pyramid has between 1 and %d rows", ErrInvalidPyramid, maxPyramidRows)
	}
	if len(r.Result) > len(r.Rows) {
		return fmt.Errorf("%w: more results than rows", ErrInvalidPyramid)
	}
	for _, row := range r.Rows {
		if row.Catches < 1 || row.Reps < 1 {
			return fmt.Errorf("%w: a row needs catches and reps", ErrInvalidPyramid)
		}
	}
	return nil
}

// PyramidService keeps pyramid runs: the attempts of one pyramid practised
// in a session. The catches themselves are practice logs, tagged with the
// run and row (PracticeLogService.Create).
type PyramidService struct {
	db TxBeginner
	q  *dbgen.Queries
}

// NewPyramidService constructs a PyramidService.
func NewPyramidService(db TxBeginner, q *dbgen.Queries) *PyramidService {
	return &PyramidService{db: db, q: q}
}

// Save creates a run or brings it up to date. A run is of a trick entry
// in a session owner has started; once it is complete, its entry is ticked
// off, as by hand, if it is still in that session's plan.
func (s *PyramidService) Save(ctx context.Context, owner pgtype.UUID, r SavePyramidRun) (dbgen.PyramidRun, error) {
	if err := r.validate(); err != nil {
		return dbgen.PyramidRun{}, err
	}
	rows, err := json.Marshal(r.Rows)
	if err != nil {
		return dbgen.PyramidRun{}, fmt.Errorf("pyramid run: rows: %w", err)
	}
	if r.Result == nil {
		r.Result = []PyramidRowResult{}
	}
	existing, err := s.q.GetPyramidRun(ctx, r.ID)
	switch {
	case err == nil:
		if existing.UserID != owner {
			return dbgen.PyramidRun{}, ErrIDTaken
		}
		if existing.SessionID != r.SessionID || existing.PlanItemID != r.PlanItemID {
			return dbgen.PyramidRun{}, fmt.Errorf("%w: a run stays with its session and entry", ErrInvalidPyramid)
		}
		// A send of an earlier state, as from a second device, keeps the
		// attempts the run already has.
		_, had, err := ParsePyramidRun(existing)
		if err != nil {
			return dbgen.PyramidRun{}, err
		}
		if countAttempts(r.Result) < countAttempts(had) {
			r.Result = had
		}
	case errors.Is(err, pgx.ErrNoRows):
		session, err := ownedSession(ctx, s.q, owner, r.SessionID)
		if err != nil {
			return dbgen.PyramidRun{}, err
		}
		if session.Status == dbgen.SessionStatusPlanned {
			return dbgen.PyramidRun{}, fmt.Errorf("%w: start the session first", ErrInvalidPyramid)
		}
	default:
		return dbgen.PyramidRun{}, fmt.Errorf("pyramid run: get: %w", err)
	}
	item, err := s.q.GetPlanItem(ctx, r.PlanItemID)
	if errors.Is(err, pgx.ErrNoRows) {
		return dbgen.PyramidRun{}, ErrNotFound
	}
	if err != nil {
		return dbgen.PyramidRun{}, fmt.Errorf("pyramid run: entry: %w", err)
	}
	if _, err := ownedSession(ctx, s.q, owner, item.SessionID); err != nil {
		return dbgen.PyramidRun{}, err
	}
	if item.Kind != dbgen.PlanItemKindTrick {
		return dbgen.PyramidRun{}, fmt.Errorf("%w: only a trick entry is practised as a pyramid", ErrInvalidPyramid)
	}
	if !existing.ID.Valid && item.SessionID != r.SessionID {
		return dbgen.PyramidRun{}, fmt.Errorf("%w: a run is of an entry of its own session", ErrInvalidPyramid)
	}
	result, err := json.Marshal(r.Result)
	if err != nil {
		return dbgen.PyramidRun{}, fmt.Errorf("pyramid run: result: %w", err)
	}

	now := requiredTimestamptz(time.Now())
	completed := optionalTimestamptz(r.CompletedAt)
	var run dbgen.PyramidRun
	err = inAccountTx(ctx, s.db, s.q, owner, func(q *dbgen.Queries, _ pgx.Tx) error {
		var err error
		if existing.ID.Valid {
			run, err = q.UpdatePyramidRun(ctx, dbgen.UpdatePyramidRunParams{
				ID: r.ID, Rows: rows, Result: result, CompletedAt: completed, UpdatedAt: now,
			})
		} else {
			run, err = q.CreatePyramidRun(ctx, dbgen.CreatePyramidRunParams{
				ID: r.ID, UserID: owner, SessionID: r.SessionID, PlanItemID: r.PlanItemID,
				Rows: rows, Strict: r.Strict, Result: result, CompletedAt: completed, CreatedAt: now,
			})
		}
		if err != nil {
			return err
		}
		if !run.CompletedAt.Valid || item.CompletedAt.Valid || item.SessionID != run.SessionID {
			return nil
		}
		_, err = q.SetPlanItemState(ctx, dbgen.SetPlanItemStateParams{
			ID: item.ID, CompletedAt: run.CompletedAt, SkippedAt: item.SkippedAt,
			UpdatedAt: now, UpdatedBy: owner,
		})
		return err
	})
	if errors.Is(err, pgx.ErrNoRows) {
		// Two first sends of the same run: the other one created it.
		return dbgen.PyramidRun{}, ErrIDTaken
	}
	if err != nil {
		return dbgen.PyramidRun{}, fmt.Errorf("pyramid run: save: %w", err)
	}
	return run, nil
}

func countAttempts(result []PyramidRowResult) int {
	n := 0
	for _, row := range result {
		n += len(row.Attempts)
	}
	return n
}

// ListBySession is the runs practised in one of owner's sessions.
func (s *PyramidService) ListBySession(ctx context.Context, owner, sessionID pgtype.UUID) ([]dbgen.PyramidRun, error) {
	if _, err := ownedSession(ctx, s.q, owner, sessionID); err != nil {
		return nil, err
	}
	runs, err := s.q.ListPyramidRunsBySession(ctx, sessionID)
	if err != nil {
		return nil, fmt.Errorf("pyramid runs: list: %w", err)
	}
	return runs, nil
}

// ParsePyramidRun reads a run's rows and result.
func ParsePyramidRun(run dbgen.PyramidRun) ([]PyramidRow, []PyramidRowResult, error) {
	var rows []PyramidRow
	if err := json.Unmarshal(run.Rows, &rows); err != nil {
		return nil, nil, fmt.Errorf("pyramid run: rows: %w", err)
	}
	result := []PyramidRowResult{}
	if err := json.Unmarshal(run.Result, &result); err != nil {
		return nil, nil, fmt.Errorf("pyramid run: result: %w", err)
	}
	return rows, result, nil
}

// SetEntryPyramid sets up a trick entry's pyramid; nil takes it away.
func (s *PlanService) SetEntryPyramid(ctx context.Context, owner, itemID pgtype.UUID, p *PyramidSettings) (dbgen.PlanItem, error) {
	item, err := s.getOwnedEntry(ctx, owner, itemID)
	if err != nil {
		return dbgen.PlanItem{}, err
	}
	if p != nil && item.Kind != dbgen.PlanItemKindTrick {
		return dbgen.PlanItem{}, fmt.Errorf("%w: only a trick entry is practised as a pyramid", ErrInvalidPyramid)
	}
	raw, err := pyramidJSON(p)
	if err != nil {
		return dbgen.PlanItem{}, err
	}
	updated, err := s.q.SetPlanItemPyramid(ctx, dbgen.SetPlanItemPyramidParams{
		ID: itemID, Pyramid: raw, UpdatedAt: requiredTimestamptz(time.Now()), UpdatedBy: owner,
	})
	if err != nil {
		return dbgen.PlanItem{}, fmt.Errorf("plan: set pyramid: %w", err)
	}
	return updated, nil
}

// checkLogPyramid checks the run and row a log says it was made in: a run
// of owner's, of the log's trick, in the log's own session, and one of its
// rows.
func checkLogPyramid(ctx context.Context, q *dbgen.Queries, owner pgtype.UUID, p CreateLogParams) error {
	if !p.PyramidRunID.Valid {
		if p.PyramidRow != nil {
			return fmt.Errorf("%w: a pyramid row needs its run", ErrInvalidLog)
		}
		return nil
	}
	if p.PyramidRow == nil {
		return fmt.Errorf("%w: a pyramid log names its row", ErrInvalidLog)
	}
	run, err := q.GetPyramidRun(ctx, p.PyramidRunID)
	if errors.Is(err, pgx.ErrNoRows) {
		return fmt.Errorf("%w: no such pyramid run", ErrInvalidLog)
	}
	if err != nil {
		return fmt.Errorf("practice log: pyramid run: %w", err)
	}
	if run.UserID != owner {
		return ErrForbidden
	}
	rows, _, err := ParsePyramidRun(run)
	if err != nil {
		return err
	}
	if run.SessionID != p.SessionID || p.Metric != dbgen.MetricCatches || *p.PyramidRow < 0 || int(*p.PyramidRow) >= len(rows) {
		return fmt.Errorf("%w: a pyramid log is a catches log of one of its run's rows, in its session", ErrInvalidLog)
	}
	item, err := q.GetPlanItem(ctx, run.PlanItemID)
	if err != nil {
		return fmt.Errorf("practice log: pyramid entry: %w", err)
	}
	if item.TrickID != p.TrickID {
		return fmt.Errorf("%w: a pyramid log is of its run's trick", ErrInvalidLog)
	}
	return nil
}
