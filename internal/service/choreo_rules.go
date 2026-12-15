package service

import (
	"fmt"
	"regexp"
	"slices"

	"github.com/gottschali/go-juggle/internal/apiwire"
)

// The rules' types are the API's (internal/apiwire/animation.go); this
// file checks them.
type (
	// ChoreoRule is apiwire.ChoreoRule.
	ChoreoRule = apiwire.ChoreoRule
	// ChoreoSelector is apiwire.ChoreoSelector.
	ChoreoSelector = apiwire.ChoreoSelector
	// ChoreoCaught is apiwire.ChoreoCaught.
	ChoreoCaught = apiwire.ChoreoCaught
	// ChoreoCycleAt is apiwire.ChoreoCycleAt.
	ChoreoCycleAt = apiwire.ChoreoCycleAt
	// ChoreoEventAt is apiwire.ChoreoEventAt.
	ChoreoEventAt = apiwire.ChoreoEventAt
	// ChoreoOp is apiwire.ChoreoOp.
	ChoreoOp = apiwire.ChoreoOp
	// ChoreoModRef is apiwire.ChoreoModRef.
	ChoreoModRef = apiwire.ChoreoModRef
)

// maxRules bounds a trick's rules.
const maxRules = 64

var (
	ruleAnchor = regexp.MustCompile(`^(catch|throw|(dwell|empty)@(0(\.[0-9]+)?|1(\.0+)?))$`)
	transforms = []string{"reverse", "crossed", "mirror"}
	elbows     = []string{"over", "under", "throwing"}
	turns      = []string{"outward", "inward"}
	partAxes   = []string{"depth", "height"}
	defaults   = []string{"handoff", "splitcatch"}
	rels       = []string{"otherHand", "prop", "otherProp"}
)

// maxParams bounds a reference's parameters and a rule's choices.
const maxParams = 8

func validParams(params map[string]any) bool {
	if len(params) > maxParams {
		return false
	}
	for k, v := range params {
		if !presetKey.MatchString(k) {
			return false
		}
		switch v := v.(type) {
		case string:
			if !presetKey.MatchString(v) {
				return false
			}
		case float64:
			if !(v >= -maxChoreoCm && v <= maxChoreoCm) {
				return false
			}
		default:
			return false
		}
	}
	return true
}

func validateOp(o ChoreoOp) error {
	point := func() bool {
		return len(o.V) == 3 && !slices.ContainsFunc(o.V, func(v float64) bool { return !(v >= -maxChoreoCm && v <= maxChoreoCm) })
	}
	in := func(v *string, of []string) bool { return v != nil && slices.Contains(of, *v) }
	ok := false
	switch o.Op {
	case "offset":
		ok = point()
	case "place", "via":
		ok = (o.V != nil) != (o.Position != nil) &&
			(o.V == nil || point()) && (o.Position == nil || presetKey.MatchString(*o.Position)) &&
			(o.Rel == nil || in(o.Rel, rels))
	case "pose":
		ok = in(o.Pose, handStyles)
	case "multiplex":
		ok = in(o.Style, multiplexStyles)
	case "transform":
		ok = in(o.Kind, transforms)
	case "elbow":
		ok = in(o.Elbow, elbows)
	case "circle":
		ok = o.Radius != nil && *o.Radius > 0 && *o.Radius <= 60 && in(o.Turn, turns) &&
			(o.Round == nil || in(o.Round, rels))
	case "peak":
		ok = true
	case "part":
		ok = in(o.Axis, partAxes)
	case "nodefault":
		ok = in(o.Default, defaults)
	}
	if o.By != nil && !presetKey.MatchString(*o.By) {
		ok = false
	}
	if (o.Rel != nil && o.Op != "place" && o.Op != "via") || (o.Round != nil && o.Op != "circle") {
		ok = false
	}
	if !ok {
		return fmt.Errorf("%w: rule op %q is missing what it takes, or out of bounds", ErrInvalidAnimation, o.Op)
	}
	return nil
}

func validateSelector(s ChoreoSelector) error {
	between := func(v *int, lo, hi int) bool { return v == nil || (*v >= lo && *v <= hi) }
	at := func(period, i int) bool { return period >= 1 && period <= 512 && i >= 0 && i < period }
	if !between(s.Hand, 0, 1) || !between(s.Juggler, 0, 0) || !between(s.Index, 0, 15) ||
		!between(s.Prop, 0, 63) || (s.Height != nil && (*s.Height < 0 || *s.Height > 64)) ||
		(s.Caught != nil && s.Caught.Height != nil && (*s.Caught.Height < 0 || *s.Caught.Height > 64)) ||
		(s.Beat != nil && !at(s.Beat.Period, s.Beat.I)) || (s.Event != nil && !at(s.Event.Cycle, s.Event.I)) {
		return fmt.Errorf("%w: rule selector out of bounds", ErrInvalidAnimation)
	}
	return nil
}

func validateRules(rules []ChoreoRule) error {
	if len(rules) > maxRules {
		return fmt.Errorf("%w: animation has %d rules, at most %d", ErrInvalidAnimation, len(rules), maxRules)
	}
	for i, r := range rules {
		if err := validateSelector(r.Select); err != nil {
			return fmt.Errorf("rule %d: %w", i, err)
		}
		if r.At != nil && !ruleAnchor.MatchString(*r.At) {
			return fmt.Errorf("%w: rule %d anchor %q is not catch, throw, dwell@t or empty@t", ErrInvalidAnimation, i, *r.At)
		}
		if len(r.Ops) > 8 || len(r.Mods) > 8 {
			return fmt.Errorf("%w: rule %d has more than 8 ops or entries", ErrInvalidAnimation, i)
		}
		for _, o := range r.Ops {
			if err := validateOp(o); err != nil {
				return fmt.Errorf("rule %d: %w", i, err)
			}
		}
		when := map[string]any{}
		for k, v := range r.When {
			when[k] = v
		}
		if !validParams(when) {
			return fmt.Errorf("%w: rule %d chooses by more than %d keys, or not by keys", ErrInvalidAnimation, i, maxParams)
		}
		for _, m := range r.Mods {
			if !presetKey.MatchString(m.ID) || (m.V != nil && *m.V < 1) || !validParams(m.Params) {
				return fmt.Errorf("%w: rule %d entry %q is not a key", ErrInvalidAnimation, i, m.ID)
			}
		}
	}
	return nil
}
