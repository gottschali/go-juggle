package web

import (
	"context"
	"net/http"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
)

type edgeRowBody struct {
	EventID int  `json:"eventId" minimum:"1" maximum:"2147483647" doc:"ItemID of an Event row"`
	RankID  int  `json:"rankId" minimum:"0" doc:"RankID: 1 organiser, 7 attendee, anything else is kept as other"`
	Hide    bool `json:"hide" doc:"Hide flag of the row"`
}

type edgeImportBody struct {
	Rows          []edgeRowBody `json:"rows" nullable:"false" maxItems:"5000" doc:"Event rows of MyConnections.csv, read in the browser. Nothing else from the file is sent."`
	IncludeHidden bool          `json:"includeHidden,omitempty" doc:"Also import rows hidden on Edge"`
	Replace       bool          `json:"replace,omitempty" doc:"Delete the Edge events that are not in this upload"`
}

type edgeSummaryBody struct {
	Total   int `json:"total" doc:"Edge events imported"`
	Indexed int `json:"indexed" doc:"Of those, known to the event index"`
	Placed  int `json:"placed" doc:"Of those, with a place on the map"`
}

type edgeImportResultBody struct {
	Total         int `json:"total" doc:"Edge events imported"`
	Indexed       int `json:"indexed" doc:"Of those, known to the event index"`
	Placed        int `json:"placed" doc:"Of those, with a place on the map"`
	Received      int `json:"received"`
	SkippedHidden int `json:"skippedHidden"`
	Changed       int `json:"changed" doc:"Rows added, or whose role or hide flag changed"`
	Removed       int `json:"removed"`
}

type edgePinBody struct {
	PointBody
	EventID     int     `json:"eventId"`
	Title       string  `json:"title"`
	Role        string  `json:"role" enum:"organiser,attendee,other"`
	Hidden      bool    `json:"hidden"`
	StartDate   *string `json:"startDate,omitempty" doc:"YYYY-MM-DD"`
	EndDate     *string `json:"endDate,omitempty" doc:"YYYY-MM-DD"`
	Address     string  `json:"address,omitempty"`
	Approximate bool    `json:"approximate" doc:"The place is inferred from another year or the country, not the venue"`
}

func toEdgeSummaryBody(s service.EdgeSummary) edgeSummaryBody {
	return edgeSummaryBody{Total: s.Total, Indexed: s.Indexed, Placed: s.Placed}
}

func toEdgePinBody(p dbgen.ListEdgePinsRow) edgePinBody {
	b := edgePinBody{
		PointBody: PointBody{p.Latitude, p.Longitude}, EventID: int(p.EdgeEventID), Title: p.Title,
		Role: p.Role, Hidden: p.Hidden, Address: p.Address,
		Approximate: p.GeoSource == "inferred" || p.GeoSource == "country",
	}
	if p.StartDate.Valid {
		d := p.StartDate.Time.Format("2006-01-02")
		b.StartDate = &d
	}
	if p.EndDate.Valid {
		d := p.EndDate.Time.Format("2006-01-02")
		b.EndDate = &d
	}
	return b
}

func registerEdgeRoutes(api huma.API, edge *service.EdgeService, auth authenticator) {
	huma.Register(api, huma.Operation{
		OperationID: "import-edge-attendance", Method: http.MethodPost, Path: "/import/edge",
		Summary:     "Import Juggling Edge event attendance read from MyConnections.csv",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, in *struct{ Body edgeImportBody }) (*output[edgeImportResultBody], error) {
		rows := mapAll(in.Body.Rows, func(r edgeRowBody) service.EdgeRow {
			return service.EdgeRow{EventID: r.EventID, RankID: r.RankID, Hide: r.Hide}
		})
		return render(func(r service.EdgeImportResult) edgeImportResultBody {
			return edgeImportResultBody{
				Total: r.Total, Indexed: r.Indexed, Placed: r.Placed,
				Received: r.Received, SkippedHidden: r.SkippedHidden, Changed: r.Changed, Removed: r.Removed,
			}
		})(edge.Import(ctx, currentUser(ctx).ID, rows, in.Body.IncludeHidden, in.Body.Replace))
	})
	huma.Register(api, huma.Operation{
		OperationID: "get-edge-summary", Method: http.MethodGet, Path: "/import/edge",
		Summary: "Say how much of your imported Juggling Edge attendance is on the map", Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, _ *struct{}) (*output[edgeSummaryBody], error) {
		return render(toEdgeSummaryBody)(edge.Summary(ctx, currentUser(ctx).ID))
	})
	huma.Register(api, huma.Operation{
		OperationID: "get-edge-map", Method: http.MethodGet, Path: "/profile/edge-map",
		Summary: "Get your imported Juggling Edge events with a place; private to you", Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, _ *struct{}) (*output[[]edgePinBody], error) {
		return renderAll(toEdgePinBody)(edge.Pins(ctx, currentUser(ctx).ID))
	})
}
