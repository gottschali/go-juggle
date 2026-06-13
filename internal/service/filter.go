package service

import (
	"fmt"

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
)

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

// createFilterCriteria creates a filter criteria from a string name
func (s *SiteswapService) createFilterCriteria(name string) (FilterCriteria, error) {
	switch name {
	case criteriaPrime:
		return filterPrime{}, nil
	case criteriaExcited:
		return filterExcited{}, nil
	default:
		return nil, fmt.Errorf("unknown filter criteria: %s (valid: prime, excited)", name)
	}
}

// applyFilter applies a filter to a list of siteswaps
func (s *SiteswapService) applyFilter(
	siteswaps []*siteswap.Siteswap, criteria FilterCriteria, ft FilterType,
) []*siteswap.Siteswap {
	var filtered []*siteswap.Siteswap
	for _, ss := range siteswaps {
		matches := criteria.Test(ss)
		switch ft {
		case FilterInclude:
			// Include all patterns
		case FilterExclude:
			if matches {
				continue
			}
		case FilterOnly:
			if !matches {
				continue
			}
		}
		filtered = append(filtered, ss)
	}
	return filtered
}
