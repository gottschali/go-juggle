package service

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestGuestUsername(t *testing.T) {
	for _, numbered := range []bool{false, true} {
		for range 200 {
			name := guestUsername(numbered)
			require.NoError(t, ValidateNewUsername(name), "%q fits the username format", name)
			assert.Len(t, strings.Split(name, "-"), 3, name)
		}
	}
}

// Every word is a lowercase run of letters or a siteswap's digits, so a
// joined name only ever holds the format's characters, and no word repeats.
func TestGuestNameWords(t *testing.T) {
	seen := map[string]bool{}
	for _, list := range [][]string{guestNameStyles, guestNameThings, guestNameDoers} {
		for _, w := range list {
			assert.Regexp(t, `^([a-z]+|[0-9]+)$`, w)
			assert.False(t, seen[w], "%q is in two lists", w)
			seen[w] = true
		}
	}
}
