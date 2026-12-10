package service

import (
	"encoding/base64"
	"encoding/binary"
	"testing"
	"time"

	"github.com/gottschali/go-juggle/internal/blobstore"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const redWebP = "UklGRjwAAABXRUJQVlA4IDAAAADQAQCdASoBAAEAAgA0JaACdLoB+AADsAD+8MQL/yC5YXXI1/8gP+QH/ID/+PIAAAA="

func TestCleanWebP(t *testing.T) {
	plain := must.OK(base64.StdEncoding.DecodeString(redWebP))(t)
	// An extended WebP with EXIF and an unknown private chunk.
	input := append([]byte{}, plain[:12]...)
	input = append(input, []byte("VP8X\x0a\x00\x00\x00\x08\x00\x00\x00\x00\x00\x00\x00\x00\x00")...)
	input = append(input, plain[12:]...)
	input = append(input, []byte("EXIF\x04\x00\x00\x00datajunk\x02\x00\x00\x00hi")...)
	binary.LittleEndian.PutUint32(input[4:8], uint32(len(input)-8))

	clean, width, height, err := cleanWebP(input, 256)
	require.NoError(t, err)
	assert.Equal(t, 1, width)
	assert.Equal(t, 1, height)
	assert.Zero(t, clean[20])
	assert.NotContains(t, string(clean), "EXIF")
	assert.NotContains(t, string(clean), "junk")
	input[20] |= 0x02
	_, _, _, err = cleanWebP(input, 256)
	require.ErrorIs(t, err, ErrInvalidMedia)
	_, _, _, err = cleanWebP(plain[:len(plain)-1], 256)
	require.ErrorIs(t, err, ErrInvalidMedia)
}

func TestMediaLifecycle(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := t.Context()
	owner := createTestUser(t, q)
	other := createTestUser(t, q)
	files := must.OK(blobstore.NewLocal(t.TempDir()))(t)
	t.Cleanup(func() { assert.NoError(t, files.Close()) })
	media := NewMediaService(q, pool, files)
	profiles := NewProfileService(q)
	data := must.OK(base64.StdEncoding.DecodeString(redWebP))(t)
	first, second := newTestUUID(t), newTestUUID(t)
	for _, id := range []*pgtype.UUID{&first, &second} {
		id.Bytes[6] = id.Bytes[6]&0x0f | 0x70
		id.Bytes[8] = id.Bytes[8]&0x3f | 0x80
	}
	require.NoError(t, media.Upload(ctx, owner.ID, first, dbgen.MediaPurposeProfilePicture, data))
	require.NoError(t, media.Upload(ctx, owner.ID, first, dbgen.MediaPurposeProfilePicture, data))
	require.NoError(t, media.Upload(ctx, owner.ID, second, dbgen.MediaPurposeProfilePicture, data))
	_, err := media.Readable(ctx, first, owner.ID)
	require.ErrorIs(t, err, ErrNotFound)

	settings := dbgen.PutUserProfileParams{UserID: other.ID, PictureMediaID: first, Links: []string{}}
	_, err = profiles.Save(ctx, settings)
	require.ErrorIs(t, err, ErrInvalidProfilePicture)
	settings.UserID = owner.ID
	must.OK(profiles.Save(ctx, settings))(t)
	_, err = media.Readable(ctx, first, other.ID)
	require.ErrorIs(t, err, ErrNotFound)
	private := must.OK(media.Readable(ctx, first, owner.ID))(t)
	assert.False(t, private.Public)
	must.OK(profiles.SetVisibility(ctx, owner.ID, true))(t)
	assert.True(t, must.OK(media.Readable(ctx, first, other.ID))(t).Public)

	settings.PictureMediaID = second
	must.OK(profiles.Save(ctx, settings))(t)
	_, err = media.Readable(ctx, first, owner.ID)
	require.ErrorIs(t, err, ErrNotFound)
	assert.Equal(t, private.Media.ObjectKey, must.OK(media.Readable(ctx, second, other.ID))(t).Media.ObjectKey)
	future := time.Now().Add(mediaRetention + time.Hour)
	require.NoError(t, media.Sweep(ctx, future))
	file, _, err := files.Get(ctx, private.Media.ObjectKey)
	require.NoError(t, err)
	require.NoError(t, file.Close())

	_, err = pool.Exec(ctx, "DELETE FROM users WHERE id = $1", owner.ID)
	require.NoError(t, err)
	require.NoError(t, media.Sweep(ctx, time.Now()))
	file, _, err = files.Get(ctx, private.Media.ObjectKey)
	require.NoError(t, err)
	require.NoError(t, file.Close())
	require.NoError(t, media.Sweep(ctx, future))
	_, _, err = files.Get(ctx, private.Media.ObjectKey)
	require.ErrorIs(t, err, blobstore.ErrNotFound)
}

func TestListHeaderVisibility(t *testing.T) {
	f := newListFixture(t, 1)
	ctx := t.Context()
	other := createTestUser(t, f.q)
	files := must.OK(blobstore.NewLocal(t.TempDir()))(t)
	t.Cleanup(func() { assert.NoError(t, files.Close()) })
	media := NewMediaService(f.q, f.lists.db, files)
	imageID := newTestUUID(t)
	imageID.Bytes[6] = imageID.Bytes[6]&0x0f | 0x70
	imageID.Bytes[8] = imageID.Bytes[8]&0x3f | 0x80
	data := must.OK(base64.StdEncoding.DecodeString(redWebP))(t)
	require.NoError(t, media.Upload(ctx, f.owner.ID, imageID, dbgen.MediaPurposeListHeader, data))

	must.OK(f.lists.Update(ctx, f.owner.ID, f.list.ID, ListPatch{HeaderMediaID: &imageID}))(t)
	assert.False(t, must.OK(media.Readable(ctx, imageID, f.owner.ID))(t).Public)
	_, err := media.Readable(ctx, imageID, other.ID)
	require.ErrorIs(t, err, ErrNotFound)
	for _, visibility := range []dbgen.ListVisibility{dbgen.ListVisibilityPublic, dbgen.ListVisibilityShared} {
		_, err := f.lists.Update(ctx, f.owner.ID, f.list.ID, ListPatch{Visibility: &visibility})
		require.ErrorIs(t, err, ErrListHeaderPrivate)
	}
	public := dbgen.ListVisibilityPublic
	empty := pgtype.UUID{}
	must.OK(f.lists.Update(ctx, f.owner.ID, f.list.ID, ListPatch{Visibility: &public, HeaderMediaID: &empty}))(t)
	_, err = media.Readable(ctx, imageID, f.owner.ID)
	require.ErrorIs(t, err, ErrNotFound)

	second := newTestUUID(t)
	second.Bytes[6] = second.Bytes[6]&0x0f | 0x70
	second.Bytes[8] = second.Bytes[8]&0x3f | 0x80
	require.NoError(t, media.Upload(ctx, f.owner.ID, second, dbgen.MediaPurposeListHeader, data))
	_, err = f.lists.Update(ctx, f.owner.ID, f.list.ID, ListPatch{HeaderMediaID: &second})
	require.ErrorIs(t, err, ErrListHeaderPrivate)

	must.OK(f.q.SetUserRoleByEmail(ctx, dbgen.SetUserRoleByEmailParams{Email: f.owner.Email, Role: dbgen.UserRoleAdmin}))(t)
	must.OK(f.lists.Update(ctx, f.owner.ID, f.list.ID, ListPatch{HeaderMediaID: &second}))(t)
	assert.True(t, must.OK(media.Readable(ctx, second, other.ID))(t).Public)

	must.OK(f.q.SetUserRoleByEmail(ctx, dbgen.SetUserRoleByEmailParams{Email: f.owner.Email, Role: f.owner.Role}))(t)
	_, err = media.Readable(ctx, second, other.ID)
	require.ErrorIs(t, err, ErrNotFound)
}
