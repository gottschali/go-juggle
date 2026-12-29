package service

import (
	"context"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

func TestEncodeAnimation(t *testing.T) {
	raw := must.OK(EncodeAnimation(&TrickAnimation{Preset: new("millsmess"), Tempo: new(3.5)}))(t)
	assert.JSONEq(t, `{"preset":"millsmess","tempo":3.5}`, string(raw))
	assert.Equal(t, &TrickAnimation{Preset: new("millsmess"), Tempo: new(3.5)}, DecodeAnimation(raw))

	for _, none := range []*TrickAnimation{nil, {}} {
		assert.Nil(t, must.OK(EncodeAnimation(none))(t), "settings that set nothing are stored as NULL")
	}
	for name, bad := range map[string]TrickAnimation{
		"a preset that is no key":    {Preset: new("Mills Mess")},
		"an unknown prop":            {Prop: new("chainsaw")},
		"a tempo too fast":           {Tempo: new(9.0)},
		"a negative dwell":           {DwellPct: new(-1.0)},
		"no speed at all":            {Speed: new(0.0)},
		"an unknown multiplex":       {Multiplex: new("diagonal")},
		"a throw that is no key":     {Throws: map[string]BeatStyle{"first": {Throw: new("claw")}}},
		"a throw in no style":        {Throws: map[string]BeatStyle{"2.1": {Throw: new("flip")}}},
		"an unknown catch style":     {CatchStyle: new("flip")},
		"a spin that points nowhere": {Spin: &PropSpin{Orient: "up"}},
		"a spin about no axis":       {Spin: &PropSpin{Orient: "+z", Axis: new("w")}},
		"a third of a turn":          {Spin: &PropSpin{Orient: "+z", Axis: new("x"), Turns: new(0.33)}},
	} {
		_, err := EncodeAnimation(&bad)
		assert.ErrorIs(t, err, ErrInvalidAnimation, name)
	}
}

func TestEncodeAnimationSpin(t *testing.T) {
	doubles := &TrickAnimation{Prop: new("club"), Spin: &PropSpin{Orient: "+z", Axis: new("x"), Turns: new(2.0)}}
	raw := must.OK(EncodeAnimation(doubles))(t)
	assert.JSONEq(t, `{"prop":"club","spin":{"orient":"+z","axis":"x","turns":2}}`, string(raw))
	assert.Equal(t, doubles, DecodeAnimation(raw))
	assert.NotNil(t, must.OK(EncodeAnimation(&TrickAnimation{Spin: &PropSpin{Orient: "+z"}}))(t), "a spin alone is a setting")
}

func TestEncodeAnimationMultiplex(t *testing.T) {
	a := &TrickAnimation{Multiplex: new("side"), CatchStyle: new("claw"), Throws: map[string]BeatStyle{"0.1": {Multiplex: new("stacked"), Throw: new("penguin")}}}
	raw := must.OK(EncodeAnimation(a))(t)
	assert.JSONEq(t, `{"multiplex":"side","catchStyle":"claw","throws":{"0.1":{"multiplex":"stacked","throw":"penguin"}}}`, string(raw))
	assert.Equal(t, a, DecodeAnimation(raw))
	assert.NotNil(t, must.OK(EncodeAnimation(&TrickAnimation{Throws: map[string]BeatStyle{"2.0": {Catch: new("claw")}}}))(t),
		"styled throws alone are settings")
	inverted := &TrickAnimation{Throws: map[string]BeatStyle{"1.0": {Throw: new("inverted"), Catch: new("inverted")}}}
	assert.Equal(t, inverted, DecodeAnimation(must.OK(EncodeAnimation(inverted))(t)), "an inverted throw and catch are kept")
}

// cascadeChoreo is the cascade's hands as a choreography of the trick's own.
func cascadeChoreo() *Choreo {
	slot := func(s float64) ChoreoSlot {
		return ChoreoSlot{
			Thr: []float64{s * 7, 0, 100}, Cat: []float64{s * 33, 0, 100},
			CarryVia: [][]float64{}, EmptyVia: [][]float64{{s * 22, 0, 108}},
		}
	}
	return &Choreo{Period: 2, Events: [][]ChoreoSlot{{slot(1)}, {slot(-1)}}}
}

func TestEncodeAnimationModifiersAndChoreo(t *testing.T) {
	a := &TrickAnimation{Modifiers: []string{"reverse", "inverted"}, Choreo: cascadeChoreo()}
	a.Choreo.Events[0][0].CatchPose = new("claw")
	a.Choreo.Events[0][0].EmptyT = []float64{0.4}
	raw := must.OK(EncodeAnimation(a))(t)
	assert.Equal(t, a, DecodeAnimation(raw))
	assert.NotNil(t, must.OK(EncodeAnimation(&TrickAnimation{Modifiers: []string{"claw"}}))(t), "modifiers alone are settings")

	bad := map[string]func(c *TrickAnimation){
		"a modifier that is no key": func(c *TrickAnimation) { c.Modifiers = []string{"Reverse!"} },
		"a modifier twice":          func(c *TrickAnimation) { c.Modifiers = []string{"claw", "claw"} },
		"an odd period":             func(c *TrickAnimation) { c.Choreo.Period = 3 },
		"one hand":                  func(c *TrickAnimation) { c.Choreo.Events = c.Choreo.Events[:1] },
		"slots not period/2":        func(c *TrickAnimation) { c.Choreo.Period = 4 },
		"a point of two numbers":    func(c *TrickAnimation) { c.Choreo.Events[0][0].Thr = []float64{1, 2} },
		"a point out of reach":      func(c *TrickAnimation) { c.Choreo.Events[1][0].EmptyVia = [][]float64{{0, 0, 9000}} },
		"an unknown pose":           func(c *TrickAnimation) { c.Choreo.Events[1][0].ThrowPose = new("flip") },
		"a time for no point":       func(c *TrickAnimation) { c.Choreo.Events[0][0].CarryT = []float64{0.5} },
		"a hold of no time":         func(c *TrickAnimation) { c.Choreo.Events[0][0].Dwell = new(0.0) },
		"a time past the end":       func(c *TrickAnimation) { c.Choreo.Events[0][0].EmptyT = []float64{1} },
	}
	for name, spoil := range bad {
		c := &TrickAnimation{Choreo: cascadeChoreo()}
		spoil(c)
		_, err := EncodeAnimation(c)
		assert.ErrorIs(t, err, ErrInvalidAnimation, name)
	}
}

func TestDecodeAnimationReadsWhatNoLongerFitsAsNone(t *testing.T) {
	assert.Nil(t, DecodeAnimation(nil))
	assert.Nil(t, DecodeAnimation([]byte(`{"tempo":"fast"}`)), "a field whose type changed")
	assert.Nil(t, DecodeAnimation([]byte(`{"tempo":60}`)), "a value out of today's bounds")
	assert.Equal(t, &TrickAnimation{}, DecodeAnimation([]byte(`{"camera":"bird"}`)), "an unknown field is ignored")
}

func TestTrickService_SetAnimation(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	ctx := context.Background()
	owner, other := createTestUser(t, q), createTestUser(t, q)
	trick := must.OK(tricks.Create(ctx, owner.ID, newTestUUID(t), named("mills-mess")))(t, "Create")

	set := must.OK(tricks.SetAnimation(ctx, owner.ID, trick.ID, &TrickAnimation{Preset: new("millsmess"), Prop: new("club")}))(t)
	assert.Equal(t, &TrickAnimation{Preset: new("millsmess"), Prop: new("club")}, DecodeAnimation(set.Animation))
	assert.True(t, set.UpdatedAt.Time.After(trick.UpdatedAt.Time) || set.UpdatedAt.Time.Equal(trick.UpdatedAt.Time))

	_, err := tricks.SetAnimation(ctx, other.ID, trick.ID, &TrickAnimation{Preset: new("cascade")})
	require.ErrorIs(t, err, ErrNotFound, "someone else's trick")
	_, err = tricks.SetAnimation(ctx, owner.ID, trick.ID, &TrickAnimation{Tempo: new(20.0)})
	require.ErrorIs(t, err, ErrInvalidAnimation)

	cleared := must.OK(tricks.SetAnimation(ctx, owner.ID, trick.ID, nil))(t)
	assert.Nil(t, cleared.Animation)
}
