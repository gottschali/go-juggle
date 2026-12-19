package web

import (
	"context"
	"net/http"
	"strings"
	"time"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5/pgtype"
)

type importLogBody struct {
	Metric      string    `json:"metric" enum:"catches,duration"`
	Value       float64   `json:"value" doc:"Catches, or a duration in seconds"`
	PerformedAt time.Time `json:"performedAt"`
	Prop        string    `json:"prop,omitempty" enum:"balls,clubs,rings,diabolo,poi,hoop,bounce,plates,other" doc:"What it was juggled with: the file's prop column, else the trick name's; absent when neither says"`
	Duplicate   bool      `json:"duplicate,omitempty" doc:"The trick already has this result logged (same metric, value, and day); ignored on import"`
}

type importTrickBody struct {
	Name            string          `json:"name"`
	Siteswap        string          `json:"siteswap" doc:"Best-effort guess from the name; empty for none"`
	ExistingTrickID *ID             `json:"existingTrickId,omitempty" doc:"The reviewed community or owned trick; absent to create a new trick"`
	ExistingName    *string         `json:"existingName,omitempty"`
	Community       bool            `json:"community,omitempty" doc:"The preview matched a community trick"`
	Logs            []importLogBody `json:"logs" nullable:"false"`
	Videos          []string        `json:"videos" nullable:"false" doc:"Video URLs, saved in the private note on a community trick"`
	Notes           []string        `json:"notes" nullable:"false" doc:"Notes, added to the user's private note on the trick"`
}

type importSkipBody struct {
	Line   int    `json:"line"`
	Reason string `json:"reason"`
}

type importPlanBody struct {
	Tricks  []importTrickBody `json:"tricks" nullable:"false"`
	Skipped []importSkipBody  `json:"skipped" nullable:"false" doc:"Rows that couldn't be read, and why"`
}

type importResultBody struct {
	TricksCreated int `json:"tricksCreated"`
	TricksUpdated int `json:"tricksUpdated" doc:"Existing tricks that got logs"`
	LogsAdded     int `json:"logsAdded"`
	LinksAdded    int `json:"linksAdded"`
}

func toImportPlanBody(p service.ImportPlan) importPlanBody {
	return importPlanBody{
		Tricks: mapAll(p.Tricks, func(t service.ImportTrick) importTrickBody {
			tb := importTrickBody{
				Name: t.Name, Siteswap: t.Siteswap, Community: t.Community,
				Logs: mapAll(t.Logs, func(l service.ImportLog) importLogBody {
					return importLogBody{Metric: string(l.Metric), Value: l.Value, PerformedAt: l.PerformedAt.UTC(), Prop: string(l.Prop.PropKind), Duplicate: l.Duplicate}
				}),
				Videos: append([]string{}, t.Videos...),
				Notes:  append([]string{}, t.Notes...),
			}
			if t.Existing.Valid {
				id, name := ID(t.Existing), t.ExistingName
				tb.ExistingTrickID, tb.ExistingName = &id, &name
			}
			return tb
		}),
		Skipped: mapAll(p.Skipped, func(s service.ImportSkip) importSkipBody {
			return importSkipBody{Line: s.Line, Reason: s.Reason}
		}),
	}
}

// fromImportTrickBody reads back a trick of a reviewed plan.
func fromImportTrickBody(b importTrickBody) service.ImportTrick {
	t := service.ImportTrick{Name: b.Name, Siteswap: strings.TrimSpace(b.Siteswap), Videos: b.Videos, Notes: b.Notes}
	if b.ExistingTrickID != nil {
		t.Existing = b.ExistingTrickID.UUID()
	}
	for _, l := range b.Logs {
		t.Logs = append(t.Logs, service.ImportLog{Metric: dbgen.Metric(l.Metric), Value: l.Value, PerformedAt: l.PerformedAt, Prop: propKind(l.Prop)})
	}
	return t
}

// importService is what the import routes need of service.ImportService.
type importService interface {
	Plan(ctx context.Context, owner pgtype.UUID, records []service.ImportRecord, skipped []service.ImportSkip, loc *time.Location) (service.ImportPlan, error)
	Commit(ctx context.Context, owner pgtype.UUID, tricks []service.ImportTrick, tag string) (service.ImportResult, error)
}

func registerImportRoutes(api huma.API, imports importService, auth authenticator) {
	api = tagged(api, "Import")

	// Reads a practice-records CSV (juggling-records.com, The Juggling
	// Edge, ...) and says what importing it would add, writing nothing.
	huma.Register(api, huma.Operation{
		OperationID: "preview-practice-import",
		Method:      http.MethodPost,
		Path:        "/import/practice-csv/preview",
		Summary:     "Read a practice-records CSV and say what importing it would add",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		Body struct {
			CSV string `json:"csv" minLength:"1" doc:"The CSV file's contents"`
			TZ  string `json:"tz,omitempty" doc:"IANA time zone the records' dates are in; UTC by default"`
		}
	}) (*output[importPlanBody], error) {
		loc := time.UTC
		if input.Body.TZ != "" {
			l, err := time.LoadLocation(input.Body.TZ)
			if err != nil {
				return nil, huma.Error422UnprocessableEntity("unknown time zone " + input.Body.TZ)
			}
			loc = l
		}
		records, skipped, err := service.ParseRecordsCSV(strings.NewReader(input.Body.CSV))
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return render(toImportPlanBody)(imports.Plan(ctx, currentUser(ctx).ID, records, skipped, loc))
	})

	// Imports a reviewed plan, all or nothing.
	huma.Register(api, huma.Operation{
		OperationID: "import-practice",
		Method:      http.MethodPost,
		Path:        "/import/practice-csv",
		Summary:     "Import a reviewed practice-records plan",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		Body struct {
			Tag    string            `json:"tag,omitempty" doc:"Tag for the new tricks, created if the user has none of that name; empty for none"`
			Tricks []importTrickBody `json:"tricks"`
		}
	}) (*output[importResultBody], error) {
		return render(func(r service.ImportResult) importResultBody {
			return importResultBody{
				TricksCreated: r.TricksCreated, TricksUpdated: r.TricksUpdated,
				LogsAdded: r.LogsAdded, LinksAdded: r.LinksAdded,
			}
		})(imports.Commit(ctx, currentUser(ctx).ID, mapAll(input.Body.Tricks, fromImportTrickBody), input.Body.Tag))
	})
}
