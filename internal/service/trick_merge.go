package service

import (
	"context"
	"fmt"
	"math"
	"slices"
	"strings"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5/pgtype"
)

// MaxMergeSources caps how many tricks one merge folds into another.
const MaxMergeSources = 20

// Merge folds sources into target, all tricks owner owns: e.g. 1663 and
// 3166, imported as two tricks, become one. Everything that hangs off a
// source moves to the target (practice logs, goals, tags, links,
// references, places on lists, notes, review schedules, criteria, plan
// and template entries) and the sources are
// deleted. f replaces the target's own fields, so the caller decides
// where the tricks disagreed.
//
// What the target already has wins where only one can stay: a link, tag
// or list place it has already, or a reference it already makes. Equal
// goals of a user become one (an achieved one if any is). Logs of the
// same session and metric that can't sit side by side on one trick (a
// summary and anything else) become one summary of them all. Each user's
// notes on the tricks are joined; their own difficulty rating is the
// target's, else the first source's that has one.
func (s *TrickService) Merge(ctx context.Context, owner, target pgtype.UUID, sources []pgtype.UUID, f TrickFields) (dbgen.Trick, error) {
	if len(sources) == 0 || len(sources) > MaxMergeSources {
		return dbgen.Trick{}, fmt.Errorf("%w: merge 1 to %d tricks at once", ErrInvalidMerge, MaxMergeSources)
	}
	if slices.Contains(sources, target) || len(slices.Compact(slices.SortedFunc(slices.Values(sources), compareUUIDs))) != len(sources) {
		return dbgen.Trick{}, fmt.Errorf("%w: each trick once, and not into itself", ErrInvalidMerge)
	}
	if f.unidentified() {
		return dbgen.Trick{}, ErrUnidentifiedTrick
	}
	for _, id := range append([]pgtype.UUID{target}, sources...) {
		if _, err := s.getOwned(ctx, owner, id); err != nil {
			return dbgen.Trick{}, err
		}
	}

	var merged dbgen.Trick
	err := inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		now := requiredTimestamptz(time.Now())
		if err := mergeLogs(ctx, q, owner, target, sources, now); err != nil {
			return err
		}
		if err := mergeNotes(ctx, q, target, sources, now); err != nil {
			return err
		}
		for _, src := range sources {
			if err := moveTrickData(ctx, q, owner, target, src, now); err != nil {
				return err
			}
			if err := q.SoftDeleteTrick(ctx, dbgen.SoftDeleteTrickParams{ID: src, DeletedAt: now, DeletedBy: owner}); err != nil {
				return fmt.Errorf("trick merge: delete source: %w", err)
			}
		}
		if err := dedupeGoals(ctx, q, owner, target, now); err != nil {
			return err
		}
		// Last, now that the sources are gone: the target may take one of
		// their names, which is unique among live tricks.
		siteswapID, err := GetOrCreateSiteswap(ctx, q, f.Siteswap)
		if err != nil {
			return err
		}
		merged, err = q.UpdateTrick(ctx, dbgen.UpdateTrickParams{
			ID:          target,
			Name:        optionalText(f.Name),
			SiteswapID:  siteswapID,
			Description: optionalText(f.Description),
			Difficulty:  optionalInt2(f.Difficulty),
			NumProps:    optionalInt2(f.NumProps),
			UpdatedAt:   now,
			UpdatedBy:   owner,
		})
		if err != nil {
			return fmt.Errorf("trick merge: update target: %w", err)
		}
		return nil
	})
	if err != nil {
		return dbgen.Trick{}, err
	}
	return merged, nil
}

// ErrInvalidMerge is returned for a merge the service won't run.
var ErrInvalidMerge = fmt.Errorf("invalid merge")

func compareUUIDs(a, b pgtype.UUID) int {
	return slices.Compare(a.Bytes[:], b.Bytes[:])
}

// moveTrickData moves what hangs off src, other than logs and notes, to
// target.
func moveTrickData(ctx context.Context, q *dbgen.Queries, owner, target, src pgtype.UUID, now pgtype.Timestamptz) error {
	steps := []struct {
		what string
		run  func() error
	}{
		{"tags", func() error { return q.CopyTrickTagsTo(ctx, dbgen.CopyTrickTagsToParams{Target: target, Source: src}) }},
		{"tags", func() error { return q.DeleteTrickTagsOf(ctx, src) }},
		{"links", func() error { return q.MoveTrickLinks(ctx, dbgen.MoveTrickLinksParams{Target: target, Source: src}) }},
		{"links", func() error { return q.DeleteTrickLinksOf(ctx, src) }},
		{"references", func() error {
			return q.MoveTrickReferences(ctx, dbgen.MoveTrickReferencesParams{Target: target, Source: src})
		}},
		{"references", func() error {
			return q.SoftDeleteTrickReferencesOf(ctx, dbgen.SoftDeleteTrickReferencesOfParams{FromTrickID: src, DeletedAt: now, DeletedBy: owner})
		}},
		// A list place moves in three statements: drop the target's
		// tombstones so a re-add isn't blocked, move src's places over,
		// then tombstone what is left of src's.
		{"lists", func() error {
			if err := q.DropTrickListTombstones(ctx, dbgen.DropTrickListTombstonesParams{Target: target, Source: src}); err != nil {
				return err
			}
			if err := q.MoveTrickListItems(ctx, dbgen.MoveTrickListItemsParams{Target: target, Source: src, Now: now, UserID: owner}); err != nil {
				return err
			}
			return q.SoftDeleteTrickListItemsOf(ctx, dbgen.SoftDeleteTrickListItemsOfParams{TrickID: src, DeletedAt: now, DeletedBy: owner})
		}},
		// Review state moves per user, and only where the target has
		// none: the target is the trick that survives, so its schedule
		// and its bar are the ones with practice behind them. The event
		// log has no unique key and moves whole.
		{"review schedules", func() error {
			return q.MoveTrickReviews(ctx, dbgen.MoveTrickReviewsParams{Target: target, Source: src, Now: now})
		}},
		{"review schedules", func() error { return q.DeleteTrickReviewsOf(ctx, src) }},
		{"review history", func() error {
			return q.MoveTrickReviewEvents(ctx, dbgen.MoveTrickReviewEventsParams{Target: target, Source: src})
		}},
		{"criteria", func() error {
			return q.MoveTrickCriteria(ctx, dbgen.MoveTrickCriteriaParams{Target: target, Source: src, Now: now, UserID: owner})
		}},
		{"criteria", func() error {
			return q.SoftDeleteTrickCriteriaOf(ctx, dbgen.SoftDeleteTrickCriteriaOfParams{TrickID: src, DeletedAt: now, DeletedBy: owner})
		}},
		{"plans", func() error {
			return q.MoveTrickPlanItems(ctx, dbgen.MoveTrickPlanItemsParams{Target: target, Source: src, Now: now, UserID: owner})
		}},
		{"templates", func() error {
			return q.MoveTrickTemplateItems(ctx, dbgen.MoveTrickTemplateItemsParams{Target: target, Source: src, Now: now, UserID: owner})
		}},
		{"goals", func() error {
			return q.MoveTrickGoals(ctx, dbgen.MoveTrickGoalsParams{Target: target, Source: src, Now: now, UserID: owner})
		}},
		{"logs", func() error {
			return q.MoveTrickLogs(ctx, dbgen.MoveTrickLogsParams{Target: target, Source: src, Now: now, UserID: owner})
		}},
	}
	for _, step := range steps {
		if err := step.run(); err != nil {
			return fmt.Errorf("trick merge: %s: %w", step.what, err)
		}
	}
	return nil
}

// guardKey is what practice_log_guard keeps apart on one trick: a summary
// can't share it with any other log.
type guardKey struct {
	user, session pgtype.UUID
	metric        dbgen.Metric
}

// mergeLogs prepares the logs for moving: where the tricks' logs of one
// (user, session, metric) include a summary and come from more than one
// trick, they become a single summary on the target, so the plain move
// afterwards can't put a summary next to another log.
func mergeLogs(ctx context.Context, q *dbgen.Queries, owner, target pgtype.UUID, sources []pgtype.UUID, now pgtype.Timestamptz) error {
	logs, err := q.ListLiveLogsOfTricks(ctx, append([]pgtype.UUID{target}, sources...))
	if err != nil {
		return fmt.Errorf("trick merge: list logs: %w", err)
	}
	groups := map[guardKey][]dbgen.PracticeLog{}
	var order []guardKey
	for _, l := range logs {
		k := guardKey{l.UserID, l.SessionID, l.Metric}
		if _, ok := groups[k]; !ok {
			order = append(order, k)
		}
		groups[k] = append(groups[k], l)
	}
	for _, k := range order {
		if err := foldLogs(ctx, q, owner, target, groups[k], now); err != nil {
			return err
		}
	}
	return nil
}

// foldLogs turns group into one summary on target if it has to be.
func foldLogs(ctx context.Context, q *dbgen.Queries, owner, target pgtype.UUID, group []dbgen.PracticeLog, now pgtype.Timestamptz) error {
	tricks := map[pgtype.UUID]bool{}
	keep := -1
	for i, l := range group {
		tricks[l.TrickID] = true
		if l.Grain == dbgen.GrainSummary && (keep < 0 || l.TrickID == target) {
			keep = i
		}
	}
	if keep < 0 || len(tricks) < 2 {
		return nil
	}
	var attempts int32
	var sum, maxV, minV, seconds *float64
	// The summary's time is only known if every folded log was timed: a
	// partial total would read as a faster rate than the user's.
	timed := true
	performedAt := group[keep].PerformedAt
	for _, l := range group {
		attempts += l.Attempts
		seconds = addOptional(seconds, numericToFloat64(l.DurationSeconds))
		timed = timed && l.DurationSeconds.Valid
		sum = addOptional(sum, numericToFloat64(l.SumValue))
		maxV = pickOptional(maxV, numericToFloat64(l.MaxValue), math.Max)
		minV = pickOptional(minV, numericToFloat64(l.MinValue), math.Min)
		if l.PerformedAt.Time.Before(performedAt.Time) {
			performedAt = l.PerformedAt
		}
	}
	// Delete the others first: the guard checks the kept log against the
	// live ones when it is updated.
	for i, l := range group {
		if i == keep {
			continue
		}
		if err := q.SoftDeleteLog(ctx, dbgen.SoftDeleteLogParams{ID: l.ID, DeletedAt: now, DeletedBy: owner}); err != nil {
			return fmt.Errorf("trick merge: fold logs: %w", err)
		}
	}
	if !timed {
		seconds = nil
	}
	params := dbgen.SetMergedLogParams{
		ID: group[keep].ID, TrickID: target, Attempts: attempts, PerformedAt: performedAt, UpdatedAt: now, UpdatedBy: owner,
	}
	for _, v := range []struct {
		dst *pgtype.Numeric
		val *float64
	}{{&params.SumValue, sum}, {&params.MaxValue, maxV}, {&params.MinValue, minV}, {&params.DurationSeconds, seconds}} {
		if v.val == nil {
			continue
		}
		n, err := numericFromFloat64(*v.val)
		if err != nil {
			return fmt.Errorf("trick merge: fold logs: %w", err)
		}
		*v.dst = n
	}
	if err := q.SetMergedLog(ctx, params); err != nil {
		return fmt.Errorf("trick merge: fold logs: %w", err)
	}
	return nil
}

func addOptional(acc, v *float64) *float64 {
	if v == nil {
		return acc
	}
	if acc == nil {
		return v
	}
	s := *acc + *v
	return &s
}

func pickOptional(acc, v *float64, pick func(a, b float64) float64) *float64 {
	if v == nil {
		return acc
	}
	if acc == nil {
		return v
	}
	p := pick(*acc, *v)
	return &p
}

// mergeNotes gives each user one note on target: their notes on the
// tricks joined, target's first, and target's difficulty rating, else the
// first source's.
func mergeNotes(ctx context.Context, q *dbgen.Queries, target pgtype.UUID, sources []pgtype.UUID, now pgtype.Timestamptz) error {
	ids := append([]pgtype.UUID{target}, sources...)
	notes, err := q.ListTrickNotesOf(ctx, ids)
	if err != nil {
		return fmt.Errorf("trick merge: list notes: %w", err)
	}
	slices.SortStableFunc(notes, func(a, b dbgen.TrickNote) int {
		return slices.Index(ids, a.TrickID) - slices.Index(ids, b.TrickID)
	})
	type merged struct {
		texts      []string
		difficulty pgtype.Int2
		changed    bool
	}
	byUser := map[pgtype.UUID]*merged{}
	var users []pgtype.UUID
	for _, n := range notes {
		m, ok := byUser[n.UserID]
		if !ok {
			m = &merged{}
			byUser[n.UserID] = m
			users = append(users, n.UserID)
		}
		if n.TrickID != target {
			m.changed = true
		}
		if text := strings.TrimSpace(n.Note.String); n.Note.Valid && text != "" && !slices.Contains(m.texts, text) {
			m.texts = append(m.texts, text)
		}
		if !m.difficulty.Valid {
			m.difficulty = n.Difficulty
		}
	}
	for _, user := range users {
		m := byUser[user]
		if !m.changed {
			continue
		}
		var note pgtype.Text
		if len(m.texts) > 0 {
			note = pgtype.Text{String: strings.Join(m.texts, "\n\n"), Valid: true}
		}
		if _, err := q.UpsertTrickNote(ctx, dbgen.UpsertTrickNoteParams{
			UserID: user, TrickID: target, Note: note, Difficulty: m.difficulty, CreatedAt: now,
		}); err != nil {
			return fmt.Errorf("trick merge: save note: %w", err)
		}
	}
	for _, src := range sources {
		if err := q.DeleteTrickNotesOf(ctx, src); err != nil {
			return fmt.Errorf("trick merge: delete notes: %w", err)
		}
	}
	return nil
}

// goalKey is what makes two goals equal: the same user asking the same
// thing of the trick.
type goalKey struct {
	user                     pgtype.UUID
	metric, stat, comparator string
	target, description      string
	side                     dbgen.NullHandSide
	window                   int32
	hasWindow, hasDeadline   bool
	deadline                 time.Time
}

func keyOfGoal(g dbgen.Goal) goalKey {
	k := goalKey{
		user: g.UserID, metric: string(g.Metric.Metric), stat: string(g.Stat.GoalStat), comparator: string(g.Comparator.Comparator),
		description: g.Description.String, side: g.Side, window: g.WindowSessions.Int32, hasWindow: g.WindowSessions.Valid,
		hasDeadline: g.Deadline.Valid, deadline: g.Deadline.Time,
	}
	if t := numericToFloat64(g.Target); t != nil {
		k.target = fmt.Sprint(*t)
	}
	return k
}

// dedupeGoals keeps one of each set of equal goals on target, the first
// in ListLiveGoalsOfTrick's order (achieved first), and gives it the list
// one of the others was on when it has none itself, and the milestone
// flag when one of them had it.
func dedupeGoals(ctx context.Context, q *dbgen.Queries, owner, target pgtype.UUID, now pgtype.Timestamptz) error {
	goals, err := q.ListLiveGoalsOfTrick(ctx, target)
	if err != nil {
		return fmt.Errorf("trick merge: list goals: %w", err)
	}
	kept := map[goalKey]pgtype.UUID{}
	for _, g := range goals {
		k := keyOfGoal(g)
		keep, dup := kept[k]
		if !dup {
			kept[k] = g.ID
			continue
		}
		if err := q.AdoptGoalTrickList(ctx, dbgen.AdoptGoalTrickListParams{GoalID: keep, FromGoalID: g.ID}); err != nil {
			return fmt.Errorf("trick merge: keep goal's list: %w", err)
		}
		if err := q.SoftDeleteGoal(ctx, dbgen.SoftDeleteGoalParams{ID: g.ID, DeletedAt: now, DeletedBy: owner}); err != nil {
			return fmt.Errorf("trick merge: drop equal goal: %w", err)
		}
	}
	return nil
}
