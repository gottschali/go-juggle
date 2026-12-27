package web

import (
	"errors"
	"log"
	"net/http"
	"sync"

	"github.com/danielgtaylor/huma/v2"
	"github.com/gottschali/go-juggle/internal/limits"
	"github.com/gottschali/go-juggle/internal/service"
)

// serviceErrStatus maps the errors the services return to the right HTTP
// status, so handlers don't each hand-roll this. Any other error is the
// server's fault: a 500 that does not quote it.
func serviceErrStatus(err error) error {
	if quota, ok := errors.AsType[limits.StorageError](err); ok {
		log.Printf("storage limit reached: %s", quota.Resource)
		return huma.Error409Conflict(quota.Error())
	}
	if rate, ok := errors.AsType[limits.RateError](err); ok {
		log.Printf("rate limit reached: %s (%s)", rate.Action, rate.Scope)
		return huma.ErrorWithHeaders(huma.Error429TooManyRequests(rate.Error()), http.Header{"Retry-After": {retrySeconds(rate.RetryAfter)}})
	}
	switch {
	case errors.Is(err, service.ErrNotFound):
		return huma.Error404NotFound("not found")
	case errors.Is(err, service.ErrNotAdmin):
		return huma.Error403Forbidden("admins only")
	case errors.Is(err, service.ErrForbidden):
		// A bare ErrForbidden is the ownership check; one wrapped with a
		// reason ("you can't ban yourself") is worth passing on.
		if err == service.ErrForbidden { //nolint:errorlint // telling the bare error from a wrapped one
			return huma.Error403Forbidden("not owned by this user")
		}
		return huma.Error403Forbidden(err.Error())
	case errors.Is(err, service.ErrInvalidSiteswap), errors.Is(err, service.ErrUnidentifiedTrick), errors.Is(err, service.ErrInvalidSessionTimes),
		errors.Is(err, service.ErrInvalidBatch), errors.Is(err, service.ErrInvalidIcon), errors.Is(err, service.ErrInvalidListItem), errors.Is(err, service.ErrInvalidGoal),
		errors.Is(err, service.ErrInvalidMerge), errors.Is(err, service.ErrInvalidPublication), errors.Is(err, service.ErrInvalidLinkURL), errors.Is(err, service.ErrLinkStart),
		errors.Is(err, service.ErrInvalidCriterion), errors.Is(err, service.ErrInvalidPlanItem), errors.Is(err, service.ErrInvalidPyramid),
		errors.Is(err, service.ErrInvalidGrade), errors.Is(err, service.ErrInvalidTemplate),
		errors.Is(err, service.ErrInvalidConstraints), errors.Is(err, service.ErrInvalidLog),
		errors.Is(err, service.ErrSelfReference), errors.Is(err, service.ErrInvalidTagColor), errors.Is(err, service.ErrInvalidAnimation),
		errors.Is(err, service.ErrRateOutOfRange), errors.Is(err, service.ErrOwnList),
		errors.Is(err, service.ErrListNotPublic), errors.Is(err, service.ErrInvalidImport), errors.Is(err, service.ErrInvalidRecording),
		errors.Is(err, service.ErrInvalidFeedback), errors.Is(err, service.ErrInvalidTrivia),
		errors.Is(err, service.ErrInvalidAnnouncement), errors.Is(err, service.ErrInvalidSettings),
		errors.Is(err, service.ErrInvalidPushSubscription), errors.Is(err, service.ErrInvalidEdgeRow),
		errors.Is(err, service.ErrEmptyEdgeReplace), errors.Is(err, service.ErrInvalidListHeader),
		errors.Is(err, service.ErrListHeaderPrivate), errors.Is(err, service.ErrEdgeCycle),
		errors.Is(err, service.ErrEdgeSelf):
		return huma.Error422UnprocessableEntity(err.Error())
	case errors.Is(err, service.ErrGuestNotAllowed):
		return huma.Error403Forbidden(err.Error())
	case errors.Is(err, service.ErrSessionEnded), errors.Is(err, service.ErrSessionNotEmpty), errors.Is(err, service.ErrLogInOtherSession),
		errors.Is(err, service.ErrTooManyMilestones), errors.Is(err, service.ErrLogConflict), errors.Is(err, service.ErrIDTaken),
		errors.Is(err, service.ErrTrickNameTaken), errors.Is(err, service.ErrTrickSiteswapTaken),
		errors.Is(err, service.ErrCommunityNameTaken), errors.Is(err, service.ErrCommunityPatternTaken),
		errors.Is(err, service.ErrCommunityPropsLocked), errors.Is(err, service.ErrCommunityInUse), errors.Is(err, service.ErrTrickMerged), errors.Is(err, service.ErrCommunityWithdrawn),
		errors.Is(err, service.ErrLinkExists), errors.Is(err, service.ErrReferenceExists),
		errors.Is(err, service.ErrTagNameTaken), errors.Is(err, service.ErrTemplateNameTaken), errors.Is(err, service.ErrUpNextTaken):
		return huma.Error409Conflict(err.Error())
	case errors.Is(err, service.ErrPushDisabled):
		return huma.Error503ServiceUnavailable(err.Error())
	case errors.Is(err, service.ErrStaleNeighbours):
		return huma.Error409Conflict("the list changed since it was loaded; reload and try again")
	default:
		return huma.Error500InternalServerError("unexpected error", err)
	}
}

// hideServerErrorDetails strips wrapped errors from 5xx responses because
// they can expose schema names and SQLSTATE codes. Preserve 4xx validation
// details so clients can correct requests. Install once per process:
// wrapping huma.NewError twice would log each error twice.
var hideErrorDetailsOnce sync.Once

func hideServerErrorDetails() {
	hideErrorDetailsOnce.Do(hideServerErrorDetailsNow)
}

func hideServerErrorDetailsNow() {
	inner := huma.NewError
	huma.NewError = func(status int, msg string, errs ...error) huma.StatusError {
		if status < http.StatusInternalServerError {
			return inner(status, msg, errs...)
		}
		for _, err := range errs {
			if err != nil {
				log.Printf("%d %s: %v", status, msg, err)
			}
		}
		return inner(status, msg)
	}
}
