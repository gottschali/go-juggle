package siteswap

import "testing"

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
		{"(4,2)(2,4)", 2},
		{"(6x,4)(4,6x)", 4},
	}
	for _, tt := range tests {
		t.Run(tt.notation, func(t *testing.T) {
			s, err := New(tt.notation)
			if err != nil {
				t.Fatalf("New(%q): %v", tt.notation, err)
			}
			if s.CatchesPerPeriod != tt.want {
				t.Errorf("CatchesPerPeriod(%s) = %d, want %d", tt.notation, s.CatchesPerPeriod, tt.want)
			}
		})
	}
}
