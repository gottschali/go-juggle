package siteswap

import (
	"cmp"
	"fmt"
	"slices"
)

// - Graph based
//   - could go BFS from ground state (or any state even)
//   - must keep track of visited states to avoid cycles and the throw history
// 	   maybe should have a factory to build from states

// VanillaGenerator represents the options for generating vanilla siteswaps
type VanillaGenerator struct {
	Props          int
	periodMin      int
	periodMax      int
	allowedHeights []Height
	mustHeights    []Height
	singleOrbit    bool
	passing        PassingInterface
	patternFunc    func(*VanillaSiteswap) bool
}

// NewGenerator creates a new generator for vanilla siteswaps.
func NewGenerator(props, period int, maxHeight Height) VanillaGenerator {
	heights := make([]Height, 0, maxHeight+1)
	for h := Height(0); h <= maxHeight; h++ {
		heights = append(heights, h)
	}
	return VanillaGenerator{
		Props:          props,
		periodMin:      period,
		periodMax:      period,
		allowedHeights: heights,
	}
}

// WithPeriodRange sets the period range for the generator.
// Only siteswaps with period in [periodMin, periodMax] will be generated.
func (vg VanillaGenerator) WithPeriodRange(periodMin, periodMax int) VanillaGenerator {
	vg.periodMin = periodMin
	vg.periodMax = periodMax
	return vg
}

// WithHeights sets the allowed heights for the generator.
func (vg VanillaGenerator) WithHeights(heights []Height) VanillaGenerator {
	vg.allowedHeights = heights
	return vg
}

// WithMustHeights requires the given heights to appear in each generated pattern.
// The slice is a multiset: a height listed k times must appear at least k times
// (so passing each height once means "at least one"). Heights absent from the
// allowed set can never be satisfied, yielding an empty result.
func (vg VanillaGenerator) WithMustHeights(heights []Height) VanillaGenerator {
	vg.mustHeights = heights
	return vg
}

// WithSingleOrbit restricts generation to single-orbit (monorb) siteswaps:
// those whose landing permutation is a single cycle. It uses the permutation
// based generator so the non-monorb patterns are never built.
func (vg VanillaGenerator) WithSingleOrbit() VanillaGenerator {
	vg.singleOrbit = true
	return vg
}

// WithPassingInterface keeps only the patterns that, juggled four handed,
// have an interface pi matches (see PassingInterface): the compatible
// passing patterns. The period must be the interface's length. The search
// drops a partial pattern as soon as no rotation of pi can fit it.
func (vg VanillaGenerator) WithPassingInterface(pi PassingInterface) VanillaGenerator {
	vg.passing = pi
	return vg
}

// WithPatternFunc streams every generated pattern to fn as it is produced,
// instead of collecting them into the slice Generate returns (which stays
// empty). Returning false from fn stops generation.
//
// Patterns arrive in the order the search finds them, which for the
// single-orbit generator is not the sorted order the collecting path returns.
func (vg VanillaGenerator) WithPatternFunc(fn func(*VanillaSiteswap) bool) VanillaGenerator {
	vg.patternFunc = fn
	return vg
}

// Generate generates vanilla siteswaps for the given number of props, period, and maximum height.
// For siteswaps that are equal up to rotation, it will only return one representative.
// The siteswaps are returned in ascending order of their string representation.
func (vg VanillaGenerator) Generate() (res []*VanillaSiteswap, err error) {
	if err := vg.validate(); err != nil {
		return nil, err
	}
	if vg.patternFunc != nil {
		vg.stream()
		return nil, nil
	}
	gen := generate
	if vg.singleOrbit {
		gen = generateMonorbs
	}
	if vg.passing != nil {
		gen = vg.generatePassing
	}
	for period := vg.periodMin; period <= vg.periodMax; period++ {
		res = append(res, gen(uint(vg.Props), uint(period), vg.allowedHeights, vg.mustHeights)...)
	}
	return
}

// validate checks the parameters Generate needs to be able to run at all.
func (vg VanillaGenerator) validate() error {
	if vg.Props < 1 {
		return fmt.Errorf("props must be at least 1, got %d", vg.Props)
	}
	if vg.periodMin < 1 {
		return fmt.Errorf("period must be at least 1, got %d", vg.periodMin)
	}
	if vg.periodMax < vg.periodMin {
		return fmt.Errorf("periodMax %d must be greater than or equal to periodMin %d", vg.periodMax, vg.periodMin)
	}
	if vg.allowedHeights == nil {
		return fmt.Errorf("no heights allowed")
	}
	if vg.passing != nil && (vg.periodMin != len(vg.passing) || vg.periodMax != len(vg.passing)) {
		return fmt.Errorf("a passing interface of %d beats needs period %d", len(vg.passing), len(vg.passing))
	}
	maxHeight := vg.allowedHeights[len(vg.allowedHeights)-1]
	if maxHeight < Height(vg.Props) {
		return fmt.Errorf("cannot juggle with maxHeight %d less than the number of props %d", maxHeight, vg.Props)
	}
	return nil
}

// generatePassing is generate for patterns matching vg.passing: the search
// prunes by it, while the single-orbit generator's patterns are checked one
// by one.
func (vg VanillaGenerator) generatePassing(props, period uint, allowedHeights, must []Height) []*VanillaSiteswap {
	if vg.singleOrbit {
		return slices.DeleteFunc(generateMonorbs(props, period, allowedHeights, must), func(s *VanillaSiteswap) bool {
			return !s.MatchesInterface(vg.passing)
		})
	}
	var res []*VanillaSiteswap
	generateFunc(props, period, allowedHeights, must, newInterfacePruner(vg.passing), func(s *VanillaSiteswap) bool {
		res = append(res, s)
		return true
	})
	return res
}

// stream runs the generators in push mode, handing each pattern straight to
// vg.patternFunc and stopping as soon as it declines one.
func (vg VanillaGenerator) stream() {
	var pruner *interfacePruner
	if vg.passing != nil {
		pruner = newInterfacePruner(vg.passing)
	}
	gen := func(props, period uint, allowed, must []Height, yield func(*VanillaSiteswap) bool) {
		generateFunc(props, period, allowed, must, pruner, yield)
	}
	if vg.singleOrbit {
		gen = generateMonorbsFunc
	}
	running := true
	for period := vg.periodMin; period <= vg.periodMax && running; period++ {
		gen(uint(vg.Props), uint(period), vg.allowedHeights, vg.mustHeights, func(s *VanillaSiteswap) bool {
			// The single-orbit generator doesn't prune by the interface.
			if vg.singleOrbit && vg.passing != nil && !s.MatchesInterface(vg.passing) {
				return true
			}
			running = vg.patternFunc(s)
			return running
		})
	}
}

// requiredCounts collapses a must-multiset into distinct heights and how many
// times each is still required.
func requiredCounts(must []Height) (heights []Height, counts []int) {
	idx := make(map[Height]int, len(must))
	for _, h := range must {
		if i, ok := idx[h]; ok {
			counts[i]++
			continue
		}
		idx[h] = len(heights)
		heights = append(heights, h)
		counts = append(counts, 1)
	}
	return heights, counts
}

// containsMultiset reports whether heights contains every must-height at least
// its required number of times.
func containsMultiset(heights, must []Height) bool {
	if len(must) == 0 {
		return true
	}
	need := make(map[Height]int, len(must))
	for _, m := range must {
		need[m]++
	}
	for _, h := range heights {
		if need[h] > 0 {
			need[h]--
		}
	}
	for _, c := range need {
		if c > 0 {
			return false
		}
	}
	return true
}

// with fixed period, props, and allowedHeights; must is a multiset of heights
// that have to appear (a height listed k times must appear at least k times).
// requires len(allowedHeights) > 0
func generate(props, period uint, allowedHeights, must []Height) (res []*VanillaSiteswap) {
	generateFunc(props, period, allowedHeights, must, nil, func(s *VanillaSiteswap) bool {
		res = append(res, s)
		return true
	})
	return res
}

// generateFunc is generate in push mode: it hands each pattern to yield as it
// is found and gives up as soon as yield returns false. A non-nil pruner
// leaves out the patterns its passing interface doesn't match.
func generateFunc(
	props, period uint, allowedHeights, must []Height, pruner *interfacePruner, yield func(*VanillaSiteswap) bool,
) {
	maxHeight := allowedHeights[len(allowedHeights)-1]
	mustList, mustNeed := requiredCounts(must)
	uncovered := len(must) // total remaining required throws (with multiplicity)

	// markMust consumes one still-required occurrence of h and returns its index,
	// or -1 if h is not currently required. Callers undo on backtrack.
	markMust := func(h Height) int {
		for i, m := range mustList {
			if m == h && mustNeed[i] > 0 {
				mustNeed[i]--
				uncovered--
				return i
			}
		}
		return -1
	}

	stopped := false
	var gen func(depth, budget uint, covered []bool, history []Height, heightLimit Height, open uint64)
	gen = func(depth, budget uint, covered []bool, history []Height, heightLimit Height, open uint64) {
		// Not enough beats remain to supply every still-required throw. At the
		// leaf (depth==period) this also rejects patterns short of the multiset.
		if int(period)-int(depth) < uncovered {
			return
		}
		if depth >= period {
			if budget != 0 {
				return
			}
			s := Vanilla(history...)
			if ok, _ := s.isRotationNormalized(); !ok {
				return
			}
			if !yield(s) {
				stopped = true
			}
			return
		}
		startHeight := Height(0)
		// this avoids searching siteswaps that could surely be rotated
		if depth == 0 {
			startHeight = Height(props)
		}
		for i := range allowedHeights {
			if stopped {
				return
			}
			height := allowedHeights[i]
			if height < startHeight || height > min(Height(budget), heightLimit) {
				continue
			}
			pos := (depth + uint(height)) % period
			if covered[pos] {
				continue
			}
			nextOpen := open
			if pruner != nil {
				if nextOpen = pruner.place(open, height, pos); nextOpen == 0 {
					continue
				}
			}
			covered[pos] = true
			mi := markMust(height)
			newHistory := append([]Height{}, history...)
			newHistory = append(newHistory, height)
			gen(depth+1, budget-uint(height), covered, newHistory, heightLimit, nextOpen)
			if mi >= 0 {
				mustNeed[mi]++
				uncovered++
			}
			covered[pos] = false
		}
	}

	covered := make([]bool, period)
	history := make([]Height, 0, period)
	budget := period * props
	var open uint64
	if pruner != nil {
		open = pruner.all
	}
	gen(0, budget, covered, history, maxHeight, open)
}

// generateLift is an alternative to generate that builds vanilla siteswaps from
// landing permutations rather than by recursive search. For a permutation P,
// the base throws are r[i] = (P[i] - i) mod period; keeping only bases that are
// already their own greatest rotation picks one permutation per rotation class,
// and lifting each base to props (adding multiples of the period,
// quotiented by the base's rotational symmetry) yields every pattern of that
// class exactly once. Results are filtered to allowedHeights, put in the
// canonical rotation (normalizeRotation) as generate's are, and sorted by
// notation.
//
// It produces the same set of patterns (up to rotation) as generate; the two
// can be benchmarked against each other to pick the faster path per parameters.
func generateLift(props, period uint, allowedHeights []Height) []*VanillaSiteswap {
	return generateLiftFiltered(props, period, allowedHeights, nil, nil)
}

// isSingleCycle reports whether the permutation p is a single n-cycle.
func isSingleCycle(p []int) bool {
	n := len(p)
	if n == 0 {
		return false
	}
	steps := 0
	for i := p[0]; ; i = p[i] {
		steps++
		if i == 0 {
			break
		}
	}
	return steps == n
}

// generateMonorbs generates the single-orbit (monorb) vanilla siteswaps: those
// whose landing permutation is a single period-cycle, so every beat lies on one
// orbit. It is generateLiftFiltered restricted to single-cycle permutations,
// which targets only monorbs and skips generating the patterns that would
// otherwise be discarded — cheaper than generating everything and filtering.
func generateMonorbs(props, period uint, allowedHeights, must []Height) []*VanillaSiteswap {
	return generateLiftFiltered(props, period, allowedHeights, isSingleCycle, must)
}

// generateMonorbsFunc is generateMonorbs in push mode. Unlike the collecting
// form it does not sort, so patterns arrive in permutation order.
func generateMonorbsFunc(props, period uint, allowedHeights, must []Height, yield func(*VanillaSiteswap) bool) {
	generateLiftFunc(props, period, allowedHeights, isSingleCycle, must, yield)
}

// generateLiftFiltered is the shared core: it walks landing permutations, keeps
// one per base rotation class, and lifts each base to props props. If keepPerm
// is non-nil only the permutations it accepts contribute, which lets callers
// restrict the output (e.g. to a given cycle structure) without a post-filter.
func generateLiftFiltered(
	props, period uint, allowedHeights []Height, keepPerm func(p []int) bool, must []Height,
) (res []*VanillaSiteswap) {
	generateLiftFunc(props, period, allowedHeights, keepPerm, must, func(s *VanillaSiteswap) bool {
		res = append(res, s)
		return true
	})
	slices.SortFunc(res, func(a, b *VanillaSiteswap) int {
		return cmp.Compare(a.String(), b.String())
	})
	return res
}

// generateLiftFunc is generateLiftFiltered in push mode: it hands each pattern
// to yield as it is built and stops as soon as yield returns false. Patterns
// come in the order the permutation walk produces them, not sorted.
func generateLiftFunc(
	props, period uint, allowedHeights []Height, keepPerm func(p []int) bool, must []Height,
	yield func(*VanillaSiteswap) bool,
) {
	n := int(period)
	if n == 0 || props == 0 {
		return
	}
	allowed := make(map[Height]bool, len(allowedHeights))
	for _, h := range allowedHeights {
		allowed[h] = true
	}
	balls := int(props)
	for p := range permuteN(n, false) {
		if keepPerm != nil && !keepPerm(p) {
			continue
		}
		r := make([]int, n)
		for i := range r {
			r[i] = ((p[i]-i)%n + n) % n
		}
		if leastRotationIndex(r, descending) != 0 {
			// not the greatest rotation, the canonical base of its
			// rotation class; skip to avoid
			// generating the same patterns from a rotated permutation
			continue
		}
		for pat := range lift(r, balls) {
			heights := make([]Height, n)
			ok := true
			for i, h := range pat {
				heights[i] = Height(h)
				if !allowed[heights[i]] {
					ok = false
					break
				}
			}
			if ok && containsMultiset(heights, must) {
				// canonicalise with the same convention as generate so the two
				// produce identical representatives, not just the same classes
				if !yield(Vanilla(heights...).normalizeRotation()) {
					return
				}
			}
		}
	}
}

// generateNum calculcates the number of vanilla siteswaps for the given number of props, period, and maximum height.
// this avoids allocating memory for the siteswaps themselves, but only counts them.
// TODO: could refactor with the above as an iterator?
// By the combinatioral observation (Number of necklaces of sets of beads containing a total of n beads.)
// can use the direct formula
func generateNum(props, period uint, maxHeight Height) (num int) {
	if props < 1 {
		return 0
	}
	if period < 1 {
		return 0
	}
	if uint(maxHeight) < props {
		return 0
	}
	covered := make([]bool, period)
	history := make([]Height, period)
	budget := period * props
	s := Vanilla(make([]Height, period)...)
	var gen func(depth, budget uint, heighLimit Height)
	// todo could make it iteratively even
	gen = func(depth, budget uint, heightLimit Height) {
		if depth >= period {
			if budget != 0 {
				return
			}
			s := Vanilla(history...)
			if ok, _ := s.isRotationNormalized(); !ok {
				return
			}
			num++
			return
		}
		startHeight := Height(0)
		// this avoids searching siteswaps that could surely be rotated
		if depth == 0 {
			startHeight = Height(props)
		}
		for i := 0; i <= int(maxHeight); i++ {
			height := Height(i)
			if height < startHeight || height > min(Height(budget), heightLimit) {
				continue
			}
			pos := (depth + uint(height)) % period
			if covered[pos] {
				continue
			}
			covered[pos] = true
			prev := s.heights[depth]
			s.heights[depth] = height
			history[depth] = height
			gen(depth+1, budget-uint(height), heightLimit)
			covered[pos] = false
			s.heights[depth] = prev
		}
	}
	gen(0, budget, maxHeight)

	return
}

func enumerateMultiplexStates(props uint, maxHeight Height, multiplex int) (states []multiplexState) {
	// could make it an iterator
	// Distribute `props` over the bins 0..maxHeight-1, assigning each bin in
	// order so every distinct multiset (state) is produced exactly once.
	// Recursing over all bins at every level (the previous approach) emitted
	// each state once per permutation of its props, flooding the caller with
	// duplicates and, in the graph, duplicate parallel edges.
	bins := make([]int, int(maxHeight))
	var gen func(pos int, remaining uint)
	gen = func(pos int, remaining uint) {
		if remaining == 0 {
			m := append(multiplexState{}, bins...)
			states = append(states, m.TrimRight())
			return
		}
		if pos >= len(bins) {
			return
		}
		limit := min(int(remaining), multiplex)
		for k := 0; k <= limit; k++ {
			bins[pos] = k
			gen(pos+1, remaining-uint(k))
		}
		bins[pos] = 0
	}
	gen(0, props)
	return states
}

// generateMultiplexWalks collects the closed state-graph walks of the given
// period, either for a fixed start state or over all start states.
func generateMultiplexWalks(
	props, period uint, maxHeight Height, multiplex uint, startState *State,
) []*pattern {
	// TODO: there are a lot of different starting states
	// should have a way to prune them early
	if startState != nil {
		return generateMultiplexSequence(*startState, *startState, period, multiplex)
	}
	res := make([]*pattern, 0)
	for _, state := range enumerateMultiplexStates(props, maxHeight, int(multiplex)) {
		res = append(res, generateMultiplexSequence(state, state, period, multiplex)...)
	}
	return res
}

func sortAndCompact(swaps []*Siteswap) []*Siteswap {
	slices.SortFunc(swaps, func(a, b *Siteswap) int {
		return cmp.Compare(a.Notation, b.Notation)
	})
	return slices.CompactFunc(swaps, func(a, b *Siteswap) bool {
		return a.Notation == b.Notation
	})
}

// GenerateMultiplex generates all multiplex juggling sequences:
// every rotation of a pattern is reported separately.
// Use GenerateMultiplexPatterns to deduplicate rotations.
func GenerateMultiplex(props, period uint, maxHeight Height, multiplex uint, startState *State) []*Siteswap {
	res := generateMultiplexWalks(props, period, maxHeight, multiplex, startState)
	swaps := make([]*Siteswap, len(res))
	for i, p := range res {
		swaps[i] = p.dump()
	}
	return sortAndCompact(swaps)
}

// GenerateMultiplexPatterns generates all multiplex juggling patterns:
// rotations of the same pattern are deduplicated, each pattern is reported
// in its canonical rotation (pattern.canonicalRotation), the one a plain
// pattern among them gets from the vanilla generator too.
//
// TODO(#50): deduplicating after the fact is wasteful; generate each pattern
// only once (e.g. only emit walks that are already in canonical rotation).
func GenerateMultiplexPatterns(props, period uint, maxHeight Height, multiplex uint, startState *State) []*Siteswap {
	res := generateMultiplexWalks(props, period, maxHeight, multiplex, startState)
	swaps := make([]*Siteswap, 0, len(res))
	for _, p := range res {
		// read back, so a pattern without a multiplex is a VanillaSiteswap
		// with the analyses only vanilla has (name, difficulty, inverse, ...)
		ss, err := New(p.canonicalRotation().String())
		if err != nil {
			continue
		}
		swaps = append(swaps, ss)
	}
	return sortAndCompact(swaps)
}

// generateMultiplexSequence implements the matrix picking algorithm from the paper
// Enumerating (multiplex) juggling sequences by Steve Butler and Ron Graham
// This can be used as a brute-force method to count all multiplex siteswaps
// of period n, between states start and end, with at most multiplex m
// This can be used to bootstrap a more efficient recursion to count siteswaps.
// The benefit of this method is that it can also generate the actual siteswaps.
//
// @ requires start.Props() == end.Props()
func generateMultiplexSequence(start, end State, period uint, multiplex uint) (res []*pattern) {
	props := start.Props()
	if props != end.Props() {
		return nil
	}
	if period == 0 {
		return nil
	}
	n := int(period)
	m := int(multiplex)
	width := m * n
	h := max(start.Len()-n, end.Len())
	height := n + h
	// the matrix A is of size (width x height)
	// we do not explicitly build the matrix, but can instead track which columns have been picked
	// and how many more picks are needed in each row
	// For each period, there is a block of m columns representing all possible throws at that beat
	// A one means this prop is thrown on that beat (row)
	picked := make([]bool, width)
	capacities := make([]int, height)
	// init capacities: how many throws still have to be picked for beat i
	for i := range capacities {
		if i < n {
			capacities[i] = m - start.Get(i)
		} else {
			capacities[i] = end.Get(i-n) - start.Get(i)
		}
		// Remark 1 in the paper: a negative row sum means no walks exist
		if capacities[i] < 0 {
			return nil
		}
	}
	// backtracking approach
	// TODO: prune branches early once the partial picks can no longer reach
	// the end state (would need column-by-column instead of row-by-row picking)
	choices := make([][]Height, period)
	var gen func(depth, startWidth int)
	gen = func(depth, startWidth int) {
		if depth >= height {
			res = append(res, newMultiplex(choices...))
			return
		}
		if capacities[depth] <= 0 {
			gen(depth+1, 0)
			return
		}

		for i := startWidth; i < width; i++ {
			// in a block of m columns, the heights must be weakly decreasing
			// we only pick a column if it is the first in its block, or if the previous column in its block has been picked
			// for example for m=3 we do not allow | 0 1 1 | as this is already covered by | 1 1 0 |
			// the startWidth ensures that we do not pick the same matrix again in a different order
			// e.g., not the sequence 0|1 -> 1|1 and 1|0 -> 1|1
			block := i / m
			// in the top-right triangle of the matrix, we cannot pick
			if block > depth {
				break
			}
			if !picked[i] && (i%m == 0 || picked[i-1]) {
				picked[i] = true
				choices[block] = append(choices[block], Height(uint(depth-block)))
				capacities[depth]--
				// note we must stay in the same row until its capacity is full
				// recurse
				gen(depth, i+1)
				// backtrack, undo the above
				capacities[depth]++
				choices[block] = choices[block][:len(choices[block])-1]
				picked[i] = false
			}
		}
	}
	// start the recursion at the top-left corner of the matrix
	gen(0, 0)
	return res
}
