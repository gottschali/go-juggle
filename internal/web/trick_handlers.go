package web

import (
	"context"
	"errors"
	"net/http"
	"strings"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5/pgtype"
)

type trickBody struct {
	ID          ID                      `json:"id"`
	Name        *string                 `json:"name"`
	Siteswap    *string                 `json:"siteswap" doc:"Siteswap notation, if the trick is linked to one"`
	Description *string                 `json:"description"`
	Difficulty  *int16                  `json:"difficulty" doc:"Published difficulty, 1-10"`
	NumProps    *int16                  `json:"numProps"`
	Props       *int16                  `json:"props" doc:"How many props the trick takes: numProps if set, else its siteswap's prop count"`
	Owned       bool                    `json:"owned" doc:"Whether the current user owns, and so can edit, this trick"`
	CreatedAt   Time                    `json:"createdAt"`
	UpdatedAt   Time                    `json:"updatedAt"`
	Pattern     *trickPattern           `json:"pattern,omitempty" doc:"What the trick's siteswap is like, for filtering; absent without a siteswap"`
	Animation   *service.TrickAnimation `json:"animation,omitempty" doc:"How the trick is animated; absent for the animator's defaults"`
}

// trickPattern is service.SiteswapFacts on the wire.
type trickPattern struct {
	Props            int      `json:"props"`
	Period           int      `json:"period"`
	MaxHeight        int      `json:"maxHeight"`
	Heights          []int    `json:"heights" nullable:"false" doc:"The distinct throw heights, ascending"`
	Multiplex        int      `json:"multiplex" doc:"Most props one hand throws at once; 1 without multiplex throws"`
	Jugglers         int      `json:"jugglers"`
	IsExcited        bool     `json:"isExcited"`
	IsPrime          bool     `json:"isPrime"`
	IsMultiplex      bool     `json:"isMultiplex"`
	IsSync           bool     `json:"isSync"`
	IsPassing        bool     `json:"isPassing"`
	Orbits           []string `json:"orbits" nullable:"false" doc:"The site orbits of the pattern, one notation each (531: 51, 3); several props can share an orbit"`
	IsScramblable    bool     `json:"isScramblable" doc:"Every permutation of the throws is a valid siteswap"`
	Difficulty       float64  `json:"difficulty" doc:"The library's difficulty heuristic, not the trick's published difficulty"`
	CatchesPerPeriod int      `json:"catchesPerPeriod"`
	CatchesPerMinute float64  `json:"catchesPerMinute"`
	Composition      []string `json:"composition" nullable:"false" doc:"The prime patterns a composite one is made of; empty for a prime one"`
}

func toTrickPattern(f *service.SiteswapFacts) *trickPattern {
	if f == nil {
		return nil
	}
	orNone := func(s []string) []string {
		if s == nil {
			return []string{}
		}
		return s
	}
	heights := f.Heights
	if heights == nil {
		heights = []int{}
	}
	return &trickPattern{
		Props:            f.Props,
		Period:           f.Period,
		MaxHeight:        f.MaxHeight,
		Heights:          heights,
		Multiplex:        f.Multiplex,
		Jugglers:         f.Jugglers,
		IsExcited:        f.IsExcited,
		IsPrime:          f.IsPrime,
		IsMultiplex:      f.IsMultiplex,
		IsSync:           f.IsSync,
		IsPassing:        f.IsPassing,
		Orbits:           orNone(f.Orbits),
		IsScramblable:    f.IsScramblable,
		Difficulty:       f.Difficulty,
		CatchesPerPeriod: f.CatchesPerPeriod,
		CatchesPerMinute: f.CatchesPerMinute,
		Composition:      orNone(f.Composition),
	}
}

func toTrickBody(t service.TrickView, viewer pgtype.UUID) trickBody {
	var siteswap *string
	if t.Siteswap != "" {
		siteswap = &t.Siteswap
	}
	props := pgInt2Optional(t.NumProps)
	if props == nil && t.SiteswapProps > 0 {
		n := int16(t.SiteswapProps)
		props = &n
	}
	return trickBody{
		Props:       props,
		ID:          ID(t.ID),
		Name:        pgText(t.Name),
		Siteswap:    siteswap,
		Description: pgText(t.Description),
		Difficulty:  pgInt2Optional(t.Difficulty),
		NumProps:    pgInt2Optional(t.NumProps),
		Owned:       t.OwnerID == viewer,
		CreatedAt:   Time(t.CreatedAt),
		UpdatedAt:   Time(t.UpdatedAt),
		Pattern:     toTrickPattern(t.Pattern),
		Animation:   service.DecodeAnimation(t.Animation),
	}
}

// TrickInput is a trick's editable metadata, shared by create and
// update. Omitted fields are unset. Exported because huma only flattens an
// embedded struct (POST /tricks embeds it) into the schema when its type
// is exported; unexported, the fields vanish from the spec.
type TrickInput struct {
	Name        *string `json:"name,omitempty" minLength:"1" doc:"Trick name; a trick needs a name, a siteswap, or both"`
	Siteswap    string  `json:"siteswap,omitempty" doc:"Siteswap notation; empty for none"`
	Description *string `json:"description,omitempty"`
	Difficulty  *int16  `json:"difficulty,omitempty" minimum:"1" maximum:"10"`
	NumProps    *int16  `json:"numProps,omitempty" minimum:"1"`
}

func (b TrickInput) fields() service.TrickFields {
	description := b.Description
	if description != nil && strings.TrimSpace(*description) == "" {
		description = nil
	}
	return service.TrickFields{
		Name:        b.Name,
		Siteswap:    b.Siteswap,
		Description: description,
		Difficulty:  b.Difficulty,
		NumProps:    b.NumProps,
	}
}

// trickGroupBody is tricks that share a pattern.
type trickGroupBody struct {
	Pattern string      `json:"pattern" doc:"The canonical rotation their siteswaps share"`
	Tricks  []trickBody `json:"tricks" nullable:"false"`
}

// siteswapTrickBody is the user's trick for a pattern, if they have one.
type siteswapTrickBody struct {
	Trick *trickBody `json:"trick,omitempty" doc:"Absent when the user has no trick for this pattern"`
}

// trickViews is what rendering tricks as response bodies needs of
// service.TrickService.
type trickViews interface {
	Views(ctx context.Context, tricks []dbgen.Trick) ([]service.TrickView, error)
}

// trickService is what the trick routes need of service.TrickService.
type trickService interface {
	trickViews
	View(ctx context.Context, trick dbgen.Trick) (service.TrickView, error)
	Create(ctx context.Context, owner, id pgtype.UUID, f service.TrickFields) (dbgen.Trick, error)
	List(ctx context.Context, owner pgtype.UUID) ([]dbgen.Trick, error)
	ListReadable(ctx context.Context, user pgtype.UUID) ([]dbgen.Trick, error)
	FindForSiteswap(ctx context.Context, owner pgtype.UUID, notation string) (dbgen.Trick, error)
	SamePattern(ctx context.Context, owner pgtype.UUID, notation string) ([]dbgen.Trick, error)
	Duplicates(ctx context.Context, owner pgtype.UUID) ([]service.TrickPatternGroup, error)
	Graph(ctx context.Context, user pgtype.UUID, everyReadable bool) (service.TrickGraph, error)
	GetReadable(ctx context.Context, user, id pgtype.UUID) (dbgen.Trick, error)
	Rename(ctx context.Context, owner, id pgtype.UUID, name string) (dbgen.Trick, error)
	SetAnimation(ctx context.Context, owner, id pgtype.UUID, a *service.TrickAnimation) (dbgen.Trick, error)
	Update(ctx context.Context, owner, id pgtype.UUID, f service.TrickFields) (dbgen.Trick, error)
	Delete(ctx context.Context, owner, id pgtype.UUID) error
	Merge(ctx context.Context, owner, target pgtype.UUID, sources []pgtype.UUID, f service.TrickFields) (dbgen.Trick, error)
	Fork(ctx context.Context, user, id, newID pgtype.UUID) (dbgen.Trick, error)
	ListLinks(ctx context.Context, user, trickID pgtype.UUID) ([]dbgen.TrickLink, error)
	AddLink(ctx context.Context, owner, trickID, id pgtype.UUID, kind dbgen.LinkKind, url string, label *string) (dbgen.TrickLink, error)
	RemoveLink(ctx context.Context, owner, trickID, linkID pgtype.UUID) error
	ListReferences(ctx context.Context, user, trickID pgtype.UUID) ([]service.Reference, error)
	AddReference(ctx context.Context, owner, fromID, id, toID pgtype.UUID, kind dbgen.RefKind) (dbgen.TrickReference, error)
	RemoveReference(ctx context.Context, owner, fromID, refID pgtype.UUID) error
	GetNote(ctx context.Context, user, trickID pgtype.UUID) (dbgen.TrickNote, error)
	SetNote(ctx context.Context, user, trickID pgtype.UUID, note *string, difficulty *int16) (dbgen.TrickNote, error)
}

// trickLists is what the trick routes need of service.ListService: which
// lists hold a trick.
type trickLists interface {
	Containing(ctx context.Context, owner, trickID pgtype.UUID) ([]pgtype.UUID, error)
}

// trickBodies renders tricks for viewer.
func trickBodies(ctx context.Context, tricks trickViews, viewer pgtype.UUID, list []dbgen.Trick) ([]trickBody, error) {
	views, err := tricks.Views(ctx, list)
	if err != nil {
		return nil, serviceErrStatus(err)
	}
	return mapAll(views, func(v service.TrickView) trickBody { return toTrickBody(v, viewer) }), nil
}

type linkBody struct {
	ID    ID      `json:"id"`
	Kind  string  `json:"kind" enum:"source,media" doc:"source: where the trick is documented or taught; media: an animation or video of it"`
	URL   string  `json:"url"`
	Label *string `json:"label"`
}

func toLinkBody(l dbgen.TrickLink) linkBody {
	return linkBody{ID: ID(l.ID), Kind: string(l.Kind), URL: l.Url, Label: pgText(l.Label)}
}

type referenceBody struct {
	ID        ID        `json:"id"`
	Kind      string    `json:"kind" enum:"variation,prerequisite,related"`
	Direction string    `json:"direction" enum:"outgoing,incoming" doc:"outgoing: this trick refers to the other (its prerequisite, variation, ...); incoming: the other trick refers to this one"`
	Trick     trickBody `json:"trick" doc:"The trick at the reference's other end"`
}

type trickGraphEdgeBody struct {
	ID   ID     `json:"id"`
	From ID     `json:"from" doc:"The trick holding the reference"`
	To   ID     `json:"to" doc:"The trick it refers to: from's prerequisite, variation, or related trick"`
	Kind string `json:"kind" enum:"variation,prerequisite,related"`
}

type trickGraphBody struct {
	Tricks []trickBody          `json:"tricks" nullable:"false"`
	Edges  []trickGraphEdgeBody `json:"edges" nullable:"false"`
}

type noteBody struct {
	Note       *string `json:"note"`
	Difficulty *int16  `json:"difficulty" doc:"The user's own difficulty rating, 1-10"`
	UpdatedAt  Time    `json:"updatedAt" nullable:"true"`
}

func toNoteBody(n dbgen.TrickNote) noteBody {
	return noteBody{Note: pgText(n.Note), Difficulty: pgInt2Optional(n.Difficulty), UpdatedAt: Time(n.UpdatedAt)}
}

var respondNote = render(toNoteBody)

func registerTrickRoutes(api huma.API, tricks trickService, lists trickLists, auth authenticator) {
	api = tagged(api, "Tricks")

	// respondTrick renders a trick a service call returned, for viewer.
	respondTrick := func(ctx context.Context, viewer pgtype.UUID, t dbgen.Trick, err error) (*output[trickBody], error) {
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		view, err := tricks.View(ctx, t)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return respond(toTrickBody(view, viewer)), nil
	}

	huma.Register(api, huma.Operation{
		OperationID:   "create-trick",
		Method:        http.MethodPost,
		Path:          "/tricks",
		Summary:       "Create a trick",
		DefaultStatus: http.StatusCreated,
		Middlewares:   requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		Body struct {
			ID NewID `json:"id"`
			TrickInput
		}
	}) (*output[trickBody], error) {
		user := currentUser(ctx)
		trick, err := tricks.Create(ctx, user.ID, input.Body.ID.UUID(), input.Body.fields())
		return respondTrick(ctx, user.ID, trick, err)
	})

	huma.Register(api, huma.Operation{
		OperationID: "list-tricks",
		Method:      http.MethodGet,
		Path:        "/tricks",
		Summary:     "List the tricks the user owns or can read",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		Scope string `query:"scope" enum:"owned,readable" default:"owned" doc:"owned: the user's own tricks; readable: also those on public lists and the user's lists"`
	}) (*output[[]trickBody], error) {
		user := currentUser(ctx)
		load := tricks.List
		if input.Scope == "readable" {
			load = tricks.ListReadable
		}
		list, err := load(ctx, user.ID)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		body, err := trickBodies(ctx, tricks, user.ID, list)
		if err != nil {
			return nil, err
		}
		return respond(body), nil
	})

	// The user's own trick for a pattern, if they have one: lets pattern
	// pages (siteswap info, ...) show which lists already hold it without
	// creating a trick just to look.
	huma.Register(api, huma.Operation{
		OperationID: "find-trick-for-siteswap",
		Method:      http.MethodGet,
		Path:        "/tricks/for-siteswap",
		Summary:     "Find the user's trick for a siteswap",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		Siteswap string `query:"siteswap" required:"true" minLength:"1" doc:"Siteswap notation"`
	}) (*output[siteswapTrickBody], error) {
		user := currentUser(ctx)
		trick, err := tricks.FindForSiteswap(ctx, user.ID, input.Siteswap)
		if errors.Is(err, service.ErrNotFound) {
			return respond(siteswapTrickBody{}), nil
		}
		found, err := respondTrick(ctx, user.ID, trick, err)
		if err != nil {
			return nil, err
		}
		return respond(siteswapTrickBody{Trick: &found.Body}), nil
	})

	// The pattern a new trick's siteswap is stored as (its canonical
	// rotation), and the user's tricks for it, rotations included, so
	// adding a trick can say which ones the user already has.
	huma.Register(api, huma.Operation{
		OperationID: "list-same-pattern-tricks",
		Method:      http.MethodGet,
		Path:        "/tricks/same-pattern",
		Summary:     "List the user's tricks for a siteswap's pattern",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		Siteswap string `query:"siteswap" required:"true" minLength:"1" doc:"Siteswap notation"`
	}) (*output[trickGroupBody], error) {
		user := currentUser(ctx)
		same, err := tricks.SamePattern(ctx, user.ID, input.Siteswap)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		list, err := trickBodies(ctx, tricks, user.ID, same)
		if err != nil {
			return nil, err
		}
		return respond(trickGroupBody{Pattern: service.CanonicalNotation(input.Siteswap), Tricks: list}), nil
	})

	// The user's tricks that share a pattern, e.g. 1663 and 6631 from an
	// import: candidates for merging.
	huma.Register(api, huma.Operation{
		OperationID: "list-duplicate-tricks",
		Method:      http.MethodGet,
		Path:        "/tricks/duplicates",
		Summary:     "List the user's tricks that share a pattern",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, _ *struct{}) (*output[[]trickGroupBody], error) {
		user := currentUser(ctx)
		groups, err := tricks.Duplicates(ctx, user.ID)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		body := make([]trickGroupBody, len(groups))
		for i, g := range groups {
			list, err := trickBodies(ctx, tricks, user.ID, g.Tricks)
			if err != nil {
				return nil, err
			}
			body[i] = trickGroupBody{Pattern: g.Pattern, Tricks: list}
		}
		return respond(body), nil
	})

	// The relations between tricks, as a graph: prerequisites,
	// variations, and related tricks.
	huma.Register(api, huma.Operation{
		OperationID: "get-trick-graph",
		Method:      http.MethodGet,
		Path:        "/tricks/graph",
		Summary:     "Get the graph of references between tricks",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		Scope string `query:"scope" enum:"owned,readable" default:"owned" doc:"owned: relations touching the user's own tricks; readable: also those among the built-in and shared lists' tricks"`
	}) (*output[trickGraphBody], error) {
		user := currentUser(ctx)
		graph, err := tricks.Graph(ctx, user.ID, input.Scope == "readable")
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return respond(trickGraphBody{
			Tricks: mapAll(graph.Tricks, func(t service.TrickView) trickBody { return toTrickBody(t, user.ID) }),
			Edges: mapAll(graph.Edges, func(e dbgen.ListReferencesTouchingRow) trickGraphEdgeBody {
				return trickGraphEdgeBody{ID: ID(e.ID), From: ID(e.FromTrickID), To: ID(e.ToTrickID), Kind: string(e.Kind)}
			}),
		}), nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "get-trick",
		Method:      http.MethodGet,
		Path:        "/tricks/{id}",
		Summary:     "Get a trick",
		Middlewares: optionalAuth(auth),
	}, func(ctx context.Context, input *idPath) (*output[trickBody], error) {
		user, _ := UserFromContext(ctx)
		trick, err := tricks.GetReadable(ctx, user.ID, input.ID.UUID())
		return respondTrick(ctx, user.ID, trick, err)
	})

	huma.Register(api, huma.Operation{
		OperationID: "rename-trick",
		Method:      http.MethodPatch,
		Path:        "/tricks/{id}",
		Summary:     "Rename a trick",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			Name string `json:"name" minLength:"1" doc:"New trick name"`
		}
	}) (*output[trickBody], error) {
		user := currentUser(ctx)
		trick, err := tricks.Rename(ctx, user.ID, input.ID.UUID(), input.Body.Name)
		return respondTrick(ctx, user.ID, trick, err)
	})

	huma.Register(api, huma.Operation{
		OperationID: "set-trick-animation",
		Method:      http.MethodPut,
		Path:        "/tricks/{id}/animation",
		Summary:     "Set how a trick is animated",
		Description: "The animator's settings for the trick; each one left out takes the animator's default, and a preset brings its own dwell and tempo.",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body service.TrickAnimation
	}) (*output[trickBody], error) {
		user := currentUser(ctx)
		trick, err := tricks.SetAnimation(ctx, user.ID, input.ID.UUID(), &input.Body)
		return respondTrick(ctx, user.ID, trick, err)
	})

	huma.Register(api, huma.Operation{
		OperationID: "clear-trick-animation",
		Method:      http.MethodDelete,
		Path:        "/tricks/{id}/animation",
		Summary:     "Animate a trick with the animator's defaults again",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*output[trickBody], error) {
		user := currentUser(ctx)
		trick, err := tricks.SetAnimation(ctx, user.ID, input.ID.UUID(), nil)
		return respondTrick(ctx, user.ID, trick, err)
	})

	huma.Register(api, huma.Operation{
		OperationID: "update-trick",
		Method:      http.MethodPut,
		Path:        "/tricks/{id}",
		Summary:     "Replace a trick's details",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body TrickInput
	}) (*output[trickBody], error) {
		user := currentUser(ctx)
		trick, err := tricks.Update(ctx, user.ID, input.ID.UUID(), input.Body.fields())
		return respondTrick(ctx, user.ID, trick, err)
	})

	huma.Register(api, huma.Operation{
		OperationID: "delete-trick",
		Method:      http.MethodDelete,
		Path:        "/tricks/{id}",
		Summary:     "Delete a trick",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*struct{}, error) {
		return done(tricks.Delete(ctx, currentUser(ctx).ID, input.ID.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID: "merge-tricks",
		Method:      http.MethodPost,
		Path:        "/tricks/{id}/merge",
		Summary:     "Merge tricks into this one",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id" doc:"The trick that stays"`
		Body struct {
			Sources []ID `json:"sources" minItems:"1" maxItems:"20" doc:"The tricks merged into it, deleted afterwards"`
			TrickInput
		}
	}) (*output[trickBody], error) {
		user := currentUser(ctx)
		trick, err := tricks.Merge(ctx, user.ID, input.ID.UUID(), mapAll(input.Body.Sources, ID.UUID), input.Body.fields())
		return respondTrick(ctx, user.ID, trick, err)
	})

	huma.Register(api, huma.Operation{
		OperationID:   "copy-trick",
		Method:        http.MethodPost,
		Path:          "/tricks/{id}/copy",
		Summary:       "Copy a trick into the user's own",
		DefaultStatus: http.StatusCreated,
		Middlewares:   requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			ID NewID `json:"id" doc:"Client-generated UUIDv7 for the copy"`
		}
	}) (*output[trickBody], error) {
		user := currentUser(ctx)
		trick, err := tricks.Fork(ctx, user.ID, input.ID.UUID(), input.Body.ID.UUID())
		return respondTrick(ctx, user.ID, trick, err)
	})

	huma.Register(api, huma.Operation{
		OperationID: "list-trick-links",
		Method:      http.MethodGet,
		Path:        "/tricks/{id}/links",
		Summary:     "List a trick's links",
		Middlewares: optionalAuth(auth),
	}, func(ctx context.Context, input *idPath) (*output[[]linkBody], error) {
		user, _ := UserFromContext(ctx)
		return renderAll(toLinkBody)(tricks.ListLinks(ctx, user.ID, input.ID.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID:   "add-trick-link",
		Method:        http.MethodPost,
		Path:          "/tricks/{id}/links",
		Summary:       "Add a link to a trick",
		DefaultStatus: http.StatusCreated,
		Middlewares:   requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			ID    NewID   `json:"id"`
			Kind  string  `json:"kind" enum:"source,media"`
			URL   string  `json:"url" format:"uri" pattern:"^https?://"`
			Label *string `json:"label,omitempty"`
		}
	}) (*output[linkBody], error) {
		label := input.Body.Label
		if label != nil && strings.TrimSpace(*label) == "" {
			label = nil
		}
		return render(toLinkBody)(tricks.AddLink(ctx, currentUser(ctx).ID, input.ID.UUID(), input.Body.ID.UUID(),
			dbgen.LinkKind(input.Body.Kind), input.Body.URL, label))
	})

	huma.Register(api, huma.Operation{
		OperationID: "delete-trick-link",
		Method:      http.MethodDelete,
		Path:        "/tricks/{id}/links/{linkId}",
		Summary:     "Remove a link from a trick",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID     ID `path:"id"`
		LinkID ID `path:"linkId"`
	}) (*struct{}, error) {
		return done(tricks.RemoveLink(ctx, currentUser(ctx).ID, input.ID.UUID(), input.LinkID.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID: "list-trick-references",
		Method:      http.MethodGet,
		Path:        "/tricks/{id}/references",
		Summary:     "List the references to and from a trick",
		Middlewares: optionalAuth(auth),
	}, func(ctx context.Context, input *idPath) (*output[[]referenceBody], error) {
		user, _ := UserFromContext(ctx)
		return renderAll(func(r service.Reference) referenceBody {
			direction := "outgoing"
			if r.Incoming {
				direction = "incoming"
			}
			return referenceBody{ID: ID(r.ID), Kind: string(r.Kind), Direction: direction, Trick: toTrickBody(r.Target, user.ID)}
		})(tricks.ListReferences(ctx, user.ID, input.ID.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID:   "add-trick-reference",
		Method:        http.MethodPost,
		Path:          "/tricks/{id}/references",
		Summary:       "Refer from a trick to another",
		DefaultStatus: http.StatusCreated,
		Middlewares:   requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			ID        NewID  `json:"id"`
			ToTrickID ID     `json:"toTrickId" doc:"The trick referred to; must be readable by the current user"`
			Kind      string `json:"kind" enum:"variation,prerequisite,related"`
		}
	}) (*struct{}, error) {
		_, err := tricks.AddReference(ctx, currentUser(ctx).ID, input.ID.UUID(), input.Body.ID.UUID(),
			input.Body.ToTrickID.UUID(), dbgen.RefKind(input.Body.Kind))
		return done(err)
	})

	huma.Register(api, huma.Operation{
		OperationID: "delete-trick-reference",
		Method:      http.MethodDelete,
		Path:        "/tricks/{id}/references/{refId}",
		Summary:     "Remove a reference from a trick",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID    ID `path:"id"`
		RefID ID `path:"refId"`
	}) (*struct{}, error) {
		return done(tricks.RemoveReference(ctx, currentUser(ctx).ID, input.ID.UUID(), input.RefID.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID: "get-trick-note",
		Method:      http.MethodGet,
		Path:        "/tricks/{id}/note",
		Summary:     "Get the user's private note on a trick",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*output[noteBody], error) {
		return respondNote(tricks.GetNote(ctx, currentUser(ctx).ID, input.ID.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID: "set-trick-note",
		Method:      http.MethodPut,
		Path:        "/tricks/{id}/note",
		Summary:     "Set the user's private note on a trick",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			Note       *string `json:"note,omitempty" doc:"Private free-text note; blank clears it"`
			Difficulty *int16  `json:"difficulty,omitempty" minimum:"1" maximum:"10" doc:"Private difficulty rating; omit to clear"`
		}
	}) (*output[noteBody], error) {
		return respondNote(tricks.SetNote(ctx, currentUser(ctx).ID, input.ID.UUID(), input.Body.Note, input.Body.Difficulty))
	})

	huma.Register(api, huma.Operation{
		OperationID: "list-lists-with-trick",
		Method:      http.MethodGet,
		Path:        "/tricks/{id}/lists",
		Summary:     "List the user's lists that hold a trick",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*output[[]ID], error) {
		return renderAll(func(id pgtype.UUID) ID { return ID(id) })(lists.Containing(ctx, currentUser(ctx).ID, input.ID.UUID()))
	})
}
