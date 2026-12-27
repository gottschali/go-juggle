package service

import (
	"bytes"
	"context"
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"math"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/pkg/siteswap"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// ErrInvalidImport wraps why an import file or plan was refused.
var ErrInvalidImport = errors.New("invalid import")

// ImportRecord is one row of a practice-records CSV, as exported by
// juggling-records.com or The Juggling Edge: a trick and one result for
// it, catches and/or a duration.
type ImportRecord struct {
	// Line is the row's line in the file, for messages.
	Line      int
	TrickName string
	Catches   *float64
	// Duration is in seconds.
	Duration *float64
	Date     time.Time
	Note     string
	VideoURL string
	// Prop is what the result was juggled with: the file's prop column, else
	// the trick name's ("3 club cascade"); unset when neither says.
	Prop dbgen.NullPropKind
}

// importField is a column of a practice-records CSV this reads.
type importField int

const (
	fieldName importField = iota
	fieldCatches
	fieldDuration
	fieldDate
	fieldNote
	fieldVideo
	fieldLogged
	fieldProp
)

// importColumns maps a normalized CSV header (lowercase letters only) to
// the field it fills.
var importColumns = map[string]importField{
	"trickname": fieldName, "trick": fieldName, "name": fieldName,
	"catches":  fieldCatches,
	"duration": fieldDuration, "time": fieldDuration,
	"date":  fieldDate,
	"notes": fieldNote, "note": fieldNote, "comment": fieldNote, "comments": fieldNote,
	"videourl": fieldVideo, "video": fieldVideo,
	"logged":           fieldLogged,
	practicePropColumn: fieldProp, "proptype": fieldProp,
}

// importPropWords maps a prop as files write it, singular and lowercase,
// to the prop it is.
var importPropWords = map[string]dbgen.PropKind{
	"ball": dbgen.PropKindBalls, "b": dbgen.PropKindBalls,
	"club": dbgen.PropKindClubs, "c": dbgen.PropKindClubs,
	"ring": dbgen.PropKindRings, "r": dbgen.PropKindRings,
	"diabolo": dbgen.PropKindDiabolo, "poi": dbgen.PropKindPoi, "hoop": dbgen.PropKindHoop,
	"bounce": dbgen.PropKindBounce, "bounceball": dbgen.PropKindBounce, "plate": dbgen.PropKindPlates,
}

var importPropName = regexp.MustCompile(`(?i)^(\d+)\s*(balls?|clubs?|rings?|[bcr])\s+`)

// withoutProp is a trick name without the prop after its count: "3 club
// cascade" and "3 ball cascade" are both "3 cascade", one trick for every
// prop.
func withoutProp(name string) string {
	return importPropName.ReplaceAllString(strings.Join(strings.Fields(name), " "), "${1} ")
}

// importProp reads a prop column's value, else the prop a trick name starts
// with after its count; unset for anything else.
func importProp(column, name string) dbgen.NullPropKind {
	word := nonLetters.ReplaceAllString(strings.ToLower(column), "")
	if word == "" {
		if m := importPropName.FindStringSubmatch(strings.TrimSpace(name)); m != nil {
			word = strings.ToLower(m[2])
		}
	}
	kind, ok := importPropWords[word]
	if !ok && len(word) > 1 {
		kind, ok = importPropWords[strings.TrimSuffix(word, "s")]
	}
	return dbgen.NullPropKind{PropKind: kind, Valid: ok}
}

var nonLetters = regexp.MustCompile(`[^a-z]`)

// ParseRecordsCSV reads a practice-records CSV. The header names the
// columns (any order, any case); only the trick name is required. Commas,
// semicolons, or tabs separate fields, whichever the header uses. Rows
// that can't be read are returned as skipped with the reason, rather than
// failing the whole file.
func ParseRecordsCSV(r io.Reader) (records []ImportRecord, skipped []ImportSkip, err error) {
	data, err := io.ReadAll(r)
	if err != nil {
		return nil, nil, fmt.Errorf("%w: %w", ErrInvalidImport, err)
	}
	data = bytes.TrimPrefix(data, []byte("\xef\xbb\xbf")) // a UTF-8 byte order mark
	firstLine, _, _ := bytes.Cut(data, []byte("\n"))
	reader := csv.NewReader(bytes.NewReader(data))
	reader.Comma = detectDelimiter(string(firstLine))
	reader.FieldsPerRecord = -1
	reader.TrimLeadingSpace = true

	header, err := reader.Read()
	if err != nil {
		return nil, nil, fmt.Errorf("%w: no header row: %w", ErrInvalidImport, err)
	}
	columns := map[importField]int{}
	for i, h := range header {
		if field, ok := importColumns[nonLetters.ReplaceAllString(strings.ToLower(h), "")]; ok {
			if _, seen := columns[field]; !seen {
				columns[field] = i
			}
		}
	}
	if _, ok := columns[fieldName]; !ok {
		return nil, nil, fmt.Errorf("%w: no trick name column (expected a header like \"Trick Name\")", ErrInvalidImport)
	}

	for {
		row, err := reader.Read()
		if errors.Is(err, io.EOF) {
			break
		}
		line, _ := reader.FieldPos(0)
		if err != nil {
			skipped = append(skipped, ImportSkip{Line: line, Reason: err.Error()})
			continue
		}
		record, reason := parseRecordRow(row, columns)
		if reason != "" {
			if record.TrickName != "" || strings.TrimSpace(strings.Join(row, "")) != "" {
				skipped = append(skipped, ImportSkip{Line: line, Reason: reason})
			}
			continue
		}
		record.Line = line
		records = append(records, record)
	}
	return records, skipped, nil
}

// detectDelimiter picks whichever of comma, semicolon, or tab the header
// line has most of.
func detectDelimiter(header string) rune {
	best, bestCount := ',', strings.Count(header, ",")
	for _, d := range []rune{';', '\t'} {
		if n := strings.Count(header, string(d)); n > bestCount {
			best, bestCount = d, n
		}
	}
	return best
}

// parseRecordRow reads one data row, returning why it can't be used if so.
func parseRecordRow(row []string, columns map[importField]int) (ImportRecord, string) {
	cell := func(field importField) string {
		i, ok := columns[field]
		if !ok || i >= len(row) {
			return ""
		}
		return strings.TrimSpace(row[i])
	}
	record := ImportRecord{TrickName: cell(fieldName), Note: cell(fieldNote), VideoURL: normalizeVideoURL(cell(fieldVideo))}
	if record.TrickName == "" {
		return record, "no trick name"
	}
	record.Prop = importProp(cell(fieldProp), record.TrickName)
	if s := cell(fieldCatches); s != "" {
		n, err := strconv.ParseFloat(s, 64)
		if err != nil || n < 0 {
			return record, fmt.Sprintf("catches %q is not a number", s)
		}
		record.Catches = &n
	}
	if s := cell(fieldDuration); s != "" {
		seconds, err := parseDuration(s)
		if err != nil {
			return record, fmt.Sprintf("duration %q: %v", s, err)
		}
		record.Duration = &seconds
	}
	if record.Catches == nil && record.Duration == nil {
		return record, "neither catches nor a duration"
	}
	date := cell(fieldDate)
	if date == "" {
		date = cell(fieldLogged)
	}
	parsed, err := parseImportDate(date)
	if err != nil {
		return record, fmt.Sprintf("date %q: %v", date, err)
	}
	record.Date = parsed
	return record, ""
}

// parseDuration reads "1:02:03", "2:03", or plain seconds.
func parseDuration(s string) (float64, error) {
	parts := strings.Split(s, ":")
	if len(parts) > 3 {
		return 0, errors.New("expected h:mm:ss, m:ss, or seconds")
	}
	total := 0.0
	for _, p := range parts {
		n, err := strconv.ParseFloat(strings.TrimSpace(p), 64)
		if err != nil || n < 0 {
			return 0, errors.New("expected h:mm:ss, m:ss, or seconds")
		}
		total = total*60 + n
	}
	if total <= 0 {
		return 0, errors.New("must be longer than zero")
	}
	return total, nil
}

// parseImportDate reads the dates such exports use: ISO dates, with or
// without a time.
func parseImportDate(s string) (time.Time, error) {
	if s == "" {
		return time.Time{}, errors.New("missing")
	}
	for _, layout := range []string{time.DateOnly, time.DateTime, time.RFC3339, "2006/01/02", "02.01.2006"} {
		if t, err := time.Parse(layout, s); err == nil {
			return t, nil
		}
	}
	return time.Time{}, errors.New("expected a date like 2026-09-22")
}

// doubledScheme matches a link with its scheme written twice, as
// exported links sometimes are ("http://https://youtube.com/...").
var doubledScheme = regexp.MustCompile(`^https?://(https?://)`)

// normalizeVideoURL repairs a doubled scheme, and drops anything that
// isn't an http(s) link.
func normalizeVideoURL(s string) string {
	s = doubledScheme.ReplaceAllString(strings.TrimSpace(s), "$1")
	if !strings.HasPrefix(s, "http://") && !strings.HasPrefix(s, "https://") {
		return ""
	}
	return s
}

// ImportSkip is a row left out of an import, and why.
type ImportSkip struct {
	Line   int
	Reason string
}

// ImportLog is one result to log.
type ImportLog struct {
	Metric      dbgen.Metric
	Value       float64
	PerformedAt time.Time
	Prop        dbgen.NullPropKind
	// Duplicate marks a result the trick already has logged (same metric,
	// value, and day): most likely from importing the same file before.
	Duplicate bool
}

// ImportTrick is one trick of an import: a community or owned trick
// that its records go to, or a new one to create.
type ImportTrick struct {
	Name string
	// Siteswap is a best-effort guess from the name, "" for none.
	Siteswap string
	// Existing is the reviewed community or owned trick; invalid for a new trick.
	Existing     pgtype.UUID
	ExistingName string
	Community    bool
	Logs         []ImportLog
	Videos       []string
	// Notes are the records' notes, each prefixed with its date.
	Notes []string
}

// ImportPlan is what an import would add, for the user to review first.
type ImportPlan struct {
	Tricks  []ImportTrick
	Skipped []ImportSkip
}

// ImportService turns practice records from other trackers into tricks
// and logs: a plan to review first, then the import itself.
type ImportService struct {
	q  *dbgen.Queries
	db TxBeginner
}

// NewImportService constructs an ImportService.
func NewImportService(q *dbgen.Queries, db TxBeginner) *ImportService {
	return &ImportService{q: q, db: db}
}

// performedAt dates a record at noon of its day in loc: the records have
// no time of day, and noon keeps them on their day in nearby zones too.
func performedAt(date time.Time, loc *time.Location) time.Time {
	return time.Date(date.Year(), date.Month(), date.Day(), 12, 0, 0, 0, loc)
}

// logKey identifies a result for spotting one already logged, with its
// prop ("" for none).
func logKey(metric dbgen.Metric, value float64, at time.Time, loc *time.Location, prop dbgen.PropKind) string {
	return fmt.Sprintf("%s|%g|%s|%s", metric, math.Round(value*1000)/1000, at.In(loc).Format(time.DateOnly), prop)
}

// anyProp keys a logged result under every prop, for a row that names none.
const anyProp dbgen.PropKind = "*"

// alreadyLogged reports whether a result is among the logged ones. Where
// either names no prop, the prop doesn't tell them apart: the log may be
// from an import before props, the row from a file without them.
func alreadyLogged(have map[string]bool, l ImportLog, loc *time.Location) bool {
	key := func(p dbgen.PropKind) bool { return have[logKey(l.Metric, l.Value, l.PerformedAt, loc, p)] }
	if !l.Prop.Valid {
		return key(anyProp)
	}
	return key(l.Prop.PropKind) || key("")
}

type importMatchKey struct {
	name     string
	pattern  string
	props    int
	explicit bool
}

func practiceImportKey(raw, notation string) importMatchKey {
	pattern := CanonicalNotation(notation)
	name := strings.Join(strings.Fields(raw), " ")
	key := importMatchKey{
		name: strings.ToLower(communityMatchName(publicationName(raw, pattern))), pattern: pattern,
		explicit: siteswap.ExplicitNotationFromName(raw) != "",
	}
	if prefix := propPrefix.FindStringSubmatch(name); prefix != nil {
		key.props, _ = strconv.Atoi(prefix[1])
	}
	return key
}

// communityMatches are the community tricks some imported names and patterns
// may stand for.
type communityMatches struct {
	byPattern, byName map[string][]dbgen.Trick
	notation          map[pgtype.UUID]string
}

func findCommunityMatches(ctx context.Context, q *dbgen.Queries, keys []importMatchKey) (communityMatches, error) {
	patterns, names := []string{}, []string{}
	for _, key := range keys {
		if key.pattern != "" {
			patterns = append(patterns, key.pattern)
		}
		if key.name != "" && !key.explicit {
			names = append(names, key.name)
		}
	}
	rows, err := q.ListPracticeImportMatches(ctx, dbgen.ListPracticeImportMatchesParams{Patterns: patterns, Names: names})
	if err != nil {
		return communityMatches{}, fmt.Errorf("import: community matches: %w", err)
	}
	m := communityMatches{
		byPattern: map[string][]dbgen.Trick{}, byName: map[string][]dbgen.Trick{},
		notation: make(map[pgtype.UUID]string, len(rows)),
	}
	for _, row := range rows {
		row.Trick.NumProps = pgtype.Int2{Int16: row.NumProps, Valid: row.NumProps > 0}
		m.notation[row.Trick.ID] = row.Notation
		if row.Notation != "" {
			m.byPattern[row.Notation] = append(m.byPattern[row.Notation], row.Trick)
		}
		if row.Trick.Name.Valid {
			name := strings.ToLower(row.Trick.Name.String)
			m.byName[name] = append(m.byName[name], row.Trick)
		}
	}
	return m, nil
}

func matchPracticeImport(key importMatchKey, byPattern, byName map[string][]dbgen.Trick) *dbgen.Trick {
	if key.pattern != "" {
		if match := uniqueCommunityTrick(importPropsMatches(key.props, byPattern[key.pattern]), key.name); match != nil {
			return match
		}
	}
	if key.explicit || key.name == "" {
		return nil
	}
	return uniqueCommunityTrick(importPropsMatches(key.props, byName[key.name]), key.name)
}

func importPropsMatches(props int, candidates []dbgen.Trick) []dbgen.Trick {
	if props == 0 {
		return candidates
	}
	var matching []dbgen.Trick
	for _, trick := range candidates {
		if trick.NumProps.Valid && int(trick.NumProps.Int16) == props {
			matching = append(matching, trick)
		}
	}
	return matching
}

// loggedResults is the keys of what user has logged on a trick.
func (s *ImportService) loggedResults(ctx context.Context, user, trickID pgtype.UUID, loc *time.Location) (map[string]bool, error) {
	logged, err := s.q.ListLogsByTrick(ctx, dbgen.ListLogsByTrickParams{TrickID: trickID, UserID: user, Limit: 10000})
	if err != nil {
		return nil, fmt.Errorf("import: list logs: %w", err)
	}
	have := map[string]bool{}
	for _, l := range logged {
		if v := numericToFloat64(l.MaxValue); v != nil {
			have[logKey(l.Metric, *v, l.PerformedAt.Time, loc, l.Prop.PropKind)] = true
			have[logKey(l.Metric, *v, l.PerformedAt.Time, loc, anyProp)] = true
		}
	}
	return have, nil
}

// Plan groups records by trick, prefers an unambiguous community match, and
// marks results already logged against the selected trick. Nothing is written.
func (s *ImportService) Plan(ctx context.Context, owner pgtype.UUID, records []ImportRecord, skipped []ImportSkip, loc *time.Location) (ImportPlan, error) {
	owned, err := s.q.ListTricksByOwner(ctx, owner)
	if err != nil {
		return ImportPlan{}, fmt.Errorf("import: list tricks: %w", err)
	}
	byName := map[string]dbgen.Trick{}
	for _, t := range owned {
		if t.Name.Valid {
			byName[strings.ToLower(t.Name.String)] = t
		}
	}

	plan := ImportPlan{Skipped: skipped}
	index := map[string]int{}
	byBarePattern := map[string]int{}
	for _, r := range records {
		key := strings.ToLower(withoutProp(r.TrickName))
		i, seen := index[key]
		if !seen {
			guess := siteswap.GuessFromName(r.TrickName)
			match := practiceImportKey(r.TrickName, guess)
			bare := match.name == "" && match.pattern != ""
			if bare {
				i, seen = byBarePattern[match.pattern]
			}
			if !seen {
				i = len(plan.Tricks)
				plan.Tricks = append(plan.Tricks, ImportTrick{Name: r.TrickName, Siteswap: guess})
				if bare {
					byBarePattern[match.pattern] = i
				}
			}
			index[key] = i
		}
		trick := &plan.Tricks[i]
		// Rows of the same trick with another prop: name it for every prop.
		if !strings.EqualFold(trick.Name, r.TrickName) && strings.EqualFold(withoutProp(trick.Name), withoutProp(r.TrickName)) {
			trick.Name = withoutProp(r.TrickName)
		}
		at := performedAt(r.Date, loc)
		if r.Catches != nil {
			trick.Logs = append(trick.Logs, ImportLog{Metric: dbgen.MetricCatches, Value: *r.Catches, PerformedAt: at, Prop: r.Prop})
		}
		if r.Duration != nil {
			trick.Logs = append(trick.Logs, ImportLog{Metric: dbgen.MetricDuration, Value: *r.Duration, PerformedAt: at, Prop: r.Prop})
		}
		if r.VideoURL != "" && !slices.Contains(trick.Videos, r.VideoURL) {
			trick.Videos = append(trick.Videos, r.VideoURL)
		}
		if r.Note != "" {
			trick.Notes = append(trick.Notes, r.Date.Format(time.DateOnly)+": "+r.Note)
		}
	}

	keys := make([]importMatchKey, len(plan.Tricks))
	for i, trick := range plan.Tricks {
		keys[i] = practiceImportKey(trick.Name, trick.Siteswap)
	}
	community, err := findCommunityMatches(ctx, s.q, keys)
	if err != nil {
		return ImportPlan{}, err
	}

	for i := range plan.Tricks {
		trick := &plan.Tricks[i]
		key := keys[i]
		var owned dbgen.Trick
		if t, ok := byName[strings.ToLower(trick.Name)]; ok {
			owned = t
		} else if key.pattern != "" {
			if owned, err = findForSiteswap(ctx, s.q, owner, key.pattern); err != nil {
				return ImportPlan{}, err
			}
		}
		match := matchPracticeImport(key, community.byPattern, community.byName)

		// A community match wins, unless the records already went into the
		// user's own trick: importing them elsewhere would log them twice.
		var have map[string]bool
		if match != nil {
			if have, err = s.loggedResults(ctx, owner, match.ID, loc); err != nil {
				return ImportPlan{}, err
			}
		}
		// Another pattern-mate of a named record isn't its history.
		named, byItsName := byName[strings.ToLower(trick.Name)]
		if owned.ID.Valid && len(have) == 0 && (match == nil || (byItsName && named.ID == owned.ID) || key.name == "") {
			ownLogs, err := s.loggedResults(ctx, owner, owned.ID, loc)
			if err != nil {
				return ImportPlan{}, err
			}
			if match == nil || len(ownLogs) > 0 {
				match, have = nil, ownLogs
				trick.Existing, trick.ExistingName = owned.ID, owned.Name.String
			}
		}
		if match != nil {
			trick.Existing, trick.ExistingName = match.ID, match.Name.String
			trick.Siteswap = community.notation[match.ID]
			trick.Community = true
			if !match.Name.Valid {
				trick.ExistingName = trick.Siteswap
			}
		}
		for j := range trick.Logs {
			l := &trick.Logs[j]
			l.Duplicate = alreadyLogged(have, *l, loc)
		}
	}
	return plan, nil
}

// ImportResult counts what an import added.
type ImportResult struct {
	TricksCreated int
	TricksUpdated int
	LogsAdded     int
	LinksAdded    int
}

// Commit carries out a reviewed plan (Duplicate is ignored: the caller
// leaves out what it doesn't want), all or nothing. New tricks get tag,
// created if the user has no tag of that name; "" tags nothing. Videos
// become media links on private tricks. On community tricks, videos and
// notes are stored in the importer's private note.
func (s *ImportService) Commit(ctx context.Context, owner pgtype.UUID, tricks []ImportTrick, tag string) (ImportResult, error) {
	var result ImportResult
	err := inAccountTx(ctx, s.db, s.q, owner, func(q *dbgen.Queries, _ pgx.Tx) error {
		now := requiredTimestamptz(time.Now())
		tagID, err := importTag(ctx, q, owner, strings.TrimSpace(tag))
		if err != nil {
			return err
		}
		for _, t := range tricks {
			trickID := t.Existing
			community := false
			if trickID.Valid {
				existing, err := q.LockPracticeImportTrick(ctx, dbgen.LockPracticeImportTrickParams{ID: trickID, OwnerID: owner})
				if errors.Is(err, pgx.ErrNoRows) {
					return fmt.Errorf("%w: %q: the reviewed trick is no longer available to import into", ErrInvalidImport, t.Name)
				}
				if err != nil {
					return fmt.Errorf("import: get trick: %w", err)
				}
				community = existing.Visibility == dbgen.TrickVisibilityPublic
				result.TricksUpdated++
			} else {
				name := publicationName(t.Name, CanonicalNotation(t.Siteswap))
				if name == "" && strings.TrimSpace(t.Siteswap) == "" {
					return fmt.Errorf("%w: a trick needs a name or a siteswap", ErrInvalidImport)
				}
				siteswapID, err := GetOrCreateSiteswap(ctx, q, t.Siteswap)
				if err != nil {
					return fmt.Errorf("%w: %q: %w", ErrInvalidImport, name, err)
				}
				trickID = newV7()
				var numProps pgtype.Int2
				if siteswapID.Valid {
					if ss, err := q.GetSiteswap(ctx, siteswapID); err == nil && ss.NumProps > 0 {
						numProps = pgtype.Int2{Int16: int16(ss.NumProps), Valid: true}
					}
				}
				if _, err := q.CreateTrick(ctx, dbgen.CreateTrickParams{
					ID: trickID, OwnerID: owner, Name: pgtype.Text{String: name, Valid: name != ""}, SiteswapID: siteswapID,
					NumProps: numProps, CreatedAt: now, CreatedBy: owner,
				}); err != nil {
					return fmt.Errorf("import: create trick %q: %w", name, err)
				}
				if tagID.Valid {
					if _, err := q.AddTrickTag(ctx, dbgen.AddTrickTagParams{TrickID: trickID, TagID: tagID, TaggedBy: owner, CreatedAt: now}); err != nil {
						return fmt.Errorf("import: tag trick: %w", err)
					}
				}
				result.TricksCreated++
			}

			for _, l := range t.Logs {
				if l.Value < 0 || (l.Metric == dbgen.MetricDuration && l.Value == 0) {
					return fmt.Errorf("%w: %q: a %s of %g", ErrInvalidImport, t.Name, l.Metric, l.Value)
				}
				value, err := numericFromFloat64(l.Value)
				if err != nil {
					return fmt.Errorf("import: value: %w", err)
				}
				logID := newV7()
				if _, err := q.CreateLog(ctx, dbgen.CreateLogParams{
					ID: logID, UserID: owner, TrickID: trickID, Metric: l.Metric, Grain: dbgen.GrainObservation,
					Attempts: 1, SumValue: value, MaxValue: value, MinValue: value,
					PerformedAt: requiredTimestamptz(l.PerformedAt), CreatedAt: now, CreatedBy: owner, Prop: l.Prop,
				}); err != nil {
					return fmt.Errorf("import: log %q: %w", t.Name, err)
				}
				result.LogsAdded++
			}

			var privateVideos []string
			if community {
				privateVideos = t.Videos
			} else {
				added, err := importVideos(ctx, q, owner, trickID, t.Videos, now)
				if err != nil {
					return err
				}
				result.LinksAdded += added
			}
			added, err := importNotes(ctx, q, owner, trickID, t.Notes, privateVideos, now)
			if err != nil {
				return err
			}
			result.LinksAdded += added
		}
		return nil
	})
	if err != nil {
		return ImportResult{}, err
	}
	return result, nil
}

// importTag finds the user's tag called name (ignoring case) or creates
// it; the zero UUID for no name.
func importTag(ctx context.Context, q *dbgen.Queries, owner pgtype.UUID, name string) (pgtype.UUID, error) {
	if name == "" {
		return pgtype.UUID{}, nil
	}
	tags, err := q.ListTagsForOwner(ctx, owner)
	if err != nil {
		return pgtype.UUID{}, fmt.Errorf("import: list tags: %w", err)
	}
	for _, t := range tags {
		if strings.EqualFold(t.Name, name) {
			return t.ID, nil
		}
	}
	id := newV7()
	now := requiredTimestamptz(time.Now())
	created, err := q.CreateTag(ctx, dbgen.CreateTagParams{
		ID: id, OwnerID: owner, Name: name, IsFixed: false, CreatedAt: now, CreatedBy: owner,
	})
	if err != nil {
		return pgtype.UUID{}, fmt.Errorf("import: create tag: %w", err)
	}
	return created.ID, nil
}

// importVideos adds the videos a trick doesn't link yet as media links.
func importVideos(ctx context.Context, q *dbgen.Queries, owner, trickID pgtype.UUID, videos []string, now pgtype.Timestamptz) (int, error) {
	if len(videos) == 0 {
		return 0, nil
	}
	links, err := q.ListVisibleTrickLinks(ctx, dbgen.ListVisibleTrickLinksParams{TrickID: trickID, CreatedBy: owner})
	if err != nil {
		return 0, fmt.Errorf("import: list links: %w", err)
	}
	added := 0
	label := "Video"
	for _, raw := range videos {
		url := normalizeVideoURL(raw)
		if url == "" {
			continue
		}
		// A CSV's video column is arbitrary user input that no request
		// schema constrains, so it is checked here rather than trusted.
		// A row with an unusable link is skipped, not fatal: the import
		// is one reviewed batch and a single bad cell shouldn't sink it.
		url, err := ValidateLinkURL(url)
		if err != nil {
			continue
		}
		if containsLink(links, url) {
			continue
		}
		id := newV7()
		link, err := q.CreateTrickLink(ctx, dbgen.CreateTrickLinkParams{
			ID: id, TrickID: trickID, Kind: dbgen.LinkKindMedia, Url: url, Label: optionalText(&label),
			CreatedAt: now, CreatedBy: owner,
		})
		if err != nil {
			return 0, fmt.Errorf("import: add link: %w", err)
		}
		links = append(links, link)
		added++
	}
	return added, nil
}

// importNotes appends notes to the user's private note on the trick,
// keeping its difficulty rating.
func importNotes(ctx context.Context, q *dbgen.Queries, owner, trickID pgtype.UUID, notes, videos []string, now pgtype.Timestamptz) (int, error) {
	if len(notes) == 0 && len(videos) == 0 {
		return 0, nil
	}
	current, err := q.GetTrickNote(ctx, dbgen.GetTrickNoteParams{UserID: owner, TrickID: trickID})
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return 0, fmt.Errorf("import: get note: %w", err)
	}
	lines := strings.Split(current.Note.String, "\n")
	if current.Note.String == "" {
		lines = nil
	}
	originalLength := len(lines)
	existing := "\n" + current.Note.String + "\n"
	for _, note := range notes {
		if !strings.Contains(existing, "\n"+note+"\n") && !slices.Contains(lines, note) {
			lines = append(lines, note)
		}
	}
	added := 0
	for _, raw := range videos {
		url, err := ValidateLinkURL(normalizeVideoURL(raw))
		if err != nil {
			continue
		}
		line := "Video: " + url
		if !slices.Contains(lines, line) {
			lines = append(lines, line)
			added++
		}
	}
	if len(lines) == originalLength {
		return 0, nil
	}
	text := strings.Join(lines, "\n")
	if _, err := q.UpsertTrickNote(ctx, dbgen.UpsertTrickNoteParams{
		UserID: owner, TrickID: trickID, Note: optionalText(&text), Difficulty: current.Difficulty, CreatedAt: now,
	}); err != nil {
		return 0, fmt.Errorf("import: save note: %w", err)
	}
	return added, nil
}
