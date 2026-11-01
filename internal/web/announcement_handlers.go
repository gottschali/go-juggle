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

type announcementBody struct {
	ID        ID      `json:"id"`
	Title     string  `json:"title"`
	Body      string  `json:"body" doc:"Plain text; may be empty when the title says it all"`
	Link      *string `json:"link" doc:"Where Read more goes: a path in the app or an http(s) URL"`
	PublishAt Time    `json:"publishAt"`
	ExpiresAt Time    `json:"expiresAt" nullable:"true"`
}

func toAnnouncementBody(a dbgen.Announcement) announcementBody {
	return announcementBody{
		ID: ID(a.ID), Title: a.Title, Body: a.Body, Link: pgText(a.Link),
		PublishAt: Time(a.PublishAt), ExpiresAt: Time(a.ExpiresAt),
	}
}

type adminAnnouncementBody struct {
	ID         ID      `json:"id"`
	Title      string  `json:"title"`
	Body       string  `json:"body"`
	Link       *string `json:"link"`
	PublishAt  Time    `json:"publishAt"`
	ExpiresAt  Time    `json:"expiresAt" nullable:"true"`
	Author     *string `json:"author" doc:"The admin who wrote it, unless the account is gone"`
	CreatedAt  Time    `json:"createdAt"`
	Dismissals int64   `json:"dismissals" doc:"How many signed-in readers dismissed it"`
}

type announcementCreateBody struct {
	ID        NewID      `json:"id"`
	Title     string     `json:"title" minLength:"1" maxLength:"120"`
	Body      string     `json:"body" maxLength:"2000"`
	Link      *string    `json:"link,omitempty" maxLength:"500" doc:"A path in the app (/changelog) or an http(s) URL"`
	PublishAt *time.Time `json:"publishAt,omitempty" doc:"When it starts showing; now if left out"`
	ExpiresAt *time.Time `json:"expiresAt,omitempty" doc:"When it stops showing; never if left out"`
}

// announcementService is what the announcement routes need of
// service.AnnouncementService.
type announcementService interface {
	Live(ctx context.Context, user dbgen.User, now time.Time) ([]dbgen.Announcement, error)
	Dismiss(ctx context.Context, user dbgen.User, id pgtype.UUID) error
	All(ctx context.Context, admin dbgen.User, limit int32) ([]service.AdminAnnouncementRow, error)
	Create(ctx context.Context, admin dbgen.User, id pgtype.UUID, fields service.AnnouncementFields) (dbgen.Announcement, error)
	Delete(ctx context.Context, admin dbgen.User, id pgtype.UUID) error
}

func registerAnnouncementRoutes(api huma.API, announcements announcementService, auth authenticator) {
	api = tagged(api, "Announcements")

	// Everyone sees the live announcements (optionalAuth): signed in, less
	// the ones they dismissed; a visitor dismisses in the browser.
	huma.Register(api, huma.Operation{
		OperationID: "list-announcements",
		Method:      http.MethodGet,
		Path:        "/announcements",
		Summary:     "List the announcements showing now",
		Middlewares: optionalAuth(auth),
	}, func(ctx context.Context, _ *struct{}) (*output[[]announcementBody], error) {
		user, _ := UserFromContext(ctx)
		return renderAll(toAnnouncementBody)(announcements.Live(ctx, user, time.Now()))
	})

	huma.Register(api, huma.Operation{
		OperationID:   "dismiss-announcement",
		Method:        http.MethodPut,
		Path:          "/announcements/{id}/dismissed",
		Summary:       "Dismiss an announcement on every device",
		Middlewares:   requireAuth(api, auth),
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, input *idPath) (*struct{}, error) {
		return done(announcements.Dismiss(ctx, currentUser(ctx), input.ID.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID: "list-admin-announcements",
		Method:      http.MethodGet,
		Path:        "/admin/announcements",
		Summary:     "List every announcement: scheduled, live and expired",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		Limit int32 `query:"limit" minimum:"1" maximum:"500" default:"100"`
	}) (*output[[]adminAnnouncementBody], error) {
		return renderAll(func(r service.AdminAnnouncementRow) adminAnnouncementBody {
			return adminAnnouncementBody{
				ID: ID(r.ID), Title: r.Title, Body: r.Body, Link: pgText(r.Link),
				PublishAt: Time(r.PublishAt), ExpiresAt: Time(r.ExpiresAt),
				Author: pgText(r.Author), CreatedAt: Time(r.CreatedAt), Dismissals: r.Dismissals,
			}
		})(announcements.All(ctx, currentUser(ctx), input.Limit))
	})

	huma.Register(api, huma.Operation{
		OperationID:   "create-announcement",
		Method:        http.MethodPost,
		Path:          "/admin/announcements",
		Summary:       "Announce something to everyone using the app",
		Middlewares:   requireAuth(api, auth),
		DefaultStatus: http.StatusCreated,
	}, func(ctx context.Context, input *struct {
		Body announcementCreateBody
	}) (*output[announcementBody], error) {
		b := input.Body
		publishAt := time.Now()
		if b.PublishAt != nil {
			publishAt = *b.PublishAt
		}
		return render(toAnnouncementBody)(announcements.Create(ctx, currentUser(ctx), b.ID.UUID(), service.AnnouncementFields{
			Title: b.Title, Body: b.Body, Link: b.Link, PublishAt: publishAt, ExpiresAt: b.ExpiresAt,
		}))
	})

	huma.Register(api, huma.Operation{
		OperationID:   "delete-announcement",
		Method:        http.MethodDelete,
		Path:          "/admin/announcements/{id}",
		Summary:       "Withdraw an announcement",
		Middlewares:   requireAuth(api, auth),
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, input *idPath) (*struct{}, error) {
		return done(announcements.Delete(ctx, currentUser(ctx), input.ID.UUID()))
	})
}
