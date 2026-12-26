package web

import (
	"context"
	"net/http"
	"time"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/gottschali/go-juggle/pkg/siteswap"
	"github.com/jackc/pgx/v5/pgtype"
)

type listBody struct {
	HeaderImageURL string  `json:"headerImageUrl,omitempty"`
	ID             ID      `json:"id"`
	Name           string  `json:"name"`
	Description    *string `json:"description"`
	Icon           *string `json:"icon" doc:"A Phosphor icon name, or a single emoji shown as it is"`
	Visibility     string  `json:"visibility" enum:"private,shared,public" doc:"shared: anyone with the link can read it, but it is listed nowhere"`
	Prop           *string `json:"prop,omitempty" enum:"balls,clubs,rings,diabolo,poi,hoop,bounce,plates,other" doc:"The prop the list is for: a trick on it that is done with anything is shown with this one"`
	Mode           string  `json:"mode" enum:"sequence,pathway" doc:"sequence: the order is the path; pathway: the order is only for display, and the edges say what comes after what"`
	Owned          bool    `json:"owned" doc:"Whether the current user owns, and so can edit, this list"`
	Owner          string  `json:"owner" doc:"The owner's username"`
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
	// The owner's goals and progress on private and link-shared lists.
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
	var header string
	if l.HeaderMediaID.Valid {
		header = mediaURL(l.HeaderMediaID)
	}
	return listBody{
		HeaderImageURL:     header,
		ID:                 ID(l.ID),
		Name:               l.Name,
		Description:        pgText(l.Description),
		Icon:               pgText(l.Icon),
		Visibility:         string(l.Visibility),
		Prop:               propKindOptional(l.Prop),
		Mode:               string(l.Mode),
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
	Added  int               `json:"added" doc:"How many tricks were appended (in a dry run, would be); patterns already on the list are skipped"`
	Reused []reusedTrickBody `json:"reused" nullable:"false" doc:"Appended patterns that reused a named trick for that siteswap"`
	Lines  []patternLineBody `json:"lines,omitempty" nullable:"false" doc:"For a request with patterns: what was done (in a dry run, would be done) with each, in order"`
}

// patternBody is a pattern to put on a list, with an optional name.
type patternBody struct {
	Notation string `json:"notation" minLength:"1" example:"441"`
	Name     string `json:"name,omitempty" doc:"The trick's optional name. A unique community match for the pattern and name takes precedence over the user's tricks. Names match ignoring case"`
}

type patternLineBody struct {
	Notation  string `json:"notation"`
	Name      string `json:"name,omitempty"`
	Outcome   string `json:"outcome" enum:"reused,renamed,renamedOnList,created,onList,repeated,invalid,nameTaken" doc:"reused: an existing personal or community trick goes on the list; renamed: their unnamed trick for the pattern is given the name and goes on the list; renamedOnList: their unnamed trick already has a list item and is given the name; created: a new trick goes on the list; onList: the trick was on the list already; repeated: an earlier line put the trick on the list; invalid: the notation is not a siteswap; nameTaken: another of the user's tricks has the name"`
	TrickID   *ID    `json:"trickId,omitempty" doc:"The trick the line comes to; absent for an invalid line and when the trick would be created by this dry run"`
	TrickName string `json:"trickName,omitempty" doc:"That trick's name, after a rename; for nameTaken, the trick that has the name"`
	Community bool   `json:"community,omitempty" doc:"Whether the resolved trick is public"`
	Error     string `json:"error,omitempty" doc:"Why an invalid or nameTaken line is skipped"`
}

type addSiteswapsInput struct {
	ID   ID `path:"id"`
	Body struct {
		Notations []string      `json:"notations,omitempty" minItems:"1" maxItems:"2000" doc:"Patterns to append, in order. All or nothing: a notation that is not a siteswap fails the request. Give this or patterns"`
		Patterns  []patternBody `json:"patterns,omitempty" minItems:"1" maxItems:"2000" doc:"Patterns to append, in order, each with an optional name. A line that can't go in is reported in lines and skipped; the rest go in. Give this or notations"`
		DryRun    bool          `json:"dryRun,omitempty" doc:"With patterns: change nothing, and answer with what the request would do"`
		NewList   *struct {
			Name        string  `json:"name" minLength:"1"`
			Description *string `json:"description,omitempty"`
			Icon        *string `json:"icon,omitempty"`
			Visibility  string  `json:"visibility" enum:"private,shared,public"`
			Prop        *string `json:"prop,omitempty" enum:"balls,clubs,rings,diabolo,poi,hoop,bounce,plates,other"`
		} `json:"newList,omitempty" doc:"Create the list, under the path's id, and append the notations to it in one go: if a pattern fails, no list is created"`
	}
}

// Resolve checks that the request gives notations or patterns, and that
// the id of a list the request creates is one the client minted (see
// NewID).
func (in *addSiteswapsInput) Resolve(ctx huma.Context) []error {
	b := in.Body
	switch {
	case b.Notations == nil && b.Patterns == nil:
		return []error{&huma.ErrorDetail{Location: "body.notations", Message: "give notations or patterns"}}
	case b.Notations != nil && b.Patterns != nil:
		return []error{&huma.ErrorDetail{Location: "body.patterns", Message: "give notations or patterns, not both"}}
	case b.Patterns != nil && b.NewList != nil:
		return []error{&huma.ErrorDetail{Location: "body.newList", Message: "a new list takes notations, not patterns"}}
	case b.DryRun && b.Patterns == nil:
		return []error{&huma.ErrorDetail{Location: "body.dryRun", Message: "a dry run takes patterns"}}
	}
	if b.NewList == nil {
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
	ID               ID         `json:"id" doc:"The item's id, which the item routes take"`
	Kind             string     `json:"kind" enum:"trick,note" doc:"trick: a trick on the list; note: text between the tricks"`
	Position         string     `json:"position" doc:"Opaque sort key; send a neighbour's key back to move an item next to it"`
	Note             string     `json:"note,omitempty" doc:"A note item's text, or what the list says about its trick"`
	CreatedAt        time.Time  `json:"createdAt" doc:"When the item was put on the list"`
	LastPracticedAt  *time.Time `json:"lastPracticedAt,omitempty" doc:"When the viewer last practiced this trick"`
	PassingInterface string     `json:"passingInterface,omitempty" doc:"The trick's four-handed passing interface in its least rotation, when its siteswap has one"`
	Trick            *trickBody `json:"trick,omitempty" doc:"A trick item's trick; absent for a note"`
	Goals            []goalBody `json:"goals" nullable:"false" doc:"The goals the list sets on this trick, oldest first"`
}

type listEdgeBody struct {
	From ID `json:"from" doc:"The item that comes first"`
	To   ID `json:"to" doc:"The item that comes after it"`
}

type pathwayBody struct {
	Edges       []listEdgeBody `json:"edges" nullable:"false" doc:"What comes after what, between the list's items"`
	Ticked      []ID           `json:"ticked" nullable:"false" doc:"The items the current user ticked \"I can do this\""`
	Suggestions []listEdgeBody `json:"suggestions" nullable:"false" doc:"For the list's owner: edges the tricks' prerequisites imply that the list does not have. Never added on their own"`
}

func toEdgeBody(e service.ListEdge) listEdgeBody { return listEdgeBody{From: ID(e.From), To: ID(e.To)} }

// positionBody is where a moved item now sorts.
type positionBody struct {
	Position string `json:"position"`
}

// listItemPath names an item of a list by its trick.
// listTrickPath is a trick's membership of a list, for Save to list.
type listTrickPath struct {
	ID      ID `path:"id"`
	TrickID ID `path:"trickId"`
}

// listItemPath is one item of a list.
type listItemPath struct {
	ID     ID `path:"id"`
	ItemID ID `path:"itemId"`
}

// listEdgePath is one edge of a list, named by its two items.
type listEdgePath struct {
	ID   ID `path:"id"`
	From ID `path:"from"`
	To   ID `path:"to"`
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
	AddItem(ctx context.Context, owner, listID pgtype.UUID, item service.NewListItem) (service.ListEntry, error)
	SetNote(ctx context.Context, owner, listID, itemID pgtype.UUID, note string) error
	RemoveItem(ctx context.Context, owner, listID, itemID pgtype.UUID) error
	AddSiteswaps(ctx context.Context, owner, listID pgtype.UUID, notations []string) (int, []service.ReusedTrick, error)
	CreateWithSiteswaps(ctx context.Context, owner, id pgtype.UUID, f service.ListFields, notations []string) (int, []service.ReusedTrick, error)
	AddPatterns(ctx context.Context, owner, listID pgtype.UUID, lines []service.PatternLine, dryRun bool) ([]service.PatternResult, error)
	RemoveTrick(ctx context.Context, owner, listID, trickID pgtype.UUID) error
	Move(ctx context.Context, owner, listID, itemID pgtype.UUID, after, before *string) (string, error)
	SetOrder(ctx context.Context, owner, listID pgtype.UUID, expectedIDs, itemIDs []pgtype.UUID) error
	Pathway(ctx context.Context, user, listID pgtype.UUID) (service.Pathway, error)
	AddEdge(ctx context.Context, owner, listID, from, to pgtype.UUID) error
	RemoveEdge(ctx context.Context, owner, listID, from, to pgtype.UUID) error
	SetMode(ctx context.Context, owner, listID pgtype.UUID, mode dbgen.ListMode) (dbgen.TrickList, error)
	Tick(ctx context.Context, user, listID, itemID pgtype.UUID, ticked bool) error
	RemoveGoal(ctx context.Context, owner, listID, goalID pgtype.UUID) error
}

// toListEntryBody is an entry as the API sends it, with its goals' bodies.
func toListEntryBody(e service.ListEntry, user pgtype.UUID, goals []goalBody) listEntryBody {
	body := listEntryBody{
		ID: ID(e.ID), Kind: string(e.Kind), Position: e.Position, Note: e.Note, CreatedAt: e.CreatedAt,
		Goals: goals,
	}
	if e.LastPracticedAt.Valid {
		body.LastPracticedAt = &e.LastPracticedAt.Time
	}
	if e.Trick.ID.Valid {
		trick := toTrickBody(e.Trick, user)
		body.Trick = &trick
		if e.Trick.Siteswap != "" {
			if pattern, err := siteswap.NewVanilla(e.Trick.Siteswap); err == nil {
				if iface, err := pattern.PassingInterface(); err == nil {
					body.PassingInterface = iface.Normalize().String()
				}
			}
		}
	}
	if body.Goals == nil {
		body.Goals = []goalBody{}
	}
	return body
}

func toReusedTrickBody(r service.ReusedTrick) reusedTrickBody {
	return reusedTrickBody{Siteswap: r.Siteswap, TrickID: ID(r.Trick.ID), Name: r.Trick.Name.String}
}

// addPatterns answers a request to append patterns with names: what was
// done, or a dry run would do, with each line.
func addPatterns(
	ctx context.Context, lists listService, owner, listID pgtype.UUID, patterns []patternBody, dryRun bool,
) (*output[addSiteswapsBody], error) {
	lines := mapAll(patterns, func(p patternBody) service.PatternLine {
		return service.PatternLine{Notation: p.Notation, Name: p.Name}
	})
	results, err := lists.AddPatterns(ctx, owner, listID, lines, dryRun)
	if err != nil {
		return nil, serviceErrStatus(err)
	}
	added, reused := service.AddedAndReused(results)
	body := addSiteswapsBody{Added: added, Reused: mapAll(reused, toReusedTrickBody), Lines: make([]patternLineBody, len(results))}
	for i, r := range results {
		line := patternLineBody{
			Notation: r.Line.Notation, Name: r.Line.Name, Outcome: string(r.Outcome),
			TrickName: r.Trick.Name.String, Community: r.Trick.Visibility == dbgen.TrickVisibilityPublic,
		}
		if r.Trick.ID.Valid {
			id := ID(r.Trick.ID)
			line.TrickID = &id
		}
		if r.Err != nil {
			line.Error = r.Err.Error()
		}
		body.Lines[i] = line
	}
	return respond(body), nil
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
			Prop        *string `json:"prop,omitempty" enum:"balls,clubs,rings,diabolo,poi,hoop,bounce,plates,other" doc:"The prop the list is for; left out for any"`
		}
	}) (*output[listBody], error) {
		user := currentUser(ctx)
		list, err := lists.Create(ctx, user.ID, input.Body.ID.UUID(), service.ListFields{
			Name:        input.Body.Name,
			Description: input.Body.Description,
			Icon:        input.Body.Icon,
			Visibility:  dbgen.ListVisibility(input.Body.Visibility),
			Prop:        (*dbgen.PropKind)(input.Body.Prop),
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
			Name           *string `json:"name,omitempty" minLength:"1"`
			Description    *string `json:"description,omitempty" doc:"Empty clears it"`
			Icon           *string `json:"icon,omitempty" doc:"Empty clears it"`
			Visibility     *string `json:"visibility,omitempty" enum:"private,shared,public"`
			Prop           *string `json:"prop,omitempty" enum:",balls,clubs,rings,diabolo,poi,hoop,bounce,plates,other" doc:"Empty clears it"`
			HeaderImageURL *string `json:"headerImageUrl,omitempty" doc:"Upload URL. Empty removes the header image"`
		}
	}) (*output[listBody], error) {
		user := currentUser(ctx)
		patch := service.ListPatch{Name: input.Body.Name, Description: input.Body.Description, Icon: input.Body.Icon, Prop: (*dbgen.PropKind)(input.Body.Prop)}
		if input.Body.Visibility != nil {
			v := dbgen.ListVisibility(*input.Body.Visibility)
			patch.Visibility = &v
		}
		if input.Body.HeaderImageURL != nil {
			var imageID pgtype.UUID
			if *input.Body.HeaderImageURL != "" {
				var ok bool
				imageID, ok = mediaURLID(*input.Body.HeaderImageURL)
				if !ok {
					return nil, serviceErrStatus(service.ErrInvalidListHeader)
				}
			}
			patch.HeaderMediaID = &imageID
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
			body[i] = toListEntryBody(e, user.ID, goals)
		}
		return respond(body), nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "add-list-trick",
		Method:      http.MethodPut,
		Path:        "/lists/{id}/tricks/{trickId}",
		Summary:     "Put a trick on a list",
		Description: "Appends the trick unless it is on the list already (Save to list). The list page adds items, tricks or notes, with add-list-item.",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *listTrickPath) (*struct{}, error) {
		return done(lists.AddTrick(ctx, currentUser(ctx).ID, input.ID.UUID(), input.TrickID.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID: "add-list-item",
		Method:      http.MethodPost,
		Path:        "/lists/{id}/items",
		Summary:     "Append a trick or a note to a list",
		Description: "With trickId, the trick (with an optional note on it); a trick on the list already comes back as its item, where it is. Without, a note, whose text is required.",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			ID      NewID  `json:"id" doc:"Client-generated UUIDv7 for the item"`
			TrickID *ID    `json:"trickId,omitempty" doc:"The trick to put on the list; omit for a note"`
			Note    string `json:"note,omitempty" maxLength:"2000" doc:"A note's text, or a note on the trick"`
		}
	}) (*output[listEntryBody], error) {
		user := currentUser(ctx)
		item := service.NewListItem{ID: input.Body.ID.UUID(), Note: input.Body.Note}
		if input.Body.TrickID != nil {
			item.TrickID = input.Body.TrickID.UUID()
		}
		entry, err := lists.AddItem(ctx, user.ID, input.ID.UUID(), item)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return respond(toListEntryBody(entry, user.ID, nil)), nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "set-list-item-note",
		Method:      http.MethodPut,
		Path:        "/lists/{id}/items/{itemId}/note",
		Summary:     "Change an item's note",
		Description: "A note item's text, which can't be empty, or the note on a trick item, which empty text clears.",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID     ID `path:"id"`
		ItemID ID `path:"itemId"`
		Body   struct {
			Note string `json:"note" maxLength:"2000"`
		}
	}) (*struct{}, error) {
		return done(lists.SetNote(ctx, currentUser(ctx).ID, input.ID.UUID(), input.ItemID.UUID(), input.Body.Note))
	})

	huma.Register(api, huma.Operation{
		OperationID: "add-list-siteswaps",
		Method:      http.MethodPost,
		Path:        "/lists/{id}/siteswaps",
		Summary:     "Append patterns to a list",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *addSiteswapsInput) (*output[addSiteswapsBody], error) {
		owner, id, notations := currentUser(ctx).ID, input.ID.UUID(), input.Body.Notations
		if input.Body.Patterns != nil {
			return addPatterns(ctx, lists, owner, id, input.Body.Patterns, input.Body.DryRun)
		}
		var added int
		var reused []service.ReusedTrick
		var err error
		if nl := input.Body.NewList; nl != nil {
			added, reused, err = lists.CreateWithSiteswaps(ctx, owner, id, service.ListFields{
				Name:        nl.Name,
				Description: nl.Description,
				Icon:        nl.Icon,
				Visibility:  dbgen.ListVisibility(nl.Visibility),
				Prop:        (*dbgen.PropKind)(nl.Prop),
			}, notations)
		} else {
			added, reused, err = lists.AddSiteswaps(ctx, owner, id, notations)
		}
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return respond(addSiteswapsBody{Added: added, Reused: mapAll(reused, toReusedTrickBody)}), nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "remove-list-trick",
		Method:      http.MethodDelete,
		Path:        "/lists/{id}/tricks/{trickId}",
		Summary:     "Take a trick off a list",
		Description: "Whatever its item (Save to list). The list page removes items with remove-list-item.",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *listTrickPath) (*struct{}, error) {
		return done(lists.RemoveTrick(ctx, currentUser(ctx).ID, input.ID.UUID(), input.TrickID.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID: "remove-list-item",
		Method:      http.MethodDelete,
		Path:        "/lists/{id}/items/{itemId}",
		Summary:     "Take an item, a trick or a note, off a list",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *listItemPath) (*struct{}, error) {
		return done(lists.RemoveItem(ctx, currentUser(ctx).ID, input.ID.UUID(), input.ItemID.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID: "move-list-item",
		Method:      http.MethodPost,
		Path:        "/lists/{id}/items/{itemId}/move",
		Summary:     "Move an item between two others",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		// Not the embedded listItemPath: huma skips the parameters of an
		// embedded struct whose type is unexported.
		ID     ID `path:"id"`
		ItemID ID `path:"itemId"`
		Body   struct {
			After  *string `json:"after,omitempty" doc:"Position of the item it should follow; omit to move to the start"`
			Before *string `json:"before,omitempty" doc:"Position of the item it should precede; omit to move to the end"`
		}
	}) (*output[positionBody], error) {
		position, err := lists.Move(ctx, currentUser(ctx).ID, input.ID.UUID(), input.ItemID.UUID(), input.Body.After, input.Body.Before)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return respond(positionBody{Position: position}), nil
	})

	huma.Register(api, huma.Operation{
		OperationID:   "set-list-order",
		Method:        http.MethodPut,
		Path:          "/lists/{id}/order",
		Summary:       "Put a list's items in a new order",
		Description:   "Keeps a sort of the list as its own order. Give the items' current order and the new order, notes included. The API returns 409 if the current order changed or the new order is not a permutation of it.",
		DefaultStatus: http.StatusNoContent,
		Middlewares:   requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			ExpectedItemIDs []ID `json:"expectedItemIds" minItems:"1" maxItems:"5000" doc:"Every visible item's id in the list's current order"`
			ItemIDs         []ID `json:"itemIds" minItems:"1" maxItems:"5000" doc:"Every visible item's id in the new order"`
		}
	}) (*struct{}, error) {
		expectedIDs := mapAll(input.Body.ExpectedItemIDs, ID.UUID)
		ids := mapAll(input.Body.ItemIDs, ID.UUID)
		if err := lists.SetOrder(ctx, currentUser(ctx).ID, input.ID.UUID(), expectedIDs, ids); err != nil {
			return nil, serviceErrStatus(err)
		}
		return nil, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "get-list-pathway",
		Method:      http.MethodGet,
		Path:        "/lists/{id}/pathway",
		Summary:     "Read what comes after what on a list",
		Description: "The list's edges, the current user's \"I can do this\" ticks, and, for the owner, suggested edges from the tricks' prerequisites.",
		Middlewares: optionalAuth(auth),
	}, func(ctx context.Context, input *idPath) (*output[pathwayBody], error) {
		user, _ := UserFromContext(ctx)
		p, err := lists.Pathway(ctx, user.ID, input.ID.UUID())
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return respond(pathwayBody{
			Edges:       mapAll(p.Edges, toEdgeBody),
			Ticked:      mapAll(p.Ticked, func(id pgtype.UUID) ID { return ID(id) }),
			Suggestions: mapAll(p.Suggestions, toEdgeBody),
		}), nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "set-list-mode",
		Method:      http.MethodPut,
		Path:        "/lists/{id}/mode",
		Summary:     "Switch a list between a sequence and a pathway",
		Description: "Switching a list with no edges to a pathway turns its order into a chain of edges. Edges are kept when it goes back to a sequence.",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			Mode string `json:"mode" enum:"sequence,pathway"`
		}
	}) (*output[listBody], error) {
		user := currentUser(ctx)
		_, err := lists.SetMode(ctx, user.ID, input.ID.UUID(), dbgen.ListMode(input.Body.Mode))
		return respondList(ctx, user.ID, input.ID.UUID(), err)
	})

	huma.Register(api, huma.Operation{
		OperationID:   "add-list-edge",
		Method:        http.MethodPut,
		Path:          "/lists/{id}/edges/{from}/{to}",
		Summary:       "Make one item come after another",
		Description:   "A no-op if the list has the edge. 422 if it would make an item come after itself, directly or through other items.",
		DefaultStatus: http.StatusNoContent,
		Middlewares:   requireAuth(api, auth),
	}, func(ctx context.Context, input *listEdgePath) (*struct{}, error) {
		return done(lists.AddEdge(ctx, currentUser(ctx).ID, input.ID.UUID(), input.From.UUID(), input.To.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID:   "remove-list-edge",
		Method:        http.MethodDelete,
		Path:          "/lists/{id}/edges/{from}/{to}",
		Summary:       "Take away an edge between two items",
		DefaultStatus: http.StatusNoContent,
		Middlewares:   requireAuth(api, auth),
	}, func(ctx context.Context, input *listEdgePath) (*struct{}, error) {
		return done(lists.RemoveEdge(ctx, currentUser(ctx).ID, input.ID.UUID(), input.From.UUID(), input.To.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID:   "tick-list-item",
		Method:        http.MethodPut,
		Path:          "/lists/{id}/items/{itemId}/tick",
		Summary:       "Mark that the current user can do an item",
		Description:   "For lists a user can read, owned or not; the tick is the user's own.",
		DefaultStatus: http.StatusNoContent,
		Middlewares:   requireAuth(api, auth),
	}, func(ctx context.Context, input *listItemPath) (*struct{}, error) {
		return done(lists.Tick(ctx, currentUser(ctx).ID, input.ID.UUID(), input.ItemID.UUID(), true))
	})

	huma.Register(api, huma.Operation{
		OperationID:   "untick-list-item",
		Method:        http.MethodDelete,
		Path:          "/lists/{id}/items/{itemId}/tick",
		Summary:       "Take back \"I can do this\" on an item",
		DefaultStatus: http.StatusNoContent,
		Middlewares:   requireAuth(api, auth),
	}, func(ctx context.Context, input *listItemPath) (*struct{}, error) {
		return done(lists.Tick(ctx, currentUser(ctx).ID, input.ID.UUID(), input.ItemID.UUID(), false))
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
