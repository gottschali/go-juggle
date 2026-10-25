package service

import (
	"context"
	"encoding/json"
	"fmt"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/pkg/siteswap"
)

// SiteswapAnalysisVersion stamps each siteswaps row with the analysis that
// filled it. Bump it when the library's analysis changes (a new field in
// siteswap.Siteswap, a fix to one), and the server re-analyses every older
// row at startup (RefreshSiteswapAnalyses).
const SiteswapAnalysisVersion = 1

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
	orbits := info.Orbits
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
// SiteswapAnalysisVersion filled, and returns how many it rewrote. A
// notation the library no longer reads stays as it was.
func RefreshSiteswapAnalyses(ctx context.Context, q *dbgen.Queries) (int, error) {
	stale, err := q.ListStaleSiteswaps(ctx, SiteswapAnalysisVersion)
	if err != nil {
		return 0, fmt.Errorf("siteswap: list stale analyses: %w", err)
	}
	n := 0
	for _, row := range stale {
		a, err := analyseSiteswap(row.Notation)
		if err != nil {
			continue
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
