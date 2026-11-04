package graph

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestShortestPath(t *testing.T) {
	// Nodes are integers, edges n -> n+1 and n -> 2n.
	next := func(n int) []int { return []int{n + 1, 2 * n} }
	id := func(n int) int { return n }

	path, ok := ShortestPath(1, 10, id, next, 1000)
	assert.True(t, ok)
	assert.Equal(t, []int{1, 2, 4, 5, 10}, path)

	path, ok = ShortestPath(3, 3, id, next, 1000)
	assert.True(t, ok)
	assert.Equal(t, []int{3}, path)

	_, ok = ShortestPath(5, 2, id, next, 1000)
	assert.False(t, ok, "edges only go up")

	_, ok = ShortestPath(1, 1_000_000, id, next, 10)
	assert.False(t, ok, "the limit stops the search")
}
