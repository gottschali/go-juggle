package service

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// ErrUnauthenticated means the given token doesn't match a live session.
var ErrUnauthenticated = errors.New("auth: no valid session")

// SessionTTL is deliberately generous: this is a dev-only login flow, not
// production auth, and there's no refresh mechanism yet.
const SessionTTL = 30 * 24 * time.Hour

// AuthService backs the dev-only login flow: get-or-create a user by email,
// mint an opaque session token, and authenticate that token on later
// requests. The real auth mechanism (password/OAuth/magic link) is a
// separate, not-yet-scoped issue.
type AuthService struct {
	q *dbgen.Queries
}

// NewAuthService constructs an AuthService.
func NewAuthService(q *dbgen.Queries) *AuthService {
	return &AuthService{q: q}
}

// DevLogin gets or creates a user by email and mints a new session for it.
// Callers must gate this behind an env flag disabled in production.
func (s *AuthService) DevLogin(ctx context.Context, email string) (dbgen.User, string, error) {
	user, err := s.q.GetUserByEmail(ctx, email)
	if err != nil {
		if !errors.Is(err, pgx.ErrNoRows) {
			return dbgen.User{}, "", fmt.Errorf("auth: look up user: %w", err)
		}
		id, err := uuid.NewV7()
		if err != nil {
			return dbgen.User{}, "", fmt.Errorf("auth: generate user id: %w", err)
		}
		user, err = s.q.CreateUser(ctx, dbgen.CreateUserParams{
			ID:    pgtype.UUID{Bytes: id, Valid: true},
			Email: email,
		})
		if err != nil {
			return dbgen.User{}, "", fmt.Errorf("auth: create user: %w", err)
		}
	}

	token, tokenHash, err := newSessionToken()
	if err != nil {
		return dbgen.User{}, "", err
	}
	sessionID, err := uuid.NewV7()
	if err != nil {
		return dbgen.User{}, "", fmt.Errorf("auth: generate session id: %w", err)
	}
	_, err = s.q.CreateSession(ctx, dbgen.CreateSessionParams{
		ID:        pgtype.UUID{Bytes: sessionID, Valid: true},
		UserID:    user.ID,
		TokenHash: tokenHash,
		ExpiresAt: pgtype.Timestamptz{Time: time.Now().Add(SessionTTL), Valid: true},
	})
	if err != nil {
		return dbgen.User{}, "", fmt.Errorf("auth: create session: %w", err)
	}
	return user, token, nil
}

// Authenticate resolves a plaintext session token to its user, or
// ErrUnauthenticated if the token is missing, expired, or unknown.
func (s *AuthService) Authenticate(ctx context.Context, token string) (dbgen.User, error) {
	session, err := s.q.GetSessionByTokenHash(ctx, hashToken(token))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return dbgen.User{}, ErrUnauthenticated
		}
		return dbgen.User{}, fmt.Errorf("auth: look up session: %w", err)
	}
	user, err := s.q.GetUserByID(ctx, session.UserID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return dbgen.User{}, ErrUnauthenticated
		}
		return dbgen.User{}, fmt.Errorf("auth: look up user: %w", err)
	}
	return user, nil
}

// PurgeExpiredSessions deletes sessions past their expires_at. There's no
// refresh mechanism to naturally clear them out, so callers (see
// cmd/server) run this periodically in the background.
func (s *AuthService) PurgeExpiredSessions(ctx context.Context) error {
	if err := s.q.DeleteExpiredSessions(ctx); err != nil {
		return fmt.Errorf("auth: purge expired sessions: %w", err)
	}
	return nil
}

// Logout deletes the session for the given plaintext token, if any exists.
func (s *AuthService) Logout(ctx context.Context, token string) error {
	session, err := s.q.GetSessionByTokenHash(ctx, hashToken(token))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		return fmt.Errorf("auth: look up session: %w", err)
	}
	if err := s.q.DeleteSession(ctx, session.ID); err != nil {
		return fmt.Errorf("auth: delete session: %w", err)
	}
	return nil
}

// newSessionToken mints a random opaque token plus the hash stored in the
// database — the plaintext token is only ever held by the client.
func newSessionToken() (token string, hash []byte, err error) {
	var raw [32]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return "", nil, fmt.Errorf("auth: generate token: %w", err)
	}
	token = hex.EncodeToString(raw[:])
	return token, hashToken(token), nil
}

func hashToken(token string) []byte {
	sum := sha256.Sum256([]byte(token))
	return sum[:]
}
