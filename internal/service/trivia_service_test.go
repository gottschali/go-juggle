package service

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"

	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/jackc/pgx/v5/pgtype"
)

func TestTriviaPattern(t *testing.T) {
	for _, notation := range []string{"5111", "1115", "1151", " 1511 "} {
		pattern, _, err := TriviaPattern(notation)
		require.NoError(t, err)
		assert.Equal(t, "5111", pattern, "TriviaPattern(%q) = %q, %v; want 5111", notation, pattern, err)
	}
	_, notation, _ := TriviaPattern("1115")
	assert.Equal(t, "1115", notation)
	_, _, err := TriviaPattern("4634")
	require.ErrorIs(t, err, ErrInvalidSiteswap)
}

func TestTriviaFieldsValidated(t *testing.T) {
	valid := func() TriviaFields {
		return TriviaFields{Notation: "1115", Title: " Bachtel is 1115 m high "}
	}
	f := valid()
	f.Description = new("   ")
	f.LinkURL = new("https://de.wikipedia.org/wiki/Bachtel")
	f.ImagePath = new("mountains/bachtel.jpg")
	pattern, err := f.validated()
	require.NoError(t, err, "validated")
	assert.Equal(t, "5111", pattern, "got pattern %q, fields %+v; want 5111, a trimmed title and no description", pattern, f)
	assert.Equal(t, "Bachtel is 1115 m high", f.Title, "got pattern %q, fields %+v; want 5111, a trimmed title and no description", pattern, f)
	assert.Nil(t, f.Description, "got pattern %q, fields %+v; want 5111, a trimmed title and no description", pattern, f)
	f = valid()
	f.LinkURL = new("/apps/plz")
	must.OK(f.validated())(t, "a path within the app")

	bad := map[string]func(*TriviaFields){
		"blank title":            func(f *TriviaFields) { f.Title = "  " },
		"javascript link":        func(f *TriviaFields) { f.LinkURL = new("javascript:alert(1)") },
		"protocol-relative link": func(f *TriviaFields) { f.LinkURL = new("//evil.example/x") },
		"data image source":      func(f *TriviaFields) { f.ImageSource = new("data:text/html,hi") },
		"path as image source":   func(f *TriviaFields) { f.ImageSource = new("/apps/plz") },
		"remote image":           func(f *TriviaFields) { f.ImagePath = new("https://evil.example/x.png") },
		"image outside public":   func(f *TriviaFields) { f.ImagePath = new("flags/../../etc/passwd.png") },
		"absolute image path":    func(f *TriviaFields) { f.ImagePath = new("/flags/towns/1115.png") },
		"not an image":           func(f *TriviaFields) { f.ImagePath = new("data/plz-siteswaps.json") },
	}
	for name, mutate := range bad {
		f := valid()
		mutate(&f)
		_, err := f.validated()
		require.ErrorIs(t, err, ErrInvalidTrivia, "%s: err = %v, want ErrInvalidTrivia", name, err)
	}
}

func TestTriviaService(t *testing.T) {
	q := newTestQueries(t)
	ctx := context.Background()
	trivia := NewTriviaService(q)
	user := createTestUser(t, q)
	fields := TriviaFields{Notation: "1115", Title: "fact", Description: new("about 5111")}

	_, err := trivia.Create(ctx, user, newTestUUID(t), fields)
	require.ErrorIs(t, err, ErrNotAdmin)
	admin := makeAdmin(t, q, user)
	created, err := trivia.Create(ctx, admin, newTestUUID(t), fields)
	require.NoError(t, err, "Create")
	assert.Equal(t, "1115", created.Notation, "created %q filed under %q, want 1115 under 5111", created.Notation, created.Pattern)
	assert.Equal(t, "5111", created.Pattern, "created %q filed under %q, want 1115 under 5111", created.Notation, created.Pattern)

	// Every rotation lists it.
	for _, rotation := range []string{"5111", "1511"} {
		rows := must.OK(trivia.List(ctx, rotation))(t, "List(%s)", rotation)
		assert.Len(t, rows, 1, "List(%s) = %v, want just the fact about 1115", rotation, rows)
		assert.Equal(t, created.ID, rows[0].ID, "List(%s) = %v, want just the fact about 1115", rotation, rows)
	}

	fields.Title = "edited"
	_, err = trivia.Update(ctx, user, created.ID, fields)
	require.ErrorIs(t, err, ErrNotAdmin)
	updated, err := trivia.Update(ctx, admin, created.ID, fields)
	require.NoError(t, err)
	require.Equal(t, "edited", updated.Title, "Update = %+v, %v; want the new title", updated, err)
	_, err = trivia.Update(ctx, admin, newTestUUID(t), fields)
	require.ErrorIs(t, err, ErrNotFound)

	err = trivia.Delete(ctx, user, created.ID)
	require.ErrorIs(t, err, ErrNotAdmin)
	require.NoError(t, trivia.Delete(ctx, admin, created.ID), "Delete")
	err = trivia.Delete(ctx, admin, created.ID)
	require.ErrorIs(t, err, ErrNotFound)
}

func TestTriviaService_BuiltinIsReadOnly(t *testing.T) {
	q := newTestQueries(t)
	ctx := context.Background()
	admin := makeAdmin(t, q, createTestUser(t, q))
	id := newTestUUID(t)
	_, err := q.UpsertBuiltinTrivia(ctx, dbgen.UpsertBuiltinTriviaParams{
		ID: id, Notation: "531", Pattern: "531", Title: "built in",
		BuiltinKey: pgtype.Text{String: "test", Valid: true},
		CreatedAt:  requiredTimestamptz(time.Now()), CreatedBy: admin.ID,
	})
	require.NoError(t, err, "UpsertBuiltinTrivia")

	trivia := NewTriviaService(q)
	_, err = trivia.Update(ctx, admin, id, TriviaFields{Notation: "531", Title: "x"})
	require.ErrorIs(t, err, ErrForbidden)
	err = trivia.Delete(ctx, admin, id)
	require.ErrorIs(t, err, ErrForbidden)
}
