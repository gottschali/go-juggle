package mcp

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/modelcontextprotocol/go-sdk/mcp"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func testLogger() *slog.Logger {
	return slog.New(slog.NewTextHandler(io.Discard, nil))
}

func TestAnimatePatternAndUIResource(t *testing.T) {
	srv := NewHTTPHandler(nil, Options{
		PublicBaseURL: "https://juggle.ch",
		Logger:        testLogger(),
	})
	ts := httptest.NewServer(srv)
	defer ts.Close()

	ctx := context.Background()
	client := mcp.NewClient(&mcp.Implementation{Name: "test-client", Version: "1.0.0"}, nil)
	session, err := client.Connect(ctx, &mcp.StreamableClientTransport{
		Endpoint:             ts.URL,
		DisableStandaloneSSE: true,
	}, nil)
	require.NoError(t, err)
	defer func() { _ = session.Close() }()

	toolsRes, err := session.ListTools(ctx, nil)
	require.NoError(t, err)
	var animTool *mcp.Tool
	for _, tool := range toolsRes.Tools {
		if tool.Name == "animate_pattern" {
			animTool = tool
			break
		}
	}
	require.NotNil(t, animTool, "animate_pattern must be registered")
	uiMeta, ok := animTool.Meta["ui"].(map[string]any)
	require.True(t, ok, "animate_pattern must expose _meta.ui")
	assert.Equal(t, playerResourceURI, uiMeta["resourceUri"])

	resRead, err := session.ReadResource(ctx, &mcp.ReadResourceParams{URI: playerResourceURI})
	require.NoError(t, err)
	require.Len(t, resRead.Contents, 1)
	assert.Equal(t, playerResourceMIME, resRead.Contents[0].MIMEType)
	assert.Contains(t, resRead.Contents[0].Text, "Go Juggle Pattern Player")

	validRes, err := session.CallTool(ctx, &mcp.CallToolParams{
		Name:      "animate_pattern",
		Arguments: map[string]any{"pattern": "531", "speed": 1.0},
	})
	require.NoError(t, err)
	assert.False(t, validRes.IsError)
	require.GreaterOrEqual(t, len(validRes.Content), 2)

	txt, ok := validRes.Content[0].(*mcp.TextContent)
	require.True(t, ok)
	assert.Contains(t, txt.Text, "531")
	assert.Contains(t, txt.Text, "https://juggle.ch/api/v1/gif/531")
	assert.Contains(t, txt.Text, "https://juggle.ch/apps/pattern-animator?animatorPattern=531")

	img, ok := validRes.Content[1].(*mcp.ImageContent)
	require.True(t, ok)
	assert.Equal(t, "image/png", img.MIMEType)
	assert.NotEmpty(t, img.Data)

	structuredBytes, err := json.Marshal(validRes.StructuredContent)
	require.NoError(t, err)
	var structured struct {
		Notation string         `json:"notation"`
		Speed    float64        `json:"speed"`
		Ladder   map[string]any `json:"ladder"`
	}
	require.NoError(t, json.Unmarshal(structuredBytes, &structured))
	assert.Equal(t, "531", structured.Notation)
	assert.InDelta(t, 1.0, structured.Speed, 0.001)
	assert.NotEmpty(t, structured.Ladder["throws"])

	invalidRes, err := session.CallTool(ctx, &mcp.CallToolParams{
		Name:      "animate_pattern",
		Arguments: map[string]any{"pattern": "54"},
	})
	require.NoError(t, err)
	assert.True(t, invalidRes.IsError)
}

func TestUpstreamProxyForwardsAuthAndArrayParams(t *testing.T) {
	var seenAuth, seenPath, seenQuery string
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seenAuth = r.Header.Get("Authorization")
		seenPath = r.URL.Path
		seenQuery = r.URL.RawQuery
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"ok":true}`))
	}))
	defer upstream.Close()

	handler := NewHTTPHandler(nil, Options{
		APIBaseURL: upstream.URL + "/api/v1",
		Logger:     testLogger(),
	})
	mcpSrv := httptest.NewServer(handler)
	defer mcpSrv.Close()

	httpClient := &http.Client{
		Transport: headerInjector{
			base: http.DefaultTransport,
			headers: map[string]string{
				"Authorization": "Bearer secret-session-token",
			},
		},
	}

	ctx := context.Background()
	client := mcp.NewClient(&mcp.Implementation{Name: "proxy-test", Version: "1.0.0"}, nil)
	session, err := client.Connect(ctx, &mcp.StreamableClientTransport{
		Endpoint:             mcpSrv.URL,
		HTTPClient:           httpClient,
		DisableStandaloneSSE: true,
	}, nil)
	require.NoError(t, err)
	defer func() { _ = session.Close() }()

	res, err := session.CallTool(ctx, &mcp.CallToolParams{
		Name: "get_transition",
		Arguments: map[string]any{
			"patterns": []string{"531", "441"},
			"one_way":  true,
		},
	})
	require.NoError(t, err)
	assert.False(t, res.IsError)
	assert.Equal(t, "Bearer secret-session-token", seenAuth)
	assert.Equal(t, "/api/v1/transition", seenPath)
	assert.Contains(t, seenQuery, "patterns=531%2C441")
	assert.Contains(t, seenQuery, "one_way=true")
}

type headerInjector struct {
	base    http.RoundTripper
	headers map[string]string
}

func (h headerInjector) RoundTrip(r *http.Request) (*http.Response, error) {
	clone := r.Clone(r.Context())
	for k, v := range h.headers {
		clone.Header.Set(k, v)
	}
	return h.base.RoundTrip(clone)
}

func TestPromoTextLinksBackToTheSite(t *testing.T) {
	d := &apiDispatcher{publicURL: "https://juggle.ch"}
	assert.Equal(t, "Explore this on Go Juggle: https://juggle.ch/apps/info?pattern=531",
		d.promoText(toolSpec{Name: "get_siteswap_info"}, map[string]any{"pattern": "531"}))
	assert.Equal(t, "Explore this on Go Juggle: https://juggle.ch/apps/generator",
		d.promoText(toolSpec{Name: "generate_siteswaps"}, nil))
	assert.Equal(t, "Explore this on Go Juggle: https://juggle.ch",
		d.promoText(toolSpec{Name: "list_library"}, nil))
}
