package service

import (
	"context"
	"errors"
	"testing"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5/pgtype"
)

func TestTriviaPattern(t *testing.T) {
	for _, notation := range []string{"5111", "1115", "1151", " 1511 "} {
		pattern, _, err := TriviaPattern(notation)
		if err != nil || pattern != "5111" {
			t.Errorf("TriviaPattern(%q) = %q, %v; want 5111", notation, pattern, err)
		}
	}
	if _, notation, _ := TriviaPattern("1115"); notation != "1115" {
		t.Errorf("notation = %q, want the rotation as given", notation)
	}
	if _, _, err := TriviaPattern("4634"); !errors.Is(err, ErrInvalidSiteswap) {
		t.Errorf("TriviaPattern(4634) err = %v, want ErrInvalidSiteswap", err)
	}
}

func TestTriviaFieldsValidated(t *testing.T) {
	valid := func() TriviaFields {
		return TriviaFields{Notation: "1115", Title: " Bachtel is 1115 m high "}
	}
	f := valid()
	f.Description = ptr("   ")
	f.LinkURL = ptr("https://de.wikipedia.org/wiki/Bachtel")
	f.ImagePath = ptr("mountains/bachtel.jpg")
	pattern, err := f.validated()
	if err != nil {
		t.Fatalf("validated: %v", err)
	}
	if pattern != "5111" || f.Title != "Bachtel is 1115 m high" || f.Description != nil {
		t.Errorf("got pattern %q, fields %+v; want 5111, a trimmed title and no description", pattern, f)
	}
	f = valid()
	f.LinkURL = ptr("/apps/plz")
	if _, err := f.validated(); err != nil {
		t.Errorf("a path within the app: %v", err)
	}

	bad := map[string]func(*TriviaFields){
		"blank title":            func(f *TriviaFields) { f.Title = "  " },
		"javascript link":        func(f *TriviaFields) { f.LinkURL = ptr("javascript:alert(1)") },
		"protocol-relative link": func(f *TriviaFields) { f.LinkURL = ptr("//evil.example/x") },
		"data image source":      func(f *TriviaFields) { f.ImageSource = ptr("data:text/html,hi") },
		"path as image source":   func(f *TriviaFields) { f.ImageSource = ptr("/apps/plz") },
		"remote image":           func(f *TriviaFields) { f.ImagePath = ptr("https://evil.example/x.png") },
		"image outside public":   func(f *TriviaFields) { f.ImagePath = ptr("flags/../../etc/passwd.png") },
		"absolute image path":    func(f *TriviaFields) { f.ImagePath = ptr("/flags/towns/1115.png") },
		"not an image":           func(f *TriviaFields) { f.ImagePath = ptr("data/plz-siteswaps.json") },
	}
	for name, mutate := range bad {
		f := valid()
		mutate(&f)
		if _, err := f.validated(); !errors.Is(err, ErrInvalidTrivia) {
			t.Errorf("%s: err = %v, want ErrInvalidTrivia", name, err)
		}
	}
}

func TestTriviaService(t *testing.T) {
	q := newTestQueries(t)
	ctx := context.Background()
	trivia := NewTriviaService(q)
	user := createTestUser(t, q)
	fields := TriviaFields{Notation: "1115", Title: uniqueName(t, "fact"), Description: ptr("about 5111")}

	if _, err := trivia.Create(ctx, user, newTestUUID(t), fields); !errors.Is(err, ErrNotAdmin) {
		t.Fatalf("Create by a non-admin: err = %v, want ErrNotAdmin", err)
	}
	admin := makeAdmin(t, q, user)
	created, err := trivia.Create(ctx, admin, newTestUUID(t), fields)
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	if created.Notation != "1115" || created.Pattern != "5111" {
		t.Errorf("created %q filed under %q, want 1115 under 5111", created.Notation, created.Pattern)
	}

	// Every rotation lists it.
	for _, rotation := range []string{"5111", "1511"} {
		rows, err := trivia.List(ctx, rotation)
		if err != nil {
			t.Fatalf("List(%s): %v", rotation, err)
		}
		if !containsTrivia(rows, created) {
			t.Errorf("List(%s) misses the fact about 1115", rotation)
		}
	}

	fields.Title = "edited"
	if _, err := trivia.Update(ctx, user, created.ID, fields); !errors.Is(err, ErrNotAdmin) {
		t.Errorf("Update by a non-admin: err = %v, want ErrNotAdmin", err)
	}
	updated, err := trivia.Update(ctx, admin, created.ID, fields)
	if err != nil || updated.Title != "edited" {
		t.Fatalf("Update = %+v, %v; want the new title", updated, err)
	}
	if _, err := trivia.Update(ctx, admin, newTestUUID(t), fields); !errors.Is(err, ErrNotFound) {
		t.Errorf("Update of a missing fact: err = %v, want ErrNotFound", err)
	}

	if err := trivia.Delete(ctx, user, created.ID); !errors.Is(err, ErrNotAdmin) {
		t.Errorf("Delete by a non-admin: err = %v, want ErrNotAdmin", err)
	}
	if err := trivia.Delete(ctx, admin, created.ID); err != nil {
		t.Fatalf("Delete: %v", err)
	}
	if err := trivia.Delete(ctx, admin, created.ID); !errors.Is(err, ErrNotFound) {
		t.Errorf("second Delete: err = %v, want ErrNotFound", err)
	}
}

func TestTriviaService_BuiltinIsReadOnly(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	admin := makeAdmin(t, q, createTestUser(t, q))
	id := newTestUUID(t)
	if _, err := q.UpsertBuiltinTrivia(ctx, dbgen.UpsertBuiltinTriviaParams{
		ID: id, Notation: "531", Pattern: "531", Title: "built in",
		BuiltinKey: pgtype.Text{String: uniqueName(t, "test"), Valid: true},
		CreatedAt:  requiredTimestamptz(time.Now()), CreatedBy: admin.ID,
	}); err != nil {
		t.Fatalf("UpsertBuiltinTrivia: %v", err)
	}
	// Only this row: the shared test database holds the real built-in facts.
	t.Cleanup(func() { _, _ = pool.Exec(ctx, "DELETE FROM siteswap_trivia WHERE id = $1", id) })

	trivia := NewTriviaService(q)
	if _, err := trivia.Update(ctx, admin, id, TriviaFields{Notation: "531", Title: "x"}); !errors.Is(err, ErrForbidden) {
		t.Errorf("Update of a built-in fact: err = %v, want ErrForbidden", err)
	}
	if err := trivia.Delete(ctx, admin, id); !errors.Is(err, ErrForbidden) {
		t.Errorf("Delete of a built-in fact: err = %v, want ErrForbidden", err)
	}
}

func containsTrivia(rows []dbgen.Trivia, want dbgen.Trivia) bool {
	for _, r := range rows {
		if r.ID == want.ID {
			return true
		}
	}
	return false
}
