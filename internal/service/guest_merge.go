package service

import (
	"context"
	"errors"
	"fmt"

	"slices"
	"strings"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// ErrGuestMergeSelf is returned for adopting a user into itself.
var ErrGuestMergeSelf = errors.New("a guest cannot be merged into itself")

// GuestMergeService hands a guest's data to an account the guest's owner
// signs into (ADR 0004): everything the guest owns moves to the account in
// one transaction, then the guest is gone.
type GuestMergeService struct {
	q  *dbgen.Queries
	db TxBeginner
}

// NewGuestMergeService constructs a GuestMergeService.
func NewGuestMergeService(q *dbgen.Queries, db TxBeginner) *GuestMergeService {
	return &GuestMergeService{q: q, db: db}
}

// trickPair is a guest's trick and the account's trick it is the same as.
type trickPair struct{ guest, account pgtype.UUID }

// Adopt moves everything guest owns to account and deletes guest.
//
// Rows move as they are, by every foreign key to users, so a table added
// later is covered without a change here. What would collide moves aside
// first: a guest's trick with the account's trick's name (or the same
// nameless siteswap) is renamed for now and folded into the account's
// through TrickService.Merge afterwards; a tag or routine of the same name
// gets " (guest)" added. What only one can keep stays the account's: its
// settings, game records and "up next" plan, and the lists it follows.
// Sessions, logs, goals, lists and the rest come over untouched.
func (s *GuestMergeService) Adopt(ctx context.Context, guest, account pgtype.UUID) error {
	if guest == account {
		return ErrGuestMergeSelf
	}
	// A trick both accounts had consumes only one slot once folded, so the
	// capacity check sees the merged totals. A refused merge rolls back
	// both accounts.
	return inAccountTx(ctx, s.db, s.q, account, func(q *dbgen.Queries, tx pgx.Tx) error {
		// One merge of a guest at a time: a second, double-submitted request
		// waits here, then finds no guest.
		var isGuest bool
		if err := tx.QueryRow(ctx, `SELECT is_guest FROM users WHERE id = $1 FOR UPDATE`, guest).Scan(&isGuest); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrNotGuest
			}
			return fmt.Errorf("guest merge: lock guest: %w", err)
		}
		if !isGuest {
			return ErrNotGuest
		}

		pairs, err := s.stepAside(ctx, tx, guest, account)
		if err != nil {
			return err
		}
		// Fold memberships before ownership updates can add active rows.
		if err := q.AdoptTrickLibrary(ctx, dbgen.AdoptTrickLibraryParams{Guest: guest, Account: account}); err != nil {
			return fmt.Errorf("guest merge: adopt trick library: %w", err)
		}
		if err := moveOwned(ctx, tx, guest, account); err != nil {
			return err
		}
		tricks := NewTrickService(q, tx)
		for _, pair := range pairs {
			if err := foldTrick(ctx, tricks, account, pair); err != nil {
				return err
			}
		}
		if _, err := tx.Exec(ctx, `DELETE FROM users WHERE id = $1 AND is_guest`, guest); err != nil {
			return fmt.Errorf("guest merge: delete guest: %w", err)
		}
		return nil
	})
}

// stepAside makes room for the guest's rows in the account's unique
// indexes and returns the tricks that are the same on both sides.
func (s *GuestMergeService) stepAside(ctx context.Context, tx pgx.Tx, guest, account pgtype.UUID) ([]trickPair, error) {
	rows, err := tx.Query(ctx, `
		SELECT g.id, a.id
		FROM tricks g
		JOIN tricks a ON a.owner_id = $2 AND a.deleted_at IS NULL
		  AND ((g.name IS NOT NULL AND a.name = g.name)
		    OR (g.name IS NULL AND a.name IS NULL AND a.siteswap_id = g.siteswap_id))
		WHERE g.owner_id = $1 AND g.deleted_at IS NULL`, guest, account)
	if err != nil {
		return nil, fmt.Errorf("guest merge: find shared tricks: %w", err)
	}
	pairs, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (trickPair, error) {
		var p trickPair
		return p, r.Scan(&p.guest, &p.account)
	})
	if err != nil {
		return nil, fmt.Errorf("guest merge: read shared tricks: %w", err)
	}
	for _, p := range pairs {
		// A name nobody else has, until the merge below gives the trick up.
		if _, err := tx.Exec(ctx, `UPDATE tricks SET name = 'merge-' || id WHERE id = $1`, p.guest); err != nil {
			return nil, fmt.Errorf("guest merge: rename shared trick: %w", err)
		}
	}
	for _, stmt := range []string{
		// The row's own id in the suffix, so a second merge's "(guest)" is another name.
		`UPDATE tags SET name = name || ' (guest ' || left(id::text, 4) || ')' WHERE owner_id = $1 AND deleted_at IS NULL
		   AND name IN (SELECT name FROM tags WHERE owner_id = $2 AND deleted_at IS NULL)`,
		`UPDATE practice_template SET name = name || ' (guest ' || left(id::text, 4) || ')' WHERE user_id = $1 AND deleted_at IS NULL
		   AND name IN (SELECT name FROM practice_template WHERE user_id = $2 AND deleted_at IS NULL)`,
		// What a user keeps once per trick, which can be a trick neither owns
		// (a built-in one): the account's stays.
		`DELETE FROM trick_notes g USING trick_notes a WHERE g.user_id = $1 AND a.user_id = $2 AND a.trick_id = g.trick_id`,
		`DELETE FROM trick_rate g USING trick_rate a WHERE g.user_id = $1 AND a.user_id = $2 AND a.trick_id = g.trick_id`,
		`DELETE FROM trick_review g USING trick_review a WHERE g.user_id = $1 AND a.user_id = $2 AND a.trick_id = g.trick_id`,
		`DELETE FROM practice_criterion g USING practice_criterion a WHERE g.user_id = $1 AND a.user_id = $2
		   AND a.trick_id = g.trick_id AND g.deleted_at IS NULL AND a.deleted_at IS NULL`,
		`DELETE FROM trick_tags g USING trick_tags a WHERE g.tagged_by = $1 AND a.tagged_by = $2
		   AND a.trick_id = g.trick_id AND a.tag_id = g.tag_id`,
		// A summary of a trick outside any session cannot sit beside another log of it.
		`DELETE FROM practice_log g USING practice_log a WHERE g.user_id = $1 AND a.user_id = $2
		   AND g.session_id IS NULL AND a.session_id IS NULL AND g.deleted_at IS NULL AND a.deleted_at IS NULL
		   AND a.trick_id = g.trick_id AND a.metric = g.metric AND (a.grain = 'summary' OR g.grain = 'summary')`,
		`DELETE FROM practice_session WHERE user_id = $1 AND status = 'planned' AND scheduled_for IS NULL
		   AND deleted_at IS NULL AND EXISTS (SELECT 1 FROM practice_session
		     WHERE user_id = $2 AND status = 'planned' AND scheduled_for IS NULL AND deleted_at IS NULL)`,
		// The same recorded session in both, from the same file.
		`DELETE FROM practice_session g USING practice_session a WHERE g.user_id = $1 AND a.user_id = $2
		   AND g.recorder_session_id = a.recorder_session_id`,
		`DELETE FROM user_settings WHERE user_id = $1`,
		`DELETE FROM user_profile g USING user_profile a WHERE g.user_id = $1 AND a.user_id = $2`,
		`DELETE FROM game_records WHERE user_id = $1`,
		`DELETE FROM announcement_dismissal WHERE user_id = $1`,
		`DELETE FROM trick_list_follows WHERE user_id = $1
		   AND trick_list_id IN (SELECT trick_list_id FROM trick_list_follows WHERE user_id = $2)`,
	} {
		args := []any{guest}
		if strings.Contains(stmt, "$2") {
			args = append(args, account)
		}
		if _, err := tx.Exec(ctx, stmt, args...); err != nil {
			return nil, fmt.Errorf("guest merge: make room: %w", err)
		}
	}
	return pairs, nil
}

// moveOwned points every foreign key to users from guest to account, but
// login sessions and derived badges, which go with the guest. Badges are
// recalculated for the account as its practice data moves.
func moveOwned(ctx context.Context, tx pgx.Tx, guest, account pgtype.UUID) error {
	// Edge event ids are shared, so both sides can hold the same one; the
	// account's row stays.
	if _, err := tx.Exec(ctx, `DELETE FROM edge_attendance g USING edge_attendance a
		WHERE g.user_id = $2 AND a.user_id = $1 AND a.edge_event_id = g.edge_event_id`, account, guest); err != nil {
		return fmt.Errorf("guest merge: drop duplicate Edge events: %w", err)
	}
	rows, err := tx.Query(ctx, `
		SELECT c.conrelid::regclass::text, a.attname
		FROM pg_constraint c
		JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
		WHERE c.contype = 'f' AND c.confrelid = 'users'::regclass AND c.conrelid NOT IN ('sessions'::regclass, 'badge_recalculation'::regclass, 'earned_badge'::regclass, 'account_usage'::regclass, 'trick_library'::regclass)`)
	if err != nil {
		return fmt.Errorf("guest merge: list owner columns: %w", err)
	}
	type column struct{ table, name string }
	cols, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (column, error) {
		var c column
		return c, r.Scan(&c.table, &c.name)
	})
	if err != nil {
		return fmt.Errorf("guest merge: read owner columns: %w", err)
	}
	byTable := map[string][]string{}
	for _, c := range cols {
		byTable[c.table] = append(byTable[c.table], c.name)
	}
	tables := make([]string, 0, len(byTable))
	for t := range byTable {
		tables = append(tables, t)
	}
	// A log's trigger wants its session to be the account's by then.
	if _, ok := byTable["practice_log"]; ok {
		tables = append(slices.DeleteFunc(tables, func(t string) bool { return t == "practice_log" }), "practice_log")
	}
	for _, t := range tables {
		var sets, wheres []string
		for _, c := range byTable[t] {
			col := pgx.Identifier{c}.Sanitize()
			sets = append(sets, fmt.Sprintf("%s = CASE WHEN %s = $2 THEN $1 ELSE %s END", col, col, col))
			wheres = append(wheres, col+" = $2")
		}
		stmt := fmt.Sprintf("UPDATE %s SET %s WHERE %s", t, strings.Join(sets, ", "), strings.Join(wheres, " OR "))
		if _, err := tx.Exec(ctx, stmt, account, guest); err != nil {
			return fmt.Errorf("guest merge: move %s: %w", t, err)
		}
	}
	return nil
}

// foldTrick merges the guest's trick into the account's: the account's own
// fields stay, a description it lacks is the guest's.
func foldTrick(ctx context.Context, tricks *TrickService, account pgtype.UUID, p trickPair) error {
	target, err := tricks.Get(ctx, account, p.account)
	if err != nil {
		return err
	}
	source, err := tricks.Get(ctx, account, p.guest)
	if err != nil {
		return err
	}
	view, err := tricks.View(ctx, target)
	if err != nil {
		return err
	}
	f := TrickFields{
		Siteswap:    view.Siteswap,
		Description: pgTextPtr(target.Description),
		Difficulty:  pgInt2Ptr(target.Difficulty),
		NumProps:    pgInt2Ptr(target.NumProps),
	}
	if target.Name.Valid {
		f.Name = &target.Name.String
	}
	if f.Description == nil {
		f.Description = pgTextPtr(source.Description)
	}
	_, err = tricks.Merge(ctx, account, p.account, []pgtype.UUID{p.guest}, f)
	return err
}

// Discard deletes a guest and everything it owns, for a guest's owner who
// signs into an account and does not want the practice made as a guest.
func (s *GuestMergeService) Discard(ctx context.Context, guest pgtype.UUID) error {
	n, err := s.q.DeleteGuest(ctx, guest)
	if err != nil {
		return fmt.Errorf("guest merge: delete guest: %w", err)
	}
	if n == 0 {
		return ErrNotGuest
	}
	return nil
}
