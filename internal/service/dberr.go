package service

import (
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5/pgconn"
)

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
	"trick_was_merged":                          ErrTrickMerged,
	"trick_withdrawn_from_community":            ErrCommunityWithdrawn,
	"tricks_community_name_idx":                 ErrCommunityNameTaken,
	"tricks_community_nameless_idx":             ErrCommunityPatternTaken,
	"trick_links_personal_key":                  ErrLinkExists,
	"trick_links_trick_id_kind_url_key":         ErrLinkExists,
	"trick_references_unique_idx":               ErrReferenceExists,
	"tags_owner_name_unique_idx":                ErrTagNameTaken,
	"practice_template_user_name_idx":           ErrTemplateNameTaken,
	"practice_session_up_next_idx":              ErrUpNextTaken,
	"practice_log_summary_unique_idx":           ErrLogConflict,
	"practice_log_summary_no_prop_unique_idx":   ErrLogConflict,
	"trick_list_items_pkey":                     ErrIDTaken,
	"media_pkey":                                ErrMediaIDUsed,
	"user_profile_picture_media_id_fkey":        ErrInvalidProfilePicture,
	"trick_lists_header_media_id_fkey":          ErrInvalidListHeader,
	"trick_lists_header_media_id_key":           ErrInvalidListHeader,
	"list_header_owned":                         ErrInvalidListHeader,
	"list_header_private":                       ErrListHeaderPrivate,
	"profile_picture_owned":                     ErrInvalidProfilePicture,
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
