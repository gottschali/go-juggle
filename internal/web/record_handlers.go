package web

import (
	"context"
	"net/http"

	"github.com/danielgtaylor/huma/v2"
)

type patternRecordBody struct {
	Metric        string `json:"metric" enum:"catches,duration"`
	Prop          string `json:"prop" enum:"balls,clubs,rings,diabolo,poi,hoop,bounce,plates,other" doc:"The prop the records are juggled with"`
	Jugglers      int32  `json:"jugglers" doc:"Jugglers with a result in this unit"`
	Median        int32  `json:"median" doc:"Catches, or seconds: half the jugglers got this far"`
	P75           int32  `json:"p75" doc:"Catches, or seconds: a quarter of the jugglers got this far"`
	Best          int32  `json:"best" doc:"The record, in catches or seconds"`
	HolderCountry string `json:"holderCountry,omitempty" doc:"Two or three letter country code"`
	PerformedOn   string `json:"performedOn,omitempty" format:"date"`
	URL           string `json:"url" doc:"The record's page on juggling-records.com"`
}

type patternRecordsBody struct {
	Records []patternRecordBody `json:"records" nullable:"false"`
}

func registerRecordRoute(api huma.API, tricks trickService, auth authenticator) {
	huma.Register(api, huma.Operation{
		OperationID: "get-trick-records",
		Method:      http.MethodGet,
		Path:        "/tricks/{id}/records",
		Summary:     "Get what jugglers on juggling-records.com have done on a trick's pattern",
		Middlewares: optionalAuth(auth),
	}, func(ctx context.Context, input *idPath) (*output[patternRecordsBody], error) {
		user, _ := UserFromContext(ctx)
		rows, err := tricks.Records(ctx, user.ID, input.ID.UUID())
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		body := patternRecordsBody{Records: make([]patternRecordBody, len(rows))}
		for i, r := range rows {
			b := patternRecordBody{
				Metric: string(r.Metric), Prop: string(r.Prop), Jugglers: r.Jugglers, Median: r.Median, P75: r.P75, Best: r.Best,
				HolderCountry: r.HolderCountry.String, URL: r.Url,
			}
			if r.PerformedOn.Valid {
				b.PerformedOn = r.PerformedOn.Time.Format("2006-01-02")
			}
			body.Records[i] = b
		}
		return respond(body), nil
	})
}
