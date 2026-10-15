package web

import (
	"context"
	"errors"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5/pgtype"
)

type listBody struct {
	ID          string  `json:"id"`
	Name        string  `json:"name"`
	Description *string `json:"description"`
	Icon        *string `json:"icon" doc:"A Phosphor icon name, or a single emoji shown as it is"`
	Visibility  string  `json:"visibility" enum:"private,shared,public" doc:"shared: anyone with the link can read it, but it is listed nowhere"`
	Owned       bool    `json:"owned" doc:"Whether the current user owns, and so can edit, this list"`
	Owner       string  `json:"owner" doc:"The owner's username"`
	BuiltIn     bool    `json:"builtIn" doc:"One of the app's built-in lists"`
	ItemCount   int64   `json:"itemCount"`
	Following   bool    `json:"following" doc:"Whether the current user follows this list"`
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
	CreatedAt          string  `json:"createdAt"`
	UpdatedAt          string  `json:"updatedAt"`
}

type listRefBody struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

func toListBody(l service.ListView, viewer pgtype.UUID, goals []goalBody) listBody {
	return listBody{
		ID:                 pgUUID(l.ID),
		Name:               l.Name,
		Description:        pgText(l.Description),
		Icon:               pgText(l.Icon),
		Visibility:         string(l.Visibility),
		Owned:              l.UserID == viewer,
		Owner:              l.OwnerName,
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
		CreatedAt:          pgTime(l.CreatedAt),
		UpdatedAt:          pgTime(l.UpdatedAt),
	}
}

func forkedFrom(l service.ListView) *listRefBody {
	if !l.ForkedFromID.Valid || l.ForkedFromName == "" {
		return nil
	}
	return &listRefBody{ID: pgUUID(l.ForkedFromID), Name: l.ForkedFromName}
}

type discoverBody struct {
	Lists []listBody `json:"lists" nullable:"false"`
	Total int64      `json:"total" doc:"How many lists match, across all pages"`
}

type addSiteswapsBody struct {
	Added  int               `json:"added" doc:"How many tricks were appended; patterns already on the list are skipped"`
	Reused []reusedTrickBody `json:"reused" nullable:"false" doc:"Appended patterns that went in as one of the user's named tricks for that siteswap"`
}

type reusedTrickBody struct {
	Siteswap string `json:"siteswap"`
	TrickID  string `json:"trickId"`
	Name     string `json:"name"`
}

type listEntryBody struct {
	Position string     `json:"position" doc:"Opaque sort key; send a neighbour's key back to move an item next to it"`
	Trick    trickBody  `json:"trick"`
	Goals    []goalBody `json:"goals" nullable:"false" doc:"The goals the list sets on this trick, oldest first"`
}

func registerListRoutes(api huma.API, deps Deps, auth *service.AuthService) {
	lists := service.NewListService(deps.Queries, deps.DB)
	tricks := service.NewTrickService(deps.Queries, deps.DB)

	// respond renders a list for the current user, re-reading it so the
	// item count, goals and built-in flag are current.
	respond := func(ctx context.Context, user dbgen.User, id pgtype.UUID) (*struct{ Body listBody }, error) {
		view, err := lists.GetReadable(ctx, user.ID, id)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		goals, err := goalBodies(ctx, tricks, view.Goals)
		if err != nil {
			return nil, err
		}
		return &struct{ Body listBody }{Body: toListBody(view, user.ID, goals)}, nil
	}

	// The user's library: own, followed, and built-in lists.
	huma.Get(api, "/lists", func(ctx context.Context, _ *struct{}) (*struct{ Body []listBody }, error) {
		user, _ := UserFromContext(ctx)
		views, err := lists.Library(ctx, user.ID)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to list lists", err)
		}
		body := make([]listBody, len(views))
		for i, v := range views {
			goals, err := goalBodies(ctx, tricks, v.Goals)
			if err != nil {
				return nil, err
			}
			body[i] = toListBody(v, user.ID, goals)
		}
		return &struct{ Body []listBody }{Body: body}, nil
	}, optionalAuth(auth))

	huma.Get(api, "/lists/discover", func(ctx context.Context, input *struct {
		Search string `query:"q" maxLength:"100" doc:"Matches list names, case-insensitively"`
		Sort   string `query:"sort" enum:"popular,recent" default:"popular" doc:"popular: most followers plus forks first; recent: newest first"`
		Limit  int32  `query:"limit" minimum:"1" maximum:"100" default:"12"`
		Offset int32  `query:"offset" minimum:"0" default:"0"`
	}) (*struct{ Body discoverBody }, error) {
		user, _ := UserFromContext(ctx)
		views, total, err := lists.Discover(ctx, user.ID, service.DiscoverParams{
			Search: input.Search,
			Sort:   service.DiscoverSort(input.Sort),
			Limit:  input.Limit,
			Offset: input.Offset,
		})
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to list public lists", err)
		}
		body := discoverBody{Lists: make([]listBody, len(views)), Total: total}
		for i, v := range views {
			// Someone else's list: its goals wait for its own page.
			body.Lists[i] = toListBody(v, user.ID, []goalBody{})
		}
		return &struct{ Body discoverBody }{Body: body}, nil
	}, optionalAuth(auth))

	huma.Put(api, "/lists/{id}/follow", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{ Body listBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if err := lists.Follow(ctx, user.ID, id); err != nil {
			if errors.Is(err, service.ErrOwnList) || errors.Is(err, service.ErrListNotPublic) {
				return nil, huma.Error422UnprocessableEntity(err.Error())
			}
			return nil, serviceErrStatus(err)
		}
		return respond(ctx, user, id)
	}, requireAuth(api, auth))

	huma.Delete(api, "/lists/{id}/follow", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{}, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if err := lists.Unfollow(ctx, user.ID, id); err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{}{}, nil
	}, requireAuth(api, auth))

	huma.Post(api, "/lists/{id}/fork", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			ID string `json:"id" doc:"Client-generated UUIDv7 for the copy"`
		}
	}) (*struct{ Body listBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		newID, err := parseNewUUID(input.Body.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		fork, err := lists.Fork(ctx, user.ID, id, newID)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return respond(ctx, user, fork.ID)
	}, requireAuth(api, auth))

	huma.Post(api, "/lists", func(ctx context.Context, input *struct {
		Body struct {
			ID          string  `json:"id" doc:"Client-generated UUIDv7"`
			Name        string  `json:"name" minLength:"1"`
			Description *string `json:"description,omitempty"`
			Icon        *string `json:"icon,omitempty"`
			Visibility  string  `json:"visibility" enum:"private,shared,public" default:"private"`
		}
	}) (*struct{ Body listBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseNewUUID(input.Body.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		list, err := lists.Create(ctx, user.ID, id, service.ListFields{
			Name:        input.Body.Name,
			Description: input.Body.Description,
			Icon:        input.Body.Icon,
			Visibility:  dbgen.ListVisibility(input.Body.Visibility),
		})
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return respond(ctx, user, list.ID)
	}, requireAuth(api, auth))

	huma.Get(api, "/lists/{id}", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{ Body listBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		return respond(ctx, user, id)
	}, optionalAuth(auth))

	huma.Patch(api, "/lists/{id}", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			Name        *string `json:"name,omitempty" minLength:"1"`
			Description *string `json:"description,omitempty" doc:"Empty clears it"`
			Icon        *string `json:"icon,omitempty" doc:"Empty clears it"`
			Visibility  *string `json:"visibility,omitempty" enum:"private,shared,public"`
		}
	}) (*struct{ Body listBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		patch := service.ListPatch{Name: input.Body.Name, Description: input.Body.Description, Icon: input.Body.Icon}
		if input.Body.Visibility != nil {
			v := dbgen.ListVisibility(*input.Body.Visibility)
			patch.Visibility = &v
		}
		if _, err := lists.Update(ctx, user.ID, id, patch); err != nil {
			return nil, serviceErrStatus(err)
		}
		return respond(ctx, user, id)
	}, requireAuth(api, auth))

	huma.Delete(api, "/lists/{id}", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{}, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if err := lists.Delete(ctx, user.ID, id); err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{}{}, nil
	}, requireAuth(api, auth))

	huma.Get(api, "/lists/{id}/items", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{ Body []listEntryBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		entries, err := lists.Entries(ctx, user.ID, id)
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
		return &struct{ Body []listEntryBody }{Body: body}, nil
	}, optionalAuth(auth))

	huma.Put(api, "/lists/{id}/items/{trickId}", func(ctx context.Context, input *struct {
		ID      string `path:"id"`
		TrickID string `path:"trickId"`
	}) (*struct{}, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		trickID, err := parseUUID(input.TrickID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if err := lists.AddTrick(ctx, user.ID, id, trickID); err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{}{}, nil
	}, requireAuth(api, auth))

	huma.Post(api, "/lists/{id}/siteswaps", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			Notations []string `json:"notations" minItems:"1" maxItems:"2000" doc:"Patterns to append, in order"`
		}
	}) (*struct{ Body addSiteswapsBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		added, reused, err := lists.AddSiteswaps(ctx, user.ID, id, input.Body.Notations)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		body := addSiteswapsBody{Added: added, Reused: make([]reusedTrickBody, len(reused))}
		for i, r := range reused {
			body.Reused[i] = reusedTrickBody{Siteswap: r.Siteswap, TrickID: pgUUID(r.Trick.ID), Name: r.Trick.Name.String}
		}
		return &struct{ Body addSiteswapsBody }{Body: body}, nil
	}, requireAuth(api, auth))

	huma.Delete(api, "/lists/{id}/items/{trickId}", func(ctx context.Context, input *struct {
		ID      string `path:"id"`
		TrickID string `path:"trickId"`
	}) (*struct{}, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		trickID, err := parseUUID(input.TrickID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if err := lists.RemoveTrick(ctx, user.ID, id, trickID); err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{}{}, nil
	}, requireAuth(api, auth))

	huma.Post(api, "/lists/{id}/items/{trickId}/move", func(ctx context.Context, input *struct {
		ID      string `path:"id"`
		TrickID string `path:"trickId"`
		Body    struct {
			After  *string `json:"after,omitempty" doc:"Position of the item it should follow; omit to move to the start"`
			Before *string `json:"before,omitempty" doc:"Position of the item it should precede; omit to move to the end"`
		}
	}) (*struct {
		Body struct {
			Position string `json:"position"`
		}
	}, error,
	) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		trickID, err := parseUUID(input.TrickID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		position, err := lists.Move(ctx, user.ID, id, trickID, input.Body.After, input.Body.Before)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		resp := &struct {
			Body struct {
				Position string `json:"position"`
			}
		}{}
		resp.Body.Position = position
		return resp, nil
	}, requireAuth(api, auth))

	type listGoalPath struct {
		ID     string `path:"id"`
		GoalID string `path:"goalId"`
	}
	parseListGoalPath := func(in *listGoalPath) (pgtype.UUID, pgtype.UUID, error) {
		id, err := parseUUID(in.ID)
		if err != nil {
			return id, id, huma.Error422UnprocessableEntity(err.Error())
		}
		goalID, err := parseUUID(in.GoalID)
		if err != nil {
			return id, goalID, huma.Error422UnprocessableEntity(err.Error())
		}
		return id, goalID, nil
	}

	huma.Put(api, "/lists/{id}/goals/{goalId}", func(ctx context.Context, input *listGoalPath) (*struct{ Body listBody }, error) {
		user, _ := UserFromContext(ctx)
		id, goalID, err := parseListGoalPath(input)
		if err != nil {
			return nil, err
		}
		if err := lists.AddGoal(ctx, user.ID, id, goalID); err != nil {
			return nil, serviceErrStatus(err)
		}
		return respond(ctx, user, id)
	}, requireAuth(api, auth))

	huma.Delete(api, "/lists/{id}/goals/{goalId}", func(ctx context.Context, input *listGoalPath) (*struct{ Body listBody }, error) {
		user, _ := UserFromContext(ctx)
		id, goalID, err := parseListGoalPath(input)
		if err != nil {
			return nil, err
		}
		if err := lists.RemoveGoal(ctx, user.ID, id, goalID); err != nil {
			return nil, serviceErrStatus(err)
		}
		return respond(ctx, user, id)
	}, requireAuth(api, auth))
}
