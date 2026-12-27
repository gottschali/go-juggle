package service

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"
	"unicode/utf8"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/pkg/siteswap"
)

// This file reads the session document of the Open Juggling Log
// (doc/watch/contract.md): what a watch or another app recorded.

// ErrInvalidRecording wraps why a session document was refused.
var ErrInvalidRecording = errors.New("invalid session")

// Recording is one practice session with its runs, or a piece of one.
type Recording struct {
	Version   whole           `json:"version"`
	ID        string          `json:"id"`
	PlanID    string          `json:"planId"`
	StartedAt time.Time       `json:"startedAt"`
	EndedAt   *time.Time      `json:"endedAt"`
	Device    recordingDevice `json:"device"`
	Runs      []recordingRun  `json:"runs"`
}

type recordingDevice struct {
	App   string `json:"app"`
	Model string `json:"model"`
	Wrist string `json:"wrist"`
}

type recordingRun struct {
	N           whole    `json:"n"`
	At          *float64 `json:"at"`
	Seconds     *float64 `json:"seconds"`
	Catches     *whole   `json:"catches"`
	HandCatches *whole   `json:"handCatches"`
	TrickID     string   `json:"trickId"`
	Name        string   `json:"name"`
	Siteswap    string   `json:"siteswap"`
	Props       *whole   `json:"props"`
	PropType    string   `json:"propType"`
}

// whole is a JSON integer, which 52.0 is too: a watch whose language has
// floats and integers may write either.
type whole int64

func (w *whole) UnmarshalJSON(b []byte) error {
	var f float64
	if err := json.Unmarshal(b, &f); err != nil {
		return err
	}
	if f != math.Trunc(f) || math.Abs(f) > 1<<53 {
		return fmt.Errorf("%s is not a whole number", b)
	}
	*w = whole(f)
	return nil
}

// MaxUploadedRuns is how many runs one upload may hold. A file may hold any
// number.
const MaxUploadedRuns = 50

// maxCatches keeps a nonsensical count out of the statistics and in the
// column's range: a day at ten catches a second is less.
const maxCatches = 1_000_000

// ParseRecording reads and checks a session document. Unknown fields are
// ignored, which is how the format grows.
func ParseRecording(raw []byte) (Recording, error) {
	var r Recording
	if err := json.Unmarshal(raw, &r); err != nil {
		return Recording{}, fmt.Errorf("%w: %w", ErrInvalidRecording, err)
	}
	if err := r.check(); err != nil {
		return Recording{}, fmt.Errorf("%w: %w", ErrInvalidRecording, err)
	}
	return r, nil
}

func (r *Recording) check() error {
	switch {
	case r.Version != 1:
		return fmt.Errorf("version %d is not supported, only 1 is", r.Version)
	case strings.TrimSpace(r.ID) == "" || len(r.ID) > 200:
		return errors.New("id is missing or too long")
	case r.StartedAt.IsZero():
		return errors.New("startedAt is missing")
	case r.Runs == nil:
		return errors.New("runs is missing")
	case r.EndedAt != nil && r.EndedAt.Before(r.StartedAt):
		return errors.New("endedAt is before startedAt")
	}
	for i, run := range r.Runs {
		if err := run.check(); err != nil {
			return fmt.Errorf("runs[%d]: %w", i, err)
		}
	}
	return nil
}

func (r recordingRun) check() error {
	count := func(name string, c *whole) error {
		if c != nil && (*c < 0 || *c > maxCatches) {
			return fmt.Errorf("%s is out of range", name)
		}
		return nil
	}
	switch {
	case r.N < 1:
		return errors.New("n is missing or below 1")
	case r.Seconds == nil && r.Catches == nil && r.HandCatches == nil:
		return errors.New("needs seconds, catches or handCatches")
	case r.At != nil && (*r.At < 0 || *r.At > MaxSessionLength.Seconds()):
		return errors.New("at is out of range")
	case r.Seconds != nil && (*r.Seconds <= 0 || *r.Seconds > MaxSessionLength.Seconds()):
		return errors.New("seconds is out of range")
	case r.Props != nil && (*r.Props < 1 || *r.Props > 50):
		return errors.New("props is out of range")
	}
	for _, s := range []string{r.TrickID, r.Name, r.Siteswap, r.PropType} {
		if utf8.RuneCountInString(s) > 200 {
			return errors.New("a text is longer than 200 characters")
		}
	}
	return errors.Join(count("catches", r.Catches), count("handCatches", r.HandCatches))
}

// device is what recorded the session, to show: "Juggle Watch, Fenix 7X Pro".
func (r *Recording) device() string {
	var parts []string
	for _, s := range []string{r.Device.App, r.Device.Model} {
		if s = strings.Join(strings.Fields(s), " "); s != "" {
			parts = append(parts, truncateRunes(s, 80))
		}
	}
	return strings.Join(parts, ", ")
}

func (r *Recording) wrist() dbgen.NullHandSide {
	side := dbgen.HandSide(r.Device.Wrist)
	return dbgen.NullHandSide{HandSide: side, Valid: side == dbgen.HandSideLeft || side == dbgen.HandSideRight}
}

// performedAt is when a run started. One that does not say is dated with the
// session, a moment later per number, which keeps such runs in order.
func (r *Recording) performedAt(run recordingRun) time.Time {
	if run.At == nil {
		return r.StartedAt.Add(time.Duration(min(run.N, 1_000_000)) * time.Microsecond)
	}
	return r.StartedAt.Add(time.Duration(*run.At * float64(time.Second)))
}

// totalCatches works out a pattern's catches from those of the one hand that
// wears the watch. The siteswap says how the hands share them; without one it
// is taken as even. For an uneven pattern it depends on the wrist, taking the
// pattern to start with the right hand; with the wrist unknown it is taken as
// even too. The recorded run keeps the hand's count, so a wrong guess can be
// corrected.
func totalCatches(hand int, notation string, wrist dbgen.NullHandSide) int {
	byHand, err := siteswap.CatchesByHand(notation)
	if err != nil || len(byHand) != 2 {
		return 2 * hand
	}
	right, left := byHand[0], byHand[1]
	if right == 0 || left == 0 {
		// The hand made catches, so it is the one that makes them all.
		return hand
	}
	own := float64(right+left) / 2
	if wrist.Valid {
		own = float64(right)
		if wrist.HandSide == dbgen.HandSideLeft {
			own = float64(left)
		}
	}
	return int(math.Round(float64(hand) * float64(right+left) / own))
}
