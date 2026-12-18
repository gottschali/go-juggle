package siteswapsvc

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
	"github.com/gottschali/go-juggle/pkg/siteswap"
)

// fullGraphLinks is what the client sends for the whole graph.
func fullGraphLinks(t *testing.T, props, height string, multiplex string) []GraphLink {
	t.Helper()
	g := must.OK(NewSiteswapService().MakeGraphJSON(props, height, multiplex))(t)
	links := make([]GraphLink, len(g.Edges))
	for i, e := range g.Edges {
		links[i] = GraphLink{Source: e.From, Target: e.To}
	}
	return links
}

func TestGraphEdgeCover(t *testing.T) {
	svc := NewSiteswapService()
	links := fullGraphLinks(t, "3", "5", "1")

	t.Run("a closed walk is one siteswap through every transition", func(t *testing.T) {
		walk := must.OK(svc.GraphEdgeCover(links, false, ""))(t)
		assert.True(t, walk.Closed)
		assert.Equal(t, "111", walk.Walk[0], "starts on the ground state by default")
		assert.Len(t, walk.Throws, len(links)+walk.Repeated)

		v := must.OK(siteswap.NewVanilla(walk.Pattern))(t)
		assert.Equal(t, 3, v.Props())

		taken := map[GraphLink]bool{}
		for i := 1; i < len(walk.Walk); i++ {
			taken[GraphLink{Source: walk.Walk[i-1], Target: walk.Walk[i]}] = true
		}
		for _, l := range links {
			assert.True(t, taken[l], "%v taken", l)
		}
	})

	t.Run("a closed walk starts where it is told", func(t *testing.T) {
		walk := must.OK(svc.GraphEdgeCover(links, false, "1101"))(t)
		assert.Equal(t, "1101", walk.Walk[0])
	})

	t.Run("an open walk is at most as long, and has no pattern unless closed", func(t *testing.T) {
		closed := must.OK(svc.GraphEdgeCover(links, false, ""))(t)
		walk := must.OK(svc.GraphEdgeCover(links, true, ""))(t)
		assert.LessOrEqual(t, walk.Repeated, closed.Repeated)
		if !walk.Closed {
			assert.Empty(t, walk.Pattern)
		}
	})

	t.Run("multiplex states have throws too", func(t *testing.T) {
		walk := must.OK(svc.GraphEdgeCover(fullGraphLinks(t, "3", "4", "2"), false, ""))(t)
		assert.NotEmpty(t, walk.Throws)
	})

	t.Run("a graph it cannot cover says so", func(t *testing.T) {
		_, err := svc.GraphEdgeCover(nil, false, "")
		require.Error(t, err)
		_, err = svc.GraphEdgeCover([]GraphLink{{"a", "b"}}, false, "a")
		require.Error(t, err)
	})
}

func TestGraphTransition(t *testing.T) {
	svc := NewSiteswapService()
	links := fullGraphLinks(t, "3", "5", "1")

	t.Run("states", func(t *testing.T) {
		walk := must.OK(svc.GraphTransition(links, []string{"111", "10101"}, nil, false))(t)
		assert.True(t, walk.Closed)
		assert.Equal(t, "111", walk.Walk[0])
		assert.Contains(t, walk.Walk, "10101")
		must.OK(siteswap.NewVanilla(walk.Pattern))(t)
		assert.Empty(t, walk.Parts)
	})

	t.Run("states one way", func(t *testing.T) {
		walk := must.OK(svc.GraphTransition(links, []string{"111", "10101"}, nil, true))(t)
		assert.False(t, walk.Closed)
		assert.Empty(t, walk.Pattern)
		assert.Equal(t, "111", walk.Walk[0])
		assert.Equal(t, "10101", walk.Walk[len(walk.Walk)-1])
	})

	t.Run("patterns", func(t *testing.T) {
		walk := must.OK(svc.GraphTransition(links, nil, []string{"3", "51"}, false))(t)
		must.OK(siteswap.NewVanilla(walk.Pattern))(t)
		kinds := map[string]int{}
		for _, p := range walk.Parts {
			kinds[p.Kind]++
		}
		assert.Equal(t, 2, kinds["pattern"])
		assert.Positive(t, kinds["transition"])
	})

	t.Run("patterns in a multiplex graph", func(t *testing.T) {
		walk := must.OK(svc.GraphTransition(fullGraphLinks(t, "3", "5", "2"), nil, []string{"3", "441"}, false))(t)
		assert.NotEmpty(t, walk.Pattern)
	})

	t.Run("refusals", func(t *testing.T) {
		_, err := svc.GraphTransition(links, nil, nil, false)
		require.Error(t, err)
		_, err = svc.GraphTransition(links, nil, []string{"54"}, false)
		require.Error(t, err)
		_, err = svc.GraphTransition(links, nil, []string{"4"}, false)
		require.Error(t, err)
		_, err = svc.GraphTransition(links, []string{"nope"}, nil, false)
		require.Error(t, err)
	})
}

func TestGraphRandomWalk(t *testing.T) {
	svc := NewSiteswapService()
	links := fullGraphLinks(t, "3", "5", "1")
	edges := map[GraphLink]bool{}
	for _, l := range links {
		edges[l] = true
	}

	t.Run("a closed walk is a siteswap of that many throws", func(t *testing.T) {
		for range 5 {
			walk := must.OK(svc.GraphRandomWalk(links, 7, false, ""))(t)
			assert.True(t, walk.Closed)
			assert.Equal(t, "111", walk.Walk[0], "starts on the ground state by default")
			assert.Len(t, walk.Throws, 7)
			for i := 1; i < len(walk.Walk); i++ {
				assert.True(t, edges[GraphLink{Source: walk.Walk[i-1], Target: walk.Walk[i]}])
			}
			v := must.OK(siteswap.NewVanilla(walk.Pattern))(t)
			assert.Equal(t, 3, v.Props(), walk.Pattern)
			assert.Equal(t, 7, v.Period(), walk.Pattern)
		}
	})

	t.Run("with no length a closed walk goes on until it is back", func(t *testing.T) {
		for range 5 {
			walk := must.OK(svc.GraphRandomWalk(links, 0, false, ""))(t)
			assert.True(t, walk.Closed)
			assert.Equal(t, "111", walk.Walk[0])
			assert.NotEmpty(t, walk.Throws)
			assert.Equal(t, 3, must.OK(siteswap.NewVanilla(walk.Pattern))(t).Props())
		}
		_, err := svc.GraphRandomWalk(links, 0, true, "") // an open walk needs its length
		require.Error(t, err)
	})

	t.Run("an open walk goes where the throws take it", func(t *testing.T) {
		for range 5 {
			walk := must.OK(svc.GraphRandomWalk(links, 5, true, "1101"))(t)
			assert.Equal(t, "1101", walk.Walk[0])
			assert.Len(t, walk.Throws, 5)
			// It is a pattern only when it happens to end where it began.
			back := walk.Walk[len(walk.Walk)-1] == "1101"
			assert.Equal(t, back, walk.Closed)
			assert.Equal(t, back, walk.Pattern != "", walk.Pattern)
		}
	})

	t.Run("it says when no walk of that length comes back", func(t *testing.T) {
		_, err := svc.GraphRandomWalk(links, 3, false, "nowhere")
		require.Error(t, err)
		_, err = svc.GraphRandomWalk(links, -1, false, "")
		require.Error(t, err)
		_, err = svc.GraphRandomWalk(links, maxRandomWalkSteps+1, false, "")
		require.Error(t, err)
		_, err = svc.GraphRandomWalk(nil, 3, false, "")
		require.Error(t, err)
	})
}
