package siteswap_test

import (
	"testing"

	"github.com/gottschali/go-juggle/pkg/siteswap"
)

func TestParseSimple(t *testing.T) {
	tt := []struct {
		input     string
		parserErr bool
	}{
		{"", true},
		{"3", false},
		{"531", false},
		{"501", false},
		{"123456789", false},
		{"a", false},
		{"A", false},
		{"3a", false},
		{"3A", false},
		{"a3", false},
		{"A3", false},
		{"3aA", false},
		{"#", true},
		{"!", true},
		{" ", true},
	}
	for _, tc := range tt {
		t.Run("parse: "+tc.input, func(t *testing.T) {
			result, err := siteswap.New(tc.input)
			t.Log("parsing result:", result)
			ok := err == nil
			if ok == tc.parserErr {
				t.Errorf("expects parsing error %v, got %v", tc.parserErr, ok)
			}
		})
	}
}
