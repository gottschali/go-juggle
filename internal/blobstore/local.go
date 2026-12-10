package blobstore

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"io"
	"io/fs"
	"os"
	"path"
)

// Local stores objects beneath an open directory.
type Local struct {
	root *os.Root
}

// NewLocal creates or opens the directory used for objects.
func NewLocal(dir string) (*Local, error) {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		return nil, err
	}
	return &Local{root: root}, nil
}

// Close releases the directory handle.
func (s *Local) Close() error { return s.root.Close() }

// Put writes a complete object and publishes it atomically.
func (s *Local) Put(ctx context.Context, key string, r io.Reader, size int64, _ string) error {
	if !fs.ValidPath(key) || key == "." {
		return fs.ErrInvalid
	}
	dir := path.Dir(key)
	if err := s.root.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	// Create a temporary file in the destination directory and publish only
	// after the complete object has been written.
	var suffix [16]byte
	rand.Read(suffix[:])
	name := path.Join(dir, ".upload-"+hex.EncodeToString(suffix[:]))
	temp, err := s.root.OpenFile(name, os.O_RDWR|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		return err
	}
	defer func() { _ = s.root.Remove(name) }()
	n, copyErr := io.Copy(temp, r)
	closeErr := temp.Close()
	if err := errors.Join(copyErr, closeErr, ctx.Err()); err != nil {
		return err
	}
	if n != size {
		return io.ErrUnexpectedEOF
	}
	return s.root.Rename(name, key)
}

// Get opens an object. The caller closes the returned reader.
func (s *Local) Get(ctx context.Context, key string) (io.ReadCloser, Info, error) {
	if err := ctx.Err(); err != nil {
		return nil, Info{}, err
	}
	f, err := s.root.Open(key)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, Info{}, ErrNotFound
	}
	if err != nil {
		return nil, Info{}, err
	}
	info, err := f.Stat()
	if err != nil || !info.Mode().IsRegular() {
		_ = f.Close()
		return nil, Info{}, errors.Join(ErrNotFound, err)
	}
	return f, Info{Size: info.Size()}, nil
}

// Delete removes an object if it exists.
func (s *Local) Delete(ctx context.Context, key string) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	err := s.root.Remove(key)
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	return err
}
