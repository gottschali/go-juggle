package service

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestValidateUsername(t *testing.T) {
	for _, ok := range []string{"dev0", "juggler_42", "a.b-c", "abcdefghijklmnopqrst"} {
		require.NoError(t, ValidateUsername(ok))
	}
	for _, bad := range []string{"abc", "abcdefghijklmnopqrstu", "with space", "émile", "a@b.c", ""} {
		err := ValidateUsername(bad)
		require.ErrorIs(t, err, ErrInvalidUsername, "ValidateUsername(%q) = %v, want ErrInvalidUsername", bad, err)
	}
}

func TestUsernameFromEmail(t *testing.T) {
	for email, want := range map[string]string{
		"dev@example.com":                     "dev0",
		"anna.maria+juggling@example.com":     "anna.mariajuggli",
		"x@y.z":                               "x000",
		"system@gojuggle.invalid":             systemUsername,
		"a-very-long-local-part-here@exa.com": "a-very-long-loca",
	} {
		got := UsernameFromEmail(email)
		assert.Equal(t, want, got, "UsernameFromEmail(%q) = %q, want %q", email, got, want)
		require.NoError(t, ValidateUsername(got))
	}
}

// TestValidateNewUsernameRejectsReserved checks the registration policy,
// and that it stays separate from the format check: a derived username
// like the system account's has to remain valid even though a person may
// not choose it.
func TestValidateNewUsernameRejectsReserved(t *testing.T) {
	for _, name := range []string{"admin", "Admin", "ADMIN", "support", "moderator", "juggle", "noreply", systemUsername} {
		err := ValidateNewUsername(name)
		require.ErrorIs(t, err, ErrReservedUsername)
		// The same name is still well-formed, which is what lets the
		// system account and the usernames migration hold it.
		require.NoError(t, ValidateUsername(name))
	}
	for _, name := range []string{"anna.maria", "juggler42", "dev0", "a-very-long-loca"} {
		require.NoError(t, ValidateNewUsername(name))
	}
}
