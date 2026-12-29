package graph

import "math"

// MinCostAssignment gives every row of a cost matrix a column of its own so
// that the costs add up to the least possible (the Hungarian algorithm). It
// returns the column of each row and the total. There must be at least as
// many columns as rows, and every row as long as the first.
func MinCostAssignment(cost [][]int) (columns []int, total int) {
	if len(cost) == 0 {
		return nil, 0
	}
	// Rows and columns count from 1 here; column 0 holds the row being placed.
	n, m := len(cost), len(cost[0])
	rowPrice, colPrice := make([]int, n+1), make([]int, m+1)
	rowOf, from := make([]int, m+1), make([]int, m+1)
	for i := 1; i <= n; i++ {
		rowOf[0] = i
		slack := make([]int, m+1)
		for j := range slack {
			slack[j] = math.MaxInt
		}
		done := make([]bool, m+1)
		col := 0
		for rowOf[col] != 0 {
			done[col] = true
			row, delta, next := rowOf[col], math.MaxInt, 0
			for j := 1; j <= m; j++ {
				if done[j] {
					continue
				}
				if c := cost[row-1][j-1] - rowPrice[row] - colPrice[j]; c < slack[j] {
					slack[j], from[j] = c, col
				}
				if slack[j] < delta {
					delta, next = slack[j], j
				}
			}
			for j := range slack {
				if done[j] {
					rowPrice[rowOf[j]] += delta
					colPrice[j] -= delta
				} else if slack[j] < math.MaxInt {
					slack[j] -= delta
				}
			}
			col = next
		}
		for col != 0 {
			rowOf[col] = rowOf[from[col]]
			col = from[col]
		}
	}
	columns = make([]int, n)
	for j := 1; j <= m; j++ {
		if row := rowOf[j]; row != 0 {
			columns[row-1] = j - 1
			total += cost[row-1][j-1]
		}
	}
	return columns, total
}
