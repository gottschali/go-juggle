package fracindex

import (
	"errors"
	"math/rand"
	"sort"
	"testing"
)

func TestFirst(t *testing.T) {
	k := First()
	if k == "" {
		t.Fatal("First() returned empty string")
	}
}

func TestAfter_Sequential(t *testing.T) {
	keys := []string{First()}
	for range 1000 {
		last := keys[len(keys)-1]
		next, err := After(last)
		if err != nil {
			t.Fatalf("After(%q): %v", last, err)
		}
		if next <= last {
			t.Fatalf("After(%q) = %q, want > %q", last, next, last)
		}
		keys = append(keys, next)
	}
	if !sort.StringsAreSorted(keys) {
		t.Fatal("appended keys are not sorted")
	}
	// Growth is roughly linear (about one extra character per ~30 appends,
	// since a freshly-extended digit starts at the alphabet midpoint rather
	// than its minimum) rather than logarithmic, per the package doc's
	// tradeoff note. 1000 sequential appends should stay well under 60 chars.
	if got := len(keys[len(keys)-1]); got > 60 {
		t.Errorf("key length grew to %d after 1000 sequential appends, want a bounded length", got)
	}
}

func TestBefore_Sequential(t *testing.T) {
	// Repeated Before at the same boundary is bounded (see package doc);
	// this count stays safely under that limit. Exhaustion itself is
	// covered by TestBefore_ExhaustionReturnsErrExhausted.
	const n = 25
	keys := []string{First()}
	for i := range n {
		first := keys[0]
		prev, err := Before(first)
		if err != nil {
			t.Fatalf("iteration %d: Before(%q): %v", i, first, err)
		}
		if prev >= first {
			t.Fatalf("Before(%q) = %q, want < %q", first, prev, first)
		}
		keys = append([]string{prev}, keys...)
	}
	if !sort.StringsAreSorted(keys) {
		t.Fatal("prepended keys are not sorted")
	}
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
			if !errors.Is(err, ErrExhausted) {
				t.Fatalf("iteration %d: got error %v, want ErrExhausted", i, err)
			}
			return
		}
		key = next
	}
	t.Fatal("expected Before to eventually return ErrExhausted")
}

func TestBetween_Basic(t *testing.T) {
	first := First()
	last, err := After(first)
	if err != nil {
		t.Fatal(err)
	}

	mid, err := Between(&first, &last)
	if err != nil {
		t.Fatalf("Between(%q, %q): %v", first, last, err)
	}
	if first >= mid || mid >= last {
		t.Fatalf("Between(%q, %q) = %q, not strictly in range", first, last, mid)
	}
}

func TestBetween_RepeatedMidpoint(t *testing.T) {
	lo := First()
	hiKey, err := After(lo)
	if err != nil {
		t.Fatal(err)
	}
	hi := hiKey

	cur := lo
	for i := range 500 {
		mid, err := Between(&cur, &hi)
		if err != nil {
			t.Fatalf("iteration %d: Between(%q, %q): %v", i, cur, hi, err)
		}
		if cur >= mid || mid >= hi {
			t.Fatalf("iteration %d: Between(%q, %q) = %q, not strictly in range", i, cur, hi, mid)
		}
		cur = mid
	}
	if got := len(cur); got > 30 {
		t.Errorf("key length grew to %d after 500 repeated midpoint insertions, want a small bound", got)
	}
}

func TestBetween_Errors(t *testing.T) {
	a, b := "b", "a"
	if _, err := Between(&a, &b); err == nil {
		t.Error("Between(prev >= next) should error")
	}
	same := "m"
	if _, err := Between(&same, &same); err == nil {
		t.Error("Between(prev == next) should error")
	}
	if _, err := midpoint("", "0"); !errors.Is(err, ErrExhausted) {
		t.Errorf(`midpoint("", "0") = %v, want ErrExhausted: no key sorts below the single minimum digit`, err)
	}
}

func TestBetween_InvalidCharacters(t *testing.T) {
	bad := "abc!"
	if _, err := Between(nil, &bad); err == nil {
		t.Error("Between with an invalid character should error")
	}
	if _, err := Between(&bad, nil); err == nil {
		t.Error("Between with an invalid character should error")
	}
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
		if err != nil {
			t.Fatalf("iteration %d: %v", i, err)
		}
		keys = append(keys[:pos], append([]string{newKey}, keys[pos:]...)...)
	}

	if !sort.StringsAreSorted(keys) {
		t.Fatal("keys are not sorted after randomized insertion sequence")
	}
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
		if len(keys) != n {
			t.Fatalf("Spread(%d) returned %d keys", n, len(keys))
		}
		for i, k := range keys {
			if err := validate(k); err != nil {
				t.Fatalf("Spread(%d)[%d] = %q: %v", n, i, k, err)
			}
			if i > 0 && keys[i-1] >= k {
				t.Fatalf("Spread(%d) not strictly ascending at %d: %q >= %q", n, i, keys[i-1], k)
			}
			if i > 0 {
				if _, err := Between(&keys[i-1], &k); err != nil {
					t.Fatalf("Spread(%d): no room between %q and %q: %v", n, keys[i-1], k, err)
				}
			}
		}
		// Room for a run of inserts at the head, the case that exhausts.
		if keys[0][0] != First()[0] {
			t.Fatalf("Spread(%d) starts at %q, want First()'s digit %q", n, keys[0], First())
		}
		head := keys[0]
		for range 25 {
			var err error
			head, err = Before(head)
			if err != nil {
				t.Fatalf("Spread(%d): Before exhausted early: %v", n, err)
			}
		}
	}
	if Spread(0) != nil {
		t.Fatal("Spread(0) should be nil")
	}
}
