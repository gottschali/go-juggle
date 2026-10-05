package web

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
)

type importLogBody struct {
	Metric      string  `json:"metric" enum:"catches,duration"`
	Value       float64 `json:"value" doc:"Catches, or a duration in seconds"`
	PerformedAt string  `json:"performedAt" format:"date-time"`
	Duplicate   bool    `json:"duplicate,omitempty" doc:"The trick already has this result logged (same metric, value, and day); ignored on import"`
}

type importTrickBody struct {
	Name            string          `json:"name"`
	Siteswap        string          `json:"siteswap" doc:"Best-effort guess from the name; empty for none"`
	ExistingTrickID *string         `json:"existingTrickId,omitempty" doc:"The user's trick the records go to; absent to create a new trick"`
	ExistingName    *string         `json:"existingName,omitempty"`
	Logs            []importLogBody `json:"logs" nullable:"false"`
	Videos          []string        `json:"videos" nullable:"false" doc:"Video links, added as media links"`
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
	body := importPlanBody{Tricks: make([]importTrickBody, len(p.Tricks)), Skipped: make([]importSkipBody, len(p.Skipped))}
	for i, t := range p.Tricks {
		tb := importTrickBody{
			Name: t.Name, Siteswap: t.Siteswap,
			ExistingTrickID: pgUUIDOptional(t.Existing),
			Logs:            make([]importLogBody, len(t.Logs)),
			Videos:          append([]string{}, t.Videos...),
			Notes:           append([]string{}, t.Notes...),
		}
		if t.Existing.Valid {
			name := t.ExistingName
			tb.ExistingName = &name
		}
		for j, l := range t.Logs {
			tb.Logs[j] = importLogBody{Metric: string(l.Metric), Value: l.Value, PerformedAt: l.PerformedAt.UTC().Format(time.RFC3339), Duplicate: l.Duplicate}
		}
		body.Tricks[i] = tb
	}
	for i, s := range p.Skipped {
		body.Skipped[i] = importSkipBody{Line: s.Line, Reason: s.Reason}
	}
	return body
}

// fromImportTrickBody reads back a trick of a reviewed plan.
func fromImportTrickBody(b importTrickBody) (service.ImportTrick, error) {
	t := service.ImportTrick{Name: b.Name, Siteswap: strings.TrimSpace(b.Siteswap), Videos: b.Videos, Notes: b.Notes}
	if b.ExistingTrickID != nil {
		id, err := parseUUID(*b.ExistingTrickID)
		if err != nil {
			return t, err
		}
		t.Existing = id
	}
	for _, l := range b.Logs {
		at, err := parseTime(l.PerformedAt)
		if err != nil {
			return t, err
		}
		t.Logs = append(t.Logs, service.ImportLog{Metric: dbgen.Metric(l.Metric), Value: l.Value, PerformedAt: at})
	}
	return t, nil
}

func importErrStatus(err error) error {
	if errors.Is(err, service.ErrInvalidImport) {
		return huma.Error422UnprocessableEntity(err.Error())
	}
	return serviceErrStatus(err)
}

func registerImportRoutes(api huma.API, deps Deps, auth *service.AuthService) {
	imports := service.NewImportService(deps.Queries, deps.DB)

	// Reads a practice-records CSV (juggling-records.com, The Juggling
	// Edge, ...) and says what importing it would add, writing nothing.
	huma.Post(api, "/import/practice-csv/preview", func(ctx context.Context, input *struct {
		Body struct {
			CSV string `json:"csv" minLength:"1" doc:"The CSV file's contents"`
			TZ  string `json:"tz,omitempty" doc:"IANA time zone the records' dates are in; UTC by default"`
		}
	}) (*struct{ Body importPlanBody }, error) {
		user, _ := UserFromContext(ctx)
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
			return nil, importErrStatus(err)
		}
		plan, err := imports.Plan(ctx, user.ID, records, skipped, loc)
		if err != nil {
			return nil, importErrStatus(err)
		}
		return &struct{ Body importPlanBody }{Body: toImportPlanBody(plan)}, nil
	}, requireAuth(api, auth))

	// Imports a reviewed plan, all or nothing.
	huma.Post(api, "/import/practice-csv", func(ctx context.Context, input *struct {
		Body struct {
			Tag    string            `json:"tag,omitempty" doc:"Tag for the new tricks, created if the user has none of that name; empty for none"`
			Tricks []importTrickBody `json:"tricks"`
		}
	}) (*struct{ Body importResultBody }, error) {
		user, _ := UserFromContext(ctx)
		tricks := make([]service.ImportTrick, 0, len(input.Body.Tricks))
		for _, b := range input.Body.Tricks {
			t, err := fromImportTrickBody(b)
			if err != nil {
				return nil, huma.Error422UnprocessableEntity(err.Error())
			}
			tricks = append(tricks, t)
		}
		result, err := imports.Commit(ctx, user.ID, tricks, input.Body.Tag)
		if err != nil {
			return nil, importErrStatus(err)
		}
		return &struct{ Body importResultBody }{Body: importResultBody{
			TricksCreated: result.TricksCreated, TricksUpdated: result.TricksUpdated,
			LogsAdded: result.LogsAdded, LinksAdded: result.LinksAdded,
		}}, nil
	}, requireAuth(api, auth))
}
