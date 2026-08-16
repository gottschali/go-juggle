package service

import (
	"context"
	"errors"
	"fmt"
	"testing"
)

func TestAuthService_DevLogin(t *testing.T) {
	q := newTestQueries(t)
	auth := NewAuthService(q)
	ctx := context.Background()
	email := fmt.Sprintf("%x@example.test", newTestUUID(t).Bytes)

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

	user, token, err := auth.DevLogin(ctx, fmt.Sprintf("%x@example.test", newTestUUID(t).Bytes))
	if err != nil {
		t.Fatalf("DevLogin: %v", err)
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

	_, token, err := auth.DevLogin(ctx, fmt.Sprintf("%x@example.test", newTestUUID(t).Bytes))
	if err != nil {
		t.Fatalf("DevLogin: %v", err)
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
