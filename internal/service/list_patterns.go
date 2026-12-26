package service

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/fracindex"
	"github.com/gottschali/go-juggle/pkg/siteswap"
	"github.com/jackc/pgx/v5/pgtype"
)

// PatternLine is one pattern to put on a list: a siteswap notation and,
// optionally, the name the user gave it ("" for none).
type PatternLine struct {
	Notation string
	Name     string
}

// PatternOutcome is what putting one PatternLine on a list does.
type PatternOutcome string

const (
	// PatternReused goes in as an existing personal or community trick.
	PatternReused PatternOutcome = "reused"
	// PatternRenamed gives the user's one trick for the pattern, which had
	// no name, the line's name, and puts it on the list.
	PatternRenamed PatternOutcome = "renamed"
	// PatternRenamedOnList gives an unnamed trick the line's name while
	// keeping its existing list item in place.
	PatternRenamedOnList PatternOutcome = "renamedOnList"
	// PatternCreated creates a trick for the line and puts it on the list.
	PatternCreated PatternOutcome = "created"
	// PatternOnList is a trick that was on the list before: skipped.
	PatternOnList PatternOutcome = "onList"
	// PatternRepeated is a trick an earlier line of the same batch put on
	// the list: skipped.
	PatternRepeated PatternOutcome = "repeated"
	// PatternInvalid is a notation that is not a siteswap: skipped.
	PatternInvalid PatternOutcome = "invalid"
	// PatternNameTaken is a name another of the user's tricks, for
	// another pattern or for none, already has: skipped, as a trick
	// can't take it.
	PatternNameTaken PatternOutcome = "nameTaken"
)

// adds reports whether the outcome puts a trick on the list.
func (o PatternOutcome) adds() bool {
	return o == PatternReused || o == PatternRenamed || o == PatternCreated
}

// PatternResult is what was done, or a dry run would do, with one line.
type PatternResult struct {
	// Line is the line as read: notation and name trimmed.
	Line    PatternLine
	Outcome PatternOutcome
	// Trick is the trick the line goes in as, as it is after the change:
	// renamed, or just created (in a dry run, a created trick has no ID).
	// Zero for an invalid line.
	Trick dbgen.Trick
	// Err says why an invalid or name-taken line is skipped.
	Err error
}

// AddPatterns appends patterns to a list owner owns, in the given order.
// It reuses an unambiguous community trick by canonical notation and, if
// supplied, case-insensitive name. Other lines follow the personal rules:
//
//   - A line without a name uses the owner's trick for the pattern
//     (the siteswap-only one first, else the oldest named one), or a new
//     siteswap-only trick.
//   - A line with a name goes in as owner's trick for the pattern by that
//     name, matched ignoring case. Failing that, when owner's only trick
//     for the pattern is a siteswap-only one, it is given the name. Else a
//     new trick with the name and the pattern is created.
//
// Tricks already on the list keep their positions, including ones an earlier
// line put there. A named line can still name an unnamed trick in place.
// Unlike AddSiteswaps, a line that can't go
// in (a notation that isn't a siteswap, a name taken by another trick) is
// reported in its result and does not stop the others. With dryRun
// nothing is written: the results say what the same call would do.
func (s *ListService) AddPatterns(ctx context.Context, owner, listID pgtype.UUID, lines []PatternLine, dryRun bool) ([]PatternResult, error) {
	if _, err := s.getOwned(ctx, owner, listID); err != nil {
		return nil, err
	}
	if dryRun {
		results, err := planPatterns(ctx, s.q, owner, listID, lines, true)
		if err != nil {
			return nil, err
		}
		createdIDs := make(map[pgtype.UUID]bool)
		for i := range results {
			id := results[i].Trick.ID
			if results[i].Outcome == PatternCreated {
				createdIDs[id] = true
			}
			if createdIDs[id] {
				results[i].Trick.ID = pgtype.UUID{}
			}
		}
		return results, nil
	}
	var results []PatternResult
	err := s.inPatternWrite(ctx, owner, listID, func(q *dbgen.Queries) (err error) {
		results, err = appendPatterns(ctx, q, owner, listID, lines)
		return err
	})
	if err != nil {
		return nil, err
	}
	return results, nil
}

// appendPatterns plans lines with planPatterns and carries the plan out,
// inside its caller's transaction.
func appendPatterns(ctx context.Context, q *dbgen.Queries, owner, listID pgtype.UUID, lines []PatternLine) ([]PatternResult, error) {
	results, err := planPatterns(ctx, q, owner, listID, lines, true)
	if err != nil {
		return nil, err
	}
	if err := applyPatterns(ctx, q, owner, listID, results); err != nil {
		return nil, err
	}
	return results, nil
}

// planPatterns works out what each line does against the existing list
// and tricks, and the changes the preceding lines would make.
func planPatterns(ctx context.Context, q *dbgen.Queries, owner, listID pgtype.UUID, lines []PatternLine, matchCommunity bool) ([]PatternResult, error) {
	p, err := newPatternPlanner(ctx, q, owner, listID)
	if err != nil {
		return nil, err
	}
	parsed := make([]parsedPatternLine, len(lines))
	patterns := make([]string, 0, len(lines))
	for i, line := range lines {
		parsed[i] = parsePatternLine(line)
		if parsed[i].pattern != "" {
			patterns = append(patterns, parsed[i].pattern)
		}
	}
	if matchCommunity && len(patterns) > 0 {
		rows, err := q.ListPublicTricksForPatterns(ctx, patterns)
		if err != nil {
			return nil, fmt.Errorf("list: community matches: %w", err)
		}
		p.community = make(map[string][]dbgen.Trick)
		for _, row := range rows {
			p.community[row.Notation] = append(p.community[row.Notation], row.Trick)
		}
	}
	results := make([]PatternResult, len(lines))
	for i, line := range parsed {
		results[i] = p.plan(line)
	}
	return results, nil
}

type parsedPatternLine struct {
	line    PatternLine
	pattern string
	props   int
	err     error
}

func parsePatternLine(line PatternLine) parsedPatternLine {
	line.Notation = strings.TrimSpace(line.Notation)
	line.Name = strings.TrimSpace(line.Name)
	if line.Notation == "" {
		return parsedPatternLine{line: line, err: ErrUnidentifiedTrick}
	}
	parsed, err := siteswap.New(line.Notation)
	if err != nil {
		return parsedPatternLine{line: line, err: fmt.Errorf("%w %q: %w", ErrInvalidSiteswap, line.Notation, err)}
	}
	pattern := parsed.Normalized
	if pattern == "" {
		pattern = line.Notation
	}
	return parsedPatternLine{line: line, pattern: pattern, props: parsed.Props}
}

// patternPlanner holds owner's tricks and the list's members while a batch
// is planned, updated line by line as if each were carried out.
type patternPlanner struct {
	owner pgtype.UUID
	// byPattern is owner's tricks for each pattern, by canonical notation.
	byPattern map[string][]*dbgen.Trick
	community map[string][]dbgen.Trick
	// byName is owner's tricks by exact name: names are unique per owner.
	byName map[string]*dbgen.Trick
	onList map[pgtype.UUID]bool
	added  map[pgtype.UUID]bool
	now    pgtype.Timestamptz
}

func newPatternPlanner(ctx context.Context, q *dbgen.Queries, owner, listID pgtype.UUID) (*patternPlanner, error) {
	items, err := q.ListTrickListItems(ctx, listID)
	if err != nil {
		return nil, fmt.Errorf("list: items: %w", err)
	}
	tricks, err := q.ListTricksByOwner(ctx, owner)
	if err != nil {
		return nil, fmt.Errorf("list: owner's tricks: %w", err)
	}
	withSiteswap, err := q.ListOwnedSiteswapTricks(ctx, owner)
	if err != nil {
		return nil, fmt.Errorf("list: owner's siteswap tricks: %w", err)
	}
	p := &patternPlanner{
		owner:     owner,
		byPattern: map[string][]*dbgen.Trick{},
		byName:    map[string]*dbgen.Trick{},
		onList:    make(map[pgtype.UUID]bool, len(items)),
		added:     map[pgtype.UUID]bool{},
		now:       requiredTimestamptz(time.Now()),
	}
	for _, it := range items {
		p.onList[it.TrickID] = true
	}
	byID := make(map[pgtype.UUID]*dbgen.Trick, len(tricks))
	for i := range tricks {
		t := &tricks[i]
		byID[t.ID] = t
		if t.Name.Valid {
			p.byName[t.Name.String] = t
		}
	}
	for _, row := range withSiteswap {
		if t, ok := byID[row.ID]; ok {
			pattern := CanonicalNotation(row.Notation)
			p.byPattern[pattern] = append(p.byPattern[pattern], t)
		}
	}
	return p, nil
}

func (p *patternPlanner) plan(parsed parsedPatternLine) PatternResult {
	line, pattern := parsed.line, parsed.pattern
	result := PatternResult{Line: line}
	if parsed.err != nil {
		result.Outcome, result.Err = PatternInvalid, parsed.err
		return result
	}
	trick := uniqueCommunityTrick(p.community[pattern], line.Name)
	outcome := PatternReused
	if trick == nil {
		tricks := p.byPattern[pattern]
		if line.Name == "" {
			trick = preferredTrick(tricks)
		} else {
			trick = trickNamed(tricks, line.Name)
			if trick == nil && len(tricks) == 1 && !tricks[0].Name.Valid {
				trick, outcome = tricks[0], PatternRenamed
			}
		}
	}
	if trick == nil {
		outcome = PatternCreated
	}

	if trick != nil && (p.onList[trick.ID] || p.added[trick.ID]) {
		if outcome == PatternRenamed {
			outcome = PatternRenamedOnList
		} else {
			result.Outcome, result.Trick = PatternRepeated, *trick
			if p.onList[trick.ID] {
				result.Outcome = PatternOnList
			}
			return result
		}
	}
	if outcome != PatternReused && line.Name != "" {
		if other, taken := p.byName[line.Name]; taken {
			result.Outcome, result.Trick = PatternNameTaken, *other
			result.Err = fmt.Errorf("%w: %q", ErrTrickNameTaken, line.Name)
			return result
		}
	}

	switch outcome {
	case PatternRenamed, PatternRenamedOnList:
		trick.Name = pgtype.Text{String: line.Name, Valid: true}
		p.byName[line.Name] = trick
	case PatternCreated:
		trick = &dbgen.Trick{
			ID:        newV7(),
			OwnerID:   p.owner,
			Name:      pgtype.Text{String: line.Name, Valid: line.Name != ""},
			NumProps:  pgtype.Int2{Int16: int16(parsed.props), Valid: parsed.props > 0},
			CreatedAt: p.now,
			CreatedBy: p.owner,
		}
		p.byPattern[pattern] = append(p.byPattern[pattern], trick)
		if line.Name != "" {
			p.byName[line.Name] = trick
		}
	default:
		// Reused: the trick is taken as it is.
	}
	if outcome.adds() {
		p.added[trick.ID] = true
	}
	result.Outcome, result.Trick = outcome, *trick
	return result
}

// uniqueCommunityTrick requires exactly one match. A supplied name
// narrows candidates without changing the community trick. Without one, a
// trick of one prop (5 in doubles) does not stand for the pattern.
func uniqueCommunityTrick(tricks []dbgen.Trick, name string) *dbgen.Trick {
	var match *dbgen.Trick
	for i := range tricks {
		trick := &tricks[i]
		if name == "" && trick.Prop.Valid {
			continue
		}
		if name != "" && (!trick.Name.Valid || !strings.EqualFold(trick.Name.String, name)) {
			continue
		}
		if match != nil {
			return nil
		}
		match = trick
	}
	return match
}

// preferredTrick is GetOwnedTrickForSiteswap's choice among a pattern's
// tricks: the siteswap-only one, else the oldest. Nil for none.
func preferredTrick(tricks []*dbgen.Trick) *dbgen.Trick {
	if i := slices.IndexFunc(tricks, func(t *dbgen.Trick) bool { return !t.Name.Valid }); i >= 0 {
		return tricks[i]
	}
	if len(tricks) == 0 {
		return nil
	}
	return slices.MinFunc(tricks, func(a, b *dbgen.Trick) int { return a.CreatedAt.Time.Compare(b.CreatedAt.Time) })
}

// trickNamed is the trick among a pattern's tricks whose name is name,
// ignoring case; an exact match wins. Nil for none.
func trickNamed(tricks []*dbgen.Trick, name string) *dbgen.Trick {
	var folded *dbgen.Trick
	for _, t := range tricks {
		if !t.Name.Valid {
			continue
		}
		if t.Name.String == name {
			return t
		}
		if folded == nil && strings.EqualFold(t.Name.String, name) {
			folded = t
		}
	}
	return folded
}

// applyPatterns carries out a plan from planPatterns: it creates and
// renames the tricks the plan says to and appends the lines that add one,
// in order, after the list's last item.
func applyPatterns(ctx context.Context, q *dbgen.Queries, owner, listID pgtype.UUID, results []PatternResult) error {
	items, err := q.ListTrickListItems(ctx, listID)
	if err != nil {
		return fmt.Errorf("list: items: %w", err)
	}
	last := ""
	if len(items) > 0 {
		last = items[len(items)-1].Position
	}
	now := requiredTimestamptz(time.Now())
	for i := range results {
		r := &results[i]
		switch r.Outcome {
		case PatternCreated:
			siteswapID, err := GetOrCreateSiteswap(ctx, q, r.Line.Notation)
			if err != nil {
				return err
			}
			created, err := q.CreateTrick(ctx, dbgen.CreateTrickParams{
				ID:         r.Trick.ID,
				OwnerID:    owner,
				Name:       r.Trick.Name,
				SiteswapID: siteswapID,
				NumProps:   r.Trick.NumProps,
				CreatedAt:  now,
				CreatedBy:  owner,
			})
			if err != nil {
				return dbError("list: create trick", err)
			}
			r.Trick = created
		case PatternRenamed, PatternRenamedOnList:
			renamed, err := q.UpdateTrickName(ctx, dbgen.UpdateTrickNameParams{
				ID: r.Trick.ID, Name: r.Trick.Name, UpdatedAt: now, UpdatedBy: owner,
			})
			if err != nil {
				return dbError("list: name trick", err)
			}
			r.Trick = renamed
		default:
			// The trick already exists as it is, or the line adds nothing.
		}
		if !r.Outcome.adds() {
			continue
		}
		position := fracindex.First()
		if last != "" {
			if position, err = fracindex.After(last); err != nil {
				return fmt.Errorf("list: next position: %w", err)
			}
		}
		if _, err := q.AddTrickListItem(ctx, dbgen.AddTrickListItemParams{
			ID:          newV7(),
			TrickListID: listID,
			TrickID:     r.Trick.ID,
			Position:    position,
			CreatedAt:   now,
			CreatedBy:   owner,
		}); err != nil {
			return dbError("list: add item", err)
		}
		last = position
	}
	return nil
}
