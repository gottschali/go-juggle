package web

import (
	"context"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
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

func registerSettingsRoutes(api huma.API, deps Deps, auth *service.AuthService) {
	settings := service.NewSettingsService(deps.Queries)

	huma.Get(api, "/settings", func(ctx context.Context, _ *struct{}) (*struct{ Body settingsBody }, error) {
		user, _ := UserFromContext(ctx)
		s, err := settings.Get(ctx, user.ID)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to load settings", err)
		}
		return &struct{ Body settingsBody }{Body: toSettingsBody(s)}, nil
	}, requireAuth(api, auth))

	huma.Patch(api, "/settings", func(ctx context.Context, input *struct {
		Body struct {
			PracticeReminders *bool   `json:"practiceReminders,omitempty"`
			ColorScheme       *string `json:"colorScheme,omitempty" enum:"auto,light,dark"`
			SnoozeDays        *int32  `json:"snoozeDays,omitempty" minimum:"1" maximum:"365"`
			NewsEmails        *bool   `json:"newsEmails,omitempty"`
			TourCompleted     *bool   `json:"tourCompleted,omitempty"`
		}
	}) (*struct{ Body settingsBody }, error) {
		user, _ := UserFromContext(ctx)
		patch := service.SettingsPatch{
			PracticeReminders: input.Body.PracticeReminders, SnoozeDays: input.Body.SnoozeDays, NewsEmails: input.Body.NewsEmails,
			TourCompleted: input.Body.TourCompleted,
		}
		if input.Body.ColorScheme != nil {
			scheme := dbgen.ColorScheme(*input.Body.ColorScheme)
			patch.ColorScheme = &scheme
		}
		s, err := settings.Update(ctx, user.ID, patch)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to save settings", err)
		}
		return &struct{ Body settingsBody }{Body: toSettingsBody(s)}, nil
	}, requireAuth(api, auth))
}
