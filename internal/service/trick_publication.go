package service

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/limits"
	"github.com/gottschali/go-juggle/pkg/siteswap"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// Errors returned by publication, withdrawal, and community merges.
var (
	ErrInvalidPublication    = errors.New("invalid community trick")
	ErrCommunityNameTaken    = errors.New("a community trick already has that name and prop count")
	ErrCommunityInUse        = errors.New("someone else has this trick in their library")
	ErrCommunityPropsLocked  = errors.New("the prop count is locked because another user has this trick in their library")
	ErrCommunityWithdrawn    = errors.New("this trick is no longer available in the community catalog")
	ErrCommunityPatternTaken = errors.New("a community trick already uses that siteswap without a name")
)

// SystemAccountEmail identifies the built-in owner of community tricks.
const SystemAccountEmail = "system@gojuggle.invalid"

const maxPublicationDescription = 500

var (
	propWord   = regexp.MustCompile(`(?i)\b(?:balls?|clubs?|rings?|props?)\b`)
	propPrefix = regexp.MustCompile(`(?i)^(\d+)\s*(?:balls?|clubs?|rings?|props?|[bcr])\s+`)
	copySuffix = regexp.MustCompile(`(?i)\(copy(?:\s+\d+)?\)$`)
)

// PublicationPreview is the proposed name and the existing community
// entries an author should see before publishing.
type PublicationPreview struct {
	Name    string
	Matches []PublicationMatch
}

// PublicationMatch describes a catalog entry and whether it can replace the private trick.
type PublicationMatch struct {
	dbgen.ListPublicationMatchesRow
	CanUse bool
}

// PreviewPublication suggests a name and finds existing matches for an owned trick.
func (s *TrickService) PreviewPublication(ctx context.Context, author dbgen.User, id pgtype.UUID) (PublicationPreview, error) {
	if err := canPublish(author); err != nil {
		return PublicationPreview{}, err
	}
	trick, err := s.getOwned(ctx, author.ID, id)
	if err != nil {
		return PublicationPreview{}, err
	}
	pattern, err := publicationPattern(ctx, s.q, trick.SiteswapID)
	if err != nil {
		return PublicationPreview{}, err
	}
	notation := pattern.Notation
	if !trick.SiteswapID.Valid {
		// Publish gives such a trick the siteswap its name spells; match as if it had it.
		notation = nameSiteswap(trick.Name.String)
		if notation != "" {
			row, err := s.q.GetSiteswapByNotation(ctx, notation)
			if err != nil && !errors.Is(err, pgx.ErrNoRows) {
				return PublicationPreview{}, fmt.Errorf("publication: look up named siteswap: %w", err)
			}
			trick.SiteswapID = row.ID
		}
	}
	name := publicationName(trick.Name.String, notation)
	if !copySuffix.MatchString(name) && !copySuffix.MatchString(formatPublicationName(name)) {
		name = formatPublicationName(name)
	}
	matches, err := s.publicationMatches(ctx, trick, communityMatchName(name))
	if err != nil {
		return PublicationPreview{}, err
	}
	return PublicationPreview{Name: name, Matches: matches}, nil
}

// SharedCommunityMatches finds compatible alternatives to copying a readable trick.
func (s *TrickService) SharedCommunityMatches(ctx context.Context, viewer, id pgtype.UUID) ([]PublicationMatch, error) {
	trick, err := s.GetReadable(ctx, viewer, id)
	if err != nil {
		return nil, err
	}
	matches, err := s.publicationMatches(ctx, trick, communityMatchName(trick.Name.String))
	if err != nil {
		return nil, err
	}
	return slices.DeleteFunc(matches, func(match PublicationMatch) bool {
		return !match.CanUse || match.ID == trick.ID
	}), nil
}

func (s *TrickService) publicationMatches(ctx context.Context, trick dbgen.Trick, name string) ([]PublicationMatch, error) {
	props, err := effectiveTrickProps(ctx, s.q, trick)
	if err != nil {
		return nil, err
	}
	rows, err := s.q.ListPublicationMatches(ctx, dbgen.ListPublicationMatchesParams{
		Name: nonEmptyText(&name), SiteswapID: trick.SiteswapID,
	})
	if err != nil {
		return nil, fmt.Errorf("publication: find matches: %w", err)
	}
	matches := make([]PublicationMatch, len(rows))
	for i, row := range rows {
		matches[i] = PublicationMatch{
			ListPublicationMatchesRow: row,
			CanUse:                    compatibleCommunityTrick(trick, props, row.SiteswapID, row.Name, pgtype.Int2{Int16: row.NumProps, Valid: row.NumProps > 0}),
		}
	}
	return matches, nil
}

// Publish transfers the trick to the system account and records the
// publication in the same transaction as the transfer and quota checks.
func (s *TrickService) Publish(ctx context.Context, author dbgen.User, id pgtype.UUID, name, description string, selected ...pgtype.UUID) (dbgen.Trick, error) {
	if err := canPublish(author); err != nil {
		return dbgen.Trick{}, err
	}
	var published dbgen.Trick
	err := inAccountTx(ctx, s.db, s.q, author.ID, func(q *dbgen.Queries, _ pgx.Tx) error {
		community, err := lockPublicationCommunity(ctx, q)
		if err != nil {
			return err
		}
		trick, err := lockOwnedTrick(ctx, q, author.ID, id)
		if err != nil {
			return err
		}
		now := time.Now()
		if err := checkPublicationLimit(ctx, q, author.ID, now); err != nil {
			return err
		}
		if trick, err = adoptNamedSiteswap(ctx, q, trick, name); err != nil {
			return err
		}
		pattern, err := publicationPattern(ctx, q, trick.SiteswapID)
		if err != nil {
			return err
		}
		name, description, err := validatePublication(ctx, q, trick.SiteswapID, pattern.Notation, name, description)
		if err != nil {
			return err
		}
		props := trick.NumProps
		if pattern.NumProps > 0 {
			props = pgtype.Int2{Int16: int16(pattern.NumProps), Valid: true}
		}
		published, err = q.PublishTrick(ctx, dbgen.PublishTrickParams{
			ID: id, Community: community, Author: author.ID, PublishedAt: requiredTimestamptz(now),
			Name: nonEmptyText(&name), Description: nonEmptyText(&description), NumProps: props,
		})
		if err != nil {
			return dbError("publication: transfer trick", err)
		}
		if err := q.PublishTrickLinks(ctx, dbgen.PublishTrickLinksParams{TrickID: id, Author: author.ID, Community: community, Selected: selected}); err != nil {
			return err
		}
		if err := transferTrickCredits(ctx, q, id, community); err != nil {
			return err
		}
		if err := q.RememberPublishedTrickUse(ctx, dbgen.RememberPublishedTrickUseParams{TrickID: id, Community: community}); err != nil {
			return fmt.Errorf("publication: remember existing use: %w", err)
		}
		if err := q.DropCommunityOwnershipMembership(ctx, dbgen.DropCommunityOwnershipMembershipParams{UserID: community, TrickID: id}); err != nil {
			return fmt.Errorf("publication: remove community account membership: %w", err)
		}
		if err := q.RecordTrickPublication(ctx, dbgen.RecordTrickPublicationParams{
			ID: newV7(), PublisherID: author.ID, PublishedAt: requiredTimestamptz(now),
		}); err != nil {
			return fmt.Errorf("publication: record event: %w", err)
		}
		return nil
	})
	if err != nil {
		return dbgen.Trick{}, err
	}
	return published, nil
}

// WithdrawPublication returns a community trick to the publisher's
// private library if nobody else has used it. Publication history stays.
func (s *TrickService) WithdrawPublication(ctx context.Context, author pgtype.UUID, id pgtype.UUID) (dbgen.Trick, error) {
	var restored dbgen.Trick
	err := inAccountTx(ctx, s.db, s.q, author, func(q *dbgen.Queries, _ pgx.Tx) error {
		community, err := lockPublicationCommunity(ctx, q)
		if err != nil {
			return err
		}
		trick, err := q.LockLiveTrick(ctx, id)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("publication: lock trick for withdrawal: %w", err)
		}
		if trick.Visibility == dbgen.TrickVisibilityPrivate {
			if trick.OwnerID != author || !trick.PublishedAt.Valid {
				return ErrNotFound
			}
			restored = trick
			return nil
		}
		if trick.OwnerID != community || trick.PublishedBy != author {
			return ErrForbidden
		}
		inUse, err := q.HasOtherTrickLibraryMembers(ctx, dbgen.HasOtherTrickLibraryMembersParams{TrickID: id, AuthorID: author})
		if err != nil {
			return fmt.Errorf("publication: check library use: %w", err)
		}
		if inUse {
			return ErrCommunityInUse
		}
		restored, err = q.WithdrawTrickPublication(ctx, dbgen.WithdrawTrickPublicationParams{
			ID: id, Author: author, Now: requiredTimestamptz(time.Now()),
		})
		if err != nil {
			return dbError("publication: restore private owner", err)
		}
		if err := q.WithdrawTrickLinks(ctx, dbgen.WithdrawTrickLinksParams{TrickID: id, Author: author}); err != nil {
			return err
		}
		return transferTrickCredits(ctx, q, id, author)
	})
	if err != nil {
		return dbgen.Trick{}, err
	}
	return restored, nil
}

func lockPublicationCommunity(ctx context.Context, q *dbgen.Queries) (pgtype.UUID, error) {
	community, err := q.GetCommunityAccount(ctx, pgtype.Text{String: SystemAccountEmail, Valid: true})
	if err != nil {
		return pgtype.UUID{}, fmt.Errorf("publication: get community account: %w", err)
	}
	// Serialize catalog changes across publishers.
	if _, err := q.LockAccountUsage(ctx, community); err != nil {
		return pgtype.UUID{}, fmt.Errorf("publication: lock community account: %w", err)
	}
	return community, nil
}

func transferTrickCredits(ctx context.Context, q *dbgen.Queries, id, creator pgtype.UUID) error {
	if err := q.SetTrickReferenceCreator(ctx, dbgen.SetTrickReferenceCreatorParams{TrickID: id, Creator: creator}); err != nil {
		return fmt.Errorf("publication: transfer references: %w", err)
	}
	return nil
}

func canPublish(author dbgen.User) error {
	if !author.ID.Valid || author.IsGuest || author.IsSystem {
		return fmt.Errorf("%w: sign in with a registered account to publish a trick", ErrGuestNotAllowed)
	}
	return nil
}

func publicationPattern(ctx context.Context, q *dbgen.Queries, id pgtype.UUID) (dbgen.GetSiteswapRow, error) {
	if !id.Valid {
		return dbgen.GetSiteswapRow{}, nil
	}
	pattern, err := q.GetSiteswap(ctx, id)
	if err != nil {
		return dbgen.GetSiteswapRow{}, fmt.Errorf("publication: get siteswap: %w", err)
	}
	return pattern, nil
}

func checkPublicationLimit(ctx context.Context, q *dbgen.Queries, author pgtype.UUID, now time.Time) error {
	boundary, err := q.GetPublicationBoundary(ctx, dbgen.GetPublicationBoundaryParams{
		PublisherID: author, Since: requiredTimestamptz(now.Add(-limits.PublicationWindow)),
		SkipRows: limits.PublicationsPerAccount - 1,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("publication: check allowance: %w", err)
	}
	return limits.RateError{
		Action: "publishing tricks", Scope: "for your account",
		Capacity: limits.PublicationsPerAccount, Window: limits.PublicationWindow,
		RetryAfter: boundary.Time.Add(limits.PublicationWindow).Sub(now),
	}
}

// nameSiteswap is the canonical siteswap a name spells ("747525", "5b 531"),
// else "".
func nameSiteswap(name string) string {
	candidate := propPrefix.ReplaceAllString(strings.Join(strings.Fields(name), " "), "")
	if !strings.ContainsFunc(candidate, unicode.IsDigit) {
		return ""
	}
	parsed, err := siteswap.New(candidate)
	if err != nil {
		return ""
	}
	return parsed.Normalized
}

// adoptNamedSiteswap gives a trick saved without a siteswap the one its
// public or private name spells, so a trick named "747525" publishes as
// that pattern rather than failing the name rules.
func adoptNamedSiteswap(ctx context.Context, q *dbgen.Queries, trick dbgen.Trick, publicName string) (dbgen.Trick, error) {
	if trick.SiteswapID.Valid {
		return trick, nil
	}
	notation := cmp.Or(nameSiteswap(publicName), nameSiteswap(trick.Name.String))
	if notation == "" {
		return trick, nil
	}
	id, err := GetOrCreateSiteswap(ctx, q, notation)
	if err != nil {
		return trick, err
	}
	if err := q.SetTrickSiteswap(ctx, dbgen.SetTrickSiteswapParams{ID: trick.ID, SiteswapID: id}); err != nil {
		return trick, fmt.Errorf("publication: set named siteswap: %w", err)
	}
	trick.SiteswapID = id
	return trick, nil
}

func publicationName(raw, notation string) string {
	name := strings.Join(strings.Fields(raw), " ")
	if notation != "" {
		candidate := propPrefix.ReplaceAllString(name, "")
		if parsed, err := siteswap.New(candidate); err == nil && parsed.Normalized == notation {
			return ""
		}
	}
	return name
}

func validatePublication(ctx context.Context, q *dbgen.Queries, siteswapID pgtype.UUID, notation, rawName, description string) (string, string, error) {
	name, description, err := validateCommunityText(siteswapID, notation, rawName, description)
	if err != nil {
		return "", "", err
	}
	if siteswapID.Valid {
		variation, err := q.HasCommunityPattern(ctx, siteswapID)
		if err != nil {
			return "", "", fmt.Errorf("publication: check for variations: %w", err)
		}
		if variation && (name == "" || description == "") {
			return "", "", fmt.Errorf("%w: give this variation a distinct name and a short description", ErrInvalidPublication)
		}
	}
	return name, description, nil
}

func validateCommunityText(siteswapID pgtype.UUID, notation, rawName, description string) (string, string, error) {
	name := publicationName(rawName, notation)
	description = strings.TrimSpace(description)
	switch {
	case name == "" && !siteswapID.Valid:
		return "", "", fmt.Errorf("%w: enter a name for a trick without a siteswap", ErrInvalidPublication)
	case strings.Contains(name, "://"), strings.HasPrefix(strings.ToLower(name), "www."):
		return "", "", fmt.Errorf("%w: use a name without a URL", ErrInvalidPublication)
	case copySuffix.MatchString(name) || copySuffix.MatchString(formatPublicationName(name)):
		return "", "", fmt.Errorf("%w: remove the copy suffix from the name", ErrInvalidPublication)
	case name != "" && (propWord.MatchString(name) || unicode.IsDigit(firstRune(name))):
		return "", "", fmt.Errorf("%w: leave prop names and leading counts out of the name", ErrInvalidPublication)
	case name != "" && strings.ToLower(name) != name && strings.ToUpper(name) == name:
		return "", "", fmt.Errorf("%w: use mixed case for the name", ErrInvalidPublication)
	}
	if name != "" {
		name = formatPublicationName(name)
		if name == "" || utf8.RuneCountInString(name) > 60 {
			return "", "", fmt.Errorf("%w: enter a name of 1 to 60 characters", ErrInvalidPublication)
		}
	}
	if utf8.RuneCountInString(description) > maxPublicationDescription {
		return "", "", fmt.Errorf("%w: use a description of at most %d characters", ErrInvalidPublication, maxPublicationDescription)
	}
	return name, description, nil
}

func firstRune(s string) rune {
	r, _ := utf8.DecodeRuneInString(s)
	return r
}

func communityMatchName(name string) string {
	name = strings.Join(strings.Fields(name), " ")
	return formatPublicationName(propPrefix.ReplaceAllString(name, ""))
}

func formatPublicationName(name string) string {
	name = strings.TrimRightFunc(name, func(r rune) bool {
		return unicode.IsSpace(r) || (unicode.IsPunct(r) && !unicode.Is(unicode.Pe, r))
	})
	if name == "" {
		return ""
	}
	first, size := utf8.DecodeRuneInString(name)
	return string(unicode.ToUpper(first)) + name[size:]
}

func lockOwnedTrick(ctx context.Context, q *dbgen.Queries, owner, id pgtype.UUID) (dbgen.Trick, error) {
	trick, err := q.LockOwnedTrick(ctx, dbgen.LockOwnedTrickParams{ID: id, OwnerID: owner})
	if errors.Is(err, pgx.ErrNoRows) {
		if _, err := readableTrick(ctx, q, owner, id); err != nil {
			return dbgen.Trick{}, err
		}
		return dbgen.Trick{}, ErrForbidden
	}
	if err != nil {
		return dbgen.Trick{}, fmt.Errorf("trick: lock for edit: %w", err)
	}
	return trick, nil
}

// writeOwnedTrick keeps the ownership check and write on the same side of
// any concurrent publication.
func writeOwnedTrick[T any](ctx context.Context, s *TrickService, owner, id pgtype.UUID, write func(*dbgen.Queries) (T, error)) (T, error) {
	var result T
	err := inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		if _, err := lockOwnedTrick(ctx, q, owner, id); err != nil {
			return err
		}
		var err error
		result, err = write(q)
		return err
	})
	return result, err
}
