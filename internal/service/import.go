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
	"logged": fieldLogged,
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
	// Duplicate marks a result the trick already has logged (same metric,
	// value, and day): most likely from importing the same file before.
	Duplicate bool
}

// ImportTrick is one trick of an import: an existing trick of the user's
// that its records go to, or a new one to create.
type ImportTrick struct {
	Name string
	// Siteswap is a best-effort guess from the name, "" for none.
	Siteswap string
	// Existing is the user's trick the records go to, if they have one
	// (by name, else by the guessed siteswap); invalid for a new trick.
	Existing     pgtype.UUID
	ExistingName string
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

func logKey(metric dbgen.Metric, value float64, at time.Time, loc *time.Location) string {
	return fmt.Sprintf("%s|%g|%s", metric, math.Round(value*1000)/1000, at.In(loc).Format(time.DateOnly))
}

// Plan groups records by trick (names ignoring case), guesses each new
// trick's siteswap, matches the tricks the user already has, and marks
// results they already logged. Nothing is written.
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
	for _, r := range records {
		key := strings.ToLower(r.TrickName)
		if guess := siteswap.GuessFromName(r.TrickName); guess != "" && guess == strings.TrimSpace(r.TrickName) {
			// Records named by a bare pattern: 1663 and 6631 are one trick.
			key = "siteswap:" + CanonicalNotation(guess)
		}
		i, seen := index[key]
		if !seen {
			i = len(plan.Tricks)
			index[key] = i
			trick := ImportTrick{Name: r.TrickName, Siteswap: siteswap.GuessFromName(r.TrickName)}
			if existing, ok := byName[strings.ToLower(r.TrickName)]; ok {
				trick.Existing, trick.ExistingName = existing.ID, existing.Name.String
			} else if trick.Siteswap != "" {
				if existing, err := NewTrickService(s.q, s.db).FindForSiteswap(ctx, owner, trick.Siteswap); err == nil {
					trick.Existing = existing.ID
					trick.ExistingName = existing.Name.String
				} else if !errors.Is(err, ErrNotFound) {
					return ImportPlan{}, err
				}
			}
			plan.Tricks = append(plan.Tricks, trick)
		}
		trick := &plan.Tricks[i]
		at := performedAt(r.Date, loc)
		if r.Catches != nil {
			trick.Logs = append(trick.Logs, ImportLog{Metric: dbgen.MetricCatches, Value: *r.Catches, PerformedAt: at})
		}
		if r.Duration != nil {
			trick.Logs = append(trick.Logs, ImportLog{Metric: dbgen.MetricDuration, Value: *r.Duration, PerformedAt: at})
		}
		if r.VideoURL != "" && !contains(trick.Videos, r.VideoURL) {
			trick.Videos = append(trick.Videos, r.VideoURL)
		}
		if r.Note != "" {
			trick.Notes = append(trick.Notes, r.Date.Format(time.DateOnly)+": "+r.Note)
		}
	}

	for i := range plan.Tricks {
		trick := &plan.Tricks[i]
		if !trick.Existing.Valid {
			continue
		}
		logged, err := s.q.ListLogsByTrick(ctx, dbgen.ListLogsByTrickParams{TrickID: trick.Existing, UserID: owner, Limit: 10000})
		if err != nil {
			return ImportPlan{}, fmt.Errorf("import: list logs: %w", err)
		}
		have := map[string]bool{}
		for _, l := range logged {
			if v := numericToFloat64(l.MaxValue); v != nil {
				have[logKey(l.Metric, *v, l.PerformedAt.Time, loc)] = true
			}
		}
		for j := range trick.Logs {
			l := &trick.Logs[j]
			l.Duplicate = have[logKey(l.Metric, l.Value, l.PerformedAt, loc)]
		}
	}
	return plan, nil
}

func contains(list []string, s string) bool {
	for _, v := range list {
		if v == s {
			return true
		}
	}
	return false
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
// become media links, notes are added to the user's private note on the
// trick.
func (s *ImportService) Commit(ctx context.Context, owner pgtype.UUID, tricks []ImportTrick, tag string) (ImportResult, error) {
	var result ImportResult
	err := inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		now := requiredTimestamptz(time.Now())
		tagID, err := importTag(ctx, q, owner, strings.TrimSpace(tag))
		if err != nil {
			return err
		}
		for _, t := range tricks {
			trickID := t.Existing
			if trickID.Valid {
				existing, err := q.GetTrick(ctx, trickID)
				if errors.Is(err, pgx.ErrNoRows) || (err == nil && existing.OwnerID != owner) {
					return fmt.Errorf("%w: %q: not one of your tricks", ErrInvalidImport, t.Name)
				}
				if err != nil {
					return fmt.Errorf("import: get trick: %w", err)
				}
				result.TricksUpdated++
			} else {
				name := strings.TrimSpace(t.Name)
				if name == "" && strings.TrimSpace(t.Siteswap) == "" {
					return fmt.Errorf("%w: a trick needs a name or a siteswap", ErrInvalidImport)
				}
				siteswapID, err := GetOrCreateSiteswap(ctx, q, CanonicalNotation(t.Siteswap))
				if err != nil {
					return fmt.Errorf("%w: %q: %w", ErrInvalidImport, name, err)
				}
				if trickID, err = newV7(); err != nil {
					return err
				}
				var numProps pgtype.Int2
				if siteswapID.Valid {
					if ss, err := q.GetSiteswap(ctx, siteswapID); err == nil && ss.NumProps > 0 {
						numProps = pgtype.Int2{Int16: int16(ss.NumProps), Valid: true}
					}
				}
				if _, err := q.CreateTrick(ctx, dbgen.CreateTrickParams{
					ID: trickID, OwnerID: owner, Name: optionalText(&name), SiteswapID: siteswapID,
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
				logID, err := newV7()
				if err != nil {
					return err
				}
				if _, err := q.CreateLog(ctx, dbgen.CreateLogParams{
					ID: logID, UserID: owner, TrickID: trickID, Metric: l.Metric, Grain: dbgen.GrainObservation,
					Attempts: 1, SumValue: value, MaxValue: value, MinValue: value,
					PerformedAt: requiredTimestamptz(l.PerformedAt), CreatedAt: now, CreatedBy: owner,
				}); err != nil {
					return fmt.Errorf("import: log %q: %w", t.Name, err)
				}
				result.LogsAdded++
			}

			added, err := importVideos(ctx, q, owner, trickID, t.Videos, now)
			if err != nil {
				return err
			}
			result.LinksAdded += added
			if err := importNotes(ctx, q, owner, trickID, t.Notes, now); err != nil {
				return err
			}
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
	id, err := newV7()
	if err != nil {
		return pgtype.UUID{}, err
	}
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
	links, err := q.ListTrickLinks(ctx, trickID)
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
		id, err := newV7()
		if err != nil {
			return 0, err
		}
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

func containsLink(links []dbgen.TrickLink, url string) bool {
	for _, l := range links {
		if l.Url == url {
			return true
		}
	}
	return false
}

// importNotes appends notes to the user's private note on the trick,
// keeping its difficulty rating.
func importNotes(ctx context.Context, q *dbgen.Queries, owner, trickID pgtype.UUID, notes []string, now pgtype.Timestamptz) error {
	if len(notes) == 0 {
		return nil
	}
	current, err := q.GetTrickNote(ctx, dbgen.GetTrickNoteParams{UserID: owner, TrickID: trickID})
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return fmt.Errorf("import: get note: %w", err)
	}
	text := strings.Join(notes, "\n")
	if current.Note.Valid && current.Note.String != "" {
		text = current.Note.String + "\n" + text
	}
	if _, err := q.UpsertTrickNote(ctx, dbgen.UpsertTrickNoteParams{
		UserID: owner, TrickID: trickID, Note: optionalText(&text), Difficulty: current.Difficulty, CreatedAt: now,
	}); err != nil {
		return fmt.Errorf("import: save note: %w", err)
	}
	return nil
}
