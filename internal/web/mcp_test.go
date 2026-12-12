package web

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/modelcontextprotocol/go-sdk/mcp"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestMCPEndpointEndToEnd(t *testing.T) {
	ts := httptest.NewServer(NewHandler(Deps{}))
	defer ts.Close()

	// Pre-flight CORS check for web-based MCP inspectors.
	req, err := http.NewRequest(http.MethodOptions, ts.URL+"/mcp", nil)
	require.NoError(t, err)
	optResp, err := http.DefaultClient.Do(req)
	require.NoError(t, err)
	_ = optResp.Body.Close()
	assert.Equal(t, http.StatusNoContent, optResp.StatusCode)
	assert.Equal(t, "*", optResp.Header.Get("Access-Control-Allow-Origin"))

	ctx := context.Background()
	client := mcp.NewClient(&mcp.Implementation{Name: "e2e-client", Version: "1.0.0"}, nil)
	// Keep DisableStandaloneSSE false to match default MCP HTTP clients.
	session, err := client.Connect(ctx, &mcp.StreamableClientTransport{
		Endpoint: ts.URL + "/mcp",
	}, nil)
	require.NoError(t, err)
	defer func() { _ = session.Close() }()

	// Verify curated tool surface and absence of write/admin/trivia endpoints.
	listRes, err := session.ListTools(ctx, nil)
	require.NoError(t, err)
	names := make(map[string]bool, len(listRes.Tools))
	for _, tool := range listRes.Tools {
		names[tool.Name] = true
	}
	assert.True(t, names["get_siteswap_info"])
	assert.True(t, names["generate_siteswaps"])
	assert.True(t, names["get_diagram"])
	assert.True(t, names["get_ladder"])
	assert.True(t, names["get_transition"])
	assert.True(t, names["animate_pattern"])
	assert.False(t, names["list_trivia"], "trivia must not be exposed")
	assert.False(t, names["create_trick"], "write routes must not be exposed")
	assert.False(t, names["login"], "auth mutation routes must not be exposed")

	// Prompt 1: "Generate a 4-ball siteswap with period 3 and animate it."
	genRes, err := session.CallTool(ctx, &mcp.CallToolParams{
		Name: "generate_siteswaps",
		Arguments: map[string]any{
			"props":  4,
			"period": "3",
			"limit":  5,
		},
	})
	require.NoError(t, err)
	require.False(t, genRes.IsError)
	genTxt := genRes.Content[0].(*mcp.TextContent).Text
	var genPayload struct {
		Siteswaps []struct {
			Notation string `json:"notation"`
		} `json:"siteswaps"`
	}
	require.NoError(t, json.Unmarshal([]byte(genTxt), &genPayload))
	require.NotEmpty(t, genPayload.Siteswaps)

	anim1, err := session.CallTool(ctx, &mcp.CallToolParams{
		Name:      "animate_pattern",
		Arguments: map[string]any{"pattern": genPayload.Siteswaps[0].Notation},
	})
	require.NoError(t, err)
	assert.False(t, anim1.IsError)
	require.GreaterOrEqual(t, len(anim1.Content), 2)

	// Prompt 2: "Validate whether 531 is a valid pattern and show how it looks."
	infoRes, err := session.CallTool(ctx, &mcp.CallToolParams{
		Name:      "get_siteswap_info",
		Arguments: map[string]any{"pattern": "531"},
	})
	require.NoError(t, err)
	require.False(t, infoRes.IsError)
	var info struct {
		Valid    bool   `json:"valid"`
		Notation string `json:"notation"`
		Props    int    `json:"props"`
	}
	require.NoError(t, json.Unmarshal([]byte(infoRes.Content[0].(*mcp.TextContent).Text), &info))
	assert.True(t, info.Valid)
	assert.Equal(t, "531", info.Notation)
	assert.Equal(t, 3, info.Props)

	anim2, err := session.CallTool(ctx, &mcp.CallToolParams{
		Name:      "animate_pattern",
		Arguments: map[string]any{"pattern": "531"},
	})
	require.NoError(t, err)
	assert.False(t, anim2.IsError)

	// Verify fallback animated GIF endpoint works too.
	gifResp, err := http.Get(ts.URL + "/api/v1/gif/531")
	require.NoError(t, err)
	_ = gifResp.Body.Close()
	assert.Equal(t, http.StatusOK, gifResp.StatusCode)
	assert.Equal(t, "image/gif", gifResp.Header.Get("Content-Type"))
}

func TestMCPRateLimitAndPathArguments(t *testing.T) {
	// Verify rateLimitHTTP returns 429 once the bucket is exhausted.
	perIP := newIPLimiter(2, time.Minute)
	all := newIPLimiter(10, time.Minute)
	limited := rateLimitHTTP(perIP, all, http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	for i := range 2 {
		rec := httptest.NewRecorder()
		limited.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/mcp", nil))
		assert.Equal(t, http.StatusOK, rec.Code, "request %d", i)
	}
	rec := httptest.NewRecorder()
	limited.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/mcp", nil))
	assert.Equal(t, http.StatusTooManyRequests, rec.Code)

	// A generated tool reaches the API in-process through the same mux.
	ts := httptest.NewServer(NewHandler(Deps{}))
	defer ts.Close()
	ctx := context.Background()
	client := mcp.NewClient(&mcp.Implementation{Name: "e2e", Version: "1.0.0"}, nil)
	sess, err := client.Connect(ctx, &mcp.StreamableClientTransport{
		Endpoint:             ts.URL + "/mcp",
		DisableStandaloneSSE: true,
	}, nil)
	require.NoError(t, err)
	defer func() { _ = sess.Close() }()

	res, err := sess.CallTool(ctx, &mcp.CallToolParams{Name: "get_siteswap_info", Arguments: map[string]any{"pattern": "531"}})
	require.NoError(t, err)
	assert.False(t, res.IsError)

	// A path argument cannot reach another route.
	res, err = sess.CallTool(ctx, &mcp.CallToolParams{Name: "get_siteswap_info", Arguments: map[string]any{"pattern": "../health"}})
	require.NoError(t, err)
	assert.True(t, res.IsError)
}

func TestDefaultGenerateHeight(t *testing.T) {
	assert.Equal(t, "5", defaultGenerateHeight("5", 3))
	assert.Equal(t, "-1", defaultGenerateHeight("", 1))
	assert.Equal(t, "-5", defaultGenerateHeight("  ", 3))
	assert.Equal(t, "-7", defaultGenerateHeight("", 4))
	assert.Equal(t, "-o", defaultGenerateHeight("", 20), "capped at the highest throw")
}
