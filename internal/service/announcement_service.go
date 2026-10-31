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

// ErrInvalidAnnouncement is returned for an announcement with a field out
// of bounds: no title, an overlong body, a link that is neither a path in
// the app nor an http(s) URL, or an expiry before it is published.
var ErrInvalidAnnouncement = errors.New("invalid announcement")

// Field limits, matching the table's checks.
const (
	maxAnnouncementTitle = 120
	maxAnnouncementBody  = 2000
	maxAnnouncementLink  = 500
)

// AnnouncementService holds the news admins write for everyone (#225):
// writing and withdrawing them is for admins, reading the live ones and
// dismissing them for anyone.
type AnnouncementService struct {
	q *dbgen.Queries
}

// NewAnnouncementService constructs an AnnouncementService.
func NewAnnouncementService(q *dbgen.Queries) *AnnouncementService {
	return &AnnouncementService{q: q}
}

// AnnouncementFields are what an admin writes.
type AnnouncementFields struct {
	Title string
	Body  string
	// Link is where "Read more" goes: a path in the app or an http(s) URL.
	Link      *string
	PublishAt time.Time
	ExpiresAt *time.Time
}

// validated trims the fields and checks them against the limits.
func (f AnnouncementFields) validated() (AnnouncementFields, error) {
	f.Title = strings.TrimSpace(f.Title)
	f.Body = strings.TrimSpace(f.Body)
	switch {
	case f.Title == "":
		return f, fmt.Errorf("%w: the title is empty", ErrInvalidAnnouncement)
	case utf8.RuneCountInString(f.Title) > maxAnnouncementTitle:
		return f, fmt.Errorf("%w: the title is over %d characters", ErrInvalidAnnouncement, maxAnnouncementTitle)
	case utf8.RuneCountInString(f.Body) > maxAnnouncementBody:
		return f, fmt.Errorf("%w: the text is over %d characters", ErrInvalidAnnouncement, maxAnnouncementBody)
	case f.PublishAt.IsZero():
		return f, fmt.Errorf("%w: it has no publish time", ErrInvalidAnnouncement)
	case f.ExpiresAt != nil && !f.ExpiresAt.After(f.PublishAt):
		return f, fmt.Errorf("%w: it expires before it is published", ErrInvalidAnnouncement)
	}
	if f.Link != nil {
		link, err := announcementLink(*f.Link)
		if err != nil {
			return f, err
		}
		f.Link = link
	}
	return f, nil
}

// announcementLink is a link checked for the app to render as "Read more":
// a path in the app (/changelog), or an http(s) URL. A blank one is none.
func announcementLink(raw string) (*string, error) {
	link := strings.TrimSpace(raw)
	switch {
	case link == "":
		return nil, nil
	case len(link) > maxAnnouncementLink:
		return nil, fmt.Errorf("%w: the link is over %d characters", ErrInvalidAnnouncement, maxAnnouncementLink)
	// A path in the app, but not //host: that one leaves it.
	case strings.HasPrefix(link, "/") && !strings.HasPrefix(link, "//"):
		return &link, nil
	}
	link, err := ValidateLinkURL(link)
	if err != nil {
		return nil, fmt.Errorf("%w: the link is neither a path in the app nor %w", ErrInvalidAnnouncement, err)
	}
	return &link, nil
}

// Create stores an announcement an admin wrote, to show from its publish
// time on.
func (s *AnnouncementService) Create(ctx context.Context, admin dbgen.User, id pgtype.UUID, fields AnnouncementFields) (dbgen.Announcement, error) {
	if !IsAdmin(admin) {
		return dbgen.Announcement{}, ErrNotAdmin
	}
	f, err := fields.validated()
	if err != nil {
		return dbgen.Announcement{}, err
	}
	row, err := s.q.CreateAnnouncement(ctx, dbgen.CreateAnnouncementParams{
		ID: id, Title: f.Title, Body: f.Body, Link: optionalText(f.Link),
		PublishAt: requiredTimestamptz(f.PublishAt), ExpiresAt: optionalTimestamptz(f.ExpiresAt),
		CreatedBy: admin.ID, CreatedAt: requiredTimestamptz(time.Now()),
	})
	if err != nil {
		return dbgen.Announcement{}, fmt.Errorf("announcement: create: %w", err)
	}
	return row, nil
}

// AdminAnnouncementRow is one announcement in the admin panel's list.
type AdminAnnouncementRow = dbgen.AdminListAnnouncementsRow

// All lists every announcement for the admin panel, the latest to publish
// first: the scheduled, the live and the expired.
func (s *AnnouncementService) All(ctx context.Context, admin dbgen.User, limit int32) ([]AdminAnnouncementRow, error) {
	if !IsAdmin(admin) {
		return nil, ErrNotAdmin
	}
	rows, err := s.q.AdminListAnnouncements(ctx, limit)
	if err != nil {
		return nil, fmt.Errorf("announcement: list: %w", err)
	}
	return rows, nil
}

// Delete withdraws an announcement: it no longer shows to anyone.
func (s *AnnouncementService) Delete(ctx context.Context, admin dbgen.User, id pgtype.UUID) error {
	if !IsAdmin(admin) {
		return ErrNotAdmin
	}
	n, err := s.q.DeleteAnnouncement(ctx, id)
	if err != nil {
		return fmt.Errorf("announcement: delete: %w", err)
	}
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

// Live lists the announcements showing now, newest first: published, not
// expired, and not dismissed by user (the zero user for a visitor, who
// dismisses in the browser instead).
func (s *AnnouncementService) Live(ctx context.Context, user dbgen.User, now time.Time) ([]dbgen.Announcement, error) {
	rows, err := s.q.ListLiveAnnouncements(ctx, dbgen.ListLiveAnnouncementsParams{
		Now: requiredTimestamptz(now), UserID: user.ID,
	})
	if err != nil {
		return nil, fmt.Errorf("announcement: live: %w", err)
	}
	return rows, nil
}

// Dismiss hides an announcement from user for good, on every device.
// Dismissing one twice, or one withdrawn meanwhile, is not an error.
func (s *AnnouncementService) Dismiss(ctx context.Context, user dbgen.User, id pgtype.UUID) error {
	err := s.q.DismissAnnouncement(ctx, dbgen.DismissAnnouncementParams{
		UserID: user.ID, AnnouncementID: id, DismissedAt: requiredTimestamptz(time.Now()),
	})
	if err != nil {
		return fmt.Errorf("announcement: dismiss: %w", err)
	}
	return nil
}
