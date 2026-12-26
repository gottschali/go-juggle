package web

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
)

// The header's dev menu (apps/web/src/components/DevAccountMenu.tsx)
// switches the browser to a seeded account or a new guest through this
// route, so the seeded passwords stay on the server. Like the other dev
// routes it exists only when the server runs for development
// (Deps.DevAccounts, set by GOJUGGLE_DEV=1 in `make run`), answers only
// requests from this machine, and is not part of the API.

const devSwitchAccountPath = apiBase + "/dev/switch-account"

// devGuest is the account name that starts a new guest rather than
// logging in to a seeded account.
const devGuest = "guest"

// DevAccount is a seeded login the dev menu can switch to.
type DevAccount struct{ Email, Password string }

// devLogins is what the account switch needs of service.AuthService.
type devLogins interface {
	Login(ctx context.Context, email, password string) (dbgen.User, string, error)
	CreateGuest(ctx context.Context) (dbgen.User, string, error)
}

// registerDevAccountRoute adds POST /dev/switch-account, which takes
// {"as": name}: one of accounts' names, or "guest" for a new guest. It
// answers with a session cookie for that user, replacing the browser's.
func registerDevAccountRoute(mux *http.ServeMux, auth devLogins, accounts map[string]DevAccount) {
	mux.HandleFunc("POST "+devSwitchAccountPath, local(func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			As string `json:"as"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 1<<10)).Decode(&req); err != nil {
			devError(w, http.StatusBadRequest, "want {as}")
			return
		}
		var (
			user  dbgen.User
			token string
			err   error
		)
		if req.As == devGuest {
			user, token, err = auth.CreateGuest(r.Context())
		} else if account, ok := accounts[req.As]; ok {
			user, token, err = auth.Login(r.Context(), account.Email, account.Password)
		} else {
			devError(w, http.StatusBadRequest, "no dev account "+req.As)
			return
		}
		if err != nil {
			// Most likely an unseeded database: `go run ./cmd/devdb seed`.
			devError(w, http.StatusInternalServerError, err.Error())
			return
		}
		cookie := sessionCookie(token, time.Now().Add(service.SessionTTLFor(user)))
		http.SetCookie(w, &cookie)
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]string{"id": ID(user.ID).String()})
	}))
}
