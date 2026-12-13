package web

import (
	"context"
	"net/http"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5/pgtype"
)

type listBody struct {
	ID          ID      `json:"id"`
	Name        string  `json:"name"`
	Description *string `json:"description"`
	Icon        *string `json:"icon" doc:"A Phosphor icon name, or a single emoji shown as it is"`
	Visibility  string  `json:"visibility" enum:"private,shared,public" doc:"shared: anyone with the link can read it, but it is listed nowhere"`
	Owned       bool    `json:"owned" doc:"Whether the current user owns, and so can edit, this list"`
	Owner       string  `json:"owner" doc:"The owner's username"`
	// The owner's profile icon, and whether their profile can be linked.
	OwnerProfilePublic bool   `json:"ownerProfilePublic" doc:"Whether the owner's profile is public"`
	OwnerPictureURL    string `json:"ownerPictureUrl" doc:"The owner's profile picture, '' when there is none or the profile is private"`
	BuiltIn            bool   `json:"builtIn" doc:"One of the app's built-in lists"`
	ItemCount          int64  `json:"itemCount"`
	Following          bool   `json:"following" doc:"Whether the current user follows this list"`
	// Followers plus forks rank public lists by popularity.
	FollowerCount int64        `json:"followerCount"`
	ForkCount     int64        `json:"forkCount"`
	ForkedFrom    *listRefBody `json:"forkedFrom,omitempty" doc:"The list this one was forked from, if the current user can still read it"`
	// The goals set on the list's items, in the order they were set, and
	// how far along they are. Left empty on someone else's list in the
	// library and the directory; its own page has them.
	Goals []goalBody `json:"goals" nullable:"false"`
	// Total counts achieved goals only; Relative averages every goal's
	// progress, so it moves with each log.
	TotalCompletion    float64 `json:"totalCompletion" doc:"Share of the list's goals achieved, 0 to 1"`
	RelativeCompletion float64 `json:"relativeCompletion" doc:"Mean of the goals' progress, 0 to 1"`
	Completed          bool    `json:"completed" doc:"The list has goals and every one is achieved"`
	CreatedAt          Time    `json:"createdAt"`
	UpdatedAt          Time    `json:"updatedAt"`
}

type listRefBody struct {
	ID   ID     `json:"id"`
	Name string `json:"name"`
}

func toListBody(l service.ListView, viewer pgtype.UUID, goals []goalBody) listBody {
	return listBody{
		ID:                 ID(l.ID),
		Name:               l.Name,
		Description:        pgText(l.Description),
		Icon:               pgText(l.Icon),
		Visibility:         string(l.Visibility),
		Owned:              l.UserID == viewer,
		Owner:              l.OwnerName,
		OwnerProfilePublic: l.OwnerProfilePublic,
		OwnerPictureURL:    l.OwnerPictureURL,
		BuiltIn:            l.BuiltIn,
		ItemCount:          l.ItemCount,
		Following:          l.Following,
		FollowerCount:      l.FollowerCount,
		ForkCount:          l.ForkCount,
		ForkedFrom:         forkedFrom(l),
		Goals:              goals,
		TotalCompletion:    l.Completion.Total,
		RelativeCompletion: l.Completion.Relative,
		Completed:          l.Completion.Completed(),
		CreatedAt:          Time(l.CreatedAt),
		UpdatedAt:          Time(l.UpdatedAt),
	}
}

func forkedFrom(l service.ListView) *listRefBody {
	if !l.ForkedFromID.Valid || l.ForkedFromName == "" {
		return nil
	}
	return &listRefBody{ID: ID(l.ForkedFromID), Name: l.ForkedFromName}
}

type discoverBody struct {
	Lists []listBody `json:"lists" nullable:"false"`
	Total int64      `json:"total" doc:"How many lists match, across all pages"`
}

type addSiteswapsBody struct {
	Added  int               `json:"added" doc:"How many tricks were appended; patterns already on the list are skipped"`
	Reused []reusedTrickBody `json:"reused" nullable:"false" doc:"Appended patterns that went in as one of the user's named tricks for that siteswap"`
}

type addSiteswapsInput struct {
	ID   ID `path:"id"`
	Body struct {
		Notations []string `json:"notations" minItems:"1" maxItems:"2000" doc:"Patterns to append, in order"`
		NewList   *struct {
			Name        string  `json:"name" minLength:"1"`
			Description *string `json:"description,omitempty"`
			Icon        *string `json:"icon,omitempty"`
			Visibility  string  `json:"visibility" enum:"private,shared,public"`
		} `json:"newList,omitempty" doc:"Create the list, under the path's id, and append the patterns to it in one go: if a pattern fails, no list is created"`
	}
}

// Resolve checks that the id of a list the request creates is one the
// client minted (see NewID).
func (in *addSiteswapsInput) Resolve(ctx huma.Context) []error {
	if in.Body.NewList == nil {
		return nil
	}
	id := NewID(in.ID)
	location := []byte("path.id")
	return id.Resolve(ctx, huma.NewPathBuffer(location, len(location)))
}

type reusedTrickBody struct {
	Siteswap string `json:"siteswap"`
	TrickID  ID     `json:"trickId"`
	Name     string `json:"name"`
}

type listEntryBody struct {
	Position string     `json:"position" doc:"Opaque sort key; send a neighbour's key back to move an item next to it"`
	Trick    trickBody  `json:"trick"`
	Goals    []goalBody `json:"goals" nullable:"false" doc:"The goals the list sets on this trick, oldest first"`
}

// positionBody is where a moved item now sorts.
type positionBody struct {
	Position string `json:"position"`
}

// listItemPath names an item of a list by its trick.
type listItemPath struct {
	ID      ID `path:"id"`
	TrickID ID `path:"trickId"`
}

type listGoalPath struct {
	ID     ID `path:"id"`
	GoalID ID `path:"goalId"`
}

// listService is what the list routes need of service.ListService.
type listService interface {
	goalLists
	Library(ctx context.Context, user pgtype.UUID) ([]service.ListView, error)
	Discover(ctx context.Context, user pgtype.UUID, p service.DiscoverParams) ([]service.ListView, int64, error)
	GetReadable(ctx context.Context, user, id pgtype.UUID) (service.ListView, error)
	Follow(ctx context.Context, user, id pgtype.UUID) error
	Unfollow(ctx context.Context, user, id pgtype.UUID) error
	Fork(ctx context.Context, user, id, newID pgtype.UUID) (dbgen.TrickList, error)
	Create(ctx context.Context, owner, id pgtype.UUID, f service.ListFields) (dbgen.TrickList, error)
	Update(ctx context.Context, owner, id pgtype.UUID, p service.ListPatch) (dbgen.TrickList, error)
	Delete(ctx context.Context, owner, id pgtype.UUID) error
	Entries(ctx context.Context, user, id pgtype.UUID) ([]service.ListEntry, error)
	AddTrick(ctx context.Context, owner, listID, trickID pgtype.UUID) error
	AddSiteswaps(ctx context.Context, owner, listID pgtype.UUID, notations []string) (int, []service.ReusedTrick, error)
	CreateWithSiteswaps(ctx context.Context, owner, id pgtype.UUID, f service.ListFields, notations []string) (int, []service.ReusedTrick, error)
	RemoveTrick(ctx context.Context, owner, listID, trickID pgtype.UUID) error
	Move(ctx context.Context, owner, listID, trickID pgtype.UUID, after, before *string) (string, error)
	RemoveGoal(ctx context.Context, owner, listID, goalID pgtype.UUID) error
}

func registerListRoutes(api huma.API, lists listService, tricks trickViewer, auth authenticator) {
	api = tagged(api, "Lists")

	// respondList renders a list for viewer once err, from what was just
	// done to it, is nil, re-reading it so the item count, goals and
	// built-in flag are current.
	respondList := func(ctx context.Context, viewer, id pgtype.UUID, err error) (*output[listBody], error) {
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		view, err := lists.GetReadable(ctx, viewer, id)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		goals, err := goalBodies(ctx, tricks, view.Goals)
		if err != nil {
			return nil, err
		}
		return respond(toListBody(view, viewer, goals)), nil
	}

	// The user's library: own, followed, and built-in lists.
	huma.Register(api, huma.Operation{
		OperationID: "list-library",
		Method:      http.MethodGet,
		Path:        "/lists",
		Summary:     "List the user's library: own, followed and built-in lists",
		Description: "Returns built-in trick lists (such as the Library of Juggling) for anonymous callers, plus the authenticated user's own and followed lists when a Bearer token is sent.",
		Middlewares: optionalAuth(auth),
	}, func(ctx context.Context, _ *struct{}) (*output[[]listBody], error) {
		user, _ := UserFromContext(ctx)
		views, err := lists.Library(ctx, user.ID)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		body := make([]listBody, len(views))
		for i, v := range views {
			goals, err := goalBodies(ctx, tricks, v.Goals)
			if err != nil {
				return nil, err
			}
			body[i] = toListBody(v, user.ID, goals)
		}
		return respond(body), nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "discover-lists",
		Method:      http.MethodGet,
		Path:        "/lists/discover",
		Summary:     "Search the public lists",
		Description: "Searches public juggling trick lists by name, sorted by popularity or recency.",
		Middlewares: optionalAuth(auth),
		Extensions:  mcpExposed,
	}, func(ctx context.Context, input *struct {
		Search string `query:"q" maxLength:"100" example:"cascade" doc:"Case-insensitive search query matching list names"`
		Owner  string `query:"owner" maxLength:"20" doc:"Only this user's public lists (a username), as their profile shows them"`
		Sort   string `query:"sort" enum:"popular,recent" default:"popular" doc:"popular: most followers plus forks first; recent: newest first"`
		Limit  int32  `query:"limit" minimum:"1" maximum:"100" default:"12"`
		Offset int32  `query:"offset" minimum:"0" default:"0"`
	}) (*output[discoverBody], error) {
		user, _ := UserFromContext(ctx)
		views, total, err := lists.Discover(ctx, user.ID, service.DiscoverParams{
			Search: input.Search,
			Owner:  input.Owner,
			Sort:   service.DiscoverSort(input.Sort),
			Limit:  input.Limit,
			Offset: input.Offset,
		})
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		// Someone else's list: its goals wait for its own page.
		return respond(discoverBody{
			Lists: mapAll(views, func(v service.ListView) listBody { return toListBody(v, user.ID, []goalBody{}) }),
			Total: total,
		}), nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "follow-list",
		Method:      http.MethodPut,
		Path:        "/lists/{id}/follow",
		Summary:     "Follow a public list",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*output[listBody], error) {
		user := currentUser(ctx)
		return respondList(ctx, user.ID, input.ID.UUID(), lists.Follow(ctx, user.ID, input.ID.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID: "unfollow-list",
		Method:      http.MethodDelete,
		Path:        "/lists/{id}/follow",
		Summary:     "Stop following a list",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*struct{}, error) {
		return done(lists.Unfollow(ctx, currentUser(ctx).ID, input.ID.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID:   "fork-list",
		Method:        http.MethodPost,
		Path:          "/lists/{id}/fork",
		Summary:       "Copy a list into the user's own",
		DefaultStatus: http.StatusCreated,
		Middlewares:   requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			ID NewID `json:"id" doc:"Client-generated UUIDv7 for the copy"`
		}
	}) (*output[listBody], error) {
		user := currentUser(ctx)
		fork, err := lists.Fork(ctx, user.ID, input.ID.UUID(), input.Body.ID.UUID())
		return respondList(ctx, user.ID, fork.ID, err)
	})

	huma.Register(api, huma.Operation{
		OperationID:   "create-list",
		Method:        http.MethodPost,
		Path:          "/lists",
		Summary:       "Create a list",
		DefaultStatus: http.StatusCreated,
		Middlewares:   requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		Body struct {
			ID          NewID   `json:"id"`
			Name        string  `json:"name" minLength:"1"`
			Description *string `json:"description,omitempty"`
			Icon        *string `json:"icon,omitempty"`
			Visibility  string  `json:"visibility" enum:"private,shared,public" default:"private"`
		}
	}) (*output[listBody], error) {
		user := currentUser(ctx)
		list, err := lists.Create(ctx, user.ID, input.Body.ID.UUID(), service.ListFields{
			Name:        input.Body.Name,
			Description: input.Body.Description,
			Icon:        input.Body.Icon,
			Visibility:  dbgen.ListVisibility(input.Body.Visibility),
		})
		return respondList(ctx, user.ID, list.ID, err)
	})

	huma.Register(api, huma.Operation{
		OperationID: "get-list",
		Method:      http.MethodGet,
		Path:        "/lists/{id}",
		Summary:     "Get a list",
		Description: "Returns metadata for a public, shared, built-in, or user-owned trick list by UUID.",
		Middlewares: optionalAuth(auth),
		Extensions:  mcpExposed,
	}, func(ctx context.Context, input *idPath) (*output[listBody], error) {
		user, _ := UserFromContext(ctx)
		return respondList(ctx, user.ID, input.ID.UUID(), nil)
	})

	huma.Register(api, huma.Operation{
		OperationID: "update-list",
		Method:      http.MethodPatch,
		Path:        "/lists/{id}",
		Summary:     "Change a list's details",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			Name        *string `json:"name,omitempty" minLength:"1"`
			Description *string `json:"description,omitempty" doc:"Empty clears it"`
			Icon        *string `json:"icon,omitempty" doc:"Empty clears it"`
			Visibility  *string `json:"visibility,omitempty" enum:"private,shared,public"`
		}
	}) (*output[listBody], error) {
		user := currentUser(ctx)
		patch := service.ListPatch{Name: input.Body.Name, Description: input.Body.Description, Icon: input.Body.Icon}
		if input.Body.Visibility != nil {
			v := dbgen.ListVisibility(*input.Body.Visibility)
			patch.Visibility = &v
		}
		_, err := lists.Update(ctx, user.ID, input.ID.UUID(), patch)
		return respondList(ctx, user.ID, input.ID.UUID(), err)
	})

	huma.Register(api, huma.Operation{
		OperationID: "delete-list",
		Method:      http.MethodDelete,
		Path:        "/lists/{id}",
		Summary:     "Delete a list",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*struct{}, error) {
		return done(lists.Delete(ctx, currentUser(ctx).ID, input.ID.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID: "list-list-items",
		Method:      http.MethodGet,
		Path:        "/lists/{id}/items",
		Summary:     "List a list's items in order",
		Description: "Returns the tricks contained in a public, shared, built-in, or user-owned list in their display order.",
		Middlewares: optionalAuth(auth),
		Extensions:  mcpExposed,
	}, func(ctx context.Context, input *idPath) (*output[[]listEntryBody], error) {
		user, _ := UserFromContext(ctx)
		entries, err := lists.Entries(ctx, user.ID, input.ID.UUID())
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		body := make([]listEntryBody, len(entries))
		for i, e := range entries {
			goals, err := goalBodies(ctx, tricks, e.Goals)
			if err != nil {
				return nil, err
			}
			body[i] = listEntryBody{Position: e.Position, Trick: toTrickBody(e.Trick, user.ID), Goals: goals}
		}
		return respond(body), nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "add-list-item",
		Method:      http.MethodPut,
		Path:        "/lists/{id}/items/{trickId}",
		Summary:     "Put a trick on a list",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *listItemPath) (*struct{}, error) {
		return done(lists.AddTrick(ctx, currentUser(ctx).ID, input.ID.UUID(), input.TrickID.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID: "add-list-siteswaps",
		Method:      http.MethodPost,
		Path:        "/lists/{id}/siteswaps",
		Summary:     "Append patterns to a list",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *addSiteswapsInput) (*output[addSiteswapsBody], error) {
		owner, id, notations := currentUser(ctx).ID, input.ID.UUID(), input.Body.Notations
		var added int
		var reused []service.ReusedTrick
		var err error
		if nl := input.Body.NewList; nl != nil {
			added, reused, err = lists.CreateWithSiteswaps(ctx, owner, id, service.ListFields{
				Name:        nl.Name,
				Description: nl.Description,
				Icon:        nl.Icon,
				Visibility:  dbgen.ListVisibility(nl.Visibility),
			}, notations)
		} else {
			added, reused, err = lists.AddSiteswaps(ctx, owner, id, notations)
		}
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return respond(addSiteswapsBody{Added: added, Reused: mapAll(reused, func(r service.ReusedTrick) reusedTrickBody {
			return reusedTrickBody{Siteswap: r.Siteswap, TrickID: ID(r.Trick.ID), Name: r.Trick.Name.String}
		})}), nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "remove-list-item",
		Method:      http.MethodDelete,
		Path:        "/lists/{id}/items/{trickId}",
		Summary:     "Take a trick off a list",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *listItemPath) (*struct{}, error) {
		return done(lists.RemoveTrick(ctx, currentUser(ctx).ID, input.ID.UUID(), input.TrickID.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID: "move-list-item",
		Method:      http.MethodPost,
		Path:        "/lists/{id}/items/{trickId}/move",
		Summary:     "Move an item between two others",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		// Not the embedded listItemPath: huma skips the parameters of an
		// embedded struct whose type is unexported.
		ID      ID `path:"id"`
		TrickID ID `path:"trickId"`
		Body    struct {
			After  *string `json:"after,omitempty" doc:"Position of the item it should follow; omit to move to the start"`
			Before *string `json:"before,omitempty" doc:"Position of the item it should precede; omit to move to the end"`
		}
	}) (*output[positionBody], error) {
		position, err := lists.Move(ctx, currentUser(ctx).ID, input.ID.UUID(), input.TrickID.UUID(), input.Body.After, input.Body.Before)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return respond(positionBody{Position: position}), nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "add-list-goal",
		Method:      http.MethodPut,
		Path:        "/lists/{id}/goals/{goalId}",
		Summary:     "Put a goal on a list",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *listGoalPath) (*output[listBody], error) {
		user := currentUser(ctx)
		return respondList(ctx, user.ID, input.ID.UUID(), lists.AddGoal(ctx, user.ID, input.ID.UUID(), input.GoalID.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID: "remove-list-goal",
		Method:      http.MethodDelete,
		Path:        "/lists/{id}/goals/{goalId}",
		Summary:     "Take a goal off a list",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *listGoalPath) (*output[listBody], error) {
		user := currentUser(ctx)
		return respondList(ctx, user.ID, input.ID.UUID(), lists.RemoveGoal(ctx, user.ID, input.ID.UUID(), input.GoalID.UUID()))
	})
}
