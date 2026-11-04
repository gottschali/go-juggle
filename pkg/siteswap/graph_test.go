package siteswap

import (
	"slices"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

// JSON representation tests

func TestStateGraphJSONForPattern(t *testing.T) {
	ss := must.OK(New("531"))(t, "failed to parse pattern")
	g := NewStateGraph(ss)
	jg := g.JSON()

	// The 531 pattern visits 3 distinct states with 3 transitions between them.
	require.Len(t, jg.Nodes, 3)
	require.Len(t, jg.Edges, 3)

	for _, n := range jg.Nodes {
		assert.NotEmpty(t, n.ID)
		assert.Equal(t, n.ID, n.Label)
		assert.Equal(t, 3, n.Props, "expected 3 props per state for 531, got %d on %s", n.Props, n.ID)
	}

	wantLabels := []string{"5", "3", "1"}
	gotLabels := make([]string, 0, len(jg.Edges))
	for _, e := range jg.Edges {
		assert.NotEmpty(t, e.From)
		assert.NotEmpty(t, e.To)
		assert.NotEmpty(t, e.Throws)
		gotLabels = append(gotLabels, e.Label)
	}
	slices.Sort(wantLabels)
	slices.Sort(gotLabels)
	assert.Equal(t, wantLabels, gotLabels)
}

func TestStateGraphJSONFullGraph(t *testing.T) {
	g := NewFullGraph(3, Height(5), 1)
	jg := g.JSON()

	require.NotEmpty(t, jg.Nodes, "expected non-empty nodes for full graph 3 props, height 5")
	require.NotEmpty(t, jg.Edges, "expected non-empty edges for full graph 3 props, height 5")

	nodeIDs := map[string]bool{}
	for _, n := range jg.Nodes {
		nodeIDs[n.ID] = true
		assert.Equal(t, 3, n.Props, "expected 3 props per state, got %d on %s", n.Props, n.ID)
	}
	for _, e := range jg.Edges {
		assert.True(t, nodeIDs[e.From])
		assert.True(t, nodeIDs[e.To])
		assert.NotEmpty(t, e.Label)
	}
}

func TestStateGraphJSONCompressed(t *testing.T) {
	ss := must.OK(New("441"))(t, "failed to parse pattern")
	g := NewStateGraph(ss)
	uncompressed := g.JSON()
	g.CompressEdges()
	compressed := g.JSON()

	assert.LessOrEqual(t, len(compressed.Edges), len(uncompressed.Edges))
	assert.Len(t, compressed.Nodes, len(uncompressed.Nodes))
}

func TestStateGraphJSONGroundAndHeights(t *testing.T) {
	jg := NewFullGraph(3, Height(11), 1).JSON()

	var ground []string
	for _, n := range jg.Nodes {
		if n.Ground {
			ground = append(ground, n.ID)
		}
	}
	assert.Equal(t, []string{"111"}, ground)

	for _, e := range jg.Edges {
		require.Len(t, e.Heights, len(e.Throws))
		if e.Label == "b" {
			assert.Equal(t, []int{11}, e.Heights, "letters decode to their numeric height")
		}
	}
}
