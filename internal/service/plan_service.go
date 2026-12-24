package service

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/fracindex"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// ErrInvalidPlanItem is returned for an entry that does not describe
// anything practicable.
var ErrInvalidPlanItem = errors.New("invalid plan entry")

// ErrUpNextTaken is a plan without a day when the user's Up next queue,
// the one undated plan, is already there.
var ErrUpNextTaken = errors.New("you already have an Up next plan: give this one a day, or move or start that one first")

// PlanService is the plan side of a practice session: a session that has
// not started yet, and the ordered entries saying what it means to do
// (#119, #136). The undated plan is the "Up next" queue.
type PlanService struct {
	db     TxBeginner
	q      *dbgen.Queries
	tricks *TrickService
}

// NewPlanService constructs a PlanService.
func NewPlanService(db TxBeginner, q *dbgen.Queries, tricks *TrickService) *PlanService {
	return &PlanService{db: db, q: q, tricks: tricks}
}

// List is owner's plans: overdue and today first, then the rest of the
// diary, then the undated "Up next".
func (s *PlanService) List(ctx context.Context, owner pgtype.UUID) ([]dbgen.PracticeSession, error) {
	list, err := s.q.ListPlannedSessions(ctx, owner)
	if err != nil {
		return nil, fmt.Errorf("plan: list: %w", err)
	}
	return list, nil
}

// Create makes a plan for a day, or an undated one. A user has at most
// one undated plan, so creating a second is a conflict the database
// raises rather than something to check for here.
func (s *PlanService) Create(ctx context.Context, owner, id pgtype.UUID, scheduledFor *time.Time, location, note *string) (dbgen.PracticeSession, error) {
	now := requiredTimestamptz(time.Now())
	plan, err := s.q.CreatePlannedSession(ctx, dbgen.CreatePlannedSessionParams{
		ID:           id,
		UserID:       owner,
		ScheduledFor: optionalDate(scheduledFor),
		Location:     optionalText(location),
		Note:         optionalText(note),
		CreatedAt:    now,
		CreatedBy:    owner,
	})
	if err != nil {
		return dbgen.PracticeSession{}, dbError("plan: create", err)
	}
	return plan, nil
}

// UpNext is owner's undated plan, created if there is none. The id is
// server-minted: the client asked to queue a trick, not to make a plan,
// so it has no id of its own to give.
func (s *PlanService) UpNext(ctx context.Context, owner pgtype.UUID) (dbgen.PracticeSession, error) {
	plan, err := s.q.GetUpNextSession(ctx, owner)
	if err == nil {
		return plan, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return dbgen.PracticeSession{}, fmt.Errorf("plan: up next: %w", err)
	}
	id := newV7()
	plan, err = s.Create(ctx, owner, id, nil, nil, nil)
	if err == nil {
		return plan, nil
	}
	// Two requests for a user's first queue both find nothing and both
	// insert; practice_session_up_next_idx rejects the loser. Asking for
	// the queue is a read as far as the caller is concerned, so the row
	// the winner created is the answer, not a 409.
	if !errors.Is(err, ErrUpNextTaken) {
		return dbgen.PracticeSession{}, err
	}
	plan, err = s.q.GetUpNextSession(ctx, owner)
	if err != nil {
		return dbgen.PracticeSession{}, fmt.Errorf("plan: up next: %w", err)
	}
	return plan, nil
}

// Reschedule moves a plan to another day, or to no day at all, which
// puts it back in the "Up next" queue.
func (s *PlanService) Reschedule(ctx context.Context, owner, id pgtype.UUID, scheduledFor *time.Time) (dbgen.PracticeSession, error) {
	if _, err := s.getOwnedPlan(ctx, owner, id); err != nil {
		return dbgen.PracticeSession{}, err
	}
	plan, err := s.q.UpdatePlannedSessionSchedule(ctx, dbgen.UpdatePlannedSessionScheduleParams{
		ID:           id,
		ScheduledFor: optionalDate(scheduledFor),
		UpdatedAt:    requiredTimestamptz(time.Now()),
		UpdatedBy:    owner,
	})
	if err != nil {
		return dbgen.PracticeSession{}, dbError("plan: reschedule", err)
	}
	return plan, nil
}

// Start turns a plan into the running session. A scheduled day that has
// passed is not an obstacle: the plan is simply overdue, and running it
// late is the point of keeping it.
func (s *PlanService) Start(ctx context.Context, owner, id pgtype.UUID, startedAt time.Time) (dbgen.PracticeSession, error) {
	if _, err := s.getOwnedPlan(ctx, owner, id); err != nil {
		return dbgen.PracticeSession{}, err
	}
	if err := checkSessionTimes(startedAt, nil, time.Now()); err != nil {
		return dbgen.PracticeSession{}, err
	}
	started, err := s.q.StartPlannedSession(ctx, dbgen.StartPlannedSessionParams{
		ID:        id,
		StartedAt: requiredTimestamptz(startedAt),
		UpdatedAt: requiredTimestamptz(time.Now()),
		UpdatedBy: owner,
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			// Lost a race with another start, or it was never a plan.
			return dbgen.PracticeSession{}, ErrNotFound
		}
		return dbgen.PracticeSession{}, fmt.Errorf("plan: start: %w", err)
	}
	return started, nil
}

// Delete removes a plan and, by cascade, its entries.
func (s *PlanService) Delete(ctx context.Context, owner, id pgtype.UUID) error {
	if _, err := s.getOwnedPlan(ctx, owner, id); err != nil {
		return err
	}
	now := requiredTimestamptz(time.Now())
	if err := s.q.SoftDeletePracticeSession(ctx, dbgen.SoftDeletePracticeSessionParams{
		ID: id, DeletedAt: now, DeletedBy: owner,
	}); err != nil {
		return fmt.Errorf("plan: delete: %w", err)
	}
	return nil
}

// PlanEntry is what one entry of a plan asks for. A trick entry names a
// trick and may carry its own bar; a note is free text; a review slot is
// a space the scheduler fills when the session starts.
type PlanEntry struct {
	Kind    dbgen.PlanItemKind
	TrickID *pgtype.UUID
	Note    *string
	// Bar is the entry's override, nil to use the trick's criterion.
	Bar *Bar
	// Alarm rings when a duration gate's target is crossed.
	Alarm bool
	// Pyramid practises the entry as a pyramid; only a trick entry can.
	Pyramid *PyramidSettings
}

func (e PlanEntry) validate() error {
	switch e.Kind {
	case dbgen.PlanItemKindTrick:
		if e.TrickID == nil {
			return fmt.Errorf("%w: a trick entry names a trick", ErrInvalidPlanItem)
		}
	case dbgen.PlanItemKindNote:
		if e.Note == nil || *e.Note == "" {
			return fmt.Errorf("%w: a note entry needs its text", ErrInvalidPlanItem)
		}
		if e.TrickID != nil || e.Bar != nil {
			return fmt.Errorf("%w: a note has no trick and no bar", ErrInvalidPlanItem)
		}
	case dbgen.PlanItemKindReviewSlot:
		if e.TrickID != nil {
			return fmt.Errorf("%w: a review slot is filled by the scheduler", ErrInvalidPlanItem)
		}
	default:
		return fmt.Errorf("%w: unknown kind %q", ErrInvalidPlanItem, e.Kind)
	}
	if e.Bar != nil {
		if err := e.Bar.Validate(); err != nil {
			return err
		}
	}
	if e.Pyramid != nil && e.Kind != dbgen.PlanItemKindTrick {
		return fmt.Errorf("%w: only a trick entry is practised as a pyramid", ErrInvalidPyramid)
	}
	if e.Alarm {
		// Mirrors plan_item_alarm_duration, for a readable error.
		if e.Bar == nil || e.Bar.Metric != dbgen.MetricDuration || e.Bar.Stat != dbgen.CriterionStatTotal {
			return fmt.Errorf("%w: only a total-duration bar can ring", ErrInvalidPlanItem)
		}
		if e.Bar.bothHands() {
			return fmt.Errorf("%w: a two-hand bar cannot ring", ErrInvalidPlanItem)
		}
	}
	return nil
}

// AddEntry appends an entry to a plan. Appending, not inserting: a new
// entry goes at the end and is dragged into place afterwards, the same
// way list items work.
func (s *PlanService) AddEntry(ctx context.Context, owner, planID, itemID pgtype.UUID, e PlanEntry) (dbgen.PlanItem, error) {
	if err := e.validate(); err != nil {
		return dbgen.PlanItem{}, err
	}
	if _, err := s.getOwnedSession(ctx, owner, planID); err != nil {
		return dbgen.PlanItem{}, err
	}
	if e.TrickID != nil {
		if _, err := s.tricks.GetReadable(ctx, owner, *e.TrickID); err != nil {
			return dbgen.PlanItem{}, err
		}
	}
	params := dbgen.CreatePlanItemParams{
		ID:        itemID,
		SessionID: planID,
		Kind:      e.Kind,
		Note:      optionalText(e.Note),
		Alarm:     e.Alarm,
		CreatedAt: requiredTimestamptz(time.Now()),
		CreatedBy: owner,
	}
	if e.TrickID != nil {
		params.TrickID = *e.TrickID
	}
	if err := applyBar(&params.Metric, &params.Stat, &params.Comparator, &params.Target, &params.Side, &params.Prop, e.Bar); err != nil {
		return dbgen.PlanItem{}, err
	}
	pyramid, err := pyramidJSON(e.Pyramid)
	if err != nil {
		return dbgen.PlanItem{}, err
	}
	params.Pyramid = pyramid
	var item dbgen.PlanItem
	err = inAccountTx(ctx, s.db, s.q, owner, func(q *dbgen.Queries, _ pgx.Tx) error {
		var err error
		item, err = appendPlanItem(ctx, q, params)
		return err
	})
	if err != nil {
		return dbgen.PlanItem{}, dbError("plan: add entry", err)
	}
	return item, nil
}

// UpdateEntry replaces an entry's note and bar. The bar moves as a
// whole: nil clears the override, so the entry falls back to the trick's
// own criterion.
func (s *PlanService) UpdateEntry(ctx context.Context, owner, itemID pgtype.UUID, note *string, bar *Bar, alarm bool) (dbgen.PlanItem, error) {
	item, err := s.getOwnedEntry(ctx, owner, itemID)
	if err != nil {
		return dbgen.PlanItem{}, err
	}
	e := PlanEntry{Kind: item.Kind, Note: note, Bar: bar, Alarm: alarm}
	if item.TrickID.Valid {
		e.TrickID = &item.TrickID
	}
	if err := e.validate(); err != nil {
		return dbgen.PlanItem{}, err
	}
	params := dbgen.UpdatePlanItemParams{
		ID:        itemID,
		Note:      optionalText(note),
		Alarm:     alarm,
		UpdatedAt: requiredTimestamptz(time.Now()),
		UpdatedBy: owner,
	}
	if err := applyBar(&params.Metric, &params.Stat, &params.Comparator, &params.Target, &params.Side, &params.Prop, bar); err != nil {
		return dbgen.PlanItem{}, err
	}
	updated, err := s.q.UpdatePlanItem(ctx, params)
	if err != nil {
		return dbgen.PlanItem{}, fmt.Errorf("plan: update entry: %w", err)
	}
	return updated, nil
}

// MoveEntry puts an entry between two others, named by their ids. Either
// may be nil, meaning the start or the end of the plan.
func (s *PlanService) MoveEntry(ctx context.Context, owner, itemID pgtype.UUID, after, before *pgtype.UUID) (dbgen.PlanItem, error) {
	item, err := s.getOwnedEntry(ctx, owner, itemID)
	if err != nil {
		return dbgen.PlanItem{}, err
	}
	var moved dbgen.PlanItem
	err = inAccountTx(ctx, s.db, s.q, owner, func(q *dbgen.Queries, _ pgx.Tx) error {
		items, err := q.ListPlanItems(ctx, item.SessionID)
		if err != nil {
			return fmt.Errorf("plan: entries: %w", err)
		}
		entries := make([]orderedEntry, len(items))
		for i, it := range items {
			entries[i] = orderedEntry{ID: it.ID, Position: it.Position}
		}
		reposition := func(id pgtype.UUID, position string) error {
			_, err := q.MovePlanItem(ctx, dbgen.MovePlanItemParams{
				ID: id, Position: position,
				UpdatedAt: requiredTimestamptz(time.Now()), UpdatedBy: owner,
			})
			return err
		}
		position, err := movedPosition(entries, itemID, after, before, reposition)
		if errors.Is(err, errUnknownNeighbour) {
			return fmt.Errorf("%w: neighbour is not in this plan", ErrInvalidPlanItem)
		}
		if err != nil {
			return fmt.Errorf("plan: position: %w", err)
		}
		moved, err = q.MovePlanItem(ctx, dbgen.MovePlanItemParams{
			ID: itemID, Position: position,
			UpdatedAt: requiredTimestamptz(time.Now()), UpdatedBy: owner,
		})
		if err != nil {
			return fmt.Errorf("plan: move entry: %w", err)
		}
		return nil
	})
	if err != nil {
		return dbgen.PlanItem{}, err
	}
	return moved, nil
}

// SetEntryState ticks an entry off by hand. Trick entries normally
// derive their doneness from the session's logs; this is for notes and
// for "done anyway". The skipped argument is retired (the app moves an
// entry to Up next instead of setting it aside) and kept only so the
// request shape does not change; nothing reads the column.
func (s *PlanService) SetEntryState(ctx context.Context, owner, itemID pgtype.UUID, completed, skipped *time.Time) (dbgen.PlanItem, error) {
	if _, err := s.getOwnedEntry(ctx, owner, itemID); err != nil {
		return dbgen.PlanItem{}, err
	}
	item, err := s.q.SetPlanItemState(ctx, dbgen.SetPlanItemStateParams{
		ID:          itemID,
		CompletedAt: optionalTimestamptz(completed),
		SkippedAt:   optionalTimestamptz(skipped),
		UpdatedAt:   requiredTimestamptz(time.Now()),
		UpdatedBy:   owner,
	})
	if err != nil {
		return dbgen.PlanItem{}, fmt.Errorf("plan: entry state: %w", err)
	}
	return item, nil
}

// RemoveEntry drops an entry from a plan.
func (s *PlanService) RemoveEntry(ctx context.Context, owner, itemID pgtype.UUID) error {
	if _, err := s.getOwnedEntry(ctx, owner, itemID); err != nil {
		return err
	}
	now := requiredTimestamptz(time.Now())
	if err := s.q.SoftDeletePlanItem(ctx, dbgen.SoftDeletePlanItemParams{
		ID: itemID, DeletedAt: now, DeletedBy: owner,
	}); err != nil {
		return fmt.Errorf("plan: remove entry: %w", err)
	}
	return nil
}

// EntryView is a plan entry with where the session stands against it.
type EntryView struct {
	Trick  *TrickView
	Viewer pgtype.UUID
	Item   dbgen.PlanItem
	// Bar is the bar in force: the entry's override, else the trick's
	// criterion. Nil when neither exists, which is an entry that simply
	// says "practice this".
	Bar *Bar
	// FromOverride distinguishes the entry's own bar from the trick's.
	FromOverride bool
	// Progress is nil when there is no bar to measure against.
	Progress *GateProgress
	// RingsAt is when the alarm should sound, in the bar's unit.
	RingsAt *float64
	// Done is whether the entry counts as finished: ticked off by hand, its
	// target reached, or, with no bar, a log of the trick in the session.
	Done bool
}

// Entries reads a session's plan with each entry's progress against the
// logs recorded so far. It works for a running session and for a plan
// that has not started, where every gate simply reads zero.
func (s *PlanService) Entries(ctx context.Context, owner, sessionID pgtype.UUID) ([]EntryView, error) {
	if _, err := s.getOwnedSession(ctx, owner, sessionID); err != nil {
		return nil, err
	}
	items, err := s.q.ListPlanItems(ctx, sessionID)
	if err != nil {
		return nil, fmt.Errorf("plan: entries: %w", err)
	}
	trickIDs := make([]pgtype.UUID, 0, len(items))
	for _, it := range items {
		if it.TrickID.Valid {
			trickIDs = append(trickIDs, it.TrickID)
		}
	}
	tricks, err := s.tricks.readableViewsByID(ctx, owner, trickIDs)
	if err != nil {
		return nil, err
	}
	criteria, err := s.q.ListPracticeCriteriaForTricks(ctx, dbgen.ListPracticeCriteriaForTricksParams{
		UserID: owner, TrickIds: trickIDs,
	})
	if err != nil {
		return nil, fmt.Errorf("plan: criteria: %w", err)
	}
	byTrick := make(map[pgtype.UUID]dbgen.PracticeCriterion, len(criteria))
	for _, c := range criteria {
		byTrick[c.TrickID] = c
	}
	stats, err := s.q.SessionTrickStats(ctx, sessionID)
	if err != nil {
		return nil, fmt.Errorf("plan: session stats: %w", err)
	}

	views := make([]EntryView, 0, len(items))
	for _, it := range items {
		view := entryView(it, byTrick, stats)
		view.Trick, view.Viewer = tricks[it.TrickID], owner
		views = append(views, view)
	}
	return views, nil
}

// ViewEntry resolves a single entry the way Entries does, so the
// endpoints that change one answer with its bar and progress rather than
// a bare row the caller would have to re-read.
func (s *PlanService) ViewEntry(ctx context.Context, owner pgtype.UUID, item dbgen.PlanItem) (EntryView, error) {
	criteria := map[pgtype.UUID]dbgen.PracticeCriterion{}
	if item.TrickID.Valid {
		c, err := s.q.GetPracticeCriterion(ctx, dbgen.GetPracticeCriterionParams{UserID: owner, TrickID: item.TrickID})
		switch {
		case err == nil:
			criteria[item.TrickID] = c
		case errors.Is(err, pgx.ErrNoRows): // no baseline bar, which is the usual case
		default:
			return EntryView{}, fmt.Errorf("plan: criterion: %w", err)
		}
	}
	stats, err := s.q.SessionTrickStats(ctx, item.SessionID)
	if err != nil {
		return EntryView{}, fmt.Errorf("plan: session stats: %w", err)
	}
	view := entryView(item, criteria, stats)
	if item.TrickID.Valid {
		tricks, err := s.tricks.readableViewsByID(ctx, owner, []pgtype.UUID{item.TrickID})
		if err != nil {
			return EntryView{}, err
		}
		view.Trick, view.Viewer = tricks[item.TrickID], owner
	}
	return view, nil
}

// entryView decides an entry's bar and reads the session against it.
func entryView(it dbgen.PlanItem, criteria map[pgtype.UUID]dbgen.PracticeCriterion, stats []dbgen.SessionTrickStatsRow) EntryView {
	// skipped_at is retired: entries are no longer set aside (they move to
	// Up next), so a row that still carries one counts like any other.
	v := EntryView{Item: it, Done: it.CompletedAt.Valid}
	// A pyramid entry is done when a run of it is (PyramidService.Save
	// ticks it off), not at its first log or by a bar.
	pyramid := len(it.Pyramid) > 0
	if bar, ok := barFromItem(it); ok {
		v.Bar, v.FromOverride = &bar, true
	} else if c, ok := criteria[it.TrickID]; ok && it.TrickID.Valid {
		bar := barFromCriterion(c)
		v.Bar = &bar
	}
	if v.Bar == nil {
		// Nothing to reach, so one log of the trick in this session is
		// the work: a trick without a bar is done once it has been practised.
		if !v.Done && !pyramid && it.TrickID.Valid {
			v.Done = hasSessionLog(stats, it.TrickID)
		}
		return v
	}
	// A gate shows how far the session has got, so a trick with nothing
	// this bar can read is simply at zero.
	achieved, read := sessionValue(stats, it.TrickID, *v.Bar)
	progress := EvaluateGate(achieved, v.Bar.Target, v.Bar.Comparator)
	if v.Bar.bothHands() && !read {
		progress.Met = false
	}
	v.Progress = &progress
	if !v.Done && !pyramid {
		v.Done = progress.Done()
	}
	if at, ok := RingsAt(v.Bar.Metric, v.Bar.Stat, it.Alarm && !v.Bar.bothHands(), v.Bar.Target); ok {
		v.RingsAt = &at
	}
	return v
}

// hasSessionLog reports whether the session holds a log of the trick, in
// either metric and on either side. Logs are not attributed to entries,
// so two entries for the same trick both see it.
func hasSessionLog(stats []dbgen.SessionTrickStatsRow, trickID pgtype.UUID) bool {
	return slices.ContainsFunc(stats, func(st dbgen.SessionTrickStatsRow) bool {
		return st.TrickID == trickID && st.Attempts > 0
	})
}

// sessionValue folds the session's logs for a trick down to the one
// number this bar reads, and reports whether the session holds a log the
// bar can read at all. Logs are not attributed to entries, so two
// entries for the same trick see the same total.
//
// The second return separates "practised, but not in this bar's terms"
// from "practised and got nowhere": a gate reads both as no progress,
// while grading must not read the first as a miss.
func sessionValue(stats []dbgen.SessionTrickStatsRow, trickID pgtype.UUID, bar Bar) (float64, bool) {
	if bar.bothHands() {
		left, leftRead := sessionValueOnSide(stats, trickID, bar, new(dbgen.HandSideLeft))
		right, rightRead := sessionValueOnSide(stats, trickID, bar, new(dbgen.HandSideRight))
		if bar.Comparator == dbgen.ComparatorLte {
			// Either hand can breach a limit, even before the other is logged.
			achieved := max(left, right)
			return achieved, (leftRead && rightRead) || achieved > bar.Target
		}
		// The weaker hand controls progress. If only one was logged, the
		// other still has zero progress, so the session misses the target.
		return min(left, right), leftRead || rightRead
	}
	return sessionValueOnSide(stats, trickID, bar, bar.Side)
}

func sessionValueOnSide(stats []dbgen.SessionTrickStatsRow, trickID pgtype.UUID, bar Bar, side *dbgen.HandSide) (float64, bool) {
	// The rows come grouped by side, so a bar that names no side has to
	// add them up: left, right and the untagged logs are one session's
	// work on the trick. Reading a single row would hold the bar against
	// whichever side happened to come first.
	var folded SessionStats
	read := false
	for _, st := range stats {
		if st.TrickID != trickID || st.Metric != bar.Metric {
			continue
		}
		// A one-sided bar reads only its own side, and a bar with a prop
		// only the logs that count as it.
		if side != nil && (!st.Side.Valid || st.Side.HandSide != *side) {
			continue
		}
		if bar.Prop != nil && (!st.Prop.Valid || st.Prop.PropKind != *bar.Prop) {
			continue
		}
		read = true
		folded.Best = max(folded.Best, floatOrZero(st.Best))
		folded.Total += floatOrZero(st.Total)
		folded.Attempts += st.Attempts
	}
	if !read {
		return 0, false
	}
	// The mean over the sides together, not the mean of their means: a
	// side with one attempt would otherwise weigh as much as one with
	// twenty.
	if folded.Attempts > 0 {
		folded.Mean = folded.Total / float64(folded.Attempts)
	}
	return folded.Value(bar.Stat), true
}

func floatOrZero(n pgtype.Numeric) float64 {
	if f := numericToFloat64(n); f != nil {
		return *f
	}
	return 0
}

// barFromItem reads an entry's override, if it carries one. The four
// columns move together, so the metric alone settles it.
func barFromItem(it dbgen.PlanItem) (Bar, bool) {
	if !it.Metric.Valid || !it.Stat.Valid || !it.Comparator.Valid {
		return Bar{}, false
	}
	bar := Bar{
		Metric:     it.Metric.Metric,
		Stat:       it.Stat.CriterionStat,
		Comparator: it.Comparator.Comparator,
		Target:     floatOrZero(it.Target),
	}
	if it.Side.Valid {
		side := it.Side.HandSide
		bar.Side = &side
	}
	bar.Prop = propKindPtr(it.Prop)
	return bar, true
}

func barFromCriterion(c dbgen.PracticeCriterion) Bar {
	bar := Bar{Metric: c.Metric, Stat: c.Stat, Comparator: c.Comparator, Target: floatOrZero(c.Target)}
	if c.Side.Valid {
		side := c.Side.HandSide
		bar.Side = &side
	}
	bar.Prop = propKindPtr(c.Prop)
	return bar
}

// applyBar writes an optional bar into a query's override columns, all
// four of which are NULL together when there is none.
func applyBar(metric *dbgen.NullMetric, stat *dbgen.NullCriterionStat, comparator *dbgen.NullComparator, target *pgtype.Numeric, side *dbgen.NullHandSide, prop *dbgen.NullPropKind, bar *Bar) error {
	if bar == nil {
		*metric, *stat, *comparator, *target, *side, *prop = dbgen.NullMetric{}, dbgen.NullCriterionStat{}, dbgen.NullComparator{}, pgtype.Numeric{}, dbgen.NullHandSide{}, dbgen.NullPropKind{}
		return nil
	}
	t, err := numericFromFloat64(bar.Target)
	if err != nil {
		return fmt.Errorf("plan: target: %w", err)
	}
	*metric = dbgen.NullMetric{Metric: bar.Metric, Valid: true}
	*stat = dbgen.NullCriterionStat{CriterionStat: bar.Stat, Valid: true}
	*comparator = dbgen.NullComparator{Comparator: bar.Comparator, Valid: true}
	*target = t
	*side = nullHandSide(bar.Side)
	*prop = nullPropKind(bar.Prop)
	return nil
}

// appendPlanItem runs under the account lock so concurrent writes cannot
// choose the same position.
func appendPlanItem(ctx context.Context, q *dbgen.Queries, params dbgen.CreatePlanItemParams) (dbgen.PlanItem, error) {
	position, err := nextPlanPosition(ctx, q, params.SessionID)
	if err != nil {
		return dbgen.PlanItem{}, err
	}
	params.Position = position
	return q.CreatePlanItem(ctx, params)
}

func nextPlanPosition(ctx context.Context, q *dbgen.Queries, planID pgtype.UUID) (string, error) {
	last, err := q.LastPlanItemPosition(ctx, planID)
	if errors.Is(err, pgx.ErrNoRows) {
		return fracindex.First(), nil
	}
	if err != nil {
		return "", fmt.Errorf("plan: last position: %w", err)
	}
	position, err := fracindex.After(last)
	if err != nil {
		return "", fmt.Errorf("plan: position: %w", err)
	}
	return position, nil
}

// getOwnedPlan fetches a session that is still a plan.
func (s *PlanService) getOwnedPlan(ctx context.Context, owner, id pgtype.UUID) (dbgen.PracticeSession, error) {
	session, err := s.getOwnedSession(ctx, owner, id)
	if err != nil {
		return dbgen.PracticeSession{}, err
	}
	if session.Status != dbgen.SessionStatusPlanned {
		return dbgen.PracticeSession{}, ErrNotFound
	}
	return session, nil
}

// getOwnedSession fetches any of owner's sessions: entries are read and
// ticked off while a session runs, not only while it is a plan.
func (s *PlanService) getOwnedSession(ctx context.Context, owner, id pgtype.UUID) (dbgen.PracticeSession, error) {
	return ownedSession(ctx, s.q, owner, id)
}

// ownedSession fetches one of owner's sessions whatever state it is in.
// PracticeSessionService.Get deliberately hides plans, since a plan has
// no start time to render; the plan and review sides need them.
func ownedSession(ctx context.Context, q *dbgen.Queries, owner, id pgtype.UUID) (dbgen.PracticeSession, error) {
	session, err := q.GetPracticeSession(ctx, id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return dbgen.PracticeSession{}, ErrNotFound
		}
		return dbgen.PracticeSession{}, fmt.Errorf("get session: %w", err)
	}
	if session.UserID != owner {
		return dbgen.PracticeSession{}, ErrForbidden
	}
	return session, nil
}

// getOwnedEntry fetches an entry and checks the plan it belongs to is
// owner's.
func (s *PlanService) getOwnedEntry(ctx context.Context, owner, itemID pgtype.UUID) (dbgen.PlanItem, error) {
	item, err := s.q.GetPlanItem(ctx, itemID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return dbgen.PlanItem{}, ErrNotFound
		}
		return dbgen.PlanItem{}, fmt.Errorf("plan: get entry: %w", err)
	}
	if _, err := s.getOwnedSession(ctx, owner, item.SessionID); err != nil {
		return dbgen.PlanItem{}, err
	}
	return item, nil
}
