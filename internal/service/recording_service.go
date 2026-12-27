package service

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/limits"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// RecordingService takes in the sessions a watch or another app recorded, and
// what the juggler still has to say about them: which trick a run was, and
// whether a new best is one.
type RecordingService struct {
	db     TxBeginner
	q      *dbgen.Queries
	tricks *TrickService
}

// NewRecordingService constructs a RecordingService.
func NewRecordingService(db TxBeginner, q *dbgen.Queries, tricks *TrickService) *RecordingService {
	return &RecordingService{db: db, q: q, tricks: tricks}
}

// RecordingResult says what an import did.
type RecordingResult struct {
	// SessionID is the session the runs went to; invalid for a session
	// without runs, which is not kept, and for one the juggler deleted.
	SessionID pgtype.UUID
	Added     int
	// Skipped are the runs that were there already.
	Skipped int
	// Unsorted are those of the added that wait for a trick.
	Unsorted int
}

// ImportFile takes in a session from a file, which holds all of it: one that
// does not say when it ended did so with its last run.
func (s *RecordingService) ImportFile(ctx context.Context, owner pgtype.UUID, r Recording) (RecordingResult, error) {
	if r.EndedAt == nil {
		r.EndedAt = new(r.lastRunEnd())
	}
	return s.Import(ctx, owner, r)
}

// lastRunEnd is when the last run of the document was over.
func (r *Recording) lastRunEnd() time.Time {
	end := r.StartedAt
	for _, run := range r.Runs {
		at := r.performedAt(run)
		if run.Seconds != nil {
			at = at.Add(time.Duration(*run.Seconds * float64(time.Second)))
		}
		if at.After(end) {
			end = at
		}
	}
	return end
}

// Import takes in a session or a piece of one, all or nothing. A run that is
// there already, by its number, is skipped, so a document can be sent again.
//
// It does not fail over what the recorder could not know: a plan that is
// started, practised or gone by now gives the session one of its own, and a
// run whose trick is unknown waits unsorted. A session the juggler deleted
// stays deleted.
func (s *RecordingService) Import(ctx context.Context, owner pgtype.UUID, r Recording) (RecordingResult, error) {
	if err := checkSessionTimes(r.StartedAt, nil, time.Now()); err != nil {
		return RecordingResult{}, err
	}
	if r.EndedAt != nil {
		end := sessionEnd(r.StartedAt, *r.EndedAt)
		if err := checkSessionTimes(r.StartedAt, &end, time.Now()); err != nil {
			return RecordingResult{}, err
		}
		r.EndedAt = &end
	}
	var result RecordingResult
	err := inAccountTx(ctx, s.db, s.q, owner, func(q *dbgen.Queries, _ pgx.Tx) error {
		result = RecordingResult{}
		session, err := q.GetRecordedSession(ctx, dbgen.GetRecordedSessionParams{
			UserID: owner, RecorderSessionID: pgtype.Text{String: r.ID, Valid: true},
		})
		switch {
		case errors.Is(err, pgx.ErrNoRows):
			if len(r.Runs) == 0 {
				return nil
			}
			if session, err = createRecordedSession(ctx, q, owner, r); err != nil {
				return err
			}
		case err != nil:
			return fmt.Errorf("recording: get session: %w", err)
		case session.DeletedAt.Valid:
			result.Skipped = len(r.Runs)
			return nil
		default:
			if session, err = extendRecordedSession(ctx, q, session, r); err != nil {
				return err
			}
		}
		result.SessionID = session.ID
		if err := importRuns(ctx, q, owner, session, r, &result); err != nil {
			return err
		}
		if result.Unsorted > 0 {
			waiting, err := q.CountUnsortedRuns(ctx, owner)
			if err != nil {
				return fmt.Errorf("recording: count unsorted runs: %w", err)
			}
			if waiting > limits.UnsortedRuns {
				return limits.StorageError{Resource: "unsorted runs", Capacity: limits.UnsortedRuns}
			}
		}
		_, err = gradeSession(ctx, q, owner, session)
		return err
	})
	if err != nil {
		return RecordingResult{}, err
	}
	return result, nil
}

// sessionEnd is end as a session may have it: a moment after the start.
func sessionEnd(start, end time.Time) time.Time {
	if earliest := start.Add(time.Second); end.Before(earliest) {
		return earliest
	}
	return end
}

// runsEnd is when a session ended as far as its runs so far say, within the
// times a session may have.
func (r *Recording) runsEnd(start time.Time) time.Time {
	end := r.lastRunEnd()
	for _, latest := range []time.Time{start.Add(MaxSessionLength), time.Now()} {
		if end.After(latest) {
			end = latest
		}
	}
	return sessionEnd(start, end)
}

// createRecordedSession makes the session of a recording: the plan it was
// practised from if that is still one, else a session of its own.
func createRecordedSession(ctx context.Context, q *dbgen.Queries, owner pgtype.UUID, r Recording) (dbgen.PracticeSession, error) {
	end, recorderEnd := r.runsEnd(r.StartedAt), pgtype.Timestamptz{}
	if r.EndedAt != nil {
		end, recorderEnd = *r.EndedAt, requiredTimestamptz(*r.EndedAt)
	}
	device := r.device()
	var plan pgtype.UUID
	if err := plan.Scan(r.PlanID); err == nil && plan.Valid {
		session, err := q.PractisePlanOnRecorder(ctx, dbgen.PractisePlanOnRecorderParams{
			ID: plan, UserID: owner, StartedAt: requiredTimestamptz(r.StartedAt), EndedAt: requiredTimestamptz(end),
			RecorderSessionID: pgtype.Text{String: r.ID, Valid: true}, RecorderDevice: nonEmptyText(&device),
			RecorderWrist: r.wrist(), RecorderEndedAt: recorderEnd, Now: requiredTimestamptz(time.Now()),
		})
		if err == nil {
			return session, nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return dbgen.PracticeSession{}, fmt.Errorf("recording: practise plan: %w", err)
		}
	}
	session, err := q.CreateRecordedSession(ctx, dbgen.CreateRecordedSessionParams{
		ID: newV7(), UserID: owner, StartedAt: requiredTimestamptz(r.StartedAt), EndedAt: requiredTimestamptz(end),
		RecorderSessionID: pgtype.Text{String: r.ID, Valid: true}, RecorderDevice: nonEmptyText(&device),
		RecorderWrist: r.wrist(), RecorderEndedAt: recorderEnd, Now: requiredTimestamptz(time.Now()),
	})
	if err != nil {
		return dbgen.PracticeSession{}, fmt.Errorf("recording: create session: %w", err)
	}
	return session, nil
}

// extendRecordedSession moves the end of a session that is there already: to
// a later end the recorder sent, or to the last run while it has sent none. A
// repeat changes nothing, so an end the juggler corrected stays.
func extendRecordedSession(ctx context.Context, q *dbgen.Queries, session dbgen.PracticeSession, r Recording) (dbgen.PracticeSession, error) {
	params := dbgen.SetRecordedSessionEndParams{
		ID: session.ID, RecorderEndedAt: session.RecorderEndedAt, Now: requiredTimestamptz(time.Now()),
	}
	start := session.StartedAt.Time
	switch {
	case r.EndedAt != nil:
		if session.RecorderEndedAt.Valid && !r.EndedAt.After(session.RecorderEndedAt.Time) {
			return session, nil
		}
		params.RecorderEndedAt = requiredTimestamptz(*r.EndedAt)
		params.EndedAt = requiredTimestamptz(sessionEnd(start, *r.EndedAt))
		if r.EndedAt.Sub(start) > MaxSessionLength {
			params.EndedAt = session.EndedAt // the juggler moved the start
		}
	case session.RecorderEndedAt.Valid || !r.runsEnd(start).After(session.EndedAt.Time):
		return session, nil
	default:
		params.EndedAt = requiredTimestamptz(r.runsEnd(start))
	}
	updated, err := q.SetRecordedSessionEnd(ctx, params)
	if err != nil {
		return dbgen.PracticeSession{}, fmt.Errorf("recording: move end: %w", err)
	}
	return updated, nil
}

// importRuns stores the runs a session does not have yet, those of a known
// trick as logs too.
func importRuns(ctx context.Context, q *dbgen.Queries, owner pgtype.UUID, session dbgen.PracticeSession, r Recording, result *RecordingResult) error {
	numbers := make([]int64, len(r.Runs))
	for i, run := range r.Runs {
		numbers[i] = int64(run.N)
	}
	stored, err := q.ListRecordedRunNumbers(ctx, dbgen.ListRecordedRunNumbersParams{SessionID: session.ID, Numbers: numbers})
	if err != nil {
		return fmt.Errorf("recording: list runs: %w", err)
	}
	have := make(map[int64]bool, len(stored))
	for _, n := range stored {
		have[n] = true
	}
	var runs []dbgen.CreateRecordedRunParams
	tricks := map[string]*recordedTrick{}
	for _, run := range r.Runs {
		if have[int64(run.N)] {
			result.Skipped++
			continue
		}
		have[int64(run.N)] = true
		row, err := recordedRunRow(session.ID, run, r.performedAt(run))
		if err != nil {
			return err
		}
		runs = append(runs, row)
		if _, seen := tricks[run.TrickID]; !seen && run.TrickID != "" {
			if tricks[run.TrickID], err = findRecordedTrick(ctx, q, owner, run.TrickID); err != nil {
				return err
			}
		}
	}
	writer, err := newRunLogger(ctx, q, owner, session, tricks)
	if err != nil {
		return err
	}
	for _, run := range runs {
		// Next to a summary of the trick the session takes no single run.
		// That is for the juggler to resolve, not a reason to refuse it.
		if trick := tricks[run.TrickRef.String]; trick != nil && !writer.summarised(trick, run.PropType.String) {
			log, err := writer.write(ctx, dbgen.RecordedRun{
				N: run.N, PerformedAt: run.PerformedAt, Seconds: run.Seconds, Catches: run.Catches,
				HandCatches: run.HandCatches, PropType: run.PropType,
			}, trick)
			if err != nil {
				return err
			}
			run.LogID, run.SettledAt = log.ID, log.CreatedAt
		} else {
			result.Unsorted++
		}
		if err := q.CreateRecordedRun(ctx, run); err != nil {
			return fmt.Errorf("recording: store run: %w", err)
		}
		result.Added++
	}
	return nil
}

func recordedRunRow(session pgtype.UUID, run recordingRun, performedAt time.Time) (dbgen.CreateRecordedRunParams, error) {
	seconds, err := optionalNumericFromFloat64(run.Seconds)
	if err != nil {
		return dbgen.CreateRecordedRunParams{}, fmt.Errorf("recording: seconds: %w", err)
	}
	count := func(c *whole) pgtype.Int4 {
		if c == nil {
			return pgtype.Int4{}
		}
		return pgtype.Int4{Int32: int32(*c), Valid: true} //nolint:gosec // checked against maxCatches
	}
	row := dbgen.CreateRecordedRunParams{
		SessionID: session, N: int64(run.N), PerformedAt: requiredTimestamptz(performedAt),
		Seconds: seconds, Catches: count(run.Catches), HandCatches: count(run.HandCatches),
		TrickRef: nonEmptyText(&run.TrickID), Name: nonEmptyText(&run.Name),
		Siteswap: nonEmptyText(&run.Siteswap), PropType: nonEmptyText(&run.PropType),
	}
	if run.Props != nil {
		row.Props = pgtype.Int2{Int16: int16(*run.Props), Valid: true} //nolint:gosec // at most 50
	}
	return row, nil
}

// recordedTrick is a trick runs are logged for.
type recordedTrick struct {
	dbgen.Trick
	siteswap string
}

// findRecordedTrick is the trick a recorder's trickId stands for, nil when
// the user can read none of that id. One merged since the recorder fetched it
// is the trick it went into.
func findRecordedTrick(ctx context.Context, q *dbgen.Queries, user pgtype.UUID, ref string) (*recordedTrick, error) {
	var id pgtype.UUID
	if err := id.Scan(ref); err != nil || !id.Valid {
		return nil, nil //nolint:nilerr // another log's id: no trick here
	}
	trick, err := loadRecordedTrick(ctx, q, user, id)
	if !errors.Is(err, ErrNotFound) {
		return trick, err
	}
	target, err := q.ResolveMergedTrick(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("recording: resolve merged trick: %w", err)
	}
	trick, err = loadRecordedTrick(ctx, q, user, target)
	if errors.Is(err, ErrNotFound) {
		return nil, nil
	}
	return trick, err
}

func loadRecordedTrick(ctx context.Context, q *dbgen.Queries, user, id pgtype.UUID) (*recordedTrick, error) {
	trick, err := readableTrick(ctx, q, user, id)
	if err != nil {
		return nil, err
	}
	found := &recordedTrick{Trick: trick}
	if trick.SiteswapID.Valid {
		ss, err := q.GetSiteswap(ctx, trick.SiteswapID)
		if err != nil {
			return nil, fmt.Errorf("recording: get siteswap: %w", err)
		}
		found.siteswap = ss.Notation
	}
	return found, nil
}

// readingKey is what a best, and a session's one summary, is kept per.
type readingKey struct {
	trick  pgtype.UUID
	metric dbgen.Metric
	prop   dbgen.NullPropKind
}

// trickBests is the user's best of each trick that has one, per metric and
// the prop its logs count as.
func trickBests(ctx context.Context, q *dbgen.Queries, user pgtype.UUID, tricks []pgtype.UUID) (map[readingKey]float64, error) {
	rows, err := q.ListTrickBests(ctx, dbgen.ListTrickBestsParams{UserID: user, TrickIds: tricks})
	if err != nil {
		return nil, fmt.Errorf("list bests: %w", err)
	}
	bests := make(map[readingKey]float64, len(rows))
	for _, b := range rows {
		bests[readingKey{b.TrickID, b.Metric, b.Prop}] = floatOrZero(b.Best)
	}
	return bests, nil
}

// runLogger turns recorded runs into logs of one session.
type runLogger struct {
	q         *dbgen.Queries
	owner     pgtype.UUID
	session   dbgen.PracticeSession
	bests     map[readingKey]float64
	summaries map[readingKey]bool
}

func newRunLogger(ctx context.Context, q *dbgen.Queries, owner pgtype.UUID, session dbgen.PracticeSession, tricks map[string]*recordedTrick) (*runLogger, error) {
	l := &runLogger{q: q, owner: owner, session: session, summaries: map[readingKey]bool{}}
	var ids []pgtype.UUID
	for _, t := range tricks {
		if t != nil {
			ids = append(ids, t.ID)
		}
	}
	if len(ids) == 0 {
		return l, nil
	}
	var err error
	if l.bests, err = trickBests(ctx, q, owner, ids); err != nil {
		return nil, err
	}
	summaries, err := q.ListSessionSummaryKeys(ctx, session.ID)
	if err != nil {
		return nil, fmt.Errorf("recording: list summaries: %w", err)
	}
	for _, s := range summaries {
		l.summaries[readingKey{s.TrickID, s.Metric, s.Prop}] = true
	}
	return l, nil
}

// summarised reports whether the session holds a summary of the trick, which
// practice_log_guard keeps single runs away from.
func (l *runLogger) summarised(t *recordedTrick, propType string) bool {
	prop := importProp(propType, "")
	return l.summaries[readingKey{t.ID, dbgen.MetricCatches, prop}] || l.summaries[readingKey{t.ID, dbgen.MetricDuration, prop}]
}

// write logs a run of trick: a catches log, with its time if that was
// measured, or a duration log. One that would be a new best is marked, to be
// confirmed first.
func (l *runLogger) write(ctx context.Context, run dbgen.RecordedRun, trick *recordedTrick) (dbgen.PracticeLog, error) {
	metric, value := dbgen.MetricCatches, 0
	switch {
	case run.Catches.Valid:
		value = int(run.Catches.Int32)
	case run.HandCatches.Valid && (run.HandCatches.Int32 > 0 || !run.Seconds.Valid):
		value = totalCatches(int(run.HandCatches.Int32), trick.siteswap, l.session.RecorderWrist)
	default:
		metric = dbgen.MetricDuration
	}
	amount, err := numericFromFloat64(float64(value))
	if err != nil {
		return dbgen.PracticeLog{}, fmt.Errorf("recording: catches: %w", err)
	}
	seconds := run.Seconds
	if metric == dbgen.MetricDuration {
		amount, seconds = run.Seconds, pgtype.Numeric{}
	}
	prop := importProp(run.PropType.String, "")
	now := requiredTimestamptz(time.Now())
	log, err := l.q.CreateLog(ctx, dbgen.CreateLogParams{
		ID: newV7(), UserID: l.owner, SessionID: l.session.ID, TrickID: trick.ID,
		Metric: metric, Grain: dbgen.GrainObservation, Attempts: 1,
		SumValue: amount, MaxValue: amount, MinValue: amount, DurationSeconds: seconds,
		PerformedAt: run.PerformedAt, CreatedAt: now, CreatedBy: l.owner, Prop: prop,
		BestUnconfirmed: l.newBest(trick, metric, floatOrZero(amount), numericToFloat64(seconds), prop),
	})
	if err != nil {
		return dbgen.PracticeLog{}, dbError("recording: create log", err)
	}
	return log, nil
}

// newBest reports whether a run beats the trick's best, or is its first. A
// counted run is a new best by its time only where the trick has a best time:
// for one always counted so far, every run would be.
func (l *runLogger) newBest(trick *recordedTrick, metric dbgen.Metric, value float64, seconds *float64, prop dbgen.NullPropKind) bool {
	if !prop.Valid {
		prop = trick.Prop
	}
	best, known := l.bests[readingKey{trick.ID, metric, prop}]
	if value > best || (!known && value > 0) {
		return true
	}
	bestTime, timed := l.bests[readingKey{trick.ID, dbgen.MetricDuration, prop}]
	return seconds != nil && timed && *seconds > bestTime
}

// UnsortedRuns is a session's runs that say the same about their trick, which
// is none we know. They are sorted together.
type UnsortedRuns struct {
	SessionID pgtype.UUID
	Name      string
	Siteswap  string
	Props     int
	PropType  string
	Runs      []dbgen.RecordedRun
	// Suggestion is the trick they may be, nil for no idea.
	Suggestion *TrickView
}

// Prop is the kind of prop the runs were made with, as far as it is one we
// know.
func (u UnsortedRuns) Prop() dbgen.NullPropKind { return importProp(u.PropType, "") }

// Unsorted lists the user's runs that wait for a trick, in groups, the newest
// session's first.
func (s *RecordingService) Unsorted(ctx context.Context, owner pgtype.UUID) ([]UnsortedRuns, error) {
	runs, err := s.q.ListUnsortedRuns(ctx, owner)
	if err != nil {
		return nil, fmt.Errorf("recording: list unsorted runs: %w", err)
	}
	type groupKey struct {
		session                  pgtype.UUID
		ref, name, siteswap, typ string
		props                    int16
	}
	groups := []UnsortedRuns{}
	index := map[groupKey]int{}
	for _, r := range runs {
		k := groupKey{r.SessionID, r.TrickRef.String, r.Name.String, r.Siteswap.String, r.PropType.String, r.Props.Int16}
		i, ok := index[k]
		if !ok {
			i = len(groups)
			index[k] = i
			groups = append(groups, UnsortedRuns{
				SessionID: r.SessionID, Name: k.name, Siteswap: k.siteswap, Props: int(k.props), PropType: k.typ,
			})
		}
		groups[i].Runs = append(groups[i].Runs, r)
	}
	if err := s.suggest(ctx, owner, groups); err != nil {
		return nil, err
	}
	return groups, nil
}

// suggest finds the trick each group may be, by its name or else its
// siteswap: one of the user's own, or the one community trick that fits.
func (s *RecordingService) suggest(ctx context.Context, owner pgtype.UUID, groups []UnsortedRuns) error {
	if len(groups) == 0 {
		return nil
	}
	owned, err := s.q.ListTricksByOwner(ctx, owner)
	if err != nil {
		return fmt.Errorf("recording: list tricks: %w", err)
	}
	keys := make([]importMatchKey, len(groups))
	for i, g := range groups {
		name := g.Name
		if name == "" {
			name = g.Siteswap
		}
		keys[i] = practiceImportKey(name, g.Siteswap)
		if g.Props > 0 {
			keys[i].props = g.Props
		}
	}
	community, err := findCommunityMatches(ctx, s.q, keys)
	if err != nil {
		return err
	}
	found := make([]pgtype.UUID, len(groups))
	for i, g := range groups {
		if own, err := ownTrickFor(ctx, s.q, owner, owned, g); err != nil {
			return err
		} else if own.Valid {
			found[i] = own
		} else if match := matchPracticeImport(keys[i], community.byPattern, community.byName); match != nil {
			found[i] = match.ID
		}
	}
	views, err := s.tricks.readableViewsByID(ctx, owner, found)
	if err != nil {
		return err
	}
	for i := range groups {
		groups[i].Suggestion = views[found[i]]
	}
	return nil
}

// ownTrickFor is the user's own trick with the group's name, or for a group
// without a name of its own the one with its siteswap.
func ownTrickFor(ctx context.Context, q *dbgen.Queries, owner pgtype.UUID, owned []dbgen.Trick, g UnsortedRuns) (pgtype.UUID, error) {
	if g.Name != "" {
		for _, t := range owned {
			fits := g.Props == 0 || !t.NumProps.Valid || int(t.NumProps.Int16) == g.Props
			if t.Name.Valid && fits && strings.EqualFold(t.Name.String, strings.Join(strings.Fields(g.Name), " ")) {
				return t.ID, nil
			}
		}
	}
	if g.Siteswap == "" || (g.Name != "" && !strings.EqualFold(g.Name, g.Siteswap)) {
		return pgtype.UUID{}, nil
	}
	trick, err := findForSiteswap(ctx, q, owner, g.Siteswap)
	return trick.ID, err
}

// Sort makes unsorted runs of a session logs of a trick, all or none. Those
// among numbers that are sorted already are left alone.
func (s *RecordingService) Sort(ctx context.Context, owner, sessionID pgtype.UUID, numbers []int64, trickID pgtype.UUID) ([]dbgen.PracticeLog, error) {
	session, err := ownedSession(ctx, s.q, owner, sessionID)
	if err != nil {
		return nil, err
	}
	logs := []dbgen.PracticeLog{}
	err = inAccountTx(ctx, s.db, s.q, owner, func(q *dbgen.Queries, _ pgx.Tx) error {
		trick, err := loadRecordedTrick(ctx, q, owner, trickID)
		if err != nil {
			return err
		}
		runs, err := q.LockUnsortedRuns(ctx, dbgen.LockUnsortedRunsParams{SessionID: sessionID, Numbers: numbers})
		if err != nil {
			return fmt.Errorf("recording: lock runs: %w", err)
		}
		writer, err := newRunLogger(ctx, q, owner, session, map[string]*recordedTrick{"": trick})
		if err != nil {
			return err
		}
		for _, run := range runs {
			log, err := writer.write(ctx, run, trick)
			if err != nil {
				return err
			}
			if err := q.SettleRecordedRun(ctx, dbgen.SettleRecordedRunParams{
				SessionID: sessionID, N: run.N, LogID: log.ID, Now: log.CreatedAt,
			}); err != nil {
				return fmt.Errorf("recording: settle run: %w", err)
			}
			logs = append(logs, log)
		}
		_, err = gradeSession(ctx, q, owner, session)
		return err
	})
	if err != nil {
		return nil, err
	}
	return logs, nil
}

// Discard throws unsorted runs of a session away.
func (s *RecordingService) Discard(ctx context.Context, owner, sessionID pgtype.UUID, numbers []int64) error {
	if _, err := ownedSession(ctx, s.q, owner, sessionID); err != nil {
		return err
	}
	return inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		runs, err := q.LockUnsortedRuns(ctx, dbgen.LockUnsortedRunsParams{SessionID: sessionID, Numbers: numbers})
		if err != nil {
			return fmt.Errorf("recording: lock runs: %w", err)
		}
		for _, run := range runs {
			if err := q.SettleRecordedRun(ctx, dbgen.SettleRecordedRunParams{
				SessionID: sessionID, N: run.N, Now: requiredTimestamptz(time.Now()),
			}); err != nil {
				return fmt.Errorf("recording: discard run: %w", err)
			}
		}
		return nil
	})
}

// ConfirmBest lets a run count as a best, with every lower one of the trick
// that waits, and returns the logs it changed. The trick is graded now in the
// sessions that waited for this.
func (s *RecordingService) ConfirmBest(ctx context.Context, owner, logID pgtype.UUID) ([]dbgen.PracticeLog, error) {
	log, err := (&PracticeLogService{q: s.q}).getOwned(ctx, owner, logID)
	if err != nil {
		return nil, err
	}
	logs := []dbgen.PracticeLog{}
	err = inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		var err error
		logs, err = q.ConfirmBest(ctx, dbgen.ConfirmBestParams{ID: logID, UserID: owner, Now: requiredTimestamptz(time.Now())})
		if err != nil {
			return fmt.Errorf("recording: confirm best: %w", err)
		}
		// The lower ones may be from other sessions. A schedule moves on from
		// one session to the next, so the oldest goes first.
		waited := append(slices.Clone(logs), log)
		slices.SortFunc(waited, func(a, b dbgen.PracticeLog) int { return a.PerformedAt.Time.Compare(b.PerformedAt.Time) })
		graded := map[pgtype.UUID]bool{}
		for _, l := range waited {
			if graded[l.SessionID] {
				continue
			}
			graded[l.SessionID] = true
			if err := gradeSessionOf(ctx, q, owner, l); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return logs, nil
}

// gradeSessionOf grades the ended session of a log whose best was waited for.
func gradeSessionOf(ctx context.Context, q *dbgen.Queries, owner pgtype.UUID, log dbgen.PracticeLog) error {
	if !log.SessionID.Valid {
		return nil
	}
	session, err := ownedSession(ctx, q, owner, log.SessionID)
	if err != nil || !session.EndedAt.Valid {
		return err
	}
	_, err = gradeSession(ctx, q, owner, session)
	return err
}
