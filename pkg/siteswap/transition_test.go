package siteswap

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

func vanillas(t *testing.T, patterns ...string) []*VanillaSiteswap {
	t.Helper()
	out := make([]*VanillaSiteswap, len(patterns))
	for i, p := range patterns {
		out[i] = must.OK(NewVanilla(p))(t)
	}
	return out
}

func TestShortestPatternTransition(t *testing.T) {
	g := NewFullGraph(3, 5, 1)

	t.Run("patterns through the same state need no throws between them", func(t *testing.T) {
		tr := must.OK(g.ShortestPatternTransition(vanillas(t, "3", "531")))(t)
		assert.Equal(t, 0, tr.TransitionThrows())
		assert.Len(t, tr.Throws, 4)
		assert.Equal(t, tr.Walk[0], tr.Walk[len(tr.Walk)-1])
	})

	t.Run("a rotation that shares a state is used, however the pattern is written", func(t *testing.T) {
		// 234 and 423 are one pattern, whose first state differs.
		a := must.OK(g.ShortestPatternTransition(vanillas(t, "3", "234")))(t)
		b := must.OK(g.ShortestPatternTransition(vanillas(t, "3", "423")))(t)
		assert.Equal(t, a.TransitionThrows(), b.TransitionThrows())
		assert.Equal(t, 0, a.TransitionThrows())
	})

	t.Run("the result is one siteswap that contains every pattern", func(t *testing.T) {
		patterns := []string{"3", "441", "51"}
		tr := must.OK(g.ShortestPatternTransition(vanillas(t, patterns...)))(t)
		whole := must.OK(NewVanilla(strings.Join(tr.Throws, "")))(t)
		assert.Equal(t, 3, whole.Props())
		assert.Positive(t, tr.TransitionThrows())

		var seen int
		for i, part := range tr.Parts {
			if i > 0 {
				assert.Equal(t, tr.Parts[i-1].End, part.Start, "parts follow each other")
			}
			if part.Pattern {
				seen++
			}
			assert.Equal(t, strings.Join(tr.Throws[part.Start:part.End], ""), part.Notation)
		}
		assert.Equal(t, len(patterns), seen)
		assert.Equal(t, len(tr.Walk)-1, tr.Parts[len(tr.Parts)-1].End)
	})

	t.Run("a single pattern is just itself", func(t *testing.T) {
		tr := must.OK(g.ShortestPatternTransition(vanillas(t, "531")))(t)
		assert.Equal(t, []string{"5", "3", "1"}, tr.Throws)
		assert.Equal(t, 0, tr.TransitionThrows())
	})

	t.Run("a pattern outside the graph is refused", func(t *testing.T) {
		_, err := g.ShortestPatternTransition(vanillas(t, "3", "633"))
		require.Error(t, err)
		_, err = g.ShortestPatternTransition(vanillas(t, "4"))
		require.Error(t, err)
	})

	t.Run("a graph without the pattern's throws refuses it", func(t *testing.T) {
		// 111 to 111 by a 3 is the only edge missing from this cut.
		cut := NewStateGraphFromEdges([][2]string{{"111", "1101"}, {"1101", "111"}})
		_, err := cut.ShortestPatternTransition(vanillas(t, "3"))
		require.Error(t, err)
	})

	t.Run("no patterns is an error", func(t *testing.T) {
		_, err := g.ShortestPatternTransition(nil)
		require.Error(t, err)
	})
}
