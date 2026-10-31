package fracindex

import (
	"errors"
	"math/rand"
	"sort"
	"testing"

	"github.com/stretchr/testify/assert"

	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

func TestFirst(t *testing.T) {
	k := First()
	require.NotEmpty(t, k, "First() returned empty string")
}

func TestAfter_Sequential(t *testing.T) {
	keys := []string{First()}
	for range 1000 {
		last := keys[len(keys)-1]
		next := must.OK(After(last))(t, "After(%q)", last)
		require.Greater(t, next, last)
		keys = append(keys, next)
	}
	require.True(t, sort.StringsAreSorted(keys), "appended keys are not sorted")
	// Growth is roughly linear (about one extra character per ~30 appends,
	// since a freshly-extended digit starts at the alphabet midpoint rather
	// than its minimum) rather than logarithmic, per the package doc's
	// tradeoff note. 1000 sequential appends should stay well under 60 chars.
	got := len(keys[len(keys)-1])
	assert.LessOrEqual(t, got, 60)
}

func TestBefore_Sequential(t *testing.T) {
	// Repeated Before at the same boundary is bounded (see package doc);
	// this count stays safely under that limit. Exhaustion itself is
	// covered by TestBefore_ExhaustionReturnsErrExhausted.
	const n = 25
	keys := []string{First()}
	for i := range n {
		first := keys[0]
		prev := must.OK(Before(first))(t, "iteration %d: Before(%q)", i, first)
		require.Less(t, prev, first)
		keys = append([]string{prev}, keys...)
	}
	require.True(t, sort.StringsAreSorted(keys), "prepended keys are not sorted")
}

// TestBefore_ExhaustionReturnsErrExhausted drives repeated Before calls at
// the same boundary until the scheme runs out of room, and checks that
// failure is reported as the documented, detectable ErrExhausted rather
// than an opaque error.
func TestBefore_ExhaustionReturnsErrExhausted(t *testing.T) {
	key := First()
	for i := range 100 {
		next, err := Before(key)
		if err != nil {
			require.ErrorIs(t, err, ErrExhausted, "iteration %d: got error %v, want ErrExhausted", i, err)
			return
		}
		key = next
	}
	t.Fatal("expected Before to eventually return ErrExhausted")
}

func TestBetween_Basic(t *testing.T) {
	first := First()
	last, err := After(first)
	require.NoError(t, err)

	mid := must.OK(Between(&first, &last))(t, "Between(%q, %q)", first, last)
	require.Less(t, first, mid, "Between(%q, %q) = %q, not strictly in range", first, last, mid)
	require.Less(t, mid, last, "Between(%q, %q) = %q, not strictly in range", first, last, mid)
}

func TestBetween_RepeatedMidpoint(t *testing.T) {
	lo := First()
	hiKey, err := After(lo)
	require.NoError(t, err)
	hi := hiKey

	cur := lo
	for i := range 500 {
		mid := must.OK(Between(&cur, &hi))(t, "iteration %d: Between(%q, %q)", i, cur, hi)
		require.Less(t, cur, mid, "iteration %d: Between(%q, %q) = %q, not strictly in range", i, cur, hi, mid)
		require.Less(t, mid, hi, "iteration %d: Between(%q, %q) = %q, not strictly in range", i, cur, hi, mid)
		cur = mid
	}
	got := len(cur)
	assert.LessOrEqual(t, got, 30)
}

func TestBetween_Errors(t *testing.T) {
	a, b := "b", "a"
	_, err := Between(&a, &b)
	require.Error(t, err, "Between(prev >= next) should error")
	same := "m"
	_, err = Between(&same, &same)
	require.Error(t, err, "Between(prev == next) should error")
	_, err = midpoint("", "0")
	require.ErrorIs(t, err, ErrExhausted)
}

func TestBetween_InvalidCharacters(t *testing.T) {
	bad := "abc!"
	_, err := Between(nil, &bad)
	require.Error(t, err, "Between with an invalid character should error")
	_, err = Between(&bad, nil)
	require.Error(t, err, "Between with an invalid character should error")
}

// TestOrderingProperty simulates a sequence of random inserts (append,
// prepend, and insert-between) and checks the resulting keys always sort in
// the order they were logically inserted. Hitting ErrExhausted partway
// through is an accepted outcome of this scheme (see package doc), not a
// failure, since a long random run can land enough repeated head-inserts to
// exhaust the boundary budget; the test still verifies everything generated
// up to that point is correctly ordered.
func TestOrderingProperty(t *testing.T) {
	rng := rand.New(rand.NewSource(1))
	keys := []string{First()}

	for i := range 300 {
		pos := rng.Intn(len(keys) + 1)
		var newKey string
		var err error
		switch {
		case pos == 0:
			newKey, err = Before(keys[0])
		case pos == len(keys):
			newKey, err = After(keys[len(keys)-1])
		default:
			p, n := keys[pos-1], keys[pos]
			newKey, err = Between(&p, &n)
		}
		if errors.Is(err, ErrExhausted) {
			break
		}
		require.NoError(t, err, "iteration %d", i)
		keys = append(keys[:pos], append([]string{newKey}, keys[pos:]...)...)
	}

	require.True(t, sort.StringsAreSorted(keys), "keys are not sorted after randomized insertion sequence")
	seen := make(map[string]bool, len(keys))
	for _, k := range keys {
		if seen[k] {
			t.Fatalf("duplicate key %q generated", k)
		}
		seen[k] = true
	}
}

func TestSpread(t *testing.T) {
	for _, n := range []int{1, 2, 10, 61, 62, 63, 174, 4000} {
		keys := Spread(n)
		require.Len(t, keys, n)
		for i, k := range keys {
			err := validate(k)
			require.NoError(t, err, "Spread(%d)[%d] = %q", n, i, k)
			if i > 0 && keys[i-1] >= k {
				t.Fatalf("Spread(%d) not strictly ascending at %d: %q >= %q", n, i, keys[i-1], k)
			}
			if i > 0 {
				must.OK(Between(&keys[i-1], &k))(t, "Spread(%d): no room between %q and %q", n, keys[i-1], k)
			}
		}
		// Room for a run of inserts at the head, the case that exhausts.
		require.Equal(t, First()[0], keys[0][0], "Spread(%d) starts at %q, want First()'s digit %q", n, keys[0], First())
		head := keys[0]
		for range 25 {
			head = must.OK(Before(head))(t, "Spread(%d): Before exhausted early", n)
		}
	}
	require.Nil(t, Spread(0), "Spread(0) should be nil")
}
