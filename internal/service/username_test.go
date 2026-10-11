package service

import (
	"errors"
	"testing"
)

func TestValidateUsername(t *testing.T) {
	for _, ok := range []string{"dev0", "juggler_42", "a.b-c", "abcdefghijklmnopqrst"} {
		if err := ValidateUsername(ok); err != nil {
			t.Errorf("ValidateUsername(%q) = %v, want ok", ok, err)
		}
	}
	for _, bad := range []string{"abc", "abcdefghijklmnopqrstu", "with space", "émile", "a@b.c", ""} {
		if err := ValidateUsername(bad); !errors.Is(err, ErrInvalidUsername) {
			t.Errorf("ValidateUsername(%q) = %v, want ErrInvalidUsername", bad, err)
		}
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
		if got != want {
			t.Errorf("UsernameFromEmail(%q) = %q, want %q", email, got, want)
		}
		if err := ValidateUsername(got); err != nil {
			t.Errorf("UsernameFromEmail(%q) = %q is not a valid username", email, got)
		}
	}
}

// TestValidateNewUsernameRejectsReserved checks the registration policy,
// and that it stays separate from the format check: a derived username
// like the system account's has to remain valid even though a person may
// not choose it.
func TestValidateNewUsernameRejectsReserved(t *testing.T) {
	for _, name := range []string{"admin", "Admin", "ADMIN", "support", "moderator", "juggle", "noreply", systemUsername} {
		if err := ValidateNewUsername(name); !errors.Is(err, ErrReservedUsername) {
			t.Errorf("ValidateNewUsername(%q) = %v, want ErrReservedUsername", name, err)
		}
		// The same name is still well-formed, which is what lets the
		// system account and the usernames migration hold it.
		if err := ValidateUsername(name); err != nil {
			t.Errorf("ValidateUsername(%q) = %v, want nil", name, err)
		}
	}
	for _, name := range []string{"anna.maria", "juggler42", "dev0", "a-very-long-loca"} {
		if err := ValidateNewUsername(name); err != nil {
			t.Errorf("ValidateNewUsername(%q) = %v, want nil", name, err)
		}
	}
}
