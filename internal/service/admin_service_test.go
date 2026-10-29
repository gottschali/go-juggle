package service

import (
	"context"
	"errors"
	"testing"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5/pgtype"
)

func TestWeekStartAndFillWeeks(t *testing.T) {
	// 2026-10-07 is a Wednesday; its week starts Monday the 5th.
	wed := time.Date(2026, 10, 7, 15, 0, 0, 0, time.UTC)
	if got, want := weekStart(wed), time.Date(2026, 10, 5, 0, 0, 0, 0, time.UTC); !got.Equal(want) {
		t.Errorf("weekStart(%v) = %v, want %v", wed, got, want)
	}
	if got := weekStart(time.Date(2026, 10, 11, 23, 0, 0, 0, time.UTC)); got.Day() != 5 {
		t.Errorf("a Sunday belongs to the week before: got %v", got)
	}
	first := time.Date(2026, 9, 21, 0, 0, 0, 0, time.UTC)
	weeks := fillWeeks(first, time.Date(2026, 10, 5, 0, 0, 0, 0, time.UTC), []dbgen.AdminSignupsPerWeekRow{
		{Week: pgtype.Timestamptz{Time: time.Date(2026, 9, 28, 0, 0, 0, 0, time.UTC), Valid: true}, Signups: 4},
	})
	if len(weeks) != 3 || weeks[0].Signups != 0 || weeks[1].Signups != 4 || weeks[2].Signups != 0 {
		t.Errorf("fillWeeks = %+v, want 0, 4, 0", weeks)
	}
}

func makeAdmin(t *testing.T, q *dbgen.Queries, user dbgen.User) dbgen.User {
	t.Helper()
	admin, err := q.SetUserRoleByEmail(context.Background(), dbgen.SetUserRoleByEmailParams{Email: user.Email, Role: dbgen.UserRoleAdmin})
	if err != nil {
		t.Fatalf("make admin: %v", err)
	}
	return admin
}

func TestAdminService_StatsNeedAnAdmin(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	admins := NewAdminService(q, pool)
	user := createTestUser(t, q)

	if _, err := admins.Stats(ctx, user, time.Now()); !errors.Is(err, ErrNotAdmin) {
		t.Fatalf("Stats by a non-admin: err = %v, want ErrNotAdmin", err)
	}
	admin := makeAdmin(t, q, user)
	stats, err := admins.Stats(ctx, admin, time.Now())
	if err != nil {
		t.Fatalf("Stats: %v", err)
	}
	if stats.Total < 1 || stats.NewWeek < 1 || len(stats.SignupsPerWeek) != 52 {
		t.Errorf("stats = %+v, want this user counted and 52 weeks", stats.AdminUserCountsRow)
	}
	last := stats.SignupsPerWeek[len(stats.SignupsPerWeek)-1]
	if last.Signups < 1 {
		t.Errorf("this week's sign-ups = %d, want at least this test's user", last.Signups)
	}
}

func TestAdminService_BanAndResetPassword(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	auth := NewAuthService(q)
	admins := NewAdminService(q, pool)
	admin := makeAdmin(t, q, createTestUser(t, q))

	email := "ada@example.test"
	user, token, err := auth.Register(ctx, email, "adalovelace", "correct horse")
	if err != nil {
		t.Fatalf("Register: %v", err)
	}
	if _, err := auth.Authenticate(ctx, token); err != nil {
		t.Fatalf("Authenticate: %v", err)
	}

	if _, err := admins.SetBanned(ctx, user, admin.ID, true); !errors.Is(err, ErrNotAdmin) {
		t.Errorf("a non-admin banning: err = %v, want ErrNotAdmin", err)
	}
	if _, err := admins.SetBanned(ctx, admin, admin.ID, true); !errors.Is(err, ErrForbidden) {
		t.Errorf("an admin banning themselves: err = %v, want ErrForbidden", err)
	}
	if _, err := admins.SetBanned(ctx, admin, user.ID, true); err != nil {
		t.Fatalf("SetBanned: %v", err)
	}
	if _, err := auth.Authenticate(ctx, token); !errors.Is(err, ErrUnauthenticated) {
		t.Errorf("a banned user's session: err = %v, want ErrUnauthenticated", err)
	}
	if _, _, err := auth.Login(ctx, email, "correct horse"); !errors.Is(err, ErrBanned) {
		t.Errorf("a banned user logging in: err = %v, want ErrBanned", err)
	}
	if _, _, err := auth.Login(ctx, email, "wrong password"); !errors.Is(err, ErrInvalidCredentials) {
		t.Errorf("a wrong password for a banned user: err = %v, want ErrInvalidCredentials", err)
	}
	if _, err := admins.SetBanned(ctx, admin, user.ID, false); err != nil {
		t.Fatalf("unban: %v", err)
	}
	if _, _, err := auth.Login(ctx, email, "correct horse"); err != nil {
		t.Errorf("logging in after the ban was lifted: %v", err)
	}

	password, err := admins.ResetPassword(ctx, admin, user.ID)
	if err != nil {
		t.Fatalf("ResetPassword: %v", err)
	}
	if _, _, err := auth.Login(ctx, email, "correct horse"); !errors.Is(err, ErrInvalidCredentials) {
		t.Errorf("the old password after a reset: err = %v, want ErrInvalidCredentials", err)
	}
	if _, _, err := auth.Login(ctx, email, password); err != nil {
		t.Errorf("the new password: %v", err)
	}
}
