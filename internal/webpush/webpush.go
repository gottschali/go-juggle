// Package webpush sends Web Push messages (#224): the payload encrypted
// for one browser (RFC 8291, aes128gcm) and the request signed with the
// server's VAPID key (RFC 8292), so the browser's push service (Google's,
// Mozilla's, Apple's, Microsoft's) delivers it to the service worker.
package webpush

import (
	"bytes"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdh"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/hkdf"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"time"
)

// ErrGone is returned for a subscription the push service no longer
// knows (404 or 410): the browser unsubscribed or the subscription
// expired, so it should be forgotten.
var ErrGone = errors.New("webpush: subscription gone")

// ErrInvalidSubscription is returned for a subscription that cannot be
// pushed to: keys of the wrong size, or an endpoint that is not one of
// the browsers' push services.
var ErrInvalidSubscription = errors.New("webpush: invalid subscription")

// recordSize is the one record's size (RFC 8188): the whole message fits
// in it, so MaxPayload is what is left after the header and the tag.
const (
	recordSize = 4096
	headerSize = 16 + 4 + 1 + 65
	// MaxPayload is the largest payload one message can carry.
	MaxPayload = recordSize - headerSize - 16 - 1
)

// Subscription is what a browser's PushSubscription.toJSON() gives: where
// to send, and the keys to encrypt for (base64url).
type Subscription struct {
	Endpoint string
	P256dh   string
	Auth     string
}

// pushServices are the push services the browsers use. A subscription's
// endpoint must be on one of them (or a subdomain): the server POSTs to
// it, so an arbitrary URL would let anyone make the server call into its
// own network.
var pushServices = []string{
	"fcm.googleapis.com",        // Chrome, Edge on Android, Opera, Samsung Internet
	"android.googleapis.com",    // older Chrome subscriptions
	"push.services.mozilla.com", // Firefox
	"push.apple.com",            // Safari, and installed apps on iOS
	"notify.windows.com",        // Edge on Windows
}

// CheckEndpoint says whether endpoint is an https URL on one of the
// browsers' push services.
func CheckEndpoint(endpoint string) error {
	u, err := url.Parse(endpoint)
	if err != nil || u.Scheme != "https" || u.User != nil || u.Port() != "" {
		return fmt.Errorf("%w: the endpoint is not an https URL", ErrInvalidSubscription)
	}
	host := strings.ToLower(u.Hostname())
	for _, s := range pushServices {
		if host == s || strings.HasSuffix(host, "."+s) {
			return nil
		}
	}
	return fmt.Errorf("%w: %s is not a known push service", ErrInvalidSubscription, host)
}

// decodeKey decodes a base64url key, with or without padding, as browsers
// and the RFCs write them.
func decodeKey(s string) ([]byte, error) {
	return base64.RawURLEncoding.DecodeString(strings.TrimRight(s, "="))
}

func encodeKey(b []byte) string { return base64.RawURLEncoding.EncodeToString(b) }

// CheckKeys says whether a subscription's keys have the sizes RFC 8291
// asks for: a P-256 public key and a 16-octet authentication secret.
func (s Subscription) CheckKeys() error {
	pub, err := decodeKey(s.P256dh)
	if err != nil {
		return fmt.Errorf("%w: p256dh is not base64url", ErrInvalidSubscription)
	}
	if _, err := ecdh.P256().NewPublicKey(pub); err != nil {
		return fmt.Errorf("%w: p256dh is not a P-256 public key", ErrInvalidSubscription)
	}
	auth, err := decodeKey(s.Auth)
	if err != nil || len(auth) != 16 {
		return fmt.Errorf("%w: auth is not a 16-octet secret", ErrInvalidSubscription)
	}
	return nil
}

// encrypt is RFC 8291's message encryption for one record: the
// application server's key pair asKey and salt are random in Send, and
// fixed in the tests to check against the RFC's example.
func encrypt(sub Subscription, payload []byte, asKey *ecdh.PrivateKey, salt []byte) ([]byte, error) {
	if len(payload) > MaxPayload {
		return nil, fmt.Errorf("webpush: payload of %d bytes is over %d", len(payload), MaxPayload)
	}
	uaRaw, err := decodeKey(sub.P256dh)
	if err != nil {
		return nil, fmt.Errorf("%w: p256dh: %w", ErrInvalidSubscription, err)
	}
	uaPublic, err := ecdh.P256().NewPublicKey(uaRaw)
	if err != nil {
		return nil, fmt.Errorf("%w: p256dh: %w", ErrInvalidSubscription, err)
	}
	authSecret, err := decodeKey(sub.Auth)
	if err != nil {
		return nil, fmt.Errorf("%w: auth: %w", ErrInvalidSubscription, err)
	}
	ecdhSecret, err := asKey.ECDH(uaPublic)
	if err != nil {
		return nil, fmt.Errorf("webpush: ecdh: %w", err)
	}
	asPublic := asKey.PublicKey().Bytes()

	// The shared secret combined with the browser's auth secret (3.3), then
	// the content key and nonce from it and the salt (RFC 8188, 2.2).
	keyInfo := append(append([]byte("WebPush: info\x00"), uaRaw...), asPublic...)
	ikm, err := hkdf.Key(sha256.New, ecdhSecret, authSecret, string(keyInfo), 32)
	if err != nil {
		return nil, err
	}
	cek, err := hkdf.Key(sha256.New, ikm, salt, "Content-Encoding: aes128gcm\x00", 16)
	if err != nil {
		return nil, err
	}
	nonce, err := hkdf.Key(sha256.New, ikm, salt, "Content-Encoding: nonce\x00", 12)
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(cek)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}

	// The header (salt, record size, the sender's public key as key id),
	// then the one record: the payload and its last-record delimiter.
	out := make([]byte, 0, headerSize+len(payload)+1+gcm.Overhead())
	out = append(out, salt...)
	out = binary.BigEndian.AppendUint32(out, recordSize)
	out = append(out, byte(len(asPublic)))
	out = append(out, asPublic...)
	return gcm.Seal(out, nonce, append(slices.Clip(payload), 0x02), nil), nil
}

// VAPID is the server's identity to the push services (RFC 8292): a P-256
// key whose public half the browsers subscribe with, and a contact.
type VAPID struct {
	key     *ecdsa.PrivateKey
	subject string
}

// NewVAPID reads the private key (32 octets, base64url) and the subject,
// a mailto: or https: contact for the push services' operators.
func NewVAPID(privateKey, subject string) (*VAPID, error) {
	raw, err := decodeKey(privateKey)
	if err != nil {
		return nil, fmt.Errorf("webpush: the VAPID private key is not base64url: %w", err)
	}
	key, err := ecdsa.ParseRawPrivateKey(elliptic.P256(), raw)
	if err != nil {
		return nil, fmt.Errorf("webpush: the VAPID private key: %w", err)
	}
	if !strings.HasPrefix(subject, "mailto:") && !strings.HasPrefix(subject, "https://") {
		return nil, errors.New("webpush: the VAPID subject is neither a mailto: nor an https: URL")
	}
	return &VAPID{key: key, subject: subject}, nil
}

// GenerateKey makes a new VAPID key pair, base64url: the private key for
// NewVAPID, and the public one the browsers subscribe with.
func GenerateKey() (privateKey, publicKey string, err error) {
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return "", "", err
	}
	priv, err := key.Bytes()
	if err != nil {
		return "", "", err
	}
	pub, err := key.PublicKey.Bytes()
	if err != nil {
		return "", "", err
	}
	return encodeKey(priv), encodeKey(pub), nil
}

// PublicKey is the application server key a browser subscribes with
// (pushManager.subscribe's applicationServerKey), base64url.
func (v *VAPID) PublicKey() string {
	pub, err := v.key.PublicKey.Bytes()
	if err != nil {
		// A key ParseRawPrivateKey accepted is on the curve.
		panic(err)
	}
	return encodeKey(pub)
}

// token is the signed JWT for one push service (its origin is the
// audience), valid for 12 hours.
func (v *VAPID) token(endpoint string, now time.Time) (string, error) {
	u, err := url.Parse(endpoint)
	if err != nil {
		return "", err
	}
	header := encodeKey([]byte(`{"typ":"JWT","alg":"ES256"}`))
	claims, err := json.Marshal(map[string]any{
		"aud": u.Scheme + "://" + u.Host,
		"exp": now.Add(12 * time.Hour).Unix(),
		"sub": v.subject,
	})
	if err != nil {
		return "", err
	}
	signed := header + "." + encodeKey(claims)
	digest := sha256.Sum256([]byte(signed))
	r, s, err := ecdsa.Sign(rand.Reader, v.key, digest[:])
	if err != nil {
		return "", err
	}
	// ES256's signature is r and s as 32 octets each, not ASN.1.
	sig := make([]byte, 64)
	r.FillBytes(sig[:32])
	s.FillBytes(sig[32:])
	return signed + "." + encodeKey(sig), nil
}

// Urgency is how soon the push service should deliver (RFC 8030, 5.3):
// a phone saving battery holds back the less urgent.
type Urgency string

const (
	// UrgencyLow is for news that can wait for the phone to wake anyway.
	UrgencyLow Urgency = "low"
	// UrgencyNormal is for what the user asked to be told at a time.
	UrgencyNormal Urgency = "normal"
)

// Options are the delivery headers of one message.
type Options struct {
	// TTL is how long the push service keeps the message for a browser
	// that is offline; 0 delivers only to one online now.
	TTL     time.Duration
	Urgency Urgency
	// Topic replaces an undelivered message with the same topic, so a
	// phone that was off gets the latest reminder, not each one.
	Topic string
}

// Send encrypts payload for sub and posts it to sub's push service.
// ErrGone means the subscription is no more.
func (v *VAPID) Send(ctx context.Context, client *http.Client, sub Subscription, payload []byte, opts Options) error {
	asKey, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		return err
	}
	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		return err
	}
	body, err := encrypt(sub, payload, asKey, salt)
	if err != nil {
		return err
	}
	token, err := v.token(sub.Endpoint, time.Now())
	if err != nil {
		return fmt.Errorf("webpush: token: %w", err)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, sub.Endpoint, bytes.NewReader(body))
	if err != nil {
		return fmt.Errorf("webpush: %w", err)
	}
	req.Header.Set("Content-Type", "application/octet-stream")
	req.Header.Set("Content-Encoding", "aes128gcm")
	req.Header.Set("TTL", strconv.Itoa(int(opts.TTL.Seconds())))
	req.Header.Set("Authorization", "vapid t="+token+", k="+v.PublicKey())
	if opts.Urgency != "" {
		req.Header.Set("Urgency", string(opts.Urgency))
	}
	if opts.Topic != "" {
		req.Header.Set("Topic", opts.Topic)
	}
	resp, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("webpush: send: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	switch {
	case resp.StatusCode == http.StatusNotFound || resp.StatusCode == http.StatusGone:
		return ErrGone
	case resp.StatusCode >= 300:
		detail, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		return fmt.Errorf("webpush: the push service answered %s: %s", resp.Status, bytes.TrimSpace(detail))
	}
	return nil
}
