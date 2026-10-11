package web

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/humatest"
)

// TestServerErrorsHideDetails checks that a 500 says what failed without
// quoting the underlying error, which for a database failure names the
// schema's tables and constraints.
func TestServerErrorsHideDetails(t *testing.T) {
	hideServerErrorDetails()
	_, api := humatest.New(t, huma.DefaultConfig("test", "1"))
	huma.Get(api, "/boom", func(_ context.Context, _ *struct{}) (*struct{}, error) {
		dbErr := errors.New(`ERROR: duplicate key value violates unique constraint "users_username_unique_idx" (SQLSTATE 23505)`)
		return nil, huma.Error500InternalServerError("failed to register", fmt.Errorf("auth: create user: %w", dbErr))
	})

	resp := api.Get("/boom")
	body := resp.Body.String()
	if resp.Code != 500 {
		t.Fatalf("status = %d, want 500", resp.Code)
	}
	if !strings.Contains(body, "failed to register") {
		t.Errorf("body should still say what failed, got %s", body)
	}
	for _, leak := range []string{"users_username_unique_idx", "SQLSTATE", "duplicate key", "auth: create user"} {
		if strings.Contains(body, leak) {
			t.Errorf("body leaks %q: %s", leak, body)
		}
	}
}

// TestClientErrorsKeepDetails checks the other half: huma's validation
// messages are the client's only way to find out what was wrong with the
// request, so 4xx details must survive.
func TestClientErrorsKeepDetails(t *testing.T) {
	hideServerErrorDetails()
	_, api := humatest.New(t, huma.DefaultConfig("test", "1"))
	huma.Register(api, huma.Operation{
		OperationID: "echo",
		Method:      "POST",
		Path:        "/echo",
	}, func(_ context.Context, input *struct {
		Body struct {
			Count int `json:"count" minimum:"5"`
		}
	}) (*struct{}, error) {
		return &struct{}{}, nil
	})

	resp := api.Post("/echo", map[string]any{"count": 1})
	body := resp.Body.String()
	if resp.Code != 422 {
		t.Fatalf("status = %d, want 422: %s", resp.Code, body)
	}
	if !strings.Contains(body, "count") {
		t.Errorf("validation error should name the offending field, got %s", body)
	}
}
