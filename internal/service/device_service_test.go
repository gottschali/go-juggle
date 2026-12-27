package service

import (
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

func TestDeviceService_Pairing(t *testing.T) {
	q, pool := newTestDB(t)
	devices := NewDeviceService(pool, q)
	ctx := t.Context()
	user := createTestUser(t, q)

	p := must.OK(devices.StartPairing(ctx, "  Juggle\n Watch "))(t)
	assert.Regexp(t, `^[BCDFGHJKLMNPQRSTVWXZ]{4}-[BCDFGHJKLMNPQRSTVWXZ]{4}$`, p.UserCode)
	_, err := devices.Token(ctx, p.DeviceCode)
	require.ErrorIs(t, err, ErrPairingPending)

	// Typed however the juggler likes.
	typed := strings.ToLower(strings.ReplaceAll(p.UserCode, "-", " "))
	assert.Equal(t, "Juggle Watch", must.OK(devices.Waiting(ctx, typed))(t))
	require.NoError(t, devices.Answer(ctx, user.ID, typed, true))
	_, err = devices.Waiting(ctx, p.UserCode)
	require.ErrorIs(t, err, ErrPairingUnknown, "answered once")
	require.ErrorIs(t, devices.Answer(ctx, createTestUser(t, q).ID, p.UserCode, true), ErrPairingUnknown)

	given := must.OK(devices.Token(ctx, p.DeviceCode))(t)
	assert.Equal(t, user.ID, given.UserID)
	token := given.Token
	_, err = devices.Token(ctx, p.DeviceCode)
	require.ErrorIs(t, err, ErrPairingExpired, "handed out once")

	assert.Equal(t, user.ID, must.OK(devices.Authenticate(ctx, token))(t).ID)
	_, err = NewAuthService(q).Authenticate(ctx, token)
	require.ErrorIs(t, err, ErrUnauthenticated, "it is no login")
	_, err = devices.Authenticate(ctx, p.DeviceCode)
	require.ErrorIs(t, err, ErrUnauthenticated)

	list := must.OK(devices.List(ctx, user.ID))(t)
	require.Len(t, list, 1)
	assert.Equal(t, "Juggle Watch", list[0].Name)
	assert.True(t, list[0].LastUsedAt.Valid)

	require.ErrorIs(t, devices.Remove(ctx, createTestUser(t, q).ID, list[0].ID), ErrNotFound)
	require.NoError(t, devices.Remove(ctx, user.ID, list[0].ID))
	_, err = devices.Authenticate(ctx, token)
	require.ErrorIs(t, err, ErrUnauthenticated)
}

func TestDeviceService_RefusedAndExpired(t *testing.T) {
	q, pool := newTestDB(t)
	devices := NewDeviceService(pool, q)
	ctx := t.Context()
	user := createTestUser(t, q)

	for _, name := range []string{"", " \t", strings.Repeat("x", 65)} {
		_, err := devices.StartPairing(ctx, name)
		require.ErrorIs(t, err, ErrInvalidDeviceName)
	}

	refused := must.OK(devices.StartPairing(ctx, "Watch"))(t)
	require.NoError(t, devices.Answer(ctx, user.ID, refused.UserCode, false))
	_, err := devices.Token(ctx, refused.DeviceCode)
	require.ErrorIs(t, err, ErrPairingRefused)
	require.ErrorIs(t, devices.Answer(ctx, user.ID, refused.UserCode, true), ErrPairingUnknown)

	late := must.OK(devices.StartPairing(ctx, "Watch"))(t)
	_, err = pool.Exec(ctx, `UPDATE device_pairing SET expires_at = $1 WHERE NOT refused`, time.Now().Add(-time.Second))
	require.NoError(t, err)
	_, err = devices.Waiting(ctx, late.UserCode)
	require.ErrorIs(t, err, ErrPairingUnknown)
	require.ErrorIs(t, devices.Answer(ctx, user.ID, late.UserCode, true), ErrPairingUnknown)
	_, err = devices.Token(ctx, late.DeviceCode)
	require.ErrorIs(t, err, ErrPairingExpired)

	require.NoError(t, NewAuthService(q).PurgeExpiredSessions(ctx))
	var left int
	require.NoError(t, pool.QueryRow(ctx, `SELECT count(*) FROM device_pairing`).Scan(&left))
	assert.Equal(t, 1, left, "the refused one has not expired")
}

func TestDeviceService_EndsWithTheAccountsLogins(t *testing.T) {
	q, pool := newTestDB(t)
	devices := NewDeviceService(pool, q)
	auth := NewAuthService(q)
	ctx := t.Context()
	pair := func(user pgtype.UUID) string {
		p := must.OK(devices.StartPairing(ctx, "Watch"))(t)
		require.NoError(t, devices.Answer(ctx, user, p.UserCode, true))
		return must.OK(devices.Token(ctx, p.DeviceCode))(t).Token
	}

	user := createTestUser(t, q)
	token := pair(user.ID)
	allowed := must.OK(devices.StartPairing(ctx, "Second"))(t)
	require.NoError(t, devices.Answer(ctx, user.ID, allowed.UserCode, true))
	require.NoError(t, auth.LogoutEverywhere(ctx, user))
	_, err := devices.Authenticate(ctx, token)
	require.ErrorIs(t, err, ErrUnauthenticated)
	_, err = devices.Token(ctx, allowed.DeviceCode)
	require.ErrorIs(t, err, ErrPairingExpired, "nor one that was about to get its token")

	// Nor does one outlive a password that an admin resets.
	token = pair(user.ID)
	must.OK(NewAdminService(q, pool).ResetPassword(ctx, makeAdmin(t, q, createTestUser(t, q)), user.ID))(t)
	_, err = devices.Authenticate(ctx, token)
	require.ErrorIs(t, err, ErrUnauthenticated)

	// A guest's watch goes on with the account the guest becomes part of.
	guest, _, err := auth.CreateGuest(ctx)
	require.NoError(t, err)
	token = pair(guest.ID)
	require.NoError(t, NewGuestMergeService(q, pool).Adopt(ctx, guest.ID, user.ID))
	assert.Equal(t, user.ID, must.OK(devices.Authenticate(ctx, token))(t).ID)
}
