package web

import (
	"context"
	"errors"
	"time"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5/pgtype"
)

type adminStatsBody struct {
	Users       int64            `json:"users" doc:"Accounts, the system account aside"`
	Banned      int64            `json:"banned"`
	ActiveDay   int64            `json:"activeDay" doc:"Accounts that used the app in the last 24 hours"`
	ActiveWeek  int64            `json:"activeWeek" doc:"... in the last 7 days"`
	ActiveMonth int64            `json:"activeMonth" doc:"... in the last 30 days"`
	NewWeek     int64            `json:"newWeek" doc:"Accounts created in the last 7 days"`
	NewsEmails  int64            `json:"newsEmails" doc:"Accounts (not banned) that want emails about news"`
	Signups     []weekSignupBody `json:"signups" nullable:"false" doc:"Sign-ups per week over the last year, oldest first"`
}

type weekSignupBody struct {
	Week    string `json:"week" doc:"The week's Monday, 00:00 UTC"`
	Signups int64  `json:"signups"`
}

type adminUserBody struct {
	ID         string  `json:"id"`
	Email      string  `json:"email"`
	Username   string  `json:"username"`
	IsAdmin    bool    `json:"isAdmin"`
	CreatedAt  string  `json:"createdAt"`
	LastSeenAt *string `json:"lastSeenAt"`
	BannedAt   *string `json:"bannedAt"`
	Tricks     int64   `json:"tricks"`
	Logs       int64   `json:"logs" doc:"Practice logs"`
}

type adminFeedbackBody struct {
	ID         string  `json:"id"`
	Message    string  `json:"message"`
	Email      *string `json:"email" doc:"The address a sender without an account left, if any"`
	Username   *string `json:"username" doc:"The sender's account, if they were signed in"`
	UserEmail  *string `json:"userEmail" doc:"That account's email"`
	Page       string  `json:"page"`
	UserAgent  string  `json:"userAgent"`
	CreatedAt  string  `json:"createdAt"`
	ResolvedAt *string `json:"resolvedAt"`
}

func adminStatus(err error) error {
	if errors.Is(err, service.ErrNotAdmin) {
		return huma.Error403Forbidden("admins only")
	}
	return serviceErrStatus(err)
}

func registerAdminRoutes(api huma.API, deps Deps, auth *service.AuthService) {
	admins := service.NewAdminService(deps.Queries, deps.DB)

	huma.Get(api, "/admin/stats", func(ctx context.Context, _ *struct{}) (*struct{ Body adminStatsBody }, error) {
		user, _ := UserFromContext(ctx)
		stats, err := admins.Stats(ctx, user, time.Now())
		if err != nil {
			return nil, adminStatus(err)
		}
		body := adminStatsBody{
			Users: stats.Total, Banned: stats.Banned, NewWeek: stats.NewWeek, NewsEmails: stats.NewsEmails,
			ActiveDay: stats.ActiveDay, ActiveWeek: stats.ActiveWeek, ActiveMonth: stats.ActiveMonth,
			Signups: make([]weekSignupBody, len(stats.SignupsPerWeek)),
		}
		for i, w := range stats.SignupsPerWeek {
			body.Signups[i] = weekSignupBody{Week: w.Week.Format(time.RFC3339), Signups: w.Signups}
		}
		return &struct{ Body adminStatsBody }{Body: body}, nil
	}, requireAuth(api, auth))

	huma.Get(api, "/admin/users", func(ctx context.Context, input *struct {
		Search string `query:"q" maxLength:"100" doc:"Matches emails and usernames"`
		Limit  int32  `query:"limit" minimum:"1" maximum:"500" default:"200"`
	}) (*struct{ Body []adminUserBody }, error) {
		user, _ := UserFromContext(ctx)
		rows, err := admins.Users(ctx, user, input.Search, input.Limit)
		if err != nil {
			return nil, adminStatus(err)
		}
		body := make([]adminUserBody, len(rows))
		for i, r := range rows {
			body[i] = adminUserBody{
				ID: pgUUID(r.ID), Email: r.Email, Username: r.Username, IsAdmin: r.Role == dbgen.UserRoleAdmin,
				CreatedAt: pgTime(r.CreatedAt), LastSeenAt: pgTimeOptional(r.LastSeenAt), BannedAt: pgTimeOptional(r.BannedAt),
				Tricks: r.Tricks, Logs: r.Logs,
			}
		}
		return &struct{ Body []adminUserBody }{Body: body}, nil
	}, requireAuth(api, auth))

	setBanned := func(banned bool) func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{}, error) {
		return func(ctx context.Context, input *struct {
			ID string `path:"id"`
		}) (*struct{}, error) {
			user, _ := UserFromContext(ctx)
			id, err := parseUUID(input.ID)
			if err != nil {
				return nil, huma.Error422UnprocessableEntity(err.Error())
			}
			if _, err := admins.SetBanned(ctx, user, id, banned); err != nil {
				return nil, adminStatus(err)
			}
			return &struct{}{}, nil
		}
	}
	huma.Put(api, "/admin/users/{id}/ban", setBanned(true), requireAuth(api, auth))
	huma.Delete(api, "/admin/users/{id}/ban", setBanned(false), requireAuth(api, auth))

	huma.Post(api, "/admin/users/{id}/password-reset", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct {
		Body struct {
			Password string `json:"password" doc:"The new password, shown only this once"`
		}
	}, error,
	) {
		user, _ := UserFromContext(ctx)
		var id pgtype.UUID
		var err error
		if id, err = parseUUID(input.ID); err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		password, err := admins.ResetPassword(ctx, user, id)
		if err != nil {
			return nil, adminStatus(err)
		}
		resp := &struct {
			Body struct {
				Password string `json:"password" doc:"The new password, shown only this once"`
			}
		}{}
		resp.Body.Password = password
		return resp, nil
	}, requireAuth(api, auth))

	huma.Get(api, "/admin/feedback", func(ctx context.Context, input *struct {
		Resolved bool  `query:"resolved" doc:"Include the resolved messages too"`
		Limit    int32 `query:"limit" minimum:"1" maximum:"500" default:"200"`
	}) (*struct{ Body []adminFeedbackBody }, error) {
		user, _ := UserFromContext(ctx)
		rows, err := admins.Feedback(ctx, user, input.Resolved, input.Limit)
		if err != nil {
			return nil, adminStatus(err)
		}
		body := make([]adminFeedbackBody, len(rows))
		for i, r := range rows {
			body[i] = adminFeedbackBody{
				ID: pgUUID(r.ID), Message: r.Message, Email: pgText(r.Email), Username: pgText(r.Username),
				UserEmail: pgText(r.UserEmail), Page: r.Page, UserAgent: r.UserAgent,
				CreatedAt: pgTime(r.CreatedAt), ResolvedAt: pgTimeOptional(r.ResolvedAt),
			}
		}
		return &struct{ Body []adminFeedbackBody }{Body: body}, nil
	}, requireAuth(api, auth))

	setResolved := func(resolved bool) func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{}, error) {
		return func(ctx context.Context, input *struct {
			ID string `path:"id"`
		}) (*struct{}, error) {
			user, _ := UserFromContext(ctx)
			id, err := parseUUID(input.ID)
			if err != nil {
				return nil, huma.Error422UnprocessableEntity(err.Error())
			}
			if err := admins.SetFeedbackResolved(ctx, user, id, resolved); err != nil {
				return nil, adminStatus(err)
			}
			return &struct{}{}, nil
		}
	}
	huma.Put(api, "/admin/feedback/{id}/resolved", setResolved(true), requireAuth(api, auth))
	huma.Delete(api, "/admin/feedback/{id}/resolved", setResolved(false), requireAuth(api, auth))
}
