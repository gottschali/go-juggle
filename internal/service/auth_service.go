package service

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"log"
	"time"
	"uuid"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5"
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
	// ErrNotGuest is returned by Upgrade for an account that is not a guest.
	ErrNotGuest = errors.New("auth: not a guest account")
	// ErrGuestNotAllowed is returned for what needs an account with an
	// email: sharing or publishing, the public profile, news emails.
	ErrGuestNotAllowed = errors.New("add an email to your account to do this")
)

const (
	// SessionTTL is how long an account's session lasts unused: each use
	// slides the end out again, so only 30 days without opening the app logs
	// anyone out.
	SessionTTL = 30 * 24 * time.Hour
	// GuestSessionTTL is how long a guest's session lasts unused, and how long
	// the guest is kept (ADR 0004).
	GuestSessionTTL = 365 * 24 * time.Hour
	// sessionSlideEvery is how often a session is pushed out: a write per
	// request would be wasted.
	sessionSlideEvery = time.Hour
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
	if err := ValidateNewUsername(username); err != nil {
		return dbgen.User{}, "", err
	}
	hash, err := HashPassword(password)
	if err != nil {
		return dbgen.User{}, "", err
	}
	id := uuid.NewV7()
	user, err := s.q.CreateUser(ctx, dbgen.CreateUserParams{
		ID:           pgtype.UUID{Bytes: id, Valid: true},
		Email:        pgtype.Text{String: email, Valid: true},
		Username:     username,
		PasswordHash: pgtype.Text{String: hash, Valid: true},
	})
	if err != nil {
		return dbgen.User{}, "", dbError("auth: create user", err)
	}
	token, err := s.startSession(ctx, user.ID, SessionTTL)
	if err != nil {
		return dbgen.User{}, "", err
	}
	return user, token, nil
}

// SessionTTLFor is how long a session of user lasts unused: a guest's lasts
// longer, since its cookie is the only key to its data.
func SessionTTLFor(user dbgen.User) time.Duration {
	if user.IsGuest {
		return GuestSessionTTL
	}
	return SessionTTL
}

// CreateGuest makes a user with no email and no password and signs it in.
// It is called on a visitor's first write, so one who only looks leaves no
// row. The returned token is the only key to the guest's data.
func (s *AuthService) CreateGuest(ctx context.Context) (dbgen.User, string, error) {
	id := uuid.NewV7()
	var user dbgen.User
	// About 50,000 plain names fit in a username, so once many guests hold
	// one a draw may be taken: after two such draws, try numbered names, of
	// which there are about 17 million.
	for attempt := range 5 {
		name := guestUsername(attempt >= 2)
		var err error
		user, err = s.q.CreateGuestUser(ctx, dbgen.CreateGuestUserParams{
			ID: pgtype.UUID{Bytes: id, Valid: true}, Username: name,
		})
		if err == nil {
			break
		}
		if !errors.Is(dbError("auth: create guest", err), ErrUsernameTaken) {
			return dbgen.User{}, "", dbError("auth: create guest", err)
		}
	}
	if !user.ID.Valid {
		return dbgen.User{}, "", ErrUsernameTaken
	}
	token, err := s.startSession(ctx, user.ID, GuestSessionTTL)
	if err != nil {
		return dbgen.User{}, "", err
	}
	return user, token, nil
}

// Upgrade makes a guest an account: an email, a username and a password on
// the same user, so nothing it owns moves. It returns a new session token,
// replacing the guest's.
func (s *AuthService) Upgrade(ctx context.Context, token string, guest pgtype.UUID, email, username, password string) (dbgen.User, string, error) {
	if err := ValidateNewUsername(username); err != nil {
		return dbgen.User{}, "", err
	}
	hash, err := HashPassword(password)
	if err != nil {
		return dbgen.User{}, "", err
	}
	user, err := s.q.UpgradeGuest(ctx, dbgen.UpgradeGuestParams{
		ID:           guest,
		Email:        pgtype.Text{String: email, Valid: true},
		Username:     username,
		PasswordHash: pgtype.Text{String: hash, Valid: true},
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return dbgen.User{}, "", ErrNotGuest
	}
	if err != nil {
		return dbgen.User{}, "", dbError("auth: upgrade guest", err)
	}
	newToken, err := s.replaceGuestSession(ctx, token, user.ID)
	if err != nil {
		return dbgen.User{}, "", err
	}
	return user, newToken, nil
}

// replaceGuestSession starts a session for the account a guest became and
// ends the guest's session, the one of token. A new token: the guest's
// cookie may have been seen (it lived for months), and must not become an
// account session.
func (s *AuthService) replaceGuestSession(ctx context.Context, token string, user pgtype.UUID) (string, error) {
	newToken, err := s.startSession(ctx, user, SessionTTL)
	if err != nil {
		return "", err
	}
	if old, err := s.q.GetSessionByTokenHash(ctx, hashToken(token)); err == nil {
		if err := s.q.DeleteSession(ctx, old.ID); err != nil {
			return "", fmt.Errorf("auth: drop guest session: %w", err)
		}
	}
	return newToken, nil
}

// Login checks an email/password pair and mints a session for it.
func (s *AuthService) Login(ctx context.Context, email, password string) (dbgen.User, string, error) {
	user, err := s.q.GetUserByEmail(ctx, pgtype.Text{String: email, Valid: true})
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
	token, err := s.startSession(ctx, user.ID, SessionTTL)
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

// startSession mints a session for userID that lasts ttl and returns its
// plaintext token.
func (s *AuthService) startSession(ctx context.Context, userID pgtype.UUID, ttl time.Duration) (string, error) {
	token, tokenHash, err := newSessionToken()
	if err != nil {
		return "", err
	}
	sessionID := uuid.NewV7()
	_, err = s.q.CreateSession(ctx, dbgen.CreateSessionParams{
		ID:        pgtype.UUID{Bytes: sessionID, Valid: true},
		UserID:    userID,
		TokenHash: tokenHash,
		ExpiresAt: pgtype.Timestamptz{Time: time.Now().Add(ttl), Valid: true},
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
	user, err := activeUser(ctx, s.q, session.UserID)
	if err != nil {
		return dbgen.User{}, err
	}
	// The session slides, so a user in use is never logged out (a guest's
	// cookie is also the only key to its data). Logged, not returned, as above.
	if ttl := SessionTTLFor(user); time.Until(session.ExpiresAt.Time) < ttl-sessionSlideEvery {
		if err := s.q.ExtendSession(ctx, dbgen.ExtendSessionParams{
			ID: session.ID, ExpiresAt: pgtype.Timestamptz{Time: time.Now().Add(ttl), Valid: true},
		}); err != nil {
			log.Printf("auth: slide session for %x: %v", user.ID.Bytes, err)
		}
	}
	return user, nil
}

// activeUser is the user a valid token belongs to, noting that they were
// here. A banned one is nobody.
func activeUser(ctx context.Context, q *dbgen.Queries, id pgtype.UUID) (dbgen.User, error) {
	user, err := q.GetUserByID(ctx, id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return dbgen.User{}, ErrUnauthenticated
		}
		return dbgen.User{}, fmt.Errorf("auth: look up user: %w", err)
	}
	if user.BannedAt.Valid {
		return dbgen.User{}, ErrUnauthenticated
	}
	// Bookkeeping for the admin panel's statistics, so a failure here is
	// logged rather than returned: propagating it would turn every
	// authenticated request into a 401 whenever the database can't be
	// written to (a failover, a full disk, a read-only replica), logging
	// out users whose sessions are perfectly valid.
	if err := q.TouchUserLastSeen(ctx, user.ID); err != nil {
		log.Printf("auth: note activity for %x: %v", user.ID.Bytes, err)
	}
	return user, nil
}

// PurgeExpiredSessions deletes sessions, and unfinished passkey ceremonies and
// device pairings, past their expires_at. Nothing else clears out a session
// left unused, so callers (see cmd/server) run this periodically in the
// background.
func (s *AuthService) PurgeExpiredSessions(ctx context.Context) error {
	if err := s.q.DeleteExpiredSessions(ctx); err != nil {
		return fmt.Errorf("auth: purge expired sessions: %w", err)
	}
	// Passkey ceremonies left unanswered, likewise.
	if err := s.q.DeleteExpiredWebauthnCeremonies(ctx); err != nil {
		return fmt.Errorf("auth: purge expired passkey ceremonies: %w", err)
	}
	if err := s.q.DeleteExpiredDevicePairings(ctx); err != nil {
		return fmt.Errorf("auth: purge expired device pairings: %w", err)
	}
	return nil
}

// PurgeInactiveGuests deletes guests unused for GuestSessionTTL, with
// everything they own (ADR 0004), and returns how many. Callers run it
// periodically, as with PurgeExpiredSessions.
func (s *AuthService) PurgeInactiveGuests(ctx context.Context) (int64, error) {
	n, err := s.q.DeleteInactiveGuests(ctx, pgtype.Timestamptz{Time: time.Now().Add(-GuestSessionTTL), Valid: true})
	if err != nil {
		return 0, fmt.Errorf("auth: purge inactive guests: %w", err)
	}
	return n, nil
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

// LogoutEverywhere deletes every session of user, on each device, and the
// tokens of paired devices such as a watch. It is the way to end a session
// someone else may hold. The push subscriptions go too, so a logged-out
// device is no longer reminded. A guest may not: its cookie is the only key
// to its data.
func (s *AuthService) LogoutEverywhere(ctx context.Context, user dbgen.User) error {
	if user.IsGuest {
		return ErrGuestNotAllowed
	}
	// Sessions first, so no device can subscribe again after its
	// subscription went. This request's own session goes too, so a retry
	// after a failure in between needs a new log in, which is fine: the
	// sessions are what matter.
	if err := s.q.DeleteUserSessions(ctx, user.ID); err != nil {
		return fmt.Errorf("auth: delete sessions: %w", err)
	}
	if err := removeDevices(ctx, s.q, user.ID); err != nil {
		return err
	}
	if err := s.q.DeleteUserPushSubscriptions(ctx, user.ID); err != nil {
		return fmt.Errorf("auth: delete push subscriptions: %w", err)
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

// requireAccount is ErrGuestNotAllowed when user is a guest: for what a guest
// may not do (share or publish, news emails), since there is no one behind
// the address to answer for it.
func requireAccount(ctx context.Context, q *dbgen.Queries, user pgtype.UUID) error {
	u, err := q.GetUserByID(ctx, user)
	if err != nil {
		return fmt.Errorf("auth: look up user: %w", err)
	}
	if u.IsGuest {
		return ErrGuestNotAllowed
	}
	return nil
}
