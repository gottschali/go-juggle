package siteswap

import (
	"testing"
)

func TestMultiplex(t *testing.T) {
	tests := []struct {
		name   string
		number int
	}{
		{
			name:   "[33]33",
			number: 2,
		},
		{
			name:   "[555]",
			number: 3,
		},
		// 4-plexes
		{
			name:   "[32T2T2T]",
			number: 4,
		},
		{
			name:   "[5444][2222]2",
			number: 4,
		},
		{
			name:   "([4444x],2)*",
			number: 4,
		},
		{
			// burkes burrage
			name:   "[44][22]3",
			number: 2,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s, err := New(tt.name)
			if err != nil {
				t.Errorf("unexpected parsing err: %v", err)
			}
			if s.Multiplex != tt.number {
				t.Errorf("expected multiplex %d, got %d", tt.number, s.Multiplex)
			}

		})
	}
}
