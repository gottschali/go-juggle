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
		// a polyrhythm's hold is the throw to its hand's next site: the
		// faster hand's 2 and the slower hand's 3 in 3:2
		{"({4,4,4},{6,6})", 5},
		{"({4,4,4},{3,3})", 3},
		{"({2,4,5x},{4x,3})", 3},
		{"({4,4,4,4},{5¹⁄₃,5¹⁄₃,5¹⁄₃})", 7},
	}
	for _, tt := range tests {
		t.Run(tt.notation, func(t *testing.T) {
			s := must.OK(New(tt.notation))(t, "New(%q)", tt.notation)
			assert.Equal(t, tt.want, s.CatchesPerPeriod, "CatchesPerPeriod(%s) = %d, want %d", tt.notation, s.CatchesPerPeriod, tt.want)
		})
	}
}

func TestCatchesByHand(t *testing.T) {
	for _, tt := range []struct {
		notation    string
		right, left int
	}{
		{"3", 1, 1},
		{"441", 3, 3},
		{"51", 1, 1},
		{"40", 1, 0},
		{"5340", 2, 1},
		{"(4,4)", 1, 1},
		{"(4,2)", 1, 0},
		{"[43]14", 4, 4},
	} {
		t.Run(tt.notation, func(t *testing.T) {
			assert.Equal(t, []int{tt.right, tt.left}, must.OK(CatchesByHand(tt.notation))(t))
		})
	}
	_, err := CatchesByHand("432")
	assert.Error(t, err)
}
