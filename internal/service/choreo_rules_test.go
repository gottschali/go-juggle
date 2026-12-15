package service

import (
	"testing"

	"github.com/stretchr/testify/assert"

	"github.com/gottschali/go-juggle/internal/must"
)

// crossunder4x is a rule of the choreography model: every 4 that crosses is
// thrown from the other side, under the other arm.
func crossunder4x() ChoreoRule {
	return ChoreoRule{
		Select: ChoreoSelector{Height: new(4.0), Crossing: new(true)},
		Mods:   []ChoreoModRef{{ID: "crossunder"}},
	}
}

func TestEncodeAnimationRules(t *testing.T) {
	slam := ChoreoRule{
		Select: ChoreoSelector{Hand: new(1), Beat: &ChoreoCycleAt{Period: 4, I: 1}},
		At:     new("throw"),
		Ops:    []ChoreoOp{{Op: "offset", V: []float64{0, 0, 40}}, {Op: "pose", Pose: new("claw")}},
	}
	a := &TrickAnimation{Preset: new("cascade"), Rules: []ChoreoRule{crossunder4x(), slam}}
	raw := must.OK(EncodeAnimation(a))(t)
	assert.Equal(t, a, DecodeAnimation(raw))
	assert.NotNil(t, must.OK(EncodeAnimation(&TrickAnimation{Rules: []ChoreoRule{crossunder4x()}}))(t), "rules alone are settings")
	assert.NotNil(t, must.OK(EncodeAnimation(&TrickAnimation{Rules: []ChoreoRule{{
		Select: ChoreoSelector{}, At: new("dwell@0.5"), Ops: []ChoreoOp{{Op: "via", Position: new("across")}},
	}}}))(t), "a named position at a fraction of the dwell")
	withParams := &TrickAnimation{Rules: []ChoreoRule{
		{Select: ChoreoSelector{Height: new(2.0)}, Mods: []ChoreoModRef{{ID: "circle", Params: map[string]any{"turn": "inward", "radius": 20.0}}}},
		{Select: ChoreoSelector{Hand: new(1)}, At: new("catch"), Ops: []ChoreoOp{{Op: "peak"}}},
		{Select: ChoreoSelector{}, At: new("empty@0"), Ops: []ChoreoOp{{Op: "circle", Radius: new(10.0), Turn: new("outward")}}},
		{Select: ChoreoSelector{Caught: &ChoreoCaught{Height: new(4.0), Crossing: new(true)}}, Ops: []ChoreoOp{{Op: "part", Axis: new("height")}}},
		{Select: ChoreoSelector{Height: new(2.0)}, At: new("catch"), Ops: []ChoreoOp{{Op: "place", V: []float64{8, 0, 0}, Rel: new("otherHand")}}},
		{Select: ChoreoSelector{Height: new(2.0)}, At: new("empty@0"), Ops: []ChoreoOp{{Op: "circle", Radius: new(12.0), Turn: new("inward"), Round: new("otherProp")}}},
	}}
	assert.Equal(t, withParams, DecodeAnimation(must.OK(EncodeAnimation(withParams))(t)), "parameters, a peak, a circle, a caught throw and a part")

	bad := map[string]func(r *ChoreoRule){
		"a hand that is none":     func(r *ChoreoRule) { r.Select.Hand = new(2) },
		"a beat past its period":  func(r *ChoreoRule) { r.Select.Beat = &ChoreoCycleAt{Period: 4, I: 4} },
		"an anchor that is none":  func(r *ChoreoRule) { r.At = new("dwell") },
		"a fraction past the end": func(r *ChoreoRule) { r.At = new("empty@1.5") },
		"an op without its value": func(r *ChoreoRule) { r.Ops = []ChoreoOp{{Op: "offset"}} },
		"a point and a name":      func(r *ChoreoRule) { r.Ops = []ChoreoOp{{Op: "place", V: []float64{1, 2, 3}, Position: new("across")}} },
		"a point out of reach":    func(r *ChoreoRule) { r.Ops = []ChoreoOp{{Op: "place", V: []float64{0, 0, 9000}}} },
		"an unknown transform":    func(r *ChoreoRule) { r.Ops = []ChoreoOp{{Op: "transform", Kind: new("twirl")}} },
		"an elbow neither way":    func(r *ChoreoRule) { r.Ops = []ChoreoOp{{Op: "elbow", Elbow: new("sideways")}} },
		"an entry that is no key": func(r *ChoreoRule) { r.Mods = []ChoreoModRef{{ID: "Cross Under"}} },
		"an op the model lacks":   func(r *ChoreoRule) { r.Ops = []ChoreoOp{{Op: "teleport"}} },
		"a circle without a turn": func(r *ChoreoRule) { r.Ops = []ChoreoOp{{Op: "circle", Radius: new(10.0)}} },
		"a part without an axis":  func(r *ChoreoRule) { r.Ops = []ChoreoOp{{Op: "part"}} },
		"a point from nothing":    func(r *ChoreoRule) { r.Ops = []ChoreoOp{{Op: "via", V: []float64{0, 0, 0}, Rel: new("moon")}} },
		"an offset from a prop":   func(r *ChoreoRule) { r.Ops = []ChoreoOp{{Op: "offset", V: []float64{0, 0, 0}, Rel: new("prop")}} },
		"a caught height too far": func(r *ChoreoRule) { r.Select.Caught = &ChoreoCaught{Height: new(99.0)} },
		"a parameter of a list": func(r *ChoreoRule) {
			r.Mods = []ChoreoModRef{{ID: "circle", Params: map[string]any{"turn": []any{"in"}}}}
		},
		"a parameter out of reach": func(r *ChoreoRule) { r.Mods = []ChoreoModRef{{ID: "slam", Params: map[string]any{"raise": 9000.0}}} },
	}
	for name, spoil := range bad {
		r := crossunder4x()
		spoil(&r)
		_, err := EncodeAnimation(&TrickAnimation{Rules: []ChoreoRule{r}})
		assert.ErrorIs(t, err, ErrInvalidAnimation, name)
	}
}
