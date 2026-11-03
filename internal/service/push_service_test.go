package service

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdh"
	"crypto/hkdf"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/gottschali/go-juggle/internal/webpush"
)

// The browser's keys of RFC 8291's example: its private key lets the
// fake push service read what was sent.
const (
	browserPublic  = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4"
	browserPrivate = "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94"
	browserAuth    = "BTBZMqHH6r4Tts7J_aSIgg"
)

// fakePushService is a push service that decrypts each message the way
// the browser would and keeps it by endpoint path. A path in gone
// answers 410, as for a subscription the browser dropped.
type fakePushService struct {
	*httptest.Server
	mu       sync.Mutex
	received map[string][]PushMessage
	gone     map[string]bool
}

func newFakePushService(t *testing.T) *fakePushService {
	t.Helper()
	f := &fakePushService{received: map[string][]PushMessage{}, gone: map[string]bool{}}
	f.Server = httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		f.mu.Lock()
		defer f.mu.Unlock()
		if f.gone[r.URL.Path] {
			w.WriteHeader(http.StatusGone)
			return
		}
		f.received[r.URL.Path] = append(f.received[r.URL.Path], decryptPush(t, body))
		w.WriteHeader(http.StatusCreated)
	}))
	t.Cleanup(f.Close)
	return f
}

func (f *fakePushService) take(path string) []PushMessage {
	f.mu.Lock()
	defer f.mu.Unlock()
	got := f.received[path]
	delete(f.received, path)
	return got
}

func decodeB64(t *testing.T, s string) []byte {
	t.Helper()
	return must.OK(base64.RawURLEncoding.DecodeString(s))(t)
}

// decryptPush is RFC 8291 from the receiving end.
func decryptPush(t *testing.T, body []byte) PushMessage {
	t.Helper()
	salt, idLen := body[:16], int(body[20])
	asPublic, ciphertext := body[21:21+idLen], body[21+idLen:]
	uaKey := must.OK(ecdh.P256().NewPrivateKey(decodeB64(t, browserPrivate)))(t)
	asKey := must.OK(ecdh.P256().NewPublicKey(asPublic))(t)
	secret := must.OK(uaKey.ECDH(asKey))(t)
	keyInfo := "WebPush: info\x00" + string(decodeB64(t, browserPublic)) + string(asPublic)
	ikm, _ := hkdf.Key(sha256.New, secret, decodeB64(t, browserAuth), keyInfo, 32)
	cek, _ := hkdf.Key(sha256.New, ikm, salt, "Content-Encoding: aes128gcm\x00", 16)
	nonce, _ := hkdf.Key(sha256.New, ikm, salt, "Content-Encoding: nonce\x00", 12)
	block, _ := aes.NewCipher(cek)
	gcm, _ := cipher.NewGCM(block)
	plain := must.OK(gcm.Open(nil, nonce, ciphertext, nil))(t, "decrypt")
	require.NotEmpty(t, plain)
	require.Equal(t, byte(0x02), plain[len(plain)-1], "the last record's delimiter")
	var msg PushMessage
	require.NoError(t, json.Unmarshal(plain[:len(plain)-1], &msg))
	return msg
}

func newTestPushService(t *testing.T, q *dbgen.Queries, srv *fakePushService) *PushService {
	t.Helper()
	priv, _, err := webpush.GenerateKey()
	require.NoError(t, err)
	vapid := must.OK(webpush.NewVAPID(priv, "mailto:push@example.com"))(t)
	return NewPushService(q, vapid, srv.Client())
}

// subscribeAt stores a subscription at the fake push service, which
// Subscribe would refuse as not a browser's push service.
func subscribeAt(t *testing.T, q *dbgen.Queries, user dbgen.User, endpoint string) {
	t.Helper()
	now := requiredTimestamptz(time.Now())
	_, err := q.UpsertPushSubscription(context.Background(), dbgen.UpsertPushSubscriptionParams{
		ID: newTestUUID(t), UserID: user.ID, Endpoint: endpoint, P256dh: browserPublic, Auth: browserAuth, CreatedAt: now,
	})
	require.NoError(t, err, "subscribe")
}

func TestPushService_Subscribe(t *testing.T) {
	q := newTestQueries(t)
	ctx := context.Background()
	user, other := createTestUser(t, q), createTestUser(t, q)
	sub := webpush.Subscription{Endpoint: "https://fcm.googleapis.com/fcm/send/abc", P256dh: browserPublic, Auth: browserAuth}

	require.ErrorIs(t, NewPushService(q, nil, nil).Subscribe(ctx, user, newTestUUID(t), sub), ErrPushDisabled, "without a VAPID key")
	push := newTestPushService(t, q, newFakePushService(t))
	for name, bad := range map[string]webpush.Subscription{
		"not a push service": {Endpoint: "https://169.254.169.254/latest", P256dh: browserPublic, Auth: browserAuth},
		"short auth":         {Endpoint: sub.Endpoint, P256dh: browserPublic, Auth: "abc"},
	} {
		require.ErrorIs(t, push.Subscribe(ctx, user, newTestUUID(t), bad), ErrInvalidPushSubscription, name)
	}
	require.NoError(t, push.Subscribe(ctx, user, newTestUUID(t), sub))
	// The same browser again, now signed in to another account: it moves.
	require.NoError(t, push.Subscribe(ctx, other, newTestUUID(t), sub))
	subscriptions := func(u dbgen.User) []dbgen.PushSubscription {
		t.Helper()
		return must.OK(q.ListUserPushSubscriptions(ctx, u.ID))(t)
	}
	assert.Empty(t, subscriptions(user), "the first account's subscriptions")
	require.Len(t, subscriptions(other), 1, "the second account's subscriptions")
	// Only its own account unsubscribes it.
	require.NoError(t, push.Unsubscribe(ctx, user, sub.Endpoint))
	assert.Len(t, subscriptions(other), 1, "another account unsubscribed someone else's browser")
	require.NoError(t, push.Unsubscribe(ctx, other, sub.Endpoint))
	assert.Empty(t, subscriptions(other), "Unsubscribe kept the subscription")
}

func TestPushService_SweepRemindsOncePerDay(t *testing.T) {
	f := newReviewFixture(t)
	srv := newFakePushService(t)
	push := newTestPushService(t, f.q, srv)
	settings := NewSettingsService(f.q)
	user := must.OK(f.q.GetUserByID(f.ctx, f.owner))(t)
	now := time.Now().UTC()
	on, hour, zone := true, int16(now.Hour()), "UTC"
	update := func(patch SettingsPatch) {
		t.Helper()
		_, err := settings.Update(f.ctx, f.owner, patch)
		require.NoError(t, err)
	}
	update(SettingsPatch{PushReminders: &on, ReminderHour: &hour, TimeZone: &zone})
	subscribeAt(t, f.q, user, srv.URL+"/phone")
	subscribeAt(t, f.q, user, srv.URL+"/dropped")
	srv.gone["/dropped"] = true

	// Nothing due and practice reminders off: nothing to say.
	require.NoError(t, push.Sweep(f.ctx, now))
	require.Empty(t, srv.take("/phone"), "pushed with nothing due")

	f.due(f.trick, 1)
	require.NoError(t, push.Sweep(f.ctx, now))
	got := srv.take("/phone")
	require.Len(t, got, 1, "one review reminder")
	assert.Equal(t, "A trick is due for review", got[0].Title)
	assert.Equal(t, new(int64(1)), got[0].Badge, "the badge")
	// The push service said the dropped browser is gone: forgotten.
	assert.Len(t, must.OK(f.q.ListUserPushSubscriptions(f.ctx, f.owner))(t), 1, "the gone subscription deleted")

	// A sweep minutes later, still in the hour: once a day.
	require.NoError(t, push.Sweep(f.ctx, now.Add(time.Minute)))
	assert.Empty(t, srv.take("/phone"), "reminded twice in a day")

	// The next day the trick is still due, but not newly: no reminder.
	tomorrow := now.Add(24 * time.Hour)
	require.NoError(t, push.Sweep(f.ctx, tomorrow))
	assert.Empty(t, srv.take("/phone"), "a trick that stays due reminded again")

	// With practice reminders on, a day without practice reminds.
	update(SettingsPatch{PracticeReminders: &on})
	require.NoError(t, push.Sweep(f.ctx, tomorrow))
	got = srv.take("/phone")
	require.Len(t, got, 1, "the practice reminder")
	assert.Equal(t, "Time to practice?", got[0].Title)

	// Outside the reminder hour (and the one after), nothing is sent.
	later := int16((now.Hour() + 3) % 24)
	update(SettingsPatch{ReminderHour: &later})
	require.NoError(t, push.Sweep(f.ctx, tomorrow.Add(24*time.Hour)))
	assert.Empty(t, srv.take("/phone"), "pushed outside the reminder hour")
}

func TestPushService_SweepPushesAnnouncementsOnce(t *testing.T) {
	q := newTestQueries(t)
	ctx := context.Background()
	srv := newFakePushService(t)
	push := newTestPushService(t, q, srv)
	reader, optedOut := createTestUser(t, q), createTestUser(t, q)
	subscribeAt(t, q, reader, srv.URL+"/reader")
	subscribeAt(t, q, optedOut, srv.URL+"/opted-out")
	off := false
	_, err := NewSettingsService(q).Update(ctx, optedOut.ID, SettingsPatch{PushAnnouncements: &off})
	require.NoError(t, err)

	now := time.Now()
	announce := func(title string, publishAt time.Time) {
		t.Helper()
		_, err := q.CreateAnnouncement(ctx, dbgen.CreateAnnouncementParams{
			ID: newTestUUID(t), Title: title, Body: "Details", Link: optionalText(new("/changelog")),
			PublishAt: requiredTimestamptz(publishAt), CreatedAt: requiredTimestamptz(now),
		})
		require.NoError(t, err)
	}
	announce("Out now", now.Add(-time.Minute))
	announce("Next week", now.Add(7*24*time.Hour))

	require.NoError(t, push.Sweep(ctx, now))
	got := srv.take("/reader")
	require.Len(t, got, 1, "the published announcement only")
	assert.Equal(t, "Out now", got[0].Title)
	assert.Equal(t, "/changelog", got[0].URL)
	assert.Empty(t, srv.take("/opted-out"), "pushed to a user who turned announcements off")
	require.NoError(t, push.Sweep(ctx, now.Add(time.Minute)))
	assert.Empty(t, srv.take("/reader"), "pushed an announcement twice")
	// The scheduled one goes out once its time comes.
	require.NoError(t, push.Sweep(ctx, now.Add(8*24*time.Hour)))
	got = srv.take("/reader")
	require.Len(t, got, 1, "the scheduled announcement")
	assert.Equal(t, "Next week", got[0].Title)
}

// A test goes to the browsers of the user who asked for it and no one
// else's: it is the only push a user can set off, and only at themselves.
func TestPushService_SendTestReachesOnlyOwnBrowsers(t *testing.T) {
	q := newTestQueries(t)
	ctx := context.Background()
	srv := newFakePushService(t)
	push := newTestPushService(t, q, srv)
	user, other := createTestUser(t, q), createTestUser(t, q)
	subscribeAt(t, q, user, srv.URL+"/phone")
	subscribeAt(t, q, user, srv.URL+"/laptop")
	subscribeAt(t, q, other, srv.URL+"/other")

	sent, err := push.SendTest(ctx, user)
	require.NoError(t, err)
	assert.Equal(t, 2, sent, "browsers the test went to")
	for _, path := range []string{"/phone", "/laptop"} {
		got := srv.take(path)
		require.Len(t, got, 1, path)
		assert.Equal(t, testPushTag, got[0].Tag, path)
	}
	assert.Empty(t, srv.take("/other"), "another user's browser got the test")

	_, err = NewPushService(q, nil, nil).SendTest(ctx, user)
	assert.ErrorIs(t, err, ErrPushDisabled, "without a VAPID key")
}
