package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/spf13/cobra"
)

// The commands for an account's data (login, tricks, practice) talk to a
// go-juggle server over its API, as the web app does (#358). The server and
// the session the login made are kept in a config file.

// defaultServer is the server the commands talk to unless told otherwise.
const defaultServer = "https://juggle.ch"

// sessionCookieName is the cookie the server keeps a login in.
const sessionCookieName = "session"

// Environment variables the account commands read.
const (
	// envServer names the server, over the config file's.
	envServer = "GOJUGGLE_SERVER"
	// envConfig is the config file's path, over the default one.
	envConfig = "GOJUGGLE_CONFIG"
)

// config is what the CLI keeps between runs: the server it logged in to,
// and the session token that login gave.
type config struct {
	Server  string `json:"server,omitempty"`
	Email   string `json:"email,omitempty"`
	Session string `json:"session,omitempty"`
}

func configPath() (string, error) {
	if p := os.Getenv(envConfig); p != "" {
		return p, nil
	}
	dir, err := os.UserConfigDir()
	if err != nil {
		return "", fmt.Errorf("no config directory: %w (set %s)", err, envConfig)
	}
	return filepath.Join(dir, "go-juggle", "cli.json"), nil
}

func loadConfig() (config, error) {
	var c config
	path, err := configPath()
	if err != nil {
		return c, err
	}
	b, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return c, nil
	}
	if err != nil {
		return c, err
	}
	if err := json.Unmarshal(b, &c); err != nil {
		return c, fmt.Errorf("read %s: %w", path, err)
	}
	return c, nil
}

// save writes the config readable by the user alone: it holds a session
// token, which is as good as the password until it expires.
func (c config) save() error {
	path, err := configPath()
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return err
	}
	b, err := json.MarshalIndent(c, "", "  ")
	if err != nil {
		return err
	}
	// A new file, renamed over the old one, so the token is never in a file
	// someone else can read: WriteFile keeps an existing file's mode.
	f, err := os.CreateTemp(filepath.Dir(path), ".cli-*.json")
	if err != nil {
		return err
	}
	defer func() { _ = os.Remove(f.Name()) }()
	if _, err := f.Write(append(b, '\n')); err != nil {
		_ = f.Close()
		return err
	}
	if err := f.Close(); err != nil {
		return err
	}
	return os.Rename(f.Name(), path)
}

// client calls a go-juggle server's API.
type client struct {
	server  string
	session string
	http    *http.Client
}

// serverFlag is the --server the account commands share.
var serverFlag string

// addServerFlag adds --server to a group of account commands.
func addServerFlag(cmd *cobra.Command) {
	cmd.PersistentFlags().StringVar(&serverFlag, "server", "",
		"The go-juggle server, e.g. http://localhost:8080 (default the one logged in to, then $"+
			envServer+", then "+defaultServer+")")
}

// newClient is a client for the server the flags, the environment or the
// config name, with the config's session if it is for that server.
func newClient() (*client, config, error) {
	cfg, err := loadConfig()
	if err != nil {
		return nil, cfg, err
	}
	server := serverFlag
	if server == "" {
		server = os.Getenv(envServer)
	}
	if server == "" {
		server = cfg.Server
	}
	if server == "" {
		server = defaultServer
	}
	server, err = normalizeServer(server)
	if err != nil {
		return nil, cfg, err
	}
	c := &client{server: server, http: &http.Client{Timeout: 30 * time.Second}}
	if cfg.Server == server {
		c.session = cfg.Session
	}
	return c, cfg, nil
}

// normalizeServer checks a server URL and drops a trailing slash. Plain
// http is for a server on this machine only: anywhere else the session
// token would cross the network in the clear.
func normalizeServer(s string) (string, error) {
	u, err := url.Parse(strings.TrimRight(s, "/"))
	if err != nil || u.Host == "" {
		return "", fmt.Errorf("invalid server %q: give it as https://host", s)
	}
	switch u.Scheme {
	case "https":
	case "http":
		host := u.Hostname()
		if ip := net.ParseIP(host); host != "localhost" && (ip == nil || !ip.IsLoopback()) {
			return "", fmt.Errorf("refusing plain http to %s: the session would travel unencrypted; use https", host)
		}
	default:
		return "", fmt.Errorf("invalid server %q: give it as https://host", s)
	}
	return u.String(), nil
}

// apiError is an error response of the API (huma's problem details).
type apiError struct {
	Status int
	Title  string `json:"title"`
	Detail string `json:"detail"`
	Errors []struct {
		Message  string `json:"message"`
		Location string `json:"location"`
	} `json:"errors"`
}

func (e *apiError) Error() string {
	msg := e.Detail
	if msg == "" {
		msg = e.Title
	}
	if msg == "" {
		msg = http.StatusText(e.Status)
	}
	for _, d := range e.Errors {
		msg += "; " + strings.TrimPrefix(d.Location+": ", ": ") + d.Message
	}
	return msg
}

// notLoggedInError is the error of a request the server wants a login for.
type notLoggedInError struct{ server string }

func (e notLoggedInError) Error() string {
	return "not logged in to " + e.server + ": run siteswap-cli login"
}

// do sends a request to the API and decodes the response into out (when
// not nil). raw, when not nil, is given the response body as it came.
func (c *client) do(
	ctx context.Context, method, path string, query url.Values, body, out any, raw *[]byte,
) (*http.Response, error) {
	u := c.server + "/api/v1" + path
	if len(query) > 0 {
		u += "?" + query.Encode()
	}
	var reader io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return nil, err
		}
		reader = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, u, reader)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", "application/json")
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if c.session != "" {
		req.AddCookie(&http.Cookie{Name: sessionCookieName, Value: c.session})
	}
	resp, err := c.http.Do(req)
	if err != nil {
		return nil, err
	}
	defer func() { _ = resp.Body.Close() }()
	b, err := io.ReadAll(resp.Body)
	if err != nil {
		return resp, err
	}
	if resp.StatusCode == http.StatusUnauthorized {
		return resp, notLoggedInError{server: c.server}
	}
	if resp.StatusCode >= 400 {
		e := &apiError{Status: resp.StatusCode}
		_ = json.Unmarshal(b, e)
		return resp, e
	}
	if raw != nil {
		*raw = b
	}
	if out != nil && len(b) > 0 {
		if err := json.Unmarshal(b, out); err != nil {
			return resp, fmt.Errorf("unexpected answer from %s: %w", c.server, err)
		}
	}
	return resp, nil
}

// get is do for a GET.
func (c *client) get(ctx context.Context, path string, query url.Values, out any, raw *[]byte) error {
	_, err := c.do(ctx, http.MethodGet, path, query, nil, out, raw)
	return err
}

// printRaw prints a response body as indented JSON, for --json.
func printRaw(o *printer, raw []byte) error {
	var buf bytes.Buffer
	if err := json.Indent(&buf, raw, "", "  "); err != nil {
		return err
	}
	o.Println(buf.String())
	return o.err
}
