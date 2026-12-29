package service

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"regexp"
	"slices"
	"time"

	"github.com/gottschali/go-juggle/internal/apiwire"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5/pgtype"
)

// The animation's types are the API's (internal/apiwire/animation.go);
// this file checks them and keeps them.
type (
	// TrickAnimation is apiwire.TrickAnimation.
	TrickAnimation = apiwire.TrickAnimation
	// Choreo is apiwire.Choreo.
	Choreo = apiwire.Choreo
	// ChoreoSlot is apiwire.ChoreoSlot.
	ChoreoSlot = apiwire.ChoreoSlot
	// PropSpin is apiwire.PropSpin.
	PropSpin = apiwire.PropSpin
	// BeatStyle is apiwire.BeatStyle.
	BeatStyle = apiwire.BeatStyle
)

// maxChoreoCm bounds a choreography's points: further than this from the
// juggler's feet is out of any reach.
const maxChoreoCm = 400

func validateChoreo(c Choreo) error {
	if c.Period < 2 || c.Period > 64 || c.Period%2 != 0 {
		return fmt.Errorf("%w: choreography period %d is not an even 2-64", ErrInvalidAnimation, c.Period)
	}
	if len(c.Events) != 2 {
		return fmt.Errorf("%w: choreography has %d hands, not 2", ErrInvalidAnimation, len(c.Events))
	}
	point := func(p []float64) bool {
		return len(p) == 3 && !slices.ContainsFunc(p, func(v float64) bool { return !(v >= -maxChoreoCm && v <= maxChoreoCm) })
	}
	for hand, slots := range c.Events {
		if len(slots) != c.Period/2 {
			return fmt.Errorf("%w: choreography hand %d has %d slots, not %d", ErrInvalidAnimation, hand, len(slots), c.Period/2)
		}
		for i, s := range slots {
			ok := point(s.Thr) && point(s.Cat) && len(s.CarryVia) <= 8 && len(s.EmptyVia) <= 8 &&
				!slices.ContainsFunc(s.CarryVia, func(p []float64) bool { return !point(p) }) &&
				!slices.ContainsFunc(s.EmptyVia, func(p []float64) bool { return !point(p) })
			ok = ok && viaTimes(s.CarryT, len(s.CarryVia)) && viaTimes(s.EmptyT, len(s.EmptyVia)) &&
				(s.Dwell == nil || (*s.Dwell > 0 && *s.Dwell <= 8))
			for _, pose := range []*string{s.CatchPose, s.ThrowPose} {
				ok = ok && (pose == nil || slices.Contains(handStyles, *pose))
			}
			if !ok {
				return fmt.Errorf("%w: choreography hand %d slot %d is not x y z points within %d cm, rising times, a dwell and poses", ErrInvalidAnimation, hand, i, maxChoreoCm)
			}
		}
	}
	return nil
}

// viaTimes reports whether ts times n via points: none, or one each,
// rising, between 0 and 1.
func viaTimes(ts []float64, n int) bool {
	if ts == nil {
		return true
	}
	if len(ts) != n {
		return false
	}
	for i, t := range ts {
		if !(t > 0 && t < 1) || (i > 0 && t <= ts[i-1]) {
			return false
		}
	}
	return true
}

var (
	presetKey = regexp.MustCompile(`^[a-z0-9]{1,32}$`)
	propTypes = []string{"ball", "ring", "club", "teapot"}
	// spinOrients and spinAxes are animator-core's SpinDirection and SpinAxis values.
	spinOrients = []string{"+x", "-x", "+y", "-y", "+z", "-z"}
	spinAxes    = []string{"x", "y", "z"}
	// multiplexStyles are animator-core's MultiplexStyle values.
	multiplexStyles = []string{"stacked", "side"}
	handStyles      = []string{"normal", "claw", "penguin", "inverted"}
	throwKey        = regexp.MustCompile(`^\d{1,6}\.\d{1,3}$`)
)

// maxStyledThrows bounds Throws: a pattern's full period has no more
// multiplex throws than this in any pattern the animator can show.
const maxStyledThrows = 512

func animationEmpty(a TrickAnimation) bool {
	return a.Preset == nil && a.DwellPct == nil && a.Tempo == nil && a.Speed == nil &&
		a.Prop == nil && a.Spin == nil && a.Multiplex == nil && a.ThrowStyle == nil && a.CatchStyle == nil && len(a.Throws) == 0 &&
		len(a.Modifiers) == 0 && a.Choreo == nil && len(a.Rules) == 0
}

func validateSpin(s PropSpin) error {
	if !slices.Contains(spinOrients, s.Orient) || (s.Axis != nil && !slices.Contains(spinAxes, *s.Axis)) {
		return fmt.Errorf("%w: animation spin does not point along or turn about x, y or z", ErrInvalidAnimation)
	}
	if t := s.Turns; t != nil && (!(*t >= 0.5 && *t <= 6) || *t*2 != math.Trunc(*t*2)) {
		return fmt.Errorf("%w: animation spin of %v turns is not 0.5-6 in halves", ErrInvalidAnimation, *t)
	}
	return nil
}

// validate checks the same bounds the API's schema does, for the settings
// that do not come through it (the built-in tricks' data).
func validateAnimation(a TrickAnimation) error {
	inRange := func(name string, v *float64, lo, hi float64) error {
		if v != nil && (*v < lo || *v > hi) {
			return fmt.Errorf("%w: animation %s %v is outside %v-%v", ErrInvalidAnimation, name, *v, lo, hi)
		}
		return nil
	}
	if a.Preset != nil && !presetKey.MatchString(*a.Preset) {
		return fmt.Errorf("%w: animation preset %q is not a preset key", ErrInvalidAnimation, *a.Preset)
	}
	if a.Prop != nil && !slices.Contains(propTypes, *a.Prop) {
		return fmt.Errorf("%w: animation prop %q is not one of %v", ErrInvalidAnimation, *a.Prop, propTypes)
	}
	if a.Spin != nil {
		if err := validateSpin(*a.Spin); err != nil {
			return err
		}
	}
	if a.Multiplex != nil && !slices.Contains(multiplexStyles, *a.Multiplex) {
		return fmt.Errorf("%w: animation multiplex %q is not one of %v", ErrInvalidAnimation, *a.Multiplex, multiplexStyles)
	}
	if len(a.Throws) > maxStyledThrows {
		return fmt.Errorf("%w: animation styles %d throws, at most %d", ErrInvalidAnimation, len(a.Throws), maxStyledThrows)
	}
	for name, v := range map[string]*string{"throw style": a.ThrowStyle, "catch style": a.CatchStyle} {
		if v != nil && !slices.Contains(handStyles, *v) {
			return fmt.Errorf("%w: animation %s %q is not one of %v", ErrInvalidAnimation, name, *v, handStyles)
		}
	}
	for k, b := range a.Throws {
		if !throwKey.MatchString(k) {
			return fmt.Errorf("%w: animation throw %q is not a beat and index like 2.1", ErrInvalidAnimation, k)
		}
		for name, v := range map[string]struct {
			val *string
			of  []string
		}{"multiplex": {b.Multiplex, multiplexStyles}, "throw": {b.Throw, handStyles}, "catch": {b.Catch, handStyles}} {
			if v.val != nil && !slices.Contains(v.of, *v.val) {
				return fmt.Errorf("%w: animation throw %q %s %q is not one of %v", ErrInvalidAnimation, k, name, *v.val, v.of)
			}
		}
	}
	if len(a.Modifiers) > 8 {
		return fmt.Errorf("%w: animation has %d modifiers, at most 8", ErrInvalidAnimation, len(a.Modifiers))
	}
	for i, m := range a.Modifiers {
		if !presetKey.MatchString(m) || slices.Contains(a.Modifiers[:i], m) {
			return fmt.Errorf("%w: animation modifier %q is not a key, or comes twice", ErrInvalidAnimation, m)
		}
	}
	if a.Choreo != nil {
		if err := validateChoreo(*a.Choreo); err != nil {
			return err
		}
	}
	if err := validateRules(a.Rules); err != nil {
		return err
	}
	if err := inRange("dwellPct", a.DwellPct, 0, 100); err != nil {
		return err
	}
	if err := inRange("tempo", a.Tempo, 2, 6); err != nil {
		return err
	}
	return inRange("speed", a.Speed, 0.1, 2)
}

// EncodeAnimation is the column's value for a: NULL for none, or for one
// that sets nothing.
func EncodeAnimation(a *TrickAnimation) ([]byte, error) {
	if a == nil || animationEmpty(*a) {
		return nil, nil
	}
	if err := validateAnimation(*a); err != nil {
		return nil, err
	}
	b, err := json.Marshal(a)
	if err != nil {
		return nil, fmt.Errorf("encode animation: %w", err)
	}
	return b, nil
}

// DecodeAnimation reads the column back, nil for NULL. A value that no
// longer reads (a field renamed since) is nil too: the trick then animates
// with the defaults rather than failing to load.
func DecodeAnimation(raw []byte) *TrickAnimation {
	if len(raw) == 0 {
		return nil
	}
	var a TrickAnimation
	if err := json.Unmarshal(raw, &a); err != nil || validateAnimation(a) != nil {
		return nil
	}
	return &a
}

// SetAnimation sets how a trick owner owns is animated; nil goes back to
// the defaults.
func (s *TrickService) SetAnimation(ctx context.Context, owner, id pgtype.UUID, a *TrickAnimation) (dbgen.Trick, error) {
	return writeOwnedTrick(ctx, s, owner, id, func(q *dbgen.Queries) (dbgen.Trick, error) {
		raw, err := EncodeAnimation(a)
		if err != nil {
			return dbgen.Trick{}, err
		}
		updated, err := q.SetTrickAnimation(ctx, dbgen.SetTrickAnimationParams{
			ID:        id,
			Animation: raw,
			UpdatedAt: requiredTimestamptz(time.Now()),
			UpdatedBy: owner,
		})
		if err != nil {
			return dbgen.Trick{}, dbError("trick: set animation", err)
		}
		return updated, nil
	})
}
