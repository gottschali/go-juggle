package service

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// ErrNotFound and ErrForbidden are returned by service methods that check
// resource ownership before mutating.
var (
	ErrNotFound  = errors.New("service: not found")
	ErrForbidden = errors.New("service: not owned by this user")
)

var (
	// ErrInvalidSiteswap wraps the siteswap library's parse error when a
	// trick is given a notation that isn't a valid pattern.
	ErrInvalidSiteswap = errors.New("invalid siteswap")
	// ErrUnidentifiedTrick is returned for a trick with neither a name nor
	// a siteswap (the tricks table's CHECK, caught early for a clear
	// message).
	ErrUnidentifiedTrick = errors.New("a trick needs a name, a siteswap, or both")
	// ErrTrickNameTaken is returned for a name another of the owner's
	// tricks already has.
	ErrTrickNameTaken = errors.New("you already have a trick by that name")
	// ErrTrickSiteswapTaken is returned for a trick without a name whose
	// siteswap another of the owner's unnamed tricks already has.
	ErrTrickSiteswapTaken = errors.New("you already have an unnamed trick with that siteswap")
	// ErrLinkExists is returned for a link the trick already has.
	ErrLinkExists = errors.New("the trick already has that link")
	// ErrReferenceExists is returned for a reference the trick already makes.
	ErrReferenceExists = errors.New("the trick already refers to that one this way")
	// ErrSelfReference is returned for a trick referring to itself.
	ErrSelfReference = errors.New("a trick cannot refer to itself")

	// ErrInvalidAnimation is animation settings out of the animator's bounds.
	ErrInvalidAnimation = errors.New("invalid animation settings")
)

// TxBeginner starts a transaction. *pgxpool.Pool implements it.
type TxBeginner interface {
	Begin(ctx context.Context) (pgx.Tx, error)
}

// inTx runs fn against q bound to a fresh transaction, committing if fn
// succeeds and rolling back otherwise.
func inTx(ctx context.Context, db TxBeginner, q *dbgen.Queries, fn func(*dbgen.Queries) error) error {
	tx, err := db.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin transaction: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := fn(q.WithTx(tx)); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit transaction: %w", err)
	}
	return nil
}

// TrickService wraps trick CRUD and the data hanging off a trick (links,
// references, private notes). Owners edit private tricks, and moderators
// edit community metadata. GetReadable governs reading access.
type TrickService struct {
	q  *dbgen.Queries
	db TxBeginner
}

// NewTrickService constructs a TrickService.
func NewTrickService(q *dbgen.Queries, db TxBeginner) *TrickService {
	return &TrickService{q: q, db: db}
}

// TrickFields is a trick's editable metadata. Siteswap is a notation, ""
// for none; nil pointers mean "not set".
type TrickFields struct {
	Name        *string
	Siteswap    string
	Description *string
	Difficulty  *int16
	NumProps    *int16
	// Prop is what the trick is juggled with; none for anything.
	Prop dbgen.NullPropKind
}

func (f TrickFields) unidentified() bool {
	return (f.Name == nil || strings.TrimSpace(*f.Name) == "") && strings.TrimSpace(f.Siteswap) == ""
}

// TrickView is a trick plus its siteswap's notation ("" for none) and
// prop count (0 for none), the shape the API serves.
type TrickView struct {
	dbgen.Trick
	Siteswap      string
	SiteswapProps int32
	// Pattern is the siteswap's facts from the catalog; nil without one.
	Pattern                *SiteswapFacts
	Publisher              string
	PublisherProfilePublic bool
	PublisherPictureURL    string
}

// Create adds a new trick owned by owner. Its siteswap is stored as the
// pattern's canonical rotation, as GetOrCreateSiteswap stores every one.
func (s *TrickService) Create(ctx context.Context, owner, id pgtype.UUID, f TrickFields) (dbgen.Trick, error) {
	if f.unidentified() {
		return dbgen.Trick{}, ErrUnidentifiedTrick
	}
	var trick dbgen.Trick
	err := inAccountTx(ctx, s.db, s.q, owner, func(q *dbgen.Queries, _ pgx.Tx) error {
		siteswapID, err := GetOrCreateSiteswap(ctx, q, f.Siteswap)
		if err != nil {
			return err
		}
		trick, err = q.CreateTrick(ctx, dbgen.CreateTrickParams{
			ID:          id,
			OwnerID:     owner,
			Name:        optionalText(f.Name),
			SiteswapID:  siteswapID,
			Description: optionalText(f.Description),
			Difficulty:  optionalInt2(f.Difficulty),
			NumProps:    optionalInt2(f.NumProps),
			CreatedAt:   requiredTimestamptz(time.Now()),
			CreatedBy:   owner,
			Prop:        f.Prop,
		})
		if err != nil {
			return dbError("trick: create", err)
		}
		return nil
	})
	if err != nil {
		return dbgen.Trick{}, err
	}
	return trick, nil
}

// List lists the user's own live tricks.
func (s *TrickService) List(ctx context.Context, owner pgtype.UUID) ([]dbgen.Trick, error) {
	tricks, err := s.q.ListTricksByOwner(ctx, owner)
	if err != nil {
		return nil, fmt.Errorf("trick: list owned tricks: %w", err)
	}
	return tricks, nil
}

// Library returns the active tricks in the user's library.
func (s *TrickService) Library(ctx context.Context, user pgtype.UUID) ([]dbgen.Trick, error) {
	return s.library(ctx, user, false)
}

// ArchivedLibrary returns the user's archived library entries.
func (s *TrickService) ArchivedLibrary(ctx context.Context, user pgtype.UUID) ([]dbgen.Trick, error) {
	return s.library(ctx, user, true)
}

func (s *TrickService) library(ctx context.Context, user pgtype.UUID, archived bool) ([]dbgen.Trick, error) {
	rows, err := s.q.ListLibraryTricks(ctx, dbgen.ListLibraryTricksParams{UserID: user, Archived: archived})
	if err != nil {
		return nil, fmt.Errorf("trick: list library: %w", err)
	}
	tricks := make([]dbgen.Trick, len(rows))
	for i, row := range rows {
		tricks[i] = row.Trick
	}
	return tricks, nil
}

// LibraryEntry returns the viewer's membership for this trick.
func (s *TrickService) LibraryEntry(ctx context.Context, user, id pgtype.UUID) (dbgen.TrickLibrary, error) {
	entry, err := s.q.GetTrickLibraryEntry(ctx, dbgen.GetTrickLibraryEntryParams{UserID: user, TrickID: id})
	if errors.Is(err, pgx.ErrNoRows) {
		return dbgen.TrickLibrary{}, ErrNotFound
	}
	if err != nil {
		return dbgen.TrickLibrary{}, fmt.Errorf("trick: get library entry: %w", err)
	}
	return entry, nil
}

// HasData reports whether user keeps anything on a trick, which they go on
// seeing when it is neither theirs nor the community's.
func (s *TrickService) HasData(ctx context.Context, user, id pgtype.UUID) (bool, error) {
	has, err := s.q.HasTrickData(ctx, dbgen.HasTrickDataParams{UserID: user, TrickID: id})
	if err != nil {
		return false, fmt.Errorf("trick: look for own data: %w", err)
	}
	return has, nil
}

// SetLibraryArchived archives or restores an existing membership.
func (s *TrickService) SetLibraryArchived(ctx context.Context, user, id pgtype.UUID, archived bool) (dbgen.TrickLibrary, error) {
	entry, err := s.q.SetTrickLibraryArchived(ctx, dbgen.SetTrickLibraryArchivedParams{
		UserID: user, TrickID: id, Archived: archived,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return dbgen.TrickLibrary{}, ErrNotFound
	}
	if err != nil {
		return dbgen.TrickLibrary{}, fmt.Errorf("trick: update library entry: %w", err)
	}
	return entry, nil
}

// ListReadable returns tricks available in the viewer's pickers.
func (s *TrickService) ListReadable(ctx context.Context, user pgtype.UUID) ([]dbgen.Trick, error) {
	tricks, err := s.q.ListReadableTricks(ctx, dbgen.ListReadableTricksParams{UserID: user})
	if err != nil {
		return nil, fmt.Errorf("trick: list readable: %w", err)
	}
	return tricks, nil
}

// Views attaches each trick's siteswap and its facts, in one query for the lot.
func (s *TrickService) Views(ctx context.Context, tricks []dbgen.Trick) ([]TrickView, error) {
	var ids []pgtype.UUID
	var publisherIDs []pgtype.UUID
	seenPublishers := make(map[pgtype.UUID]bool)
	for _, t := range tricks {
		if t.PublishedBy.Valid && !seenPublishers[t.PublishedBy] {
			seenPublishers[t.PublishedBy] = true
			publisherIDs = append(publisherIDs, t.PublishedBy)
		}
		if t.SiteswapID.Valid {
			ids = append(ids, t.SiteswapID)
		}
	}
	siteswaps := map[pgtype.UUID]dbgen.ListSiteswapFactsRow{}
	if len(ids) > 0 {
		rows, err := s.q.ListSiteswapFacts(ctx, ids)
		if err != nil {
			return nil, fmt.Errorf("trick: siteswap facts: %w", err)
		}
		for _, r := range rows {
			siteswaps[r.ID] = r
		}
	}
	publishers := make(map[pgtype.UUID]dbgen.GetPublicationCreditsRow, len(publisherIDs))
	if len(publisherIDs) > 0 {
		rows, err := s.q.GetPublicationCredits(ctx, publisherIDs)
		if err != nil {
			return nil, fmt.Errorf("trick: publication credits: %w", err)
		}
		for _, row := range rows {
			publishers[row.ID] = row
		}
	}
	views := make([]TrickView, len(tricks))
	for i, t := range tricks {
		publisher := publishers[t.PublishedBy]
		views[i] = TrickView{
			Trick: t, Publisher: publisher.Username,
			PublisherProfilePublic: publisher.ProfilePublic, PublisherPictureURL: publisher.PictureUrl,
		}
		if ss, ok := siteswaps[t.SiteswapID]; ok {
			facts := siteswapFacts(ss)
			views[i].Siteswap = ss.Notation
			views[i].SiteswapProps = ss.NumProps
			views[i].Pattern = &facts
		}
	}
	return views, nil
}

// ViewsByID loads tricks by id (deleted ones included, so old references
// still get a name) and returns their views keyed by id.
func (s *TrickService) ViewsByID(ctx context.Context, ids []pgtype.UUID) (map[pgtype.UUID]TrickView, error) {
	tricks, err := s.q.ListTricksByIDs(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("trick: by ids: %w", err)
	}
	views, err := s.Views(ctx, tricks)
	if err != nil {
		return nil, err
	}
	byID := make(map[pgtype.UUID]TrickView, len(views))
	for _, v := range views {
		byID[v.ID] = v
	}
	return byID, nil
}

// readableViewsByID loads only live tricks readable by the viewer.
func (s *TrickService) readableViewsByID(ctx context.Context, viewer pgtype.UUID, ids []pgtype.UUID) (map[pgtype.UUID]*TrickView, error) {
	if len(ids) == 0 {
		return nil, nil
	}
	tricks, err := s.q.ListReadableTricksByIDs(ctx, dbgen.ListReadableTricksByIDsParams{UserID: viewer, Ids: ids})
	if err != nil {
		return nil, fmt.Errorf("trick: readable by ids: %w", err)
	}
	views, err := s.Views(ctx, tricks)
	if err != nil {
		return nil, err
	}
	byID := make(map[pgtype.UUID]*TrickView, len(views))
	for i := range views {
		byID[views[i].ID] = &views[i]
	}
	return byID, nil
}

// View is Views for a single trick.
func (s *TrickService) View(ctx context.Context, trick dbgen.Trick) (TrickView, error) {
	views, err := s.Views(ctx, []dbgen.Trick{trick})
	if err != nil {
		return TrickView{}, err
	}
	return views[0], nil
}

// Get fetches a trick, confirming owner owns it.
func (s *TrickService) Get(ctx context.Context, owner, id pgtype.UUID) (dbgen.Trick, error) {
	return s.getOwned(ctx, owner, id)
}

type trickListAccessKey struct{}

// WithTrickListAccess supplies a list ID for a trick view or private copy.
// The actual membership and list visibility are checked before each read.
func WithTrickListAccess(ctx context.Context, listID pgtype.UUID) context.Context {
	return context.WithValue(ctx, trickListAccessKey{}, listID)
}

// GetReadable also checks an explicitly supplied list, without including
// its tricks in the viewer's normal discovery queries.
func (s *TrickService) GetReadable(ctx context.Context, user, id pgtype.UUID) (dbgen.Trick, error) {
	trick, err := readableTrick(ctx, s.q, user, id)
	listID, _ := ctx.Value(trickListAccessKey{}).(pgtype.UUID)
	if !errors.Is(err, ErrNotFound) || !listID.Valid {
		return trick, err
	}
	trick, err = s.q.GetTrickOnReadableList(ctx, dbgen.GetTrickOnReadableListParams{
		TrickID: id, ListID: listID, ViewerID: user,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return dbgen.Trick{}, ErrNotFound
	}
	if err != nil {
		return dbgen.Trick{}, fmt.Errorf("trick: get from list: %w", err)
	}
	return trick, nil
}

// GetDetail resolves links to a merged trick after checking whether the
// current user can read the surviving trick.
func (s *TrickService) GetDetail(ctx context.Context, user, id pgtype.UUID) (dbgen.Trick, error) {
	trick, err := s.GetReadable(ctx, user, id)
	if !errors.Is(err, ErrNotFound) {
		return trick, err
	}
	target, err := s.q.ResolveMergedTrick(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return dbgen.Trick{}, ErrNotFound
	}
	if err != nil {
		return dbgen.Trick{}, fmt.Errorf("trick: resolve merged link: %w", err)
	}
	return s.GetReadable(ctx, user, target)
}

// readableTrick is GetReadable for the services that keep data hanging
// off a trick (logs, goals, tags, rates, ...), which check the trick
// before touching it.
func readableTrick(ctx context.Context, q *dbgen.Queries, user, id pgtype.UUID) (dbgen.Trick, error) {
	trick, err := q.GetTrick(ctx, id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return dbgen.Trick{}, ErrNotFound
		}
		return dbgen.Trick{}, fmt.Errorf("trick: get: %w", err)
	}
	if trick.OwnerID == user {
		return trick, nil
	}
	readable, err := q.IsTrickReadable(ctx, dbgen.IsTrickReadableParams{TrickID: id, UserID: user})
	if err != nil {
		return dbgen.Trick{}, fmt.Errorf("trick: check access: %w", err)
	}
	if !readable {
		return dbgen.Trick{}, ErrNotFound
	}
	return trick, nil
}

// Rename renames a trick owner owns.
func (s *TrickService) Rename(ctx context.Context, owner, id pgtype.UUID, name string) (dbgen.Trick, error) {
	return writeOwnedTrick(ctx, s, owner, id, func(q *dbgen.Queries) (dbgen.Trick, error) {
		updated, err := q.UpdateTrickName(ctx, dbgen.UpdateTrickNameParams{
			ID:        id,
			Name:      pgtype.Text{String: name, Valid: true},
			UpdatedAt: pgtype.Timestamptz{Time: time.Now(), Valid: true},
			UpdatedBy: owner,
		})
		if err != nil {
			return dbgen.Trick{}, dbError("trick: rename", err)
		}
		return updated, nil
	})
}

// Update replaces the metadata of a trick owner owns.
func (s *TrickService) Update(ctx context.Context, owner, id pgtype.UUID, f TrickFields) (dbgen.Trick, error) {
	return writeOwnedTrick(ctx, s, owner, id, func(q *dbgen.Queries) (dbgen.Trick, error) {
		if f.unidentified() {
			return dbgen.Trick{}, ErrUnidentifiedTrick
		}
		siteswapID, err := GetOrCreateSiteswap(ctx, q, f.Siteswap)
		if err != nil {
			return dbgen.Trick{}, err
		}
		return saveTrickFields(ctx, q, id, owner, siteswapID, f)
	})
}

// UpdateAs replaces a trick's metadata for its owner or a community moderator.
func (s *TrickService) UpdateAs(ctx context.Context, user dbgen.User, id pgtype.UUID, f TrickFields) (dbgen.Trick, error) {
	if IsAdmin(user) {
		trick, err := s.GetReadable(ctx, user.ID, id)
		if err != nil {
			return dbgen.Trick{}, err
		}
		if trick.Visibility == dbgen.TrickVisibilityPublic {
			return s.editCommunityTrick(ctx, id, f)
		}
	}
	return s.Update(ctx, user.ID, id, f)
}

func saveTrickFields(ctx context.Context, q *dbgen.Queries, id, updatedBy, siteswapID pgtype.UUID, f TrickFields) (dbgen.Trick, error) {
	updated, err := q.UpdateTrick(ctx, dbgen.UpdateTrickParams{
		ID:          id,
		Name:        optionalText(f.Name),
		SiteswapID:  siteswapID,
		Description: optionalText(f.Description),
		Difficulty:  optionalInt2(f.Difficulty),
		NumProps:    optionalInt2(f.NumProps),
		UpdatedAt:   requiredTimestamptz(time.Now()),
		UpdatedBy:   updatedBy,
		Prop:        f.Prop,
	})
	if err != nil {
		return dbgen.Trick{}, dbError("trick: update", err)
	}
	return updated, nil
}

// Delete soft-deletes a trick owner owns.
func (s *TrickService) Delete(ctx context.Context, owner, id pgtype.UUID) error {
	return inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		if _, err := q.LockAccountUsage(ctx, owner); err != nil {
			return fmt.Errorf("trick: lock account: %w", err)
		}
		if _, err := lockOwnedTrick(ctx, q, owner, id); err != nil {
			return err
		}
		now := requiredTimestamptz(time.Now())
		if err := q.SoftDeleteTrick(ctx, dbgen.SoftDeleteTrickParams{
			ID:        id,
			DeletedAt: now,
			DeletedBy: owner,
		}); err != nil {
			return fmt.Errorf("trick: delete: %w", err)
		}
		// The goals go with it: one on a trick that is gone can never be
		// met, and showed up on the lists it was set from with no way to
		// reach it. Logs stay -- they are history, not a target.
		if err := q.SoftDeleteGoalsOfTrick(ctx, dbgen.SoftDeleteGoalsOfTrickParams{
			TrickID:   id,
			DeletedAt: now,
			DeletedBy: owner,
		}); err != nil {
			return fmt.Errorf("trick: delete goals: %w", err)
		}
		return nil
	})
}

// Fork copies a trick user can read into user's own library as newID:
// name, siteswap, metadata, animation, and links. Which of a trick's
// columns a fork copies is decided per column, in trick_service_test.go's
// forkColumns, which fails on a new column until it is decided. References are deliberately left
// behind: they point at the original's neighbours, which user doesn't own,
// and a half-copied graph is worse than none. A user can copy their own
// trick too; when the name is taken (always, then) the copy is called
// "<name> (copy)", or "(copy 2)" and so on.
func (s *TrickService) Fork(ctx context.Context, user, id, newID pgtype.UUID) (dbgen.Trick, error) {
	src, err := s.GetReadable(ctx, user, id)
	if err != nil {
		return dbgen.Trick{}, err
	}
	links, err := s.q.ListVisibleTrickLinks(ctx, dbgen.ListVisibleTrickLinksParams{TrickID: id, CreatedBy: user})
	if err != nil {
		return dbgen.Trick{}, fmt.Errorf("trick: fork: list links: %w", err)
	}
	var fork dbgen.Trick
	err = inAccountTx(ctx, s.db, s.q, user, func(q *dbgen.Queries, _ pgx.Tx) error {
		name, err := copyName(ctx, q, user, src)
		if err != nil {
			return err
		}
		now := requiredTimestamptz(time.Now())
		fork, err = q.CreateTrick(ctx, dbgen.CreateTrickParams{
			ID:          newID,
			OwnerID:     user,
			Name:        name,
			SiteswapID:  src.SiteswapID,
			Description: src.Description,
			Difficulty:  src.Difficulty,
			NumProps:    src.NumProps,
			CreatedAt:   now,
			CreatedBy:   user,
			Animation:   src.Animation,
			Prop:        src.Prop,
		})
		if err != nil {
			return fmt.Errorf("trick: fork: %w", err)
		}
		for _, l := range links {
			linkID := newV7()
			if _, err := q.CreateTrickLink(ctx, dbgen.CreateTrickLinkParams{
				ID:           linkID,
				TrickID:      newID,
				Kind:         l.Kind,
				Url:          l.Url,
				Label:        l.Label,
				StartSeconds: l.StartSeconds,
				CreatedAt:    now,
				CreatedBy:    user,
			}); err != nil {
				return fmt.Errorf("trick: fork: copy link: %w", err)
			}
		}
		return nil
	})
	if err != nil {
		return dbgen.Trick{}, err
	}
	return fork, nil
}

// copyName is the name a copy of src in user's library gets: src's own
// unless user already has a trick by it (or, for a nameless trick, a
// nameless trick for its siteswap), in which case "(copy)" is appended,
// numbered from the second copy on.
func copyName(ctx context.Context, q *dbgen.Queries, user pgtype.UUID, src dbgen.Trick) (pgtype.Text, error) {
	base := src.Name.String
	if !src.Name.Valid {
		// The lookup prefers a nameless trick, so a named one means the
		// nameless slot is free.
		existing, err := q.GetOwnedTrickForSiteswap(ctx, dbgen.GetOwnedTrickForSiteswapParams{OwnerID: user, SiteswapID: src.SiteswapID})
		if errors.Is(err, pgx.ErrNoRows) || (err == nil && existing.Name.Valid) {
			return src.Name, nil
		}
		if err != nil {
			return pgtype.Text{}, fmt.Errorf("trick: copy: look up by siteswap: %w", err)
		}
		ss, err := q.GetSiteswap(ctx, src.SiteswapID)
		if err != nil {
			return pgtype.Text{}, fmt.Errorf("trick: copy: get siteswap: %w", err)
		}
		base = ss.Notation
	}
	for n := 0; ; n++ {
		candidate := base
		switch {
		case n == 1:
			candidate = base + " (copy)"
		case n > 1:
			candidate = fmt.Sprintf("%s (copy %d)", base, n)
		}
		if n == 0 && !src.Name.Valid {
			continue // the nameless slot is taken
		}
		_, err := q.GetTrickByOwnerName(ctx, dbgen.GetTrickByOwnerNameParams{OwnerID: user, Name: pgtype.Text{String: candidate, Valid: true}})
		if errors.Is(err, pgx.ErrNoRows) {
			return pgtype.Text{String: candidate, Valid: true}, nil
		}
		if err != nil {
			return pgtype.Text{}, fmt.Errorf("trick: copy: look up name: %w", err)
		}
	}
}

// ListLinks lists the links of a trick user can read.
func (s *TrickService) ListLinks(ctx context.Context, user, trickID pgtype.UUID) ([]dbgen.TrickLink, error) {
	if _, err := s.GetReadable(ctx, user, trickID); err != nil {
		return nil, err
	}
	links, err := s.q.ListVisibleTrickLinks(ctx, dbgen.ListVisibleTrickLinksParams{TrickID: trickID, CreatedBy: user})
	if err != nil {
		return nil, fmt.Errorf("trick: list links: %w", err)
	}
	return links, nil
}

// Lock through publication or merge. Community readers can maintain only their own links.
func lockLinkTarget(ctx context.Context, q *dbgen.Queries, owner, id, linkID pgtype.UUID) error {
	trick, err := q.LockLiveTrick(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	if trick.OwnerID != owner && trick.Visibility != dbgen.TrickVisibilityPublic {
		if _, err := readableTrick(ctx, q, owner, id); err != nil {
			return err
		}
		return ErrForbidden
	}
	if !linkID.Valid {
		return nil
	}
	link, err := q.GetTrickLink(ctx, linkID)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	if link.TrickID != id || link.CreatedBy != owner || link.IsPublic {
		return ErrNotFound
	}
	return nil
}

// AddLink attaches a private link.
func (s *TrickService) AddLink(ctx context.Context, owner, trickID, id pgtype.UUID, kind dbgen.LinkKind, url string, label *string, startSeconds *int32) (dbgen.TrickLink, error) {
	var result dbgen.TrickLink
	err := inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		if err := lockLinkTarget(ctx, q, owner, trickID, pgtype.UUID{}); err != nil {
			return err
		}
		if startSeconds != nil && (*startSeconds < 0 || kind != dbgen.LinkKindMedia) {
			return ErrLinkStart
		}
		url, err := ValidateLinkURL(url)
		if err != nil {
			return err
		}
		if kind == dbgen.LinkKindMedia {
			links, err := q.ListVisibleTrickLinks(ctx, dbgen.ListVisibleTrickLinksParams{TrickID: trickID, CreatedBy: owner})
			if err != nil {
				return err
			}
			if containsLink(links, url) {
				return ErrLinkExists
			}
		}
		link, err := q.CreateTrickLink(ctx, dbgen.CreateTrickLinkParams{
			ID:           id,
			TrickID:      trickID,
			Kind:         kind,
			Url:          url,
			Label:        optionalText(label),
			StartSeconds: optionalInt4(startSeconds),
			CreatedAt:    requiredTimestamptz(time.Now()),
			CreatedBy:    owner,
		})
		if err != nil {
			return dbError("trick: add link", err)
		}
		result = link
		return nil
	})
	return result, err
}

var ErrLinkStart = errors.New("start time must be nonnegative and on a media link")

// SetLinkStart changes or clears the cue on one media link.
func (s *TrickService) SetLinkStart(ctx context.Context, owner, trickID, linkID pgtype.UUID, startSeconds *int32) (dbgen.TrickLink, error) {
	var result dbgen.TrickLink
	err := inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		if err := lockLinkTarget(ctx, q, owner, trickID, linkID); err != nil {
			return err
		}
		if startSeconds != nil && *startSeconds < 0 {
			return ErrLinkStart
		}
		link, err := q.SetTrickLinkStart(ctx, dbgen.SetTrickLinkStartParams{TrickID: trickID, ID: linkID, StartSeconds: optionalInt4(startSeconds)})
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		result = link
		return err
	})
	return result, err
}

// RemoveLink deletes a link created by the caller.
func (s *TrickService) RemoveLink(ctx context.Context, owner, trickID, linkID pgtype.UUID) error {
	return inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		if err := lockLinkTarget(ctx, q, owner, trickID, linkID); err != nil {
			return err
		}
		if err := q.DeleteTrickLink(ctx, linkID); err != nil {
			return fmt.Errorf("trick: remove link: %w", err)
		}
		return nil
	})
}

// Reference is a reference between two tricks, seen from one of them:
// the trick at its other end, and whether it points away from the trick
// (outgoing: "these are my prerequisites") or at it (incoming, a
// backlink: "I am a prerequisite of these").
type Reference struct {
	ID       pgtype.UUID
	Kind     dbgen.RefKind
	Incoming bool
	// Target is the trick at the reference's other end: what an outgoing
	// one points at, where an incoming one comes from.
	Target TrickView
}

// ListReferences lists the references of a trick user can read, both
// ways: its own outgoing ones, then the incoming ones other tricks hold,
// so a relation shows on both its tricks without being stored twice.
// References whose other end user can't read are left out.
func (s *TrickService) ListReferences(ctx context.Context, user, trickID pgtype.UUID) ([]Reference, error) {
	if _, err := s.GetReadable(ctx, user, trickID); err != nil {
		return nil, err
	}
	outgoing, err := s.q.ListReferenceTargets(ctx, trickID)
	if err != nil {
		return nil, fmt.Errorf("trick: list references: %w", err)
	}
	incoming, err := s.q.ListReferenceSources(ctx, trickID)
	if err != nil {
		return nil, fmt.Errorf("trick: list backlinks: %w", err)
	}
	type end struct {
		id       pgtype.UUID
		kind     dbgen.RefKind
		incoming bool
		trick    dbgen.Trick
	}
	var ends []end
	for _, r := range outgoing {
		ends = append(ends, end{r.ID, r.Kind, false, r.Trick})
	}
	for _, r := range incoming {
		ends = append(ends, end{r.ID, r.Kind, true, r.Trick})
	}
	var others []dbgen.Trick
	var refs []Reference
	for _, e := range ends {
		if _, err := s.GetReadable(ctx, user, e.trick.ID); err != nil {
			if errors.Is(err, ErrNotFound) {
				continue
			}
			return nil, err
		}
		others = append(others, e.trick)
		refs = append(refs, Reference{ID: e.id, Kind: e.kind, Incoming: e.incoming})
	}
	views, err := s.Views(ctx, others)
	if err != nil {
		return nil, err
	}
	for i := range refs {
		refs[i].Target = views[i]
	}
	return refs, nil
}

// TrickGraph is tricks and the references between them.
type TrickGraph struct {
	Tricks []TrickView
	Edges  []dbgen.ListReferencesTouchingRow
}

// Graph returns the relations between tricks user can read: with
// everyReadable, all of them (the built-in lists' too); otherwise those
// touching a trick user owns. A trick is in the graph if a relation is.
func (s *TrickService) Graph(ctx context.Context, user pgtype.UUID, everyReadable bool) (TrickGraph, error) {
	readable, err := s.q.ListReadableTricks(ctx, dbgen.ListReadableTricksParams{UserID: user, IncludeCatalog: true})
	if err != nil {
		return TrickGraph{}, fmt.Errorf("trick: graph: list tricks: %w", err)
	}
	byID := make(map[pgtype.UUID]dbgen.Trick, len(readable))
	var ids []pgtype.UUID
	for _, t := range readable {
		byID[t.ID] = t
		if everyReadable || t.OwnerID == user {
			ids = append(ids, t.ID)
		}
	}
	if len(ids) == 0 {
		return TrickGraph{Tricks: []TrickView{}, Edges: []dbgen.ListReferencesTouchingRow{}}, nil
	}
	rows, err := s.q.ListReferencesTouching(ctx, ids)
	if err != nil {
		return TrickGraph{}, fmt.Errorf("trick: graph: list references: %w", err)
	}
	graph := TrickGraph{Edges: []dbgen.ListReferencesTouchingRow{}}
	inGraph := map[pgtype.UUID]bool{}
	var tricks []dbgen.Trick
	for _, r := range rows {
		from, fromOK := byID[r.FromTrickID]
		to, toOK := byID[r.ToTrickID]
		if !fromOK || !toOK {
			continue // one end isn't the user's to see
		}
		graph.Edges = append(graph.Edges, r)
		for _, t := range []dbgen.Trick{from, to} {
			if !inGraph[t.ID] {
				inGraph[t.ID] = true
				tricks = append(tricks, t)
			}
		}
	}
	if graph.Tricks, err = s.Views(ctx, tricks); err != nil {
		return TrickGraph{}, err
	}
	return graph, nil
}

// AddReference records that a trick owner owns relates to another trick
// owner can read.
func (s *TrickService) AddReference(ctx context.Context, owner, fromID, id, toID pgtype.UUID, kind dbgen.RefKind) (dbgen.TrickReference, error) {
	if fromID == toID {
		return dbgen.TrickReference{}, ErrSelfReference
	}
	var ref dbgen.TrickReference
	err := inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		// Lock both ends in the same order as a merge. The destination
		// must still be readable after any in-flight merge commits.
		for _, trickID := range slices.SortedFunc(slices.Values([]pgtype.UUID{fromID, toID}), compareUUIDs) {
			if trickID == fromID {
				if _, err := lockOwnedTrick(ctx, q, owner, fromID); err != nil {
					return err
				}
			} else if _, err := q.LockLiveTrick(ctx, toID); err != nil {
				if errors.Is(err, pgx.ErrNoRows) {
					return ErrNotFound
				}
				return fmt.Errorf("trick: lock reference target: %w", err)
			}
		}
		if _, err := readableTrick(ctx, q, owner, toID); err != nil {
			return err
		}
		var err error
		ref, err = q.CreateTrickReference(ctx, dbgen.CreateTrickReferenceParams{
			ID:          id,
			FromTrickID: fromID,
			ToTrickID:   toID,
			Kind:        kind,
			CreatedAt:   requiredTimestamptz(time.Now()),
			CreatedBy:   owner,
		})
		if err != nil {
			return dbError("trick: add reference", err)
		}
		return nil
	})
	return ref, err
}

// RemoveReference soft-deletes a reference from a trick owner owns.
func (s *TrickService) RemoveReference(ctx context.Context, owner, fromID, refID pgtype.UUID) error {
	return inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		if _, err := lockOwnedTrick(ctx, q, owner, fromID); err != nil {
			return err
		}
		ref, err := q.GetTrickReference(ctx, refID)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrNotFound
			}
			return fmt.Errorf("trick: get reference: %w", err)
		}
		if ref.FromTrickID != fromID {
			return ErrNotFound
		}
		if err := q.SoftDeleteTrickReference(ctx, dbgen.SoftDeleteTrickReferenceParams{
			ID:        refID,
			DeletedAt: requiredTimestamptz(time.Now()),
			DeletedBy: owner,
		}); err != nil {
			return fmt.Errorf("trick: remove reference: %w", err)
		}
		return nil
	})
}

// GetNote returns user's private note on a trick they can read; the zero
// TrickNote (no note, no difficulty) if they haven't written one.
func (s *TrickService) GetNote(ctx context.Context, user, trickID pgtype.UUID) (dbgen.TrickNote, error) {
	if _, err := s.GetReadable(ctx, user, trickID); err != nil {
		return dbgen.TrickNote{}, err
	}
	note, err := s.q.GetTrickNote(ctx, dbgen.GetTrickNoteParams{UserID: user, TrickID: trickID})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return dbgen.TrickNote{UserID: user, TrickID: trickID}, nil
		}
		return dbgen.TrickNote{}, fmt.Errorf("trick: get note: %w", err)
	}
	return note, nil
}

// SetNote saves user's private note and subjective difficulty on a trick
// they can read. Clearing both deletes the note.
func (s *TrickService) SetNote(ctx context.Context, user, trickID pgtype.UUID, note *string, difficulty *int16) (dbgen.TrickNote, error) {
	if _, err := s.GetReadable(ctx, user, trickID); err != nil {
		return dbgen.TrickNote{}, err
	}
	if note != nil && strings.TrimSpace(*note) == "" {
		note = nil
	}
	if note == nil && difficulty == nil {
		if err := s.q.DeleteTrickNote(ctx, dbgen.DeleteTrickNoteParams{UserID: user, TrickID: trickID}); err != nil {
			return dbgen.TrickNote{}, fmt.Errorf("trick: clear note: %w", err)
		}
		return dbgen.TrickNote{UserID: user, TrickID: trickID}, nil
	}
	saved, err := s.q.UpsertTrickNote(ctx, dbgen.UpsertTrickNoteParams{
		UserID:     user,
		TrickID:    trickID,
		Note:       optionalText(note),
		Difficulty: optionalInt2(difficulty),
		CreatedAt:  requiredTimestamptz(time.Now()),
	})
	if err != nil {
		return dbgen.TrickNote{}, dbError("trick: save note", err)
	}
	return saved, nil
}

// getOwned fetches a trick and confirms owner owns it, returning
// ErrNotFound or ErrForbidden otherwise. A trick the caller can't even
// read is ErrNotFound, so its existence doesn't leak; one they can read
// but don't own is ErrForbidden.
func (s *TrickService) getOwned(ctx context.Context, owner, id pgtype.UUID) (dbgen.Trick, error) {
	trick, err := s.GetReadable(ctx, owner, id)
	if err != nil {
		return dbgen.Trick{}, err
	}
	if trick.OwnerID != owner {
		return dbgen.Trick{}, ErrForbidden
	}
	return trick, nil
}

// ForSiteswap returns owner's trick for a siteswap notation, creating a
// siteswap-only one (with the pattern's prop count) when they have none.
// created reports which happened.
func (s *TrickService) ForSiteswap(ctx context.Context, owner pgtype.UUID, notation string) (trick dbgen.Trick, created bool, err error) {
	err = inAccountTx(ctx, s.db, s.q, owner, func(q *dbgen.Queries, _ pgx.Tx) error {
		var err error
		trick, created, err = trickForSiteswap(ctx, q, owner, notation)
		return err
	})
	if err != nil {
		return dbgen.Trick{}, false, err
	}
	return trick, created, nil
}

// FindForSiteswap is ForSiteswap without the create: ErrNotFound when
// owner has no trick for the notation or a rotation of it.
func (s *TrickService) FindForSiteswap(ctx context.Context, owner pgtype.UUID, notation string) (dbgen.Trick, error) {
	trick, err := findForSiteswap(ctx, s.q, owner, notation)
	if err != nil {
		return dbgen.Trick{}, err
	}
	if !trick.ID.Valid {
		return dbgen.Trick{}, ErrNotFound
	}
	return trick, nil
}

// findForSiteswap looks up owner's trick for notation's pattern: every
// siteswap is stored in its canonical form, so a rotation or a repeat of
// notation finds it too. A zero trick means there is none.
func findForSiteswap(ctx context.Context, q *dbgen.Queries, owner pgtype.UUID, notation string) (dbgen.Trick, error) {
	ss, err := q.GetSiteswapByNotation(ctx, CanonicalNotation(notation))
	if errors.Is(err, pgx.ErrNoRows) {
		return dbgen.Trick{}, nil
	}
	if err != nil {
		return dbgen.Trick{}, fmt.Errorf("trick: look up siteswap: %w", err)
	}
	trick, err := q.GetOwnedTrickForSiteswap(ctx, dbgen.GetOwnedTrickForSiteswapParams{OwnerID: owner, SiteswapID: ss.ID})
	if errors.Is(err, pgx.ErrNoRows) {
		return dbgen.Trick{}, nil
	}
	if err != nil {
		return dbgen.Trick{}, fmt.Errorf("trick: look up by siteswap: %w", err)
	}
	return trick, nil
}

// trickForSiteswap is ForSiteswap against q, so callers can run it inside
// their own transaction. A rotation of notation counts as the same
// pattern; a new trick gets the canonical rotation.
func trickForSiteswap(ctx context.Context, q *dbgen.Queries, owner pgtype.UUID, notation string) (dbgen.Trick, bool, error) {
	if strings.TrimSpace(notation) == "" {
		return dbgen.Trick{}, false, ErrUnidentifiedTrick
	}
	trick, err := findForSiteswap(ctx, q, owner, notation)
	if err != nil {
		return dbgen.Trick{}, false, err
	}
	if trick.ID.Valid {
		return trick, false, nil
	}
	siteswapID, err := GetOrCreateSiteswap(ctx, q, notation)
	if err != nil {
		return dbgen.Trick{}, false, err
	}
	ss, err := q.GetSiteswap(ctx, siteswapID)
	if err != nil {
		return dbgen.Trick{}, false, fmt.Errorf("trick: get siteswap: %w", err)
	}
	id := newV7()
	trick, err = q.CreateTrick(ctx, dbgen.CreateTrickParams{
		ID:         id,
		OwnerID:    owner,
		SiteswapID: siteswapID,
		NumProps:   pgtype.Int2{Int16: int16(ss.NumProps), Valid: ss.NumProps > 0},
		CreatedAt:  requiredTimestamptz(time.Now()),
		CreatedBy:  owner,
	})
	if err != nil {
		return dbgen.Trick{}, false, fmt.Errorf("trick: create for siteswap: %w", err)
	}
	return trick, true, nil
}

// GetOrCreateSiteswap returns the siteswaps row for notation's canonical
// rotation (6631 for 1663), creating it from the siteswap library's analysis
// on first use. Every row is created here, so rotations of one pattern share
// a row. An empty notation is "no siteswap" (the zero, invalid UUID); an
// invalid one is ErrInvalidSiteswap.
func GetOrCreateSiteswap(ctx context.Context, q *dbgen.Queries, notation string) (pgtype.UUID, error) {
	notation = CanonicalNotation(notation)
	if notation == "" {
		return pgtype.UUID{}, nil
	}
	existing, err := q.GetSiteswapByNotation(ctx, notation)
	if err == nil {
		return existing.ID, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return pgtype.UUID{}, fmt.Errorf("siteswap: look up %q: %w", notation, err)
	}
	a, err := analyseSiteswap(notation)
	if err != nil {
		return pgtype.UUID{}, fmt.Errorf("%w %q: %w", ErrInvalidSiteswap, notation, err)
	}
	id := newV7()
	created, err := q.CreateSiteswap(ctx, dbgen.CreateSiteswapParams{
		ID:              id,
		Notation:        notation,
		NumProps:        a.NumProps,
		Period:          a.Period,
		MaxThrow:        a.MaxThrow,
		IsExcited:       a.IsExcited,
		IsPrime:         a.IsPrime,
		IsMultiplex:     a.IsMultiplex,
		IsSync:          a.IsSync,
		IsPassing:       a.IsPassing,
		Multiplex:       a.Multiplex,
		Jugglers:        a.Jugglers,
		Heights:         a.Heights,
		Orbits:          a.Orbits,
		Info:            a.Info,
		AnalysisVersion: SiteswapAnalysisVersion,
	})
	if err != nil {
		return pgtype.UUID{}, fmt.Errorf("siteswap: create %q: %w", notation, err)
	}
	return created, nil
}

// Records lists what jugglers elsewhere have done on a trick user can read.
func (s *TrickService) Records(ctx context.Context, user, id pgtype.UUID) ([]dbgen.PatternRecord, error) {
	if _, err := s.GetReadable(ctx, user, id); err != nil {
		return nil, err
	}
	rows, err := s.q.ListPatternRecordsForTrick(ctx, dbgen.ListPatternRecordsForTrickParams{TrickID: id, Viewer: user})
	if err != nil {
		return nil, fmt.Errorf("trick: records: %w", err)
	}
	return rows, nil
}
