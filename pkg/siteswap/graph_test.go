package siteswap

import (
	"slices"
	"testing"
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

	path, err := g.tsp()
	if err != nil {
		t.Fatalf("TSP failed: %v", err)
	}

	t.Logf("TSP path: %v", path)

	// Verify the path visits all nodes and returns to start
	if len(path) < 4 { // should be at least start + 2 other nodes + return to start
		t.Errorf("Path too short: %v", path)
	}

	if path[0] != path[len(path)-1] {
		t.Errorf("Path doesn't return to start: first=%v, last=%v", path[0], path[len(path)-1])
	}

	// Check that all nodes are visited
	visited := make(map[string]bool)
	for _, node := range path[:len(path)-1] { // exclude the final return to start
		visited[node] = true
	}

	expectedNodes := []string{"A", "B", "C"}
	for _, node := range expectedNodes {
		if !visited[node] {
			t.Errorf("Node %s not visited in path %v", node, path)
		}
	}
}

func TestTSPSingleNode(t *testing.T) {
	g := NewWeightedGraph[string]()
	g.AddEdge("A", "A", 0) // self-loop

	path, err := g.tsp()
	if err != nil {
		t.Fatalf("TSP failed for single node: %v", err)
	}

	expected := []string{"A", "A"}
	if len(path) != 2 || path[0] != "A" || path[1] != "A" {
		t.Errorf("Expected %v, got %v", expected, path)
	}
}

func TestTSPDisconnected(t *testing.T) {
	g := NewWeightedGraph[string]()
	g.AddEdge("A", "B", 1)
	// C is disconnected
	g.label("C") // Add C to the graph but no edges

	_, err := g.tsp()
	if err == nil {
		t.Error("Expected error for disconnected graph")
	}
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
		if dist[node] != expected {
			t.Errorf("Distance to %s: expected %d, got %d", node, expected, dist[node])
		}
	}

	// Check predecessors for path reconstruction
	if prev["B"] != "A" {
		t.Errorf("Predecessor of B: expected A, got %v", prev["B"])
	}
	if prev["C"] != "B" {
		t.Errorf("Predecessor of C: expected B, got %v", prev["C"])
	}
	if prev["D"] != "C" {
		t.Errorf("Predecessor of D: expected C, got %v", prev["D"])
	}
}

func TestDijkstraDisconnected(t *testing.T) {
	g := NewWeightedGraph[string]()

	// Add some edges but leave node C disconnected
	g.AddEdge("A", "B", 1)
	g.label("C") // Add C to graph but with no incoming/outgoing edges

	dist, _ := g.Dijkstra("A")

	// Check that unreachable nodes have distance -1
	if dist["A"] != 0 {
		t.Errorf("Distance to A: expected 0, got %d", dist["A"])
	}
	if dist["B"] != 1 {
		t.Errorf("Distance to B: expected 1, got %d", dist["B"])
	}
	if dist["C"] != -1 {
		t.Errorf("Distance to unreachable C: expected -1, got %d", dist["C"])
	}
}

func TestDijkstraSingleNode(t *testing.T) {
	g := NewWeightedGraph[string]()
	g.label("A") // Add node A with no edges

	dist, prev := g.Dijkstra("A")

	if dist["A"] != 0 {
		t.Errorf("Distance to self: expected 0, got %d", dist["A"])
	}

	// prev["A"] should be zero value (empty string for string type)
	if prev["A"] != "" {
		t.Errorf("Predecessor of start node: expected empty, got %v", prev["A"])
	}
}

func TestDijkstraWithSelfLoop(t *testing.T) {
	g := NewWeightedGraph[string]()
	g.AddEdge("A", "A", 5) // Self-loop with cost 5
	g.AddEdge("A", "B", 2)
	g.AddEdge("B", "A", 1)

	dist, prev := g.Dijkstra("A")

	// Distance to A should be 0 (starting point), not 5 (self-loop)
	if dist["A"] != 0 {
		t.Errorf("Distance to A: expected 0, got %d", dist["A"])
	}
	if dist["B"] != 2 {
		t.Errorf("Distance to B: expected 2, got %d", dist["B"])
	}

	// Check that we don't use the self-loop
	if prev["A"] != "" {
		t.Errorf("Predecessor of start node: expected empty, got %v", prev["A"])
	}
}

// JSON representation tests

func TestStateGraphJSONForPattern(t *testing.T) {
	ss, err := New("531")
	if err != nil {
		t.Fatalf("failed to parse pattern: %v", err)
	}
	g := NewStateGraph(ss)
	jg := g.JSON()

	// The 531 pattern visits 3 distinct states with 3 transitions between them.
	if len(jg.Nodes) != 3 {
		t.Fatalf("expected 3 nodes for 531, got %d: %+v", len(jg.Nodes), jg.Nodes)
	}
	if len(jg.Edges) != 3 {
		t.Fatalf("expected 3 edges for 531, got %d: %+v", len(jg.Edges), jg.Edges)
	}

	for _, n := range jg.Nodes {
		if n.ID == "" {
			t.Errorf("node has empty ID: %+v", n)
		}
		if n.Label != n.ID {
			t.Errorf("node label should default to ID: %+v", n)
		}
		if n.Props != 3 {
			t.Errorf("expected 3 props per state for 531, got %d on %s", n.Props, n.ID)
		}
	}

	wantLabels := []string{"5", "3", "1"}
	gotLabels := make([]string, 0, len(jg.Edges))
	for _, e := range jg.Edges {
		if e.From == "" || e.To == "" {
			t.Errorf("edge has empty endpoint: %+v", e)
		}
		if len(e.Throws) == 0 {
			t.Errorf("edge has no throws: %+v", e)
		}
		gotLabels = append(gotLabels, e.Label)
	}
	slices.Sort(wantLabels)
	slices.Sort(gotLabels)
	if !slices.Equal(wantLabels, gotLabels) {
		t.Errorf("edge labels mismatch: want %v, got %v", wantLabels, gotLabels)
	}
}

func TestStateGraphJSONFullGraph(t *testing.T) {
	g := NewFullGraph(3, Height(5), 1)
	jg := g.JSON()

	if len(jg.Nodes) == 0 {
		t.Fatal("expected non-empty nodes for full graph 3 props, height 5")
	}
	if len(jg.Edges) == 0 {
		t.Fatal("expected non-empty edges for full graph 3 props, height 5")
	}

	nodeIDs := map[string]bool{}
	for _, n := range jg.Nodes {
		nodeIDs[n.ID] = true
		if n.Props != 3 {
			t.Errorf("expected 3 props per state, got %d on %s", n.Props, n.ID)
		}
	}
	for _, e := range jg.Edges {
		if !nodeIDs[e.From] {
			t.Errorf("edge references unknown source: %s", e.From)
		}
		if !nodeIDs[e.To] {
			t.Errorf("edge references unknown target: %s", e.To)
		}
		if e.Label == "" {
			t.Errorf("edge has empty label: %+v", e)
		}
	}
}

func TestStateGraphJSONCompressed(t *testing.T) {
	ss, err := New("441")
	if err != nil {
		t.Fatalf("failed to parse pattern: %v", err)
	}
	g := NewStateGraph(ss)
	uncompressed := g.JSON()
	g.CompressEdges()
	compressed := g.JSON()

	if len(compressed.Edges) > len(uncompressed.Edges) {
		t.Errorf("compressed graph should not have more edges than uncompressed: %d vs %d",
			len(compressed.Edges), len(uncompressed.Edges))
	}
	if len(compressed.Nodes) != len(uncompressed.Nodes) {
		t.Errorf("compression should not change node count: %d vs %d",
			len(compressed.Nodes), len(uncompressed.Nodes))
	}
}

func TestDijkstraMultipleEdges(t *testing.T) {
	g := NewWeightedGraph[string]()

	// Add multiple edges between same nodes (simulating a multigraph)
	g.AddEdge("A", "B", 3)
	g.AddEdge("A", "B", 1) // Should use this shorter edge
	g.AddEdge("A", "B", 5)

	dist, _ := g.Dijkstra("A")

	// Should find the shortest edge A->B (weight 1)
	if dist["B"] != 1 {
		t.Errorf("Distance to B: expected 1, got %d", dist["B"])
	}
}
