package siteswap

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

func TestStateGraphEdgeCover(t *testing.T) {
	for _, tc := range []struct {
		props, height int
		eulerian      bool
	}{
		{1, 2, true},
		{3, 3, true},
		{2, 4, false},
		{3, 5, false},
	} {
		g := NewFullGraph(tc.props, Height(tc.height), 1)
		ground := strings.Repeat("1", tc.props)
		c := must.OK(g.ShortestClosedEdgeCover(ground))(t)
		assert.Equal(t, tc.eulerian, c.Repeated() == 0, "b=%d h=%d repeats %d", tc.props, tc.height, c.Repeated())

		// The closed walk's throws are a siteswap through every transition.
		throws := must.OK(WalkThrows(c.Walk))(t)
		require.Len(t, throws, c.Length())
		ss := must.OK(NewVanilla(strings.Join(throws, "")))(t)
		assert.Equal(t, tc.props, ss.Props())

		open := must.OK(g.ShortestOpenEdgeCover())(t)
		assert.LessOrEqual(t, open.Length(), c.Length())
		assert.GreaterOrEqual(t, open.Length(), c.Edges)

	}
}
