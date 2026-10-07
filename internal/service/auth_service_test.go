package service

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"
)

func testEmail(t *testing.T) string {
	t.Helper()
	return fmt.Sprintf("%x@example.test", newTestUUID(t).Bytes)
}

// testUsername is a username no other test uses: the random tail of a
// UUIDv7, as its leading bytes are a timestamp tests share.
func testUsername(t *testing.T) string {
	t.Helper()
	id := newTestUUID(t)
	return fmt.Sprintf("u%x", id.Bytes[8:])
}

func TestAuthService_RegisterAndLogin(t *testing.T) {
	q := newTestQueries(t)
	auth := NewAuthService(q)
	ctx := context.Background()
	email := testEmail(t)
	username := testUsername(t)

	registered, _, err := auth.Register(ctx, email, username, "correct horse")
	if err != nil {
		t.Fatalf("Register: %v", err)
	}
	if !registered.PasswordHash.Valid || registered.PasswordHash.String == "correct horse" {
		t.Fatal("Register should store a hash, not the plaintext password")
	}

	if _, _, err := auth.Register(ctx, email, testUsername(t), "another password"); !errors.Is(err, ErrEmailTaken) {
		t.Errorf("second Register with the same email = %v, want ErrEmailTaken", err)
	}

	user, token, err := auth.Login(ctx, email, "correct horse")
	if err != nil {
		t.Fatalf("Login: %v", err)
	}
	if user.ID != registered.ID || token == "" {
		t.Errorf("Login returned user %v (token %q), want %v", user.ID, token, registered.ID)
	}

	// Email lookups are case-insensitive (citext).
	if _, _, err := auth.Login(ctx, strings.ToUpper(email), "correct horse"); err != nil {
		t.Errorf("Login with an upper-cased email: %v", err)
	}

	// A wrong password and an unknown email fail identically, so a caller
	// can't tell which accounts exist.
	if _, _, err := auth.Login(ctx, email, "wrong password"); !errors.Is(err, ErrInvalidCredentials) {
		t.Errorf("Login with a wrong password = %v, want ErrInvalidCredentials", err)
	}
	if _, _, err := auth.Login(ctx, testEmail(t), "correct horse"); !errors.Is(err, ErrInvalidCredentials) {
		t.Errorf("Login with an unknown email = %v, want ErrInvalidCredentials", err)
	}
}

func TestAuthService_RegisterChecksUsernames(t *testing.T) {
	q := newTestQueries(t)
	auth := NewAuthService(q)
	ctx := context.Background()

	username := testUsername(t)
	user, _, err := auth.Register(ctx, testEmail(t), username, "correct horse")
	if err != nil || user.Username != username {
		t.Fatalf("Register = %+v, %v; want username %q", user, err, username)
	}
	// Taken case-insensitively.
	if _, _, err := auth.Register(ctx, testEmail(t), strings.ToUpper(username), "correct horse"); !errors.Is(err, ErrUsernameTaken) {
		t.Errorf("Register with a taken username = %v, want ErrUsernameTaken", err)
	}
	if _, _, err := auth.Register(ctx, testEmail(t), "no", "correct horse"); !errors.Is(err, ErrInvalidUsername) {
		t.Errorf("Register with a too short username = %v, want ErrInvalidUsername", err)
	}
}

func TestAuthService_RegisterRejectsWeakPasswords(t *testing.T) {
	q := newTestQueries(t)
	auth := NewAuthService(q)
	ctx := context.Background()

	for _, pw := range []string{"", "short", strings.Repeat("x", MaxPasswordLength+1)} {
		if _, _, err := auth.Register(ctx, testEmail(t), testUsername(t), pw); !errors.Is(err, ErrWeakPassword) {
			t.Errorf("Register with a %d-byte password = %v, want ErrWeakPassword", len(pw), err)
		}
	}
}

func TestAuthService_PasswordlessAccountsCantLogIn(t *testing.T) {
	q := newTestQueries(t)
	auth := NewAuthService(q)
	ctx := context.Background()

	// A dev-login account (and the system account) has no password hash.
	user, _, err := auth.DevLogin(ctx, testEmail(t))
	if err != nil {
		t.Fatalf("DevLogin: %v", err)
	}
	if _, _, err := auth.Login(ctx, user.Email, ""); !errors.Is(err, ErrInvalidCredentials) {
		t.Errorf("Login to a passwordless account = %v, want ErrInvalidCredentials", err)
	}
}

func TestAuthService_DevLogin(t *testing.T) {
	q := newTestQueries(t)
	auth := NewAuthService(q)
	ctx := context.Background()
	email := testEmail(t)

	user1, token1, err := auth.DevLogin(ctx, email)
	if err != nil {
		t.Fatalf("first DevLogin: %v", err)
	}

	user2, token2, err := auth.DevLogin(ctx, email)
	if err != nil {
		t.Fatalf("second DevLogin: %v", err)
	}

	if user1.ID != user2.ID {
		t.Errorf("DevLogin with the same email created two users: %v != %v", user1.ID, user2.ID)
	}
	if token1 == token2 {
		t.Error("DevLogin should mint a fresh session token each call, got the same token twice")
	}
}

func TestAuthService_AuthenticateRoundTrip(t *testing.T) {
	q := newTestQueries(t)
	auth := NewAuthService(q)
	ctx := context.Background()

	user, token, err := auth.Register(ctx, testEmail(t), testUsername(t), "correct horse")
	if err != nil {
		t.Fatalf("Register: %v", err)
	}

	got, err := auth.Authenticate(ctx, token)
	if err != nil {
		t.Fatalf("Authenticate: %v", err)
	}
	if got.ID != user.ID {
		t.Errorf("Authenticate returned user %v, want %v", got.ID, user.ID)
	}

	if _, err := auth.Authenticate(ctx, "not-a-real-token"); !errors.Is(err, ErrUnauthenticated) {
		t.Errorf("Authenticate with a bogus token = %v, want ErrUnauthenticated", err)
	}
}

func TestAuthService_Logout(t *testing.T) {
	q := newTestQueries(t)
	auth := NewAuthService(q)
	ctx := context.Background()

	_, token, err := auth.Register(ctx, testEmail(t), testUsername(t), "correct horse")
	if err != nil {
		t.Fatalf("Register: %v", err)
	}
	if err := auth.Logout(ctx, token); err != nil {
		t.Fatalf("Logout: %v", err)
	}
	if _, err := auth.Authenticate(ctx, token); !errors.Is(err, ErrUnauthenticated) {
		t.Errorf("Authenticate after Logout = %v, want ErrUnauthenticated", err)
	}
	// Logging out an already-gone session should be a no-op, not an error:
	// double-clicking a logout button shouldn't surface an error.
	if err := auth.Logout(ctx, token); err != nil {
		t.Errorf("second Logout should be a no-op, got: %v", err)
	}
}
