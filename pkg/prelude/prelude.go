// Package prelude holds the few generic helpers the standard library leaves
// out, for slices of numbers and of fmt.Stringers, and for pointers.
package prelude

import (
	"fmt"
	"strings"

	"golang.org/x/exp/constraints"
)

// Sum returns the sum of all elements in the slice xs.
// If it is empty, it returns the zero value of T.
func Sum[T constraints.Integer | constraints.Float](xs []T) (sum T) {
	for _, x := range xs {
		sum += x
	}
	return
}

// Deref is what p points at, or T's zero value for nil.
func Deref[T any](p *T) T {
	if p == nil {
		var zero T
		return zero
	}
	return *p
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
	var result strings.Builder
	result.WriteString(xs[0].String())
	for _, x := range xs[1:] {
		result.WriteString(sep)
		result.WriteString(x.String())
	}
	return result.String()
}
