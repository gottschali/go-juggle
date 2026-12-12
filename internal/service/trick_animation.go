package service

import (
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
	"time"

	"github.com/gottschali/go-juggle/internal/apiwire"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5/pgtype"
)

// TrickAnimation is how a trick is animated (apiwire.TrickAnimation).
type TrickAnimation = apiwire.TrickAnimation

var (
	presetKey = regexp.MustCompile(`^[a-z0-9]{1,32}$`)
	propTypes = []string{"ball", "ring", "club", "teapot"}
)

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
