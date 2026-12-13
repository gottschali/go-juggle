// Package blobstore stores immutable objects under keys chosen by the application.
package blobstore

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/url"
	"os"
)

// ErrNotFound means the requested object does not exist.
var ErrNotFound = errors.New("object not found")

// Info holds properties of an opened object.
type Info struct {
	Size int64
}

// Store reads and writes objects by key. Delete succeeds for missing keys.
type Store interface {
	Put(ctx context.Context, key string, r io.Reader, size int64, contentType string) error
	Get(ctx context.Context, key string) (io.ReadCloser, Info, error)
	Delete(ctx context.Context, key string) error
}

// FromEnv prefers S3 when configured and rejects incomplete S3 configuration.
func FromEnv() (Store, error) {
	endpoint := os.Getenv("MEDIA_S3_ENDPOINT")
	bucket := os.Getenv("MEDIA_S3_BUCKET")
	accessKey := os.Getenv("MEDIA_S3_ACCESS_KEY_ID")
	secret := os.Getenv("MEDIA_S3_SECRET_ACCESS_KEY")
	if endpoint != "" || bucket != "" || accessKey != "" || secret != "" {
		u, err := url.Parse(endpoint)
		if err != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil ||
			(u.Path != "" && u.Path != "/") || u.RawQuery != "" || u.Fragment != "" ||
			bucket == "" || accessKey == "" || secret == "" {
			return nil, fmt.Errorf("configure all MEDIA_S3_* variables with an HTTPS endpoint")
		}
		return newS3(endpoint, bucket, accessKey, secret), nil
	}
	if dir := os.Getenv("MEDIA_DIR"); dir != "" {
		return NewLocal(dir)
	}
	return nil, nil
}
