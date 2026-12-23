package web

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/limits"
	"github.com/gottschali/go-juggle/internal/service"
)

// webauthnJSON is a WebAuthn structure passed through as it is: the options
// the browser's PublicKeyCredential.parseCreationOptionsFromJSON or
// parseRequestOptionsFromJSON reads, and the answer its toJSON() writes.
// go-webauthn reads and writes them; the API only carries them.
type webauthnJSON json.RawMessage

func (w webauthnJSON) MarshalJSON() ([]byte, error) {
	if len(w) == 0 {
		return []byte("null"), nil
	}
	return w, nil
}

func (w *webauthnJSON) UnmarshalJSON(b []byte) error {
	*w = append((*w)[:0], b...)
	return nil
}

func (webauthnJSON) Schema(huma.Registry) *huma.Schema {
	return &huma.Schema{Type: huma.TypeObject, AdditionalProperties: true}
}

// ceremonyBody is a passkey ceremony for the browser to answer.
type ceremonyBody struct {
	Ceremony ID           `json:"ceremony" doc:"The ceremony to answer, within 10 minutes"`
	Options  webauthnJSON `json:"options" nullable:"false" doc:"WebAuthn options in their JSON form, for PublicKeyCredential.parseCreationOptionsFromJSON (adding a passkey) or parseRequestOptionsFromJSON (signing in)"`
}

// ceremonyOrigin is the request's Origin header: the browser's address,
// which a ceremony is bound to.
type ceremonyOrigin struct {
	Origin string `header:"Origin" doc:"The page's origin, which the browser sends; passkeys work on the public address and on localhost"`
}

// answerBody is a browser's answer to a ceremony.
type answerBody struct {
	Ceremony   ID           `json:"ceremony" doc:"The ceremony answered"`
	Credential webauthnJSON `json:"credential" doc:"The PublicKeyCredential's toJSON()"`
}

type passkeyBody struct {
	ID         ID     `json:"id" doc:"Passkey id"`
	Name       string `json:"name" doc:"What the user calls it; starts as its provider's name"`
	CreatedAt  Time   `json:"createdAt" doc:"When it was added"`
	LastUsedAt *Time  `json:"lastUsedAt,omitempty" doc:"When it last signed in"`
	// For the browser's signals to the password manager.
	CredentialID string `json:"credentialId" doc:"The credential id, base64url, for the WebAuthn signal API"`
}

func toPasskeyBody(p dbgen.Passkey) passkeyBody {
	body := passkeyBody{
		ID: ID(p.ID), Name: p.Name, CreatedAt: Time(p.CreatedAt),
		CredentialID: base64.RawURLEncoding.EncodeToString(p.CredentialID),
	}
	if p.LastUsedAt.Valid {
		body.LastUsedAt = new(Time(p.LastUsedAt))
	}
	return body
}

type passkeyListBody struct {
	RPID     string        `json:"rpId" doc:"The relying party the passkeys belong to, for the WebAuthn signal API"`
	UserID   string        `json:"userId" doc:"The account's user handle, base64url, for the WebAuthn signal API"`
	Passkeys []passkeyBody `json:"passkeys" nullable:"false" doc:"The account's passkeys, oldest first"`
}

// passkeyErr is the status of a failed passkey request.
func passkeyErr(err error) error {
	switch {
	case errors.Is(err, service.ErrPasskeyUnknown):
		// A 404, so the browser can tell the password manager (signalUnknownCredential).
		return huma.Error404NotFound(err.Error())
	case errors.Is(err, service.ErrPasskeyFailed), errors.Is(err, service.ErrPasskeyOrigin):
		return huma.Error400BadRequest(err.Error())
	case errors.Is(err, service.ErrLastSignIn):
		return huma.Error409Conflict(err.Error())
	case errors.Is(err, service.ErrInvalidPasskeyName):
		return huma.Error422UnprocessableEntity(err.Error())
	case errors.Is(err, service.ErrBanned):
		return loginErr(err)
	case errors.Is(err, service.ErrNotGuest), errors.Is(err, service.ErrEmailTaken), errors.Is(err, service.ErrUsernameTaken),
		errors.Is(err, service.ErrInvalidUsername), errors.Is(err, service.ErrReservedUsername):
		return accountErr(err, "")
	}
	return serviceErrStatus(err)
}

func ceremonyResponse(c service.Ceremony, err error) (*output[ceremonyBody], error) {
	if err != nil {
		return nil, passkeyErr(err)
	}
	return respond(ceremonyBody{Ceremony: ID(c.ID), Options: webauthnJSON(c.Options)}), nil
}

// registerPasskeyRoutes registers signing in with a passkey, signing up
// with one, and managing an account's passkeys (#543).
func registerPasskeyRoutes(api huma.API, passkeys *service.PasskeyService, auth authenticator, settings settingsService, guests guestMerger) {
	api = tagged(api, "Auth")
	ceremonyLimit := networkRateLimit(api, limits.PasskeyCeremonies)

	huma.Register(api, huma.Operation{
		OperationID: "passkey-login-options",
		Method:      http.MethodPost,
		Path:        "/auth/passkey/login-options",
		Summary:     "Start signing in with a passkey",
		Description: "Options for a sign-in with any passkey: the user picks one, so no email is needed. Answer with `/auth/passkey/login`.",
		Middlewares: append(optionalAuth(auth), ceremonyLimit...),
	}, func(ctx context.Context, input *ceremonyOrigin) (*output[ceremonyBody], error) {
		return ceremonyResponse(passkeys.BeginLogin(ctx, input.Origin))
	})

	huma.Register(api, huma.Operation{
		OperationID: "passkey-login",
		Method:      http.MethodPost,
		Path:        "/auth/passkey/login",
		Summary:     "Sign in with a passkey",
		Description: "Checks the browser's answer to `/auth/passkey/login-options` and logs its account in. A 404 is a passkey the server no longer has.",
	}, func(ctx context.Context, input *struct{ Body answerBody }) (*loginOutput, error) {
		user, token, err := passkeys.FinishLogin(ctx, input.Body.Ceremony.UUID(), input.Body.Credential)
		if err != nil {
			return nil, passkeyErr(err)
		}
		return loginResponse(user, token), nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "passkey-signup-options",
		Method:      http.MethodPost,
		Path:        "/auth/passkey/signup-options",
		Summary:     "Start creating an account with a passkey",
		Description: "Checks the email and username and returns options for making the account's passkey. Signed in as a guest, the guest becomes the account, as with `/auth/upgrade`. The account is made by `/auth/passkey/signup`, once the passkey is.",
		Middlewares: append(optionalAuth(auth), ceremonyLimit...),
	}, func(ctx context.Context, input *struct {
		Origin string `header:"Origin" doc:"The page's origin, which the browser sends; passkeys work on the public address and on localhost"`
		Body   struct {
			Email      string `json:"email" format:"email" doc:"Account email"`
			Username   string `json:"username" pattern:"^[A-Za-z0-9_.-]+$" minLength:"4" maxLength:"20" patternDescription:"letters, digits, dots, dashes, or underscores" doc:"Public handle: 4 to 20 letters, digits, dots, dashes, or underscores; unique"`
			NewsEmails bool   `json:"newsEmails,omitempty" doc:"Email the user about news such as new features"`
		}
	}) (*output[ceremonyBody], error) {
		var guest dbgen.User
		if user, ok := UserFromContext(ctx); ok && user.IsGuest {
			guest = user
		}
		return ceremonyResponse(passkeys.BeginSignup(ctx, input.Origin, guest.ID, input.Body.Email, input.Body.Username, input.Body.NewsEmails))
	})

	huma.Register(api, huma.Operation{
		OperationID: "passkey-signup",
		Method:      http.MethodPost,
		Path:        "/auth/passkey/signup",
		Summary:     "Create an account with a passkey",
		Description: "Checks the passkey made for `/auth/passkey/signup-options` and makes the account with it, logged in.",
		Middlewares: optionalAuth(auth),
	}, func(ctx context.Context, input *struct {
		Session string `cookie:"session"`
		Body    struct {
			Ceremony   ID           `json:"ceremony" doc:"The ceremony answered"`
			Credential webauthnJSON `json:"credential" doc:"The PublicKeyCredential's toJSON()"`
			ID         NewID        `json:"id" doc:"The new passkey's id"`
		}
	}) (*loginOutput, error) {
		var caller dbgen.User
		if user, ok := UserFromContext(ctx); ok {
			caller = user
		}
		made, err := passkeys.FinishSignup(ctx, input.Body.Ceremony.UUID(), caller.ID, input.Session, input.Body.ID.UUID(), input.Body.Credential)
		if err != nil {
			return nil, passkeyErr(err)
		}
		if made.NewsEmails {
			if err := saveNewsEmails(ctx, settings, made.User.ID); err != nil {
				return nil, err
			}
		}
		return loginResponse(made.User, made.Token), nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "passkey-merge-guest",
		Method:      http.MethodPost,
		Path:        "/auth/passkey/merge-guest",
		Summary:     "Log a guest into an existing account with a passkey",
		Description: "`/auth/merge-guest` with a passkey instead of a password: answers `/auth/passkey/login-options`.",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		Body struct {
			Ceremony   ID           `json:"ceremony" doc:"The ceremony answered"`
			Credential webauthnJSON `json:"credential" doc:"The PublicKeyCredential's toJSON()"`
			Keep       bool         `json:"keep" doc:"Move what the guest made to the account, rather than dropping it"`
		}
	}) (*loginOutput, error) {
		guest := currentUser(ctx)
		if !guest.IsGuest {
			return nil, huma.Error409Conflict("this account is not a guest")
		}
		user, token, err := passkeys.FinishLogin(ctx, input.Body.Ceremony.UUID(), input.Body.Credential)
		if err != nil {
			return nil, passkeyErr(err)
		}
		if err := mergeGuest(ctx, guests, guest, user, input.Body.Keep); err != nil {
			return nil, err
		}
		return loginResponse(user, token), nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "list-passkeys",
		Method:      http.MethodGet,
		Path:        "/auth/passkeys",
		Summary:     "List the account's passkeys",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *ceremonyOrigin) (*output[passkeyListBody], error) {
		user := currentUser(ctx)
		list, err := passkeys.List(ctx, user.ID)
		if err != nil {
			return nil, passkeyErr(err)
		}
		return respond(passkeyListBody{
			RPID:     passkeys.RelyingPartyID(input.Origin),
			UserID:   base64.RawURLEncoding.EncodeToString(user.ID.Bytes[:]),
			Passkeys: mapAll(list, toPasskeyBody),
		}), nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "passkey-add-options",
		Method:      http.MethodPost,
		Path:        "/auth/passkeys/options",
		Summary:     "Start adding a passkey",
		Description: "Options for making another passkey for the account. Answer with `POST /auth/passkeys`. Not for a guest, who signs up instead.",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *ceremonyOrigin) (*output[ceremonyBody], error) {
		return ceremonyResponse(passkeys.BeginAdd(ctx, input.Origin, currentUser(ctx)))
	})

	huma.Register(api, huma.Operation{
		OperationID:   "add-passkey",
		Method:        http.MethodPost,
		Path:          "/auth/passkeys",
		Summary:       "Add a passkey",
		Description:   "Checks the passkey made for `/auth/passkeys/options` and adds it to the account.",
		DefaultStatus: http.StatusCreated,
		Middlewares:   requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		Body struct {
			Ceremony   ID           `json:"ceremony" doc:"The ceremony answered"`
			Credential webauthnJSON `json:"credential" doc:"The PublicKeyCredential's toJSON()"`
			ID         NewID        `json:"id" doc:"The new passkey's id"`
		}
	}) (*output[passkeyBody], error) {
		key, err := passkeys.FinishAdd(ctx, input.Body.Ceremony.UUID(), currentUser(ctx), input.Body.ID.UUID(), input.Body.Credential)
		if err != nil {
			return nil, passkeyErr(err)
		}
		return respond(toPasskeyBody(key)), nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "rename-passkey",
		Method:      http.MethodPatch,
		Path:        "/auth/passkeys/{id}",
		Summary:     "Rename a passkey",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			Name string `json:"name" minLength:"1" maxLength:"64" doc:"New name"`
		}
	}) (*output[passkeyBody], error) {
		key, err := passkeys.Rename(ctx, currentUser(ctx).ID, input.ID.UUID(), input.Body.Name)
		if err != nil {
			return nil, passkeyErr(err)
		}
		return respond(toPasskeyBody(key)), nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "delete-passkey",
		Method:      http.MethodDelete,
		Path:        "/auth/passkeys/{id}",
		Summary:     "Remove a passkey",
		Description: "Refused (409) for the account's only way to sign in: its last passkey when it has no password.",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*struct{}, error) {
		if err := passkeys.Delete(ctx, currentUser(ctx).ID, input.ID.UUID()); err != nil {
			return nil, passkeyErr(err)
		}
		return &struct{}{}, nil
	})
}
