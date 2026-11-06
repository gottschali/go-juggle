// Package graph has generic graph algorithms: shortest paths, and shortest
// walks that visit given nodes or take every edge.
package graph

import "slices"

// ShortestPath is a breadth-first search over an implicit graph: neighbors
// yields the nodes one edge from a node, and key identifies a node, so two
// routes to the same node are recognised. It returns a path with the fewest
// edges from start to the first node whose key is target, or ok false if the
// search runs out of nodes or has seen limit of them first.
func ShortestPath[N any, K comparable](
	start N,
	target K,
	key func(N) K,
	neighbors func(N) []N,
	limit int,
) (path []N, ok bool) {
	startKey := key(start)
	if startKey == target {
		return []N{start}, true
	}
	type visit struct {
		node   N
		parent K
	}
	seen := map[K]visit{startKey: {node: start, parent: startKey}}
	queue := []N{start}
	for head := 0; head < len(queue) && len(seen) < limit; head++ {
		node := queue[head]
		nodeKey := key(node)
		for _, next := range neighbors(node) {
			nextKey := key(next)
			if _, done := seen[nextKey]; done {
				continue
			}
			seen[nextKey] = visit{node: next, parent: nodeKey}
			if nextKey == target {
				for k := nextKey; k != startKey; k = seen[k].parent {
					path = append(path, seen[k].node)
				}
				path = append(path, start)
				slices.Reverse(path)
				return path, true
			}
			queue = append(queue, next)
		}
	}
	return nil, false
}
