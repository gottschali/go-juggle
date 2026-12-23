package siteswap

import (
	"testing"

	"github.com/stretchr/testify/assert"

	"github.com/gottschali/go-juggle/internal/must"
)

// A T marks a throw tossed and caught again where its height alone would
// have it held, a 2T rather than a 2 (the Library of Juggling writes the
// High-Low Cascade (4x,2T)* and the Georgian Shuffle 2T[32T]32 so).

func TestTossedThrowsAreWrittenBack(t *testing.T) {
	for _, notation := range []string{
		"42342T3",       // async: no longer read as the vanilla 423423
		"(4x,2T)*",      // sync with an asterisk
		"2T[32T]32",     // inside a multiplex
		"(4,2T)(4x,2)*", // a sync pair
		"[32T]",
	} {
		t.Run(notation, func(t *testing.T) {
			s := must.OK(New(notation))(t, "New(%q)", notation)
			assert.Equal(t, notation, s.Notation)
			// written from the throws, not kept from the input
			assert.Equal(t, notation, patternOf(t, notation).String())
		})
	}
}

func TestTossedTwoIsCaught(t *testing.T) {
	tests := []struct {
		notation string
		want     int
	}{
		{"(4x,2)*", 2},  // the 2s are held
		{"(4x,2T)*", 4}, // the 2Ts are caught
		{"42342T3", 5},
		{"423423", 4},
	}
	for _, tt := range tests {
		t.Run(tt.notation, func(t *testing.T) {
			s := must.OK(New(tt.notation))(t, "New(%q)", tt.notation)
			assert.Equal(t, tt.want, s.CatchesPerPeriod)
		})
	}
}

func TestFlightsSayWhichAreTossed(t *testing.T) {
	p := patternOf(t, "(4x,2T)*")
	flights := p.flights(p.period)
	assert.NotEmpty(t, flights)
	for _, f := range append(flights, p.incoming()...) {
		assert.Equal(t, f.Height == 2, f.Tossed, "beat %d hand %d height %d", f.Beat, f.Hand, f.Height)
	}
}

func TestPatternWithATossedThrowHasNoName(t *testing.T) {
	assert.Equal(t, "3 ball box", must.OK(New("(4,2x)*"))(t).Name)
	assert.Empty(t, must.OK(New("(4x,2T)*"))(t).Name, "the High-Low Cascade is not the box")
}
