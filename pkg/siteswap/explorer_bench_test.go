package siteswap

import (
	"fmt"
	"testing"
	"time"
)

func BenchmarkFillPatternGraph(b *testing.B) {
	for _, tc := range []struct {
		name string
		root *VanillaSiteswap
	}{
		{"3 balls from 3 (periods 3 and 6)", Vanilla(3, 3, 3)},
		{"4 balls from 4", Vanilla(4)},
		{"5 balls from 5", Vanilla(5)},
	} {
		b.Run(tc.name, func(b *testing.B) {
			present := []*VanillaSiteswap{tc.root, tc.root.Repeat(FillPeriodCap / tc.root.Period())}
			for b.Loop() {
				if _, err := FillPatternGraph(tc.root, present); err != nil {
					b.Fatal(err)
				}
			}
		})
	}
}

// BenchmarkDeriveAll derives every pattern of a period from the cascade, the
// worst a user can ask of the Derive button (4 and 5 balls take 22 s and 3 min
// in total natively, 57 and 181 ms for the slowest one; add them to measure).
func BenchmarkDeriveAll(b *testing.B) {
	for _, tc := range []struct{ props, period int }{{3, 6}} {
		b.Run(fmt.Sprintf("%d balls period %d", tc.props, tc.period), func(b *testing.B) {
			targets, err := NewGenerator(tc.props, tc.period, MaxThrowHeight).Generate()
			if err != nil {
				b.Fatal(err)
			}
			root := Vanilla(Height(tc.props))
			b.ReportMetric(float64(len(targets)), "targets")
			var worst time.Duration
			for b.Loop() {
				for _, target := range targets {
					start := time.Now()
					if _, err := DeriveSteps(target, root); err != nil {
						b.Fatal(err)
					}
					worst = max(worst, time.Since(start))
				}
			}
			b.ReportMetric(float64(worst.Microseconds()), "worst-us")
		})
	}
}
