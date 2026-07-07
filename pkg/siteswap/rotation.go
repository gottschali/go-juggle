package siteswap

// leastRotationIndex returns the start index of the lexicographically least
// rotation of xs under the given comparison function. If several rotations
// are equal (xs is periodic), the smallest such index is returned.
//
// It uses the two-pointer "minimum expression" algorithm, which runs in O(n)
// time and O(1) extra space: two candidate start positions i and j race each
// other, and whenever their rotations first differ after k equal elements,
// the loser (and every start position inside its matched stretch) is skipped
// at once. We use it over the alternatives because it is both the fastest
// and the simplest: Booth's algorithm (KMP failure function) has the same
// complexity but is harder to follow and needs an O(n) buffer, and the naive
// scan over all rotations is O(n^2) for repetitive patterns. Benchmarked on
// (3^pad 531)^4 patterns (see BenchmarkLeastRotation), at period 10000 the
// naive scan took 18.6ms, Booth's 446us, and this algorithm 205us with zero
// allocations.
func leastRotationIndex[T any](xs []T, compare func(a, b T) int) int {
	n := len(xs)
	if n == 0 {
		return 0
	}
	i, j, k := 0, 1, 0
	for i < n && j < n && k < n {
		c := compare(xs[(i+k)%n], xs[(j+k)%n])
		if c == 0 {
			k++
			continue
		}
		if c > 0 {
			i += k + 1
		} else {
			j += k + 1
		}
		if i == j {
			j++
		}
		k = 0
	}
	return min(i, j)
}
