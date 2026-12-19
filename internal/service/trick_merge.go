package service

import (
	"context"
	"errors"
	"fmt"
	"math"
	"slices"
	"strings"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5"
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
// or reference it already makes. List entries keep the target position
// when both exist and combine their notes, prerequisites and ticks. Equal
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
		if _, err := q.LockAccountUsage(ctx, owner); err != nil {
			return fmt.Errorf("trick merge: lock account: %w", err)
		}
		now := requiredTimestamptz(time.Now())
		if _, err := q.LockListsForTrickMerge(ctx, sources); err != nil {
			return fmt.Errorf("trick merge: lock lists: %w", err)
		}
		for _, id := range slices.SortedFunc(slices.Values(append([]pgtype.UUID{target}, sources...)), compareUUIDs) {
			if _, err := lockOwnedTrick(ctx, q, owner, id); err != nil {
				return err
			}
		}
		if err := mergeTrickData(ctx, q, owner, target, sources, now, true); err != nil {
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
			Prop:        f.Prop,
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

// UseCommunity merges a private trick into an equivalent public entry.
// Catalog metadata stays under community control.
func (s *TrickService) UseCommunity(ctx context.Context, owner, source, target pgtype.UUID) (dbgen.Trick, error) {
	if source == target {
		return dbgen.Trick{}, fmt.Errorf("%w: choose a different trick", ErrInvalidMerge)
	}
	var community dbgen.Trick
	err := inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		if _, err := q.LockAccountUsage(ctx, owner); err != nil {
			return fmt.Errorf("community merge: lock account: %w", err)
		}
		previous, err := q.GetOwnedMergeTarget(ctx, dbgen.GetOwnedMergeTargetParams{ID: source, OwnerID: owner})
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("community merge: check earlier request: %w", err)
		}
		if previous.Valid && previous != target {
			return ErrNotFound
		}
		if _, err := q.LockListsForTrickMerge(ctx, []pgtype.UUID{source}); err != nil {
			return fmt.Errorf("community merge: lock lists: %w", err)
		}
		var private dbgen.Trick
		ids := []pgtype.UUID{target}
		if !previous.Valid {
			ids = append(ids, source)
			slices.SortFunc(ids, compareUUIDs)
		}
		for _, id := range ids {
			if id == source {
				private, err = lockOwnedTrick(ctx, q, owner, source)
				if err != nil {
					return err
				}
				if private.Visibility != dbgen.TrickVisibilityPrivate {
					return ErrForbidden
				}
				continue
			}
			community, err = q.LockCommunityTrick(ctx, target)
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrNotFound
			}
			if err != nil {
				return fmt.Errorf("community merge: lock target: %w", err)
			}
		}
		if previous.Valid {
			return nil
		}
		props, err := effectiveTrickProps(ctx, q, private)
		if err != nil {
			return err
		}
		targetProps, err := effectiveTrickProps(ctx, q, community)
		if err != nil {
			return err
		}
		if !compatibleCommunityTrick(private, props, community.SiteswapID, community.Name, targetProps) {
			return fmt.Errorf("%w: choose a community trick with the same siteswap or name and prop count", ErrInvalidMerge)
		}
		return mergeTrickData(ctx, q, owner, target, []pgtype.UUID{source}, requiredTimestamptz(time.Now()), false)
	})
	if err != nil {
		return dbgen.Trick{}, err
	}
	return community, nil
}

// effectiveTrickProps uses the parsed pattern when one is attached.
func effectiveTrickProps(ctx context.Context, q *dbgen.Queries, trick dbgen.Trick) (pgtype.Int2, error) {
	if !trick.SiteswapID.Valid {
		return trick.NumProps, nil
	}
	pattern, err := publicationPattern(ctx, q, trick.SiteswapID)
	return pgtype.Int2{Int16: int16(pattern.NumProps), Valid: pattern.NumProps > 0}, err
}

func compatibleCommunityTrick(source dbgen.Trick, sourceProps pgtype.Int2, siteswap pgtype.UUID, name pgtype.Text, props pgtype.Int2) bool {
	if source.NumProps.Valid && sourceProps.Valid && source.NumProps != sourceProps {
		return false
	}
	if sourceProps.Valid && props.Valid && sourceProps != props {
		return false
	}
	if source.SiteswapID.Valid && siteswap.Valid {
		return source.SiteswapID == siteswap
	}
	return source.Name.Valid && name.Valid && strings.EqualFold(communityMatchName(source.Name.String), name.String) &&
		sourceProps.Valid && props.Valid
}

// mergeTrickData moves personal data per user and retires the duplicates.
// A private-to-community merge only redirects incoming references.
func mergeTrickData(ctx context.Context, q *dbgen.Queries, owner, target pgtype.UUID, sources []pgtype.UUID, now pgtype.Timestamptz, moveRelationships bool) error {
	goalUsers, err := q.ListUsersWithMergedGoals(ctx, sources)
	if err != nil {
		return fmt.Errorf("trick merge: list goal users: %w", err)
	}
	// Fold membership before moving data that can create a library row.
	for _, src := range sources {
		if err := q.MergeTrickLibrary(ctx, dbgen.MergeTrickLibraryParams{Source: src, Target: target}); err != nil {
			return fmt.Errorf("trick merge: library: %w", err)
		}
	}
	// A log that did not say its prop counted as its trick's; it keeps
	// counting as that once it belongs to the target.
	for _, src := range sources {
		if err := q.PinTrickPropOnLogs(ctx, src); err != nil {
			return fmt.Errorf("trick merge: pin props: %w", err)
		}
	}
	if err := mergeLogs(ctx, q, owner, target, sources, now); err != nil {
		return err
	}
	if err := mergeNotes(ctx, q, target, sources, now); err != nil {
		return err
	}
	for _, src := range sources {
		if moveRelationships {
			if err := moveTrickRelationships(ctx, q, owner, target, src, now); err != nil {
				return err
			}
		} else {
			if err := q.RepointIncomingTrickReferences(ctx, dbgen.RepointIncomingTrickReferencesParams{Source: src, Target: target}); err != nil {
				return fmt.Errorf("trick merge: redirect incoming references: %w", err)
			}
			if err := q.SoftDeleteTrickReferencesOf(ctx, dbgen.SoftDeleteTrickReferencesOfParams{FromTrickID: src, DeletedAt: now, DeletedBy: owner}); err != nil {
				return fmt.Errorf("trick merge: remove remaining references: %w", err)
			}
		}
		if err := moveTrickData(ctx, q, owner, target, src, now); err != nil {
			return err
		}
		if err := q.RetireMergedTrick(ctx, dbgen.RetireMergedTrickParams{Source: src, Target: target, Owner: owner, Now: now}); err != nil {
			return fmt.Errorf("trick merge: retire source: %w", err)
		}
		if err := q.RepointMergeRedirects(ctx, dbgen.RepointMergeRedirectsParams{Source: src, Target: target}); err != nil {
			return fmt.Errorf("trick merge: repoint old links: %w", err)
		}
	}
	if len(goalUsers) > 0 {
		return dedupeGoals(ctx, q, owner, target, goalUsers, now)
	}
	return nil
}

// ErrInvalidMerge is returned for a merge the service won't run.
var ErrInvalidMerge = fmt.Errorf("invalid merge")

// ErrTrickMerged means a write arrived after its trick was merged.
var ErrTrickMerged = errors.New("this trick was merged; reopen it and try again")

func compareUUIDs(a, b pgtype.UUID) int {
	return slices.Compare(a.Bytes[:], b.Bytes[:])
}

func moveTrickRelationships(ctx context.Context, q *dbgen.Queries, owner, target, source pgtype.UUID, now pgtype.Timestamptz) error {
	if err := q.MoveTrickLinks(ctx, dbgen.MoveTrickLinksParams{Target: target, Source: source}); err != nil {
		return fmt.Errorf("trick merge: move links: %w", err)
	}
	if err := q.DeleteTrickLinksOf(ctx, source); err != nil {
		return fmt.Errorf("trick merge: drop duplicate links: %w", err)
	}
	if err := q.MoveTrickReferences(ctx, dbgen.MoveTrickReferencesParams{Target: target, Source: source}); err != nil {
		return fmt.Errorf("trick merge: move references: %w", err)
	}
	if err := q.SoftDeleteTrickReferencesOf(ctx, dbgen.SoftDeleteTrickReferencesOfParams{
		FromTrickID: source, DeletedAt: now, DeletedBy: owner,
	}); err != nil {
		return fmt.Errorf("trick merge: drop duplicate references: %w", err)
	}
	return nil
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
		{"rates", func() error { return q.MoveTrickRates(ctx, dbgen.MoveTrickRatesParams{Target: target, Source: src}) }},
		{"rates", func() error { return q.DeleteTrickRatesOf(ctx, src) }},
		{"popularity", func() error {
			return q.KeepTrickPopularity(ctx, dbgen.KeepTrickPopularityParams{Target: target, Source: src})
		}},
		{"lists", func() error { return mergeTrickListItems(ctx, q, owner, target, src, now) }},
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
			return q.MoveTrickCriteria(ctx, dbgen.MoveTrickCriteriaParams{Target: target, Source: src, Now: now})
		}},
		{"criteria", func() error {
			return q.SoftDeleteTrickCriteriaOf(ctx, dbgen.SoftDeleteTrickCriteriaOfParams{TrickID: src, DeletedAt: now, DeletedBy: owner})
		}},
		{"plans", func() error {
			return q.MoveTrickPlanItems(ctx, dbgen.MoveTrickPlanItemsParams{Target: target, Source: src, Now: now})
		}},
		{"templates", func() error {
			return q.MoveTrickTemplateItems(ctx, dbgen.MoveTrickTemplateItemsParams{Target: target, Source: src, Now: now})
		}},
		{"goals", func() error {
			return q.MoveTrickGoals(ctx, dbgen.MoveTrickGoalsParams{Target: target, Source: src, Now: now})
		}},
		{"logs", func() error {
			return q.MoveTrickLogs(ctx, dbgen.MoveTrickLogsParams{Target: target, Source: src, Now: now})
		}},
	}
	for _, step := range steps {
		if err := step.run(); err != nil {
			return fmt.Errorf("trick merge: %s: %w", step.what, err)
		}
	}
	return nil
}

// mergeTrickListItems retains source item IDs wherever the target has
// no live entry. Where both exist, it folds the source into the target.
func mergeTrickListItems(ctx context.Context, q *dbgen.Queries, owner, target, source pgtype.UUID, now pgtype.Timestamptz) error {
	if err := q.DropTrickListTombstones(ctx, dbgen.DropTrickListTombstonesParams{Target: target, Source: source}); err != nil {
		return err
	}
	if err := q.MoveTrickListItems(ctx, dbgen.MoveTrickListItemsParams{Target: target, Source: source, Now: now}); err != nil {
		return err
	}
	duplicates, err := q.MergeDuplicateTrickListNotes(ctx, dbgen.MergeDuplicateTrickListNotesParams{
		Target: target, Source: source, Now: now,
	})
	if err != nil {
		return err
	}
	for _, item := range duplicates {
		if err := q.MoveListItemTicks(ctx, dbgen.MoveListItemTicksParams{
			SourceItemID: item.SourceItemID, TargetItemID: item.TargetItemID,
		}); err != nil {
			return err
		}
		if err := redirectListItemEdges(ctx, q, item.TrickListID, item.SourceItemID, item.TargetItemID); err != nil {
			return err
		}
	}
	return q.SoftDeleteTrickListItemsOf(ctx, dbgen.SoftDeleteTrickListItemsOfParams{TrickID: source, DeletedAt: now, DeletedBy: owner})
}

// redirectListItemEdges gives the surviving graph priority. Redirected
// edges are considered in creation order, with ties broken by item IDs.
func redirectListItemEdges(ctx context.Context, q *dbgen.Queries, listID, source, target pgtype.UUID) error {
	rows, err := q.ListTrickListEdges(ctx, listID)
	if err != nil {
		return err
	}
	edges := make([]ListEdge, 0, len(rows))
	for _, row := range rows {
		if row.FromItemID != source && row.ToItemID != source {
			edges = append(edges, ListEdge{From: row.FromItemID, To: row.ToItemID})
		}
	}
	for _, row := range rows {
		edge := ListEdge{From: row.FromItemID, To: row.ToItemID}
		switch source {
		case edge.From:
			edge.From = target
		case edge.To:
			edge.To = target
		default:
			continue
		}
		if slices.Contains(edges, edge) || reaches(edges, edge.To, edge.From) {
			continue
		}
		if err := q.AddTrickListEdge(ctx, dbgen.AddTrickListEdgeParams{
			TrickListID: listID, FromItemID: edge.From, ToItemID: edge.To,
			CreatedAt: row.CreatedAt, CreatedBy: row.CreatedBy,
		}); err != nil {
			return err
		}
		edges = append(edges, edge)
	}
	return q.RemoveTrickListEdgesOfItem(ctx, dbgen.RemoveTrickListEdgesOfItemParams{TrickListID: listID, FromItemID: source})
}

// guardKey is what practice_log_guard keeps apart on one trick: a summary
// can't share it with any other log.
type guardKey struct {
	user, session pgtype.UUID
	metric        dbgen.Metric
	prop          dbgen.NullPropKind
}

// mergeLogs prepares the logs for moving: where the tricks' logs of one
// (user, session, metric, prop) include a summary and come from more than one
// trick, they become a single summary on the target, so the plain move
// afterwards can't put a summary next to another log.
func mergeLogs(ctx context.Context, q *dbgen.Queries, owner, target pgtype.UUID, sources []pgtype.UUID, now pgtype.Timestamptz) error {
	logs, err := q.ListLogsForTrickMerge(ctx, dbgen.ListLogsForTrickMergeParams{Target: target, Sources: sources})
	if err != nil {
		return fmt.Errorf("trick merge: list logs: %w", err)
	}
	groups := map[guardKey][]dbgen.PracticeLog{}
	var order []guardKey
	for _, l := range logs {
		k := guardKey{l.UserID, l.SessionID, l.Metric, l.Prop}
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
		ID: group[keep].ID, TrickID: target, Attempts: attempts, PerformedAt: performedAt, UpdatedAt: now,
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
	notes, err := q.ListTrickNotesOf(ctx, dbgen.ListTrickNotesOfParams{Target: target, Sources: sources})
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
	user                   pgtype.UUID
	metric, stat           string
	target, description    string
	side                   dbgen.NullHandSide
	window                 int32
	hasWindow, hasDeadline bool
	deadline               time.Time
}

func keyOfGoal(g dbgen.Goal) goalKey {
	k := goalKey{
		user: g.UserID, metric: string(g.Metric.Metric), stat: string(g.Stat.GoalStat),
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
func dedupeGoals(ctx context.Context, q *dbgen.Queries, owner, target pgtype.UUID, users []pgtype.UUID, now pgtype.Timestamptz) error {
	goals, err := q.ListLiveGoalsOfTrick(ctx, dbgen.ListLiveGoalsOfTrickParams{TrickID: target, Users: users})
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
