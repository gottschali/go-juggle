package siteswap

import (
	"testing"
)

func TestParseThrow(t *testing.T) {
	tests := []struct {
		input   string
		want    Height
		wantErr bool
	}{
		{"", -1, true},
		{"-", -1, true},
		{"-3", -1, true},
		{"0", 0, false},
		{"1", 1, false},
		{"9", 9, false},
		{"10", -1, true},
		{"a", 10, false},
		{"o", 24, false},
		{"p", -1, true},
		{"x", -1, true},
		{"z", -1, true},
		{"A", -1, true},
		{"Z", -1, true},
	}
	for _, tt := range tests {
		t.Run(tt.input, func(t *testing.T) {
			got, err := parseThrow(tt.input)
			if (err != nil) != tt.wantErr {
				t.Errorf("ParseThrow() error = %v, wantErr %v", err, tt.wantErr)
				return
			}
			if got != tt.want {
				t.Errorf("ParseThrow() = %v, want %v", got, tt.want)
			}
		})
	}
}
