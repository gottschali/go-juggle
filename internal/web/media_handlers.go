package web

import (
	"context"
	"errors"
	"io"
	"log"
	"net/http"
	"strconv"
	"strings"

	"github.com/danielgtaylor/huma/v2"
	"github.com/gottschali/go-juggle/internal/blobstore"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5/pgtype"
)

const mediaPath = "/media/"

func mediaURL(id pgtype.UUID) string {
	return mediaPath + ID(id).String() + ".webp"
}

func mediaURLID(raw string) (pgtype.UUID, bool) {
	name, ok := strings.CutPrefix(raw, mediaPath)
	if !ok {
		return pgtype.UUID{}, false
	}
	value, ok := strings.CutSuffix(name, ".webp")
	var id pgtype.UUID
	if !ok || id.Scan(value) != nil || mediaURL(id) != raw {
		return pgtype.UUID{}, false
	}
	return id, true
}

type uploadMediaForm struct {
	ID      string        `form:"id" required:"true"`
	Purpose string        `form:"purpose" required:"true"`
	File    huma.FormFile `form:"file" contentType:"image/webp" required:"true"`
}

type uploadMediaBody struct {
	ID  ID     `json:"id"`
	URL string `json:"url"`
}

func registerMediaUpload(api huma.API, media *service.MediaService, auth authenticator) {
	api = tagged(api, "Media")
	available := func(ctx huma.Context, next func(huma.Context)) {
		if media == nil {
			_ = huma.WriteErr(api, ctx, http.StatusServiceUnavailable, "image uploads are unavailable")
			return
		}
		next(ctx)
	}
	huma.Register(api, huma.Operation{
		OperationID: "upload-media", Method: http.MethodPost, Path: "/media",
		Summary: "Upload a WebP image", DefaultStatus: http.StatusCreated, MaxBodyBytes: service.MaxMediaBody,
		Middlewares: append(huma.Middlewares{available}, requireAuth(api, auth)...),
		Errors: []int{http.StatusUnauthorized, http.StatusConflict, http.StatusRequestEntityTooLarge,
			http.StatusUnprocessableEntity, http.StatusServiceUnavailable},
	}, func(ctx context.Context, in *struct {
		RawBody huma.MultipartFormFiles[uploadMediaForm]
	}) (*output[uploadMediaBody], error) {
		form := in.RawBody.Data()
		defer func() { _ = form.File.Close() }()
		var id pgtype.UUID
		if err := id.Scan(form.ID); err != nil {
			return nil, huma.Error422UnprocessableEntity("Provide a UUIDv7.")
		}
		data, err := io.ReadAll(form.File)
		if err != nil {
			return nil, huma.Error400BadRequest("Could not read the image.")
		}
		err = media.Upload(ctx, currentUser(ctx).ID, id, dbgen.MediaPurpose(form.Purpose), data)
		switch {
		case errors.Is(err, service.ErrInvalidMedia):
			return nil, huma.Error422UnprocessableEntity("Provide a UUIDv7 and a still WebP image up to 256 pixels for profile_picture or 1600 pixels for list_header.")
		case errors.Is(err, service.ErrMediaIDUsed):
			return nil, huma.Error409Conflict("That upload ID is already in use.")
		case errors.Is(err, service.ErrMediaQuota):
			return nil, huma.Error409Conflict("Your image upload limit has been reached.")
		case err != nil:
			return nil, serviceErrStatus(err)
		}
		return &output[uploadMediaBody]{Body: uploadMediaBody{ID: ID(id), URL: mediaURL(id)}}, nil
	})
}

func serveMedia(media *service.MediaService, store blobstore.Store, auth authenticator) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Add("Vary", "Cookie")
		id, ok := mediaURLID(r.URL.Path)
		if media == nil || !ok {
			http.NotFound(w, r)
			return
		}
		ctx := r.Context()
		row, err := media.Readable(ctx, id, pgtype.UUID{})
		if errors.Is(err, service.ErrNotFound) {
			if cookie, cookieErr := r.Cookie(sessionCookieName); cookieErr == nil && cookie.Value != "" {
				if user, authErr := auth.Authenticate(ctx, cookie.Value); authErr == nil {
					row, err = media.Readable(ctx, id, user.ID)
				}
			}
		}
		if errors.Is(err, service.ErrNotFound) {
			http.NotFound(w, r)
			return
		}
		if err != nil {
			log.Printf("look up media: %v", err)
			http.Error(w, "could not load image", http.StatusInternalServerError)
			return
		}

		m := row.Media
		etag := strconv.Quote(m.ObjectKey)
		if row.Public && etag == r.Header.Get("If-None-Match") {
			w.Header().Set("Cache-Control", "public, max-age=0, must-revalidate")
			w.Header().Set("ETag", etag)
			w.WriteHeader(http.StatusNotModified)
			return
		}
		file, info, err := store.Get(ctx, m.ObjectKey)
		if errors.Is(err, blobstore.ErrNotFound) {
			http.NotFound(w, r)
			return
		}
		if err != nil {
			log.Printf("open media: %v", err)
			http.Error(w, "could not load image", http.StatusInternalServerError)
			return
		}
		defer func() { _ = file.Close() }()
		if row.Public {
			w.Header().Set("Cache-Control", "public, max-age=0, must-revalidate")
			w.Header().Set("ETag", etag)
		}
		w.Header().Set("Content-Type", m.ContentType)
		w.Header().Set("Content-Length", strconv.FormatInt(info.Size, 10))
		if r.Method != http.MethodHead {
			if _, err := io.Copy(w, file); err != nil {
				log.Printf("stream media: %v", err)
			}
		}
	}
}
