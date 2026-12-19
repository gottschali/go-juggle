package service

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/fracindex"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// ErrInvalidTemplate is returned for a template that does not describe a
// plan anyone could run.
var ErrInvalidTemplate = errors.New("invalid practice template")

// ErrTemplateNameTaken is returned for a name another of the owner's
// templates already has.
var ErrTemplateNameTaken = errors.New("you already have a template by that name")

// TemplateService wraps practice_template and its entries: the blueprint
// a recurring session is stamped out of (#119). A template
// mirrors a plan without the run state, so its entries are the same
// kinds, carry the same per-entry bar, and order the same way.
type TemplateService struct {
	db     TxBeginner
	q      *dbgen.Queries
	tricks *TrickService
	lists  *ListService
}

// NewTemplateService constructs a TemplateService. The list service is
// there to read a list a template is seeded from.
func NewTemplateService(db TxBeginner, q *dbgen.Queries, tricks *TrickService) *TemplateService {
	return &TemplateService{db: db, q: q, tricks: tricks, lists: NewListService(q, db)}
}

// TemplateFields is a template's metadata. Sharing templates is intended
// but not built, so there is no visibility to set: every template is
// private.
type TemplateFields struct {
	Name        string
	Description *string
	Icon        *string
}

func (f TemplateFields) validate() error {
	if strings.TrimSpace(f.Name) == "" {
		return fmt.Errorf("%w: a template needs a name", ErrInvalidTemplate)
	}
	return nil
}

// List is owner's templates, by name.
func (s *TemplateService) List(ctx context.Context, owner pgtype.UUID) ([]dbgen.PracticeTemplate, error) {
	list, err := s.q.ListPracticeTemplatesByUser(ctx, owner)
	if err != nil {
		return nil, fmt.Errorf("template: list: %w", err)
	}
	return list, nil
}

// Get fetches one of owner's templates.
func (s *TemplateService) Get(ctx context.Context, owner, id pgtype.UUID) (dbgen.PracticeTemplate, error) {
	return s.getOwned(ctx, owner, id)
}

// Create makes an empty template. Its entries are added afterwards, the
// same way a plan's are.
func (s *TemplateService) Create(ctx context.Context, owner, id pgtype.UUID, f TemplateFields) (dbgen.PracticeTemplate, error) {
	if err := f.validate(); err != nil {
		return dbgen.PracticeTemplate{}, err
	}
	return s.create(ctx, s.q, owner, id, f)
}

func (s *TemplateService) create(ctx context.Context, q *dbgen.Queries, owner, id pgtype.UUID, f TemplateFields) (dbgen.PracticeTemplate, error) {
	template, err := q.CreatePracticeTemplate(ctx, dbgen.CreatePracticeTemplateParams{
		ID:          id,
		UserID:      owner,
		Name:        strings.TrimSpace(f.Name),
		Description: nonEmptyText(f.Description),
		Icon:        nonEmptyText(f.Icon),
		Visibility:  dbgen.ListVisibilityPrivate,
		CreatedAt:   requiredTimestamptz(time.Now()),
		CreatedBy:   owner,
	})
	if err != nil {
		return dbgen.PracticeTemplate{}, dbError("template: create", err)
	}
	return template, nil
}

// Update replaces a template's metadata.
func (s *TemplateService) Update(ctx context.Context, owner, id pgtype.UUID, f TemplateFields) (dbgen.PracticeTemplate, error) {
	if err := f.validate(); err != nil {
		return dbgen.PracticeTemplate{}, err
	}
	current, err := s.getOwned(ctx, owner, id)
	if err != nil {
		return dbgen.PracticeTemplate{}, err
	}
	template, err := s.q.UpdatePracticeTemplate(ctx, dbgen.UpdatePracticeTemplateParams{
		ID:          id,
		Name:        strings.TrimSpace(f.Name),
		Description: nonEmptyText(f.Description),
		Icon:        nonEmptyText(f.Icon),
		Visibility:  current.Visibility,
		UpdatedAt:   requiredTimestamptz(time.Now()),
		UpdatedBy:   owner,
	})
	if err != nil {
		return dbgen.PracticeTemplate{}, dbError("template: update", err)
	}
	return template, nil
}

// Delete removes a template. Sessions stamped from it keep their
// template_id, so per-template history survives the blueprint.
func (s *TemplateService) Delete(ctx context.Context, owner, id pgtype.UUID) error {
	if _, err := s.getOwned(ctx, owner, id); err != nil {
		return err
	}
	now := requiredTimestamptz(time.Now())
	if err := s.q.SoftDeletePracticeTemplate(ctx, dbgen.SoftDeletePracticeTemplateParams{
		ID: id, DeletedAt: now, DeletedBy: owner,
	}); err != nil {
		return fmt.Errorf("template: delete: %w", err)
	}
	return nil
}

// TemplateEntry is one entry of a template with the bar in force. There
// is no progress to report: a template has no session to read logs from,
// which is the whole difference between it and a plan.
type TemplateEntry struct {
	Trick  *TrickView
	Viewer pgtype.UUID
	Item   dbgen.PracticeTemplateItem
	// Bar is the entry's override, else the trick's criterion, nil when
	// neither exists.
	Bar *Bar
	// FromOverride distinguishes the entry's own bar from the trick's.
	FromOverride bool
}

// Entries reads a template's entries in order, each with its bar.
func (s *TemplateService) Entries(ctx context.Context, owner, templateID pgtype.UUID) ([]TemplateEntry, error) {
	if _, err := s.getOwned(ctx, owner, templateID); err != nil {
		return nil, err
	}
	items, err := s.q.ListTemplateItems(ctx, templateID)
	if err != nil {
		return nil, fmt.Errorf("template: entries: %w", err)
	}
	trickIDs := make([]pgtype.UUID, 0, len(items))
	for _, it := range items {
		if it.TrickID.Valid {
			trickIDs = append(trickIDs, it.TrickID)
		}
	}
	tricks, err := s.tricks.readableViewsByID(ctx, owner, trickIDs)
	if err != nil {
		return nil, err
	}
	criteria, err := s.q.ListPracticeCriteriaForTricks(ctx, dbgen.ListPracticeCriteriaForTricksParams{
		UserID: owner, TrickIds: trickIDs,
	})
	if err != nil {
		return nil, fmt.Errorf("template: criteria: %w", err)
	}
	byTrick := make(map[pgtype.UUID]dbgen.PracticeCriterion, len(criteria))
	for _, c := range criteria {
		byTrick[c.TrickID] = c
	}
	entries := make([]TemplateEntry, len(items))
	for i, it := range items {
		entries[i] = templateEntry(it, byTrick)
		entries[i].Trick, entries[i].Viewer = tricks[it.TrickID], owner
	}
	return entries, nil
}

// ViewEntry resolves a single entry the way Entries does, so an endpoint
// that changed one can answer with its bar rather than a bare row.
func (s *TemplateService) ViewEntry(ctx context.Context, owner pgtype.UUID, item dbgen.PracticeTemplateItem) (TemplateEntry, error) {
	criteria := map[pgtype.UUID]dbgen.PracticeCriterion{}
	if item.TrickID.Valid {
		c, err := s.q.GetPracticeCriterion(ctx, dbgen.GetPracticeCriterionParams{UserID: owner, TrickID: item.TrickID})
		switch {
		case err == nil:
			criteria[item.TrickID] = c
		case errors.Is(err, pgx.ErrNoRows): // no baseline bar, which is the usual case
		default:
			return TemplateEntry{}, fmt.Errorf("template: criterion: %w", err)
		}
	}
	view := templateEntry(item, criteria)
	if item.TrickID.Valid {
		tricks, err := s.tricks.readableViewsByID(ctx, owner, []pgtype.UUID{item.TrickID})
		if err != nil {
			return TemplateEntry{}, err
		}
		view.Trick, view.Viewer = tricks[item.TrickID], owner
	}
	return view, nil
}

func templateEntry(it dbgen.PracticeTemplateItem, criteria map[pgtype.UUID]dbgen.PracticeCriterion) TemplateEntry {
	e := TemplateEntry{Item: it}
	if bar, ok := barFromTemplateItem(it); ok {
		e.Bar, e.FromOverride = &bar, true
	} else if c, ok := criteria[it.TrickID]; ok && it.TrickID.Valid {
		bar := barFromCriterion(c)
		e.Bar = &bar
	}
	return e
}

// AddEntry appends an entry to a template.
func (s *TemplateService) AddEntry(ctx context.Context, owner, templateID, itemID pgtype.UUID, e PlanEntry) (dbgen.PracticeTemplateItem, error) {
	if err := e.validate(); err != nil {
		return dbgen.PracticeTemplateItem{}, err
	}
	if _, err := s.getOwned(ctx, owner, templateID); err != nil {
		return dbgen.PracticeTemplateItem{}, err
	}
	if e.TrickID != nil {
		if _, err := s.tricks.GetReadable(ctx, owner, *e.TrickID); err != nil {
			return dbgen.PracticeTemplateItem{}, err
		}
	}
	position, err := s.nextPosition(ctx, s.q, templateID)
	if err != nil {
		return dbgen.PracticeTemplateItem{}, err
	}
	return s.addEntry(ctx, s.q, owner, templateID, itemID, position, e)
}

func (s *TemplateService) addEntry(
	ctx context.Context, q *dbgen.Queries, owner, templateID, itemID pgtype.UUID, position string, e PlanEntry,
) (dbgen.PracticeTemplateItem, error) {
	params := dbgen.CreateTemplateItemParams{
		ID:         itemID,
		TemplateID: templateID,
		Position:   position,
		Kind:       e.Kind,
		Note:       optionalText(e.Note),
		Alarm:      e.Alarm,
		CreatedAt:  requiredTimestamptz(time.Now()),
		CreatedBy:  owner,
	}
	if e.TrickID != nil {
		params.TrickID = *e.TrickID
	}
	if err := applyBar(&params.Metric, &params.Stat, &params.Comparator, &params.Target, &params.Side, &params.Prop, e.Bar); err != nil {
		return dbgen.PracticeTemplateItem{}, err
	}
	item, err := q.CreateTemplateItem(ctx, params)
	if err != nil {
		return dbgen.PracticeTemplateItem{}, dbError("template: add entry", err)
	}
	return item, nil
}

// UpdateEntry replaces an entry's note and bar, the bar as a whole: nil
// clears the override, so the trick's own criterion applies again.
func (s *TemplateService) UpdateEntry(ctx context.Context, owner, itemID pgtype.UUID, note *string, bar *Bar, alarm bool) (dbgen.PracticeTemplateItem, error) {
	item, err := s.getOwnedEntry(ctx, owner, itemID)
	if err != nil {
		return dbgen.PracticeTemplateItem{}, err
	}
	e := PlanEntry{Kind: item.Kind, Note: note, Bar: bar, Alarm: alarm}
	if item.TrickID.Valid {
		e.TrickID = &item.TrickID
	}
	if err := e.validate(); err != nil {
		return dbgen.PracticeTemplateItem{}, err
	}
	params := dbgen.UpdateTemplateItemParams{
		ID:        itemID,
		Note:      optionalText(note),
		Alarm:     alarm,
		UpdatedAt: requiredTimestamptz(time.Now()),
		UpdatedBy: owner,
	}
	if err := applyBar(&params.Metric, &params.Stat, &params.Comparator, &params.Target, &params.Side, &params.Prop, bar); err != nil {
		return dbgen.PracticeTemplateItem{}, err
	}
	updated, err := s.q.UpdateTemplateItem(ctx, params)
	if err != nil {
		return dbgen.PracticeTemplateItem{}, fmt.Errorf("template: update entry: %w", err)
	}
	return updated, nil
}

// MoveEntry puts an entry between two others, named by their ids. Either
// may be nil, meaning the start or the end of the template.
func (s *TemplateService) MoveEntry(ctx context.Context, owner, itemID pgtype.UUID, after, before *pgtype.UUID) (dbgen.PracticeTemplateItem, error) {
	item, err := s.getOwnedEntry(ctx, owner, itemID)
	if err != nil {
		return dbgen.PracticeTemplateItem{}, err
	}
	var moved dbgen.PracticeTemplateItem
	err = inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		items, err := q.ListTemplateItems(ctx, item.TemplateID)
		if err != nil {
			return fmt.Errorf("template: entries: %w", err)
		}
		entries := make([]orderedEntry, len(items))
		for i, it := range items {
			entries[i] = orderedEntry{ID: it.ID, Position: it.Position}
		}
		reposition := func(id pgtype.UUID, position string) error {
			_, err := q.MoveTemplateItem(ctx, dbgen.MoveTemplateItemParams{
				ID: id, Position: position,
				UpdatedAt: requiredTimestamptz(time.Now()), UpdatedBy: owner,
			})
			return err
		}
		position, err := movedPosition(entries, itemID, after, before, reposition)
		if errors.Is(err, errUnknownNeighbour) {
			return fmt.Errorf("%w: neighbour is not in this template", ErrInvalidPlanItem)
		}
		if err != nil {
			return fmt.Errorf("template: position: %w", err)
		}
		moved, err = q.MoveTemplateItem(ctx, dbgen.MoveTemplateItemParams{
			ID: itemID, Position: position,
			UpdatedAt: requiredTimestamptz(time.Now()), UpdatedBy: owner,
		})
		if err != nil {
			return fmt.Errorf("template: move entry: %w", err)
		}
		return nil
	})
	if err != nil {
		return dbgen.PracticeTemplateItem{}, err
	}
	return moved, nil
}

// RemoveEntry drops an entry from a template.
func (s *TemplateService) RemoveEntry(ctx context.Context, owner, itemID pgtype.UUID) error {
	if _, err := s.getOwnedEntry(ctx, owner, itemID); err != nil {
		return err
	}
	now := requiredTimestamptz(time.Now())
	if err := s.q.SoftDeleteTemplateItem(ctx, dbgen.SoftDeleteTemplateItemParams{
		ID: itemID, DeletedAt: now, DeletedBy: owner,
	}); err != nil {
		return fmt.Errorf("template: remove entry: %w", err)
	}
	return nil
}

// FromSession saves a session's plan as a template: "that went well,
// make it a routine". The entries are copied as they were planned,
// including their overrides, and the session is left alone.
func (s *TemplateService) FromSession(ctx context.Context, owner, sessionID, newID pgtype.UUID, f TemplateFields) (dbgen.PracticeTemplate, error) {
	if err := f.validate(); err != nil {
		return dbgen.PracticeTemplate{}, err
	}
	session, err := ownedSession(ctx, s.q, owner, sessionID)
	if err != nil {
		return dbgen.PracticeTemplate{}, err
	}
	items, err := s.q.ListPlanItems(ctx, sessionID)
	if err != nil {
		return dbgen.PracticeTemplate{}, fmt.Errorf("template: session entries: %w", err)
	}
	entries := make([]PlanEntry, 0, len(items))
	for _, it := range items {
		e := PlanEntry{Kind: it.Kind, Note: pgTextPtr(it.Note), Alarm: it.Alarm}
		if it.TrickID.Valid {
			trickID := it.TrickID
			e.TrickID = &trickID
		}
		if bar, ok := barFromItem(it); ok {
			e.Bar = &bar
		}
		entries = append(entries, e)
	}
	// The session's training constraints come along: they are part of
	// what made it the session worth repeating.
	return s.createWithEntries(ctx, owner, newID, f, entries, session.Constraints)
}

// FromList seeds a template from a trick list: one trick entry per item,
// in list order, with no bars. Seeding is a conversion and not a join,
// so the template is free to diverge from the list afterwards.
func (s *TemplateService) FromList(ctx context.Context, owner, listID, newID pgtype.UUID, f TemplateFields) (dbgen.PracticeTemplate, error) {
	if err := f.validate(); err != nil {
		return dbgen.PracticeTemplate{}, err
	}
	if _, err := s.lists.GetReadable(ctx, owner, listID); err != nil {
		return dbgen.PracticeTemplate{}, err
	}
	rows, err := s.q.ListTrickListEntries(ctx, listID)
	if err != nil {
		return dbgen.PracticeTemplate{}, fmt.Errorf("template: list entries: %w", err)
	}
	entries := make([]PlanEntry, 0, len(rows))
	for _, r := range rows {
		trickID := r.Trick.ID
		entries = append(entries, PlanEntry{Kind: dbgen.PlanItemKindTrick, TrickID: &trickID})
	}
	return s.createWithEntries(ctx, owner, newID, f, entries, nil)
}

// createWithEntries makes a template and its entries in one
// transaction: half a routine is worse than none, since the user would
// have to work out which half is missing.
func (s *TemplateService) createWithEntries(
	ctx context.Context, owner, newID pgtype.UUID, f TemplateFields, entries []PlanEntry, constraints []byte,
) (dbgen.PracticeTemplate, error) {
	var template dbgen.PracticeTemplate
	err := inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		created, err := s.create(ctx, q, owner, newID, f)
		if err != nil {
			return err
		}
		if constraints != nil {
			created, err = q.SetPracticeTemplateConstraints(ctx, dbgen.SetPracticeTemplateConstraintsParams{
				ID: created.ID, Constraints: constraints, UpdatedAt: created.UpdatedAt, UpdatedBy: owner,
			})
			if err != nil {
				return fmt.Errorf("template: constraints: %w", err)
			}
		}
		template = created
		keys := fracindex.Spread(len(entries))
		for i, e := range entries {
			if err := e.validate(); err != nil {
				return err
			}
			// Server-minted, like a stamped plan's entries: the client
			// asked for the whole routine, not for each entry.
			itemID := newV7()
			if _, err := s.addEntry(ctx, q, owner, created.ID, itemID, keys[i], e); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return dbgen.PracticeTemplate{}, err
	}
	return template, nil
}

// SetConstraints sets the training constraints (#147) the template's plans
// start with. Nil, or constraints that keep nothing out, clears them.
func (s *TemplateService) SetConstraints(
	ctx context.Context, owner, id pgtype.UUID, c *TrickConstraints,
) (dbgen.PracticeTemplate, error) {
	if _, err := s.getOwned(ctx, owner, id); err != nil {
		return dbgen.PracticeTemplate{}, err
	}
	raw, err := constraintsJSON(c)
	if err != nil {
		return dbgen.PracticeTemplate{}, err
	}
	updated, err := s.q.SetPracticeTemplateConstraints(ctx, dbgen.SetPracticeTemplateConstraintsParams{
		ID: id, Constraints: raw, UpdatedAt: requiredTimestamptz(time.Now()), UpdatedBy: owner,
	})
	if err != nil {
		return dbgen.PracticeTemplate{}, fmt.Errorf("template: set constraints: %w", err)
	}
	return updated, nil
}

// Stamp turns a template into a plan: a planned session for a day, or
// for the "Up next" queue when scheduledFor is nil, carrying a copy of
// every entry. The plan is editable afterwards and no longer tracks the
// template it came from, beyond template_id recording where it began.
//
// The entries' ids are server-minted, since the client asked for the
// template and not for a list of entries.
func (s *TemplateService) Stamp(
	ctx context.Context, owner, templateID, planID pgtype.UUID, scheduledFor *time.Time,
) (dbgen.PracticeSession, error) {
	template, err := s.getOwned(ctx, owner, templateID)
	if err != nil {
		return dbgen.PracticeSession{}, err
	}
	items, err := s.q.ListTemplateItems(ctx, templateID)
	if err != nil {
		return dbgen.PracticeSession{}, fmt.Errorf("template: entries: %w", err)
	}
	var plan dbgen.PracticeSession
	err = inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		now := requiredTimestamptz(time.Now())
		created, err := q.CreatePlannedSession(ctx, dbgen.CreatePlannedSessionParams{
			ID:           planID,
			UserID:       owner,
			ScheduledFor: optionalDate(scheduledFor),
			TemplateID:   templateID,
			CreatedAt:    now,
			CreatedBy:    owner,
		})
		if err != nil {
			return dbError("template: stamp", err)
		}
		// The plan starts with the template's constraints, and keeps its
		// own copy from then on, like the entries.
		if template.Constraints != nil {
			created, err = q.SetPracticeSessionConstraints(ctx, dbgen.SetPracticeSessionConstraintsParams{
				ID: created.ID, Constraints: template.Constraints, UpdatedAt: now, UpdatedBy: owner,
			})
			if err != nil {
				return fmt.Errorf("template: stamp constraints: %w", err)
			}
		}
		plan = created
		for _, it := range items {
			itemID := newV7()
			params := dbgen.CreatePlanItemParams{
				ID:        itemID,
				SessionID: created.ID,
				// The template's own keys already order the entries, so
				// copying them keeps the routine's shape exactly.
				Position:   it.Position,
				Kind:       it.Kind,
				TrickID:    it.TrickID,
				Note:       it.Note,
				Metric:     it.Metric,
				Stat:       it.Stat,
				Comparator: it.Comparator,
				Target:     it.Target,
				Side:       it.Side,
				Prop:       it.Prop,
				Alarm:      it.Alarm,
				CreatedAt:  now,
				CreatedBy:  owner,
			}
			if _, err := q.CreatePlanItem(ctx, params); err != nil {
				return dbError("template: stamp entry", err)
			}
		}
		return nil
	})
	if err != nil {
		return dbgen.PracticeSession{}, err
	}
	return plan, nil
}

// nextPosition is the fracindex key for an entry appended to a template.
func (s *TemplateService) nextPosition(ctx context.Context, q *dbgen.Queries, templateID pgtype.UUID) (string, error) {
	last, err := q.LastTemplateItemPosition(ctx, templateID)
	if errors.Is(err, pgx.ErrNoRows) {
		return fracindex.First(), nil
	}
	if err != nil {
		return "", fmt.Errorf("template: last position: %w", err)
	}
	position, err := fracindex.After(last)
	if err != nil {
		return "", fmt.Errorf("template: position: %w", err)
	}
	return position, nil
}

func (s *TemplateService) getOwned(ctx context.Context, owner, id pgtype.UUID) (dbgen.PracticeTemplate, error) {
	template, err := s.q.GetPracticeTemplate(ctx, id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return dbgen.PracticeTemplate{}, ErrNotFound
		}
		return dbgen.PracticeTemplate{}, fmt.Errorf("template: get: %w", err)
	}
	if template.UserID != owner {
		return dbgen.PracticeTemplate{}, ErrForbidden
	}
	return template, nil
}

func (s *TemplateService) getOwnedEntry(ctx context.Context, owner, itemID pgtype.UUID) (dbgen.PracticeTemplateItem, error) {
	item, err := s.q.GetTemplateItem(ctx, itemID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return dbgen.PracticeTemplateItem{}, ErrNotFound
		}
		return dbgen.PracticeTemplateItem{}, fmt.Errorf("template: get entry: %w", err)
	}
	if _, err := s.getOwned(ctx, owner, item.TemplateID); err != nil {
		return dbgen.PracticeTemplateItem{}, err
	}
	return item, nil
}

// barFromTemplateItem reads an entry's override, if it carries one. The
// four columns move together, so the metric alone settles it.
func barFromTemplateItem(it dbgen.PracticeTemplateItem) (Bar, bool) {
	if !it.Metric.Valid || !it.Stat.Valid || !it.Comparator.Valid {
		return Bar{}, false
	}
	bar := Bar{
		Metric:     it.Metric.Metric,
		Stat:       it.Stat.CriterionStat,
		Comparator: it.Comparator.Comparator,
		Target:     floatOrZero(it.Target),
	}
	if it.Side.Valid {
		side := it.Side.HandSide
		bar.Side = &side
	}
	bar.Prop = propKindPtr(it.Prop)
	return bar, true
}

// pgTextPtr reads an optional text column back as a pointer, for copying
// a row into the shape the service layer takes.
func pgTextPtr(t pgtype.Text) *string {
	if !t.Valid {
		return nil
	}
	return &t.String
}

// pgInt2Ptr is pgTextPtr for a smallint column.
func pgInt2Ptr(i pgtype.Int2) *int16 {
	if !i.Valid {
		return nil
	}
	return &i.Int16
}
