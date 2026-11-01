// Package fracindex implements fractional indexing: generating string keys
// that sort between two existing keys, for maintaining a user-orderable
// sequence (e.g. drag-and-drop reordering of trick_list_items) without
// renumbering every row on each insert or move.
//
// Keys are strings over a base62 alphabet ("0-9A-Za-z") that sort correctly
// under ordinary byte-wise string comparison. Reordering an item touches
// only that item's row; inserting appends or splits an existing gap.
//
// This is a single-level scheme (no variable-length integer part), so it
// has a real limitation: a sequence can only absorb about half the alphabet
// size (~31) worth of Before calls at its head over its *entire lifetime*
// before Between/Before returns ErrExhausted — that budget is not restored
// by other operations happening in between (an insert elsewhere in the
// sequence, an After call, etc. does not "refresh" it). Between two
// distinct existing keys, or repeatedly calling After, this does not come
// up: those directions are effectively unbounded. If ErrExhausted occurs,
// the caller should rebalance: regenerate positions for the whole sequence
// with fresh, even spacing (see Spread). This mirrors
// how production fractional-indexing implementations (e.g. LexoRank) handle
// exhaustion.
package fracindex

import (
	"errors"
	"fmt"
	"slices"
	"strings"
)

// ErrExhausted is returned by Between/Before/After when no key exists
// strictly between the given bounds. See the package doc for why this can
// happen and how to recover (rebalance the sequence).
var ErrExhausted = errors.New("fracindex: keys exhausted, sequence needs rebalancing")

const digits = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"

// First returns the key for the first item inserted into an empty sequence.
func First() string {
	return increment("")
}

// Before returns a key that sorts strictly before key.
func Before(key string) (string, error) {
	return Between(nil, &key)
}

// After returns a key that sorts strictly after key.
func After(key string) (string, error) {
	return Between(&key, nil)
}

// Between returns a key that sorts strictly after prev and strictly before
// next. Either bound may be nil, meaning "no bound" (start or end of the
// sequence). It is an error for prev to be greater than or equal to next,
// and it returns ErrExhausted if no key exists between them (see the
// package doc).
func Between(prev, next *string) (string, error) {
	lo := ""
	if prev != nil {
		lo = *prev
		if err := validate(lo); err != nil {
			return "", err
		}
	}
	if next == nil {
		return increment(lo), nil
	}
	hi := *next
	if err := validate(hi); err != nil {
		return "", err
	}
	if lo >= hi {
		return "", fmt.Errorf("fracindex: prev %q must be less than next %q", lo, hi)
	}
	return midpoint(lo, hi)
}

// Spread returns n keys in ascending order, evenly spaced with room
// between and after them. Use it to rebalance a sequence after
// ErrExhausted, or to lay out a sequence in one go.
//
// The keys occupy the upper half of the key space, so the first one starts
// at First()'s digit and the head regains First()'s full budget of Before
// calls (see the package doc).
func Spread(n int) []string {
	if n <= 0 {
		return nil
	}
	// The narrowest fixed width (at least two digits) leaving ~62 free keys
	// per gap within the upper half.
	width, space := 2, len(digits)*len(digits)
	for space/2/(n+1) < len(digits) {
		width++
		space *= len(digits)
	}
	half := space / 2
	keys := make([]string, n)
	for i := range keys {
		v := half + i*(space-half)/n
		b := make([]byte, width)
		for j := width - 1; j >= 0; j-- {
			b[j] = digits[v%len(digits)]
			v /= len(digits)
		}
		keys[i] = string(b)
	}
	return keys
}

func validate(s string) error {
	for i := 0; i < len(s); i++ {
		if strings.IndexByte(digits, s[i]) < 0 {
			return fmt.Errorf("fracindex: invalid character %q in key %q", s[i], s)
		}
	}
	return nil
}

// midpoint returns a key strictly between a and b, given a < b.
func midpoint(a, b string) (string, error) {
	var result []byte
	for i := 0; ; i++ {
		if i >= len(a) {
			// a has ended: result-so-far already equals a, so any single
			// extra digit that keeps result below b (directly, or as a
			// strict prefix of it) is valid. Pick the digit directly below
			// b's (not a midpoint): with no lower bound to split against,
			// this leaves the most room below the new key for a run of
			// further unbounded-below inserts (repeated Before calls).
			db := strings.IndexByte(digits, b[i])
			if db > 0 {
				result = append(result, digits[db-1])
				return string(result), nil
			}
			// b's digit here is the alphabet minimum, so result can only
			// stay below b by remaining a strict prefix of it, which needs
			// b to have more content after this position.
			if i+1 < len(b) {
				result = append(result, digits[0])
				return string(result), nil
			}
			return "", fmt.Errorf("%w: no key exists between %q and %q", ErrExhausted, a, b)
		}

		da := strings.IndexByte(digits, a[i])
		db := strings.IndexByte(digits, b[i])
		if da == db {
			result = append(result, digits[da])
			continue
		}
		if db-da > 1 {
			result = append(result, digits[da+(db-da)/2])
			return string(result), nil
		}
		// db - da == 1: no digit fits strictly between at this position.
		// Take a's digit and extend past the rest of a; that always sorts
		// below b (whose digit here is one higher) yet above a itself.
		result = append(result, digits[da])
		result = append(result, increment(a[i+1:])...)
		return string(result), nil
	}
}

// increment returns a key that sorts strictly after s, extending it by one
// character only when every digit of s is already the alphabet maximum.
func increment(s string) string {
	b := []byte(s)
	for i := range slices.Backward(b) {
		idx := strings.IndexByte(digits, b[i])
		if idx < len(digits)-1 {
			b[i] = digits[idx+1]
			return string(b)
		}
	}
	// Every digit was already the maximum (or s was empty): there's no
	// carry target left, so the only way to sort higher is to lengthen it.
	return s + string(digits[len(digits)/2])
}
