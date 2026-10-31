package siteswap

import (
	"testing"

	"github.com/stretchr/testify/assert"

	"github.com/gottschali/go-juggle/internal/must"
)

func TestCatchesPerPeriod(t *testing.T) {
	tests := []struct {
		notation string
		want     int
	}{
		{"3", 1},
		{"531", 3},
		{"441", 3},
		{"7441", 4},
		{"52512", 3},
		{"50505", 3},
		{"0", 0},
		{"[43]14", 4},
		{"[32]3", 2},
		{"[54]24", 3},
		{"(4,4)", 2},
		{"(4,2x)(2x,4)", 4},
		{"(4,2)", 1},
		{"(6x,4)(4,6x)", 4},
	}
	for _, tt := range tests {
		t.Run(tt.notation, func(t *testing.T) {
			s := must.OK(New(tt.notation))(t, "New(%q)", tt.notation)
			assert.Equal(t, tt.want, s.CatchesPerPeriod, "CatchesPerPeriod(%s) = %d, want %d", tt.notation, s.CatchesPerPeriod, tt.want)
		})
	}
}
