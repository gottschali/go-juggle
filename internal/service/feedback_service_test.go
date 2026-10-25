package service

import (
	"context"
	"errors"
	"strings"
	"testing"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
)

func TestFeedbackFieldsValidated(t *testing.T) {
	f, err := FeedbackFields{Message: "  Love it  ", Email: ptr(" me@example.com "), Page: "/help"}.validated(false)
	if err != nil {
		t.Fatalf("validated: %v", err)
	}
	if f.Message != "Love it" || f.Email == nil || *f.Email != "me@example.com" {
		t.Errorf("got %+v; want the message and address trimmed", f)
	}
	if f, _ := (FeedbackFields{Message: "hi", Email: ptr("me@example.com")}).validated(true); f.Email != nil {
		t.Errorf("a signed-in sender's address = %q, want none (the account's is used)", *f.Email)
	}
	if f, _ := (FeedbackFields{Message: "hi", Email: ptr("  ")}).validated(false); f.Email != nil {
		t.Errorf("a blank address = %q, want none", *f.Email)
	}
	if f, _ := (FeedbackFields{Message: "hi", UserAgent: strings.Repeat("x", 900)}).validated(false); len(f.UserAgent) != maxFeedbackMeta {
		t.Errorf("user agent of %d characters, want it cut to %d", len(f.UserAgent), maxFeedbackMeta)
	}

	bad := map[string]FeedbackFields{
		"blank message":    {Message: " \n "},
		"long message":     {Message: strings.Repeat("x", maxFeedbackMessage+1)},
		"not an address":   {Message: "hi", Email: ptr("me at example")},
		"overlong address": {Message: "hi", Email: ptr(strings.Repeat("x", maxFeedbackEmail) + "@x")},
	}
	for name, fields := range bad {
		if _, err := fields.validated(false); !errors.Is(err, ErrInvalidFeedback) {
			t.Errorf("%s: err = %v, want ErrInvalidFeedback", name, err)
		}
	}
}

func TestFeedbackService_SubmitAndResolve(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	feedback := NewFeedbackService(q)
	admins := NewAdminService(q, pool)
	user := createTestUser(t, q)
	admin := makeAdmin(t, q, createTestUser(t, q))

	// A visitor without an account, and a signed-in user.
	anon, err := feedback.Submit(ctx, dbgen.User{}, newTestUUID(t), FeedbackFields{Message: "from a visitor", Email: ptr("v@example.com"), Page: "/about"})
	if err != nil {
		t.Fatalf("Submit without an account: %v", err)
	}
	signed, err := feedback.Submit(ctx, user, newTestUUID(t), FeedbackFields{Message: "from a user", Page: "/help"})
	if err != nil {
		t.Fatalf("Submit signed in: %v", err)
	}
	if anon.UserID.Valid || !signed.UserID.Valid {
		t.Errorf("senders = %v, %v; want none, then the user", anon.UserID, signed.UserID)
	}

	if _, err := admins.Feedback(ctx, user, false, 100); !errors.Is(err, ErrNotAdmin) {
		t.Errorf("Feedback by a non-admin: err = %v, want ErrNotAdmin", err)
	}
	if err := admins.SetFeedbackResolved(ctx, user, signed.ID, true); !errors.Is(err, ErrNotAdmin) {
		t.Errorf("SetFeedbackResolved by a non-admin: err = %v, want ErrNotAdmin", err)
	}

	listed := func(includeResolved bool) map[string]AdminFeedbackRow {
		rows, err := admins.Feedback(ctx, admin, includeResolved, 500)
		if err != nil {
			t.Fatalf("Feedback: %v", err)
		}
		byMessage := map[string]AdminFeedbackRow{}
		for _, r := range rows {
			byMessage[r.Message] = r
		}
		return byMessage
	}
	open := listed(false)
	if open["from a user"].Username.String != user.Username || !open["from a visitor"].Email.Valid {
		t.Errorf("open feedback = %+v; want the user's name and the visitor's address", open)
	}

	if err := admins.SetFeedbackResolved(ctx, admin, signed.ID, true); err != nil {
		t.Fatalf("SetFeedbackResolved: %v", err)
	}
	if _, ok := listed(false)["from a user"]; ok {
		t.Error("a resolved message is still listed as open")
	}
	if r, ok := listed(true)["from a user"]; !ok || !r.ResolvedAt.Valid {
		t.Errorf("with resolved ones: %+v, %v; want it, resolved", r, ok)
	}
	if err := admins.SetFeedbackResolved(ctx, admin, newTestUUID(t), true); !errors.Is(err, ErrNotFound) {
		t.Errorf("resolving a missing message: err = %v, want ErrNotFound", err)
	}
}
