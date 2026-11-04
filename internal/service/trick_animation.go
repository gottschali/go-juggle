package service

import (
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5/pgtype"
)

// TrickAnimation is how a trick is animated (#283): the animator's settings
// as the web app keeps them (apps/web/src/lib/animatorSettings.ts), each one
// left out for the animator's default. A preset brings its own dwell and
// tempo, so {"preset": "millsmess"} is a whole Mills Mess. The presets live
// in the web app's animator-presets package, so the server checks a preset
// is shaped like a key, not that it is one: the app reads an unknown one as
// its default.
type TrickAnimation struct {
	Preset   *string  `json:"preset,omitempty" pattern:"^[a-z0-9]{1,32}$" doc:"Key of the animator's hand movement preset, e.g. millsmess"`
	DwellPct *float64 `json:"dwellPct,omitempty" minimum:"0" maximum:"100" doc:"How long a hand holds a prop, 0-100% of what the animator supports"`
	Tempo    *float64 `json:"tempo,omitempty" minimum:"2" maximum:"6" doc:"Juggling pace in beats per second"`
	Speed    *float64 `json:"speed,omitempty" minimum:"0.1" maximum:"2" doc:"Playback speed, independent of the pace"`
	Prop     *string  `json:"prop,omitempty" enum:"ball,ring,club,teapot" doc:"The props' shape"`
}

var (
	presetKey = regexp.MustCompile(`^[a-z0-9]{1,32}$`)
	propTypes = []string{"ball", "ring", "club", "teapot"}
)

// validate checks the same bounds the API's schema does, for the settings
// that do not come through it (the built-in tricks' data).
func (a TrickAnimation) validate() error {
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
	if a == nil || *a == (TrickAnimation{}) {
		return nil, nil
	}
	if err := a.validate(); err != nil {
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
	if err := json.Unmarshal(raw, &a); err != nil || a.validate() != nil {
		return nil
	}
	return &a
}

// SetAnimation sets how a trick owner owns is animated; nil goes back to
// the defaults.
func (s *TrickService) SetAnimation(ctx context.Context, owner, id pgtype.UUID, a *TrickAnimation) (dbgen.Trick, error) {
	if _, err := s.getOwned(ctx, owner, id); err != nil {
		return dbgen.Trick{}, err
	}
	raw, err := EncodeAnimation(a)
	if err != nil {
		return dbgen.Trick{}, err
	}
	updated, err := s.q.SetTrickAnimation(ctx, dbgen.SetTrickAnimationParams{
		ID:        id,
		Animation: raw,
		UpdatedAt: requiredTimestamptz(time.Now()),
		UpdatedBy: owner,
	})
	if err != nil {
		return dbgen.Trick{}, dbError("trick: set animation", err)
	}
	return updated, nil
}
