package service

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"regexp"
	"strings"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/pkg/siteswap"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// ErrInvalidTrivia is returned for a fact with a field out of bounds, such
// as a link that isn't https:// or a picture the app doesn't serve.
var ErrInvalidTrivia = errors.New("invalid trivia")

// TriviaService backs the Trivia section of a siteswap's Info page: fun
// facts about a pattern, readable by everyone and written by admins.
// Built-in facts (loaded by internal/builtin) are read-only here.
type TriviaService struct {
	q *dbgen.Queries
}

// NewTriviaService constructs a TriviaService.
func NewTriviaService(q *dbgen.Queries) *TriviaService {
	return &TriviaService{q: q}
}

// TriviaPattern is the key facts are filed under: the canonical rotation
// of a valid siteswap, so 1115, 1151, 1511 and 5111 share their facts.
// It also returns the pattern's notation as the library writes it.
func TriviaPattern(notation string) (pattern, normalized string, err error) {
	s, err := siteswap.New(strings.TrimSpace(notation))
	if err != nil {
		return "", "", fmt.Errorf("%w %q: %w", ErrInvalidSiteswap, notation, err)
	}
	if s.Normalized != "" {
		return s.Normalized, s.Notation, nil
	}
	return s.Notation, s.Notation, nil
}

// TriviaFields are a fact's editable fields. Optional ones are nil or
// blank when absent.
type TriviaFields struct {
	Notation    string
	Title       string
	Description *string
	LinkURL     *string
	ImagePath   *string
	ImageCredit *string
	ImageSource *string
}

// Field limits, matching the table's checks where it has them.
const (
	maxTriviaTitle       = 200
	maxTriviaDescription = 2000
	maxTriviaURL         = 2000
	maxTriviaCredit      = 300
)

// triviaImageRe is a picture under the web app's public directory:
// lower-case top directory, plain file names, an image extension. No
// scheme, no host, no "..", so it can only ever be one of our own files.
var triviaImageRe = regexp.MustCompile(`^[a-z0-9-]+(/[A-Za-z0-9_-][A-Za-z0-9_.-]*)+\.(png|jpe?g|svg|webp|gif)$`)

// checkLink accepts an absolute https:// (or http://) URL, or a path
// within the app ("/apps/plz"), but not a protocol-relative "//host".
func checkLink(field, s string, allowPath bool) error {
	if len(s) > maxTriviaURL {
		return fmt.Errorf("%w: %s is too long", ErrInvalidTrivia, field)
	}
	if allowPath && strings.HasPrefix(s, "/") && !strings.HasPrefix(s, "//") && !strings.Contains(s, `\`) {
		return nil
	}
	u, err := url.Parse(s)
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" {
		if allowPath {
			return fmt.Errorf("%w: %s must be an http(s) URL or a path starting with /", ErrInvalidTrivia, field)
		}
		return fmt.Errorf("%w: %s must be an http(s) URL", ErrInvalidTrivia, field)
	}
	return nil
}

// validated trims f and checks it, returning its canonical pattern.
func (f *TriviaFields) validated() (string, error) {
	pattern, notation, err := TriviaPattern(f.Notation)
	if err != nil {
		return "", err
	}
	f.Notation = notation
	f.Title = strings.TrimSpace(f.Title)
	switch {
	case f.Title == "":
		return "", fmt.Errorf("%w: the title is empty", ErrInvalidTrivia)
	case len([]rune(f.Title)) > maxTriviaTitle:
		return "", fmt.Errorf("%w: the title is longer than %d characters", ErrInvalidTrivia, maxTriviaTitle)
	}
	for _, p := range []**string{&f.Description, &f.LinkURL, &f.ImagePath, &f.ImageCredit, &f.ImageSource} {
		if *p != nil {
			if s := strings.TrimSpace(**p); s == "" {
				*p = nil
			} else {
				*p = &s
			}
		}
	}
	if f.Description != nil && len([]rune(*f.Description)) > maxTriviaDescription {
		return "", fmt.Errorf("%w: the description is longer than %d characters", ErrInvalidTrivia, maxTriviaDescription)
	}
	if f.ImageCredit != nil && len([]rune(*f.ImageCredit)) > maxTriviaCredit {
		return "", fmt.Errorf("%w: the image credit is longer than %d characters", ErrInvalidTrivia, maxTriviaCredit)
	}
	if f.LinkURL != nil {
		if err := checkLink("the link", *f.LinkURL, true); err != nil {
			return "", err
		}
	}
	if f.ImageSource != nil {
		if err := checkLink("the image source", *f.ImageSource, false); err != nil {
			return "", err
		}
	}
	if f.ImagePath != nil && (!triviaImageRe.MatchString(*f.ImagePath) || strings.Contains(*f.ImagePath, "..")) {
		return "", fmt.Errorf("%w: the image must be a picture the app serves, like flags/towns/1115.png", ErrInvalidTrivia)
	}
	return pattern, nil
}

// List returns the facts about notation's pattern, which includes those
// about its rotations.
func (s *TriviaService) List(ctx context.Context, notation string) ([]dbgen.Trivia, error) {
	pattern, _, err := TriviaPattern(notation)
	if err != nil {
		return nil, err
	}
	rows, err := s.q.ListTriviaByPattern(ctx, pattern)
	if err != nil {
		return nil, fmt.Errorf("trivia: list: %w", err)
	}
	return rows, nil
}

// Create adds a fact.
func (s *TriviaService) Create(ctx context.Context, admin dbgen.User, id pgtype.UUID, f TriviaFields) (dbgen.Trivia, error) {
	if !IsAdmin(admin) {
		return dbgen.Trivia{}, ErrNotAdmin
	}
	pattern, err := f.validated()
	if err != nil {
		return dbgen.Trivia{}, err
	}
	t, err := s.q.CreateTrivia(ctx, dbgen.CreateTriviaParams{
		ID: id, Notation: f.Notation, Pattern: pattern, Title: f.Title,
		Description: optionalText(f.Description), LinkUrl: optionalText(f.LinkURL),
		ImagePath: optionalText(f.ImagePath), ImageCredit: optionalText(f.ImageCredit), ImageSource: optionalText(f.ImageSource),
		CreatedAt: requiredTimestamptz(time.Now()), CreatedBy: admin.ID,
	})
	if err != nil {
		return dbgen.Trivia{}, fmt.Errorf("trivia: create: %w", err)
	}
	return t, nil
}

// Update replaces an admin's fact's fields. A built-in fact is forbidden:
// it would be overwritten by the next load of the built-in data.
func (s *TriviaService) Update(ctx context.Context, admin dbgen.User, id pgtype.UUID, f TriviaFields) (dbgen.Trivia, error) {
	if !IsAdmin(admin) {
		return dbgen.Trivia{}, ErrNotAdmin
	}
	pattern, err := f.validated()
	if err != nil {
		return dbgen.Trivia{}, err
	}
	t, err := s.q.UpdateTrivia(ctx, dbgen.UpdateTriviaParams{
		ID: id, Notation: f.Notation, Pattern: pattern, Title: f.Title,
		Description: optionalText(f.Description), LinkUrl: optionalText(f.LinkURL),
		ImagePath: optionalText(f.ImagePath), ImageCredit: optionalText(f.ImageCredit), ImageSource: optionalText(f.ImageSource),
		UpdatedAt: requiredTimestamptz(time.Now()), UpdatedBy: admin.ID,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return dbgen.Trivia{}, s.missingOrBuiltin(ctx, id)
	}
	if err != nil {
		return dbgen.Trivia{}, fmt.Errorf("trivia: update: %w", err)
	}
	return t, nil
}

// Delete removes an admin's fact; a built-in one is forbidden, as for
// Update.
func (s *TriviaService) Delete(ctx context.Context, admin dbgen.User, id pgtype.UUID) error {
	if !IsAdmin(admin) {
		return ErrNotAdmin
	}
	n, err := s.q.DeleteTrivia(ctx, id)
	if err != nil {
		return fmt.Errorf("trivia: delete: %w", err)
	}
	if n == 0 {
		return s.missingOrBuiltin(ctx, id)
	}
	return nil
}

// missingOrBuiltin tells why an edit of id touched no row.
func (s *TriviaService) missingOrBuiltin(ctx context.Context, id pgtype.UUID) error {
	t, err := s.q.GetTrivia(ctx, id)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return ErrNotFound
	case err != nil:
		return fmt.Errorf("trivia: get: %w", err)
	case t.BuiltinKey.Valid:
		return fmt.Errorf("%w: built-in trivia come from the app's data", ErrForbidden)
	}
	return ErrNotFound
}
