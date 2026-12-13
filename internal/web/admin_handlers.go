package web

import (
	"context"
	"net/http"
	"time"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5/pgtype"
)

type adminStatsBody struct {
	Users             int64            `json:"users" doc:"Accounts, the system account aside"`
	Banned            int64            `json:"banned"`
	ActiveDay         int64            `json:"activeDay" doc:"Accounts that used the app in the last 24 hours"`
	ActiveWeek        int64            `json:"activeWeek" doc:"... in the last 7 days"`
	ActiveMonth       int64            `json:"activeMonth" doc:"... in the last 30 days"`
	Guests            int64            `json:"guests" doc:"Guest accounts (no email yet), counted among the accounts too"`
	GuestsActiveDay   int64            `json:"guestsActiveDay" doc:"Guests among those active in the last 24 hours"`
	GuestsActiveWeek  int64            `json:"guestsActiveWeek" doc:"... in the last 7 days"`
	GuestsActiveMonth int64            `json:"guestsActiveMonth" doc:"... in the last 30 days"`
	NewWeek           int64            `json:"newWeek" doc:"Accounts created in the last 7 days"`
	NewsEmails        int64            `json:"newsEmails" doc:"Accounts (not banned) that want emails about news"`
	Signups           []weekSignupBody `json:"signups" nullable:"false" doc:"Sign-ups per week over the last year, oldest first"`
}

type weekSignupBody struct {
	Week    Time  `json:"week" doc:"The week's Monday, 00:00 UTC"`
	Signups int64 `json:"signups"`
}

type adminUserBody struct {
	ID         ID     `json:"id"`
	Email      string `json:"email"`
	Username   string `json:"username"`
	IsAdmin    bool   `json:"isAdmin"`
	CreatedAt  Time   `json:"createdAt"`
	LastSeenAt Time   `json:"lastSeenAt" nullable:"true"`
	BannedAt   Time   `json:"bannedAt" nullable:"true"`
	Tricks     int64  `json:"tricks"`
	Logs       int64  `json:"logs" doc:"Practice logs"`
}

type adminFeedbackBody struct {
	TrickID    *ID     `json:"trickId,omitempty" doc:"The trick this feedback is about"`
	ID         ID      `json:"id"`
	Message    string  `json:"message"`
	Email      *string `json:"email" doc:"The address a sender without an account left, if any"`
	Username   *string `json:"username" doc:"The sender's account, if they were signed in"`
	UserEmail  *string `json:"userEmail" doc:"That account's email"`
	Page       string  `json:"page"`
	UserAgent  string  `json:"userAgent"`
	CreatedAt  Time    `json:"createdAt"`
	ResolvedAt Time    `json:"resolvedAt" nullable:"true"`
}

// passwordBody is a password the server just set.
type passwordBody struct {
	Password string `json:"password" doc:"The new password, shown only this once"`
}

// adminService is what the admin routes need of service.AdminService.
type adminService interface {
	Stats(ctx context.Context, admin dbgen.User, now time.Time) (service.AdminStats, error)
	Users(ctx context.Context, admin dbgen.User, search string, limit int32) ([]service.AdminUserRow, error)
	SetBanned(ctx context.Context, admin dbgen.User, id pgtype.UUID, banned bool) (dbgen.User, error)
	ResetPassword(ctx context.Context, admin dbgen.User, id pgtype.UUID) (string, error)
	Feedback(ctx context.Context, admin dbgen.User, includeResolved bool, limit int32) ([]service.AdminFeedbackRow, error)
	SetFeedbackResolved(ctx context.Context, admin dbgen.User, id pgtype.UUID, resolved bool) error
}

func registerAdminRoutes(api huma.API, admins adminService, auth authenticator) {
	api = tagged(api, "Admin")

	huma.Register(api, huma.Operation{
		OperationID: "get-admin-stats",
		Method:      http.MethodGet,
		Path:        "/admin/stats",
		Summary:     "Get the numbers on accounts and activity",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, _ *struct{}) (*output[adminStatsBody], error) {
		return render(func(stats service.AdminStats) adminStatsBody {
			return adminStatsBody{
				Users: stats.Total, Banned: stats.Banned, NewWeek: stats.NewWeek, NewsEmails: stats.NewsEmails,
				ActiveDay: stats.ActiveDay, ActiveWeek: stats.ActiveWeek, ActiveMonth: stats.ActiveMonth,
				Guests: stats.Guests, GuestsActiveDay: stats.GuestsActiveDay,
				GuestsActiveWeek: stats.GuestsActiveWeek, GuestsActiveMonth: stats.GuestsActiveMonth,
				Signups: mapAll(stats.SignupsPerWeek, func(w service.WeekCount) weekSignupBody {
					return weekSignupBody{Week: timeOf(w.Week), Signups: w.Signups}
				}),
			}
		})(admins.Stats(ctx, currentUser(ctx), time.Now()))
	})

	huma.Register(api, huma.Operation{
		OperationID: "list-admin-users",
		Method:      http.MethodGet,
		Path:        "/admin/users",
		Summary:     "Search the accounts",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		Search string `query:"q" maxLength:"100" doc:"Matches emails and usernames"`
		Limit  int32  `query:"limit" minimum:"1" maximum:"500" default:"200"`
	}) (*output[[]adminUserBody], error) {
		return renderAll(func(r service.AdminUserRow) adminUserBody {
			return adminUserBody{
				ID: ID(r.ID), Email: r.Email.String, Username: r.Username, IsAdmin: r.Role == dbgen.UserRoleAdmin,
				CreatedAt: Time(r.CreatedAt), LastSeenAt: Time(r.LastSeenAt), BannedAt: Time(r.BannedAt),
				Tricks: r.Tricks, Logs: r.Logs,
			}
		})(admins.Users(ctx, currentUser(ctx), input.Search, input.Limit))
	})

	for _, ban := range []struct {
		id, summary string
		method      string
		banned      bool
	}{
		{"ban-user", "Ban an account", http.MethodPut, true},
		{"unban-user", "Lift an account's ban", http.MethodDelete, false},
	} {
		huma.Register(api, huma.Operation{
			OperationID: ban.id,
			Method:      ban.method,
			Path:        "/admin/users/{id}/ban",
			Summary:     ban.summary,
			Middlewares: requireAuth(api, auth),
		}, func(ctx context.Context, input *idPath) (*struct{}, error) {
			_, err := admins.SetBanned(ctx, currentUser(ctx), input.ID.UUID(), ban.banned)
			return done(err)
		})
	}

	huma.Register(api, huma.Operation{
		OperationID: "reset-user-password",
		Method:      http.MethodPost,
		Path:        "/admin/users/{id}/password-reset",
		Summary:     "Give an account a new password",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*output[passwordBody], error) {
		return render(func(password string) passwordBody {
			return passwordBody{Password: password}
		})(admins.ResetPassword(ctx, currentUser(ctx), input.ID.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID: "list-admin-feedback",
		Method:      http.MethodGet,
		Path:        "/admin/feedback",
		Summary:     "List the feedback sent in",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		Resolved bool  `query:"resolved" doc:"Include the resolved messages too"`
		Limit    int32 `query:"limit" minimum:"1" maximum:"500" default:"200"`
	}) (*output[[]adminFeedbackBody], error) {
		return renderAll(func(r service.AdminFeedbackRow) adminFeedbackBody {
			var trickID *ID
			if r.TrickID.Valid {
				trickID = new(ID(r.TrickID))
			}
			return adminFeedbackBody{
				TrickID: trickID, ID: ID(r.ID), Message: r.Message, Email: pgText(r.Email), Username: pgText(r.Username),
				UserEmail: pgText(r.UserEmail), Page: r.Page, UserAgent: r.UserAgent,
				CreatedAt: Time(r.CreatedAt), ResolvedAt: Time(r.ResolvedAt),
			}
		})(admins.Feedback(ctx, currentUser(ctx), input.Resolved, input.Limit))
	})

	for _, resolve := range []struct {
		id, summary string
		method      string
		resolved    bool
	}{
		{"resolve-feedback", "Mark feedback resolved", http.MethodPut, true},
		{"reopen-feedback", "Mark feedback unresolved", http.MethodDelete, false},
	} {
		huma.Register(api, huma.Operation{
			OperationID: resolve.id,
			Method:      resolve.method,
			Path:        "/admin/feedback/{id}/resolved",
			Summary:     resolve.summary,
			Middlewares: requireAuth(api, auth),
		}, func(ctx context.Context, input *idPath) (*struct{}, error) {
			return done(admins.SetFeedbackResolved(ctx, currentUser(ctx), input.ID.UUID(), resolve.resolved))
		})
	}
}
