package siteswap

import (
	"fmt"
	"slices"
	"testing"

	"github.com/gottschali/go-juggle/internal/must"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestSyncStateString(t *testing.T) {
	for _, s := range []string{"11|11", "10|11", "01|10", "1101|1101", "2|1", "|"} {
		st := must.OK(NewSyncState(s))(t)
		assert.Equal(t, s, st.String())
	}
	// the throws nothing lands on, in either hand, are left off
	assert.Equal(t, "11|10", must.OK(NewSyncState("1100|1000"))(t).String())
	for _, s := range []string{"111", "1|1|1", "1a|11", "11|1-"} {
		_, err := NewSyncState(s)
		assert.Error(t, err, s)
	}
}

func TestSyncStateSequence(t *testing.T) {
	st := must.OK(NewSyncState("10|11"))(t)
	assert.Equal(t, 3, st.Props())
	assert.Equal(t, 4, st.Len())
	// left, right on each throw in turn
	assert.Equal(t, []int{1, 1, 0, 1}, []int{st.Get(0), st.Get(1), st.Get(2), st.Get(3)})
	assert.Equal(t, 0, st.Get(9))
	assert.Equal(t, "100|111", fmt.Sprint(st.Set(5, 1)))
	assert.Equal(t, "10|11", st.String(), "Set leaves the state as it was")
	assert.True(t, StatesEqual(st, must.OK(NewSyncState("100|110"))(t)))
}

func TestSyncStateGround(t *testing.T) {
	for s, want := range map[string]bool{
		"11|11":  true,
		"11|10":  true,
		"10|11":  true,
		"1|0":    true,
		"01|11":  false,
		"10|01":  false,
		"101|11": false,
		"2|0":    false,
	} {
		st := must.OK(parseSyncState(s))(t)
		assert.Equal(t, want, st.ground(), s)
	}
}

func TestSyncPatternStates(t *testing.T) {
	for notation, want := range map[string][]string{
		"(4,4)":        {"11|11"},
		"(4,2x)*":      {"10|11", "11|10"},
		"(8,8)(4,4)":   {"111|111", "1101|1101"},
		"(4,0)(0,4)":   {"10|01", "01|10"},
		"(6x,4)(4,6x)": {"111|110", "110|111"},
	} {
		s := must.OK(New(notation))(t)
		got := make([]string, len(s.States))
		for i, st := range s.States {
			got[i] = st.String()
		}
		assert.Equal(t, want, got, notation)
	}
	// passing has no states yet
	assert.Empty(t, must.OK(New("<(4,4)|(4,4)>"))(t).States)
}

func TestSyncPatternStateGraph(t *testing.T) {
	jg := NewStateGraph(must.OK(New("(4,2x)*"))(t)).JSON()
	assert.Equal(t, []GraphNode{
		{ID: "10|11", Label: "10|11", Props: 3, Ground: true},
		{ID: "11|10", Label: "11|10", Props: 3, Ground: true},
	}, jg.Nodes)
	assert.Equal(t, []GraphEdge{
		{From: "10|11", To: "11|10", Throws: []string{"4", "2x"}, Label: "(4,2x)", Heights: []int{4, 2}},
		{From: "11|10", To: "10|11", Throws: []string{"2x", "4"}, Label: "(2x,4)", Heights: []int{2, 4}},
	}, jg.Edges)
}

func TestSyncPatternStateGraphCrossing(t *testing.T) {
	// (4,4) and (4x,4x) join the same state to itself, and stay two edges
	g := NewStateGraph(must.OK(New("(4,4)(4x,4x)(4,4)"))(t))
	labels := func() (ls []string) {
		for _, e := range g.JSON().Edges {
			ls = append(ls, e.Label)
		}
		return ls
	}
	assert.Equal(t, []string{"(4,4)", "(4x,4x)", "(4,4)"}, labels())
	g.CompressEdges()
	assert.Equal(t, []string{"(4,4)", "(4x,4x)"}, labels())
	assert.Contains(t, g.Digraph(), `"11|11" -> "11|11" [label="(4x,4x)"];`)
}

func TestSyncPatternMultiplexThrows(t *testing.T) {
	jg := NewStateGraph(must.OK(New("([44x],2)(2,[44x])"))(t)).JSON()
	require.Len(t, jg.Edges, 2)
	e := jg.Edges[slices.IndexFunc(jg.Edges, func(e GraphEdge) bool { return e.Label != "(2,[44x])" })]
	assert.Equal(t, "([44x],2)", e.Label)
	assert.Equal(t, []string{"4", "4x", "2"}, e.Throws)
	assert.Equal(t, []int{4, 4, 2}, e.Heights)
}

// syncGraphTransitions is how many edges NewSyncGraph has, counted from
// the states: one holding a prop in both hands throws them to two of the
// free throws ahead, in either order; one holding a prop in one hand to
// one of them; an empty one waits.
func syncGraphTransitions(props, width int) int {
	both := choose(2*width-2, props-2)
	one := 2 * choose(2*width-2, props-1)
	none := choose(2*width-2, props)
	free2 := 2*width - (props - 2)
	free1 := 2*width - (props - 1)
	return both*free2*(free2-1) + one*free1 + none
}

func TestSyncGraphSize(t *testing.T) {
	for props := 1; props <= 6; props++ {
		for height := Height(2); height <= 9; height++ {
			jg := NewSyncGraph(props, height).JSON()
			width := int(height) / 2
			assert.Len(t, jg.Nodes, NumSyncStates(props, height), "%d props, height %d", props, height)
			if props <= 2*width {
				assert.Len(t, jg.Edges, syncGraphTransitions(props, width), "%d props, height %d", props, height)
			}
			ids := map[string]bool{}
			for _, n := range jg.Nodes {
				ids[n.ID] = true
				assert.Equal(t, props, n.Props, n.ID)
			}
			for _, e := range jg.Edges {
				assert.True(t, ids[e.To], "%s -> %s", e.From, e.To)
				require.Len(t, e.Heights, len(e.Throws))
				for _, h := range e.Heights {
					assert.Zero(t, h%2, "sync throws are even: %s", e.Label)
					assert.LessOrEqual(t, h, int(height))
				}
			}
		}
	}
}

func TestSyncGraphGround(t *testing.T) {
	var ground []string
	for _, n := range NewSyncGraph(3, 6).JSON().Nodes {
		if n.Ground {
			ground = append(ground, n.ID)
		}
	}
	assert.Equal(t, []string{"10|11", "11|10"}, ground)
}

// Every solo sync pattern walks its full sync graph: each of its pairs of
// throws is an edge between the same two states there.
func TestSyncPatternsInSyncGraph(t *testing.T) {
	for _, notation := range []string{
		"(4,4)", "(4x,4x)", "(4,2x)*", "(6x,4)*", "(6x,2x)", "(6x,6x)(2x,2x)",
		"(8,8)(4,4)", "(4,0)(0,4)", "(6,4x)(4x,6)", "(4,6x)(2x,4)", "(6x,4)(4,2x)", "(2,0)", "(8x,4x)(4,8)", "(a,a)",
	} {
		s := must.OK(New(notation))(t, notation)
		full := map[string]bool{}
		for _, e := range NewSyncGraph(s.Props, s.MaxHeight).JSON().Edges {
			full[e.From+" "+e.Label+" "+e.To] = true
		}
		edges := NewStateGraph(s).JSON().Edges
		assert.Len(t, edges, s.Period, notation)
		for _, e := range edges {
			assert.True(t, full[e.From+" "+e.Label+" "+e.To], "%s: %s %s %s", notation, e.From, e.Label, e.To)
		}
	}
}
