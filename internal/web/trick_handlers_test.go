package web

import (
	"context"
	"net/http"
	"testing"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/humatest"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/limits"
	"github.com/gottschali/go-juggle/internal/service"
)

func TestPublicationRoutes(t *testing.T) {
	path := "/tricks/" + testTrick + "/publication"
	api := newTrickAPI(t, &fakeTricks{})
	preview := api.Get(path, testSession)
	require.Equal(t, http.StatusOK, preview.Code, "%s", preview.Body)
	assert.Equal(t, "Cascade", decodeBody[map[string]any](t, preview)["name"])
	body := map[string]any{"name": "Cascade", "description": "An even rhythm."}
	saved := api.Post(path, testSession, body)
	require.Equal(t, http.StatusOK, saved.Code, "%s", saved.Body)
	assert.Equal(t, true, decodeBody[map[string]any](t, saved)["community"])

	limited := newTrickAPI(t, &fakeTricks{err: limits.RateError{
		Action: "publishing tricks", Scope: "for your account", Capacity: 10, Window: 24 * time.Hour, RetryAfter: time.Minute,
	}}).Post(path, testSession, body)
	require.Equal(t, http.StatusTooManyRequests, limited.Code, "%s", limited.Body)
	assert.Equal(t, "60", limited.Header().Get("Retry-After"))
}

// text is s, or "-" for none, so a recorded call shows a nil pointer.
func text(s *string) string {
	if s == nil {
		return "-"
	}
	return *s
}

// fakeTricks stands in for the trick service, and the list service's one
// call. Each call is recorded; err is what every call that can fail
// answers with.
type fakeTricks struct {
	callLog
	err error
}

func (f *fakeTricks) Views(_ context.Context, list []dbgen.Trick) ([]service.TrickView, error) {
	return mapAll(list, func(t dbgen.Trick) service.TrickView { return service.TrickView{Trick: t, Siteswap: "531"} }), nil
}

func (f *fakeTricks) View(_ context.Context, t dbgen.Trick) (service.TrickView, error) {
	return service.TrickView{Trick: t}, nil
}

func (f *fakeTricks) PreviewPublication(_ context.Context, _ dbgen.User, id pgtype.UUID) (service.PublicationPreview, error) {
	f.record("PreviewPublication", id)
	return service.PublicationPreview{Name: "Cascade"}, f.err
}

func (f *fakeTricks) GetDetail(ctx context.Context, user, id pgtype.UUID) (dbgen.Trick, error) {
	return f.GetReadable(ctx, user, id)
}

func (f *fakeTricks) WithdrawPublication(_ context.Context, author, id pgtype.UUID) (dbgen.Trick, error) {
	f.record("WithdrawPublication", id)
	return dbgen.Trick{ID: id, OwnerID: author, Visibility: dbgen.TrickVisibilityPrivate}, f.err
}

func (f *fakeTricks) UseCommunity(_ context.Context, _ pgtype.UUID, source, target pgtype.UUID) (dbgen.Trick, error) {
	f.record("UseCommunity", source, target)
	return dbgen.Trick{ID: target, Visibility: dbgen.TrickVisibilityPublic}, f.err
}

func (f *fakeTricks) Publish(_ context.Context, _ dbgen.User, id pgtype.UUID, name, description string, selected ...pgtype.UUID) (dbgen.Trick, error) {
	f.record("Publish", id, name, description)
	return dbgen.Trick{ID: id, Visibility: dbgen.TrickVisibilityPublic}, f.err
}

func (f *fakeTricks) Create(_ context.Context, _, id pgtype.UUID, fields service.TrickFields) (dbgen.Trick, error) {
	f.record("Create", id, text(fields.Name), fields.Siteswap, text(fields.Description))
	return dbgen.Trick{ID: id, OwnerID: testUser}, f.err
}

func (f *fakeTricks) List(context.Context, pgtype.UUID) ([]dbgen.Trick, error) {
	f.record("List")
	return []dbgen.Trick{{ID: mustID(testTrick), OwnerID: testUser}}, f.err
}

func (f *fakeTricks) Library(_ context.Context, _ pgtype.UUID) ([]dbgen.Trick, error) {
	f.record("Library")
	return nil, f.err
}

func (f *fakeTricks) CommunityPropCounts(context.Context) ([]int16, error) {
	return nil, nil
}

func (f *fakeTricks) CommunityCatalog(context.Context, pgtype.UUID, service.CommunityCatalogParams) ([]dbgen.ListCommunityCatalogRow, error) {
	return nil, f.err
}

func (f *fakeTricks) WeeklyTrick(context.Context, pgtype.UUID, time.Time) (dbgen.GetWeeklyCommunityTrickRow, error) {
	return dbgen.GetWeeklyCommunityTrickRow{}, f.err
}

func (f *fakeTricks) AddCommunityTrick(context.Context, pgtype.UUID, pgtype.UUID) error {
	return f.err
}

func (f *fakeTricks) AddCommunityBasics(context.Context, pgtype.UUID) error { return f.err }

func (f *fakeTricks) ArchivedLibrary(ctx context.Context, user pgtype.UUID) ([]dbgen.Trick, error) {
	return f.Library(ctx, user)
}

func (f *fakeTricks) LibraryEntry(context.Context, pgtype.UUID, pgtype.UUID) (dbgen.TrickLibrary, error) {
	return dbgen.TrickLibrary{}, f.err
}

func (f *fakeTricks) Records(context.Context, pgtype.UUID, pgtype.UUID) ([]dbgen.PatternRecord, error) {
	return nil, f.err
}

func (f *fakeTricks) HasData(context.Context, pgtype.UUID, pgtype.UUID) (bool, error) {
	return false, f.err
}

func (f *fakeTricks) SetLibraryArchived(_ context.Context, _, _ pgtype.UUID, archived bool) (dbgen.TrickLibrary, error) {
	return dbgen.TrickLibrary{ArchivedAt: pgtype.Timestamptz{Valid: archived}}, f.err
}

func (f *fakeTricks) ListReadable(context.Context, pgtype.UUID) ([]dbgen.Trick, error) {
	f.record("ListReadable")
	return nil, f.err
}

func (f *fakeTricks) FindForSiteswap(_ context.Context, _ pgtype.UUID, notation string) (dbgen.Trick, error) {
	f.record("FindForSiteswap", notation)
	return dbgen.Trick{ID: mustID(testTrick)}, f.err
}

func (f *fakeTricks) SamePattern(_ context.Context, _ pgtype.UUID, notation string) ([]dbgen.Trick, error) {
	f.record("SamePattern", notation)
	return []dbgen.Trick{{ID: mustID(testTrick)}}, f.err
}

func (f *fakeTricks) Duplicates(context.Context, pgtype.UUID) ([]service.TrickPatternGroup, error) {
	f.record("Duplicates")
	return []service.TrickPatternGroup{{Pattern: "531", Tricks: []dbgen.Trick{{ID: mustID(testTrick)}}}}, f.err
}

func (f *fakeTricks) Graph(_ context.Context, _ pgtype.UUID, everyReadable bool) (service.TrickGraph, error) {
	f.record("Graph", everyReadable)
	return service.TrickGraph{
		Tricks: []service.TrickView{{ID: mustID(testTrick)}},
		Edges:  []dbgen.ListReferencesTouchingRow{{Kind: dbgen.RefKindPrerequisite}},
	}, f.err
}

func (f *fakeTricks) GetReadable(_ context.Context, user, id pgtype.UUID) (dbgen.Trick, error) {
	f.record("GetReadable", user.Valid, id)
	return dbgen.Trick{ID: id}, f.err
}

func (f *fakeTricks) Rename(_ context.Context, _, id pgtype.UUID, name string) (dbgen.Trick, error) {
	f.record("Rename", id, name)
	return dbgen.Trick{ID: id}, f.err
}

func (f *fakeTricks) SetAnimation(_ context.Context, _, id pgtype.UUID, a *service.TrickAnimation) (dbgen.Trick, error) {
	preset := "-"
	if a != nil {
		preset = text(a.Preset)
	}
	f.record("SetAnimation", id, preset)
	raw, err := service.EncodeAnimation(a)
	if err != nil {
		return dbgen.Trick{}, err
	}
	return dbgen.Trick{ID: id, Animation: raw}, f.err
}

func (f *fakeTricks) UpdateAs(_ context.Context, _ dbgen.User, id pgtype.UUID, fields service.TrickFields) (dbgen.Trick, error) {
	f.record("Update", id, text(fields.Name), fields.Siteswap)
	return dbgen.Trick{ID: id}, f.err
}

func (f *fakeTricks) Delete(_ context.Context, _, id pgtype.UUID) error {
	f.record("Delete", id)
	return f.err
}

func (f *fakeTricks) PreviewCommunityMerge(_ context.Context, moderator dbgen.User, source, target pgtype.UUID) (service.CommunityMergePreview, error) {
	f.record("PreviewCommunityMerge", moderator.Role, source, target)
	return service.CommunityMergePreview{
		Source: service.TrickView{Trick: dbgen.Trick{ID: source}},
		Target: service.TrickView{Trick: dbgen.Trick{ID: target}},
	}, f.err
}

func (f *fakeTricks) MergeCommunity(_ context.Context, moderator dbgen.User, _, target pgtype.UUID) (dbgen.Trick, error) {
	f.record("MergeCommunity", moderator.Role, target)
	return dbgen.Trick{ID: target, Visibility: dbgen.TrickVisibilityPublic}, f.err
}

func (f *fakeTricks) SharedCommunityMatches(_ context.Context, _, id pgtype.UUID) ([]service.PublicationMatch, error) {
	f.record("SharedCommunityMatches", id)
	return nil, f.err
}

func (f *fakeTricks) Merge(_ context.Context, _, target pgtype.UUID, sources []pgtype.UUID, _ service.TrickFields) (dbgen.Trick, error) {
	f.record("Merge", target, len(sources))
	return dbgen.Trick{ID: target}, f.err
}

func (f *fakeTricks) Fork(_ context.Context, _, id, newID pgtype.UUID) (dbgen.Trick, error) {
	f.record("Fork", id, newID)
	return dbgen.Trick{ID: newID}, f.err
}

func (f *fakeTricks) ListLinks(_ context.Context, user, trickID pgtype.UUID) ([]dbgen.TrickLink, error) {
	f.record("ListLinks", user.Valid, trickID)
	return []dbgen.TrickLink{{Kind: dbgen.LinkKindSource, Url: "https://example.com"}}, f.err
}

func (f *fakeTricks) AddLink(_ context.Context, _, trickID, id pgtype.UUID, kind dbgen.LinkKind, url string, label *string, startSeconds *int32) (dbgen.TrickLink, error) {
	f.record("AddLink", trickID, id, kind, url, text(label))
	return dbgen.TrickLink{ID: id, Kind: kind, Url: url}, f.err
}

func (f *fakeTricks) SetLinkStart(_ context.Context, _, trickID, linkID pgtype.UUID, startSeconds *int32) (dbgen.TrickLink, error) {
	f.record("SetLinkStart", trickID, linkID)
	return dbgen.TrickLink{ID: linkID, Kind: dbgen.LinkKindMedia}, f.err
}

func (f *fakeTricks) RemoveLink(_ context.Context, _, trickID, linkID pgtype.UUID) error {
	f.record("RemoveLink", trickID, linkID)
	return f.err
}

func (f *fakeTricks) ListReferences(_ context.Context, user, trickID pgtype.UUID) ([]service.Reference, error) {
	f.record("ListReferences", user.Valid, trickID)
	return []service.Reference{
		{ID: mustID(testLog), Kind: dbgen.RefKindVariation, Target: service.TrickView{Trick: dbgen.Trick{ID: mustID(testTrick)}}},
		{ID: mustID(testList), Kind: dbgen.RefKindRelated, Incoming: true},
	}, f.err
}

func (f *fakeTricks) AddReference(_ context.Context, _, fromID, id, toID pgtype.UUID, kind dbgen.RefKind) (dbgen.TrickReference, error) {
	f.record("AddReference", fromID, id, toID, kind)
	return dbgen.TrickReference{}, f.err
}

func (f *fakeTricks) RemoveReference(_ context.Context, _, fromID, refID pgtype.UUID) error {
	f.record("RemoveReference", fromID, refID)
	return f.err
}

func (f *fakeTricks) GetNote(_ context.Context, _, trickID pgtype.UUID) (dbgen.TrickNote, error) {
	f.record("GetNote", trickID)
	return dbgen.TrickNote{}, f.err
}

func (f *fakeTricks) SetNote(_ context.Context, _, trickID pgtype.UUID, note *string, difficulty *int16) (dbgen.TrickNote, error) {
	d := "-"
	if difficulty != nil {
		d = string(rune('0' + *difficulty))
	}
	f.record("SetNote", trickID, text(note), d)
	return dbgen.TrickNote{}, f.err
}

func (f *fakeTricks) Containing(_ context.Context, _, trickID pgtype.UUID) ([]pgtype.UUID, error) {
	f.record("Containing", trickID)
	return []pgtype.UUID{mustID(testList)}, f.err
}

func newTrickAPI(t *testing.T, f *fakeTricks) humatest.TestAPI {
	return newTestAPI(t, func(api huma.API) { registerTrickRoutes(api, f, f, fakeAuth{}) })
}

// TestTrickRoutes covers how each trick route reads its request: the
// service call it makes, the requests it turns away before calling
// anything, and how a service's error becomes a status.
func TestTrickRoutes(t *testing.T) {
	const (
		link  = "01935f3b-7c4a-7def-8123-0123456789b0"
		other = "01935f3b-7c4a-7def-8123-0123456789b1"
	)
	var (
		trick   = "/tricks/" + testTrick
		get     = http.MethodGet
		post    = http.MethodPost
		sources = func(n int) []string {
			ids := make([]string, n)
			for i := range ids {
				ids[i] = other
			}
			return ids
		}
	)
	for _, tc := range []struct {
		routeCase
		err error
	}{
		{name: "creating a trick", method: post, path: "/tricks",
			body:   map[string]any{"id": testTrick, "name": "Cascade", "siteswap": "3", "description": "  "},
			status: http.StatusCreated, calls: []string{"Create " + testTrick + " Cascade 3 -"}},
		{name: "a trick with a v4 id", method: post, path: "/tricks",
			body: map[string]any{"id": testV4, "name": "Cascade"}, status: http.StatusUnprocessableEntity, problem: "body.id"},
		{name: "a trick with an empty name", method: post, path: "/tricks",
			body: map[string]any{"id": testTrick, "name": ""}, status: http.StatusUnprocessableEntity, problem: "body.name"},
		{name: "a trick too difficult", method: post, path: "/tricks",
			body: map[string]any{"id": testTrick, "name": "x", "difficulty": 11}, status: http.StatusUnprocessableEntity, problem: "body.difficulty"},
		{name: "a trick with no name or siteswap", method: post, path: "/tricks",
			body: map[string]any{"id": testTrick}, status: http.StatusUnprocessableEntity, calls: []string{"Create " + testTrick + " -  -"},
			err: service.ErrUnidentifiedTrick},
		{name: "a name in use", method: post, path: "/tricks",
			body: map[string]any{"id": testTrick, "name": "Cascade"}, status: http.StatusConflict,
			calls: []string{"Create " + testTrick + " Cascade  -"}, err: service.ErrTrickNameTaken},
		{name: "shared community matches signed out", method: get, path: trick + "/community-matches?listId=" + other,
			status: http.StatusOK, noAuth: true, calls: []string{"SharedCommunityMatches " + testTrick}},
		{name: "unpublish a trick", method: http.MethodDelete, path: trick + "/publication",
			status: http.StatusOK, calls: []string{"WithdrawPublication " + testTrick}},
		{name: "unpublish a trick others use", method: http.MethodDelete, path: trick + "/publication",
			status: http.StatusConflict, calls: []string{"WithdrawPublication " + testTrick}, err: service.ErrCommunityInUse},
		{name: "unpublish signed out", method: http.MethodDelete, path: trick + "/publication",
			status: http.StatusUnauthorized, noAuth: true},
		{name: "use the community version", method: post, path: trick + "/use-community",
			body: map[string]any{"targetId": other}, status: http.StatusOK, calls: []string{"UseCommunity " + testTrick + " " + other}},
		{name: "use the community version signed out", method: post, path: trick + "/use-community",
			body: map[string]any{"targetId": other}, status: http.StatusUnauthorized, noAuth: true},
		{name: "creating signed out", method: post, path: "/tricks", noAuth: true,
			body: map[string]any{"id": testTrick, "name": "x"}, status: http.StatusUnauthorized},

		{name: "the user's tricks", method: get, path: "/tricks", status: http.StatusOK, calls: []string{"List"}},
		{name: "the user's active library", method: get, path: "/tricks?scope=library", status: http.StatusOK, calls: []string{"Library"}},
		{name: "every readable trick", method: get, path: "/tricks?scope=readable", status: http.StatusOK, calls: []string{"ListReadable"}},
		{name: "a scope that is not one", method: get, path: "/tricks?scope=all", status: http.StatusUnprocessableEntity, problem: "query.scope"},
		{name: "listing fails", method: get, path: "/tricks", status: http.StatusInternalServerError, calls: []string{"List"},
			err: errBoom},

		{name: "the trick for a siteswap", method: get, path: "/tricks/for-siteswap?siteswap=531", status: http.StatusOK,
			calls: []string{"FindForSiteswap 531"}},
		{name: "no trick for a siteswap", method: get, path: "/tricks/for-siteswap?siteswap=531", status: http.StatusOK,
			calls: []string{"FindForSiteswap 531"}, err: service.ErrNotFound},
		{name: "a siteswap lookup that breaks", method: get, path: "/tricks/for-siteswap?siteswap=531", status: http.StatusInternalServerError,
			calls: []string{"FindForSiteswap 531"}, err: errBoom},
		{name: "a lookup without a siteswap", method: get, path: "/tricks/for-siteswap", status: http.StatusUnprocessableEntity, problem: "query.siteswap"},
		{name: "tricks of a pattern", method: get, path: "/tricks/same-pattern?siteswap=531", status: http.StatusOK,
			calls: []string{"SamePattern 531"}},
		{name: "tricks of a pattern that fails", method: get, path: "/tricks/same-pattern?siteswap=531", status: http.StatusUnprocessableEntity,
			calls: []string{"SamePattern 531"}, err: service.ErrInvalidSiteswap},
		{name: "duplicates", method: get, path: "/tricks/duplicates", status: http.StatusOK, calls: []string{"Duplicates"}},
		{name: "the graph", method: get, path: "/tricks/graph", status: http.StatusOK, calls: []string{"Graph false"}},
		{name: "the readable graph", method: get, path: "/tricks/graph?scope=readable", status: http.StatusOK, calls: []string{"Graph true"}},

		{name: "a trick", method: get, path: trick, status: http.StatusOK, calls: []string{"GetReadable true " + testTrick}},
		{name: "a trick signed out", method: get, path: trick, noAuth: true, status: http.StatusOK,
			calls: []string{"GetReadable false " + testTrick}},
		{name: "a private trick signed out", method: get, path: trick, noAuth: true, status: http.StatusNotFound,
			calls: []string{"GetReadable false " + testTrick}, err: service.ErrNotFound},
		{name: "a trick id that is not a uuid", method: get, path: "/tricks/up-next", status: http.StatusUnprocessableEntity, problem: "path.id"},
		{name: "setting how a trick is animated", method: http.MethodPut, path: trick + "/animation",
			body: map[string]any{"preset": "millsmess", "prop": "club"}, status: http.StatusOK, calls: []string{"SetAnimation " + testTrick + " millsmess"}},
		{name: "an animation with no settings", method: http.MethodPut, path: trick + "/animation",
			body: map[string]any{}, status: http.StatusOK, calls: []string{"SetAnimation " + testTrick + " -"}},
		{name: "an animation too fast", method: http.MethodPut, path: trick + "/animation",
			body: map[string]any{"tempo": 9}, status: http.StatusUnprocessableEntity, problem: "body.tempo"},
		{name: "an animation of unknown props", method: http.MethodPut, path: trick + "/animation",
			body: map[string]any{"prop": "chainsaw"}, status: http.StatusUnprocessableEntity, problem: "body.prop"},
		{name: "an animation preset that is no key", method: http.MethodPut, path: trick + "/animation",
			body: map[string]any{"preset": "Mills Mess"}, status: http.StatusUnprocessableEntity, problem: "body.preset"},
		{name: "animating someone else's trick", method: http.MethodPut, path: trick + "/animation",
			body: map[string]any{"preset": "cascade"}, status: http.StatusForbidden, calls: []string{"SetAnimation " + testTrick + " cascade"}, err: service.ErrForbidden},
		{name: "back to the default animation", method: http.MethodDelete, path: trick + "/animation",
			status: http.StatusOK, calls: []string{"SetAnimation " + testTrick + " -"}},
		{name: "renaming", method: http.MethodPatch, path: trick, body: map[string]any{"name": "Box"},
			status: http.StatusOK, calls: []string{"Rename " + testTrick + " Box"}},
		{name: "renaming to nothing", method: http.MethodPatch, path: trick, body: map[string]any{"name": ""},
			status: http.StatusUnprocessableEntity, problem: "body.name"},
		{name: "replacing", method: http.MethodPut, path: trick, body: map[string]any{"name": "Box", "siteswap": "441"},
			status: http.StatusOK, calls: []string{"Update " + testTrick + " Box 441"}},
		{name: "replacing someone else's", method: http.MethodPut, path: trick, body: map[string]any{"name": "Box"},
			status: http.StatusForbidden, calls: []string{"Update " + testTrick + " Box "}, err: service.ErrForbidden},
		{name: "deleting", method: http.MethodDelete, path: trick, status: http.StatusNoContent, calls: []string{"Delete " + testTrick}},

		{name: "merging", method: post, path: trick + "/merge", body: map[string]any{"sources": sources(2), "name": "Box"},
			status: http.StatusOK, calls: []string{"Merge " + testTrick + " 2"}},
		{name: "merging nothing", method: post, path: trick + "/merge", body: map[string]any{"sources": []string{}},
			status: http.StatusUnprocessableEntity, problem: "body.sources"},
		{name: "merging too many", method: post, path: trick + "/merge", body: map[string]any{"sources": sources(21)},
			status: http.StatusUnprocessableEntity, problem: "body.sources"},
		{name: "copying", method: post, path: trick + "/copy", body: map[string]any{"id": other},
			status: http.StatusCreated, calls: []string{"Fork " + testTrick + " " + other}},
		{name: "copying under a v4 id", method: post, path: trick + "/copy", body: map[string]any{"id": testV4},
			status: http.StatusUnprocessableEntity, problem: "body.id"},

		{name: "links", method: get, path: trick + "/links", status: http.StatusOK, calls: []string{"ListLinks true " + testTrick}},
		{name: "links signed out", method: get, path: trick + "/links", noAuth: true, status: http.StatusOK,
			calls: []string{"ListLinks false " + testTrick}},
		{name: "adding a link", method: post, path: trick + "/links",
			body:   map[string]any{"id": link, "kind": "media", "url": "https://example.com/v", "label": " "},
			status: http.StatusCreated, calls: []string{"AddLink " + testTrick + " " + link + " media https://example.com/v -"}},
		{name: "a link that is not http", method: post, path: trick + "/links",
			body:   map[string]any{"id": link, "kind": "media", "url": "ftp://example.com"},
			status: http.StatusUnprocessableEntity, problem: "body.url"},
		{name: "a link of a kind that is not one", method: post, path: trick + "/links",
			body:   map[string]any{"id": link, "kind": "ad", "url": "https://example.com"},
			status: http.StatusUnprocessableEntity, problem: "body.kind"},
		{name: "a link twice", method: post, path: trick + "/links",
			body:   map[string]any{"id": link, "kind": "source", "url": "https://example.com"},
			status: http.StatusConflict, calls: []string{"AddLink " + testTrick + " " + link + " source https://example.com -"}, err: service.ErrLinkExists},
		{name: "negative start", method: post, path: trick + "/links", body: map[string]any{"id": link, "kind": "media", "url": "https://example.com/v", "startSeconds": -1}, status: http.StatusUnprocessableEntity, problem: "body.startSeconds"},
		{name: "clear start", method: http.MethodPut, path: trick + "/links/" + link + "/start", body: map[string]any{"startSeconds": nil}, status: http.StatusOK, calls: []string{"SetLinkStart " + testTrick + " " + link}},
		{name: "removing a link", method: http.MethodDelete, path: trick + "/links/" + link,
			status: http.StatusNoContent, calls: []string{"RemoveLink " + testTrick + " " + link}},

		{name: "references", method: get, path: trick + "/references", status: http.StatusOK,
			calls: []string{"ListReferences true " + testTrick}},
		{name: "adding a reference", method: post, path: trick + "/references",
			body:   map[string]any{"id": link, "toTrickId": other, "kind": "prerequisite"},
			status: http.StatusCreated, calls: []string{"AddReference " + testTrick + " " + link + " " + other + " prerequisite"}},
		{name: "a reference of a kind that is not one", method: post, path: trick + "/references",
			body:   map[string]any{"id": link, "toTrickId": other, "kind": "enemy"},
			status: http.StatusUnprocessableEntity, problem: "body.kind"},
		{name: "a reference to itself", method: post, path: trick + "/references",
			body:   map[string]any{"id": link, "toTrickId": testTrick, "kind": "related"},
			status: http.StatusUnprocessableEntity, calls: []string{"AddReference " + testTrick + " " + link + " " + testTrick + " related"},
			err: service.ErrSelfReference},
		{name: "removing a reference", method: http.MethodDelete, path: trick + "/references/" + link,
			status: http.StatusNoContent, calls: []string{"RemoveReference " + testTrick + " " + link}},

		{name: "the note", method: get, path: trick + "/note", status: http.StatusOK, calls: []string{"GetNote " + testTrick}},
		{name: "the note signed out", method: get, path: trick + "/note", noAuth: true, status: http.StatusUnauthorized},
		{name: "setting the note", method: http.MethodPut, path: trick + "/note", body: map[string]any{"note": "slow", "difficulty": 7},
			status: http.StatusOK, calls: []string{"SetNote " + testTrick + " slow 7"}},
		{name: "a note's difficulty out of range", method: http.MethodPut, path: trick + "/note", body: map[string]any{"difficulty": 0},
			status: http.StatusUnprocessableEntity, problem: "body.difficulty"},
		{name: "the lists holding a trick", method: get, path: trick + "/lists", status: http.StatusOK,
			calls: []string{"Containing " + testTrick}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := &fakeTricks{err: tc.err}
			tc.run(t, newTrickAPI(t, f))
			assert.Equal(t, tc.calls, f.calls)
		})
	}
}

// TestTrickBodies checks what a trick is answered with: the view's
// siteswap, and whether the viewer owns it.
func TestScopedTrickDetailRoute(t *testing.T) {
	fake := &fakeTricks{}
	api := newTrickAPI(t, fake)
	result := api.Get("/lists/" + testList + "/tricks/" + testTrick)
	require.Equal(t, http.StatusOK, result.Code, "%s", result.Body)
	assert.Equal(t, []string{"GetReadable false " + testTrick}, fake.calls)
	badID := api.Get("/lists/invalid/tricks/" + testTrick)
	assert.Equal(t, http.StatusUnprocessableEntity, badID.Code)
}

func TestTrickBodies(t *testing.T) {
	resp := newTrickAPI(t, &fakeTricks{}).Get("/tricks", testSession)
	require.Equal(t, http.StatusOK, resp.Code, "body: %s", resp.Body.String())
	tricks := decodeBody[[]map[string]any](t, resp)
	require.Len(t, tricks, 1)
	assert.Equal(t, testTrick, tricks[0]["id"])
	assert.Equal(t, "531", tricks[0]["siteswap"])
	assert.Equal(t, true, tricks[0]["owned"])
}

// TestFindingATrickForASiteswap checks a missing trick is an empty answer
// and a found one is wrapped.
func TestFindingATrickForASiteswap(t *testing.T) {
	for name, tc := range map[string]struct {
		err   error
		found bool
	}{"found": {nil, true}, "missing": {service.ErrNotFound, false}} {
		t.Run(name, func(t *testing.T) {
			resp := newTrickAPI(t, &fakeTricks{err: tc.err}).Get("/tricks/for-siteswap?siteswap=531", testSession)
			require.Equal(t, http.StatusOK, resp.Code, "body: %s", resp.Body.String())
			body := decodeBody[map[string]any](t, resp)
			assert.Equal(t, tc.found, body["trick"] != nil, "body: %s", resp.Body.String())
		})
	}
}

// TestReferenceDirections checks each reference says which way it points.
func TestReferenceDirections(t *testing.T) {
	resp := newTrickAPI(t, &fakeTricks{}).Get("/tricks/"+testTrick+"/references", testSession)
	require.Equal(t, http.StatusOK, resp.Code, "body: %s", resp.Body.String())
	refs := decodeBody[[]map[string]any](t, resp)
	require.Len(t, refs, 2)
	assert.Equal(t, "outgoing", refs[0]["direction"])
	assert.Equal(t, "incoming", refs[1]["direction"])
}

// TestTrickDescriptionBlankIsNone checks a blank description is sent on
// as none.
func TestTrickDescriptionBlankIsNone(t *testing.T) {
	assert.Nil(t, trickFields(TrickInput{Description: new("  \n")}).Description)
	assert.Equal(t, "slow", *trickFields(TrickInput{Description: new("slow")}).Description)
}

// TestTrickAnimationOnTheWire checks a trick's stored animation reaches its
// body, and that a trick without one has none (the animator's defaults).
func TestTrickAnimationOnTheWire(t *testing.T) {
	raw, err := service.EncodeAnimation(&service.TrickAnimation{Preset: new("millsmess")})
	require.NoError(t, err)
	body := toTrickBody(service.TrickView{Animation: raw}, testUser)
	require.NotNil(t, body.Animation)
	assert.Equal(t, "millsmess", *body.Animation.Preset)
	assert.Nil(t, toTrickBody(service.TrickView{}, testUser).Animation)
}

func TestCommunityMergePreviewRoute(t *testing.T) {
	api := newTrickAPI(t, &fakeTricks{})
	path := "/tricks/" + testTrick + "/community-merge"
	target := "01935f3b-7c4a-7def-8123-0123456789ac"
	got := api.Get(path+"?targetId="+target, testSession)
	require.Equal(t, http.StatusOK, got.Code, "%s", got.Body)
	preview := decodeBody[communityMergePreviewBody](t, got)
	assert.Equal(t, ID(mustID(testTrick)), preview.Source.ID)
	assert.Equal(t, ID(mustID(target)), preview.Target.ID)
	assert.Equal(t, http.StatusUnprocessableEntity, api.Get(path, testSession).Code)
}
