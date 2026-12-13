package service

import (
	"context"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"

	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
)

func TestFeedbackFieldsValidated(t *testing.T) {
	f, err := FeedbackFields{Message: "  Love it  ", Email: new(" me@example.com "), Page: "/help"}.validated(false)
	require.NoError(t, err, "validated")
	assert.Equal(t, "Love it", f.Message)
	assert.NotNil(t, f.Email)
	assert.Equal(t, "me@example.com", *f.Email)
	f, _ = (FeedbackFields{Message: "hi", Email: new("me@example.com")}).validated(true)
	assert.Nil(t, f.Email)
	f, _ = (FeedbackFields{Message: "hi", Email: new("  ")}).validated(false)
	assert.Nil(t, f.Email)
	f, _ = (FeedbackFields{Message: "hi", UserAgent: strings.Repeat("x", 900)}).validated(false)
	assert.Len(t, f.UserAgent, maxFeedbackMeta)

	bad := map[string]FeedbackFields{
		"blank message":    {Message: " \n "},
		"long message":     {Message: strings.Repeat("x", maxFeedbackMessage+1)},
		"not an address":   {Message: "hi", Email: new("me at example")},
		"overlong address": {Message: "hi", Email: new(strings.Repeat("x", maxFeedbackEmail) + "@x")},
	}
	for name, fields := range bad {
		_, err := fields.validated(false)
		require.ErrorIs(t, err, ErrInvalidFeedback, "%s: err = %v, want ErrInvalidFeedback", name, err)
	}
}

func TestFeedbackService_SubmitAndResolve(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	feedback := NewFeedbackService(q, pool)
	admins := NewAdminService(q, pool)
	user := createTestUser(t, q)
	admin := makeAdmin(t, q, createTestUser(t, q))

	// A visitor without an account, and a signed-in user.
	anon, err := feedback.Submit(ctx, dbgen.User{}, newTestUUID(t), FeedbackFields{Message: "from a visitor", Email: new("v@example.com"), Page: "/about"})
	require.NoError(t, err, "Submit without an account")
	signed, err := feedback.Submit(ctx, user, newTestUUID(t), FeedbackFields{Message: "from a user", Page: "/help"})
	require.NoError(t, err, "Submit signed in")
	assert.False(t, anon.UserID.Valid, "senders = %v, %v; want none, then the user", anon.UserID, signed.UserID)
	assert.True(t, signed.UserID.Valid, "senders = %v, %v; want none, then the user", anon.UserID, signed.UserID)

	_, err = admins.Feedback(ctx, user, false, 100)
	require.ErrorIs(t, err, ErrNotAdmin)
	err = admins.SetFeedbackResolved(ctx, user, signed.ID, true)
	require.ErrorIs(t, err, ErrNotAdmin)

	listed := func(includeResolved bool) map[string]AdminFeedbackRow {
		rows := must.OK(admins.Feedback(ctx, admin, includeResolved, 500))(t, "Feedback")
		byMessage := map[string]AdminFeedbackRow{}
		for _, r := range rows {
			byMessage[r.Message] = r
		}
		return byMessage
	}
	open := listed(false)
	assert.Equal(t, user.Username, open["from a user"].Username.String)
	assert.True(t, open["from a visitor"].Email.Valid)

	require.NoError(t, admins.SetFeedbackResolved(ctx, admin, signed.ID, true), "SetFeedbackResolved")
	_, ok := listed(false)["from a user"]
	assert.False(t, ok, "a resolved message is still listed as open")
	r, ok := listed(true)["from a user"]
	assert.True(t, ok, "with resolved ones: %+v, %v; want it, resolved", r, ok)
	assert.True(t, r.ResolvedAt.Valid, "with resolved ones: %+v, %v; want it, resolved", r, ok)
	err = admins.SetFeedbackResolved(ctx, admin, newTestUUID(t), true)
	require.ErrorIs(t, err, ErrNotFound)
}

func TestFeedbackService_AGuestIsAnsweredAtTheAddressItGives(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	guest, _, err := NewAuthService(q).CreateGuest(ctx)
	require.NoError(t, err, "CreateGuest")

	row, err := NewFeedbackService(q, pool).Submit(ctx, guest, newTestUUID(t), FeedbackFields{Message: "from a guest", Email: new("g@example.com")})
	require.NoError(t, err, "Submit")
	assert.True(t, row.UserID.Valid, "the guest is the sender")
	assert.Equal(t, "g@example.com", row.Email.String, "a guest has no account address, so the one it gave is kept")
}

func TestFeedbackService_AttachesCommunityTrick(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	tricks := NewTrickService(q, pool)
	feedback := NewFeedbackService(q, pool)
	admins := NewAdminService(q, pool)
	createTestCommunity(t, q)
	author := createTestUser(t, q)
	admin := makeAdmin(t, q, createTestUser(t, q))
	private := must.OK(tricks.Create(ctx, author.ID, newTestUUID(t), named("Shower")))(t)
	fields := FeedbackFields{TrickID: private.ID, Message: "The description needs a source."}

	_, err := feedback.Submit(ctx, dbgen.User{}, newTestUUID(t), fields)
	require.ErrorIs(t, err, ErrNotFound)

	must.OK(tricks.Publish(ctx, author, private.ID, "Shower", ""))(t)
	report := must.OK(feedback.Submit(ctx, dbgen.User{}, newTestUUID(t), fields))(t)
	assert.Equal(t, private.ID, report.TrickID)
	inbox := must.OK(admins.Feedback(ctx, admin, false, 10))(t)
	require.Len(t, inbox, 1)
	assert.Equal(t, report.TrickID, inbox[0].TrickID)

	_, err = pool.Exec(ctx, "DELETE FROM tricks WHERE id = $1", private.ID)
	require.NoError(t, err)
	inbox = must.OK(admins.Feedback(ctx, admin, false, 10))(t)
	require.Len(t, inbox, 1)
	assert.False(t, inbox[0].TrickID.Valid)
	assert.Equal(t, report.Message, inbox[0].Message)
}
