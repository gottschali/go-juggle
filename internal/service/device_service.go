package service

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"math/big"
	"strings"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// PairingTTL is how long a pairing waits for the juggler.
const PairingTTL = 10 * time.Minute

// deviceTokenPrefix tells a device's token apart from a login session's.
const deviceTokenPrefix = "gj_"

// userCodeLetters are what the code the juggler types is made of: no vowels,
// so no words, and nothing that looks like a digit (RFC 8628, 6.1).
const (
	userCodeLetters = "BCDFGHJKLMNPQRSTVWXZ"
	userCodeLength  = 8
)

// Why a device got no token yet, or will get none.
var (
	ErrPairingPending = errors.New("nobody has allowed this device yet")
	ErrPairingRefused = errors.New("this device was refused")
	ErrPairingExpired = errors.New("this pairing has expired or was used")
)

// ErrPairingUnknown is a code no device is waiting with.
var ErrPairingUnknown = errors.New("no device is waiting with this code; it may have expired")

// ErrInvalidDeviceName is returned for a device that does not say what it is.
var ErrInvalidDeviceName = errors.New("a device needs a name of at most 64 characters")

// DeviceService pairs watches and other devices with an account, the way a TV
// logs in (RFC 8628), and says whose a device's token is. The token is good
// for reading plans and adding sessions only: the routes that take it are
// behind requireDevice, and no other route does.
type DeviceService struct {
	db TxBeginner
	q  *dbgen.Queries
}

// NewDeviceService constructs a DeviceService.
func NewDeviceService(db TxBeginner, q *dbgen.Queries) *DeviceService {
	return &DeviceService{db: db, q: q}
}

// Pairing is what a device needs to be paired: a secret code to ask for its
// token with, and the one the juggler types in the browser.
type Pairing struct {
	DeviceCode string
	UserCode   string
}

// StartPairing begins pairing a device that calls itself name.
func (s *DeviceService) StartPairing(ctx context.Context, name string) (Pairing, error) {
	name = strings.Join(strings.Fields(name), " ")
	if name == "" || len([]rune(name)) > 64 {
		return Pairing{}, ErrInvalidDeviceName
	}
	deviceCode, hash, err := newSessionToken()
	if err != nil {
		return Pairing{}, err
	}
	userCode, err := newUserCode()
	if err != nil {
		return Pairing{}, err
	}
	if err := s.q.CreateDevicePairing(ctx, dbgen.CreateDevicePairingParams{
		DeviceCodeHash: hash, UserCode: userCode, Name: name, ExpiresAt: requiredTimestamptz(time.Now().Add(PairingTTL)),
	}); err != nil {
		return Pairing{}, fmt.Errorf("device: start pairing: %w", err)
	}
	return Pairing{DeviceCode: deviceCode, UserCode: userCode[:4] + "-" + userCode[4:]}, nil
}

func newUserCode() (string, error) {
	code := make([]byte, userCodeLength)
	for i := range code {
		n, err := rand.Int(rand.Reader, big.NewInt(int64(len(userCodeLetters))))
		if err != nil {
			return "", fmt.Errorf("device: generate code: %w", err)
		}
		code[i] = userCodeLetters[n.Int64()]
	}
	return string(code), nil
}

// normalizeUserCode is a code as it is stored, however it was typed.
func normalizeUserCode(code string) string {
	return strings.Map(func(r rune) rune {
		if r < 'A' || r > 'Z' {
			return -1
		}
		return r
	}, strings.ToUpper(code))
}

// Waiting is the name the device with this code gave itself.
func (s *DeviceService) Waiting(ctx context.Context, userCode string) (string, error) {
	pairing, err := s.q.GetDevicePairing(ctx, normalizeUserCode(userCode))
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrPairingUnknown
	}
	if err != nil {
		return "", fmt.Errorf("device: get pairing: %w", err)
	}
	return pairing.Name, nil
}

// Answer allows the device with this code to act for user, or refuses it.
func (s *DeviceService) Answer(ctx context.Context, user pgtype.UUID, userCode string, allow bool) error {
	params := dbgen.AnswerDevicePairingParams{UserCode: normalizeUserCode(userCode), Refused: !allow}
	if allow {
		params.UserID = user
	}
	n, err := s.q.AnswerDevicePairing(ctx, params)
	if err != nil {
		return fmt.Errorf("device: answer pairing: %w", err)
	}
	if n == 0 {
		return ErrPairingUnknown
	}
	return nil
}

// DeviceToken is a device's token and the user it acts for.
type DeviceToken struct {
	Token  string
	UserID pgtype.UUID
}

// Token is the token of a device that was allowed. It is handed out once.
func (s *DeviceService) Token(ctx context.Context, deviceCode string) (DeviceToken, error) {
	hash := hashToken(deviceCode)
	var token DeviceToken
	err := inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		pairing, err := q.LockDevicePairing(ctx, hash)
		switch {
		case errors.Is(err, pgx.ErrNoRows):
			return ErrPairingExpired
		case err != nil:
			return fmt.Errorf("device: get pairing: %w", err)
		case pairing.Refused:
			return ErrPairingRefused
		case !pairing.UserID.Valid:
			return ErrPairingPending
		}
		secret, _, err := newSessionToken()
		if err != nil {
			return err
		}
		token = DeviceToken{Token: deviceTokenPrefix + secret, UserID: pairing.UserID}
		if _, err := q.CreateDevice(ctx, dbgen.CreateDeviceParams{
			ID: newV7(), UserID: pairing.UserID, Name: pairing.Name, TokenHash: hashToken(token.Token),
		}); err != nil {
			return fmt.Errorf("device: create: %w", err)
		}
		if err := q.DeleteDevicePairing(ctx, hash); err != nil {
			return fmt.Errorf("device: end pairing: %w", err)
		}
		return nil
	})
	if err != nil {
		return DeviceToken{}, err
	}
	return token, nil
}

// Authenticate is the user a device's token acts for.
func (s *DeviceService) Authenticate(ctx context.Context, token string) (dbgen.User, error) {
	device, err := s.q.UseDevice(ctx, hashToken(token))
	if errors.Is(err, pgx.ErrNoRows) {
		return dbgen.User{}, ErrUnauthenticated
	}
	if err != nil {
		return dbgen.User{}, fmt.Errorf("device: look up token: %w", err)
	}
	return activeUser(ctx, s.q, device.UserID)
}

// List lists the user's devices, oldest first.
func (s *DeviceService) List(ctx context.Context, user pgtype.UUID) ([]dbgen.Device, error) {
	devices, err := s.q.ListDevices(ctx, user)
	if err != nil {
		return nil, fmt.Errorf("device: list: %w", err)
	}
	return devices, nil
}

// Remove removes a device, whose token stops working at once.
func (s *DeviceService) Remove(ctx context.Context, user, id pgtype.UUID) error {
	n, err := s.q.DeleteDevice(ctx, dbgen.DeleteDeviceParams{ID: id, UserID: user})
	if err != nil {
		return fmt.Errorf("device: remove: %w", err)
	}
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

// removeDevices ends the access of every device of a user.
func removeDevices(ctx context.Context, q *dbgen.Queries, user pgtype.UUID) error {
	// Pairings first: one that was just allowed would still become a device.
	if err := q.DeleteUserDevicePairings(ctx, user); err != nil {
		return fmt.Errorf("device: delete pairings: %w", err)
	}
	if err := q.DeleteUserDevices(ctx, user); err != nil {
		return fmt.Errorf("device: delete all: %w", err)
	}
	return nil
}
