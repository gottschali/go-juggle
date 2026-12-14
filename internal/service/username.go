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

// systemUsername is the username the system account is created with, as
// UsernameFromEmail derives it from builtin.SystemEmail
// ("system@gojuggle.invalid"); the built-in seed then renames it to
// builtin.SystemUsername, which is reserved too. It is named here rather
// than taken from internal/builtin because that package imports this one.
const systemUsername = "system"

// reservedUsernames are names an ordinary account may not take, because
// holding one lets its owner pass for the site itself or for staff. Matched
// case-insensitively, like the uniqueness index.
var reservedUsernames = map[string]bool{
	"admin": true, "administrator": true, "root": true, "superuser": true,
	"moderator": true, "mod": true, "staff": true, "support": true,
	"help": true, "security": true, "abuse": true, "billing": true,
	systemUsername: true, "sysadmin": true, "official": true, "team": true,
	"gojuggle": true, "go-juggle": true, "libraryofjuggling": true,
	"jugglingrecords": true, "juggling-records": true, "juggle": true, "juggle-ch": true,
	"api": true, "www": true, "mail": true, "noreply": true, "no-reply": true,
	"postmaster": true, "webmaster": true, "hostmaster": true,
	"me": true, "you": true, "null": true, "undefined": true, "anonymous": true,
	"deleted": true, "guest": true, "test": true,
}

// ErrReservedUsername is returned for a username on the reserved list.
var ErrReservedUsername = errors.New("that username is reserved")

// ValidateUsername reports whether name is a well-formed username.
//
// Format only: it says nothing about whether an account may choose the
// name. See ValidateNewUsername for that.
func ValidateUsername(name string) error {
	if !usernamePattern.MatchString(name) {
		return ErrInvalidUsername
	}
	return nil
}

// ValidateNewUsername is ValidateUsername plus the reserved-name policy,
// for a username an account is choosing for itself.
//
// The two are separate because the policy does not apply to every name in
// the database: the system account's username is derived from its email
// (UsernameFromEmail, "system@gojuggle.invalid" -> "system") and so are
// the names the usernames migration gave existing accounts. "system" is a
// legitimate username for the system account and an illegitimate one for
// a person, so only the path where a person picks a name consults the
// list.
func ValidateNewUsername(name string) error {
	if err := ValidateUsername(name); err != nil {
		return err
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
