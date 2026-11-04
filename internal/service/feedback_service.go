package service

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5/pgtype"
)

// ErrInvalidFeedback is returned for feedback with a field out of bounds:
// an empty or overlong message, or a reply address that isn't one.
var ErrInvalidFeedback = errors.New("invalid feedback")

// Field limits, matching the table's checks.
const (
	maxFeedbackMessage = 5000
	maxFeedbackEmail   = 320
	maxFeedbackMeta    = 500
)

// FeedbackService takes feedback from anyone using the app (#98). Reading
// it is an admin's job: AdminService.Feedback.
type FeedbackService struct {
	q *dbgen.Queries
}

// NewFeedbackService constructs a FeedbackService.
func NewFeedbackService(q *dbgen.Queries) *FeedbackService {
	return &FeedbackService{q: q}
}

// FeedbackFields are what a sender writes, and where from.
type FeedbackFields struct {
	Message string
	// Email is where to answer a sender without an account, a guest included;
	// ignored for one with an account, who is answered at its address.
	Email     *string
	Page      string
	UserAgent string
}

// validated trims the fields and checks them against the limits. The page
// and user agent only describe the sender, so they are cut to fit rather
// than refused.
func (f FeedbackFields) validated(signedIn bool) (FeedbackFields, error) {
	f.Message = strings.TrimSpace(f.Message)
	if f.Message == "" {
		return f, fmt.Errorf("%w: the message is empty", ErrInvalidFeedback)
	}
	if utf8.RuneCountInString(f.Message) > maxFeedbackMessage {
		return f, fmt.Errorf("%w: the message is over %d characters", ErrInvalidFeedback, maxFeedbackMessage)
	}
	if f.Email != nil {
		email := strings.TrimSpace(*f.Email)
		switch {
		case signedIn || email == "":
			f.Email = nil
		case len(email) > maxFeedbackEmail || !strings.Contains(email, "@"):
			return f, fmt.Errorf("%w: %q is not an email address", ErrInvalidFeedback, email)
		default:
			f.Email = &email
		}
	}
	f.Page = truncateRunes(f.Page, maxFeedbackMeta)
	f.UserAgent = truncateRunes(f.UserAgent, maxFeedbackMeta)
	return f, nil
}

func truncateRunes(s string, n int) string {
	if utf8.RuneCountInString(s) <= n {
		return s
	}
	return string([]rune(s)[:n])
}

// Submit stores feedback from user, the zero user for a visitor without an
// account.
func (s *FeedbackService) Submit(ctx context.Context, user dbgen.User, id pgtype.UUID, fields FeedbackFields) (dbgen.Feedback, error) {
	f, err := fields.validated(user.ID.Valid && !user.IsGuest)
	if err != nil {
		return dbgen.Feedback{}, err
	}
	row, err := s.q.CreateFeedback(ctx, dbgen.CreateFeedbackParams{
		ID: id, UserID: user.ID, Email: optionalText(f.Email), Message: f.Message,
		Page: f.Page, UserAgent: f.UserAgent, CreatedAt: requiredTimestamptz(time.Now()),
	})
	if err != nil {
		return dbgen.Feedback{}, fmt.Errorf("feedback: create: %w", err)
	}
	return row, nil
}
