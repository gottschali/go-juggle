package siteswap

import (
	"cmp"
	"iter"
	"slices"

	"github.com/gottschali/go-juggle/pkg/prelude"
)

// leastRotationIndex returns the start index of the lexicographically least
// rotation of xs under the given comparison function. If several rotations
// are equal (xs is periodic), the smallest such index is returned. With the
// comparison reversed it finds the greatest rotation.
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

// descending orders the greater value first, for leastRotationIndex to find
// the greatest rotation.
func descending[T cmp.Ordered](a, b T) int {
	return cmp.Compare(b, a)
}

// rotated returns xs rotated left by i as a new slice, xs[i] first.
func rotated[T any](xs []T, i int) []T {
	return slices.Concat(xs[i:], xs[:i])
}

// permutation maps each position i to p[i]: a siteswap's throw from beat i
// lands on beat p[i], modulo the period.
type permutation []int

// apply returns xs permuted by p: result[i] = xs[p[i]].
func (p permutation) apply(xs []int) []int {
	result := make([]int, len(xs))
	for i, j := range p {
		result[i] = xs[j]
	}
	return result
}

// inverse returns the permutation that undoes p.
func (p permutation) inverse() permutation {
	n := len(p)
	inv := make([]int, n)
	for i, j := range p {
		inv[j] = i
	}
	return inv
}

// NumStates is how many vanilla states a pattern with this many props and
// this maximum throw height has: the ways to place props in the height slots
// of the state, i.e. choose(maxHeight, props). It is the size of the state
// graph NewFullGraph builds, so callers can find out what a graph would cost
// before building it.
func NumStates(props int, maxHeight Height) int {
	return choose(int(maxHeight), props)
}

// choose calculates the binomial coefficient "n choose k",
// which is the number of ways to choose k elements from a set of n elements.
// It is defined as n! / (k! * (n - k)!)
func choose(n, k int) int {
	if k < 0 || k > n {
		return 0
	}
	res := 1.0
	for i := 1; i <= k; i++ {
		res = res * float64(n-k+i) / float64(i)
	}
	return int(res + 0.01)
}

// requires n >= 0
func factorial(n int) int {
	if n < 0 {
		return -1
	}
	res := 1
	for i := 2; i <= n; i++ {
		res *= i
	}
	return res
}

// gcd returns the greatest common divisor of a and b using the Euclidean
// algorithm. gcd(0, b) == b and gcd(0, 0) == 0.
func gcd(a, b int) int {
	for b != 0 {
		a, b = b, a%b
	}
	return a
}

// lcm returns the least common multiple of a and b, both positive.
func lcm(a, b int) int {
	return a / gcd(a, b) * b
}

// eulerPhi returns Euler's totient of m: the number of integers in [1, m]
// that are coprime to m. Requires m >= 1.
func eulerPhi(m int) int {
	result := m
	for p := 2; p*p <= m; p++ {
		if m%p == 0 {
			for m%p == 0 {
				m /= p
			}
			result -= result / p
		}
	}
	if m > 1 {
		result -= result / m
	}
	return result
}

// countNecklaces returns the number of necklaces (cyclic compositions) of n
// into k nonnegative parts, i.e. the number of length-k sequences of
// nonnegative integers summing to n, counted up to rotation. It uses the
// Burnside/Pólya count
//
//	(1/k) * sum_{d | gcd(n,k)} phi(d) * C(n/d + k/d - 1, k/d - 1)
//
// and agrees with the number of items yielded by cyclicCompositions(k, 1, n, _).
func countNecklaces(n, k int) int {
	if k == 0 {
		if n == 0 {
			return 1
		}
		return 0
	}
	sum := 0
	g := gcd(n, k)
	for d := 1; d <= g; d++ {
		if g%d == 0 {
			sum += eulerPhi(d) * choose(n/d+k/d-1, k/d-1)
		}
	}
	return sum / k
}

// cyclicCompositions is an iterator over the length-n nonnegative integer
// vectors summing to k, counted up to rotation by e positions (e must divide
// n). Each rotate-by-e class is yielded exactly once as its lexicographically
// greatest rotation, in descending order.
//
//   - e == 1 gives full-rotation necklaces;
//   - e == n applies no quotient, so every composition is yielded.
//
// If alloc is true it allocates a new slice for each vector; otherwise it
// reuses the same backing slice, which the caller must not retain across
// iterations.
//
// It generates the canonical representatives directly via an FKM-style
// recursion (Fredricksen–Kessler–Maiorana / Cattell–Ruskey–Sawada): the n
// positions are grouped into m = n/e blocks ("beads") of e entries, and the
// necklace condition bead[t] <= bead[t-p] over those e-tuples keeps each prefix
// lex-maximal while p tracks the longest Lyndon prefix. The sum constraint is
// woven in so representatives are produced directly rather than enumerated and
// deduplicated.
func cyclicCompositions(n, e, k int, alloc bool) iter.Seq[[]int] {
	return func(yield func([]int) bool) {
		if n == 0 {
			if k == 0 {
				yield([]int{})
			}
			return
		}
		m := n / e
		// B[0] is a sentinel bead (>= any legal bead); B[1..m] are the beads,
		// each an e-tuple. Flattened, B[1..m] is the length-n vector.
		B := make([][]int, m+1)
		for t := range B {
			B[t] = make([]int, e)
		}
		B[0][0] = k
		flat := make([]int, n)

		// fill writes bead B[t] one entry at a time, keeping it <= B[t-p]
		// (tight tracks equality with that bound so far) and its sum <= the
		// block budget; rem is the budget still unspent, so at pos == e it
		// equals r2 (the sum left for blocks after t).
		var gen func(t, p, rem int) bool
		var fill func(t, p, pos, rem int, tight bool) bool
		fill = func(t, p, pos, rem int, tight bool) bool {
			if pos == e {
				if rem > (m-t)*k { // remaining blocks can't supply what's left
					return true
				}
				np := t
				if tight { // bead == B[t-p]
					np = p
				}
				return gen(t+1, np, rem)
			}
			top := rem
			if hi := B[t-p][pos]; tight && hi < top {
				top = hi
			}
			for v := top; v >= 0; v-- {
				B[t][pos] = v
				if !fill(t, p, pos+1, rem-v, tight && v == B[t-p][pos]) {
					return false
				}
			}
			return true
		}
		gen = func(t, p, rem int) bool {
			if t > m {
				if m%p != 0 || rem != 0 {
					return true
				}
				for s := 1; s <= m; s++ {
					copy(flat[(s-1)*e:], B[s])
				}
				out := flat
				if alloc {
					out = slices.Clone(flat)
				}
				return yield(out)
			}
			return fill(t, p, 0, rem, true)
		}
		gen(1, 1, k)
	}
}

// primitivePeriod returns the length of the shortest block u with xs = u^k,
// e.g. 3 for 531531 and 4 for 5551. It is 0 for the empty slice.
//
// It uses the KMP failure function: fail[i] is the length of the longest
// proper prefix of xs[:i+1] that is also its suffix. Then p = n - fail[n-1]
// is the shortest p with xs[i] == xs[i+p] for all i, and xs is a power of
// its prefix of length p exactly when p divides n. This takes O(n) time,
// where trying every divisor, as periodBrute in the tests does, is
// O(n * d(n)).
func primitivePeriod[T comparable](xs []T) int {
	n := len(xs)
	if n == 0 {
		return 0
	}
	fail := make([]int, n)
	for i := 1; i < n; i++ {
		k := fail[i-1]
		for k > 0 && xs[i] != xs[k] {
			k = fail[k-1]
		}
		if xs[i] == xs[k] {
			k++
		}
		fail[i] = k
	}
	if p := n - fail[n-1]; n%p == 0 {
		return p
	}
	return n
}

// lift is an iterator over the throw vectors obtained by raising skeleton (a
// base vector whose sum is divisible by its length) to balls props: each is
// skeleton[i] + len(skeleton)*c[i] for a lift c drawn from the cyclic
// compositions quotiented by skeleton's own rotational period, so rotations of
// one another are produced once. If balls is below skeleton's base count it
// yields nothing.
func lift(skeleton []int, balls int) iter.Seq[[]int] {
	return func(yield func([]int) bool) {
		n := len(skeleton)
		if n == 0 {
			return
		}
		k := balls - prelude.Sum(skeleton)/n
		if k < 0 {
			return
		}
		for c := range cyclicCompositions(n, primitivePeriod(skeleton), k, false) {
			out := make([]int, n)
			for i := range out {
				out[i] = skeleton[i] + n*c[i]
			}
			if !yield(out) {
				return
			}
		}
	}
}

// permuateN is an iterator that generates all permutations of the integers from 0 to n-1.
func permuteN(n int, alloc bool) iter.Seq[[]int] {
	toPermute := make([]int, n)
	for i := range n {
		toPermute[i] = i
	}
	return permutations(toPermute, alloc)
}

// If alloc is true, it allocates a new slice for each permutation; otherwise, it reuses the same slice.
// Uses the QuickPerm algorithm to generate permutations iteratively
func permutations[T any](toPermute []T, alloc bool) iter.Seq[[]T] {
	return func(yield func([]T) bool) {
		n := len(toPermute)
		if n < 0 {
			return
		}
		if n == 0 {
			yield([]T{})
			return
		}
		p := make([]int, n+1)
		for i := range n + 1 {
			p[i] = i
		}
		if !yield(toPermute) {
			return
		}
		j := 0
		for idx := 1; idx < n; {
			p[idx]--
			if idx%2 == 1 {
				j = p[idx]
			} else {
				j = 0
			}

			if alloc {
				toPermute = append([]T(nil), toPermute...)
			}

			toPermute[j], toPermute[idx] = toPermute[idx], toPermute[j]

			for idx = 1; idx < n+1 && p[idx] == 0; idx++ {
				p[idx] = idx
			}

			if !yield(toPermute) {
				return
			}
		}
	}
}
