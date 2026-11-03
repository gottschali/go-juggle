package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/webpush"
	"github.com/jackc/pgx/v5/pgtype"
)

// ErrInvalidPushSubscription is returned for a subscription that cannot
// be pushed to: an endpoint off the browsers' push services, or keys of
// the wrong size.
var ErrInvalidPushSubscription = errors.New("invalid push subscription")

// ErrPushDisabled is returned when the server has no VAPID key, so it
// cannot push.
var ErrPushDisabled = errors.New("push notifications are not set up on this server")

// PushService sends web push notifications (#224) to the browsers users
// turned them on in. Who sets off which push:
//   - a user: only the test (SendTest), and only to their own browsers;
//   - an admin: an announcement, by writing one (AnnouncementService.Create
//     checks IsAdmin), which the sweep then pushes to everyone who wants
//     announcements;
//   - the server: the sweep (Sweep), on a timer in cmd/server, with no
//     route reaching it; it pushes the announcements and each user's
//     daily reminder, only to that user's browsers.
//
// A push's text is always the server's or an admin's: no request carries
// a message to push.
type PushService struct {
	q      *dbgen.Queries
	vapid  *webpush.VAPID
	client *http.Client
}

// NewPushService constructs a PushService. Without a VAPID key (nil),
// nothing can be pushed: subscribing and sending return ErrPushDisabled.
func NewPushService(q *dbgen.Queries, vapid *webpush.VAPID, client *http.Client) *PushService {
	return &PushService{q: q, vapid: vapid, client: client}
}

// PublicKey is the key browsers subscribe with, or "" without push.
func (s *PushService) PublicKey() string {
	if s.vapid == nil {
		return ""
	}
	return s.vapid.PublicKey()
}

// Subscribe keeps a browser's subscription for user, or renews it on a
// visit (one the browser had under another account moves to user).
func (s *PushService) Subscribe(ctx context.Context, user dbgen.User, id pgtype.UUID, sub webpush.Subscription) error {
	if s.vapid == nil {
		return ErrPushDisabled
	}
	if err := webpush.CheckEndpoint(sub.Endpoint); err != nil {
		return fmt.Errorf("%w: %w", ErrInvalidPushSubscription, err)
	}
	if err := sub.CheckKeys(); err != nil {
		return fmt.Errorf("%w: %w", ErrInvalidPushSubscription, err)
	}
	now := requiredTimestamptz(time.Now())
	_, err := s.q.UpsertPushSubscription(ctx, dbgen.UpsertPushSubscriptionParams{
		ID: id, UserID: user.ID, Endpoint: sub.Endpoint, P256dh: sub.P256dh, Auth: sub.Auth, CreatedAt: now,
	})
	if err != nil {
		return fmt.Errorf("push: subscribe: %w", err)
	}
	return nil
}

// Unsubscribe forgets one of user's browsers. One already forgotten is
// not an error: either way nothing is pushed to it.
func (s *PushService) Unsubscribe(ctx context.Context, user dbgen.User, endpoint string) error {
	if _, err := s.q.DeleteOwnPushSubscription(ctx, dbgen.DeleteOwnPushSubscriptionParams{UserID: user.ID, Endpoint: endpoint}); err != nil {
		return fmt.Errorf("push: unsubscribe: %w", err)
	}
	return nil
}

// Tags of the notifications the server pushes: one showing with the same
// tag is replaced rather than stacked.
const (
	reminderTag = "reminder"
	testPushTag = "test-push"
)

// PushMessage is what the service worker shows (apps/web/public/push-sw.js).
type PushMessage struct {
	Title string `json:"title"`
	Body  string `json:"body,omitempty"`
	// URL is the page a click on the notification opens.
	URL string `json:"url"`
	// Tag replaces a notification still showing with the same tag.
	Tag string `json:"tag"`
	// Badge is the count on the installed app's icon; none leaves it.
	Badge *int64 `json:"badge,omitempty"`
}

// sendTo pushes msg to every browser in subs and returns how many took
// it. A subscription the push service says is gone is deleted; other
// failures are logged, as one browser failing is no reason to stop.
func (s *PushService) sendTo(ctx context.Context, subs []dbgen.PushSubscription, msg PushMessage, opts webpush.Options) int {
	payload, err := json.Marshal(msg)
	if err != nil {
		log.Printf("push: %v", err)
		return 0
	}
	sent := 0
	for _, sub := range subs {
		err := s.vapid.Send(ctx, s.client, webpush.Subscription{Endpoint: sub.Endpoint, P256dh: sub.P256dh, Auth: sub.Auth}, payload, opts)
		switch {
		case err == nil:
			sent++
		case errors.Is(err, webpush.ErrGone):
			if err := s.q.DeletePushSubscription(ctx, sub.ID); err != nil {
				log.Printf("push: forget a gone subscription: %v", err)
			}
		default:
			log.Printf("push: %v", err)
		}
	}
	return sent
}

// SendTest pushes a test notification to every browser of user, and
// returns how many took it.
func (s *PushService) SendTest(ctx context.Context, user dbgen.User) (int, error) {
	if s.vapid == nil {
		return 0, ErrPushDisabled
	}
	subs, err := s.q.ListUserPushSubscriptions(ctx, user.ID)
	if err != nil {
		return 0, fmt.Errorf("push: test: %w", err)
	}
	return s.sendTo(ctx, subs, PushMessage{
		Title: "Notifications are on",
		Body:  "This is how Go Juggle reminds you to practice.",
		URL:   "/profile", Tag: testPushTag,
	}, webpush.Options{TTL: time.Minute, Urgency: webpush.UrgencyNormal}), nil
}

// announcementBodyLimit keeps an announcement's push well inside the
// payload limit, whatever its text: the full text is in the app.
const announcementBodyLimit = 500

func truncate(s string, runes int) string {
	if utf8.RuneCountInString(s) <= runes {
		return s
	}
	return strings.TrimSpace(string([]rune(s)[:runes-1])) + "…"
}

// announcementMessage is an announcement as a push: a click opens its
// link, or the app where the bell has it.
func announcementMessage(a dbgen.Announcement) PushMessage {
	link := "/"
	if a.Link.Valid {
		link = a.Link.String
	}
	return PushMessage{
		Title: a.Title, Body: truncate(a.Body, announcementBodyLimit), URL: link,
		Tag: "announcement-" + a.ID.String(),
	}
}

// reminderMessage is the day's reminder for one user, or false when
// there is nothing to remind them of: no trick newly due since the last
// reminder (one that stays due reminds once), and either practice
// reminders off or something logged today.
func reminderMessage(r dbgen.RemindersDueRow) (PushMessage, bool) {
	badge := max(r.Due, 1)
	switch {
	case r.NewlyDue > 0:
		title := fmt.Sprintf("%d tricks are due for review", r.Due)
		if r.Due == 1 {
			title = "A trick is due for review"
		}
		return PushMessage{
			Title: title, Body: "Practice it now to keep it fresh.", URL: "/apps/practice-log",
			Tag: reminderTag, Badge: &badge,
		}, true
	case r.PracticeReminders && !r.PracticedToday:
		return PushMessage{
			Title: "Time to practice?", Body: "You haven't practiced yet today.", URL: "/apps/practice-log",
			Tag: reminderTag, Badge: &badge,
		}, true
	}
	return PushMessage{}, false
}

// Sweep sends what is due at now: each announcement published since the
// last sweep, to everyone who wants them pushed, then each user's daily
// reminder in their reminder hour. Meant to run every few minutes.
func (s *PushService) Sweep(ctx context.Context, now time.Time) error {
	if s.vapid == nil {
		return ErrPushDisabled
	}
	at := requiredTimestamptz(now)

	announcements, err := s.q.ClaimAnnouncementsToPush(ctx, at)
	if err != nil {
		return fmt.Errorf("push: claim announcements: %w", err)
	}
	if len(announcements) > 0 {
		subs, err := s.q.AnnouncementPushSubscriptions(ctx)
		if err != nil {
			return fmt.Errorf("push: announcement subscriptions: %w", err)
		}
		for _, a := range announcements {
			// Kept by the push service for a phone that is off for up to a
			// week, never past the announcement's expiry.
			ttl := 7 * 24 * time.Hour
			if a.ExpiresAt.Valid {
				ttl = min(ttl, a.ExpiresAt.Time.Sub(now))
			}
			s.sendTo(ctx, subs, announcementMessage(a), webpush.Options{TTL: ttl, Urgency: webpush.UrgencyLow})
		}
	}

	due, err := s.q.RemindersDue(ctx, at)
	if err != nil {
		return fmt.Errorf("push: reminders due: %w", err)
	}
	for _, r := range due {
		msg, ok := reminderMessage(r)
		if !ok {
			continue
		}
		// Marked before sending: a failure costs one reminder, never a
		// second one a few minutes later.
		if err := s.q.SetReminded(ctx, dbgen.SetRemindedParams{UserID: r.UserID, RemindedAt: at}); err != nil {
			return fmt.Errorf("push: mark reminded: %w", err)
		}
		subs, err := s.q.ListUserPushSubscriptions(ctx, r.UserID)
		if err != nil {
			return fmt.Errorf("push: reminder subscriptions: %w", err)
		}
		// Topic: a phone that was off gets the latest reminder, not each.
		s.sendTo(ctx, subs, msg, webpush.Options{TTL: 12 * time.Hour, Urgency: webpush.UrgencyNormal, Topic: reminderTag})
	}
	return nil
}
