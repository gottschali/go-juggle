package graph

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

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
