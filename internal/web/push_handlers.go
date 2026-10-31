package web

import (
	"context"
	"net/http"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/gottschali/go-juggle/internal/webpush"
)

type pushKeyBody struct {
	PublicKey *string `json:"publicKey" doc:"The VAPID key to subscribe with (applicationServerKey), base64url; null when this server cannot push"`
}

type pushSubscriptionBody struct {
	ID       NewID  `json:"id"`
	Endpoint string `json:"endpoint" maxLength:"2048" doc:"The browser's push service URL, from PushSubscription.toJSON()"`
	Keys     struct {
		P256dh string `json:"p256dh" maxLength:"200"`
		Auth   string `json:"auth" maxLength:"100"`
	} `json:"keys"`
}

type pushTestBody struct {
	Sent int `json:"sent" doc:"How many of the user's browsers the push service took the test for"`
}

func registerPushRoutes(api huma.API, deps Deps, auth authenticator) {
	api = tagged(api, "Push")
	push := service.NewPushService(deps.Queries, deps.VAPID, &http.Client{Timeout: 10 * time.Second})

	huma.Register(api, huma.Operation{
		OperationID: "get-push-key",
		Method:      http.MethodGet,
		Path:        "/push/key",
		Summary:     "Get the key browsers subscribe to push with",
	}, func(_ context.Context, _ *struct{}) (*output[pushKeyBody], error) {
		var body pushKeyBody
		if key := push.PublicKey(); key != "" {
			body.PublicKey = &key
		}
		return respond(body), nil
	})

	huma.Register(api, huma.Operation{
		OperationID:   "put-push-subscription",
		Method:        http.MethodPut,
		Path:          "/push/subscriptions",
		Summary:       "Push notifications to this browser, or renew its subscription",
		Middlewares:   requireAuth(api, auth),
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, input *struct{ Body pushSubscriptionBody }) (*struct{}, error) {
		b := input.Body
		return done(push.Subscribe(ctx, currentUser(ctx), b.ID.UUID(), webpush.Subscription{
			Endpoint: b.Endpoint, P256dh: b.Keys.P256dh, Auth: b.Keys.Auth,
		}))
	})

	huma.Register(api, huma.Operation{
		OperationID:   "delete-push-subscription",
		Method:        http.MethodDelete,
		Path:          "/push/subscriptions",
		Summary:       "Stop pushing notifications to a browser",
		Middlewares:   requireAuth(api, auth),
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, input *struct {
		Endpoint string `query:"endpoint" required:"true" maxLength:"2048"`
	}) (*struct{}, error) {
		return done(push.Unsubscribe(ctx, currentUser(ctx), input.Endpoint))
	})

	huma.Register(api, huma.Operation{
		OperationID: "send-test-push",
		Method:      http.MethodPost,
		Path:        "/push/test",
		Summary:     "Push a test notification to the user's browsers",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, _ *struct{}) (*output[pushTestBody], error) {
		return render(func(n int) pushTestBody { return pushTestBody{Sent: n} })(push.SendTest(ctx, currentUser(ctx)))
	})
}
