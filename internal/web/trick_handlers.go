package web

import (
	"context"
	"errors"
	"strings"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5/pgtype"
)

type trickBody struct {
	ID          string        `json:"id"`
	Name        *string       `json:"name"`
	Siteswap    *string       `json:"siteswap" doc:"Siteswap notation, if the trick is linked to one"`
	Description *string       `json:"description"`
	Difficulty  *int16        `json:"difficulty" doc:"Published difficulty, 1-10"`
	NumProps    *int16        `json:"numProps"`
	Props       *int16        `json:"props" doc:"How many props the trick takes: numProps if set, else its siteswap's prop count"`
	Owned       bool          `json:"owned" doc:"Whether the current user owns, and so can edit, this trick"`
	CreatedAt   string        `json:"createdAt"`
	UpdatedAt   string        `json:"updatedAt"`
	Pattern     *trickPattern `json:"pattern,omitempty" doc:"What the trick's siteswap is like, for filtering; absent without a siteswap"`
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
	Orbits           []string `json:"orbits" nullable:"false" doc:"The orbit each prop travels, one notation per prop (531: 51, 3, 51); empty where the library does not split a pattern into orbits"`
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
		ID:          pgUUID(t.ID),
		Name:        pgText(t.Name),
		Siteswap:    siteswap,
		Description: pgText(t.Description),
		Difficulty:  pgInt2Optional(t.Difficulty),
		NumProps:    pgInt2Optional(t.NumProps),
		Owned:       t.OwnerID == viewer,
		CreatedAt:   pgTime(t.CreatedAt),
		UpdatedAt:   pgTime(t.UpdatedAt),
		Pattern:     toTrickPattern(t.Pattern),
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

// trickBodies renders tricks for viewer.
func trickBodies(ctx context.Context, tricks *service.TrickService, viewer pgtype.UUID, list []dbgen.Trick) ([]trickBody, error) {
	views, err := tricks.Views(ctx, list)
	if err != nil {
		return nil, huma.Error500InternalServerError("failed to load tricks", err)
	}
	body := make([]trickBody, len(views))
	for i, v := range views {
		body[i] = toTrickBody(v, viewer)
	}
	return body, nil
}

type linkBody struct {
	ID    string  `json:"id"`
	Kind  string  `json:"kind" enum:"source,media" doc:"source: where the trick is documented or taught; media: an animation or video of it"`
	URL   string  `json:"url"`
	Label *string `json:"label"`
}

func toLinkBody(l dbgen.TrickLink) linkBody {
	return linkBody{ID: pgUUID(l.ID), Kind: string(l.Kind), URL: l.Url, Label: pgText(l.Label)}
}

type referenceBody struct {
	ID        string    `json:"id"`
	Kind      string    `json:"kind" enum:"variation,prerequisite,related"`
	Direction string    `json:"direction" enum:"outgoing,incoming" doc:"outgoing: this trick refers to the other (its prerequisite, variation, ...); incoming: the other trick refers to this one"`
	Trick     trickBody `json:"trick" doc:"The trick at the reference's other end"`
}

type trickGraphEdgeBody struct {
	ID   string `json:"id"`
	From string `json:"from" doc:"The trick holding the reference"`
	To   string `json:"to" doc:"The trick it refers to: from's prerequisite, variation, or related trick"`
	Kind string `json:"kind" enum:"variation,prerequisite,related"`
}

type trickGraphBody struct {
	Tricks []trickBody          `json:"tricks" nullable:"false"`
	Edges  []trickGraphEdgeBody `json:"edges" nullable:"false"`
}

type noteBody struct {
	Note       *string `json:"note"`
	Difficulty *int16  `json:"difficulty" doc:"The user's own difficulty rating, 1-10"`
	UpdatedAt  *string `json:"updatedAt"`
}

func toNoteBody(n dbgen.TrickNote) noteBody {
	return noteBody{Note: pgText(n.Note), Difficulty: pgInt2Optional(n.Difficulty), UpdatedAt: pgTimeOptional(n.UpdatedAt)}
}

// serviceErrStatus maps the errors the services return to the right HTTP
// status, so handlers don't each hand-roll this. Any other error is the
// server's fault: a 500 that does not quote it.
func serviceErrStatus(err error) error {
	switch {
	case errors.Is(err, service.ErrNotFound):
		return huma.Error404NotFound("not found")
	case errors.Is(err, service.ErrForbidden):
		return huma.Error403Forbidden("not owned by this user")
	case errors.Is(err, service.ErrInvalidSiteswap), errors.Is(err, service.ErrUnidentifiedTrick), errors.Is(err, service.ErrInvalidSessionTimes),
		errors.Is(err, service.ErrInvalidBatch), errors.Is(err, service.ErrInvalidIcon), errors.Is(err, service.ErrInvalidGoal),
		errors.Is(err, service.ErrInvalidMerge), errors.Is(err, service.ErrInvalidLinkURL),
		errors.Is(err, service.ErrInvalidCriterion), errors.Is(err, service.ErrInvalidPlanItem),
		errors.Is(err, service.ErrInvalidGrade), errors.Is(err, service.ErrInvalidTemplate),
		errors.Is(err, service.ErrInvalidConstraints), errors.Is(err, service.ErrInvalidLog),
		errors.Is(err, service.ErrSelfReference):
		return huma.Error422UnprocessableEntity(err.Error())
	case errors.Is(err, service.ErrSessionEnded), errors.Is(err, service.ErrSessionNotEmpty), errors.Is(err, service.ErrLogInOtherSession),
		errors.Is(err, service.ErrTooManyMilestones), errors.Is(err, service.ErrLogConflict),
		errors.Is(err, service.ErrTrickNameTaken), errors.Is(err, service.ErrTrickSiteswapTaken),
		errors.Is(err, service.ErrLinkExists), errors.Is(err, service.ErrReferenceExists),
		errors.Is(err, service.ErrTagNameTaken), errors.Is(err, service.ErrTemplateNameTaken):
		return huma.Error409Conflict(err.Error())
	case errors.Is(err, service.ErrStaleNeighbours):
		return huma.Error409Conflict("the list changed since it was loaded; reload and try again")
	default:
		return huma.Error500InternalServerError("unexpected error", err)
	}
}

func registerTrickRoutes(api huma.API, deps Deps, auth *service.AuthService) {
	tricks := service.NewTrickService(deps.Queries, deps.DB)
	lists := service.NewListService(deps.Queries, deps.DB)

	// respond renders one trick for the current user.
	respond := func(ctx context.Context, user dbgen.User, t dbgen.Trick) (*struct{ Body trickBody }, error) {
		view, err := tricks.View(ctx, t)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to load trick", err)
		}
		return &struct{ Body trickBody }{Body: toTrickBody(view, user.ID)}, nil
	}

	huma.Post(api, "/tricks", func(ctx context.Context, input *struct {
		Body struct {
			ID string `json:"id" doc:"Client-generated UUIDv7"`
			TrickInput
		}
	}) (*struct{ Body trickBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseNewUUID(input.Body.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		trick, err := tricks.Create(ctx, user.ID, id, input.Body.fields())
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return respond(ctx, user, trick)
	}, requireAuth(api, auth))

	huma.Get(api, "/tricks", func(ctx context.Context, input *struct {
		Scope string `query:"scope" enum:"owned,readable" default:"owned" doc:"owned: the user's own tricks; readable: also those on public lists and the user's lists"`
	}) (*struct{ Body []trickBody }, error) {
		user, _ := UserFromContext(ctx)
		load := tricks.List
		if input.Scope == "readable" {
			load = tricks.ListReadable
		}
		list, err := load(ctx, user.ID)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to list tricks", err)
		}
		views, err := tricks.Views(ctx, list)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to list tricks", err)
		}
		body := make([]trickBody, len(views))
		for i, v := range views {
			body[i] = toTrickBody(v, user.ID)
		}
		return &struct{ Body []trickBody }{Body: body}, nil
	}, requireAuth(api, auth))

	// The user's own trick for a pattern, if they have one: lets pattern
	// pages (siteswap info, ...) show which lists already hold it without
	// creating a trick just to look.
	huma.Get(api, "/tricks/for-siteswap", func(ctx context.Context, input *struct {
		Siteswap string `query:"siteswap" required:"true" minLength:"1" doc:"Siteswap notation"`
	}) (*struct {
		Body struct {
			Trick *trickBody `json:"trick,omitempty" doc:"Absent when the user has no trick for this pattern"`
		}
	}, error,
	) {
		user, _ := UserFromContext(ctx)
		resp := &struct {
			Body struct {
				Trick *trickBody `json:"trick,omitempty" doc:"Absent when the user has no trick for this pattern"`
			}
		}{}
		trick, err := tricks.FindForSiteswap(ctx, user.ID, input.Siteswap)
		if errors.Is(err, service.ErrNotFound) {
			return resp, nil
		}
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		view, err := tricks.View(ctx, trick)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to load trick", err)
		}
		body := toTrickBody(view, user.ID)
		resp.Body.Trick = &body
		return resp, nil
	}, requireAuth(api, auth))

	// The pattern a new trick's siteswap is stored as (its canonical
	// rotation), and the user's tricks for it, rotations included, so
	// adding a trick can say which ones the user already has.
	huma.Get(api, "/tricks/same-pattern", func(ctx context.Context, input *struct {
		Siteswap string `query:"siteswap" required:"true" minLength:"1" doc:"Siteswap notation"`
	}) (*struct{ Body trickGroupBody }, error) {
		user, _ := UserFromContext(ctx)
		same, err := tricks.SamePattern(ctx, user.ID, input.Siteswap)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to look up tricks", err)
		}
		list, err := trickBodies(ctx, tricks, user.ID, same)
		if err != nil {
			return nil, err
		}
		return &struct{ Body trickGroupBody }{Body: trickGroupBody{Pattern: service.CanonicalNotation(input.Siteswap), Tricks: list}}, nil
	}, requireAuth(api, auth))

	// The user's tricks that share a pattern, e.g. 1663 and 6631 from an
	// import: candidates for merging.
	huma.Get(api, "/tricks/duplicates", func(ctx context.Context, _ *struct{}) (*struct{ Body []trickGroupBody }, error) {
		user, _ := UserFromContext(ctx)
		groups, err := tricks.Duplicates(ctx, user.ID)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to look up duplicates", err)
		}
		body := make([]trickGroupBody, len(groups))
		for i, g := range groups {
			list, err := trickBodies(ctx, tricks, user.ID, g.Tricks)
			if err != nil {
				return nil, err
			}
			body[i] = trickGroupBody{Pattern: g.Pattern, Tricks: list}
		}
		return &struct{ Body []trickGroupBody }{Body: body}, nil
	}, requireAuth(api, auth))

	// The relations between tricks, as a graph: prerequisites,
	// variations, and related tricks.
	huma.Get(api, "/tricks/graph", func(ctx context.Context, input *struct {
		Scope string `query:"scope" enum:"owned,readable" default:"owned" doc:"owned: relations touching the user's own tricks; readable: also those among the built-in and shared lists' tricks"`
	}) (*struct{ Body trickGraphBody }, error) {
		user, _ := UserFromContext(ctx)
		graph, err := tricks.Graph(ctx, user.ID, input.Scope == "readable")
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to load the trick graph", err)
		}
		body := trickGraphBody{Tricks: make([]trickBody, len(graph.Tricks)), Edges: make([]trickGraphEdgeBody, len(graph.Edges))}
		for i, t := range graph.Tricks {
			body.Tricks[i] = toTrickBody(t, user.ID)
		}
		for i, e := range graph.Edges {
			body.Edges[i] = trickGraphEdgeBody{ID: pgUUID(e.ID), From: pgUUID(e.FromTrickID), To: pgUUID(e.ToTrickID), Kind: string(e.Kind)}
		}
		return &struct{ Body trickGraphBody }{Body: body}, nil
	}, requireAuth(api, auth))

	huma.Get(api, "/tricks/{id}", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{ Body trickBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		trick, err := tricks.GetReadable(ctx, user.ID, id)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return respond(ctx, user, trick)
	}, optionalAuth(auth))

	huma.Patch(api, "/tricks/{id}", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			Name string `json:"name" minLength:"1" doc:"New trick name"`
		}
	}) (*struct{ Body trickBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		trick, err := tricks.Rename(ctx, user.ID, id, input.Body.Name)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return respond(ctx, user, trick)
	}, requireAuth(api, auth))

	huma.Put(api, "/tricks/{id}", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body TrickInput
	}) (*struct{ Body trickBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		trick, err := tricks.Update(ctx, user.ID, id, input.Body.fields())
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return respond(ctx, user, trick)
	}, requireAuth(api, auth))

	huma.Delete(api, "/tricks/{id}", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{}, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if err := tricks.Delete(ctx, user.ID, id); err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{}{}, nil
	}, requireAuth(api, auth))

	huma.Post(api, "/tricks/{id}/merge", func(ctx context.Context, input *struct {
		ID   string `path:"id" doc:"The trick that stays"`
		Body struct {
			Sources []string `json:"sources" minItems:"1" maxItems:"20" doc:"The tricks merged into it, deleted afterwards"`
			TrickInput
		}
	}) (*struct{ Body trickBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		sources := make([]pgtype.UUID, len(input.Body.Sources))
		for i, s := range input.Body.Sources {
			if sources[i], err = parseUUID(s); err != nil {
				return nil, huma.Error422UnprocessableEntity(err.Error())
			}
		}
		trick, err := tricks.Merge(ctx, user.ID, id, sources, input.Body.fields())
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return respond(ctx, user, trick)
	}, requireAuth(api, auth))

	huma.Post(api, "/tricks/{id}/copy", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			ID string `json:"id" doc:"Client-generated UUIDv7 for the copy"`
		}
	}) (*struct{ Body trickBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		newID, err := parseNewUUID(input.Body.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		trick, err := tricks.Fork(ctx, user.ID, id, newID)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return respond(ctx, user, trick)
	}, requireAuth(api, auth))

	huma.Get(api, "/tricks/{id}/links", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{ Body []linkBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		links, err := tricks.ListLinks(ctx, user.ID, id)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		body := make([]linkBody, len(links))
		for i, l := range links {
			body[i] = toLinkBody(l)
		}
		return &struct{ Body []linkBody }{Body: body}, nil
	}, optionalAuth(auth))

	huma.Post(api, "/tricks/{id}/links", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			ID    string  `json:"id" doc:"Client-generated UUIDv7"`
			Kind  string  `json:"kind" enum:"source,media"`
			URL   string  `json:"url" format:"uri" pattern:"^https?://"`
			Label *string `json:"label,omitempty"`
		}
	}) (*struct{ Body linkBody }, error) {
		user, _ := UserFromContext(ctx)
		trickID, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		id, err := parseNewUUID(input.Body.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		label := input.Body.Label
		if label != nil && strings.TrimSpace(*label) == "" {
			label = nil
		}
		link, err := tricks.AddLink(ctx, user.ID, trickID, id, dbgen.LinkKind(input.Body.Kind), input.Body.URL, label)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body linkBody }{Body: toLinkBody(link)}, nil
	}, requireAuth(api, auth))

	huma.Delete(api, "/tricks/{id}/links/{linkId}", func(ctx context.Context, input *struct {
		ID     string `path:"id"`
		LinkID string `path:"linkId"`
	}) (*struct{}, error) {
		user, _ := UserFromContext(ctx)
		trickID, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		linkID, err := parseUUID(input.LinkID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if err := tricks.RemoveLink(ctx, user.ID, trickID, linkID); err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{}{}, nil
	}, requireAuth(api, auth))

	huma.Get(api, "/tricks/{id}/references", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{ Body []referenceBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		refs, err := tricks.ListReferences(ctx, user.ID, id)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		body := make([]referenceBody, len(refs))
		for i, r := range refs {
			direction := "outgoing"
			if r.Incoming {
				direction = "incoming"
			}
			body[i] = referenceBody{ID: pgUUID(r.ID), Kind: string(r.Kind), Direction: direction, Trick: toTrickBody(r.Target, user.ID)}
		}
		return &struct{ Body []referenceBody }{Body: body}, nil
	}, optionalAuth(auth))

	huma.Post(api, "/tricks/{id}/references", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			ID        string `json:"id" doc:"Client-generated UUIDv7"`
			ToTrickID string `json:"toTrickId" doc:"The trick referred to; must be readable by the current user"`
			Kind      string `json:"kind" enum:"variation,prerequisite,related"`
		}
	}) (*struct{}, error) {
		user, _ := UserFromContext(ctx)
		fromID, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		id, err := parseNewUUID(input.Body.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		toID, err := parseUUID(input.Body.ToTrickID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if _, err := tricks.AddReference(ctx, user.ID, fromID, id, toID, dbgen.RefKind(input.Body.Kind)); err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{}{}, nil
	}, requireAuth(api, auth))

	huma.Delete(api, "/tricks/{id}/references/{refId}", func(ctx context.Context, input *struct {
		ID    string `path:"id"`
		RefID string `path:"refId"`
	}) (*struct{}, error) {
		user, _ := UserFromContext(ctx)
		fromID, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		refID, err := parseUUID(input.RefID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if err := tricks.RemoveReference(ctx, user.ID, fromID, refID); err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{}{}, nil
	}, requireAuth(api, auth))

	huma.Get(api, "/tricks/{id}/note", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{ Body noteBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		note, err := tricks.GetNote(ctx, user.ID, id)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body noteBody }{Body: toNoteBody(note)}, nil
	}, requireAuth(api, auth))

	huma.Put(api, "/tricks/{id}/note", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			Note       *string `json:"note,omitempty" doc:"Private free-text note; blank clears it"`
			Difficulty *int16  `json:"difficulty,omitempty" minimum:"1" maximum:"10" doc:"Private difficulty rating; omit to clear"`
		}
	}) (*struct{ Body noteBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		note, err := tricks.SetNote(ctx, user.ID, id, input.Body.Note, input.Body.Difficulty)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body noteBody }{Body: toNoteBody(note)}, nil
	}, requireAuth(api, auth))

	huma.Get(api, "/tricks/{id}/lists", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{ Body []string }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if _, err := tricks.GetReadable(ctx, user.ID, id); err != nil {
			return nil, serviceErrStatus(err)
		}
		ids, err := lists.Containing(ctx, user.ID, id)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to load lists", err)
		}
		body := make([]string, len(ids))
		for i, l := range ids {
			body[i] = pgUUID(l)
		}
		return &struct{ Body []string }{Body: body}, nil
	}, requireAuth(api, auth))
}
