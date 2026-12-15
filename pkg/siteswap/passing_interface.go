package siteswap

// A vanilla siteswap can be juggled four handed: two jugglers throw in turn,
// juggler A on the even beats and juggler B on the odd ones, so an odd throw
// goes to the partner (a pass) and an even one stays with its thrower (a
// self). With an odd period both jugglers juggle the same sequence, B half a
// count after A: 966 is the 3-count, 975 the Holy Grail.
//
// A pattern's passing interface says, for each beat one juggler throws on,
// whether the prop that lands there arrives as a pass or a self. Patterns
// with the same interface (up to rotation) are compatible: since passes
// arrive at the same moments, each juggler can switch between them, or the
// two can juggle different ones together. This follows Christian Kästner's
// CompatSiteswaps (https://github.com/ckaestne/CompatSiteswaps, MIT
// licensed), whose getInterface it ports.

import (
	"errors"
	"fmt"
	"slices"
	"strings"
)

// InterfaceBeat is one beat of a passing interface.
type InterfaceBeat byte

// The beats of a passing interface. InterfaceAny only appears in an
// interface asked for, to leave the beat open.
const (
	InterfaceSelf InterfaceBeat = 's'
	InterfacePass InterfaceBeat = 'p'
	InterfaceAny  InterfaceBeat = '?'
)

// maxInterfaceLength bounds an interface's beats, so the generator can track
// the rotations still open in one machine word.
const maxInterfaceLength = 63

// ErrEvenFourHandedPeriod is returned for an interface of an even period: then
// the jugglers throw sequences of their own, and no single interface
// describes both.
var ErrEvenFourHandedPeriod = errors.New("a four-handed passing interface needs an odd period")

// PassingInterface is the pass or self of each of one juggler's beats, in the
// order that juggler throws them.
type PassingInterface []InterfaceBeat

// ParsePassingInterface reads an interface written a symbol per beat: p (or
// P) for a pass, s (or S) for a self, and ? for either, like "pss" for the
// 3-count. Spaces are ignored. The number of beats, the pattern's period,
// must be odd.
func ParsePassingInterface(s string) (PassingInterface, error) {
	var res PassingInterface
	for _, r := range strings.ToLower(s) {
		switch r {
		case ' ':
		case 'p':
			res = append(res, InterfacePass)
		case 's':
			res = append(res, InterfaceSelf)
		case '?':
			res = append(res, InterfaceAny)
		default:
			return nil, fmt.Errorf("passing interface %q: %q is not p (pass), s (self) or ? (either)", s, r)
		}
	}
	switch {
	case len(res) == 0:
		return nil, fmt.Errorf("passing interface %q has no beats", s)
	case len(res) > maxInterfaceLength:
		return nil, fmt.Errorf("passing interface %q has %d beats, more than %d", s, len(res), maxInterfaceLength)
	case len(res)%2 == 0:
		return nil, fmt.Errorf("passing interface %q: %w, not %d", s, ErrEvenFourHandedPeriod, len(res))
	}
	return res, nil
}

func (pi PassingInterface) String() string {
	b := make([]byte, len(pi))
	for i, beat := range pi {
		b[i] = byte(beat)
	}
	return string(b)
}

// PassingInterface returns the interface of s juggled four handed. Its
// period must be odd.
func (s *VanillaSiteswap) PassingInterface() (PassingInterface, error) {
	n := s.Period()
	if n%2 == 0 {
		return nil, fmt.Errorf("%v: %w, not %d", s, ErrEvenFourHandedPeriod, n)
	}
	global := make([]InterfaceBeat, n)
	for i := range global {
		global[i] = InterfaceSelf
	}
	for i, h := range s.heights {
		if h%2 == 1 {
			global[(i+int(h))%n] = InterfacePass
		}
	}
	return localInterface(global), nil
}

// normalizedPassingInterface is the interface of s in its least rotation, the
// one compatible patterns share, or "" for an even period, which has none.
func (s *VanillaSiteswap) normalizedPassingInterface() string {
	pi, err := s.PassingInterface()
	if err != nil {
		return ""
	}
	return pi.Normalize().String()
}

// localInterface reorders beats of the whole pattern into the order one
// juggler throws them: every second beat, which with an odd period passes
// each beat once over two rounds of the pattern.
func localInterface(global []InterfaceBeat) PassingInterface {
	n := len(global)
	local := make(PassingInterface, n)
	for k := range local {
		local[k] = global[2*k%n]
	}
	return local
}

// Matches reports whether other, an interface of the same length, fits pi in
// some rotation: each of pi's beats is either ? or the same as other's.
func (pi PassingInterface) Matches(other PassingInterface) bool {
	n := len(pi)
	if len(other) != n {
		return false
	}
rotations:
	for r := range n {
		for k, want := range pi {
			if want != InterfaceAny && want != other[(k+r)%n] {
				continue rotations
			}
		}
		return true
	}
	return false
}

// Normalize returns the least rotation of pi, a name the interfaces of
// compatible patterns share.
func (pi PassingInterface) Normalize() PassingInterface {
	best := slices.Clone(pi)
	for r := 1; r < len(pi); r++ {
		if rot := append(slices.Clone(pi[r:]), pi[:r]...); rot.String() < best.String() {
			best = rot
		}
	}
	return best
}

// MatchesInterface reports whether s, juggled four handed, has an interface
// pi matches. A pattern of another period never does.
func (s *VanillaSiteswap) MatchesInterface(pi PassingInterface) bool {
	if s.Period() != len(pi) {
		return false
	}
	own, err := s.PassingInterface()
	return err == nil && pi.Matches(own)
}

// interfacePruner lets the generator drop a partial pattern as soon as no
// rotation of the interface fits the throws placed so far. A throw landing on
// beat pos of the whole pattern is a pass or a self there; compat holds, for
// each, the rotations of the interface that allow it.
type interfacePruner struct {
	compat [2][]uint64 // [0] selfs, [1] passes; by landing beat
	all    uint64
}

// newInterfacePruner builds the pruner for patterns of pi's period. The
// interface is turned into the beats of the whole pattern, local beat k
// being beat 2k; rotating it by r there shifts those by 2r, which with an odd
// period runs through every rotation.
func newInterfacePruner(pi PassingInterface) *interfacePruner {
	n := len(pi)
	global := make([]InterfaceBeat, n)
	for k, beat := range pi {
		global[2*k%n] = beat
	}
	p := &interfacePruner{all: 1<<n - 1}
	for parity, kind := range []InterfaceBeat{InterfaceSelf, InterfacePass} {
		p.compat[parity] = make([]uint64, n)
		for pos := range n {
			for t := range n {
				if want := global[(pos+t)%n]; want == InterfaceAny || want == kind {
					p.compat[parity][pos] |= 1 << t
				}
			}
		}
	}
	return p
}

// place narrows the open rotations by a throw of height h landing on beat pos.
func (p *interfacePruner) place(open uint64, h Height, pos uint) uint64 {
	return open & p.compat[h%2][pos]
}
