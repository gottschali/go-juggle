package siteswap

import (
	"fmt"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// between writes the throws from one part to the next: hand, height and an x
// for a throw to the other hand.
func between(r *Routine, i int) string {
	var out []string
	for _, th := range r.Throws {
		if th.Beat < r.Parts[i].End || th.Beat >= r.Parts[i+1].Start {
			continue
		}
		s := fmt.Sprintf("%c%d", "RL"[th.Hand], th.Height)
		if th.To != th.Hand {
			s += "x"
		}
		out = append(out, s)
	}
	return strings.Join(out, " ")
}

func TestRoutineJoins(t *testing.T) {
	for _, tt := range []struct{ from, to, throws string }{
		{"3", "3", ""},
		{"3", "441", ""},
		// the left hand waits a beat, for its throws to fall on the right's
		{"3", "(4,2x)*", "R4 L3 R4x"},
		{"(4,2x)*", "3", "R3x L4x"},
		// three more come in, one onto each of the three
		{"3", "[33]", ""},
	} {
		r, err := NewRoutine([]RoutineStep{{tt.from, 6}, {tt.to, 6}})
		require.NoError(t, err)
		assert.Equal(t, tt.throws, between(r, 0), "%s to %s: %+v", tt.from, tt.to, r.Parts)
	}
}

// TestRoutineJuggles checks routines through many patterns as a juggler
// would have to: a hand throws just the props that landed in it, a prop goes
// on from where it came down, and no hand throws on two beats in a row.
func TestRoutineJuggles(t *testing.T) {
	routines := [][]string{
		{"3", "(4,2)", "(4,2x)*", "3[31]2", "[33]", "a"},
		{"3", "531", "51", "(4,2x)(2x,4)", "423", "[43]23", "([44],[44])", "9", "(a,a)"},
		{"5", "97531", "(6x,4)*", "744", "b1"},
		{"(4x,4x)", "71", "(6,4)(2,4)", "4", "534"},
	}
	for _, patterns := range routines {
		var steps []RoutineStep
		for _, p := range patterns {
			steps = append(steps, RoutineStep{p, 7})
		}
		r, err := NewRoutine(steps)
		require.NoError(t, err, "%v", patterns)
		require.Len(t, r.Parts, len(steps))

		type site struct{ beat, hand int }
		lands, last := map[int]site{}, [2]int{-9, -9}
		thrown := map[site]int{}
		for _, a := range r.Arrives {
			lands[a.Prop] = site{a.Beat, a.Hand}
		}
		end := r.Parts[len(steps)-1].End
		for _, th := range r.Throws {
			from := site{th.Beat, th.Hand}
			if at, ok := lands[th.Prop]; ok {
				assert.Equal(t, at, from, "%v: prop %d is thrown where it lands", patterns, th.Prop)
			}
			assert.Equal(t, thrown[from], th.Index, "%v: throws of beat %d are numbered", patterns, th.Beat)
			thrown[from]++
			lands[th.Prop] = site{th.Beat + int(th.Height), th.To}
			if gap := th.Beat - last[th.Hand]; gap != 0 {
				assert.Greater(t, gap, 1, "%v: hand %d hurries on beat %d", patterns, th.Hand, th.Beat)
			}
			last[th.Hand] = th.Beat
		}
		assert.Len(t, lands, r.Props)
		for prop, at := range lands {
			assert.GreaterOrEqual(t, at.beat, end, "%v: prop %d is thrown to the end", patterns, prop)
		}

		// from Loop on the throws repeat, prop for prop
		first := map[string]int{}
		for prop, at := range lands {
			first[fmt.Sprint(at.beat-end, at.hand)] += 1 << prop
		}
		again := map[string]int{}
		seen := map[int]bool{}
		for _, th := range r.Throws {
			if th.Beat >= r.Loop && !seen[th.Prop] {
				seen[th.Prop] = true
				again[fmt.Sprint(th.Beat-r.Loop, th.Hand)] += 1 << th.Prop
			}
		}
		assert.Equal(t, again, first, "%v: loops", patterns)
		for i := range len(steps) - 1 {
			t.Logf("%s -> %s after %d: %q", patterns[i], patterns[i+1], r.Parts[i].End-r.Parts[i].Start, between(r, i))
		}
	}
}

func TestRoutineErrors(t *testing.T) {
	for _, steps := range [][]RoutineStep{
		nil,
		{{"32", 4}},
		{{"<3p|3p>", 4}},
		{{"5", 4}, {"3", 4}},
		{{"3", -1}},
		{{"3", 1 << 30}, {"3", 1}},
	} {
		_, err := NewRoutine(steps)
		assert.Error(t, err, "%v", steps)
	}
}
