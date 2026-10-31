package webpush

import (
	"context"
	"crypto/ecdh"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/sha256"
	"encoding/json"
	"io"
	"math/big"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

// The example of RFC 8291, section 5 and appendix A.
const (
	rfcUAPublic  = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4"
	rfcAuth      = "BTBZMqHH6r4Tts7J_aSIgg"
	rfcASPrivate = "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"
	rfcSalt      = "DGv6ra1nlYgDCS1FRnbzlw"
	rfcPlaintext = "When I grow up, I want to be a watermelon"
	rfcFinalBody = "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN"
	testEndpoint = "https://fcm.googleapis.com/fcm/send/abc"
	testSubject  = "mailto:push@example.com"
)

func mustDecode(t *testing.T, s string) []byte {
	t.Helper()
	return must.OK(decodeKey(s))(t)
}

func TestEncrypt_RFC8291Example(t *testing.T) {
	asKey := must.OK(ecdh.P256().NewPrivateKey(mustDecode(t, rfcASPrivate)))(t)
	sub := Subscription{Endpoint: testEndpoint, P256dh: rfcUAPublic, Auth: rfcAuth}
	payload := []byte(rfcPlaintext)
	got := must.OK(encrypt(sub, payload, asKey, mustDecode(t, rfcSalt)))(t)
	assert.Equal(t, rfcFinalBody, encodeKey(got))
	assert.Equal(t, rfcPlaintext, string(payload), "encrypt changed the payload")
}

func TestEncrypt_TooLarge(t *testing.T) {
	asKey, _ := ecdh.P256().NewPrivateKey(mustDecode(t, rfcASPrivate))
	sub := Subscription{Endpoint: testEndpoint, P256dh: rfcUAPublic, Auth: rfcAuth}
	_, err := encrypt(sub, make([]byte, MaxPayload), asKey, mustDecode(t, rfcSalt))
	require.NoError(t, err, "MaxPayload bytes")
	_, err = encrypt(sub, make([]byte, MaxPayload+1), asKey, mustDecode(t, rfcSalt))
	require.Error(t, err, "MaxPayload+1 bytes")
}

func TestCheckEndpoint(t *testing.T) {
	for endpoint, ok := range map[string]bool{
		"https://fcm.googleapis.com/fcm/send/abc":              true,
		"https://updates.push.services.mozilla.com/wpush/v2/x": true,
		"https://web.push.apple.com/QGx":                       true,
		"https://wns2-par02p.notify.windows.com/w/?token=x":    true,
		"http://fcm.googleapis.com/fcm/send/abc":               false,
		"https://fcm.googleapis.com:8443/x":                    false,
		"https://user@fcm.googleapis.com/x":                    false,
		"https://evilfcm.googleapis.com.example.com/x":         false,
		"https://localhost/x":                                  false,
		"https://169.254.169.254/latest/meta-data":             false,
		"not a url": false,
	} {
		if ok {
			assert.NoError(t, CheckEndpoint(endpoint), endpoint)
		} else {
			assert.Error(t, CheckEndpoint(endpoint), endpoint)
		}
	}
}

func TestCheckKeys(t *testing.T) {
	good := Subscription{Endpoint: testEndpoint, P256dh: rfcUAPublic, Auth: rfcAuth}
	require.NoError(t, good.CheckKeys(), "RFC keys")
	padded := good
	padded.Auth += "=="
	require.NoError(t, padded.CheckKeys(), "padded auth")
	for name, sub := range map[string]Subscription{
		"short auth":     {P256dh: rfcUAPublic, Auth: "BTBZMqHH"},
		"not on curve":   {P256dh: "BA" + strings.Repeat("A", 85), Auth: rfcAuth},
		"not base64":     {P256dh: "!!", Auth: rfcAuth},
		"compressed key": {P256dh: rfcUAPublic[:44], Auth: rfcAuth},
	} {
		require.ErrorIs(t, sub.CheckKeys(), ErrInvalidSubscription, name)
	}
}

func TestNewVAPID(t *testing.T) {
	priv, pub, err := GenerateKey()
	require.NoError(t, err)
	v := must.OK(NewVAPID(priv, testSubject))(t)
	assert.Equal(t, pub, v.PublicKey())
	_, err = NewVAPID(priv, "push@example.com")
	require.Error(t, err, "a subject without mailto:")
	_, err = NewVAPID("not-a-key", testSubject)
	require.Error(t, err, "a malformed key")
}

// verifyToken checks a VAPID JWT's ES256 signature against the public key
// and returns its claims.
func verifyToken(t *testing.T, token, publicKey string) map[string]any {
	t.Helper()
	parts := strings.Split(token, ".")
	require.Len(t, parts, 3, "the token's parts")
	pub := must.OK(ecdsa.ParseUncompressedPublicKey(elliptic.P256(), mustDecode(t, publicKey)))(t)
	sig := mustDecode(t, parts[2])
	require.Len(t, sig, 64, "the signature")
	digest := sha256.Sum256([]byte(parts[0] + "." + parts[1]))
	r, s := new(big.Int).SetBytes(sig[:32]), new(big.Int).SetBytes(sig[32:])
	require.True(t, ecdsa.Verify(pub, digest[:], r, s), "the token's signature does not verify")
	var claims map[string]any
	require.NoError(t, json.Unmarshal(mustDecode(t, parts[1]), &claims))
	return claims
}

func TestSend(t *testing.T) {
	priv, pub, _ := GenerateKey()
	v, _ := NewVAPID(priv, testSubject)
	var got *http.Request
	var body []byte
	status := http.StatusCreated
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got = r
		body, _ = io.ReadAll(r.Body)
		w.WriteHeader(status)
	}))
	defer srv.Close()
	sub := Subscription{Endpoint: srv.URL + "/push/abc", P256dh: rfcUAPublic, Auth: rfcAuth}

	require.NoError(t, v.Send(context.Background(), srv.Client(), sub, []byte(`{"title":"hi"}`),
		Options{TTL: time.Hour, Urgency: UrgencyLow, Topic: "reminder"}))
	for header, want := range map[string]string{
		"Content-Encoding": "aes128gcm", "TTL": "3600", "Urgency": "low", "Topic": "reminder",
	} {
		assert.Equal(t, want, got.Header.Get(header), header)
	}
	auth := got.Header.Get("Authorization")
	require.True(t, strings.HasPrefix(auth, "vapid t="), "Authorization = %q", auth)
	token, key, ok := strings.Cut(strings.TrimPrefix(auth, "vapid t="), ", k=")
	require.True(t, ok, "Authorization = %q", auth)
	require.Equal(t, pub, key, "the Authorization's key")
	claims := verifyToken(t, token, pub)
	assert.Equal(t, srv.URL, claims["aud"])
	assert.Equal(t, testSubject, claims["sub"])
	exp := time.Unix(int64(claims["exp"].(float64)), 0)
	assert.WithinRange(t, exp, time.Now(), time.Now().Add(24*time.Hour), "exp within the next 24 hours")
	// 16 salt + 4 record size + 1 + 65 key id, then the payload, its
	// delimiter and the 16-octet tag.
	assert.Len(t, body, 86+len(`{"title":"hi"}`)+1+16)

	for _, gone := range []int{http.StatusNotFound, http.StatusGone} {
		status = gone
		require.ErrorIs(t, v.Send(context.Background(), srv.Client(), sub, []byte("x"), Options{}), ErrGone, "status %d", gone)
	}
	status = http.StatusTooManyRequests
	err := v.Send(context.Background(), srv.Client(), sub, []byte("x"), Options{})
	require.Error(t, err, "status 429")
	require.NotErrorIs(t, err, ErrGone, "status 429")
}
