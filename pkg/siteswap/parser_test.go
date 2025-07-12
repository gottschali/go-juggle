package siteswap

import "testing"

func TestParseThrow(t *testing.T) {
	tests := []struct {
		input   string
		want    Throw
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
		{"z", 35, false},
		{"A", 36, false},
		{"Z", 61, false},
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
