package web

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"image/jpeg"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5/pgtype"
)

// ProfileFields is the content the owner publishes on their juggler profile.
type ProfileFields struct {
	Bio             string   `json:"bio" maxLength:"2000"`
	PictureURL      string   `json:"pictureUrl" maxLength:"65536"`
	CurrentProjects string   `json:"currentProjects" maxLength:"2000"`
	Links           []string `json:"links" maxItems:"10" nullable:"false"`
	Props           []string `json:"props" required:"false" maxItems:"9" uniqueItems:"true" enum:"balls,clubs,rings,diabolo,poi,hoop,bounce,plates,other" doc:"The props the juggler juggles, in their order; left out of a save, they stay as they are"`
}

// ProfilePreferences contains only the fields editable by the profile form.
type ProfilePreferences struct {
	ProfileFields
	SignatureTrickID ID   `json:"signatureTrickId" nullable:"true"`
	ShareMap         bool `json:"shareMap"`
	AutoLocation     bool `json:"autoLocation"`
	ShowBadges       bool `json:"showBadges"`
}

type profileSettingsBody struct {
	ProfilePreferences
	Public bool `json:"public"`
}

func toProfileFields(p dbgen.UserProfile) ProfileFields {
	picture := p.PictureUrl
	if p.PictureMediaID.Valid {
		picture = mediaURL(p.PictureMediaID)
	}
	return ProfileFields{p.Bio, picture, p.CurrentProjects, p.Links, p.Props}
}

var respondProfileSettings = render(func(p dbgen.UserProfile) profileSettingsBody {
	preferences := ProfilePreferences{
		ProfileFields: toProfileFields(p), SignatureTrickID: ID(p.SignatureTrickID),
		ShareMap: p.ShareMap, AutoLocation: p.AutoLocation, ShowBadges: p.ShowBadges,
	}
	return profileSettingsBody{ProfilePreferences: preferences, Public: p.Public}
})

type highlightBody struct {
	Value     float64 `json:"value"`
	TrickID   *ID     `json:"trickId,omitempty"`
	SessionID *ID     `json:"sessionId,omitempty"`
	LogID     *ID     `json:"logId,omitempty"`
}

type propMixBody struct {
	Prop      string `json:"prop"`
	Attempts  int64  `json:"attempts"`
	Qualified int32  `json:"qualified"`
}

type highlightsBody struct {
	LongestRun   *highlightBody `json:"longestRun,omitempty"`
	Period       *highlightBody `json:"period,omitempty"`
	Qualified    *highlightBody `json:"qualified,omitempty"`
	HighestThrow *highlightBody `json:"highestThrow,omitempty"`
	Catches      float64        `json:"catches"`
	Seconds      float64        `json:"seconds"`
	Sessions     int64          `json:"sessions"`
	Days         int64          `json:"days"`
	Props        []propMixBody  `json:"props" nullable:"false"`
}

func toHighlights(s service.ProfileStats, linked bool) highlightsBody {
	ref := func(id pgtype.UUID) *ID {
		if !linked || !id.Valid {
			return nil
		}
		value := ID(id)
		return &value
	}
	h := s.Highlights
	body := highlightsBody{
		Catches: h.Catches, Seconds: h.Seconds, Sessions: h.Sessions, Days: h.Days,
		Props: mapAll(s.Props, func(prop dbgen.PracticePropMixRow) propMixBody {
			return propMixBody{Prop: prop.Prop, Attempts: prop.Attempts, Qualified: prop.Qualified}
		}),
	}
	if v := pgNumeric(h.LongestRun); v != nil {
		body.LongestRun = &highlightBody{*v, ref(h.LongestTrick), ref(h.LongestSession), ref(h.LongestLog)}
	}
	if h.Period > 0 {
		body.Period = &highlightBody{float64(h.Period), ref(h.PeriodTrick), ref(h.PeriodSession), ref(h.PeriodLog)}
	}
	if h.Qualified > 0 {
		body.Qualified = &highlightBody{float64(h.Qualified), ref(h.QualifiedTrick), ref(h.QualifiedSession), ref(h.QualifiedLog)}
	}
	if h.HighestTrick.Valid {
		body.HighestThrow = &highlightBody{Value: float64(h.HighestThrow), TrickID: ref(h.HighestTrick)}
	}
	return body
}

// PointBody is a latitude and longitude pair.
type PointBody struct {
	Latitude  float64 `json:"latitude"`
	Longitude float64 `json:"longitude"`
}

type sessionPointBody struct {
	PointBody
	SessionID ID      `json:"sessionId"`
	StartedAt Time    `json:"startedAt"`
	Note      *string `json:"note,omitempty"`
	MapTag    *string `json:"mapTag,omitempty"`
	LinkURL   *string `json:"linkUrl,omitempty"`
}

type badgeBody struct {
	ID         string    `json:"id"`
	EarnedAt   time.Time `json:"earnedAt"`
	Holders    int64     `json:"holders"`
	Population int64     `json:"population"`
}

// ProfileHighlightsBody contains all-time stats and any enabled badges.
type ProfileHighlightsBody struct {
	BadgeCatalog  []service.BadgeProgress `json:"badgeCatalog,omitempty"`
	BadgesPending bool                    `json:"badgesPending,omitempty"`
	Stats         highlightsBody          `json:"stats"`
	Badges        []badgeBody             `json:"badges" nullable:"false"`
}

type signatureTrickBody struct {
	ID    ID     `json:"id"`
	Label string `json:"label"`
}

type publicProfileBody struct {
	SignatureTrick *signatureTrickBody `json:"signatureTrick,omitempty"`
	ProfileFields
	ProfileHighlightsBody
	Username string      `json:"username"`
	BuiltIn  bool        `json:"builtIn" doc:"Go Juggle's own account, which owns the built-in lists"`
	Map      []PointBody `json:"map" nullable:"false"`
}

type profileResponse[T any] struct {
	CacheControl string `header:"Cache-Control"`
	Body         T
}

func profileResponseOf[T any](body T) *profileResponse[T] {
	return &profileResponse[T]{CacheControl: "no-store", Body: body}
}

func profileHighlights(ctx context.Context, profiles *service.ProfileService, p dbgen.UserProfile, linked bool, registeredAt time.Time) (ProfileHighlightsBody, error) {
	stats, err := profiles.Stats(ctx, p.UserID)
	if err != nil {
		return ProfileHighlightsBody{}, err
	}
	body := ProfileHighlightsBody{Stats: toHighlights(stats, linked), Badges: []badgeBody{}}
	if p.ShowBadges {
		if linked && !registeredAt.IsZero() {
			body.BadgeCatalog, err = profiles.BadgeCatalog(ctx, p.UserID, stats.Highlights, registeredAt)
			if err != nil {
				return ProfileHighlightsBody{}, err
			}
			body.BadgesPending, err = profiles.BadgesPending(ctx, p.UserID)
			if err != nil {
				return ProfileHighlightsBody{}, err
			}
		}
		badges, err := profiles.Badges(ctx, p.UserID)
		if err != nil {
			return ProfileHighlightsBody{}, err
		}
		body.Badges = mapAll(badges, func(b service.Badge) badgeBody {
			return badgeBody{b.ID, b.EarnedAt, b.Holders, b.Population}
		})
	}
	return body, nil
}

func validProfilePicture(raw string) bool {
	if raw == "" {
		return true
	}
	encoded, ok := strings.CutPrefix(raw, "data:image/jpeg;base64,")
	if !ok || len(raw) > 65536 {
		return false
	}
	data, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil {
		return false
	}
	config, err := jpeg.DecodeConfig(bytes.NewReader(data))
	if err != nil || config.Width > 256 || config.Height > 256 {
		return false
	}
	_, err = jpeg.Decode(bytes.NewReader(data))
	return err == nil
}

func validProfileURL(raw string) bool {
	u, err := url.Parse(raw)
	return err == nil && (u.Scheme == "http" || u.Scheme == "https") &&
		u.Hostname() != "" && u.User == nil && !strings.Contains(raw, "\\")
}

func registerProfileRoutes(api huma.API, profiles *service.ProfileService, auth authenticator) {
	api = tagged(api, "Profile")
	huma.Register(api, huma.Operation{
		OperationID: "get-profile-highlights", Method: http.MethodGet, Path: "/stats/highlights",
		Summary: "Get all-time practice highlights and badges", Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, _ *struct{}) (*profileResponse[ProfileHighlightsBody], error) {
		user := currentUser(ctx)
		p, err := profiles.Settings(ctx, user.ID)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		var registeredAt time.Time
		if !user.IsGuest {
			registeredAt = user.CreatedAt.Time
		}
		body, err := profileHighlights(ctx, profiles, p, true, registeredAt)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return profileResponseOf(body), nil
	})
	huma.Register(api, huma.Operation{
		OperationID: "get-badge-announcements", Method: http.MethodGet, Path: "/profile/badges/announcements",
		Summary: "Get new badges to announce", Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, _ *struct{}) (*profileResponse[[]string], error) {
		badges, err := profiles.PendingBadgeAnnouncements(ctx, currentUser(ctx).ID)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return profileResponseOf(badges), nil
	})
	huma.Register(api, huma.Operation{
		OperationID: "claim-badge-announcements", Method: http.MethodPost, Path: "/profile/badges/announcements",
		Summary: "Claim new badges to announce", Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, in *struct {
		Body struct {
			Badges []string `json:"badges" maxItems:"32"`
		}
	}) (*profileResponse[[]string], error) {
		badges, err := profiles.ClaimBadgeAnnouncements(ctx, currentUser(ctx).ID, in.Body.Badges)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return profileResponseOf(badges), nil
	})
	huma.Register(api, huma.Operation{
		OperationID: "get-profile-settings", Method: http.MethodGet, Path: "/profile",
		Summary: "Get your juggler profile settings", Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, _ *struct{}) (*output[profileSettingsBody], error) {
		return respondProfileSettings(profiles.Settings(ctx, currentUser(ctx).ID))
	})
	huma.Register(api, huma.Operation{
		OperationID: "put-profile-settings", Method: http.MethodPut, Path: "/profile",
		Summary: "Update your juggler profile settings", Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, in *struct{ Body ProfilePreferences }) (*output[profileSettingsBody], error) {
		b := in.Body
		user := currentUser(ctx)
		pictureID, uploaded := mediaURLID(b.PictureURL)
		if uploaded {
			b.PictureURL = ""
		}
		if !validProfilePicture(b.PictureURL) {
			return nil, huma.Error422UnprocessableEntity("Choose a profile picture up to 256 by 256 pixels.")
		}
		for _, link := range b.Links {
			if len(link) > 2048 || !validProfileURL(link) {
				return nil, huma.Error422UnprocessableEntity("Enter valid HTTP or HTTPS links.")
			}
		}
		if b.SignatureTrickID.Valid {
			if _, err := profiles.SignatureTrick(ctx, b.SignatureTrickID.UUID()); err != nil {
				if errors.Is(err, service.ErrNotFound) {
					return nil, huma.Error422UnprocessableEntity("Choose a trick that anyone can open.")
				}
				return nil, serviceErrStatus(err)
			}
		}
		profile, err := profiles.Save(ctx, dbgen.PutUserProfileParams{
			UserID: user.ID, Bio: b.Bio, PictureUrl: b.PictureURL, PictureMediaID: pictureID, SignatureTrickID: b.SignatureTrickID.UUID(),
			CurrentProjects: b.CurrentProjects, Links: b.Links, Props: b.Props,
			ShareMap: b.ShareMap, AutoLocation: b.AutoLocation, ShowBadges: b.ShowBadges,
		})
		if errors.Is(err, service.ErrInvalidProfilePicture) {
			return nil, huma.Error422UnprocessableEntity("Choose one of your active profile picture uploads.")
		}
		return respondProfileSettings(profile, err)
	})
	huma.Register(api, huma.Operation{
		OperationID: "put-profile-visibility", Method: http.MethodPut, Path: "/profile/visibility",
		Summary: "Publish or hide your profile", Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, in *struct {
		Body struct {
			Public bool `json:"public"`
		}
	}) (*output[profileSettingsBody], error) {
		user := currentUser(ctx)
		if in.Body.Public && user.IsGuest {
			return nil, huma.Error403Forbidden("Upgrade your guest account to publish your profile.")
		}
		return respondProfileSettings(profiles.SetVisibility(ctx, user.ID, in.Body.Public))
	})
	huma.Register(api, huma.Operation{
		OperationID: "get-public-profile", Method: http.MethodGet, Path: "/profiles/{username}",
		Summary: "Read a public juggler profile",
	}, func(ctx context.Context, in *struct {
		Username string `path:"username" maxLength:"20"`
	}) (*profileResponse[publicProfileBody], error) {
		row, err := profiles.Public(ctx, in.Username)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		p := row.UserProfile
		highlights, err := profileHighlights(ctx, profiles, p, false, time.Time{})
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		body := publicProfileBody{
			ProfileFields: toProfileFields(p), ProfileHighlightsBody: highlights,
			Username: row.Username, BuiltIn: row.IsSystem, Map: []PointBody{},
		}
		if p.SignatureTrickID.Valid {
			trick, err := profiles.SignatureTrick(ctx, p.SignatureTrickID)
			if err != nil && !errors.Is(err, service.ErrNotFound) {
				return nil, serviceErrStatus(err)
			}
			if err == nil {
				label := trick.Name.String
				if label == "" {
					label = trick.Siteswap
				}
				body.SignatureTrick = &signatureTrickBody{ID: ID(trick.ID), Label: label}
			}
		}
		if p.ShareMap {
			points, err := profiles.PublicCoordinates(ctx, p.UserID)
			if err != nil {
				return nil, serviceErrStatus(err)
			}
			body.Map = mapAll(points, func(p dbgen.PublicSessionCoordinatesRow) PointBody {
				return PointBody{p.Latitude, p.Longitude}
			})
		}
		return profileResponseOf(body), nil
	})
	huma.Register(api, huma.Operation{
		OperationID: "get-profile-map", Method: http.MethodGet, Path: "/profile/map",
		Summary: "Get exact positions of your geotagged practice sessions", Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, _ *struct{}) (*profileResponse[[]sessionPointBody], error) {
		points, err := profiles.Coordinates(ctx, currentUser(ctx).ID)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return profileResponseOf(mapAll(points, func(p dbgen.UserSessionCoordinatesRow) sessionPointBody {
			return sessionPointBody{
				PointBody: PointBody{p.Latitude, p.Longitude}, SessionID: ID(p.ID),
				StartedAt: Time(p.StartedAt), Note: pgText(p.Note),
				MapTag: pgText(p.MapTag), LinkURL: pgText(p.LinkUrl),
			}
		})), nil
	})
	huma.Register(api, huma.Operation{
		OperationID: "put-session-coordinates", Method: http.MethodPut, Path: "/practice-sessions/{id}/coordinates",
		Summary: "Set or clear the coordinates of your practice session", Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, in *struct {
		ID   ID `path:"id"`
		Body struct {
			Latitude  *float64 `json:"latitude,omitempty" minimum:"-90" maximum:"90"`
			Longitude *float64 `json:"longitude,omitempty" minimum:"-180" maximum:"180"`
			Automatic bool     `json:"automatic,omitempty"`
		}
	}) (*output[practiceSessionBody], error) {
		lat, lon := in.Body.Latitude, in.Body.Longitude
		if (lat == nil) != (lon == nil) || (in.Body.Automatic && lat == nil) {
			return nil, huma.Error422UnprocessableEntity("Provide both latitude and longitude.")
		}
		return respondSession(profiles.SetCoordinates(ctx, currentUser(ctx).ID, in.ID.UUID(), lat, lon, in.Body.Automatic))
	})
}
