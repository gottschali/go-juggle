package service

import (
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"time"

	"github.com/gottschali/go-juggle/internal/blobstore"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

const (
	// MaxMediaBody limits a multipart image upload, including its form fields.
	MaxMediaBody       = 2 * 1024 * 1024
	maxMediaRows       = 10
	maxMediaBytes      = 8 * 1024 * 1024
	mediaRetention     = 30 * 24 * time.Hour
	unattachedMediaTTL = 24 * time.Hour
)

// Media errors describe invalid uploads, attachment conflicts, and quota failures.
var (
	ErrInvalidMedia          = errors.New("invalid image")
	ErrInvalidProfilePicture = errors.New("profile picture must be an active upload owned by the user")
	ErrMediaQuota            = errors.New("media quota exceeded")
	ErrInvalidListHeader     = errors.New("choose an unused header image you uploaded")
	ErrListHeaderPrivate     = errors.New("remove the header image before sharing this list")
	ErrMediaIDUsed           = errors.New("media ID is already in use")
)

// MediaService manages upload, access and retention of user images.
type MediaService struct {
	q     *dbgen.Queries
	db    TxBeginner
	store blobstore.Store
}

// NewMediaService returns nil when media storage or the database is unavailable.
func NewMediaService(q *dbgen.Queries, db TxBeginner, store blobstore.Store) *MediaService {
	if q == nil || db == nil || store == nil {
		return nil
	}
	return &MediaService{q: q, db: db, store: store}
}

// Upload stages a sanitized image. It becomes readable when its owner attaches it.
func (s *MediaService) Upload(ctx context.Context, owner, id pgtype.UUID, purpose dbgen.MediaPurpose, data []byte) error {
	if !id.Valid || id.Bytes[6]>>4 != 7 || id.Bytes[8]>>6 != 2 ||
		len(data) > MaxMediaBody {
		return ErrInvalidMedia
	}
	var limit int
	switch purpose {
	case dbgen.MediaPurposeProfilePicture:
		limit = 256
	case dbgen.MediaPurposeListHeader:
		limit = 1600
	default:
		return ErrInvalidMedia
	}
	clean, width, height, err := cleanWebP(data, limit)
	if err != nil {
		return err
	}
	key := fmt.Sprintf("img/%x.webp", sha256.Sum256(clean))
	// Commit the object ledger first so the sweep can find any bytes left
	// behind by a failed or interrupted upload transaction.
	if err := s.q.RegisterMediaObject(ctx, key); err != nil {
		return err
	}

	return inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		if _, err := q.LockMediaOwner(ctx, owner); err != nil {
			return err
		}
		existing, err := q.GetOwnedMedia(ctx, dbgen.GetOwnedMediaParams{ID: id, OwnerID: owner})
		if err == nil {
			if existing.Media.ObjectKey == key && existing.Media.Purpose == purpose {
				return nil
			}
			return ErrMediaIDUsed
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		usage, err := q.MediaUsage(ctx, owner)
		if err != nil {
			return err
		}
		if usage.Items >= maxMediaRows || usage.Total+int64(len(clean)) > maxMediaBytes {
			return ErrMediaQuota
		}
		// A sweep may have removed an aged ledger entry since the first
		// registration. Fail the request before writing any untracked bytes.
		if _, err := q.LockMediaObject(ctx, key); err != nil {
			return err
		}
		live, err := q.MediaObjectHasLiveReferences(ctx, key)
		if err != nil {
			return err
		}
		if err := q.InsertMedia(ctx, dbgen.InsertMediaParams{
			ID: id, OwnerID: owner, Purpose: purpose, ObjectKey: key, ContentType: "image/webp",
			Width: int32(width), Height: int32(height), Bytes: int32(len(clean)),
		}); err != nil {
			return dbError("insert media", err)
		}
		if live {
			return nil
		}
		return s.store.Put(ctx, key, bytes.NewReader(clean), int64(len(clean)), "image/webp")
	})
}

// Readable resolves an attached image the viewer can access.
func (s *MediaService) Readable(ctx context.Context, id, viewer pgtype.UUID) (dbgen.GetReadableMediaRow, error) {
	row, err := s.q.GetReadableMedia(ctx, dbgen.GetReadableMediaParams{ID: id, ViewerID: viewer})
	if errors.Is(err, pgx.ErrNoRows) {
		return row, ErrNotFound
	}
	return row, err
}

// Sweep expires staged uploads and removes objects past their retention window.
func (s *MediaService) Sweep(ctx context.Context, now time.Time) error {
	pendingCutoff := pgtype.Timestamptz{Time: now.Add(-unattachedMediaTTL), Valid: true}
	if err := s.q.ExpireUnattachedMedia(ctx, pendingCutoff); err != nil {
		return err
	}
	cutoff := pgtype.Timestamptz{Time: now.Add(-mediaRetention), Valid: true}
	keys, err := s.q.ExpiredMediaObjects(ctx, cutoff)
	if err != nil {
		return err
	}
	var failures []error
	for _, key := range keys {
		err := inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
			_, err := q.LockExpiredMediaObject(ctx, dbgen.LockExpiredMediaObjectParams{
				ObjectKey: key, UnreferencedSince: cutoff,
			})
			if errors.Is(err, pgx.ErrNoRows) {
				return nil
			}
			if err != nil {
				return err
			}
			live, err := q.MediaObjectHasLiveReferences(ctx, key)
			if err != nil || live {
				return err
			}
			if err := s.store.Delete(ctx, key); err != nil {
				return err
			}
			return q.RemoveMediaObject(ctx, key)
		})
		if err != nil {
			failures = append(failures, err)
		}
	}
	return errors.Join(failures...)
}
