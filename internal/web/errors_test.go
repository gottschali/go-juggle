package web

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/humatest"
	"github.com/gottschali/go-juggle/internal/service"
)

// TestErrorDetails checks what an error response says about itself. A 500
// says what failed without quoting the underlying error, which for a
// database failure names the schema's tables and constraints. A 4xx keeps
// its details: huma's validation messages are the client's only way to
// find out what was wrong with the request.
func TestErrorDetails(t *testing.T) {
	hideServerErrorDetails()
	dbErr := errors.New(`ERROR: duplicate key value violates unique constraint "users_username_unique_idx" (SQLSTATE 23505)`)
	for _, tc := range []struct {
		name   string
		err    error // what the handler returns; nil for a valid request
		body   any
		status int
		says   []string
		hides  []string
	}{
		{
			name:   "server error",
			err:    huma.Error500InternalServerError("failed to register", fmt.Errorf("auth: create user: %w", dbErr)),
			status: http.StatusInternalServerError,
			says:   []string{"failed to register"},
			hides:  []string{"users_username_unique_idx", "SQLSTATE", "duplicate key", "auth: create user"},
		},
		{
			name:   "unmapped service error",
			err:    serviceErrStatus(fmt.Errorf("lists: insert: %w", dbErr)),
			status: http.StatusInternalServerError,
			says:   []string{"unexpected error"},
			hides:  []string{"users_username_unique_idx", "SQLSTATE", "lists: insert"},
		},
		{
			name:   "validation error",
			body:   map[string]any{"count": 1},
			status: http.StatusUnprocessableEntity,
			says:   []string{"body.count"},
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			_, api := humatest.New(t, huma.DefaultConfig("test", "1"))
			huma.Register(api, huma.Operation{
				OperationID: "echo",
				Method:      http.MethodPost,
				Path:        "/echo",
			}, func(_ context.Context, _ *struct {
				Body struct {
					Count int `json:"count" minimum:"5"`
				}
			}) (*struct{}, error) {
				return nil, tc.err
			})

			body := tc.body
			if body == nil {
				body = map[string]any{"count": 5}
			}
			resp := api.Post("/echo", body)
			if resp.Code != tc.status {
				t.Fatalf("status = %d, want %d: %s", resp.Code, tc.status, resp.Body.String())
			}
			for _, s := range tc.says {
				if !strings.Contains(resp.Body.String(), s) {
					t.Errorf("body should say %q: %s", s, resp.Body.String())
				}
			}
			for _, s := range tc.hides {
				if strings.Contains(resp.Body.String(), s) {
					t.Errorf("body leaks %q: %s", s, resp.Body.String())
				}
			}
		})
	}
}

// TestServiceErrStatus checks the status each kind of service error comes
// back as, and what the message says.
func TestServiceErrStatus(t *testing.T) {
	hideServerErrorDetails()
	for _, tc := range []struct {
		err    error
		status int
		says   string
	}{
		{service.ErrNotFound, http.StatusNotFound, "not found"},
		{fmt.Errorf("trick: %w", service.ErrNotFound), http.StatusNotFound, "not found"},
		{service.ErrForbidden, http.StatusForbidden, "not owned by this user"},
		// A reason wrapped around ErrForbidden is the user's to read.
		{fmt.Errorf("%w: you can't ban yourself", service.ErrForbidden), http.StatusForbidden, "you can't ban yourself"},
		{service.ErrNotAdmin, http.StatusForbidden, "admins only"},
		{service.ErrInvalidLog, http.StatusUnprocessableEntity, service.ErrInvalidLog.Error()},
		{service.ErrInvalidTagColor, http.StatusUnprocessableEntity, service.ErrInvalidTagColor.Error()},
		{service.ErrListNotPublic, http.StatusUnprocessableEntity, service.ErrListNotPublic.Error()},
		{service.ErrSessionEnded, http.StatusConflict, service.ErrSessionEnded.Error()},
		{service.ErrStaleNeighbours, http.StatusConflict, "the list changed since it was loaded"},
		{errors.New("connection refused"), http.StatusInternalServerError, "unexpected error"},
	} {
		t.Run(tc.err.Error(), func(t *testing.T) {
			var got huma.StatusError
			if !errors.As(serviceErrStatus(tc.err), &got) {
				t.Fatalf("not a status error")
			}
			if got.GetStatus() != tc.status || !strings.Contains(got.Error(), tc.says) {
				t.Errorf("= %d %q, want %d saying %q", got.GetStatus(), got.Error(), tc.status, tc.says)
			}
		})
	}
}
