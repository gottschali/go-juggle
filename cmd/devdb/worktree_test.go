package main

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestSuffixFor(t *testing.T) {
	assert.Empty(t, suffixFor("/repo/.git", "/repo/.git"), "the primary checkout")
	assert.Equal(t, "_243_account_tx", suffixFor("/repo/.git/worktrees/243-account-tx", "/repo/.git"))
	long := suffixFor("/repo/.git/worktrees/"+strings.Repeat("a", 80), "/repo/.git")
	assert.Len(t, "juggle_test"+long, 63)
}
