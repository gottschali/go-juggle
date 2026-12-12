package service

import (
	"context"
	"errors"
	"fmt"
	"math"
	"slices"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5/pgtype"
)

// ErrInvalidEdgeRow is an attendance row with no usable event id.
var ErrInvalidEdgeRow = errors.New("invalid Juggling Edge event id")

// ErrEmptyEdgeReplace is a replace import with no rows left to keep, which
// would delete every saved Edge event.
var ErrEmptyEdgeReplace = errors.New("nothing to import: replacing would remove all your Edge events")

// Roles an Edge attendance row can have.
const (
	EdgeOrganiser = "organiser"
	EdgeAttendee  = "attendee"
	EdgeOther     = "other"
)

// EdgeRole maps Edge's RankID: 1 is Organiser, 7 is Attendee, and any other
// value is kept as "other" until more are known.
func EdgeRole(rankID int) string {
	switch rankID {
	case 1:
		return EdgeOrganiser
	case 7:
		return EdgeAttendee
	}
	return EdgeOther
}

// EdgeRow is one Event row of Edge's MyConnections.csv, as read in the
// browser: nothing but the id, the role and the hide flag.
type EdgeRow struct {
	EventID int
	RankID  int
	Hide    bool
}

// EdgeImportResult counts what an import did.
type EdgeImportResult struct {
	Received      int // rows sent
	SkippedHidden int // Hide=1 rows left out because the user did not opt in
	Changed       int // rows added, or whose role or hide flag changed
	Removed       int // rows deleted by "replace"
	EdgeSummary
}

// EdgeSummary is how much of the user's attendance is on the map: all the
// user's Edge events, those the shared index knows, and those it placed.
type EdgeSummary struct{ Total, Indexed, Placed int }

// EdgeService imports a user's Juggling Edge attendance. It only stores
// (event id, role, hide): titles, dates and places come from the shared
// event index that cmd/edgesync keeps.
type EdgeService struct {
	q  *dbgen.Queries
	db TxBeginner
}

// NewEdgeService builds the Edge import service.
func NewEdgeService(q *dbgen.Queries, db TxBeginner) *EdgeService {
	return &EdgeService{q: q, db: db}
}

// Import upserts the rows on (user, event id), updating role and hide. It
// deletes nothing unless replace is set, which also drops every Edge event
// not in this upload. Rows with Hide set are skipped unless includeHidden.
// Practice sessions and other map entries are never touched.
func (s *EdgeService) Import(ctx context.Context, user pgtype.UUID, rows []EdgeRow, includeHidden, replace bool) (EdgeImportResult, error) {
	res := EdgeImportResult{Received: len(rows)}
	byID := map[int]EdgeRow{}
	for _, r := range rows {
		if r.EventID <= 0 || r.EventID > math.MaxInt32 {
			return res, fmt.Errorf("%w: %d", ErrInvalidEdgeRow, r.EventID)
		}
		if r.Hide && !includeHidden {
			res.SkippedHidden++
			continue
		}
		byID[r.EventID] = r // a repeated id keeps the last row
	}
	ids := make([]int, 0, len(byID))
	for id := range byID {
		ids = append(ids, id)
	}
	slices.Sort(ids)
	if replace && len(ids) == 0 {
		return res, ErrEmptyEdgeReplace
	}

	err := inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		for _, id := range ids {
			r := byID[id]
			n, err := q.UpsertEdgeAttendance(ctx, dbgen.UpsertEdgeAttendanceParams{
				UserID: user, EdgeEventID: int32(id), Role: EdgeRole(r.RankID), Hidden: r.Hide,
			})
			if err != nil {
				return err
			}
			res.Changed += int(n)
		}
		if replace {
			keep := make([]int32, len(ids))
			for i, id := range ids {
				keep[i] = int32(id)
			}
			n, err := q.DeleteEdgeAttendanceNotIn(ctx, dbgen.DeleteEdgeAttendanceNotInParams{UserID: user, EventIds: keep})
			res.Removed = int(n)
			return err
		}
		return nil
	})
	if err != nil {
		return res, err
	}
	res.EdgeSummary, err = s.Summary(ctx, user)
	return res, err
}

// Summary counts the user's Edge events, how many the index knows, and how
// many it could place.
func (s *EdgeService) Summary(ctx context.Context, user pgtype.UUID) (EdgeSummary, error) {
	c, err := s.q.CountEdgeAttendance(ctx, user)
	return EdgeSummary{Total: int(c.Total), Indexed: int(c.Indexed), Placed: int(c.Placed)}, err
}

// Pins lists the user's located Edge events for the private map.
func (s *EdgeService) Pins(ctx context.Context, user pgtype.UUID) ([]dbgen.ListEdgePinsRow, error) {
	return s.q.ListEdgePins(ctx, user)
}
