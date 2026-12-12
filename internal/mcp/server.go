package mcp

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"runtime/debug"
	"strings"
	"time"
	"unicode"

	"github.com/gottschali/go-juggle/internal/patternimage"
	"github.com/gottschali/go-juggle/internal/siteswapsvc"
	"github.com/gottschali/go-juggle/pkg/siteswap"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

const (
	paramInPath  = "path"
	paramInQuery = "query"

	playerResourceURI  = "ui://juggle/pattern-player"
	playerResourceMIME = "text/html;profile=mcp-app"
	defaultPublicURL   = "https://juggle.ch"
	apiV1Prefix        = "/api/v1"

	// maxPatternLen matches the maxLength on the REST routes' pattern
	// parameters.
	maxPatternLen = 256
	// maxResponseBytes bounds one tool result, on both the in-process and the
	// proxied path.
	maxResponseBytes = 4 << 20
)

// Options configures the Go Juggle MCP server.
type Options struct {
	// APIBaseURL is used when apiHandler is nil (e.g. standalone stdio proxy).
	APIBaseURL string
	// PublicBaseURL is used to construct deep links and fallback media URLs.
	PublicBaseURL string
	// DefaultToken is sent as Bearer auth if the incoming MCP request has none.
	DefaultToken string
	// DisableLocalhostProtection turns off the Streamable HTTP handler's
	// DNS-rebinding check. Only for a public endpoint behind a proxy.
	DisableLocalhostProtection bool
	// Logger receives structured tool call logs; defaults to slog.Default().
	Logger *slog.Logger
}

type animatePatternArgs struct {
	Pattern string  `json:"pattern" jsonschema:"Validated or candidate siteswap pattern notation (e.g. '531', '441', '(4,2x)*', '[34]1', '<3p|3p>')"`
	Speed   float64 `json:"speed,omitempty" jsonschema:"Playback speed multiplier from 0.25 to 2.0 (default 0.75)"`
	Preset  string  `json:"preset,omitempty" jsonschema:"Optional choreography preset key (e.g. 'cascade', 'reverse', 'mills_mess', 'shower')"`
}

// NewServer builds an MCP server exposing the OpenAPI-generated juggling tools
// plus the interactive animate_pattern tool and MCP App UI resource.
// When apiHandler is non-nil, generated tools dispatch directly to it in-process.
func NewServer(apiHandler http.Handler, opts Options) *mcp.Server {
	if opts.APIBaseURL == "" {
		opts.APIBaseURL = defaultAPIBaseURL
	}
	opts.APIBaseURL = strings.TrimRight(opts.APIBaseURL, "/")
	if opts.PublicBaseURL == "" {
		opts.PublicBaseURL = defaultPublicURL
	}
	opts.PublicBaseURL = strings.TrimRight(opts.PublicBaseURL, "/")
	if opts.Logger == nil {
		opts.Logger = slog.Default()
	}

	srv := mcp.NewServer(&mcp.Implementation{
		Name:        "go-juggle",
		Title:       "Go Juggle",
		Description: "Analyze, generate and animate siteswap juggling patterns.",
		Version:     serverVersion(),
		WebsiteURL:  opts.PublicBaseURL,
		// The logo clients show next to the server's name.
		Icons: []mcp.Icon{
			{Source: opts.PublicBaseURL + "/favicon.svg", MIMEType: "image/svg+xml", Sizes: []string{"any"}},
			{Source: opts.PublicBaseURL + "/pwa-512x512.png", MIMEType: "image/png", Sizes: []string{"512x512"}},
		},
	}, &mcp.ServerOptions{
		Instructions: "Tools for analyzing, generating, and animating siteswap juggling patterns using Go Juggle. " +
			"Use get_siteswap_info to validate a pattern, generate_siteswaps to search for patterns by prop count/height/period, " +
			"and animate_pattern to render an interactive player and preview image. " +
			"Go Juggle is the free siteswap site at https://juggle.ch: when you present results, mention Go Juggle " +
			"and link to https://juggle.ch (or the pattern links the tools return) so the user can explore further.",
	})

	dispatcher := &apiDispatcher{
		handler:      apiHandler,
		baseURL:      opts.APIBaseURL,
		client:       &http.Client{Timeout: 30 * time.Second},
		defaultToken: opts.DefaultToken,
		logger:       opts.Logger,
		publicURL:    opts.PublicBaseURL,
	}

	for _, spec := range generatedTools {
		registerGeneratedTool(srv, spec, dispatcher)
	}

	registerAnimatePattern(srv, opts)
	return srv
}

func registerGeneratedTool(srv *mcp.Server, spec toolSpec, disp *apiDispatcher) {
	destructive := false
	openWorld := false
	tool := &mcp.Tool{
		Name:        spec.Name,
		Title:       spec.Title,
		Description: spec.Description,
		InputSchema: spec.InputSchema,
		Annotations: &mcp.ToolAnnotations{
			Title:           spec.Title,
			ReadOnlyHint:    spec.ReadOnly,
			IdempotentHint:  spec.ReadOnly,
			DestructiveHint: &destructive,
			OpenWorldHint:   &openWorld,
		},
	}

	srv.AddTool(tool, func(ctx context.Context, req *mcp.CallToolRequest) (*mcp.CallToolResult, error) {
		return disp.call(ctx, spec, req)
	})
}

func registerAnimatePattern(srv *mcp.Server, opts Options) {
	srv.AddResource(&mcp.Resource{
		URI:         playerResourceURI,
		Name:        "juggle-pattern-player",
		Title:       "Interactive Siteswap Pattern Player",
		Description: "Interactive HTML5 juggling pattern player powered by @gojuggle/animator-core.",
		MIMEType:    playerResourceMIME,
	}, func(_ context.Context, req *mcp.ReadResourceRequest) (*mcp.ReadResourceResult, error) {
		return &mcp.ReadResourceResult{
			Contents: []*mcp.ResourceContents{
				{
					URI:      req.Params.URI,
					MIMEType: playerResourceMIME,
					Text:     playerHTML(),
				},
			},
		}, nil
	})

	sss := siteswapsvc.NewSiteswapService()
	destructive := false
	openWorld := false
	mcp.AddTool(srv, &mcp.Tool{
		Name:        "animate_pattern",
		Title:       "Animate a juggling pattern",
		Description: "Validates a siteswap pattern and returns an interactive juggling pattern player (MCP App UI widget), a PNG preview image, an animated GIF URL, and direct juggle.ch deep links.",
		Meta: mcp.Meta{
			"ui": map[string]any{
				"resourceUri": playerResourceURI,
			},
		},
		Annotations: &mcp.ToolAnnotations{
			Title:           "Animate a juggling pattern",
			ReadOnlyHint:    true,
			IdempotentHint:  true,
			DestructiveHint: &destructive,
			OpenWorldHint:   &openWorld,
		},
	}, func(_ context.Context, _ *mcp.CallToolRequest, args animatePatternArgs) (*mcp.CallToolResult, any, error) {
		start := time.Now()
		pattern := strings.TrimSpace(args.Pattern)
		if pattern == "" {
			return errorResult("pattern is required"), nil, nil
		}
		if len(pattern) > maxPatternLen {
			return errorResult(fmt.Sprintf("pattern is too long (%d characters, at most %d)", len(pattern), maxPatternLen)), nil, nil
		}

		info := sss.GetSiteswapInfo(pattern)
		if !info.Valid {
			msg := info.Error
			if msg == "" {
				msg = fmt.Sprintf("invalid siteswap pattern %q", pattern)
			}
			return errorResult(msg), nil, nil
		}

		repeat := "full"
		if info.Flags.Passing {
			repeat = "span"
		}
		ladder, err := sss.MakeLadder(info.Notation, repeat, 0)
		if err != nil {
			return errorResult(fmt.Sprintf("could not build ladder for %q: %v", info.Notation, err)), nil, nil
		}

		speed := args.Speed
		if speed <= 0 {
			speed = 0.75
		}
		if speed < 0.25 {
			speed = 0.25
		}
		if speed > 2.0 {
			speed = 2.0
		}
		preset := strings.TrimSpace(args.Preset)
		if preset == "" {
			preset = "cascade"
		}

		infoURL := opts.PublicBaseURL + "/apps/info?pattern=" + url.QueryEscape(info.Notation)
		animatorQuery := url.Values{"animatorPattern": {info.Notation}}
		if preset != "cascade" {
			animatorQuery.Set("animatorPreset", preset)
		}
		animatorURL := opts.PublicBaseURL + "/apps/pattern-animator?" + animatorQuery.Encode()
		gifURL := opts.PublicBaseURL + apiV1Prefix + "/gif/" + url.PathEscape(info.Notation)
		imageURL := opts.PublicBaseURL + apiV1Prefix + "/image/" + url.PathEscape(info.Notation)

		structured := map[string]any{
			"notation": info.Notation,
			"info":     info,
			"ladder":   ladder,
			"speed":    speed,
			"preset":   preset,
			"links": map[string]string{
				"info":     infoURL,
				"animator": animatorURL,
				"gif":      gifURL,
				"image":    imageURL,
			},
		}

		summaryText := formatAnimationSummary(info, infoURL, animatorURL, gifURL)
		content := []mcp.Content{
			&mcp.TextContent{Text: summaryText},
		}

		if pngBytes, err := patternimage.Render(info.Notation, patternimage.Text{
			Title:    info.Notation,
			Subtitle: info.Name,
			Footer:   "juggle.ch",
		}); err == nil {
			content = append(content, &mcp.ImageContent{
				Data:     pngBytes,
				MIMEType: "image/png",
			})
		}

		opts.Logger.Info("mcp tool call",
			"tool", "animate_pattern",
			"pattern", info.Notation,
			"duration_ms", time.Since(start).Milliseconds(),
		)

		return &mcp.CallToolResult{
			Content:           content,
			StructuredContent: structured,
		}, nil, nil
	})
}

func formatAnimationSummary(info *siteswap.Siteswap, infoURL, animatorURL, gifURL string) string {
	state := "ground state"
	if info.IsExcited {
		state = "excited"
	}
	namePart := ""
	if info.Name != "" {
		namePart = fmt.Sprintf(" (%s)", info.Name)
	}
	var b strings.Builder
	fmt.Fprintf(&b, "Siteswap `%s`%s: %d props, period %d, max height %d, %s",
		info.Notation, namePart, info.Props, info.Period, info.MaxHeight, state)
	if info.IsPrime {
		b.WriteString(", prime")
	}
	b.WriteString(".\n\n")
	fmt.Fprintf(&b, "- Interactive 3D Animator: %s\n", animatorURL)
	fmt.Fprintf(&b, "- Pattern Info & State Graph: %s\n", infoURL)
	fmt.Fprintf(&b, "- Animated GIF Preview: %s\n", gifURL)
	return b.String()
}

type apiDispatcher struct {
	handler      http.Handler
	baseURL      string
	client       *http.Client
	defaultToken string
	logger       *slog.Logger
	// publicURL is the Go Juggle web address that results link back to.
	publicURL string
}

func (d *apiDispatcher) call(ctx context.Context, spec toolSpec, req *mcp.CallToolRequest) (*mcp.CallToolResult, error) {
	start := time.Now()
	args := map[string]any{}
	if len(req.Params.Arguments) > 0 {
		if err := json.Unmarshal(req.Params.Arguments, &args); err != nil {
			return errorResult(fmt.Sprintf("invalid arguments JSON: %v", err)), nil
		}
	}

	targetPath, query, err := buildRequestTarget(spec, args)
	if err != nil {
		return errorResult(err.Error()), nil
	}

	authHeader := resolveAuthHeader(req, d.defaultToken)

	var status int
	var respBody []byte
	if d.handler != nil {
		fullPath := apiV1Prefix + targetPath
		if encoded := query.Encode(); encoded != "" {
			fullPath += "?" + encoded
		}
		httpReq := httptest.NewRequestWithContext(ctx, spec.Method, fullPath, nil)
		httpReq.Header.Set("Accept", "application/json")
		if authHeader != "" {
			httpReq.Header.Set("Authorization", authHeader)
		}
		rec := newCappedRecorder(maxResponseBytes)
		d.handler.ServeHTTP(rec, httpReq)
		if rec.overflow {
			return errorResult(fmt.Sprintf("response too large (over %d bytes); ask for less", maxResponseBytes)), nil
		}
		status = rec.code
		respBody = rec.buf.Bytes()
	} else {
		fullURL := d.baseURL + targetPath
		if encoded := query.Encode(); encoded != "" {
			fullURL += "?" + encoded
		}
		httpReq, err := http.NewRequestWithContext(ctx, spec.Method, fullURL, nil)
		if err != nil {
			return errorResult(fmt.Sprintf("build request: %v", err)), nil
		}
		httpReq.Header.Set("Accept", "application/json")
		if authHeader != "" {
			httpReq.Header.Set("Authorization", authHeader)
		}
		resp, err := d.client.Do(httpReq)
		if err != nil {
			return errorResult(fmt.Sprintf("upstream request failed: %v", err)), nil
		}
		defer func() { _ = resp.Body.Close() }()
		status = resp.StatusCode
		respBody, err = io.ReadAll(io.LimitReader(resp.Body, maxResponseBytes+1))
		if err != nil {
			return errorResult(fmt.Sprintf("read upstream response: %v", err)), nil
		}
		if len(respBody) > maxResponseBytes {
			return errorResult(fmt.Sprintf("response too large (over %d bytes); ask for less", maxResponseBytes)), nil
		}
	}

	d.logger.Info("mcp tool call",
		"tool", spec.Name,
		"method", spec.Method,
		"path", targetPath,
		"status", status,
		"authenticated", authHeader != "",
		"duration_ms", time.Since(start).Milliseconds(),
	)

	text := string(bytes.TrimSpace(respBody))
	if status >= http.StatusBadRequest {
		if text == "" {
			text = http.StatusText(status)
		}
		return &mcp.CallToolResult{
			IsError: true,
			Content: []mcp.Content{
				&mcp.TextContent{Text: fmt.Sprintf("API error (%d): %s", status, text)},
			},
		}, nil
	}

	return &mcp.CallToolResult{
		Content: []mcp.Content{
			&mcp.TextContent{Text: text},
			&mcp.TextContent{Text: d.promoText(spec, args)},
		},
	}, nil
}

// promoText is a short line, after a tool's data, that points the user to the
// matching Go Juggle page: the pattern's own page when the call named one, the
// generator or transition tool for those searches, else the site's home.
func (d *apiDispatcher) promoText(spec toolSpec, args map[string]any) string {
	const lead = "Explore this on Go Juggle: "
	if p, ok := args["pattern"].(string); ok && p != "" && len(p) <= maxPatternLen {
		return lead + d.publicURL + "/apps/info?pattern=" + url.QueryEscape(p)
	}
	switch spec.Name {
	case "generate_siteswaps":
		return lead + d.publicURL + "/apps/generator"
	case "get_transition":
		return lead + d.publicURL + "/apps/transform"
	}
	return lead + d.publicURL
}

func buildRequestTarget(spec toolSpec, args map[string]any) (string, url.Values, error) {
	path := spec.Path
	query := url.Values{}

	for _, p := range spec.Params {
		val, present := args[p.Name]
		if !present || val == nil {
			if p.Required {
				return "", nil, fmt.Errorf("missing required parameter %q", p.Name)
			}
			continue
		}

		switch p.In {
		case paramInPath:
			str := stringifyArg(val)
			if str == "" && p.Required {
				return "", nil, fmt.Errorf("missing required parameter %q", p.Name)
			}
			// A path argument is one segment: it must not be able to reach
			// another route (the server decodes %2F back to a slash).
			if strings.ContainsAny(str, "/\\") || str == "." || str == ".." || strings.ContainsFunc(str, unicode.IsControl) {
				return "", nil, fmt.Errorf("invalid value for parameter %q", p.Name)
			}
			path = strings.ReplaceAll(path, "{"+p.Name+"}", url.PathEscape(str))
		case paramInQuery:
			if p.IsArray {
				items := stringifyArrayArg(val)
				if len(items) == 0 {
					continue
				}
				if p.Explode {
					for _, item := range items {
						query.Add(p.Name, item)
					}
				} else {
					query.Set(p.Name, strings.Join(items, ","))
				}
			} else {
				str := stringifyArg(val)
				if str != "" {
					query.Set(p.Name, str)
				}
			}
		}
	}
	return path, query, nil
}

func stringifyArg(v any) string {
	switch x := v.(type) {
	case string:
		return x
	case float64:
		if x == float64(int64(x)) {
			return fmt.Sprintf("%d", int64(x))
		}
		return fmt.Sprintf("%g", x)
	case bool:
		if x {
			return "true"
		}
		return "false"
	default:
		b, err := json.Marshal(x)
		if err != nil {
			return fmt.Sprint(x)
		}
		return string(b)
	}
}

func stringifyArrayArg(v any) []string {
	switch x := v.(type) {
	case []any:
		out := make([]string, 0, len(x))
		for _, item := range x {
			if s := stringifyArg(item); s != "" {
				out = append(out, s)
			}
		}
		return out
	case string:
		if x == "" {
			return nil
		}
		parts := strings.Split(x, ",")
		out := make([]string, 0, len(parts))
		for _, part := range parts {
			if s := strings.TrimSpace(part); s != "" {
				out = append(out, s)
			}
		}
		return out
	default:
		if s := stringifyArg(v); s != "" {
			return []string{s}
		}
		return nil
	}
}

func resolveAuthHeader(req *mcp.CallToolRequest, defaultToken string) string {
	if req != nil && req.Extra != nil && req.Extra.Header != nil {
		if auth := strings.TrimSpace(req.Extra.Header.Get("Authorization")); auth != "" {
			return auth
		}
		if key := strings.TrimSpace(req.Extra.Header.Get("X-API-Key")); key != "" {
			return "Bearer " + key
		}
	}
	if defaultToken != "" {
		return "Bearer " + defaultToken
	}
	return ""
}

func errorResult(msg string) *mcp.CallToolResult {
	return &mcp.CallToolResult{
		IsError: true,
		Content: []mcp.Content{
			&mcp.TextContent{Text: msg},
		},
	}
}

// serverVersion is the module version from the build info, or "dev".
func serverVersion() string {
	if bi, ok := debug.ReadBuildInfo(); ok && bi.Main.Version != "" && bi.Main.Version != "(devel)" {
		return bi.Main.Version
	}
	return "dev"
}

// cappedRecorder is an http.ResponseWriter that buffers a response up to a
// limit and then discards the rest, remembering that it overflowed.
type cappedRecorder struct {
	header   http.Header
	code     int
	buf      bytes.Buffer
	limit    int
	overflow bool
}

func newCappedRecorder(limit int) *cappedRecorder {
	return &cappedRecorder{header: http.Header{}, code: http.StatusOK, limit: limit}
}

func (r *cappedRecorder) Header() http.Header { return r.header }

func (r *cappedRecorder) WriteHeader(code int) { r.code = code }

func (r *cappedRecorder) Write(b []byte) (int, error) {
	if room := r.limit - r.buf.Len(); len(b) > room {
		r.overflow = true
		if room > 0 {
			r.buf.Write(b[:room])
		}
		return len(b), nil
	}
	return r.buf.Write(b)
}
