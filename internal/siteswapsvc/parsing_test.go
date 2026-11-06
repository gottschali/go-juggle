package siteswapsvc_test

import (
	"math"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/siteswapsvc"
	"github.com/gottschali/go-juggle/pkg/siteswap"
)

func TestParseRange(t *testing.T) {
	tests := []struct {
		name        string
		input       string
		expectedMin int
		expectedMax int
		shouldError bool
	}{
		// Single values
		{"single digit", "5", 5, 5, false},
		{"single zero", "0", 0, 0, false},
		{"single letter", "a", 10, 10, false},
		{"single letter b", "b", 11, 11, false},
		{"single letter o", "o", 24, 24, false},

		// Regular ranges
		{"regular range", "3-5", 3, 5, false},
		{"zero to five", "0-5", 0, 5, false},
		{"same min max", "7-7", 7, 7, false},
		{"letter range", "a-c", 10, 12, false},
		{"mixed range", "5-a", 5, 10, false},
		{"mixed range reverse", "a-15", 10, 15, false},

		// Open ranges
		{"open end", "5-", 5, math.MaxInt, false},
		{"open start", "-5", 0, 5, false},
		{"open start letter", "-a", 0, 10, false},
		{"open end letter", "a-", 10, math.MaxInt, false},

		// Error cases
		{"empty string", "", 0, 0, true},
		{"invalid character", "z", 0, 0, true},
		{"invalid range", "5-3", 0, 0, true},
		{"double dash", "3--5", 0, 0, true},
		{"multiple parts", "1-2-3", 0, 0, true},
		{"invalid letter", "p", 0, 0, true},
		{"invalid min in range", "z-5", 0, 0, true},
		{"invalid max in range", "5-z", 0, 0, true},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			mi, ma, err := siteswapsvc.ParseRange(tt.input)

			if tt.shouldError {
				require.Error(t, err, "parseRange(%q) expected error, got min=%d, max=%d", tt.input, mi, ma)
				return
			}

			if err != nil {
				t.Errorf("parseRange(%q) unexpected error: %v", tt.input, err)
				return
			}

			assert.Equal(t, tt.expectedMin, mi, "parseRange(%q) = (%d, %d), expected (%d, %d)", tt.input, mi, ma, tt.expectedMin, tt.expectedMax)
			assert.Equal(t, tt.expectedMax, ma, "parseRange(%q) = (%d, %d), expected (%d, %d)", tt.input, mi, ma, tt.expectedMin, tt.expectedMax)
		})
	}
}

func TestParsePeriodRange(t *testing.T) {
	tests := []struct {
		name        string
		input       string
		expectedMin int
		expectedMax int
		shouldError bool
	}{
		// Valid cases
		{"single period", "3", 3, 3, false},
		{"period range", "3-5", 3, 5, false},
		{"open start becomes 1", "-5", 1, 5, false}, // "-5" becomes "1-5" for periods
		{"open end", "3-", 3, math.MaxInt, false},

		// Error cases
		{"zero period", "0", 0, 0, true},
		{"zero in range", "0-5", 0, 0, true}, // Explicit 0 should error
		{"invalid range", "5-3", 0, 0, true},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			mi, ma, err := siteswapsvc.ParsePeriodRange(tt.input)

			if tt.shouldError {
				require.Error(t, err, "parsePeriodRange(%q) expected error, got min=%d, max=%d", tt.input, mi, ma)
				return
			}

			if err != nil {
				t.Errorf("parsePeriodRange(%q) unexpected error: %v", tt.input, err)
				return
			}

			assert.Equal(t, tt.expectedMin, mi, "parsePeriodRange(%q) = (%d, %d), expected (%d, %d)", tt.input, mi, ma, tt.expectedMin, tt.expectedMax)
			assert.Equal(t, tt.expectedMax, ma, "parsePeriodRange(%q) = (%d, %d), expected (%d, %d)", tt.input, mi, ma, tt.expectedMin, tt.expectedMax)
		})
	}
}

func TestParseBoundedRange(t *testing.T) {
	tests := []struct {
		name        string
		input       string
		minAllowed  int
		maxAllowed  int
		expectedMin int
		expectedMax int
		shouldError bool
	}{
		{"bounded single", "3", 0, 20, 3, 3, false},
		{"bounded range", "3-5", 0, 20, 3, 5, false},
		{"reject open end", "5-", 0, 20, 0, 0, true},
		{"reject open start when below min", "-5", 1, 20, 0, 0, true},
		{"reject oversized max", "3-25", 0, 20, 0, 0, true},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			mi, ma, err := siteswapsvc.ParseBoundedRange(tt.input, tt.minAllowed, tt.maxAllowed)

			if tt.shouldError {
				require.Error(t, err, "ParseBoundedRange(%q) expected error, got min=%d, max=%d", tt.input, mi, ma)
				return
			}

			if err != nil {
				t.Errorf("ParseBoundedRange(%q) unexpected error: %v", tt.input, err)
				return
			}

			assert.Equal(t, tt.expectedMin, mi, "ParseBoundedRange(%q) = (%d, %d), expected (%d, %d)", tt.input, mi, ma, tt.expectedMin, tt.expectedMax)
			assert.Equal(t, tt.expectedMax, ma, "ParseBoundedRange(%q) = (%d, %d), expected (%d, %d)", tt.input, mi, ma, tt.expectedMin, tt.expectedMax)
		})
	}
}

func TestParseHeightList(t *testing.T) {
	tests := []struct {
		name        string
		input       string
		expected    []siteswap.Height
		shouldError bool
	}{
		// Valid cases
		{"empty string", "", []siteswap.Height{}, false},
		{"single digit", "5", []siteswap.Height{5}, false},
		{"single letter", "a", []siteswap.Height{10}, false},
		{"multiple digits", "1,2,3", []siteswap.Height{1, 2, 3}, false},
		{"multiple letters", "a,b,c", []siteswap.Height{10, 11, 12}, false},
		{"mixed values", "1,a,3,b", []siteswap.Height{1, 10, 3, 11}, false},
		{"with spaces", " 1 , a , 3 ", []siteswap.Height{1, 10, 3}, false},
		{"zero included", "0,1,2", []siteswap.Height{0, 1, 2}, false},
		{"high letter", "o", []siteswap.Height{24}, false},

		// Error cases
		{"negative number", "-1,2", nil, true},
		{"invalid letter", "p,q", nil, true},
		{"invalid character", "1,@,3", nil, true},
		{"empty item", "1,,3", nil, true},
		{"only comma", ",", nil, true},
		{"trailing comma", "1,2,", nil, true},
		{"leading comma", ",1,2", nil, true},
		{"multiple characters", "10,ab", nil, true},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			result, err := siteswapsvc.ParseHeightList(tt.input)

			if tt.shouldError {
				require.Error(t, err, "parseHeightList(%q) expected error, got %v", tt.input, result)
				return
			}

			if err != nil {
				t.Errorf("parseHeightList(%q) unexpected error: %v", tt.input, err)
				return
			}

			if len(result) != len(tt.expected) {
				t.Errorf("parseHeightList(%q) length mismatch: got %v, expected %v",
					tt.input, result, tt.expected)
				return
			}

			for i, v := range result {
				assert.Equal(t, tt.expected[i], v, "parseHeightList(%q)[%d] = %d, expected %d", tt.input, i, v, tt.expected[i])
			}
		})
	}
}

func TestParseEntryExit(t *testing.T) {
	tests := []struct {
		input       string
		expected    []string
		shouldError bool
	}{
		{"(4)84012(2)", []string{"4", "84012", "2"}, false},
		{"(123)4(5)", []string{"123", "4", "5"}, false},
		{"123)4(5)", nil, true},
		// TODO
		// {"12345", []string{"", "12345", ""}, false},
		// {"3(5)", []string{"3", "5", ""}, false},
		// {"5(3)", []string{"", "5", "3"}, false},
		{"(5)", nil, true},
	}

	for _, tt := range tests {
		t.Run(tt.input, func(t *testing.T) {
			r1, r2, r3, err := siteswapsvc.ParseEntryExit(tt.input)
			result := []string{r1, r2, r3}
			if tt.shouldError {
				require.Error(t, err, "ParseEntryExit(%q) expected error, got %v", tt.input, result)
				return
			}

			if err != nil {
				t.Errorf("ParseEntryExit(%q) unexpected error: %v", tt.input, err)
				return
			}

			if len(result) != len(tt.expected) {
				t.Errorf("ParseEntryExit(%q) length mismatch: got %v, expected %v",
					tt.input, result, tt.expected)
				return
			}

			for i, v := range result {
				assert.Equal(t, tt.expected[i], v, "ParseEntryExit(%q)[%d] = %s, expected %s", tt.input, i, v, tt.expected[i])
			}
		})
	}
}
