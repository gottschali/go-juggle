package service

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// ErrNotAdmin is returned for an admin action by someone who isn't one.
var ErrNotAdmin = errors.New("admin: not an admin")

// AdminService backs the admin panel: statistics about the accounts, and
// actions on them. Every method checks that the acting user is an admin.
type AdminService struct {
	q  *dbgen.Queries
	db TxBeginner
}

// NewAdminService constructs an AdminService.
func NewAdminService(q *dbgen.Queries, db TxBeginner) *AdminService {
	return &AdminService{q: q, db: db}
}

// IsAdmin reports whether user may use the admin panel.
func IsAdmin(user dbgen.User) bool {
	return user.Role == dbgen.UserRoleAdmin && !user.BannedAt.Valid
}

// WeekCount is how many accounts were created in the week starting Week.
type WeekCount struct {
	Week    time.Time
	Signups int64
}

// AdminStats summarises the accounts, the system account aside.
type AdminStats struct {
	dbgen.AdminUserCountsRow
	// SignupsPerWeek covers the last year, oldest first, one entry per
	// week (zero for weeks without sign-ups).
	SignupsPerWeek []WeekCount
}

// Stats returns the account statistics.
func (s *AdminService) Stats(ctx context.Context, admin dbgen.User, now time.Time) (AdminStats, error) {
	if !IsAdmin(admin) {
		return AdminStats{}, ErrNotAdmin
	}
	counts, err := s.q.AdminUserCounts(ctx)
	if err != nil {
		return AdminStats{}, fmt.Errorf("admin: counts: %w", err)
	}
	first := weekStart(now.AddDate(0, 0, -7*51))
	rows, err := s.q.AdminSignupsPerWeek(ctx, requiredTimestamptz(first))
	if err != nil {
		return AdminStats{}, fmt.Errorf("admin: signups: %w", err)
	}
	return AdminStats{AdminUserCountsRow: counts, SignupsPerWeek: fillWeeks(first, weekStart(now), rows)}, nil
}

// weekStart is the Monday 00:00 UTC starting t's week, as Postgres'
// date_trunc('week', ...) counts them (the database runs in UTC).
func weekStart(t time.Time) time.Time {
	t = t.UTC()
	day := time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC)
	return day.AddDate(0, 0, -((int(day.Weekday()) + 6) % 7))
}

// fillWeeks lays rows (weeks with sign-ups) out over every week from
// first to last, zero where a week has none.
func fillWeeks(first, last time.Time, rows []dbgen.AdminSignupsPerWeekRow) []WeekCount {
	byWeek := make(map[time.Time]int64, len(rows))
	for _, r := range rows {
		byWeek[r.Week.Time.UTC()] = r.Signups
	}
	var weeks []WeekCount
	for w := first; !w.After(last); w = w.AddDate(0, 0, 7) {
		weeks = append(weeks, WeekCount{Week: w, Signups: byWeek[w]})
	}
	return weeks
}

// AdminUserRow is one account in the admin panel's list.
type AdminUserRow = dbgen.AdminListUsersRow

// Users lists accounts, newest first, optionally filtered by a search on
// email or username.
func (s *AdminService) Users(ctx context.Context, admin dbgen.User, search string, limit int32) ([]AdminUserRow, error) {
	if !IsAdmin(admin) {
		return nil, ErrNotAdmin
	}
	rows, err := s.q.AdminListUsers(ctx, dbgen.AdminListUsersParams{Search: search, RowLimit: limit})
	if err != nil {
		return nil, fmt.Errorf("admin: list users: %w", err)
	}
	return rows, nil
}

// SetBanned bans or unbans an account. A ban logs it out everywhere and
// keeps it from logging in again; its data stays, so it can be lifted.
// Admins can't ban themselves (or the system account).
func (s *AdminService) SetBanned(ctx context.Context, admin dbgen.User, id pgtype.UUID, banned bool) (dbgen.User, error) {
	if !IsAdmin(admin) {
		return dbgen.User{}, ErrNotAdmin
	}
	if id == admin.ID {
		return dbgen.User{}, fmt.Errorf("%w: you can't ban yourself", ErrForbidden)
	}
	var user dbgen.User
	err := inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		var at pgtype.Timestamptz
		if banned {
			at = requiredTimestamptz(time.Now())
		}
		var err error
		user, err = q.SetUserBanned(ctx, dbgen.SetUserBannedParams{ID: id, BannedAt: at})
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("admin: ban: %w", err)
		}
		if banned {
			if err := q.DeleteUserSessions(ctx, id); err != nil {
				return fmt.Errorf("admin: end sessions: %w", err)
			}
		}
		return nil
	})
	return user, err
}

// ResetPassword gives an account a new random password, returned once for
// the admin to pass on, and logs it out everywhere. There's no email
// sending yet, so this is how someone who forgot their password gets back
// in.
func (s *AdminService) ResetPassword(ctx context.Context, admin dbgen.User, id pgtype.UUID) (string, error) {
	if !IsAdmin(admin) {
		return "", ErrNotAdmin
	}
	user, err := s.q.GetUserByID(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && user.IsSystem) {
		return "", ErrNotFound
	}
	if err != nil {
		return "", fmt.Errorf("admin: get user: %w", err)
	}
	password := rand.Text()[:16]
	hash, err := HashPassword(password)
	if err != nil {
		return "", err
	}
	err = inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		if err := q.SetUserPassword(ctx, dbgen.SetUserPasswordParams{ID: id, PasswordHash: pgtype.Text{String: hash, Valid: true}}); err != nil {
			return fmt.Errorf("admin: set password: %w", err)
		}
		if err := q.DeleteUserSessions(ctx, id); err != nil {
			return fmt.Errorf("admin: end sessions: %w", err)
		}
		return removeDevices(ctx, q, id)
	})
	if err != nil {
		return "", err
	}
	return password, nil
}

// AdminFeedbackRow is one message in the admin panel's feedback list.
type AdminFeedbackRow = dbgen.AdminListFeedbackRow

// Feedback lists what people sent (FeedbackService.Submit), newest first:
// the open messages, and the resolved ones too if includeResolved.
func (s *AdminService) Feedback(ctx context.Context, admin dbgen.User, includeResolved bool, limit int32) ([]AdminFeedbackRow, error) {
	if !IsAdmin(admin) {
		return nil, ErrNotAdmin
	}
	rows, err := s.q.AdminListFeedback(ctx, dbgen.AdminListFeedbackParams{IncludeResolved: includeResolved, RowLimit: limit})
	if err != nil {
		return nil, fmt.Errorf("admin: list feedback: %w", err)
	}
	return rows, nil
}

// SetFeedbackResolved marks a message handled, or open again.
func (s *AdminService) SetFeedbackResolved(ctx context.Context, admin dbgen.User, id pgtype.UUID, resolved bool) error {
	if !IsAdmin(admin) {
		return ErrNotAdmin
	}
	var at pgtype.Timestamptz
	if resolved {
		at = requiredTimestamptz(time.Now())
	}
	n, err := s.q.SetFeedbackResolved(ctx, dbgen.SetFeedbackResolvedParams{ID: id, ResolvedAt: at})
	if err != nil {
		return fmt.Errorf("admin: resolve feedback: %w", err)
	}
	if n == 0 {
		return ErrNotFound
	}
	return nil
}
