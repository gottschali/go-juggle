package service

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
)

func TestAnnouncementFieldsValidated(t *testing.T) {
	now := time.Now()
	f := must.OK(AnnouncementFields{Title: "  New  ", Body: " text ", Link: new(" /changelog "), PublishAt: now}.validated())(t)
	assert.Equal(t, "New", f.Title, "the title trimmed")
	assert.Equal(t, "text", f.Body, "the body trimmed")
	assert.Equal(t, new("/changelog"), f.Link, "the link trimmed")
	f = must.OK(AnnouncementFields{Title: "x", Link: new("  "), PublishAt: now}.validated())(t)
	assert.Nil(t, f.Link, "a blank link is none")
	f = must.OK(AnnouncementFields{Title: "x", Link: new("https://example.com/a"), PublishAt: now}.validated())(t)
	assert.Equal(t, new("https://example.com/a"), f.Link, "an https link is kept")

	before := now.Add(-time.Hour)
	bad := map[string]AnnouncementFields{
		"blank title":       {Title: " ", PublishAt: now},
		"long title":        {Title: strings.Repeat("x", maxAnnouncementTitle+1), PublishAt: now},
		"long body":         {Title: "x", Body: strings.Repeat("x", maxAnnouncementBody+1), PublishAt: now},
		"no publish time":   {Title: "x"},
		"expires first":     {Title: "x", PublishAt: now, ExpiresAt: &before},
		"javascript link":   {Title: "x", Link: new("javascript:alert(1)"), PublishAt: now},
		"protocol-relative": {Title: "x", Link: new("//evil.example"), PublishAt: now},
		"relative link":     {Title: "x", Link: new("changelog"), PublishAt: now},
	}
	for name, fields := range bad {
		_, err := fields.validated()
		require.ErrorIs(t, err, ErrInvalidAnnouncement, name)
	}
}

func TestAnnouncementService(t *testing.T) {
	q := newTestQueries(t)
	ctx := context.Background()
	announcements := NewAnnouncementService(q)
	user := createTestUser(t, q)
	admin := makeAdmin(t, q, createTestUser(t, q))
	now := time.Now()
	later := now.Add(time.Hour)
	earlier := now.Add(-time.Hour)

	_, err := announcements.Create(ctx, user, newTestUUID(t), AnnouncementFields{Title: "x", PublishAt: now})
	require.ErrorIs(t, err, ErrNotAdmin, "Create by a user")
	create := func(title string, publish time.Time, expires *time.Time) dbgen.Announcement {
		t.Helper()
		return must.OK(announcements.Create(ctx, admin, newTestUUID(t), AnnouncementFields{Title: title, PublishAt: publish, ExpiresAt: expires}))(t, title)
	}
	live := create("live", earlier, nil)
	create("scheduled", later, nil)
	create("expired", earlier.Add(-time.Hour), &earlier)
	newer := create("newer", now.Add(-time.Minute), &later)

	titles := func(u dbgen.User) []string {
		t.Helper()
		var out []string
		for _, r := range must.OK(announcements.Live(ctx, u, now))(t) {
			out = append(out, r.Title)
		}
		return out
	}
	assert.Equal(t, []string{"newer", "live"}, titles(user), "newest first, neither scheduled nor expired")

	// Dismissing hides it from that user only; twice is no error.
	for range 2 {
		require.NoError(t, announcements.Dismiss(ctx, user, live.ID))
	}
	assert.Equal(t, []string{"newer"}, titles(user), "after dismissing")
	assert.Equal(t, []string{"newer", "live"}, titles(admin), "for someone else")
	assert.Equal(t, []string{"newer", "live"}, titles(dbgen.User{}), "for a visitor")
	require.NoError(t, announcements.Dismiss(ctx, user, newTestUUID(t)), "Dismiss of one that doesn't exist")

	all := must.OK(announcements.All(ctx, admin, 100))(t)
	require.Len(t, all, 4)
	assert.Equal(t, "scheduled", all[0].Title, "All starts with the scheduled one")
	for _, a := range all {
		if a.Title == "live" {
			assert.Equal(t, int64(1), a.Dismissals, "live's dismissals")
		}
	}
	_, err = announcements.All(ctx, user, 100)
	require.ErrorIs(t, err, ErrNotAdmin, "All by a user")

	require.ErrorIs(t, announcements.Delete(ctx, user, newer.ID), ErrNotAdmin, "Delete by a user")
	require.NoError(t, announcements.Delete(ctx, admin, newer.ID))
	require.ErrorIs(t, announcements.Delete(ctx, admin, newer.ID), ErrNotFound, "Delete twice")
	assert.Equal(t, []string{"live"}, titles(admin), "after withdrawing")
}
