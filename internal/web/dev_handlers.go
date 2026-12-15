package web

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// The Library of Juggling animation review (the app's Dev menu,
// apps/web/src/components/AnimationReview.tsx) reads and saves its data
// through these routes. They write a file in the repository, so they exist
// only when the server is started for development (Deps.DevReviewFile, set
// by GOJUGGLE_DEV=1 in `make run`), and answer only requests from this
// machine. They are not part of the API: no OpenAPI, no types.

const (
	devReviewPath = apiBase + "/dev/loj-review"
	devGifPath    = apiBase + "/dev/loj-gif"
	// Only the site's GIF folder is fetched.
	lojGifPrefix = "https://libraryofjuggling.com/JugglingGifs/"
	// A review entry is a trick's settings and a comment: well under this.
	maxReviewBody = 1 << 20
)

func registerDevRoutes(mux *http.ServeMux, dataFile, gifCache string) {
	mux.HandleFunc("GET "+devReviewPath, local(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		http.ServeFile(w, r, dataFile)
	}))
	mux.HandleFunc("POST "+devReviewPath, local(func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Slug  string          `json:"slug"`
			Entry json.RawMessage `json:"entry"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, maxReviewBody)).Decode(&req); err != nil || req.Slug == "" || !bytes.HasPrefix(bytes.TrimSpace(req.Entry), []byte("{")) {
			devError(w, http.StatusBadRequest, "want {slug, entry}")
			return
		}
		text, err := os.ReadFile(dataFile)
		if err != nil {
			devError(w, http.StatusInternalServerError, err.Error())
			return
		}
		out, err := withReviewEntry(string(text), req.Slug, req.Entry)
		if err != nil {
			devError(w, http.StatusBadRequest, err.Error())
			return
		}
		if err := os.WriteFile(dataFile, []byte(out), 0o644); err != nil { //nolint:gosec // a tracked file in the repository, as git writes it
			devError(w, http.StatusInternalServerError, err.Error())
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte("{}"))
	}))
	// libraryofjuggling.com sends no CORS header, so the page can show a
	// trick's GIF but not decode its frames: this fetches it for the page,
	// and keeps it on disk after the first time.
	mux.HandleFunc("GET "+devGifPath, local(func(w http.ResponseWriter, r *http.Request) {
		url := r.URL.Query().Get("url")
		gif, err := lojGif(url, gifCache)
		if err != nil {
			devError(w, http.StatusBadGateway, err.Error())
			return
		}
		w.Header().Set("Content-Type", "image/gif")
		_, _ = w.Write(gif)
	}))
}

// local answers only requests from this machine: the dev routes write
// files and fetch pages, which nothing else should be able to make it do.
func local(h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		host, _, err := net.SplitHostPort(r.RemoteAddr)
		if ip := net.ParseIP(host); err != nil || ip == nil || !ip.IsLoopback() {
			devError(w, http.StatusForbidden, "dev routes answer this machine only")
			return
		}
		h(w, r)
	}
}

func devError(w http.ResponseWriter, status int, detail string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"detail": detail})
}

func lojGif(url, cacheDir string) ([]byte, error) {
	if !strings.HasPrefix(url, lojGifPrefix) || strings.Contains(url, "..") {
		return nil, errors.New("not a Library of Juggling GIF")
	}
	file := filepath.Join(cacheDir, strings.ReplaceAll(strings.TrimPrefix(url, lojGifPrefix), "/", "__"))
	if b, err := os.ReadFile(file); err == nil { //nolint:gosec // a name made from the checked URL, inside the cache folder
		return b, nil
	}
	client := &http.Client{Timeout: 30 * time.Second}
	res, err := client.Get(url) //nolint:noctx // a dev tool, bounded by the client's timeout
	if err != nil {
		return nil, err
	}
	defer func() { _ = res.Body.Close() }()
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("%s: %s", url, res.Status)
	}
	b, err := io.ReadAll(io.LimitReader(res.Body, 32<<20))
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(cacheDir, 0o750); err == nil {
		_ = os.WriteFile(file, b, 0o600)
	}
	return b, nil
}

// withReviewEntry is the data file's text with slug's line holding entry
// instead, written the way the file writes every trick: one line,
// `{"a": 1, "b": [2, 3]}`, its keys in the order they came. Only that
// line changes, so a review is a one-line diff to commit.
func withReviewEntry(text, slug string, entry json.RawMessage) (string, error) {
	key, err := json.Marshal(slug)
	if err != nil {
		return "", err
	}
	prefix := "    " + string(key) + ": "
	lines := strings.Split(text, "\n")
	at := -1
	for i, l := range lines {
		if strings.HasPrefix(l, prefix) {
			at = i
			break
		}
	}
	if at < 0 {
		return "", fmt.Errorf("no trick %s in the data", slug)
	}
	value, err := spacedJSON(entry)
	if err != nil {
		return "", err
	}
	comma := ""
	if strings.HasSuffix(lines[at], ",") {
		comma = ","
	}
	lines[at] = prefix + value + comma
	out := strings.Join(lines, "\n")
	if !json.Valid([]byte(out)) {
		return "", errors.New("the entry would break the data file")
	}
	return out, nil
}

// spacedJSON writes raw as the data file does: ", " between items, ": "
// after keys, keys in their order, non-ASCII as it is.
func spacedJSON(raw json.RawMessage) (string, error) {
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.UseNumber()
	var b strings.Builder
	if err := writeSpaced(dec, &b); err != nil {
		return "", err
	}
	if _, err := dec.Token(); err != io.EOF {
		return "", errors.New("one JSON value expected")
	}
	return b.String(), nil
}

func writeSpaced(dec *json.Decoder, b *strings.Builder) error {
	tok, err := dec.Token()
	if err != nil {
		return err
	}
	switch t := tok.(type) {
	case json.Delim:
		closing := map[json.Delim]string{'{': "}", '[': "]"}[t]
		b.WriteString(t.String())
		for first := true; dec.More(); first = false {
			if !first {
				b.WriteString(", ")
			}
			if t == '{' {
				k, err := dec.Token()
				if err != nil {
					return err
				}
				writeString(b, k.(string))
				b.WriteString(": ")
			}
			if err := writeSpaced(dec, b); err != nil {
				return err
			}
		}
		if _, err := dec.Token(); err != nil { // the closing delimiter
			return err
		}
		b.WriteString(closing)
	case string:
		writeString(b, t)
	case json.Number:
		b.WriteString(t.String())
	case bool:
		fmt.Fprint(b, t)
	case nil:
		b.WriteString("null")
	}
	return nil
}

// writeString quotes s as JSON without escaping <, > and & or non-ASCII,
// as the data file has them.
func writeString(b *strings.Builder, s string) {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	_ = enc.Encode(s)
	b.WriteString(strings.TrimSuffix(buf.String(), "\n"))
}
