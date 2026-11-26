package main

import (
	"bufio"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"

	"github.com/google/uuid"
	"github.com/spf13/cobra"
	"golang.org/x/term"

	"github.com/gottschali/go-juggle/internal/apiwire"
	"github.com/gottschali/go-juggle/pkg/prelude"
)

// trickLabel is how a trick is named in a line of output.
func trickLabel(t apiwire.TrickBody) string {
	name, ss := prelude.Deref(t.Name), prelude.Deref(t.Siteswap)
	switch {
	case name != "" && ss != "" && name != ss:
		return name + " (" + ss + ")"
	case name != "":
		return name
	default:
		return ss
	}
}

// newID mints the id of a row a request creates, a UUIDv7 as the API wants.
func newID() (apiwire.NewID, error) {
	u, err := uuid.NewV7()
	if err != nil {
		return apiwire.NewID{}, err
	}
	return apiwire.NewID{Bytes: u, Valid: true}, nil
}

// accountCommands are the commands for an account's data on a server.
func accountCommands() []*cobra.Command {
	cmds := []*cobra.Command{newLoginCmd(), newLogoutCmd(), newWhoamiCmd(), newTricksCmd(), newPracticeCmd()}
	for _, c := range cmds {
		addServerFlag(c)
	}
	return cmds
}

func newLoginCmd() *cobra.Command {
	var email string
	var passwordStdin bool
	cmd := &cobra.Command{
		Use:   "login",
		Short: "Log in to a go-juggle server, for the tricks and practice commands.",
		Long: `Log in to a go-juggle server with the account's email and password. The
session it makes is kept in the config file (` + "$" + envConfig + `, or go-juggle/cli.json in
the user's config directory), readable by the user alone, until logout.

Examples:
  siteswap-cli login --email me@example.com
  siteswap-cli login --server http://localhost:8080 --email dev@example.com
  echo "$PASSWORD" | siteswap-cli login --email me@example.com --password-stdin`,
		Args:        cobra.NoArgs,
		Annotations: mirrors("", "login"),
		RunE: func(cmd *cobra.Command, _ []string) error {
			c, cfg, err := newClient()
			if err != nil {
				return err
			}
			in := bufio.NewReader(cmd.InOrStdin())
			if email == "" {
				if passwordStdin {
					return errors.New("--password-stdin needs --email")
				}
				stderr(cmd).Printf("Email: ")
				if email, err = readLine(in); err != nil {
					return err
				}
			}
			password, err := readPassword(cmd, in, passwordStdin)
			if err != nil {
				return err
			}
			c.session = ""
			var user apiwire.LoginOutputBody
			resp, err := c.do(cmd.Context(), http.MethodPost, "/auth/login", nil,
				apiwire.CredentialsInputBody{Email: email, Password: password}, &user, nil)
			if err != nil {
				var notLoggedIn notLoggedInError
				if errors.As(err, &notLoggedIn) {
					return errors.New("wrong email or password")
				}
				return err
			}
			var session string
			for _, ck := range resp.Cookies() {
				if ck.Name == sessionCookieName {
					session = ck.Value
				}
			}
			if session == "" {
				return fmt.Errorf("%s logged in but sent no session", c.server)
			}
			// The session kept for another server would be lost, and live on
			// there until it expires: end it, as logout would.
			if cfg.Session != "" && cfg.Server != c.server {
				old := &client{server: cfg.Server, session: cfg.Session, http: c.http}
				if _, err := old.do(cmd.Context(), http.MethodPost, "/auth/logout", nil, nil, nil, nil); err != nil {
					stderr(cmd).Printf("Could not log out of %s: %v\n", cfg.Server, err)
				}
			}
			cfg.Server, cfg.Email, cfg.Session = c.server, user.Email, session
			if err := cfg.save(); err != nil {
				return fmt.Errorf("logged in, but could not keep the session: %w", err)
			}
			o := stdout(cmd)
			o.Printf("Logged in to %s as %s\n", c.server, user.Email)
			return o.err
		},
	}
	cmd.Flags().StringVar(&email, "email", "", "The account's email (asked for when not given)")
	cmd.Flags().BoolVar(&passwordStdin, "password-stdin", false, "Read the password from stdin")
	return cmd
}

func readLine(r *bufio.Reader) (string, error) {
	line, err := r.ReadString('\n')
	if err != nil && (!errors.Is(err, io.EOF) || line == "") {
		return "", fmt.Errorf("read: %w", err)
	}
	return strings.TrimRight(line, "\r\n"), nil
}

// readPassword reads the password without echoing it on a terminal.
func readPassword(cmd *cobra.Command, in *bufio.Reader, fromStdin bool) (string, error) {
	if f, ok := cmd.InOrStdin().(*os.File); ok && !fromStdin && term.IsTerminal(int(f.Fd())) {
		stderr(cmd).Printf("Password: ")
		b, err := term.ReadPassword(int(f.Fd()))
		stderr(cmd).Println()
		return string(b), err
	}
	return readLine(in)
}

func newLogoutCmd() *cobra.Command {
	return &cobra.Command{
		Use:         "logout",
		Short:       "End the session login made, and forget it.",
		Args:        cobra.NoArgs,
		Annotations: mirrors("", "logout"),
		RunE: func(cmd *cobra.Command, _ []string) error {
			c, cfg, err := newClient()
			if err != nil {
				return err
			}
			if c.session == "" {
				return notLoggedInError{server: c.server}
			}
			// Forgotten here even when the server cannot be told, so the
			// token does not stay on disk.
			_, callErr := c.do(cmd.Context(), http.MethodPost, "/auth/logout", nil, nil, nil, nil)
			cfg.Session, cfg.Email = "", ""
			if err := cfg.save(); err != nil {
				return err
			}
			var notLoggedIn notLoggedInError
			if callErr != nil && !errors.As(callErr, &notLoggedIn) {
				return fmt.Errorf("forgot the session, but %s was not told: %w", c.server, callErr)
			}
			o := stdout(cmd)
			o.Printf("Logged out of %s\n", c.server)
			return o.err
		},
	}
}

func newWhoamiCmd() *cobra.Command {
	var asJSON bool
	cmd := &cobra.Command{
		Use:         "whoami",
		Short:       "Print the account logged in to.",
		Args:        cobra.NoArgs,
		Annotations: mirrors("", "get-current-user"),
		RunE: func(cmd *cobra.Command, _ []string) error {
			c, _, err := newClient()
			if err != nil {
				return err
			}
			var user apiwire.UserOutputBody
			var raw []byte
			resp, err := c.do(cmd.Context(), http.MethodGet, "/auth/me", nil, nil, &user, &raw)
			if err != nil {
				return err
			}
			// The server answers 204 when the session is no one's.
			if resp.StatusCode == http.StatusNoContent || !user.ID.Valid {
				return notLoggedInError{server: c.server}
			}
			o := stdout(cmd)
			if asJSON {
				return printRaw(o, raw)
			}
			o.Printf("%s (%s) on %s\n", user.Username, user.Email, c.server)
			return o.err
		},
	}
	addJSONFlag(cmd, &asJSON)
	return cmd
}
