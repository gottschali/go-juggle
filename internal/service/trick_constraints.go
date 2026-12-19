package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strconv"

	"github.com/gottschali/go-juggle/internal/siteswapsvc"

	"github.com/jackc/pgx/v5/pgtype"
)

// TrickConstraints is what a practice session's suggestions keep to
// (#147): the trick library's filters without the text search. The web
// app's lib/patternFilter.ts and lib/trickFilter.ts match the same JSON
// in the browser; testdata/trick_constraints_cases.json runs through both,
// so the two stay one filter.
type TrickConstraints struct {
	// Prop counts to keep; a trick without one never matches a non-empty list.
	Props []int `json:"props" nullable:"false"`
	// Prop kinds to keep (doc/adr/0014); a trick without a prop is done
	// with anything, so it matches every list.
	PropKinds []string `json:"propKinds,omitempty" enum:"balls,clubs,rings,diabolo,poi,hoop,bounce,plates,other"`
	// Tags a trick must all carry.
	TagIDs []string `json:"tagIds" nullable:"false"`
	// Published difficulty range, inclusive; 1-10 doesn't filter.
	Difficulty []int              `json:"difficulty" minItems:"2" maxItems:"2" nullable:"false"`
	Pattern    PatternConstraints `json:"pattern"`
}

// PatternConstraints narrows by the facts of a trick's siteswap.
type PatternConstraints struct {
	// Per yes/no field (patternFields): include, exclude or only.
	Modes  map[string]string `json:"modes" nullable:"false"`
	Period PeriodConstraint  `json:"period"`
	// Every throw between these heights, inclusive; the top is open at
	// MaxFilterHeight. Absent doesn't filter.
	HeightRange []int `json:"heightRange,omitempty" minItems:"2" maxItems:"2"`
	// Most props one hand throws at once, compared with a value.
	Multiplex *Comparison `json:"multiplex,omitempty"`
	// Per throw height: include, exclude, or must.
	Heights map[string]string  `json:"heights" nullable:"false"`
	Custom  []PatternCondition `json:"custom" nullable:"false"`
}

// PeriodConstraint is a period range (open at MaxFilterPeriod) or the
// periods to keep, either way optionally even or odd only.
type PeriodConstraint struct {
	Mode   string `json:"mode" enum:"range,values"`
	Range  []int  `json:"range" minItems:"2" maxItems:"2" nullable:"false"`
	Values []int  `json:"values" nullable:"false"`
	Parity string `json:"parity" enum:"any,even,odd"`
}

// Comparison is a number compared with a value.
type Comparison struct {
	Op    string  `json:"op" enum:"<,<=,=,!=,>=,>"`
	Value float64 `json:"value"`
}

// PatternCondition compares any pattern field with a value; a yes/no field
// reads as 1 or 0.
type PatternCondition struct {
	Field string  `json:"field"`
	Op    string  `json:"op" enum:"<,<=,=,!=,>=,>"`
	Value float64 `json:"value"`
}

// The words constraints JSON uses beside siteswapsvc.FilterInclude/Exclude/Only.
const (
	heightMust   = "must"
	parityAny    = "any"
	periodValues = "values"
	fieldPrime   = "prime"
	fieldExcited = "excited"
	fieldPeriod  = "period"
	fieldMux     = "multiplex"
)

// ErrInvalidConstraints is a constraints body the filter can't read.
var ErrInvalidConstraints = errors.New("invalid training constraints")

// The bounds that don't filter: the whole difficulty scale, and the
// period range, whose top is open (a longer pattern still matches).
const (
	minFilterDifficulty = 1
	maxFilterDifficulty = 10
	minFilterPeriod     = 1
	MaxFilterPeriod     = 12
	minFilterHeight     = 0
	MaxFilterHeight     = 20
)

type patternField struct {
	flag bool
	get  func(p *SiteswapFacts) float64
}

func boolNum(b bool) float64 {
	if b {
		return 1
	}
	return 0
}

// patternFields are lib/patternFilter.ts's PATTERN_FIELDS, by key.
var patternFields = map[string]patternField{
	"async":               {true, func(p *SiteswapFacts) float64 { return boolNum(!p.IsSync) }},
	"sync":                {true, func(p *SiteswapFacts) float64 { return boolNum(p.IsSync) }},
	fieldMux:              {true, func(p *SiteswapFacts) float64 { return boolNum(p.IsMultiplex) }},
	"passing":             {true, func(p *SiteswapFacts) float64 { return boolNum(p.IsPassing) }},
	fieldPrime:            {true, func(p *SiteswapFacts) float64 { return boolNum(p.IsPrime) }},
	fieldExcited:          {true, func(p *SiteswapFacts) float64 { return boolNum(p.IsExcited) }},
	"scramblable":         {true, func(p *SiteswapFacts) float64 { return boolNum(p.IsScramblable) }},
	fieldPeriod:           {false, func(p *SiteswapFacts) float64 { return float64(p.Period) }},
	"props":               {false, func(p *SiteswapFacts) float64 { return float64(p.Props) }},
	"maxHeight":           {false, func(p *SiteswapFacts) float64 { return float64(p.MaxHeight) }},
	"multiplexSize":       {false, func(p *SiteswapFacts) float64 { return float64(p.Multiplex) }},
	"jugglers":            {false, func(p *SiteswapFacts) float64 { return float64(p.Jugglers) }},
	"orbits":              {false, func(p *SiteswapFacts) float64 { return float64(len(p.Orbits)) }},
	"primeParts":          {false, func(p *SiteswapFacts) float64 { return float64(len(p.Composition)) }},
	"heuristicDifficulty": {false, func(p *SiteswapFacts) float64 { return p.Difficulty }},
	"catchesPerMinute":    {false, func(p *SiteswapFacts) float64 { return p.CatchesPerMinute }},
}

func compareOp(a float64, op string, b float64) bool {
	switch op {
	case "<":
		return a < b
	case "<=":
		return a <= b
	case "=":
		return a == b
	case "!=":
		return a != b
	case ">=":
		return a >= b
	case ">":
		return a > b
	}
	return false
}

// Validate rejects what the JSON schema can't: unknown fields, modes and
// heights.
func (c TrickConstraints) Validate() error {
	if len(c.Difficulty) != 2 || len(c.Pattern.Period.Range) != 2 ||
		c.Pattern.HeightRange != nil && len(c.Pattern.HeightRange) != 2 {
		return fmt.Errorf("%w: difficulty and period ranges have two bounds", ErrInvalidConstraints)
	}
	for key, mode := range c.Pattern.Modes {
		if f, ok := patternFields[key]; !ok || !f.flag {
			return fmt.Errorf("%w: %q is not a yes/no pattern field", ErrInvalidConstraints, key)
		}
		if mode != string(siteswapsvc.FilterInclude) && mode != string(siteswapsvc.FilterExclude) && mode != string(siteswapsvc.FilterOnly) {
			return fmt.Errorf("%w: mode %q for %s", ErrInvalidConstraints, mode, key)
		}
	}
	for h, state := range c.Pattern.Heights {
		if n, err := strconv.Atoi(h); err != nil || n < 0 {
			return fmt.Errorf("%w: height %q", ErrInvalidConstraints, h)
		}
		if state != string(siteswapsvc.FilterInclude) && state != string(siteswapsvc.FilterExclude) && state != heightMust {
			return fmt.Errorf("%w: height state %q", ErrInvalidConstraints, state)
		}
	}
	for _, cond := range c.Pattern.Custom {
		if _, ok := patternFields[cond.Field]; !ok {
			return fmt.Errorf("%w: unknown pattern field %q", ErrInvalidConstraints, cond.Field)
		}
	}
	return nil
}

func (p PeriodConstraint) narrows() bool {
	if p.Parity != "" && p.Parity != parityAny {
		return true
	}
	if p.Mode == periodValues {
		return len(p.Values) > 0
	}
	return len(p.Range) == 2 && (p.Range[0] > minFilterPeriod || p.Range[1] < MaxFilterPeriod)
}

func (p PeriodConstraint) matches(period int) bool {
	if p.Parity == "even" && period%2 != 0 || p.Parity == "odd" && period%2 == 0 {
		return false
	}
	if p.Mode == periodValues {
		return len(p.Values) == 0 || slices.Contains(p.Values, period)
	}
	lo, hi := p.Range[0], p.Range[1]
	// At MaxFilterPeriod the upper bound is open: longer patterns stay.
	return period >= lo && (hi >= MaxFilterPeriod || period <= hi)
}

// patternNarrows is whether any pattern filter is on, the point from which
// a trick without a siteswap drops out.
func (p PatternConstraints) narrows() bool {
	for _, m := range p.Modes {
		if m != string(siteswapsvc.FilterInclude) {
			return true
		}
	}
	for _, s := range p.Heights {
		if s != string(siteswapsvc.FilterInclude) {
			return true
		}
	}
	return p.Period.narrows() || p.heightRangeNarrows() || p.Multiplex != nil || len(p.Custom) > 0
}

func (p PatternConstraints) heightRangeNarrows() bool {
	r := p.HeightRange
	return len(r) == 2 && (r[0] > minFilterHeight || r[1] < MaxFilterHeight)
}

func (c TrickConstraints) difficultyNarrows() bool {
	return len(c.Difficulty) == 2 && (c.Difficulty[0] > minFilterDifficulty || c.Difficulty[1] < maxFilterDifficulty)
}

// Narrows is whether the constraints keep anything out at all; ones that
// don't are stored as none.
func (c TrickConstraints) Narrows() bool {
	return len(c.Props) > 0 || len(c.PropKinds) > 0 || len(c.TagIDs) > 0 || c.difficultyNarrows() || c.Pattern.narrows()
}

// ConstrainedTrick is what TrickConstraints reads off a trick.
type ConstrainedTrick struct {
	Props *int
	// PropKind is the prop the trick is done with; "" for anything.
	PropKind   string
	Difficulty *int
	TagIDs     []string
	Pattern    *SiteswapFacts
}

// Matches is whether t keeps to the constraints.
func (c TrickConstraints) Matches(t ConstrainedTrick) bool {
	if len(c.Props) > 0 && (t.Props == nil || !slices.Contains(c.Props, *t.Props)) {
		return false
	}
	if len(c.PropKinds) > 0 && t.PropKind != "" && !slices.Contains(c.PropKinds, t.PropKind) {
		return false
	}
	for _, tag := range c.TagIDs {
		if !slices.Contains(t.TagIDs, tag) {
			return false
		}
	}
	if c.difficultyNarrows() && (t.Difficulty == nil || *t.Difficulty < c.Difficulty[0] || *t.Difficulty > c.Difficulty[1]) {
		return false
	}
	if !c.Pattern.narrows() {
		return true
	}
	p := t.Pattern
	if p == nil {
		return false
	}
	for key, mode := range c.Pattern.Modes {
		f, ok := patternFields[key]
		if !ok || mode == string(siteswapsvc.FilterInclude) {
			continue
		}
		if (mode == string(siteswapsvc.FilterOnly)) != (f.get(p) == 1) {
			return false
		}
	}
	if c.Pattern.Period.narrows() && !c.Pattern.Period.matches(p.Period) {
		return false
	}
	if c.Pattern.heightRangeNarrows() {
		lowest, highest := c.Pattern.HeightRange[0], c.Pattern.HeightRange[1]
		low := p.MaxHeight
		if len(p.Heights) > 0 {
			low = slices.Min(p.Heights)
		}
		// Every throw in the range; at MaxFilterHeight the top is open.
		if low < lowest || highest < MaxFilterHeight && p.MaxHeight > highest {
			return false
		}
	}
	if m := c.Pattern.Multiplex; m != nil && !compareOp(float64(p.Multiplex), m.Op, m.Value) {
		return false
	}
	for h, state := range c.Pattern.Heights {
		n, err := strconv.Atoi(h)
		if err != nil {
			continue
		}
		used := slices.Contains(p.Heights, n)
		if state == string(siteswapsvc.FilterExclude) && used || state == heightMust && !used {
			return false
		}
	}
	for _, cond := range c.Pattern.Custom {
		f, ok := patternFields[cond.Field]
		if !ok || !compareOp(f.get(p), cond.Op, cond.Value) {
			return false
		}
	}
	return true
}

// constraintsJSON stores constraints in a jsonb column: none (nil, or
// ones that keep nothing out) is NULL.
func constraintsJSON(c *TrickConstraints) ([]byte, error) {
	if c == nil || !c.Narrows() {
		return nil, nil
	}
	if err := c.Validate(); err != nil {
		return nil, err
	}
	return json.Marshal(c)
}

// ParseConstraints reads a jsonb constraints column; NULL is none.
func ParseConstraints(raw []byte) (*TrickConstraints, error) {
	if len(raw) == 0 {
		return nil, nil
	}
	var c TrickConstraints
	if err := json.Unmarshal(raw, &c); err != nil {
		return nil, fmt.Errorf("constraints: decode: %w", err)
	}
	return &c, nil
}

// constrainedTricks reads, for ids, what TrickConstraints matches against:
// each trick's props, difficulty, siteswap facts, and the tags owner put
// on it.
func (s *TrickService) constrainedTricks(
	ctx context.Context, owner pgtype.UUID, ids []pgtype.UUID,
) (map[pgtype.UUID]ConstrainedTrick, error) {
	views, err := s.ViewsByID(ctx, ids)
	if err != nil {
		return nil, err
	}
	assignments, err := s.q.ListTagAssignments(ctx, owner)
	if err != nil {
		return nil, fmt.Errorf("constraints: tags: %w", err)
	}
	tags := map[pgtype.UUID][]string{}
	for _, a := range assignments {
		tags[a.TrickID] = append(tags[a.TrickID], a.TagID.String())
	}
	out := make(map[pgtype.UUID]ConstrainedTrick, len(views))
	for id, v := range views {
		t := ConstrainedTrick{TagIDs: tags[id], Pattern: v.Pattern, PropKind: string(v.Prop.PropKind)}
		if v.NumProps.Valid {
			n := int(v.NumProps.Int16)
			t.Props = &n
		} else if v.SiteswapProps > 0 {
			n := int(v.SiteswapProps)
			t.Props = &n
		}
		if v.Difficulty.Valid {
			n := int(v.Difficulty.Int16)
			t.Difficulty = &n
		}
		out[id] = t
	}
	return out, nil
}

// KeepConstrained returns the ids, in order, of the tricks that keep to c;
// all of them when c is nil.
func (s *TrickService) KeepConstrained(
	ctx context.Context, owner pgtype.UUID, c *TrickConstraints, ids []pgtype.UUID,
) ([]pgtype.UUID, error) {
	if c == nil || !c.Narrows() || len(ids) == 0 {
		return ids, nil
	}
	tricks, err := s.constrainedTricks(ctx, owner, ids)
	if err != nil {
		return nil, err
	}
	kept := make([]pgtype.UUID, 0, len(ids))
	for _, id := range ids {
		if t, ok := tricks[id]; ok && c.Matches(t) {
			kept = append(kept, id)
		}
	}
	return kept, nil
}

// constrainedFetchLimit is how many suggestion rows a constrained read
// takes before filtering, so a limit of five still finds five that fit
// unless the constraints leave fewer.
const constrainedFetchLimit = 2000

// ConstraintKeeper tells which tricks keep to a session's training
// constraints; *TrickService does.
type ConstraintKeeper interface {
	KeepConstrained(ctx context.Context, owner pgtype.UUID, c *TrickConstraints, ids []pgtype.UUID) ([]pgtype.UUID, error)
}

// keepConstrainedRows filters suggestion rows to the tricks that keep to
// c, in order, and cuts them to limit (0 for no limit).
func keepConstrainedRows[R any](
	ctx context.Context, tricks ConstraintKeeper, owner pgtype.UUID, c *TrickConstraints,
	rows []R, trickID func(R) pgtype.UUID, limit int,
) ([]R, error) {
	ids := make([]pgtype.UUID, len(rows))
	for i, r := range rows {
		ids[i] = trickID(r)
	}
	kept, err := tricks.KeepConstrained(ctx, owner, c, ids)
	if err != nil {
		return nil, err
	}
	keep := make(map[pgtype.UUID]bool, len(kept))
	for _, id := range kept {
		keep[id] = true
	}
	out := make([]R, 0, len(kept))
	for _, r := range rows {
		if limit > 0 && len(out) == limit {
			break
		}
		if keep[trickID(r)] {
			out = append(out, r)
		}
	}
	return out, nil
}
