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
		"a preset that is no key": {Preset: new("Mills Mess")},
		"an unknown prop":         {Prop: new("chainsaw")},
		"a tempo too fast":        {Tempo: new(9.0)},
		"a negative dwell":        {DwellPct: new(-1.0)},
		"no speed at all":         {Speed: new(0.0)},
		"an unknown multiplex":    {Multiplex: new("diagonal")},
		"a throw that is no key":  {Throws: map[string]BeatStyle{"first": {Throw: new("claw")}}},
		"a throw in no style":     {Throws: map[string]BeatStyle{"2.1": {Throw: new("flip")}}},
		"an unknown catch style":  {CatchStyle: new("flip")},
	} {
		_, err := EncodeAnimation(&bad)
		assert.ErrorIs(t, err, ErrInvalidAnimation, name)
	}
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
