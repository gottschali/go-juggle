package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/pkg/siteswap"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// SiteswapAnalysisVersion stamps each siteswaps row with the analysis that
// filled it. Bump it when the library's analysis changes (a new field in
// siteswap.Siteswap, a fix to one), and the server re-analyses every older
// row at startup (RefreshSiteswapAnalyses).
//
// 2: rows move to their pattern's canonical form (CanonicalNotation),
// which reduces a repeat (531531 to 531) since #51.
// 3: a passing pattern counts the props of every juggler (<3|3> has 6).
// 4: sync, multiplex and passing patterns are prime when they are.
// 5: and excited when they are.
// 6: a composite one lists the prime patterns it is made of.
// 7: sync, multiplex and passing patterns have a canonical form too.
// 8: every pattern has its beats, and an asterisk pattern's period and
// catches per period count both halves.
// 10: a passing pattern's canonical form is the same whichever juggler it
// is written from (<34p|4p3> is <4p3|34p>), an odd vanilla pattern has its
// Prechac form and its throws' names, and a pattern written in Prechac
// notation is read (ADR 0012).
// 11: a pass may name its catcher (3pC), and a pattern of three or more
// jugglers is the same with its jugglers named in any order (ADR 0013).
// 12: whether a pattern is written in its canonical form, and the orbits
// of a sync, passing or polyrhythmic pattern written as patterns.
const SiteswapAnalysisVersion = 12

// siteswapAnalysis is a siteswaps row's computed columns.
type siteswapAnalysis struct {
	NumProps, Period, MaxThrow, Multiplex, Jugglers    int32
	IsExcited, IsPrime, IsMultiplex, IsSync, IsPassing bool
	Heights                                            []int32
	Orbits                                             []string
	Info                                               []byte
}

// analyseSiteswap runs the library over notation, for a siteswaps row.
func analyseSiteswap(notation string) (siteswapAnalysis, error) {
	info, err := siteswap.New(notation)
	if err != nil {
		return siteswapAnalysis{}, err
	}
	raw, err := json.Marshal(info)
	if err != nil {
		return siteswapAnalysis{}, fmt.Errorf("siteswap: encode analysis of %q: %w", notation, err)
	}
	heights := make([]int32, len(info.Heights))
	for i, h := range info.Heights {
		heights[i] = int32(h)
	}
	orbits := info.SiteOrbits
	if orbits == nil {
		orbits = []string{}
	}
	return siteswapAnalysis{
		NumProps:    int32(info.Props),
		Period:      int32(info.Period),
		MaxThrow:    int32(info.MaxHeight),
		Multiplex:   int32(info.Multiplex),
		Jugglers:    int32(info.Jugglers),
		IsExcited:   info.IsExcited,
		IsPrime:     info.IsPrime,
		IsMultiplex: info.Flags.Multiplex,
		IsSync:      info.Flags.Sync,
		IsPassing:   info.Flags.Passing,
		Heights:     heights,
		Orbits:      orbits,
		Info:        raw,
	}, nil
}

// RefreshSiteswapAnalyses re-analyses the siteswaps rows an older
// SiteswapAnalysisVersion filled, and returns how many it rewrote. A row
// whose notation isn't its pattern's canonical form, from before every
// notation was stored that way, moves there: renamed while no row has the
// canonical form, else merged into that row (mergeSiteswapInto). A
// notation the library no longer reads stays as it was.
func RefreshSiteswapAnalyses(ctx context.Context, db TxBeginner, q *dbgen.Queries) (int, error) {
	stale, err := q.ListStaleSiteswaps(ctx, SiteswapAnalysisVersion)
	if err != nil {
		return 0, fmt.Errorf("siteswap: list stale analyses: %w", err)
	}
	n := 0
	for _, row := range stale {
		notation := CanonicalNotation(row.Notation)
		a, err := analyseSiteswap(notation)
		if err != nil {
			continue
		}
		if notation != row.Notation {
			into, err := q.GetSiteswapByNotation(ctx, notation)
			switch {
			case err == nil:
				if err := mergeSiteswapInto(ctx, db, q, row.ID, into.ID, notation); err != nil {
					return n, fmt.Errorf("siteswap: merge %q into %q: %w", row.Notation, notation, err)
				}
				n++
				continue
			case errors.Is(err, pgx.ErrNoRows):
				if err := q.RenameSiteswap(ctx, dbgen.RenameSiteswapParams{ID: row.ID, Notation: notation}); err != nil {
					return n, fmt.Errorf("siteswap: rename %q to %q: %w", row.Notation, notation, err)
				}
			default:
				return n, fmt.Errorf("siteswap: look up %q: %w", notation, err)
			}
		}
		err = q.UpdateSiteswapAnalysis(ctx, dbgen.UpdateSiteswapAnalysisParams{
			ID:              row.ID,
			NumProps:        a.NumProps,
			Period:          a.Period,
			MaxThrow:        a.MaxThrow,
			IsExcited:       a.IsExcited,
			IsPrime:         a.IsPrime,
			IsMultiplex:     a.IsMultiplex,
			IsSync:          a.IsSync,
			IsPassing:       a.IsPassing,
			Multiplex:       a.Multiplex,
			Jugglers:        a.Jugglers,
			Heights:         a.Heights,
			Orbits:          a.Orbits,
			Info:            a.Info,
			AnalysisVersion: SiteswapAnalysisVersion,
		})
		if err != nil {
			return n, fmt.Errorf("siteswap: refresh %q: %w", row.Notation, err)
		}
		n++
	}
	return n, nil
}

// mergeSiteswapInto moves every trick on the siteswap row from to the row
// into, which has the same pattern's canonical notation, and deletes from.
// A user has at most one siteswap-only trick per row, so where they have
// one on both rows, theirs on from is merged into theirs on into first,
// keeping into's.
func mergeSiteswapInto(ctx context.Context, db TxBeginner, q *dbgen.Queries, from, into pgtype.UUID, notation string) error {
	kept, err := q.ListLiveNamelessTricksForSiteswap(ctx, into)
	if err != nil {
		return fmt.Errorf("list siteswap-only tricks: %w", err)
	}
	keptBy := make(map[pgtype.UUID]pgtype.UUID, len(kept))
	for _, t := range kept {
		keptBy[t.OwnerID] = t.ID
	}
	moving, err := q.ListLiveNamelessTricksForSiteswap(ctx, from)
	if err != nil {
		return fmt.Errorf("list siteswap-only tricks: %w", err)
	}
	tricks := NewTrickService(q, db)
	for _, t := range moving {
		target, ok := keptBy[t.OwnerID]
		if !ok {
			continue
		}
		kept, err := q.GetTrick(ctx, target)
		if err != nil {
			return fmt.Errorf("get trick: %w", err)
		}
		f := TrickFields{
			Siteswap:    notation,
			Description: pgTextPtr(kept.Description),
			Difficulty:  pgInt2Ptr(kept.Difficulty),
			NumProps:    pgInt2Ptr(kept.NumProps),
		}
		if _, err := tricks.Merge(ctx, t.OwnerID, target, []pgtype.UUID{t.ID}, f); err != nil {
			return fmt.Errorf("merge trick: %w", err)
		}
	}
	return inTx(ctx, db, q, func(q *dbgen.Queries) error {
		if err := q.MoveTricksToSiteswap(ctx, dbgen.MoveTricksToSiteswapParams{ToID: into, FromID: from}); err != nil {
			return fmt.Errorf("move tricks: %w", err)
		}
		if err := q.DeleteSiteswap(ctx, from); err != nil {
			return fmt.Errorf("delete siteswap: %w", err)
		}
		return nil
	})
}

// RefreshTriviaPatterns files every fact under its notation's current
// canonical form (TriviaPattern), after that changed, and returns how many
// it moved.
func RefreshTriviaPatterns(ctx context.Context, q *dbgen.Queries) (int, error) {
	rows, err := q.ListTriviaPatterns(ctx)
	if err != nil {
		return 0, fmt.Errorf("trivia: list patterns: %w", err)
	}
	n := 0
	for _, row := range rows {
		pattern, _, err := TriviaPattern(row.Notation)
		if err != nil || pattern == row.Pattern {
			continue
		}
		if err := q.SetTriviaPattern(ctx, dbgen.SetTriviaPatternParams{ID: row.ID, Pattern: pattern}); err != nil {
			return n, fmt.Errorf("trivia: refile %q: %w", row.Notation, err)
		}
		n++
	}
	return n, nil
}

// SiteswapFacts is what a table of tricks filters a trick's pattern by:
// the catalog's columns, plus the facts read from its stored analysis.
type SiteswapFacts struct {
	Props, Period, MaxHeight, Multiplex, Jugglers      int
	IsExcited, IsPrime, IsMultiplex, IsSync, IsPassing bool
	Heights                                            []int
	Orbits                                             []string
	// From the stored analysis, for filters that pick a field by name.
	IsScramblable    bool
	Difficulty       float64
	CatchesPerPeriod int
	CatchesPerMinute float64
	Composition      []string
}

func siteswapFacts(r dbgen.ListSiteswapFactsRow) SiteswapFacts {
	var info siteswap.Siteswap
	// A row always holds valid JSON (analyseSiteswap wrote it); were it not
	// to, the analysis-only facts just stay zero.
	_ = json.Unmarshal(r.Info, &info)
	heights := make([]int, len(r.Heights))
	for i, h := range r.Heights {
		heights[i] = int(h)
	}
	return SiteswapFacts{
		Props:            int(r.NumProps),
		Period:           int(r.Period),
		MaxHeight:        int(r.MaxThrow),
		Multiplex:        int(r.Multiplex),
		Jugglers:         int(r.Jugglers),
		IsExcited:        r.IsExcited,
		IsPrime:          r.IsPrime,
		IsMultiplex:      r.IsMultiplex,
		IsSync:           r.IsSync,
		IsPassing:        r.IsPassing,
		Heights:          heights,
		Orbits:           r.Orbits,
		IsScramblable:    info.IsScramblable,
		Difficulty:       info.Difficulty,
		CatchesPerPeriod: info.CatchesPerPeriod,
		CatchesPerMinute: info.CatchesPerMinute,
		Composition:      info.Composition,
	}
}
