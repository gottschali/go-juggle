package service

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/jackc/pgx/v5/pgtype"
)

func TestWeekStartAndFillWeeks(t *testing.T) {
	// 2026-10-07 is a Wednesday; its week starts Monday the 5th.
	wed := time.Date(2026, 10, 7, 15, 0, 0, 0, time.UTC)
	got, want := weekStart(wed), time.Date(2026, 10, 5, 0, 0, 0, 0, time.UTC)
	assert.True(t, got.Equal(want), "weekStart(%v) = %v, want %v", wed, got, want)
	got = weekStart(time.Date(2026, 10, 11, 23, 0, 0, 0, time.UTC))
	assert.Equal(t, 5, got.Day())
	first := time.Date(2026, 9, 21, 0, 0, 0, 0, time.UTC)
	weeks := fillWeeks(first, time.Date(2026, 10, 5, 0, 0, 0, 0, time.UTC), []dbgen.AdminSignupsPerWeekRow{
		{Week: pgtype.Timestamptz{Time: time.Date(2026, 9, 28, 0, 0, 0, 0, time.UTC), Valid: true}, Signups: 4},
	})
	assert.Len(t, weeks, 3)
	assert.EqualValues(t, 0, weeks[0].Signups)
	assert.EqualValues(t, 4, weeks[1].Signups)
	assert.EqualValues(t, 0, weeks[2].Signups)
}

func makeAdmin(t *testing.T, q *dbgen.Queries, user dbgen.User) dbgen.User {
	t.Helper()
	admin := must.OK(q.SetUserRoleByEmail(context.Background(), dbgen.SetUserRoleByEmailParams{Email: user.Email, Role: dbgen.UserRoleAdmin}))(t, "make admin")
	return admin
}

func TestAdminService_StatsNeedAnAdmin(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	admins := NewAdminService(q, pool)
	user := createTestUser(t, q)

	_, err := admins.Stats(ctx, user, time.Now())
	require.ErrorIs(t, err, ErrNotAdmin)
	admin := makeAdmin(t, q, user)
	stats := must.OK(admins.Stats(ctx, admin, time.Now()))(t, "Stats")
	assert.GreaterOrEqual(t, stats.Total, int64(1))
	assert.GreaterOrEqual(t, stats.NewWeek, int64(1))
	assert.Len(t, stats.SignupsPerWeek, 52)
	last := stats.SignupsPerWeek[len(stats.SignupsPerWeek)-1]
	assert.GreaterOrEqual(t, last.Signups, int64(1))
}

func TestAdminService_StatsCountGuestsOnTheirOwn(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	admins := NewAdminService(q, pool)
	admin := makeAdmin(t, q, createTestUser(t, q))
	before := must.OK(admins.Stats(ctx, admin, time.Now()))(t, "Stats before")

	_, _, err := NewAuthService(q).CreateGuest(ctx)
	require.NoError(t, err, "CreateGuest")
	after := must.OK(admins.Stats(ctx, admin, time.Now()))(t, "Stats after")

	// A guest is an account like any other, and is counted again by itself.
	assert.Equal(t, before.Total+1, after.Total)
	assert.Equal(t, before.ActiveDay+1, after.ActiveDay)
	assert.Equal(t, before.Guests+1, after.Guests)
	assert.Equal(t, before.GuestsActiveDay+1, after.GuestsActiveDay)
	assert.Equal(t, before.GuestsActiveWeek+1, after.GuestsActiveWeek)
	assert.Equal(t, before.GuestsActiveMonth+1, after.GuestsActiveMonth)
}

func TestAdminService_BanAndResetPassword(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	auth := NewAuthService(q)
	admins := NewAdminService(q, pool)
	admin := makeAdmin(t, q, createTestUser(t, q))

	email := "ada@example.test"
	user, token, err := auth.Register(ctx, email, "adalovelace", "correct horse")
	require.NoError(t, err, "Register")
	must.OK(auth.Authenticate(ctx, token))(t, "Authenticate")

	_, err = admins.SetBanned(ctx, user, admin.ID, true)
	require.ErrorIs(t, err, ErrNotAdmin)
	_, err = admins.SetBanned(ctx, admin, admin.ID, true)
	require.ErrorIs(t, err, ErrForbidden)
	must.OK(admins.SetBanned(ctx, admin, user.ID, true))(t, "SetBanned")
	_, err = auth.Authenticate(ctx, token)
	require.ErrorIs(t, err, ErrUnauthenticated)
	_, _, err = auth.Login(ctx, email, "correct horse")
	require.ErrorIs(t, err, ErrBanned)
	_, _, err = auth.Login(ctx, email, "wrong password")
	require.ErrorIs(t, err, ErrInvalidCredentials)
	must.OK(admins.SetBanned(ctx, admin, user.ID, false))(t, "unban")
	_, _, err = auth.Login(ctx, email, "correct horse")
	require.NoError(t, err, "logging in after the ban was lifted")

	password, err := admins.ResetPassword(ctx, admin, user.ID)
	require.NoError(t, err, "ResetPassword")
	_, _, err = auth.Login(ctx, email, "correct horse")
	require.ErrorIs(t, err, ErrInvalidCredentials)
	_, _, err = auth.Login(ctx, email, password)
	require.NoError(t, err, "the new password")
}
