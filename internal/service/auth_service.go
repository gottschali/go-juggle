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
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"golang.org/x/crypto/bcrypt"
)

var (
	// ErrUnauthenticated means the given token doesn't match a live session.
	ErrUnauthenticated = errors.New("auth: no valid session")
	// ErrInvalidCredentials is returned by Login for an unknown email and a
	// wrong password alike, so callers can't probe which accounts exist.
	ErrInvalidCredentials = errors.New("auth: invalid email or password")
	// ErrEmailTaken is returned by Register when the email already has an
	// account.
	ErrEmailTaken = errors.New("auth: email already registered")
	// ErrWeakPassword is returned by Register for a password outside
	// [MinPasswordLength, MaxPasswordLength].
	ErrWeakPassword = errors.New("password must be 8 to 72 bytes long")
	// ErrBanned is returned by Login for the right password to an account
	// an admin banned. Only then: a wrong password stays
	// ErrInvalidCredentials, so a ban doesn't reveal the account to
	// someone without its password.
	ErrBanned = errors.New("auth: account suspended")
)

const (
	// SessionTTL is generous because there's no refresh mechanism yet.
	SessionTTL = 30 * 24 * time.Hour
	// MinPasswordLength is the shortest password Register accepts.
	MinPasswordLength = 8
	// MaxPasswordLength is bcrypt's input limit: bytes past it are ignored,
	// so a longer password would be silently truncated rather than checked.
	MaxPasswordLength = 72
)

// AuthService handles email/password accounts and the opaque session
// tokens issued on login: the plaintext token lives only in the client's
// cookie, the database stores its sha256.
type AuthService struct {
	q *dbgen.Queries
}

// NewAuthService constructs an AuthService.
func NewAuthService(q *dbgen.Queries) *AuthService {
	return &AuthService{q: q}
}

// Register creates an account and logs it in.
func (s *AuthService) Register(ctx context.Context, email, username, password string) (dbgen.User, string, error) {
	if err := ValidateUsername(username); err != nil {
		return dbgen.User{}, "", err
	}
	hash, err := HashPassword(password)
	if err != nil {
		return dbgen.User{}, "", err
	}
	id, err := uuid.NewV7()
	if err != nil {
		return dbgen.User{}, "", fmt.Errorf("auth: generate user id: %w", err)
	}
	user, err := s.q.CreateUser(ctx, dbgen.CreateUserParams{
		ID:           pgtype.UUID{Bytes: id, Valid: true},
		Email:        email,
		Username:     username,
		PasswordHash: pgtype.Text{String: hash, Valid: true},
	})
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			if pgErr.ConstraintName == "users_username_unique_idx" {
				return dbgen.User{}, "", ErrUsernameTaken
			}
			return dbgen.User{}, "", ErrEmailTaken
		}
		return dbgen.User{}, "", fmt.Errorf("auth: create user: %w", err)
	}
	token, err := s.newSession(ctx, user.ID)
	if err != nil {
		return dbgen.User{}, "", err
	}
	return user, token, nil
}

// Login checks an email/password pair and mints a session for it.
func (s *AuthService) Login(ctx context.Context, email, password string) (dbgen.User, string, error) {
	user, err := s.q.GetUserByEmail(ctx, email)
	if err != nil {
		if !errors.Is(err, pgx.ErrNoRows) {
			return dbgen.User{}, "", fmt.Errorf("auth: look up user: %w", err)
		}
		// Burn the same bcrypt work as a real check, so response timing
		// doesn't reveal whether the account exists either.
		_ = bcrypt.CompareHashAndPassword(dummyHash, []byte(password))
		return dbgen.User{}, "", ErrInvalidCredentials
	}
	if !user.PasswordHash.Valid {
		_ = bcrypt.CompareHashAndPassword(dummyHash, []byte(password))
		return dbgen.User{}, "", ErrInvalidCredentials
	}
	if err := bcrypt.CompareHashAndPassword([]byte(user.PasswordHash.String), []byte(password)); err != nil {
		return dbgen.User{}, "", ErrInvalidCredentials
	}
	if user.BannedAt.Valid {
		return dbgen.User{}, "", ErrBanned
	}
	token, err := s.newSession(ctx, user.ID)
	if err != nil {
		return dbgen.User{}, "", err
	}
	return user, token, nil
}

// HashPassword bcrypt-hashes a password, enforcing the length bounds.
func HashPassword(password string) (string, error) {
	if len(password) < MinPasswordLength || len(password) > MaxPasswordLength {
		return "", ErrWeakPassword
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return "", fmt.Errorf("auth: hash password: %w", err)
	}
	return string(hash), nil
}

// dummyHash is compared against when there's no real hash to check, so a
// failed login costs the same whether or not the account exists.
var dummyHash, _ = bcrypt.GenerateFromPassword([]byte("not-a-real-password"), bcrypt.DefaultCost)

// DevLogin gets or creates a user by email and mints a new session for it,
// no password needed.
//
// Deprecated: the dev seed creates test users with passwords (see
// internal/devseed); log in as one of them instead. Kept behind
// DEV_LOGIN_ENABLED until nothing relies on it.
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
		username, err := UsernameForEmail(ctx, s.q, email)
		if err != nil {
			return dbgen.User{}, "", err
		}
		user, err = s.q.CreateUser(ctx, dbgen.CreateUserParams{
			ID:       pgtype.UUID{Bytes: id, Valid: true},
			Email:    email,
			Username: username,
		})
		if err != nil {
			return dbgen.User{}, "", fmt.Errorf("auth: create user: %w", err)
		}
	}

	token, err := s.newSession(ctx, user.ID)
	if err != nil {
		return dbgen.User{}, "", err
	}
	return user, token, nil
}

// newSession mints a session for userID and returns its plaintext token.
func (s *AuthService) newSession(ctx context.Context, userID pgtype.UUID) (string, error) {
	token, tokenHash, err := newSessionToken()
	if err != nil {
		return "", err
	}
	sessionID, err := uuid.NewV7()
	if err != nil {
		return "", fmt.Errorf("auth: generate session id: %w", err)
	}
	_, err = s.q.CreateSession(ctx, dbgen.CreateSessionParams{
		ID:        pgtype.UUID{Bytes: sessionID, Valid: true},
		UserID:    userID,
		TokenHash: tokenHash,
		ExpiresAt: pgtype.Timestamptz{Time: time.Now().Add(SessionTTL), Valid: true},
	})
	if err != nil {
		return "", fmt.Errorf("auth: create session: %w", err)
	}
	return token, nil
}

// Authenticate resolves a plaintext session token to its user, or
// ErrUnauthenticated if the token is missing, expired, or unknown, or its
// account is banned. It also notes that the user is active (at most
// hourly), for the admin panel's statistics.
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
	if user.BannedAt.Valid {
		return dbgen.User{}, ErrUnauthenticated
	}
	if err := s.q.TouchUserLastSeen(ctx, user.ID); err != nil {
		return dbgen.User{}, fmt.Errorf("auth: note activity: %w", err)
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
