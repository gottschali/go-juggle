# ADR 0010: Object storage for user images

- Status: proposed
- Date: 2026-12-08
- Issues: #427 (also #413, #407)

## Context

The app stores no uploaded files. The one user image it has, the profile
picture (`user_profile.picture_url`, migration 00040), is a base64
`data:image/jpeg` URL in a text column, capped at 64 KiB and 256 by 256
pixels (`validProfilePicture` in `internal/web/profile_handlers.go`). That
works for a small avatar, but:

- every read of a profile carries up to 64 KiB of base64 in its JSON, and
  the picture cannot be cached apart from the record it sits in;
- the cap rules out anything larger: header images on users' own lists
  (#413 starts with built-in lists only, committed to the repo, but users'
  lists are the obvious next step), photos on tricks, and the clip storage
  ADR 0008 lists as a later phase;
- the database and its backups grow with every picture.

An R2 bucket (Cloudflare's S3-compatible object storage) already holds the
database backups, so an account and billing exist. Cloudflare already caches
the app's static assets (`privacy.md`).

The options were:

1. **Postgres** (`bytea` or data URLs, as now): no new moving parts, one
   backup, transactional with the record. Bloats rows, backups and
   responses; no HTTP caching per image.
2. **The server's own disk:** simple, but the container's disk is not
   durable and would need its own backup.
3. **R2, public bucket on a custom domain:** fastest, no load on the server,
   but any URL is readable by anyone, so a private list's or private
   profile's picture would leak to whoever has the link.
4. **R2, uploads and downloads through presigned URLs:** the server only
   signs; the bytes never pass through it. It also never sees them, so it
   cannot validate an upload or strip its metadata, and presigned download
   URLs expire, which defeats caching. Needs CORS on the bucket and the R2
   host in the CSP.
5. **R2 behind the Go server:** the server takes uploads, checks them and
   writes them to R2, and serves them from a route that checks access.

## Decision

Option 5: images live in R2, and the Go server is the only way in and out.

### Bucket and credentials

- Its own bucket (`go-juggle-media`), in the same Cloudflare account as the
  backups, never the backup bucket itself. R2 API tokens are scoped by
  bucket, not by prefix, so a separate bucket is what keeps a leaked
  web-server key from reading or deleting the backups, which hold every
  user's data.
- The server's token has object read and write on that bucket only.
- Configuration through the environment, like `DATABASE_URL`:
  `MEDIA_S3_ENDPOINT` (`https://<account>.r2.cloudflarestorage.com`),
  `MEDIA_S3_BUCKET`, `MEDIA_S3_ACCESS_KEY_ID`, `MEDIA_S3_SECRET_ACCESS_KEY`.

### One interface, two backends

`internal/blobstore` defines a small interface:

```go
type Store interface {
	Put(ctx context.Context, key string, r io.Reader, size int64, contentType string) error
	Get(ctx context.Context, key string) (io.ReadCloser, Info, error)
	Delete(ctx context.Context, key string) error
}
```

- **S3** (R2), chosen when the `MEDIA_S3_*` variables are set.
- **Local directory** (`MEDIA_DIR`), for development, tests (`t.TempDir()`)
  and CI. `make run` sets it to a gitignored directory. `cmd/devdb` gets no
  extra container: the S3 code path is thin, and running MinIO on the 2 GB
  development machine costs more than it checks.
- With neither configured, the upload endpoints answer 503 and the rest of
  the app works, as the trick library does without a database.

### Data model

A `media` table records each stored image:

```sql
CREATE TABLE media (
    id           uuid PRIMARY KEY,          -- UUIDv7 from the client, as everywhere
    owner_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    purpose      media_purpose NOT NULL,    -- 'profile_picture', later 'list_header', ...
    object_key   text NOT NULL,             -- 'img/<sha256>.webp'
    content_type text NOT NULL,
    width        int NOT NULL,
    height       int NOT NULL,
    bytes        int NOT NULL,
    created_at   timestamptz NOT NULL,
    deleted_at   timestamptz
);
```

- The record that shows the image points at it (`user_profile.picture_media_id`,
  later `trick_lists.header_media_id`). Who may see an image follows from
  that record: a profile picture is visible when the profile is public or
  the viewer owns it; a list header when the viewer can read the list.
- Objects are keyed by the SHA-256 of their bytes, so the same picture
  uploaded twice is stored once and a key never changes its contents.
- An image is never edited in place. Replacing a picture uploads a new one
  and soft-deletes the old row.

### Upload

`POST /api/v1/media` (multipart, session cookie auth like the rest of the
API):

1. The browser shrinks the image before sending it: drawn to a canvas, at
   most 1600 px on the longest side (256 px for a profile picture), encoded
   as WebP. Re-encoding on a canvas also leaves out the original file's
   EXIF data, GPS position included.
2. The server caps the body (2 MiB), accepts WebP only, and decodes the
   whole image with `golang.org/x/image/webp` (already a dependency) to
   prove it is one and to read its size. It rejects animated images and
   images over the purpose's pixel limit.
3. The server removes every metadata chunk (`EXIF`, `XMP `, `ICCP`) from the
   RIFF container before storing it. Go has no pure-Go WebP encoder and the
   server is built with `CGO_ENABLED=0`, so it cannot simply re-encode; but
   WebP's chunks are length-prefixed and the clean-up is a short walk over
   them. Step 1 already drops the metadata, so this step protects against a
   client that skips it.
4. Per-user limits: a cap on live media rows and on their total bytes, so
   one account cannot fill the bucket.

### Serving

`GET /media/{id}.webp`:

- looks up the row and the record pointing at it, and answers 404 (not 403)
  when the viewer may not see it, so a private image's existence does not
  leak;
- streams the object from the store;
- sends an ETag and `Cache-Control: public, max-age=0, must-revalidate` for
  public images. Visibility can change independently of the URL, so each
  reuse checks access. Private images and missing responses use `no-store`.
- The `.webp` extension is there for Cloudflare, which caches by extension
  by default. Private responses stay out of its cache.

The CSP keeps `img-src 'self'`: images come from the app's own origin.

### Deletion

Soft-deleting a row (a replaced picture, a deleted list) does not delete
the object at once. A sweep deletes an object once no row has referenced it
for 30 days. A database restored from a backup up to 30 days old then still
finds its images. Deleting an account cascades to its rows, and the sweep
takes their objects 30 days later.

## Consequences

- One more dependency on Cloudflare, and the media bucket needs its own
  backup policy. Losing it loses pictures, not data: every record still
  loads, with a placeholder where its image was.
- Image bytes leave Postgres, its backups and the JSON responses.
- The server streams image bodies on cache misses. A conditional request
  for an unchanged public image checks access without fetching the bytes.
- The privacy policy needs a sentence on where uploaded images are stored
  and how long they stay after deletion.

## Phasing

1. `internal/blobstore` with the local and S3 backends, the `media` table,
   the upload and serve endpoints, and the sweep. Tested against the local
   backend.
2. Profile pictures move onto media: `picture_media_id` beside
   `picture_url`; reads prefer the media; a one-off command copies the
   existing data URLs into the store (JPEG, which step 2 of the upload then
   also has to accept for this import); then `picture_url` is dropped.
3. Production: create the bucket and token, set the variables, add the
   Cloudflare cache rule if `/media/*` needs one beyond the extension.
4. Later: header images on users' own lists (#413), trick photos, clips
   (ADR 0008).

## Decided with the owner (2026-12-08)

- Own R2 bucket in the backup account, token scoped to that bucket.
- Uploads go through the Go server, which validates them; no presigned URLs.
- Images are served by a Go route that checks access, with long immutable
  caching; the CSP stays `'self'`.
- A storage interface with a local-directory backend for development,
  tests and CI; no MinIO container.
- List header images (#413) are built-in only for now, committed to the
  repo with credits, and do not wait for this.
- Client library: `aws-sdk-go-v2` (the `s3` module), the reference
  implementation. Since early 2025 it sends CRC32 checksums by default, which
  R2 does not accept on every operation, so the client is configured with
  `RequestChecksumCalculation` and `ResponseChecksumValidation` set to
  `WhenRequired`. The cost is more modules in `go.sum`, accepted for first
  party support over `minio-go`.

## Open questions

- Should profile pictures move at all (phase 2), or stay as data URLs until
  something needs larger avatars? Moving them makes them the first real user
  of this path; leaving them avoids a migration for 64 KiB images.

## Initial implementation

The API accepts a multipart form with `id`, `purpose=profile_picture`, and
`file`. Save the returned URL as `pictureUrl` in the existing profile API
to attach the upload. The profile form still uses data URLs. A user can
have up to 10 live uploads totaling 8 MiB. Unattached uploads expire after
24 hours and then enter the same 30-day retention window.

`make run` uses `./local/media` by default. Production requires a private
R2 bucket and the four `MEDIA_S3_*` variables above. Any cache rule for
`/media/*` must honor the origin's cache headers.

The implementation uses conditional caching in place of the original
immutable cache lifetime so that unpublishing a profile revokes access
on the next image request.


### List headers

List headers use the `list_header` upload purpose and accept still WebP images
up to 1600 pixels on the longest side. The list detail menu opens the picker
and previews the selected file before upload.

Regular owners can attach headers to private lists. They must remove the
image to publish the list or share it by link. Admins can attach headers to
their own public or shared lists. If the account loses admin privileges,
the image stops being readable by other viewers. Removing a header or
deleting the list retires its media row.
