package service

import (
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5/pgconn"
)

// uniqueViolation is the SQLSTATE of a row refused by a unique index.
const uniqueViolation = "23505"

// constraintErrors are what a write reports when the database refuses it
// for one of these constraints. They are the rules that depend on rows
// already there, which the service cannot check up front without a race.
// The rest (check constraints, practice_log_guard's owner check) are
// checked before the write, so the database refusing one is a bug and
// stays an unexpected error.
var constraintErrors = map[string]error{
	"users_email_key":                           ErrEmailTaken,
	"users_username_unique_idx":                 ErrUsernameTaken,
	"tricks_owner_name_unique_idx":              ErrTrickNameTaken,
	"tricks_owner_nameless_siteswap_unique_idx": ErrTrickSiteswapTaken,
	"trick_links_trick_id_kind_url_key":         ErrLinkExists,
	"trick_references_unique_idx":               ErrReferenceExists,
	"tags_owner_name_unique_idx":                ErrTagNameTaken,
	"practice_template_user_name_idx":           ErrTemplateNameTaken,
	"practice_log_summary_unique_idx":           ErrLogConflict,
	// Raised by practice_log_guard (migration 00034).
	"practice_log_grain_conflict": ErrLogConflict,
}

// dbError is err from a write as the service reports it: the error
// constraintErrors gives for the constraint that refused it, or else err
// wrapped with op, what was being done.
func dbError(op string, err error) error {
	if pgErr, ok := errors.AsType[*pgconn.PgError](err); ok {
		if known, ok := constraintErrors[pgErr.ConstraintName]; ok {
			return known
		}
	}
	return fmt.Errorf("%s: %w", op, err)
}

// isUniqueViolation reports whether err is Postgres rejecting a row for
// a unique index. Used where losing an insert race is a normal outcome
// rather than an error to report.
func isUniqueViolation(err error) bool {
	pgErr, ok := errors.AsType[*pgconn.PgError](err)
	return ok && pgErr.Code == uniqueViolation
}
