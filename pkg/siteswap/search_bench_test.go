package siteswap

import (
	"fmt"
	"runtime"
	"testing"
)

// primeBenchCases span the range where the two ways of finding prime patterns
// trade places: the generator builds every siteswap and discards the composite
// ones, while the search walks the graph and only ever visits prime cycles.
var primeBenchCases = []struct {
	props     int
	maxHeight Height
	period    int
}{
	{3, 5, 4}, {3, 5, 6}, {3, 5, 8},
	{3, 7, 5}, {3, 7, 7}, {3, 7, 9}, {3, 7, 11},
	{4, 7, 5}, {4, 7, 7}, {4, 7, 9},
	{5, 9, 6}, {5, 9, 8},
	{3, 9, 9},
}

func BenchmarkPrimeSearch(b *testing.B) {
	for _, tc := range primeBenchCases {
		b.Run(fmt.Sprintf("%d_%d_p%d", tc.props, tc.maxHeight, tc.period), func(b *testing.B) {
			search := NewPrimeSearch(tc.props, tc.maxHeight).WithPeriod(tc.period)
			for b.Loop() {
				if _, err := search.Run(); err != nil {
					b.Fatal(err)
				}
			}
		})
	}
}

// BenchmarkPrimeGenerator is the same question asked of the generator: build
// every pattern of the period, then keep the prime ones.
func BenchmarkPrimeGenerator(b *testing.B) {
	for _, tc := range primeBenchCases {
		b.Run(fmt.Sprintf("%d_%d_p%d", tc.props, tc.maxHeight, tc.period), func(b *testing.B) {
			gen := NewGenerator(tc.props, tc.period, tc.maxHeight)
			for b.Loop() {
				all, err := gen.Generate()
				if err != nil {
					b.Fatal(err)
				}
				n := 0
				for _, ss := range all {
					if ss.Prime() {
						n++
					}
				}
			}
		})
	}
}

// BenchmarkPrimeSearchWorkers measures how the search scales with the number of
// workers sharing it, on searches big enough for that to matter: compare the
// workers=1 line with the others. Each search is count only, so building the
// patterns does not drown out the walk.
func BenchmarkPrimeSearchWorkers(b *testing.B) {
	cases := []struct {
		name   string
		search PrimeSearch
	}{
		{"5_8_all", NewPrimeSearch(5, 8)},
		{"4_10_p1-14", NewPrimeSearch(4, 10).WithPeriodRange(1, 14)},
		{"3_8_p34+_marking", NewPrimeSearch(3, 8).WithPeriodRange(34, 0)},
	}
	workerCounts := []int{1}
	for n := 2; n <= runtime.GOMAXPROCS(0); n *= 2 {
		workerCounts = append(workerCounts, n)
	}
	for _, tc := range cases {
		for _, workers := range workerCounts {
			b.Run(fmt.Sprintf("%s/workers=%d", tc.name, workers), func(b *testing.B) {
				search := tc.search.WithCountOnly().WithWorkers(workers)
				for b.Loop() {
					if _, err := search.Run(); err != nil {
						b.Fatal(err)
					}
				}
			})
		}
	}
}
