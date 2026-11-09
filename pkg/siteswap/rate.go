package siteswap

import "math"

// How fast a pattern runs, in catches per minute. Time and catches are
// two readings of the same run, and a pattern's rate is what converts
// one into the other ("2 minutes of 441" is about as much juggling as
// "370 catches of 441").
//
// The model is the usual juggling arithmetic, in two steps.
//
// A throw of height h is in the air for (h - 2*Dwell) beats, where Dwell
// is the fraction of a beat a hand holds a prop. How long a beat lasts
// follows from how long that flight takes in seconds: the juggler throws
// to a comfortable height, and the higher the pattern, the higher they
// throw. Hang time therefore grows with the pattern, as a power of its
// height (AirtimeExponent): faster than the square root a fixed throw
// height would give, because a juggler of more props throws them
// disproportionately higher to make room. Both constants are fitted to
// the run records on juggling-records.com, in catches per second: 3
// balls 2.84, 4 balls 3.30, 5 balls 3.68, 6 balls 3.97, 7 balls 4.66.
//
// The second step is counting: one period of the pattern makes
// CatchesPerPeriod catches and takes its beats, so the catches per
// minute is the beat rate scaled by the catches a beat makes.
//
// The result is a default, not a measurement. It reads those five
// records to within 5% (3 balls 167 a minute, 5 balls 228, 7 balls
// 267), in the right order, which is what a conversion between the two
// metrics needs. A juggler who has timed their own runs knows better, and
// their own rate (or a rate they set by hand) takes precedence over this
// one.
const (
	// Dwell is how much of a beat a prop spends in the hand, in beats.
	// Half a beat is the usual working figure.
	Dwell = 0.5
	// ReferenceAirtime is how long a throw of ReferenceHeight hangs, in
	// seconds: a 3-ball cascade at a record run's tempo, 0.36s a beat.
	ReferenceAirtime = 0.72
	// ReferenceHeight is the height ReferenceAirtime was measured at.
	ReferenceHeight = 3.0
	// AirtimeExponent is how hang time grows with the pattern's height,
	// fitted with ReferenceAirtime to the records above. 0.5 would be a
	// juggler throwing every pattern to the same multiple of its height.
	AirtimeExponent = 0.74
	// MaxBeatsPerSecond caps the tempo at what hands can actually do, so
	// an absurd pattern ("99") gets an absurd-but-finite rate.
	MaxBeatsPerSecond = 10.0
)

// airtime is how long a throw of height h hangs, in seconds, scaled from
// the reference cascade: a juggler of a higher pattern throws higher, so
// the hang time grows with the height (AirtimeExponent).
func airtime(h float64) float64 {
	return ReferenceAirtime * math.Pow(h/ReferenceHeight, AirtimeExponent)
}

// BeatsPerSecond is the tempo of a pattern whose throws run at height h:
// how many throws a second it makes. Zero for a height no hand can hold
// a rhythm at (h <= 2*Dwell, a throw with no flight time at all).
func BeatsPerSecond(h float64) float64 {
	flight := h - 2*Dwell
	if flight <= 0 {
		return 0
	}
	return min(flight/airtime(h), MaxBeatsPerSecond)
}

// effectiveHeight is the height the pattern's tempo is set by: between
// its average throw (the prop count) and its highest one. The highest
// throw bounds the tempo from above -- every beat has to leave room for
// it -- and the average from below, and a pattern that throws high only
// now and then (531, 97531) sits in between.
func effectiveHeight(props int, maxHeight Height) float64 {
	return (float64(props) + float64(maxHeight)) / 2
}

// catchesPerMinute folds the tempo together with the counting: catches in
// one period over the beats that period takes. Zero when the pattern
// makes no catches at all (0, 2) or runs at no tempo.
func catchesPerMinute(props int, maxHeight Height, beats, catches int) float64 {
	if beats <= 0 || catches <= 0 {
		return 0
	}
	bps := BeatsPerSecond(effectiveHeight(props, maxHeight))
	rate := 60 * bps * float64(catches) / float64(beats)
	// One decimal: the model is a ballpark, and a stable short number
	// reads better in an API response than 247.86666666666667.
	return math.Round(rate*10) / 10
}

// CatchesPerMinute is how fast the pattern runs, in catches per minute:
// the rate that turns a duration into a catch count and back. See the
// model's description above.
func (s *VanillaSiteswap) CatchesPerMinute() float64 {
	return catchesPerMinute(s.Props(), s.Height(), s.Period(), s.CatchesPerPeriod())
}

// catchesPerMinute is how fast the pattern runs, in catches per minute.
// The pattern counts in the async beats the tempo is measured in, a sync
// pair taking two. A passing pattern counts every juggler's catches, the
// way a passing record is claimed.
//
// A polyrhythm counts in its written beats, unit grid beats each, its
// highest value rounded up as dump writes it.
func (p *pattern) catchesPerMinute() float64 {
	unit := max(p.unit, 1)
	maxHeight := Height((p.maxHeight() + unit - 1) / unit)
	return catchesPerMinute(p.props(), maxHeight, p.period/unit, p.catchesPerPeriod())
}
