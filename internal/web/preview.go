package web

import (
	"context"
	"fmt"
	"html"
	"io"
	"net/http"
	"net/url"
	"strings"

	"github.com/danielgtaylor/huma/v2"
	"github.com/gottschali/go-juggle/internal/patternimage"
	"github.com/gottschali/go-juggle/internal/siteswapsvc"
	"github.com/gottschali/go-juggle/pkg/siteswap"
)

// Link previews: what a chat app shows when a pattern's address is pasted.
// The app is a single page, and a preview fetcher runs no JavaScript, so
// the server writes the pattern's Open Graph tags into index.html itself
// for an info page (/apps/info?pattern=531), pointing og:image at a PNG it
// draws (internal/patternimage).

const (
	infoPagePath = "/apps/info"
	pngMediaType = "image/png"
	// A pattern's image only changes with a deploy that redraws it.
	patternImageCache = "public, max-age=86400"
	// Long enough for any pattern a person shares, short enough to bound
	// what an unauthenticated request makes the server draw.
	maxPreviewPattern = 256
)

type patternImageOutput struct {
	ContentType  string `header:"Content-Type"`
	CacheControl string `header:"Cache-Control"`
	Body         []byte
}

func registerPatternImageRoute(api huma.API, sss *siteswapsvc.SiteswapService) {
	huma.Register(api, huma.Operation{
		OperationID: "get-pattern-image",
		Method:      http.MethodGet,
		Path:        "/image/{pattern}",
		Summary:     "Draw a pattern as a link preview image",
		Description: "A 1200x630 PNG of the pattern with its notation and name, the og:image of its info page.",
		Responses: map[string]*huma.Response{
			"200": {
				Description: "The pattern as a PNG",
				Content:     map[string]*huma.MediaType{pngMediaType: {Schema: &huma.Schema{Type: huma.TypeString}}},
			},
		},
	}, func(_ context.Context, input *struct {
		Pattern string `path:"pattern" maxLength:"256" example:"531" doc:"The siteswap pattern"`
	}) (*patternImageOutput, error) {
		info := sss.GetSiteswapInfo(input.Pattern)
		if !info.Valid {
			return nil, huma.Error422UnprocessableEntity(info.Error)
		}
		png, err := patternimage.Render(input.Pattern, patternimage.Text{
			Title:    info.Notation,
			Subtitle: info.Name,
			Footer:   "Go Juggle",
		})
		if err != nil {
			return nil, graphSizeStatus(err)
		}
		return &patternImageOutput{ContentType: pngMediaType, CacheControl: patternImageCache, Body: png}, nil
	})
}

// patternSummary is the one line a preview shows under the title, as the
// info page's share text has it.
func patternSummary(info *siteswap.Siteswap) string {
	traits := []string{
		fmt.Sprintf("%d props", info.Props),
		fmt.Sprintf("period %d", info.Period),
		fmt.Sprintf("max height %d", info.MaxHeight),
	}
	if info.IsPrime {
		traits = append(traits, "prime")
	}
	if info.IsExcited {
		traits = append(traits, "excited")
	} else {
		traits = append(traits, "ground state")
	}
	name := ""
	if info.Name != "" {
		name = " (" + info.Name + ")"
	}
	return fmt.Sprintf("Siteswap %s%s: %s", info.Notation, name, strings.Join(traits, ", "))
}

// origin is the scheme and host the request reached the server at, behind
// a proxy that terminates TLS too: a preview needs absolute URLs.
func origin(r *http.Request) string {
	const plain, secure = "http", "https"
	scheme := plain
	if r.TLS != nil {
		scheme = secure
	}
	if proto := r.Header.Get("X-Forwarded-Proto"); proto == plain || proto == secure {
		scheme = proto
	}
	return scheme + "://" + r.Host
}

// previewHead is the <title> and Open Graph tags for a page, or "" when it
// has none of its own: only an info page on a valid pattern does.
func previewHead(r *http.Request, sss *siteswapsvc.SiteswapService) string {
	if r.URL.Path != infoPagePath {
		return ""
	}
	pattern := strings.TrimSpace(r.URL.Query().Get("pattern"))
	if pattern == "" || len(pattern) > maxPreviewPattern {
		return ""
	}
	info := sss.GetSiteswapInfo(pattern)
	if !info.Valid {
		return ""
	}
	base := origin(r)
	title := "Siteswap " + info.Notation
	page := base + infoPagePath + "?pattern=" + url.QueryEscape(info.Notation)
	image := base + apiBase + "/image/" + url.PathEscape(info.Notation)
	var b strings.Builder
	tag := func(attr, key, value string) {
		fmt.Fprintf(&b, "    <meta %s=\"%s\" content=\"%s\" />\n", attr, key, html.EscapeString(value))
	}
	fmt.Fprintf(&b, "    <title>%s · Go Juggle</title>\n", html.EscapeString(title))
	tag("property", "og:type", "website")
	tag("property", "og:site_name", "Go Juggle")
	tag("property", "og:title", title)
	tag("property", "og:description", patternSummary(info))
	tag("property", "og:url", page)
	tag("property", "og:image", image)
	tag("property", "og:image:type", pngMediaType)
	tag("property", "og:image:width", fmt.Sprint(patternimage.Width))
	tag("property", "og:image:height", fmt.Sprint(patternimage.Height))
	tag("property", "og:image:alt", "The siteswap "+info.Notation+" drawn as its throws")
	tag("name", "twitter:card", "summary_large_image")
	return b.String()
}

// serveIndexWithHead writes index.html with head in place of its <title>.
func serveIndexWithHead(w http.ResponseWriter, files http.FileSystem, head string) error {
	f, err := files.Open("/index.html")
	if err != nil {
		return err
	}
	defer func() { _ = f.Close() }()
	body, err := io.ReadAll(f)
	if err != nil {
		return err
	}
	page := string(body)
	start, end := strings.Index(page, "<title>"), strings.Index(page, "</title>")
	if start < 0 || end < start {
		page = strings.Replace(page, "</head>", head+"</head>", 1)
	} else {
		page = page[:start] + strings.TrimSpace(head) + page[end+len("</title>"):]
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	_, err = io.WriteString(w, page)
	return err
}
