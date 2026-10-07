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
		"system@gojuggle.invalid":             "system",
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
