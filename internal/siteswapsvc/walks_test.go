package siteswapsvc

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
	"github.com/gottschali/go-juggle/pkg/siteswap"
)

func TestEdgeCover(t *testing.T) {
	svc := NewSiteswapService()

	t.Run("is the edge cover of the whole graph", func(t *testing.T) {
		walk := must.OK(svc.EdgeCover(EdgeCoverParams{Props: "3", Height: "5"}))(t)
		links := must.OK(svc.GraphEdgeCover(fullGraphLinks(t, "3", "5", "1"), false, "111"))(t)
		assert.Len(t, walk.Throws, len(links.Throws))
		assert.Equal(t, links.Repeated, walk.Repeated)
		again := must.OK(svc.EdgeCover(EdgeCoverParams{Props: "3", Height: "5"}))(t)
		assert.Equal(t, walk, again, "the same walk every time, so the CLI and the API agree")
		assert.Equal(t, "111", walk.Walk[0], "starts on the ground state")
		assert.Equal(t, 3, must.OK(siteswap.NewVanilla(walk.Pattern))(t).Props())
	})

	t.Run("starts where it is told, or anywhere", func(t *testing.T) {
		walk := must.OK(svc.EdgeCover(EdgeCoverParams{Props: "3", Height: "5", Start: "1101"}))(t)
		assert.Equal(t, "1101", walk.Walk[0])
		open := must.OK(svc.EdgeCover(EdgeCoverParams{Props: "3", Height: "5", Open: true}))(t)
		assert.LessOrEqual(t, open.Repeated, walk.Repeated)
	})

	t.Run("takes a height as a number or a throw", func(t *testing.T) {
		number := must.OK(svc.EdgeCover(EdgeCoverParams{Props: "2", Height: "10"}))(t)
		throw := must.OK(svc.EdgeCover(EdgeCoverParams{Props: "2", Height: "a"}))(t)
		assert.Equal(t, number, throw)
	})

	t.Run("multiplex", func(t *testing.T) {
		walk := must.OK(svc.EdgeCover(EdgeCoverParams{Props: "3", Height: "4", Multiplex: "2"}))(t)
		assert.NotEmpty(t, walk.Throws)
	})

	t.Run("refuses what it cannot read", func(t *testing.T) {
		for _, p := range []EdgeCoverParams{
			{Props: "x", Height: "5"},
			{Props: "3", Height: "-1"},
			{Props: "3", Height: "5", Multiplex: "0"},
			{Props: "3", Height: "2"},
		} {
			_, err := svc.EdgeCover(p)
			require.Error(t, err, "%+v", p)
		}
	})

	t.Run("the bounded one refuses a graph too big", func(t *testing.T) {
		_, err := svc.EdgeCoverBounded(EdgeCoverParams{Props: "7", Height: "14"})
		require.ErrorIs(t, err, ErrGraphTooLarge)
		_, err = svc.EdgeCover(EdgeCoverParams{Props: "3", Height: "5"})
		require.NoError(t, err)
	})
}

func TestTransition(t *testing.T) {
	svc := NewSiteswapService()

	t.Run("juggles each pattern once", func(t *testing.T) {
		walk := must.OK(svc.Transition([]string{"531", "441"}, false))(t)
		assert.True(t, walk.Closed)
		must.OK(siteswap.NewVanilla(walk.Pattern))(t)
		var patterns []string
		for _, p := range walk.Parts {
			if p.Kind == "pattern" {
				patterns = append(patterns, p.Notation)
			}
		}
		assert.Len(t, patterns, 2)
	})

	t.Run("is the transition through the full graph", func(t *testing.T) {
		walk := must.OK(svc.Transition([]string{"531", "441"}, true))(t)
		links := must.OK(svc.GraphTransition(fullGraphLinks(t, "3", "5", "1"), nil, []string{"531", "441"}, true))(t)
		assert.Len(t, walk.Throws, len(links.Throws))
	})

	t.Run("refuses", func(t *testing.T) {
		for _, patterns := range [][]string{nil, {"54"}, {"531", "4"}} {
			_, err := svc.Transition(patterns, false)
			require.Error(t, err, "%v", patterns)
		}
		_, err := svc.TransitionBounded([]string{"3", "3", "3", "3", "3", "3", "3", "3", "3"}, false)
		require.Error(t, err)
	})
}

// TestHeightAsAThrow: every entry point reads a height as a number or a
// throw, 10 or a, alike.
func TestHeightAsAThrow(t *testing.T) {
	svc := NewSiteswapService()
	assert.Equal(t, must.OK(svc.MakeGraph("2", "10", "1"))(t), must.OK(svc.MakeGraph("2", "a", "1"))(t))
	assert.Equal(t, must.OK(svc.MakeGraphJSON("2", "10", "1"))(t), must.OK(svc.MakeGraphJSON("2", "a", "1"))(t))
	assert.Equal(t, must.OK(svc.MakeSyncGraph("2", "10"))(t), must.OK(svc.MakeSyncGraph("2", "a"))(t))
	assert.Equal(t, must.OK(svc.MakeDiagram(DiagramParams{Props: "2", Height: "10"}))(t),
		must.OK(svc.MakeDiagram(DiagramParams{Props: "2", Height: "a"}))(t))
	_, err := svc.MakeGraph("2", "-1", "1")
	require.Error(t, err)
}
