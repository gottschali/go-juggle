package web

import (
	"context"
	"encoding/json"
	"fmt"
	"html"
	"io"
	"mime"
	"net/http"
	"net/url"
	"path"
	"strings"

	"github.com/danielgtaylor/huma/v2"
	"github.com/gottschali/go-juggle/internal/patternimage"
	"github.com/gottschali/go-juggle/internal/siteswapsvc"
	"github.com/gottschali/go-juggle/pkg/siteswap"
)

// Link previews: what a chat app shows when a pattern's or a blog post's
// address is pasted. The app is a single page, and a preview fetcher runs
// no JavaScript, so the server writes the page's Open Graph tags into
// index.html itself: for an info page (/apps/info?pattern=531), pointing
// og:image at a PNG it draws (internal/patternimage), and for a blog post
// (/blog/<slug>), from what the build wrote of each post into
// blogPreviewsFile (the `blog` plugin in apps/web/vite.config.ts), its
// cover the image.

const (
	infoPagePath = "/apps/info"
	pngMediaType = "image/png"
	gifMediaType = "image/gif"
	// A pattern's image only changes with a deploy that redraws it.
	patternImageCache = "public, max-age=86400"
	// Long enough for any pattern a person shares, short enough to bound
	// what an unauthenticated request makes the server draw.
	maxPreviewPattern = 256
	blogPathPrefix    = "/blog/"
	blogPreviewsFile  = "/blog-previews.json"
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

	huma.Register(api, huma.Operation{
		OperationID: "get-pattern-gif",
		Method:      http.MethodGet,
		Path:        "/gif/{pattern}",
		Summary:     "Draw a pattern as a looping animated GIF",
		Description: "A 480x360 looping animated GIF showing the pattern's throws and props over time.",
		Responses: map[string]*huma.Response{
			"200": {
				Description: "The pattern as an animated GIF",
				Content:     map[string]*huma.MediaType{gifMediaType: {Schema: &huma.Schema{Type: huma.TypeString}}},
			},
		},
	}, func(_ context.Context, input *struct {
		Pattern string `path:"pattern" maxLength:"256" example:"531" doc:"The siteswap pattern"`
	}) (*patternImageOutput, error) {
		info := sss.GetSiteswapInfo(input.Pattern)
		if !info.Valid {
			return nil, huma.Error422UnprocessableEntity(info.Error)
		}
		gifBytes, err := patternimage.RenderGIF(input.Pattern)
		if err != nil {
			return nil, graphSizeStatus(err)
		}
		return &patternImageOutput{ContentType: gifMediaType, CacheControl: patternImageCache, Body: gifBytes}, nil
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

// preview is what a page's link preview shows.
type preview struct {
	title       string
	description string
	url         string
	// "website", or "article" for a blog post.
	kind string
	// The day an article was published, as YYYY-MM-DD.
	published string
	// The day an article was last changed, as YYYY-MM-DD, if it was.
	modified string
	// An article's tags, also its keywords for search engines.
	tags  []string
	image *previewImage
}

// previewImage is a preview's picture. Width and height are 0 when unknown.
type previewImage struct {
	url, mediaType, alt string
	width, height       int
}

// head is the preview as a <title> and Open Graph tags.
func (p preview) head() string {
	var b strings.Builder
	tag := func(attr, key, value string) {
		fmt.Fprintf(&b, "    <meta %s=\"%s\" content=\"%s\" />\n", attr, key, html.EscapeString(value))
	}
	fmt.Fprintf(&b, "    <title>%s · Go Juggle</title>\n", html.EscapeString(p.title))
	tag("property", "og:type", p.kind)
	tag("property", "og:site_name", "Go Juggle")
	tag("property", "og:title", p.title)
	tag("property", "og:description", p.description)
	tag("property", "og:url", p.url)
	if p.kind == "article" {
		// What a search engine reads, where a chat app reads og:.
		tag("name", "description", p.description)
		fmt.Fprintf(&b, "    <link rel=\"canonical\" href=\"%s\" />\n", html.EscapeString(p.url))
		if len(p.tags) > 0 {
			tag("name", "keywords", strings.Join(p.tags, ", "))
		}
	}
	if p.published != "" {
		tag("property", "article:published_time", p.published)
	}
	if p.modified != "" {
		tag("property", "article:modified_time", p.modified)
	}
	for _, t := range p.tags {
		tag("property", "article:tag", t)
	}
	card := "summary"
	if img := p.image; img != nil {
		tag("property", "og:image", img.url)
		if img.mediaType != "" {
			tag("property", "og:image:type", img.mediaType)
		}
		if img.width > 0 && img.height > 0 {
			tag("property", "og:image:width", fmt.Sprint(img.width))
			tag("property", "og:image:height", fmt.Sprint(img.height))
		}
		tag("property", "og:image:alt", img.alt)
		card = "summary_large_image"
	}
	tag("name", "twitter:card", card)
	return b.String()
}

// previewHead is the <title> and Open Graph tags for a page, or "" when it
// has none of its own: an info page on a valid pattern, and a blog post
// the build has, do.
func previewHead(r *http.Request, sss *siteswapsvc.SiteswapService, files http.FileSystem) string {
	var p *preview
	switch {
	case r.URL.Path == infoPagePath:
		p = patternPreview(r, sss)
	case strings.HasPrefix(r.URL.Path, blogPathPrefix):
		p = blogPostPreview(r, files)
	}
	if p == nil {
		return ""
	}
	return p.head()
}

// patternPreview is an info page's preview, or nil without a valid pattern.
func patternPreview(r *http.Request, sss *siteswapsvc.SiteswapService) *preview {
	pattern := strings.TrimSpace(r.URL.Query().Get("pattern"))
	if pattern == "" || len(pattern) > maxPreviewPattern {
		return nil
	}
	info := sss.GetSiteswapInfo(pattern)
	if !info.Valid {
		return nil
	}
	base := origin(r)
	return &preview{
		title:       "Siteswap " + info.Notation,
		description: patternSummary(info),
		url:         base + infoPagePath + "?pattern=" + url.QueryEscape(info.Notation),
		kind:        "website",
		image: &previewImage{
			url:       base + apiBase + "/image/" + url.PathEscape(info.Notation),
			mediaType: pngMediaType,
			alt:       "The siteswap " + info.Notation + " drawn as its throws",
			width:     patternimage.Width,
			height:    patternimage.Height,
		},
	}
}

// blogPreview is one post as blogPreviewsFile has it.
type blogPreview struct {
	Slug      string `json:"slug"`
	Title     string `json:"title"`
	Summary   string `json:"summary"`
	Published string `json:"published"`
	// The day it was last changed, if it was.
	Updated string   `json:"updated,omitempty"`
	Tags    []string `json:"tags,omitempty"`
	// The cover's path on this server, if the post has one.
	Image    string `json:"image,omitempty"`
	ImageAlt string `json:"imageAlt,omitempty"`
}

// blogPostPreview is a blog post's preview, or nil for a post the build
// does not have (a draft, a post still to come) or a build without the
// file. Unlisted posts have one: whoever has the link may share it.
func blogPostPreview(r *http.Request, files http.FileSystem) *preview {
	slug := strings.TrimPrefix(r.URL.Path, blogPathPrefix)
	if slug == "" || strings.Contains(slug, "/") {
		return nil
	}
	f, err := files.Open(blogPreviewsFile)
	if err != nil {
		return nil
	}
	defer func() { _ = f.Close() }()
	var posts []blogPreview
	if err := json.NewDecoder(f).Decode(&posts); err != nil {
		return nil
	}
	for _, post := range posts {
		if post.Slug != slug {
			continue
		}
		base := origin(r)
		p := &preview{
			title:       post.Title,
			description: post.Summary,
			url:         base + blogPathPrefix + url.PathEscape(post.Slug),
			kind:        "article",
			published:   post.Published,
			modified:    post.Updated,
			tags:        post.Tags,
		}
		if post.Image != "" {
			p.image = &previewImage{
				url:       base + post.Image,
				mediaType: mime.TypeByExtension(path.Ext(post.Image)),
				alt:       post.ImageAlt,
			}
		}
		return p
	}
	return nil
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
