package siteswapsvc

import (
	"fmt"
	"strings"

	"github.com/gottschali/go-juggle/pkg/siteswap"
)

// FilterSpec represents a filter specification with criteria name and type
type FilterSpec struct {
	Criteria string `json:"criteria"`
	Type     string `json:"type"`
}

// FilterCriteria interface for filtering siteswaps
type FilterCriteria interface {
	Test(s *siteswap.Siteswap) bool
}

// FilterType represents the type of filtering to apply
type FilterType string

const (
	// FilterInclude includes siteswaps that match the criteria
	FilterInclude FilterType = "include"
	// FilterExclude excludes siteswaps that match the criteria
	FilterExclude FilterType = "exclude"
	// FilterOnly only includes siteswaps that match the criteria
	FilterOnly FilterType = "only"
)

const (
	// criteriaPrime is the name of the prime filter/sort criteria
	criteriaPrime = "prime"
	// criteriaExcited is the name of the excited filter/sort criteria
	criteriaExcited = "excited"
	// criteriaSingleOrbit is the name of the single-orbit (monorb) filter criteria
	criteriaSingleOrbit = "single_orbit"
	// criteriaRepeated is the name of the filter for a shorter pattern
	// repeated, like 531531
	criteriaRepeated = "repeated"
	// criteriaSync is the name of the filter for sync patterns, (4x,2x).
	// Left out of a filter spec it excludes them (see syncMode).
	criteriaSync = "sync"
)

// validFilterCriteria lists the recognised filter criteria names.
var validFilterCriteria = []string{criteriaPrime, criteriaExcited, criteriaSingleOrbit, criteriaRepeated, criteriaSync}

// filterPrime filters based on prime property
type filterPrime struct{}

func (pc filterPrime) Test(s *siteswap.Siteswap) bool {
	return s.IsPrime
}

// filterExcited filters based on excited property
type filterExcited struct{}

func (ec filterExcited) Test(s *siteswap.Siteswap) bool {
	return s.IsExcited
}

// filterSingleOrbit filters based on the single-orbit (monorb) property
type filterSingleOrbit struct{}

func (oc filterSingleOrbit) Test(s *siteswap.Siteswap) bool {
	return s.IsSingleOrbit
}

// filterRepeated filters based on being a shorter pattern repeated
type filterRepeated struct{}

func (rc filterRepeated) Test(s *siteswap.Siteswap) bool {
	return s.IsRepeated
}

// filterSync filters based on being a sync pattern
type filterSync struct{}

func (sc filterSync) Test(s *siteswap.Siteswap) bool {
	return s.Flags.Sync
}

// createFilterCriteria creates a filter criteria from a string name
func (s *SiteswapService) createFilterCriteria(name string) (FilterCriteria, error) {
	switch name {
	case criteriaPrime:
		return filterPrime{}, nil
	case criteriaExcited:
		return filterExcited{}, nil
	case criteriaSingleOrbit:
		return filterSingleOrbit{}, nil
	case criteriaRepeated:
		return filterRepeated{}, nil
	case criteriaSync:
		return filterSync{}, nil
	default:
		return nil, fmt.Errorf("unknown filter criteria: %s (valid: %s)", name, strings.Join(validFilterCriteria, ", "))
	}
}

// hasFilter reports whether specs request the given criteria with the given type.
func hasFilter(specs []FilterSpec, criteria string, ft FilterType) bool {
	for _, spec := range specs {
		if spec.Criteria == criteria && spec.Type == string(ft) {
			return true
		}
	}
	return false
}

// keepFunc compiles a whole filter spec into a single per-pattern predicate,
// so generation can drop a pattern the moment it is produced instead of
// building the full list first and filtering it afterwards.
func (s *SiteswapService) keepFunc(specs []FilterSpec) (func(*siteswap.Siteswap) bool, error) {
	tests := make([]func(*siteswap.Siteswap) bool, 0, len(specs))
	for _, spec := range specs {
		criteria, err := s.createFilterCriteria(spec.Criteria)
		if err != nil {
			return nil, fmt.Errorf("invalid filter criteria: %w", err)
		}
		ft, err := s.parseFilterType(spec.Type)
		if err != nil {
			return nil, fmt.Errorf("invalid filter type: %w", err)
		}
		if ft == FilterInclude {
			continue // include keeps every pattern, so it needs no test
		}
		tests = append(tests, func(ss *siteswap.Siteswap) bool {
			return criteria.Test(ss) == (ft == FilterOnly)
		})
	}
	return func(ss *siteswap.Siteswap) bool {
		for _, test := range tests {
			if !test(ss) {
				return false
			}
		}
		return true
	}, nil
}
