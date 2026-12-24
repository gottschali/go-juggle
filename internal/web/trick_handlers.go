package web

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/gottschali/go-juggle/internal/apiwire"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5/pgtype"
)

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
	community := t.Visibility == dbgen.TrickVisibilityPublic
	var publishedAt *Time
	if community && t.PublishedAt.Valid {
		publishedAt = new(Time(t.PublishedAt))
	}
	return trickBody{
		Community:              community,
		ViewerIsPublisher:      community && t.PublishedBy.Valid && t.PublishedBy == viewer,
		PublishedBy:            t.Publisher,
		PublisherProfilePublic: t.PublisherProfilePublic,
		PublisherPictureURL:    t.PublisherPictureURL,
		PublishedAt:            publishedAt,
		Props:                  props,
		Prop:                   propKindOptional(t.Prop),
		ID:                     ID(t.ID),
		Name:                   pgText(t.Name),
		Siteswap:               siteswap,
		Description:            pgText(t.Description),
		Difficulty:             pgInt2Optional(t.Difficulty),
		NumProps:               pgInt2Optional(t.NumProps),
		Owned:                  t.OwnerID == viewer,
		CreatedAt:              Time(t.CreatedAt),
		UpdatedAt:              Time(t.UpdatedAt),
		Pattern:                toTrickPattern(t.Pattern),
		Animation:              service.DecodeAnimation(t.Animation),
	}
}

// The bodies of the trick routes (internal/apiwire).
type (
	trickBody         = apiwire.TrickBody
	trickPattern      = apiwire.TrickPattern
	siteswapTrickBody = apiwire.SiteswapTrickBody
)

// TrickInput is apiwire.TrickInput, a trick's editable metadata.
type TrickInput = apiwire.TrickInput

// trickFields is the service's view of a trick's metadata, a blank
// description none.
func trickFields(b TrickInput) service.TrickFields {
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
		Prop:        propKind(b.Prop),
	}
}

type communityMergePreviewBody struct {
	Source              trickBody `json:"source"`
	Target              trickBody `json:"target"`
	Links               int64     `json:"links"`
	References          int64     `json:"references"`
	ListEntries         int64     `json:"listEntries"`
	CombinedListEntries int64     `json:"combinedListEntries"`
	PracticeRecords     int64     `json:"practiceRecords"`
}

type publicationMatchBody struct {
	ID     ID      `json:"id"`
	Name   *string `json:"name"`
	Props  *int16  `json:"props"`
	CanUse bool    `json:"canUse,omitempty" doc:"Whether this entry can replace the private trick"`
}

type publicationPreviewBody struct {
	Name    string                 `json:"name" doc:"Suggested public name"`
	Matches []publicationMatchBody `json:"matches" nullable:"false" doc:"Public tricks with the same siteswap or a similar name"`
}

// trickGroupBody is tricks that share a pattern.
type trickGroupBody struct {
	Pattern string      `json:"pattern" doc:"The canonical rotation their siteswaps share"`
	Tricks  []trickBody `json:"tricks" nullable:"false"`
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
	PreviewPublication(ctx context.Context, author dbgen.User, id pgtype.UUID) (service.PublicationPreview, error)
	UseCommunity(ctx context.Context, owner, source, target pgtype.UUID) (dbgen.Trick, error)
	GetDetail(ctx context.Context, user, id pgtype.UUID) (dbgen.Trick, error)
	Publish(ctx context.Context, author dbgen.User, id pgtype.UUID, name, description string, selected ...pgtype.UUID) (dbgen.Trick, error)
	WithdrawPublication(ctx context.Context, author, id pgtype.UUID) (dbgen.Trick, error)
	Create(ctx context.Context, owner, id pgtype.UUID, f service.TrickFields) (dbgen.Trick, error)
	List(ctx context.Context, owner pgtype.UUID) ([]dbgen.Trick, error)
	Library(ctx context.Context, user pgtype.UUID) ([]dbgen.Trick, error)
	ArchivedLibrary(ctx context.Context, user pgtype.UUID) ([]dbgen.Trick, error)
	CommunityPropCounts(ctx context.Context) ([]int16, error)
	CommunityCatalog(ctx context.Context, viewer pgtype.UUID, p service.CommunityCatalogParams) ([]dbgen.ListCommunityCatalogRow, error)
	WeeklyTrick(ctx context.Context, viewer pgtype.UUID, now time.Time) (dbgen.GetWeeklyCommunityTrickRow, error)
	AddCommunityTrick(ctx context.Context, viewer, id pgtype.UUID) error
	AddCommunityBasics(ctx context.Context, viewer pgtype.UUID) error
	LibraryEntry(ctx context.Context, user, id pgtype.UUID) (dbgen.TrickLibrary, error)
	HasData(ctx context.Context, user, id pgtype.UUID) (bool, error)
	Records(ctx context.Context, user, id pgtype.UUID) ([]dbgen.PatternRecord, error)
	SetLibraryArchived(ctx context.Context, user, id pgtype.UUID, archived bool) (dbgen.TrickLibrary, error)
	ListReadable(ctx context.Context, user pgtype.UUID) ([]dbgen.Trick, error)
	FindForSiteswap(ctx context.Context, owner pgtype.UUID, notation string) (dbgen.Trick, error)
	SamePattern(ctx context.Context, owner pgtype.UUID, notation string) ([]dbgen.Trick, error)
	Duplicates(ctx context.Context, owner pgtype.UUID) ([]service.TrickPatternGroup, error)
	Graph(ctx context.Context, user pgtype.UUID, everyReadable bool) (service.TrickGraph, error)
	GetReadable(ctx context.Context, user, id pgtype.UUID) (dbgen.Trick, error)
	Rename(ctx context.Context, owner, id pgtype.UUID, name string) (dbgen.Trick, error)
	SetAnimation(ctx context.Context, owner, id pgtype.UUID, a *service.TrickAnimation) (dbgen.Trick, error)
	UpdateAs(ctx context.Context, user dbgen.User, id pgtype.UUID, f service.TrickFields) (dbgen.Trick, error)
	Delete(ctx context.Context, owner, id pgtype.UUID) error
	Merge(ctx context.Context, owner, target pgtype.UUID, sources []pgtype.UUID, f service.TrickFields) (dbgen.Trick, error)
	PreviewCommunityMerge(ctx context.Context, moderator dbgen.User, source, target pgtype.UUID) (service.CommunityMergePreview, error)
	MergeCommunity(ctx context.Context, moderator dbgen.User, source, target pgtype.UUID) (dbgen.Trick, error)
	SharedCommunityMatches(ctx context.Context, viewer, id pgtype.UUID) ([]service.PublicationMatch, error)
	Fork(ctx context.Context, user, id, newID pgtype.UUID) (dbgen.Trick, error)
	ListLinks(ctx context.Context, user, trickID pgtype.UUID) ([]dbgen.TrickLink, error)
	AddLink(ctx context.Context, owner, trickID, id pgtype.UUID, kind dbgen.LinkKind, url string, label *string, startSeconds *int32) (dbgen.TrickLink, error)
	SetLinkStart(ctx context.Context, owner, trickID, linkID pgtype.UUID, startSeconds *int32) (dbgen.TrickLink, error)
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

type trickListAccessPath struct {
	ID     ID `path:"id"`
	ListID ID `query:"listId" doc:"The list the trick is being read from"`
}

func toPublicationMatchBody(match service.PublicationMatch) publicationMatchBody {
	return publicationMatchBody{ID: ID(match.ID), Name: pgText(match.Name), Props: pgInt2Optional(pgtype.Int2{Int16: match.NumProps, Valid: match.NumProps > 0}), CanUse: match.CanUse}
}

type linkBody struct {
	Private      bool    `json:"private,omitempty"`
	ID           ID      `json:"id"`
	Kind         string  `json:"kind" enum:"source,media" doc:"source: where the trick is documented or taught; media: an animation or video of it"`
	URL          string  `json:"url"`
	Label        *string `json:"label"`
	StartSeconds *int32  `json:"startSeconds,omitempty"`
}

func toLinkBody(l dbgen.TrickLink) linkBody {
	return linkBody{Private: !l.IsPublic, ID: ID(l.ID), Kind: string(l.Kind), URL: l.Url, Label: pgText(l.Label), StartSeconds: pgInt4Optional(l.StartSeconds)}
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
	// A trick's own page also says whether the viewer keeps data on it.
	respondDetail := func(ctx context.Context, viewer pgtype.UUID, t dbgen.Trick, err error) (*output[trickBody], error) {
		res, err := respondTrick(ctx, viewer, t, err)
		if err != nil || !viewer.Valid || res.Body.Owned || res.Body.Community {
			return res, err
		}
		if res.Body.HasMyData, err = tricks.HasData(ctx, viewer, t.ID); err != nil {
			return nil, serviceErrStatus(err)
		}
		return res, nil
	}

	huma.Register(api, huma.Operation{
		OperationID:   "create-trick",
		Method:        http.MethodPost,
		Path:          "/tricks",
		Summary:       "Create a trick",
		DefaultStatus: http.StatusCreated,
		Middlewares:   requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		Body apiwire.CreateTrickRequest
	}) (*output[trickBody], error) {
		user := currentUser(ctx)
		trick, err := tricks.Create(ctx, user.ID, input.Body.ID.UUID(), trickFields(input.Body.TrickInput))
		return respondTrick(ctx, user.ID, trick, err)
	})

	huma.Register(api, huma.Operation{
		OperationID: "list-tricks",
		Method:      http.MethodGet,
		Path:        "/tricks",
		Summary:     "List owned, library, or readable tricks",
		Description: "Requires Bearer authentication. Defaults to the signed-in user's own tricks.",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		Scope string `query:"scope" enum:"owned,library,archived,readable" default:"owned" doc:"owned: the user's own tricks. library: the user's active library. archived: the user's archive. readable: readable tricks available in pickers"`
	}) (*output[[]trickBody], error) {
		user := currentUser(ctx)
		load := tricks.List
		switch input.Scope {
		case "library":
			load = tricks.Library
		case "archived":
			load = tricks.ArchivedLibrary
		case "readable":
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

	type communityCatalogItem struct {
		Trick     trickBody `json:"trick"`
		InLibrary bool      `json:"inLibrary" doc:"The viewer has a membership, which may be archived"`
		Archived  bool      `json:"archived"`
	}
	type communityCatalogBody struct {
		Tricks     []communityCatalogItem `json:"tricks" nullable:"false"`
		Total      int64                  `json:"total" doc:"How many tricks match, on every page"`
		PropCounts []int16                `json:"propCounts,omitempty"`
	}

	huma.Register(api, huma.Operation{
		OperationID: "list-community-tricks",
		Method:      http.MethodGet,
		Path:        "/tricks/community",
		Summary:     "Browse the community catalog, by popularity unless sorted otherwise",
		Middlewares: optionalAuth(auth),
	}, func(ctx context.Context, input *struct {
		Search     string  `query:"q" maxLength:"100" doc:"Search by name or notation"`
		Props      []int16 `query:"props" doc:"Comma-separated prop counts"`
		Difficulty []int16 `query:"difficulty" maxItems:"2" doc:"One difficulty or an inclusive minimum and maximum"`
		Sort       string  `query:"sort" enum:"popularity,-popularity,name,-name,siteswap,-siteswap,props,-props,difficulty,-difficulty" default:"-popularity" doc:"The column to sort by, '-' first for descending"`
		Limit      int32   `query:"limit" minimum:"1" maximum:"100" default:"24"`
		Offset     int32   `query:"offset" minimum:"0" default:"0"`
	}) (*output[communityCatalogBody], error) {
		user, _ := UserFromContext(ctx)
		var minDifficulty, maxDifficulty int16
		if n := len(input.Difficulty); n > 0 {
			minDifficulty, maxDifficulty = input.Difficulty[0], input.Difficulty[n-1]
			if minDifficulty < 1 || maxDifficulty > 10 || minDifficulty > maxDifficulty {
				return nil, huma.Error422UnprocessableEntity("difficulty must be an increasing range from 1 to 10")
			}
		}
		rows, err := tricks.CommunityCatalog(ctx, user.ID, service.CommunityCatalogParams{
			Search: input.Search, Props: input.Props, MinDifficulty: minDifficulty, MaxDifficulty: maxDifficulty,
			SortBy: strings.TrimPrefix(input.Sort, "-"), Descending: strings.HasPrefix(input.Sort, "-"),
			Limit: input.Limit, Offset: input.Offset,
		})
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		var total int64
		if len(rows) > 0 {
			total = rows[0].Total
		}
		bodies, err := trickBodies(ctx, tricks, user.ID, mapAll(rows, func(r dbgen.ListCommunityCatalogRow) dbgen.Trick {
			return r.Trick
		}))
		if err != nil {
			return nil, err
		}
		items := make([]communityCatalogItem, len(bodies))
		for i, body := range bodies {
			items[i] = communityCatalogItem{Trick: body, InLibrary: rows[i].InLibrary, Archived: rows[i].Archived}
		}
		counts, err := tricks.CommunityPropCounts(ctx)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return respond(communityCatalogBody{Tricks: items, Total: total, PropCounts: counts}), nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "get-weekly-community-trick",
		Method:      http.MethodGet,
		Path:        "/tricks/community/weekly",
		Summary:     "The community's trick of the week",
		Description: "The same public trick for everyone from Monday 00:00 UTC to the next.",
		Errors:      []int{http.StatusNotFound},
		Middlewares: optionalAuth(auth),
	}, func(ctx context.Context, _ *struct{}) (*output[communityCatalogItem], error) {
		user, _ := UserFromContext(ctx)
		row, err := tricks.WeeklyTrick(ctx, user.ID, time.Now())
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		bodies, err := trickBodies(ctx, tricks, user.ID, []dbgen.Trick{row.Trick})
		if err != nil {
			return nil, err
		}
		return respond(communityCatalogItem{Trick: bodies[0], InLibrary: row.InLibrary, Archived: row.Archived}), nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "add-community-basics",
		Method:      http.MethodPost,
		Path:        "/tricks/community/basics",
		Summary:     "Add the community starter tricks to the library",
		Errors:      []int{http.StatusNotFound},
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, _ *struct{}) (*struct{}, error) {
		return done(tricks.AddCommunityBasics(ctx, currentUser(ctx).ID))
	})

	// The user's own trick for a pattern, if they have one: lets pattern
	// pages (siteswap info, ...) show which lists already hold it without
	// creating a trick just to look.
	huma.Register(api, huma.Operation{
		OperationID: "find-trick-for-siteswap",
		Method:      http.MethodGet,
		Path:        "/tricks/for-siteswap",
		Summary:     "Find the user's trick for a siteswap",
		Description: "Requires Bearer authentication. Finds the signed-in user's trick matching the given siteswap notation, if any.",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		Siteswap string `query:"siteswap" required:"true" minLength:"1" example:"531" doc:"Siteswap notation"`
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
		Description: "Requires Bearer authentication. Lists all of the user's tricks that share the same canonical siteswap rotation.",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		Siteswap string `query:"siteswap" required:"true" minLength:"1" example:"531" doc:"Siteswap notation"`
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
		Description: "Returns a readable trick by UUID. A merged trick resolves to the surviving trick if the caller can read it.",
		Middlewares: optionalAuth(auth),
		Extensions:  mcpExposed,
	}, func(ctx context.Context, input *idPath) (*output[trickBody], error) {
		user, _ := UserFromContext(ctx)
		trick, err := tricks.GetDetail(ctx, user.ID, input.ID.UUID())
		return respondDetail(ctx, user.ID, trick, err)
	})

	huma.Register(api, huma.Operation{
		OperationID: "get-trick-from-list",
		Method:      http.MethodGet,
		Path:        "/lists/{id}/tricks/{trickId}",
		Summary:     "Get a trick from a readable list",
		Middlewares: optionalAuth(auth),
	}, func(ctx context.Context, input *listTrickPath) (*output[trickBody], error) {
		user, _ := UserFromContext(ctx)
		ctx = service.WithTrickListAccess(ctx, input.ID.UUID())
		trick, err := tricks.GetDetail(ctx, user.ID, input.TrickID.UUID())
		return respondDetail(ctx, user.ID, trick, err)
	})

	type trickLibraryBody struct {
		Archived bool `json:"archived"`
	}

	huma.Register(api, huma.Operation{
		OperationID: "get-trick-library-entry",
		Method:      http.MethodGet,
		Path:        "/tricks/{id}/library",
		Summary:     "Get the viewer's library entry for a trick",
		Errors:      []int{http.StatusNotFound},
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*output[trickLibraryBody], error) {
		entry, err := tricks.LibraryEntry(ctx, currentUser(ctx).ID, input.ID.UUID())
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return respond(trickLibraryBody{Archived: entry.ArchivedAt.Valid}), nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "add-community-trick-to-library",
		Method:      http.MethodPost,
		Path:        "/tricks/{id}/library",
		Summary:     "Add a community trick to the library or restore it from the archive",
		Errors:      []int{http.StatusNotFound},
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*struct{}, error) {
		return done(tricks.AddCommunityTrick(ctx, currentUser(ctx).ID, input.ID.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID: "set-trick-library-archived",
		Method:      http.MethodPut,
		Path:        "/tricks/{id}/library",
		Summary:     "Archive or restore the viewer's existing library entry",
		Errors:      []int{http.StatusNotFound},
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body trickLibraryBody
	}) (*output[trickLibraryBody], error) {
		entry, err := tricks.SetLibraryArchived(ctx, currentUser(ctx).ID, input.ID.UUID(), input.Body.Archived)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return respond(trickLibraryBody{Archived: entry.ArchivedAt.Valid}), nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "preview-trick-publication",
		Method:      http.MethodGet,
		Path:        "/tricks/{id}/publication",
		Summary:     "Preview publication and find community matches",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*output[publicationPreviewBody], error) {
		preview, err := tricks.PreviewPublication(ctx, currentUser(ctx), input.ID.UUID())
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return respond(publicationPreviewBody{
			Name:    preview.Name,
			Matches: mapAll(preview.Matches, toPublicationMatchBody),
		}), nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "publish-trick",
		Method:      http.MethodPost,
		Path:        "/tricks/{id}/publication",
		Summary:     "Publish a trick to the community catalog",
		Errors:      []int{http.StatusForbidden, http.StatusNotFound, http.StatusConflict, http.StatusTooManyRequests},
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			PublicLinkIDs []ID   `json:"publicLinkIds,omitempty"`
			Name          string `json:"name" maxLength:"256" doc:"Proposed community name. Can be empty for a siteswap-only trick"`
			Description   string `json:"description" maxLength:"500" doc:"Public description. Required for a variation"`
		}
	}) (*output[trickBody], error) {
		user := currentUser(ctx)
		trick, err := tricks.Publish(ctx, user, input.ID.UUID(), input.Body.Name, input.Body.Description, mapAll(input.Body.PublicLinkIDs, ID.UUID)...)
		return respondTrick(ctx, user.ID, trick, err)
	})

	huma.Register(api, huma.Operation{
		OperationID: "unpublish-trick",
		Method:      http.MethodDelete,
		Path:        "/tricks/{id}/publication",
		Summary:     "Return a published trick to its private owner",
		Errors:      []int{http.StatusForbidden, http.StatusNotFound, http.StatusConflict},
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*output[trickBody], error) {
		user := currentUser(ctx)
		trick, err := tricks.WithdrawPublication(ctx, user.ID, input.ID.UUID())
		return respondTrick(ctx, user.ID, trick, err)
	})

	huma.Register(api, huma.Operation{
		OperationID: "use-community-trick",
		Method:      http.MethodPost,
		Path:        "/tricks/{id}/use-community",
		Summary:     "Replace a private trick with its community version",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			TargetID ID `json:"targetId" doc:"The community trick to keep"`
		}
	}) (*output[trickBody], error) {
		user := currentUser(ctx)
		trick, err := tricks.UseCommunity(ctx, user.ID, input.ID.UUID(), input.Body.TargetID.UUID())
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
		trick, err := tricks.UpdateAs(ctx, user, input.ID.UUID(), trickFields(input.Body))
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
		trick, err := tricks.Merge(ctx, user.ID, input.ID.UUID(), mapAll(input.Body.Sources, ID.UUID), trickFields(input.Body.TrickInput))
		return respondTrick(ctx, user.ID, trick, err)
	})

	huma.Register(api, huma.Operation{
		OperationID: "preview-community-merge",
		Method:      http.MethodGet,
		Path:        "/tricks/{id}/community-merge",
		Summary:     "Preview a community trick merge as a moderator",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID       ID `path:"id"`
		TargetID ID `query:"targetId" required:"true" doc:"The community trick that stays"`
	}) (*output[communityMergePreviewBody], error) {
		user := currentUser(ctx)
		preview, err := tricks.PreviewCommunityMerge(ctx, user, input.ID.UUID(), input.TargetID.UUID())
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return respond(communityMergePreviewBody{
			Source: toTrickBody(preview.Source, user.ID), Target: toTrickBody(preview.Target, user.ID),
			Links: preview.Impact.Links, References: preview.Impact.TrickReferences, ListEntries: preview.Impact.ListEntries,
			CombinedListEntries: preview.Impact.CombinedListEntries, PracticeRecords: preview.Impact.PracticeRecords,
		}), nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "merge-community-tricks",
		Method:      http.MethodPost,
		Path:        "/tricks/{id}/community-merge",
		Summary:     "Merge a community trick into another as a moderator",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			TargetID ID `json:"targetId" doc:"The community trick that stays"`
		}
	}) (*output[trickBody], error) {
		user := currentUser(ctx)
		trick, err := tricks.MergeCommunity(ctx, user, input.ID.UUID(), input.Body.TargetID.UUID())
		return respondTrick(ctx, user.ID, trick, err)
	})

	huma.Register(api, huma.Operation{
		OperationID: "list-trick-community-matches",
		Method:      http.MethodGet,
		Path:        "/tricks/{id}/community-matches",
		Summary:     "Find community alternatives to copying a trick",
		Middlewares: optionalAuth(auth),
	}, func(ctx context.Context, input *trickListAccessPath) (*output[[]publicationMatchBody], error) {
		ctx = service.WithTrickListAccess(ctx, input.ListID.UUID())
		user, _ := UserFromContext(ctx)
		return renderAll(toPublicationMatchBody)(tricks.SharedCommunityMatches(ctx, user.ID, input.ID.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID:   "copy-trick",
		Method:        http.MethodPost,
		Path:          "/tricks/{id}/copy",
		Summary:       "Copy a trick into the user's own",
		DefaultStatus: http.StatusCreated,
		Middlewares:   requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID     ID `path:"id"`
		ListID ID `query:"listId"`
		Body   struct {
			ID NewID `json:"id" doc:"Client-generated UUIDv7 for the copy"`
		}
	}) (*output[trickBody], error) {
		user := currentUser(ctx)
		ctx = service.WithTrickListAccess(ctx, input.ListID.UUID())
		trick, err := tricks.Fork(ctx, user.ID, input.ID.UUID(), input.Body.ID.UUID())
		return respondTrick(ctx, user.ID, trick, err)
	})

	huma.Register(api, huma.Operation{
		OperationID: "list-trick-links",
		Method:      http.MethodGet,
		Path:        "/tricks/{id}/links",
		Summary:     "List a trick's links",
		Middlewares: optionalAuth(auth),
	}, func(ctx context.Context, input *trickListAccessPath) (*output[[]linkBody], error) {
		user, _ := UserFromContext(ctx)
		ctx = service.WithTrickListAccess(ctx, input.ListID.UUID())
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
			ID           NewID   `json:"id"`
			Kind         string  `json:"kind" enum:"source,media"`
			URL          string  `json:"url" format:"uri" pattern:"^https?://"`
			Label        *string `json:"label,omitempty"`
			StartSeconds *int32  `json:"startSeconds,omitempty" minimum:"0"`
		}
	}) (*output[linkBody], error) {
		label := input.Body.Label
		if label != nil && strings.TrimSpace(*label) == "" {
			label = nil
		}
		return render(toLinkBody)(tricks.AddLink(ctx, currentUser(ctx).ID, input.ID.UUID(), input.Body.ID.UUID(),
			dbgen.LinkKind(input.Body.Kind), input.Body.URL, label, input.Body.StartSeconds))
	})

	huma.Register(api, huma.Operation{
		OperationID: "set-trick-link-start",
		Method:      http.MethodPut,
		Path:        "/tricks/{id}/links/{linkId}/start",
		Summary:     "Set or clear a media link's start time",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID     ID `path:"id"`
		LinkID ID `path:"linkId"`
		Body   struct {
			StartSeconds *int32 `json:"startSeconds" nullable:"true" minimum:"0"`
		}
	}) (*output[linkBody], error) {
		return render(toLinkBody)(tricks.SetLinkStart(ctx, currentUser(ctx).ID, input.ID.UUID(), input.LinkID.UUID(), input.Body.StartSeconds))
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
	}, func(ctx context.Context, input *trickListAccessPath) (*output[[]referenceBody], error) {
		user, _ := UserFromContext(ctx)
		ctx = service.WithTrickListAccess(ctx, input.ListID.UUID())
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
