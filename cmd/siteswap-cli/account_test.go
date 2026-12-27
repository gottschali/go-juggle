package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/db/dbtest"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/gottschali/go-juggle/internal/web"
)

func TestMain(m *testing.M) { os.Exit(dbtest.Main(m)) }

// accountServer is a server on a database of its own, with one account,
// and the CLI's config pointed at a file of the test's own.
func accountServer(t *testing.T) (url, email, password string) {
	t.Helper()
	pool := dbtest.NewPool(t)
	srv := httptest.NewServer(web.NewHandler(web.Deps{Queries: dbgen.New(pool), DB: pool}))
	t.Cleanup(srv.Close)
	t.Setenv(envConfig, filepath.Join(t.TempDir(), "cli.json"))
	t.Setenv(envServer, "")
	serverFlag = ""

	email, password = "cli@example.com", "a long cli password"
	body := must.OK(json.Marshal(map[string]string{"email": email, "username": "cliuser", "password": password}))(t)
	resp := must.OK(http.Post(srv.URL+"/api/v1/auth/register", "application/json", bytes.NewReader(body)))(t)
	require.Less(t, resp.StatusCode, 300, "register")
	require.NoError(t, resp.Body.Close())
	return srv.URL, email, password
}

// cli runs the CLI with stdin and returns what it printed, or its error.
func cli(t *testing.T, stdin string, args ...string) (string, error) {
	t.Helper()
	serverFlag = ""
	root := newRootCmd()
	var out bytes.Buffer
	root.SetOut(&out)
	root.SetErr(&bytes.Buffer{})
	root.SetIn(strings.NewReader(stdin))
	root.SetArgs(args)
	err := root.Execute()
	return out.String(), err
}

func cliOK(t *testing.T, args ...string) string {
	t.Helper()
	out, err := cli(t, "", args...)
	require.NoError(t, err, "siteswap-cli %s", strings.Join(args, " "))
	return out
}

var uuidPattern = regexp.MustCompile(`[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}`)

func TestTricksAndPractice(t *testing.T) {
	server, email, password := accountServer(t)

	t.Run("needs a login", func(t *testing.T) {
		_, err := cli(t, "", "tricks", "list", "--server", server)
		require.ErrorAs(t, err, new(notLoggedInError))
	})

	t.Run("a wrong password", func(t *testing.T) {
		_, err := cli(t, "not it\n", "login", "--server", server, "--email", email, "--password-stdin")
		require.EqualError(t, err, "wrong email or password")
	})

	out, err := cli(t, password+"\n", "login", "--server", server, "--email", email, "--password-stdin")
	require.NoError(t, err)
	assert.Contains(t, out, "Logged in to "+server+" as "+email)

	t.Run("the config is the user's alone, even one there before", func(t *testing.T) {
		require.NoError(t, os.Chmod(os.Getenv(envConfig), 0o644))
		_, err := cli(t, password+"\n", "login", "--server", server, "--email", email, "--password-stdin")
		require.NoError(t, err)
		info := must.OK(os.Stat(os.Getenv(envConfig)))(t)
		assert.Equal(t, os.FileMode(0o600), info.Mode().Perm())
	})

	t.Run("the config keeps the session, for the user alone", func(t *testing.T) {
		cfg := must.OK(loadConfig())(t)
		assert.Equal(t, server, cfg.Server)
		assert.NotEmpty(t, cfg.Session)
		info := must.OK(os.Stat(os.Getenv(envConfig)))(t)
		assert.Equal(t, os.FileMode(0o600), info.Mode().Perm())
	})

	assert.Contains(t, cliOK(t, "whoami"), "cliuser ("+email+")")
	assert.Contains(t, cliOK(t, "tricks", "list"), "No tricks yet")

	added := cliOK(t, "tricks", "add", "441", "--name", "Backcrosses", "--difficulty", "4")
	assert.Contains(t, added, "Added Backcrosses (441)")
	trickID := uuidPattern.FindString(added)
	require.NotEmpty(t, trickID)

	list := cliOK(t, "tricks", "list")
	assert.Contains(t, list, trickID)
	assert.Contains(t, list, "Backcrosses")

	t.Run("search", func(t *testing.T) {
		cliOK(t, "tricks", "add", "--name", "Mills mess", "--props", "3")
		found := cliOK(t, "tricks", "list", "--search", "MILLS")
		assert.Contains(t, found, "Mills mess")
		assert.NotContains(t, found, "Backcrosses")
		assert.Contains(t, cliOK(t, "tricks", "list", "--props", "4"), "No tricks match")
	})

	t.Run("edit changes what it is told, and nothing else", func(t *testing.T) {
		assert.Contains(t, cliOK(t, "tricks", "edit", "441", "--description", "outside throws", "--difficulty", "5"),
			"Updated Backcrosses (441)")
		shown := cliOK(t, "tricks", "show", "441")
		assert.Contains(t, shown, "Description: outside throws")
		assert.Contains(t, shown, "Difficulty:  5")
		assert.Contains(t, shown, "Name:        Backcrosses")
		cliOK(t, "tricks", "edit", "441", "--description", "")
		assert.NotContains(t, cliOK(t, "tricks", "show", "441"), "Description:")
		_, err := cli(t, "", "tricks", "edit", "441")
		require.Error(t, err)
		_, err = cli(t, "", "tricks", "edit", "441", "--server", server, "--json")
		require.ErrorContains(t, err, "say what to change")
	})

	t.Run("a trick by its siteswap, or a rotation of it", func(t *testing.T) {
		assert.Contains(t, cliOK(t, "tricks", "show", "441"), "ID:          "+trickID)
		assert.Contains(t, cliOK(t, "tricks", "show", "414"), "ID:          "+trickID)
	})

	t.Run("a pattern with no trick", func(t *testing.T) {
		_, err := cli(t, "", "practice", "log", "531", "--catches", "3")
		require.ErrorContains(t, err, "you have no trick for 531")
	})

	assert.Contains(t, cliOK(t, "practice", "log", "441", "--catches", "42"), "Logged 42 catches of 441")
	assert.Contains(t, cliOK(t, "practice", "log", trickID, "--seconds", "1m30s", "--side", "left"),
		"Logged 1m30s, left hand of "+trickID)
	assert.Contains(t, cliOK(t, "practice", "log", "441", "-c", "120", "-s", "45", "--at", "2026-01-02 18:30"),
		"Logged 120 catches in 45s of 441")
	assert.Contains(t, cliOK(t, "practice", "log", "531", "--catches", "7", "--add"), "Logged 7 catches of 531")

	t.Run("the logs are the web app's", func(t *testing.T) {
		var logs []map[string]any
		require.NoError(t, json.Unmarshal([]byte(cliOK(t, "practice", "list", "--trick", "441", "--json")), &logs))
		require.Len(t, logs, 3)
		for _, l := range logs {
			assert.Equal(t, "observation", l["grain"])
			assert.InDelta(t, 1, l["attempts"], 0)
			assert.Equal(t, l["sumValue"], l["maxValue"])
			assert.Equal(t, l["sumValue"], l["minValue"])
		}
		both := logs[len(logs)-1]
		assert.Equal(t, "catches", both["metric"])
		assert.InDelta(t, 45, both["durationSeconds"], 0)
		performed := must.OK(time.Parse(time.RFC3339, both["performedAt"].(string)))(t)
		assert.Equal(t, time.Date(2026, 1, 2, 18, 30, 0, 0, time.Local).UTC(), performed.UTC())
	})

	listed := cliOK(t, "practice", "list")
	assert.Equal(t, 4, strings.Count(listed, "\n"), listed)
	assert.Contains(t, listed, "Backcrosses (441)")
	assert.Contains(t, cliOK(t, "practice", "list", "--before", "2026-02-01"), "120 catches in 45s")
	assert.Equal(t, 1, strings.Count(cliOK(t, "practice", "list", "--offset", "3"), "\n"))
	assert.Contains(t, cliOK(t, "tricks", "show", "441"), "Latest practice:")

	t.Run("refuses a run it cannot log", func(t *testing.T) {
		for _, args := range [][]string{
			{"practice", "log", "441"},
			{"practice", "log", "441", "--catches", "-1"},
			{"practice", "log", "441", "--seconds", "soon"},
			{"practice", "log", "441", "--catches", "3", "--side", "middle"},
			{"practice", "log", "441", "--catches", "3", "--at", "yesterday"},
		} {
			_, err := cli(t, "", args...)
			require.Error(t, err, "%v", args)
		}
	})

	logID := uuidPattern.FindString(listed)
	assert.Contains(t, cliOK(t, "practice", "delete", logID), "Deleted "+logID)
	assert.Equal(t, 3, strings.Count(cliOK(t, "practice", "list"), "\n"))

	t.Run("delete asks first, naming the trick", func(t *testing.T) {
		_, err := cli(t, "n\n", "tricks", "delete", "315")
		require.EqualError(t, err, "not deleted")
		out, err := cli(t, "y\n", "tricks", "delete", "315")
		require.NoError(t, err)
		assert.Contains(t, out, "Deleted 531 (")
	})
	assert.NotContains(t, cliOK(t, "tricks", "list"), "531")

	assert.Contains(t, cliOK(t, "logout"), "Logged out of "+server)
	assert.Empty(t, must.OK(loadConfig())(t).Session)
	_, err = cli(t, "", "whoami")
	require.ErrorAs(t, err, new(notLoggedInError))
}

func TestNormalizeServer(t *testing.T) {
	for in, want := range map[string]string{
		"https://juggle.ch/":     "https://juggle.ch",
		"http://localhost:8080":  "http://localhost:8080",
		"http://127.0.0.1:8080/": "http://127.0.0.1:8080",
	} {
		assert.Equal(t, want, must.OK(normalizeServer(in))(t), in)
	}
	for _, in := range []string{"juggle.ch", "http://juggle.ch", "ftp://juggle.ch", "https://"} {
		_, err := normalizeServer(in)
		assert.Error(t, err, in)
	}
}
