package web

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/limits"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5/pgtype"
)

// This file is the transport of the Open Juggling Log (doc/watch/contract.md):
// how a watch or another app is paired with an account, fetches the plans sent
// to it and sends what it recorded.

// deviceService is what the device routes need of service.DeviceService.
type deviceService interface {
	StartPairing(ctx context.Context, name string) (service.Pairing, error)
	Waiting(ctx context.Context, userCode string) (string, error)
	Answer(ctx context.Context, user pgtype.UUID, userCode string, allow bool) error
	Token(ctx context.Context, deviceCode string) (service.DeviceToken, error)
	Authenticate(ctx context.Context, token string) (dbgen.User, error)
	List(ctx context.Context, user pgtype.UUID) ([]dbgen.Device, error)
	Remove(ctx context.Context, user, id pgtype.UUID) error
}

// devicePlans is what the device routes need of service.PlanService.
type devicePlans interface {
	WatchDocument(ctx context.Context, owner pgtype.UUID) (service.PlanDocument, error)
}

// invalidRequest is the OAuth error of a request that says too little.
const invalidRequest = "invalid_request"

// discoveryPath tells a recorder that knows nothing but this site's address
// where the routes below are.
const discoveryPath = "/.well-known/juggling.json"

func serveDiscovery(baseURL string) http.HandlerFunc {
	doc, err := json.Marshal(map[string]any{
		"version": 1, "name": "Go Juggle",
		"device_authorization_endpoint": baseURL + apiBase + "/devices/code",
		"token_endpoint":                baseURL + apiBase + "/devices/token",
		"plan_endpoint":                 baseURL + apiBase + "/devices/plan",
		"session_endpoint":              baseURL + apiBase + "/devices/sessions",
	})
	if err != nil {
		panic(err) // strings and a number
	}
	return func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(doc)
	}
}

// plainJSON answers errors as application/json too, rather than huma's
// application/problem+json, which some watches refuse to read.
type plainJSON struct{ innerContext }

type innerContext huma.Context

func (c plainJSON) SetHeader(name, value string) {
	if strings.EqualFold(name, "Content-Type") && strings.HasSuffix(value, "+json") {
		value = "application/json"
	}
	c.innerContext.SetHeader(name, value)
}

func (c plainJSON) WithContext(ctx context.Context) huma.Context {
	return plainJSON{huma.WithContext(c.innerContext, ctx)}
}

func answerPlainJSON(ctx huma.Context, next func(huma.Context)) { next(plainJSON{ctx}) }

// requireDevice is requireAuth for the routes a paired device uses. It takes
// a device's token, which no other route does, and no login session. Only a
// token that is no longer good is a 401: a recorder pairs again on one, which
// it must not do over a database that is down.
func requireDevice(api huma.API, devices deviceService) huma.Middlewares {
	return huma.Middlewares{answerPlainJSON, func(ctx huma.Context, next func(huma.Context)) {
		scheme, token, _ := strings.Cut(strings.TrimSpace(ctx.Header("Authorization")), " ")
		if !strings.EqualFold(scheme, "Bearer") || strings.TrimSpace(token) == "" {
			_ = huma.WriteErr(api, ctx, http.StatusUnauthorized, "a device token is required")
			return
		}
		user, err := devices.Authenticate(ctx.Context(), strings.TrimSpace(token))
		if errors.Is(err, service.ErrUnauthenticated) {
			_ = huma.WriteErr(api, ctx, http.StatusUnauthorized, "this device is not paired")
			return
		}
		if err != nil {
			log.Printf("device: authenticate: %v", err)
			_ = huma.WriteErr(api, ctx, http.StatusInternalServerError, "unexpected error")
			return
		}
		next(huma.WithValue(ctx, userCtxKey, user))
	}}
}

// oauthError is an error as OAuth has it (RFC 6749, 5.2).
type oauthError struct {
	Code        string `json:"error"`
	Description string `json:"error_description,omitempty"`
}

func (e *oauthError) Error() string  { return e.Code }
func (e *oauthError) GetStatus() int { return http.StatusBadRequest }

// oauthForm reads the fields of an OAuth request: a form, as the RFC has it,
// or the same as JSON, which is what some watches can send.
func oauthForm(contentType string, body []byte) (url.Values, error) {
	if strings.HasPrefix(strings.ToLower(contentType), "application/json") {
		fields := map[string]any{}
		if err := json.Unmarshal(body, &fields); err != nil {
			return nil, &oauthError{Code: invalidRequest, Description: "the body is not a JSON object"}
		}
		form := url.Values{}
		for k, v := range fields {
			form.Set(k, fmt.Sprint(v))
		}
		return form, nil
	}
	form, err := url.ParseQuery(string(body))
	if err != nil {
		return nil, &oauthError{Code: invalidRequest, Description: "the body is not a form"}
	}
	return form, nil
}

type oauthInput struct {
	ContentType string `header:"Content-Type"`
	RawBody     []byte `contentType:"application/x-www-form-urlencoded"`
}

// deviceCodeGrant is the grant_type of RFC 8628.
const deviceCodeGrant = "urn:ietf:params:oauth:grant-type:device_code"

type deviceAuthorizationBody struct {
	DeviceCode              string `json:"device_code"`
	UserCode                string `json:"user_code"`
	VerificationURI         string `json:"verification_uri"`
	VerificationURIComplete string `json:"verification_uri_complete"`
	ExpiresIn               int    `json:"expires_in"`
	Interval                int    `json:"interval"`
}

type deviceTokenBody struct {
	AccessToken string `json:"access_token"`
	TokenType   string `json:"token_type"`
	Account     string `json:"account" doc:"Tells the recorder's accounts apart, the same each time it is paired with this one"`
}

type deviceBody struct {
	ID         ID     `json:"id"`
	Name       string `json:"name" doc:"What it called itself; nobody checked it"`
	CreatedAt  Time   `json:"createdAt"`
	LastUsedAt Time   `json:"lastUsedAt" nullable:"true"`
}

func toDeviceBody(d dbgen.Device) deviceBody {
	return deviceBody{ID: ID(d.ID), Name: d.Name, CreatedAt: Time(d.CreatedAt), LastUsedAt: Time(d.LastUsedAt)}
}

type waitingDeviceBody struct {
	Name string `json:"name" doc:"What it calls itself; nobody checked it"`
}

func registerDeviceRoutes(api huma.API, devices deviceService, plans devicePlans, recordings recordingService, auth authenticator, baseURL string) {
	api = tagged(api, "Devices")

	huma.Register(api, huma.Operation{
		OperationID: "start-device-pairing",
		Method:      http.MethodPost,
		Path:        "/devices/code",
		Summary:     "Start pairing a watch or another app (RFC 8628)",
		Description: "Takes a form with a client_id, the name the juggler is shown.",
		Middlewares: append(huma.Middlewares{answerPlainJSON}, networkRateLimit(api, limits.DevicePairing)...),
	}, func(ctx context.Context, input *oauthInput) (*output[deviceAuthorizationBody], error) {
		form, err := oauthForm(input.ContentType, input.RawBody)
		if err != nil {
			return nil, err
		}
		pairing, err := devices.StartPairing(ctx, form.Get("client_id"))
		if errors.Is(err, service.ErrInvalidDeviceName) {
			return nil, &oauthError{Code: invalidRequest, Description: "client_id: " + err.Error()}
		}
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return respond(deviceAuthorizationBody{
			DeviceCode: pairing.DeviceCode, UserCode: pairing.UserCode,
			VerificationURI:         baseURL + "/pair",
			VerificationURIComplete: baseURL + "/pair?user_code=" + pairing.UserCode,
			ExpiresIn:               int(service.PairingTTL / time.Second), Interval: 5,
		}), nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "get-device-token",
		Method:      http.MethodPost,
		Path:        "/devices/token",
		Summary:     "Ask for the token of a device that was allowed (RFC 8628)",
		Description: "Takes a form with the device_code and the grant_type " + deviceCodeGrant + ".",
		Middlewares: append(huma.Middlewares{answerPlainJSON}, networkRateLimit(api, limits.DeviceTokens)...),
	}, func(ctx context.Context, input *oauthInput) (*output[deviceTokenBody], error) {
		form, err := oauthForm(input.ContentType, input.RawBody)
		if err != nil {
			return nil, err
		}
		if form.Get("grant_type") != deviceCodeGrant {
			return nil, &oauthError{Code: "unsupported_grant_type"}
		}
		token, err := devices.Token(ctx, form.Get("device_code"))
		switch {
		case errors.Is(err, service.ErrPairingPending):
			return nil, &oauthError{Code: "authorization_pending"}
		case errors.Is(err, service.ErrPairingRefused):
			return nil, &oauthError{Code: "access_denied"}
		case errors.Is(err, service.ErrPairingExpired):
			return nil, &oauthError{Code: "expired_token"}
		case err != nil:
			return nil, serviceErrStatus(err)
		}
		return respond(deviceTokenBody{AccessToken: token.Token, TokenType: "Bearer", Account: token.UserID.String()}), nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "get-device-plan",
		Method:      http.MethodGet,
		Path:        "/devices/plan",
		Summary:     "Fetch the plans sent to the watch, and recent tricks",
		Middlewares: requireDevice(api, devices),
	}, func(ctx context.Context, _ *struct{}) (*output[service.PlanDocument], error) {
		doc, err := plans.WatchDocument(ctx, deviceUser(ctx))
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return respond(doc), nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "send-device-session",
		Method:      http.MethodPost,
		Path:        "/devices/sessions",
		Summary:     "Send a recorded session, or a piece of one",
		Description: "Takes a session document of the Open Juggling Log. Runs that are there already are skipped, so it can be sent again.",
		Middlewares: requireDevice(api, devices),
	}, func(ctx context.Context, input *struct{ Body json.RawMessage }) (*output[recordingResultBody], error) {
		recording, err := service.ParseRecording(input.Body)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		if len(recording.Runs) > service.MaxUploadedRuns {
			return nil, huma.Error422UnprocessableEntity(fmt.Sprintf("send at most %d runs in one request", service.MaxUploadedRuns))
		}
		return respondRecording(recordings.Import(ctx, deviceUser(ctx), recording))
	})

	// The juggler's side of pairing.
	misses := newIPLimiter(limits.WrongPairingCodes, limits.WrongPairingCodeWindow)
	misses.evict = true
	guess := func(user pgtype.UUID, try func() error) error {
		key := user.String()
		if wait := misses.retryAfter(key); wait > 0 {
			return serviceErrStatus(limits.RateError{
				Action: "wrong pairing codes", Scope: "for this account", Capacity: limits.WrongPairingCodes,
				Window: limits.WrongPairingCodeWindow, RetryAfter: wait,
			})
		}
		err := try()
		if errors.Is(err, service.ErrPairingUnknown) {
			return huma.Error404NotFound(err.Error())
		}
		misses.undo(key)
		if err != nil {
			return serviceErrStatus(err)
		}
		return nil
	}

	huma.Register(api, huma.Operation{
		OperationID: "get-device-pairing",
		Method:      http.MethodGet,
		Path:        "/device-pairings/{code}",
		Summary:     "Say which device is waiting with a code",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		Code string `path:"code" maxLength:"40"`
	}) (*output[waitingDeviceBody], error) {
		var name string
		err := guess(currentUser(ctx).ID, func() (err error) {
			name, err = devices.Waiting(ctx, input.Code)
			return err
		})
		if err != nil {
			return nil, err
		}
		return respond(waitingDeviceBody{Name: name}), nil
	})

	huma.Register(api, huma.Operation{
		OperationID:   "answer-device-pairing",
		Method:        http.MethodPost,
		Path:          "/device-pairings/{code}",
		Summary:       "Allow the device waiting with a code, or refuse it",
		DefaultStatus: http.StatusNoContent,
		Middlewares:   requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		Code string `path:"code" maxLength:"40"`
		Body struct {
			Allow bool `json:"allow"`
		}
	}) (*struct{}, error) {
		user := currentUser(ctx).ID
		return nil, guess(user, func() error { return devices.Answer(ctx, user, input.Code, input.Body.Allow) })
	})

	huma.Register(api, huma.Operation{
		OperationID: "list-devices",
		Method:      http.MethodGet,
		Path:        "/devices",
		Summary:     "List the paired devices",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, _ *struct{}) (*output[[]deviceBody], error) {
		return renderAll(toDeviceBody)(devices.List(ctx, currentUser(ctx).ID))
	})

	huma.Register(api, huma.Operation{
		OperationID: "remove-device",
		Method:      http.MethodDelete,
		Path:        "/devices/{id}",
		Summary:     "Remove a paired device, which signs it out",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*struct{}, error) {
		return done(devices.Remove(ctx, currentUser(ctx).ID, input.ID.UUID()))
	})
}

// deviceUser is the user whose device requireDevice let through.
func deviceUser(ctx context.Context) pgtype.UUID {
	user, ok := UserFromContext(ctx)
	if !ok {
		panic("deviceUser: no user in the context; the route is missing requireDevice")
	}
	return user.ID
}
