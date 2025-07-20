package siteswap

import "golang.org/x/exp/constraints"

// things i would have wanted from the stanard libarary
// maybe refactor this into its own package later if needed in other placed

// Sum returns the sum of all elements in the slice xs.
// if it is empty, it returns the zero value of T.
func Sum[T constraints.Integer | constraints.Float](xs []T) (sum T) {
	for _, x := range xs {
		sum += x
	}
	return
}

// FindRightMostIndex returns the rightmost index of the value v in the slice xs.
// If the value is not found, it returns -1.
func FindRightMostIndex[T comparable](xs []T, v T) int {
	for i := len(xs) - 1; i >= 0; i-- {
		if xs[i] == v {
			return i
		}
	}
	return -1
}

// Map applies the function f to each element of the slice xs and returns a new slice with the results.
func Map[T, S any](xs []T, f func(T) S) []S {
	result := make([]S, len(xs))
	for i, v := range xs {
		result[i] = f(v)
	}
	return result
}
