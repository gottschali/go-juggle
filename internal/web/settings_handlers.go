package web

import (
	"context"

	"github.com/danielgtaylor/huma/v2"
	"github.com/gottschali/go-juggle/internal/service"
)

type settingsBody struct {
	PracticeReminders bool `json:"practiceReminders" doc:"Remind the user, in the app and on the installed app's icon, on days they haven't practiced yet"`
}

func registerSettingsRoutes(api huma.API, deps Deps, auth *service.AuthService) {
	settings := service.NewSettingsService(deps.Queries)

	huma.Get(api, "/settings", func(ctx context.Context, _ *struct{}) (*struct{ Body settingsBody }, error) {
		user, _ := UserFromContext(ctx)
		s, err := settings.Get(ctx, user.ID)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to load settings", err)
		}
		return &struct{ Body settingsBody }{Body: settingsBody{PracticeReminders: s.PracticeReminders}}, nil
	}, requireAuth(api, auth))

	huma.Patch(api, "/settings", func(ctx context.Context, input *struct {
		Body struct {
			PracticeReminders *bool `json:"practiceReminders,omitempty"`
		}
	}) (*struct{ Body settingsBody }, error) {
		user, _ := UserFromContext(ctx)
		s, err := settings.Update(ctx, user.ID, service.SettingsPatch{PracticeReminders: input.Body.PracticeReminders})
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to save settings", err)
		}
		return &struct{ Body settingsBody }{Body: settingsBody{PracticeReminders: s.PracticeReminders}}, nil
	}, requireAuth(api, auth))
}
