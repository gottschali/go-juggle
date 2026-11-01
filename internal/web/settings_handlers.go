package web

import (
	"context"
	"net/http"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5/pgtype"
)

type settingsBody struct {
	PracticeReminders bool   `json:"practiceReminders" doc:"Remind the user, in the app and on the installed app's icon, on days they haven't practiced yet"`
	ColorScheme       string `json:"colorScheme" enum:"auto,light,dark" doc:"Light or dark mode, or auto to follow the system"`
	SnoozeDays        int32  `json:"snoozeDays" doc:"How many days snoozing a practice suggestion hides it"`
	NewsEmails        bool   `json:"newsEmails" doc:"Email the user about news such as new features; never shared with third parties"`
	TourCompleted     bool   `json:"tourCompleted" doc:"Whether the user finished or dismissed the guided tour of the app; false shows it"`
}

func toSettingsBody(s service.Settings) settingsBody {
	return settingsBody{
		PracticeReminders: s.PracticeReminders, ColorScheme: string(s.ColorScheme), SnoozeDays: s.SnoozeDays, NewsEmails: s.NewsEmails,
		TourCompleted: s.TourCompleted,
	}
}

var respondSettings = render(toSettingsBody)

// settingsService is what the settings routes need of
// service.SettingsService.
type settingsService interface {
	Get(ctx context.Context, user pgtype.UUID) (service.Settings, error)
	Update(ctx context.Context, user pgtype.UUID, p service.SettingsPatch) (service.Settings, error)
}

func registerSettingsRoutes(api huma.API, settings settingsService, auth authenticator) {
	api = tagged(api, "Settings")

	huma.Register(api, huma.Operation{
		OperationID: "get-settings",
		Method:      http.MethodGet,
		Path:        "/settings",
		Summary:     "Get the user's settings",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, _ *struct{}) (*output[settingsBody], error) {
		return respondSettings(settings.Get(ctx, currentUser(ctx).ID))
	})

	huma.Register(api, huma.Operation{
		OperationID: "update-settings",
		Method:      http.MethodPatch,
		Path:        "/settings",
		Summary:     "Change the user's settings",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		Body struct {
			PracticeReminders *bool   `json:"practiceReminders,omitempty"`
			ColorScheme       *string `json:"colorScheme,omitempty" enum:"auto,light,dark"`
			SnoozeDays        *int32  `json:"snoozeDays,omitempty" minimum:"1" maximum:"365"`
			NewsEmails        *bool   `json:"newsEmails,omitempty"`
			TourCompleted     *bool   `json:"tourCompleted,omitempty"`
		}
	}) (*output[settingsBody], error) {
		patch := service.SettingsPatch{
			PracticeReminders: input.Body.PracticeReminders, SnoozeDays: input.Body.SnoozeDays, NewsEmails: input.Body.NewsEmails,
			TourCompleted: input.Body.TourCompleted,
		}
		if input.Body.ColorScheme != nil {
			scheme := dbgen.ColorScheme(*input.Body.ColorScheme)
			patch.ColorScheme = &scheme
		}
		return respondSettings(settings.Update(ctx, currentUser(ctx).ID, patch))
	})
}
