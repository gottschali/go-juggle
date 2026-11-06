package siteswapsvc

import (
	"cmp"
	"slices"

	"github.com/gottschali/go-juggle/pkg/siteswap"
)

type compare func(p1, p2 *siteswap.Siteswap) int

// Sort sorts the given in siteswaps in place using a default ordering
func Sort(siteswaps []*siteswap.Siteswap) {
	sort(siteswaps, sortByProps, sortByNotation)
}

func sort(siteswaps []*siteswap.Siteswap, comparisons ...compare) {
	// stable?
	slices.SortFunc(siteswaps, func(a, b *siteswap.Siteswap) int {
		for _, cmp := range comparisons {
			if result := cmp(a, b); result != 0 {
				return result
			}
		}
		return 0
	})
}

// adapter to reverse the order induced by compareFunc
func reverse(f compare) compare {
	return func(s1, s2 *siteswap.Siteswap) int {
		return -f(s1, s2)
	}
}

func cmpBool(b1, b2 bool) int {
	if b1 == b2 {
		return 0
	} else if b1 {
		return -1
	}
	return 1
}

// The sorters only look at the fields sortKeys (siteswap_service.go) keeps
// of a streamed pattern; a sorter on another field needs it added there.

func sortByProps(s1, s2 *siteswap.Siteswap) int {
	return cmp.Compare(s1.Props, s2.Props)
}

func sortByPeriod(s1, s2 *siteswap.Siteswap) int {
	return cmp.Compare(s1.Period, s2.Period)
}

func sortByHeight(s1, s2 *siteswap.Siteswap) int {
	return cmp.Compare(s1.MaxHeight, s2.MaxHeight)
}

func sortByPrime(s1, s2 *siteswap.Siteswap) int {
	return cmpBool(s1.IsPrime, s2.IsPrime)
}

func sortByExcited(s1, s2 *siteswap.Siteswap) int {
	return cmpBool(s1.IsExcited, s2.IsExcited)
}

func sortByNotation(s1, s2 *siteswap.Siteswap) int {
	return cmp.Compare(s1.Notation, s2.Notation)
}

func sortByDifficulty(s1, s2 *siteswap.Siteswap) int {
	return cmp.Compare(s1.Difficulty, s2.Difficulty)
}
