package mcp

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/modelcontextprotocol/go-sdk/mcp"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestBuildRequestTargetRejectsPathEscapes(t *testing.T) {
	spec := toolSpec{
		Path:   "/info/{pattern}",
		Params: []paramSpec{{Name: "pattern", In: "path", Required: true}},
	}
	for _, bad := range []string{"../graph", "a/b", `a\b`, "..", ".", "a\nb"} {
		_, _, err := buildRequestTarget(spec, map[string]any{"pattern": bad})
		require.Error(t, err, "%q", bad)
	}
	path, _, err := buildRequestTarget(spec, map[string]any{"pattern": "(4,2x)*"})
	require.NoError(t, err)
	assert.Equal(t, "/info/%284%2C2x%29%2A", path)
}

func TestCappedRecorder(t *testing.T) {
	r := newCappedRecorder(4)
	_, _ = r.Write([]byte("abc"))
	assert.False(t, r.overflow)
	_, _ = r.Write([]byte("def"))
	assert.True(t, r.overflow)
	assert.Equal(t, "abcd", r.buf.String())
}

func callTool(t *testing.T, handler http.Handler, name string, args map[string]any) *mcp.CallToolResult {
	t.Helper()
	ts := httptest.NewServer(NewHTTPHandler(handler, Options{Logger: testLogger()}))
	t.Cleanup(ts.Close)
	client := mcp.NewClient(&mcp.Implementation{Name: "test", Version: "1.0.0"}, nil)
	session, err := client.Connect(context.Background(), &mcp.StreamableClientTransport{Endpoint: ts.URL, DisableStandaloneSSE: true}, nil)
	require.NoError(t, err)
	t.Cleanup(func() { _ = session.Close() })
	res, err := session.CallTool(context.Background(), &mcp.CallToolParams{Name: name, Arguments: args})
	require.NoError(t, err)
	return res
}

func TestOversizedInProcessResponseIsRejected(t *testing.T) {
	big := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(strings.Repeat("x", maxResponseBytes+10)))
	})
	res := callTool(t, big, "get_siteswap_info", map[string]any{"pattern": "531"})
	assert.True(t, res.IsError)
	assert.Contains(t, res.Content[0].(*mcp.TextContent).Text, "too large")
}

func TestAnimatePatternRejectsLongPattern(t *testing.T) {
	res := callTool(t, nil, "animate_pattern", map[string]any{"pattern": strings.Repeat("5", maxPatternLen+1)})
	assert.True(t, res.IsError)
	assert.Contains(t, res.Content[0].(*mcp.TextContent).Text, "too long")
}

func TestServerInfoHasLogoAndLinks(t *testing.T) {
	ts := httptest.NewServer(NewHTTPHandler(nil, Options{PublicBaseURL: "https://juggle.ch", Logger: testLogger()}))
	defer ts.Close()
	client := mcp.NewClient(&mcp.Implementation{Name: "test", Version: "1.0.0"}, nil)
	session, err := client.Connect(context.Background(), &mcp.StreamableClientTransport{Endpoint: ts.URL, DisableStandaloneSSE: true}, nil)
	require.NoError(t, err)
	defer func() { _ = session.Close() }()
	info := session.InitializeResult().ServerInfo
	require.NotEmpty(t, info.Icons)
	assert.Equal(t, "https://juggle.ch/favicon.svg", info.Icons[0].Source)
	assert.Equal(t, "https://juggle.ch", info.WebsiteURL)
	assert.Contains(t, session.InitializeResult().Instructions, "https://juggle.ch")
}

func TestToolResultsLinkBackToGoJuggle(t *testing.T) {
	api := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte(`{}`)) })
	res := callTool(t, api, "get_siteswap_info", map[string]any{"pattern": "531"})
	require.Len(t, res.Content, 2)
	assert.Contains(t, res.Content[1].(*mcp.TextContent).Text, "https://juggle.ch/apps/info?pattern=531")
}
