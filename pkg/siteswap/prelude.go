package siteswap

import (
	"cmp"
	"fmt"
	"slices"

	"golang.org/x/exp/constraints"
)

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

type rotator[T any] struct {
	buf []T
	n   int
}

// Rotate returns a view of the slice rotated by i positions.
// Negative or out-of-range values for i are normalized using modulo arithmetic,
// so the rotation wraps around the slice as needed.
func (r *rotator[T]) Rotate(i int) []T {
	start := (i%r.n + r.n) % r.n
	return r.buf[start : start+r.n]
}

func newRotator[T any](xs []T) *rotator[T] {
	buf := make([]T, 2*len(xs))
	copy(buf, xs)
	copy(buf[len(xs):], xs)
	return &rotator[T]{buf: buf, n: len(xs)}
}

// Map applies the function f to each element of the slice xs and returns a new slice with the results.
func Map[T, S any](xs []T, f func(T) S) []S {
	result := make([]S, len(xs))
	for i, v := range xs {
		result[i] = f(v)
	}
	return result
}

// JoinStringer joins the string representations of the elements in xs with the separator sep.
func JoinStringer[T fmt.Stringer](xs []T, sep string) string {
	if len(xs) == 0 {
		return ""
	}
	result := xs[0].String()
	for _, x := range xs[1:] {
		result += sep + x.String()
	}
	return result
}

// Ptr returns a pointer to the value v.
func Ptr[T any](v T) *T {
	return &v
}

// SortedKeys returns the keys of the map m sorted in order.
func SortedKeys[K cmp.Ordered, V any](m map[K]V) []K {
	keys := make([]K, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	slices.Sort(keys)
	return keys
}

// Counter counts how many times each element of xs appears
func Counter[T comparable](xs []T) map[T]int {
	counter := make(map[T]int)
	for _, x := range xs {
		counter[x] += 1
	}
	return counter
}
