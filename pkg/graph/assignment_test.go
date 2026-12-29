package graph

import (
	"math"
	"math/rand/v2"
	"testing"

	"github.com/stretchr/testify/assert"
)

// TestMinCostAssignment compares the total with trying every assignment.
func TestMinCostAssignment(t *testing.T) {
	rng := rand.New(rand.NewPCG(1, 2))
	var best func(cost [][]int, row int, used int) int
	best = func(cost [][]int, row, used int) int {
		if row == len(cost) {
			return 0
		}
		least := math.MaxInt
		for j, c := range cost[row] {
			if used&(1<<j) == 0 {
				least = min(least, c+best(cost, row+1, used|1<<j))
			}
		}
		return least
	}
	for range 300 {
		n := 1 + rng.IntN(5)
		cost := make([][]int, n)
		m := n + rng.IntN(3)
		for i := range cost {
			cost[i] = make([]int, m)
			for j := range cost[i] {
				cost[i][j] = rng.IntN(30)
			}
		}
		columns, total := MinCostAssignment(cost)
		sum, used := 0, map[int]bool{}
		for row, col := range columns {
			sum += cost[row][col]
			used[col] = true
		}
		assert.Len(t, used, n)
		assert.Equal(t, total, sum)
		assert.Equal(t, best(cost, 0, 0), total)
	}
}
