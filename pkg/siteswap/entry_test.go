package siteswap

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestPatternEntryExit(t *testing.T) {
	for notation, want := range map[string][2]string{
		"(4,4)":              {"", ""},
		"(4,2x)*":            {"", ""},
		"(4x,2)([4x4x],2x)*": {"([42],[4x2])", "(2x,2)"},
		"(8,0)":              {"(4,6x)(6,8x)", "(4x,0)(4x,0)"},
		"[33]33":             {"[32]", "[21]"},
		"<4|2>":              {"", ""}, // passing: not worked out
	} {
		entry, exit := mustPattern(t, notation).entryExit()
		assert.Equal(t, want, [2]string{entry, exit}, "%s", notation)
	}
}

// TestPatternEntryExitLeads throws the entry and exit of the excited
// patterns among many sync ones, and checks where they lead.
func TestPatternEntryExitLeads(t *testing.T) {
	follow := func(p *pattern, st patternState, throws *pattern) patternState {
		air := make(patternState, p.hands)
		for hand := range air {
			air[hand] = make([]int, 100)
			copy(air[hand], st[hand])
		}
		for beat, hands := range throws.throws {
			for hand, ths := range hands {
				require.Len(t, ths, air[hand][beat], "%s: beat %d", p, beat)
				for _, th := range ths {
					air[th.to][beat+int(th.height)]++
				}
			}
		}
		for hand := range air {
			air[hand] = air[hand][throws.period:]
		}
		return air
	}
	same := func(a, b patternState) bool {
		for hand := range a {
			for i := range 100 {
				if a.at(hand, i) != b.at(hand, i) {
					return false
				}
			}
		}
		return true
	}
	throws := []string{"0", "2", "2x", "4", "4x", "6x", "8", "[42x]", "[4x4]"}
	excited := 0
	for _, a := range throws {
		for _, b := range throws {
			for _, c := range throws {
				for _, d := range throws {
					parsed, err := parse("(" + a + "," + b + ")(" + c + "," + d + ")")
					require.NoError(t, err)
					p, err := parsed.pattern()
					if err != nil || p.validate() != nil || !p.excited() {
						continue
					}
					excited++
					start := p.states()[0]
					for _, ground := range p.groundStates() {
						require.True(t, p.ground(ground, 0), "%s: %s", p, ground)
						require.True(t, same(follow(p, ground, p.route(ground, start)), start), "%s: entry", p)
						require.True(t, same(follow(p, start, p.route(start, ground)), ground), "%s: exit", p)
					}
					entry, exit := p.entryExit()
					assert.NotEmpty(t, entry, "%s", p)
					assert.NotEmpty(t, exit, "%s", p)
				}
			}
		}
	}
	assert.Positive(t, excited)
}

func TestDirectStarts(t *testing.T) {
	for notation, want := range map[string][]DirectStart{
		"531":                {{[]int{2, 1}, "531"}},
		"153":                {{[]int{2, 1}, "531"}}, // from its ground state
		"0":                  {},
		"51":                 {{[]int{1, 2}, "51"}},
		"[33]33":             {{[]int{2, 2}, "3[33]3"}, {[]int{3, 1}, "[33]33"}},
		"(4x,2)([4x4x],2x)*": {{[]int{2, 2}, "([4x4x],2x)(2,4x)*"}, {[]int{3, 1}, "(4x,2)([4x4x],2x)*"}},
		"91":                 {{[]int{1, 4}, "91"}},  // the least uneven it has
		"561":                {{[]int{3, 1}, "561"}}, // 615 from 2 and 2 throws the 1 into a full hand
		"<4|2>":              {},
	} {
		got, err := DirectStarts(notation)
		require.NoError(t, err)
		assert.ElementsMatch(t, want, got, "%s", notation)
	}
}

// TestEntryFlights follows each prop from the entry into the pattern: it
// lands where the pattern, or a later entry throw, throws it next.
func TestEntryFlights(t *testing.T) {
	for _, notation := range []string{"51", "561", "801", "600", "40", "(8,0)", "[33]33", "(4x,2)([4x4x],2x)*"} {
		l, err := NewLadder(notation, LadderLength{Full: true})
		require.NoError(t, err)
		require.NotEmpty(t, l.Entry, notation)
		type at struct{ prop, beat, hand int }
		thrown := map[at]int{}
		for _, f := range append(append([]Flight{}, l.Entry...), l.Throws...) {
			thrown[at{f.Prop, f.Beat, f.Hand}] = f.Orbit
		}
		// a prop the full period has not thrown yet, thrown a period later
		for _, f := range l.Throws {
			thrown[at{f.Prop, f.Beat + l.FullPeriod, f.Hand}] = f.Orbit
		}
		for _, f := range l.Entry {
			assert.Negative(t, f.Beat, notation)
			orbit, ok := thrown[at{f.Prop, f.Beat + int(f.Height), f.To}]
			assert.True(t, ok, "%s: %+v", notation, f)
			assert.Equal(t, orbit, f.Orbit, "%s: %+v", notation, f)
		}
	}
	l, err := NewLadder("531", LadderLength{})
	require.NoError(t, err)
	assert.Empty(t, l.Entry)
}
