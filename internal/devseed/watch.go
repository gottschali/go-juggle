package devseed

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/gottschali/go-juggle/internal/service"

	"github.com/jackc/pgx/v5/pgtype"
)

// watchRun is a run as the Open Juggling Log has it.
type watchRun struct {
	N           int     `json:"n"`
	At          float64 `json:"at"`
	TrickID     string  `json:"trickId,omitempty"`
	Name        string  `json:"name,omitempty"`
	Siteswap    string  `json:"siteswap,omitempty"`
	Props       int     `json:"props,omitempty"`
	PropType    string  `json:"propType,omitempty"`
	Seconds     float64 `json:"seconds,omitempty"`
	Catches     int     `json:"catches,omitempty"`
	HandCatches int     `json:"handCatches,omitempty"`
}

// watch gives the dev user a paired watch and a session it recorded
// yesterday: runs of a trick it knew, one of them a best to confirm, and runs
// whose trick is still to be told. Skipped once a watch is paired.
func (s *seeder) watch(ctx context.Context, owner pgtype.UUID, tricksByName map[string]pgtype.UUID) error {
	devices := service.NewDeviceService(s.pool, s.Q)
	paired, err := devices.List(ctx, owner)
	if err != nil || len(paired) > 0 {
		return err
	}
	pairing, err := devices.StartPairing(ctx, "Juggle Watch, Fenix 7X Pro")
	if err != nil {
		return err
	}
	if err := devices.Answer(ctx, owner, pairing.UserCode, true); err != nil {
		return err
	}
	// The watch collects its token, which is when it counts as paired.
	if _, err := devices.Token(ctx, pairing.DeviceCode); err != nil {
		return err
	}

	start := time.Now().Add(-26 * time.Hour).Truncate(time.Second)
	doc, err := json.Marshal(map[string]any{
		"version":   1,
		"id":        "seeded-watch-session",
		"startedAt": start,
		"endedAt":   start.Add(25 * time.Minute),
		"device":    map[string]string{"app": "Juggle Watch", "model": "Fenix 7X Pro", "wrist": "left"},
		"runs": []watchRun{
			{N: 1, At: 60, TrickID: tricksByName[trickBackcrosses].String(), Seconds: 9.5, Catches: 24},
			{N: 2, At: 180, TrickID: tricksByName[trickBackcrosses].String(), Seconds: 160, Catches: 412},
			{N: 3, At: 420, Siteswap: "531", Seconds: 12, HandCatches: 20},
			{N: 4, At: 480, Siteswap: "531", Seconds: 17.4, HandCatches: 29},
			{N: 5, At: 900, Name: "Penguin catches", Props: 3, Seconds: 21},
			{N: 6, At: 1200, Props: 5, PropType: "ball", Seconds: 6.1, HandCatches: 12},
		},
	})
	if err != nil {
		return err
	}
	recording, err := service.ParseRecording(doc)
	if err != nil {
		return err
	}
	if _, err := service.NewRecordingService(s.pool, s.Q, s.tricks).Import(ctx, owner, recording); err != nil {
		return fmt.Errorf("import session: %w", err)
	}
	return nil
}
