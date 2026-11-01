package siteswap

import (
	"slices"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

// TSP Tests

func TestTSP(t *testing.T) {
	// Create a simple weighted graph for testing
	g := NewWeightedGraph[string]()

	// Add edges to form a triangle: A -> B -> C -> A
	g.AddEdge("A", "B", 1)
	g.AddEdge("B", "C", 2)
	g.AddEdge("C", "A", 3)

	// Add some additional edges to make it more interesting
	g.AddEdge("A", "C", 5) // Direct A->C with higher cost
	g.AddEdge("B", "A", 4) // Direct B->A
	g.AddEdge("C", "B", 1) // Direct C->B with low cost

	path := must.OK(g.tsp())(t, "TSP failed")

	t.Logf("TSP path: %v", path)

	// Verify the path visits all nodes and returns to start
	if len(path) < 4 { // should be at least start + 2 other nodes + return to start
		t.Errorf("Path too short: %v", path)
	}

	assert.Equal(t, path[len(path)-1], path[0])

	// Check that all nodes are visited
	visited := make(map[string]bool)
	for _, node := range path[:len(path)-1] { // exclude the final return to start
		visited[node] = true
	}

	expectedNodes := []string{"A", "B", "C"}
	for _, node := range expectedNodes {
		assert.True(t, visited[node], "Node %s not visited in path %v", node, path)
	}
}

func TestTSPSingleNode(t *testing.T) {
	g := NewWeightedGraph[string]()
	g.AddEdge("A", "A", 0) // self-loop

	path := must.OK(g.tsp())(t, "TSP failed for single node")

	expected := []string{"A", "A"}
	assert.Len(t, path, 2, "Expected %v, got %v", expected, path)
	assert.Equal(t, "A", path[0], "Expected %v, got %v", expected, path)
	assert.Equal(t, "A", path[1], "Expected %v, got %v", expected, path)
}

func TestTSPDisconnected(t *testing.T) {
	g := NewWeightedGraph[string]()
	g.AddEdge("A", "B", 1)
	// C is disconnected
	g.label("C") // Add C to the graph but no edges

	_, err := g.tsp()
	require.Error(t, err, "Expected error for disconnected graph")
}

// Dijkstra Tests

func TestDijkstra(t *testing.T) {
	// Create a simple weighted graph for testing
	g := NewWeightedGraph[string]()

	// Add edges to form a small graph: A -> B -> C with some alternative paths
	g.AddEdge("A", "B", 1)
	g.AddEdge("B", "C", 2)
	g.AddEdge("A", "C", 5) // Direct A->C with higher cost
	g.AddEdge("C", "D", 1)
	g.AddEdge("A", "D", 10) // Direct A->D with much higher cost

	dist, prev := g.Dijkstra("A")

	// Check distances
	expectedDist := map[string]int{
		"A": 0,
		"B": 1,
		"C": 3, // A->B->C (1+2=3) is shorter than A->C (5)
		"D": 4, // A->B->C->D (1+2+1=4) is shorter than A->D (10)
	}

	for node, expected := range expectedDist {
		assert.Equal(t, expected, dist[node])
	}

	// Check predecessors for path reconstruction
	assert.Equal(t, "A", prev["B"])
	assert.Equal(t, "B", prev["C"])
	assert.Equal(t, "C", prev["D"])
}

func TestDijkstraDisconnected(t *testing.T) {
	g := NewWeightedGraph[string]()

	// Add some edges but leave node C disconnected
	g.AddEdge("A", "B", 1)
	g.label("C") // Add C to graph but with no incoming/outgoing edges

	dist, _ := g.Dijkstra("A")

	// Check that unreachable nodes have distance -1
	assert.Equal(t, 0, dist["A"])
	assert.Equal(t, 1, dist["B"])
	assert.Equal(t, -1, dist["C"])
}

func TestDijkstraSingleNode(t *testing.T) {
	g := NewWeightedGraph[string]()
	g.label("A") // Add node A with no edges

	dist, prev := g.Dijkstra("A")

	assert.Equal(t, 0, dist["A"])

	// prev["A"] should be zero value (empty string for string type)
	assert.Empty(t, prev["A"])
}

func TestDijkstraWithSelfLoop(t *testing.T) {
	g := NewWeightedGraph[string]()
	g.AddEdge("A", "A", 5) // Self-loop with cost 5
	g.AddEdge("A", "B", 2)
	g.AddEdge("B", "A", 1)

	dist, prev := g.Dijkstra("A")

	// Distance to A should be 0 (starting point), not 5 (self-loop)
	assert.Equal(t, 0, dist["A"])
	assert.Equal(t, 2, dist["B"])

	// Check that we don't use the self-loop
	assert.Empty(t, prev["A"])
}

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

func TestDijkstraMultipleEdges(t *testing.T) {
	g := NewWeightedGraph[string]()

	// Add multiple edges between same nodes (simulating a multigraph)
	g.AddEdge("A", "B", 3)
	g.AddEdge("A", "B", 1) // Should use this shorter edge
	g.AddEdge("A", "B", 5)

	dist, _ := g.Dijkstra("A")

	// Should find the shortest edge A->B (weight 1)
	assert.Equal(t, 1, dist["B"])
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
