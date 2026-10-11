package service

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
)

var (
	// ErrInvalidUsername is returned for a username outside the allowed
	// format (see ValidateUsername).
	ErrInvalidUsername = errors.New("a username is 4 to 20 letters, digits, dots, dashes, or underscores")
	// ErrUsernameTaken is returned by Register when the username already
	// belongs to an account (case-insensitively).
	ErrUsernameTaken = errors.New("auth: username already taken")
)

// usernamePattern matches the users_username_format constraint.
var usernamePattern = regexp.MustCompile(`^[A-Za-z0-9_.-]{4,20}$`)

// reservedUsernames are names an ordinary account may not take, because
// holding one lets its owner pass for the site itself or for staff. Matched
// case-insensitively, like the uniqueness index.
var reservedUsernames = map[string]bool{
	"admin": true, "administrator": true, "root": true, "superuser": true,
	"moderator": true, "mod": true, "staff": true, "support": true,
	"help": true, "security": true, "abuse": true, "billing": true,
	"system": true, "sysadmin": true, "official": true, "team": true,
	"gojuggle": true, "go-juggle": true, "juggle": true, "juggle-ch": true,
	"api": true, "www": true, "mail": true, "noreply": true, "no-reply": true,
	"postmaster": true, "webmaster": true, "hostmaster": true,
	"me": true, "you": true, "null": true, "undefined": true, "anonymous": true,
	"deleted": true, "guest": true, "test": true,
}

// ErrReservedUsername is returned for a username on the reserved list.
var ErrReservedUsername = errors.New("that username is reserved")

// ValidateUsername reports whether name is a well-formed username that an
// account is allowed to hold.
func ValidateUsername(name string) error {
	if !usernamePattern.MatchString(name) {
		return ErrInvalidUsername
	}
	if reservedUsernames[strings.ToLower(name)] {
		return ErrReservedUsername
	}
	return nil
}

var notUsernameChars = regexp.MustCompile(`[^A-Za-z0-9_.-]`)

// UsernameFromEmail suggests a username for an account that didn't pick
// one (a seeded or dev-login account): the email's part before the @, cut
// down to the allowed characters and to 16 of them, so a number can still
// be appended, and padded with zeros to 4. The usernames migration
// derives existing accounts' usernames the same way.
func UsernameFromEmail(email string) string {
	local, _, _ := strings.Cut(email, "@")
	name := notUsernameChars.ReplaceAllString(local, "")
	if len(name) > 16 {
		name = name[:16]
	}
	for len(name) < 4 {
		name += "0"
	}
	return name
}

// availableUsername returns base if no account has it, else base followed
// by the first number that makes it free.
func availableUsername(ctx context.Context, q *dbgen.Queries, base string) (string, error) {
	for n := 1; ; n++ {
		name := base
		if n > 1 {
			suffix := strconv.Itoa(n)
			name = base[:min(len(base), 20-len(suffix))] + suffix
		}
		taken, err := q.UsernameTaken(ctx, name)
		if err != nil {
			return "", fmt.Errorf("auth: check username: %w", err)
		}
		if !taken {
			return name, nil
		}
	}
}

// UsernameForEmail is a free username derived from email (see
// UsernameFromEmail), for accounts created without one.
func UsernameForEmail(ctx context.Context, q *dbgen.Queries, email string) (string, error) {
	return availableUsername(ctx, q, UsernameFromEmail(email))
}
