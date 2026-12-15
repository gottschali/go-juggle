package siteswap

import (
	"fmt"
	"slices"
	"strconv"
	"strings"

	"github.com/gottschali/go-juggle/pkg/prelude"
)

// MaxThrowHeight is the highest throw one character writes: digits 0-9,
// then lowercase letters a-o (10-24). A higher one is written in digits,
// with commas where throws would otherwise sit side by side (ADR 0007).
const MaxThrowHeight = 24

// Height represents a single Height in a siteswap pattern.
type Height uint

func (t Height) String() string {
	switch {
	case t < 10:
		return string(rune('0' + t))
	case t <= MaxThrowHeight:
		return string(rune('a' + (t - 10)))
	default:
		return strconv.Itoa(int(t))
	}
}

// long reports whether the height takes several characters to write.
func (t Height) long() bool {
	return t > MaxThrowHeight
}

// anyLong reports whether any of the heights takes several characters.
func anyLong(hs []Height) bool {
	return slices.ContainsFunc(hs, Height.long)
}

// joinHeights writes heights side by side, 531, or separated by commas when
// one of them takes several characters, 25,1,3.
func joinHeights(hs []Height) string {
	sep := ""
	if anyLong(hs) {
		sep = ","
	}
	return prelude.JoinStringer(hs, sep)
}

// joinThrows writes throws side by side as joinHeights does, [53], or
// separated by commas when one of them is higher than a letter, [25,3].
func joinThrows(ts []Throw) string {
	sep := ""
	if slices.ContainsFunc(ts, func(t Throw) bool { return t.Height().long() }) {
		sep = ","
	}
	return prelude.JoinStringer(ts, sep)
}

// Heights is a slice of Height, e.g., for multiplex throws.
type Heights []Height

func (ts Heights) String() string {
	var sb strings.Builder
	if len(ts) == 0 {
		return "0"
	}
	if len(ts) == 1 {
		return ts[0].String()
	}
	sb.WriteString("[")
	sb.WriteString(joinHeights(ts))
	sb.WriteString("]")
	return sb.String()
}

// Throw represents a single throw in a siteswap pattern.
type Throw interface {
	fmt.Stringer
	// Height returns the height of the throw.
	Height() Height
	// Source returns the manipulator that threw the prop.
	Source() manipulator
	// Target returns the manipulator that the throw is intended for.
	Target() manipulator
}

type simpleThrow = Height

func (t simpleThrow) Height() Height {
	return t
}

func (t simpleThrow) Source() manipulator {
	return manipulator{}
}

func (t simpleThrow) Target() manipulator {
	return manipulator{}
}

type generalThrow struct {
	// the height/duration of the throw
	height Height
	// source is the manipulator that threw the prop
	source manipulator
	// target is the manipulator that the throw is intended for
	target manipulator
	// when the throw is made, modulo the period of the siteswap
	beat    int
	crossed bool
	passed  bool
	// named is a pass whose catcher is written (3pC), target.juggler;
	// an unnamed one goes to the next juggler
	named bool
	// tossed is a T: the prop is thrown and caught again, where a 2 without
	// it is held in the hand.
	tossed bool
	// a polyrhythm's throw is its place in its hand's list (index), and
	// its value as written, which compiling to the pattern reads
	index   int
	written string
}

func (t generalThrow) Height() Height {
	return t.height
}
func (t generalThrow) Source() manipulator {
	return t.source
}
func (t generalThrow) Target() manipulator {
	return t.target
}

// SimpleThrows is a utility function to create throws only based on height.
func SimpleThrows(ts ...Height) []Throw {
	result := make([]Throw, len(ts))
	for i, h := range ts {
		result[i] = h
	}
	return result
}

// manipulator abstracts an entity that can throw props in a siteswap pattern.
// This could be a juggler, a hand or some other limb of a juggler, or maybe the floor.
// we still call the indices juggler and hand, but they are not necessarily the same as in the siteswap.
type manipulator struct {
	// juggler is the index of the juggler
	juggler int
	// hand is the index of the hand
	hand int
}

// jugglerLetter names juggler j as passers do: A for the first, J the
// tenth and last a pass can name.
func jugglerLetter(j int) string {
	return string(rune('A' + j))
}

// X makes the throw crossing
func (t *generalThrow) X() {
	t.crossed = true
	t.target.hand = (t.source.hand + 1) % 2
}

// P makes the throw passing
func (t *generalThrow) P() {
	// The juggler wraps around once their number is known (fromParser);
	// the hand is the throw's own side unless it crosses (pattern).
	t.passed = true
	t.target.juggler = t.source.juggler + 1
}

// T makes the throw tossed: thrown and caught, not held.
func (t *generalThrow) T() {
	t.tossed = true
}

func (t generalThrow) String() string {
	var sb strings.Builder
	sb.WriteString(t.height.String())
	if t.crossed {
		sb.WriteString("x")
	}
	if t.passed {
		sb.WriteString("p")
	}
	if t.named {
		sb.WriteString(jugglerLetter(t.target.juggler))
	}
	if t.tossed {
		sb.WriteString("T")
	}
	return sb.String()
}
