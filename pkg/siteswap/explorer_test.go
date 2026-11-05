package siteswap

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

func TestRotationClass(t *testing.T) {
	assert.Equal(t, rotationClass([]Height{5, 3, 1}), rotationClass([]Height{1, 5, 3}))
	assert.NotEqual(t, rotationClass([]Height{5, 3, 1}), rotationClass([]Height{4, 4, 1}))
}

func TestFillPatternGraph(t *testing.T) {
	root := Vanilla(3)
	g := must.OK(FillPatternGraph(root, []*VanillaSiteswap{root, Vanilla(3, 3)}))(t)
	assert.Equal(t, 2, g.Cap)
	assert.Empty(t, g.SkippedPeriods)
	// All 3-ball patterns of period 1 and 2.
	assert.Equal(t, []string{"3", "33", "42", "51", "60"}, g.Nodes)
	for _, e := range g.Edges {
		assert.Less(t, e.A, e.B)
	}
	assert.Contains(t, g.Edges, PatternEdge{"33", "42", SwapEdge})
	assert.Contains(t, g.Edges, PatternEdge{"3", "33", RepeatEdge})
}

func TestFillPatternGraphSwapEdgesReverse(t *testing.T) {
	root := Vanilla(3, 3, 3)
	g := must.OK(FillPatternGraph(root, []*VanillaSiteswap{root}))(t)
	require.NotEmpty(t, g.Edges)
	reaches := func(from, to string) bool {
		s := must.OK(NewVanilla(from))(t)
		for _, heights := range swapNeighbors(s.heights) {
			if rotationClass(heights) == rotationClass(must.OK(NewVanilla(to))(t).heights) {
				return true
			}
		}
		return false
	}
	for _, e := range g.Edges {
		if e.Kind == SwapEdge {
			assert.True(t, reaches(e.A, e.B) && reaches(e.B, e.A), "%s %s", e.A, e.B)
		}
	}
}
