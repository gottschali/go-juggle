package main

import (
	"fmt"
	"math"
)

// badgeColor picks the value side's color by coverage, from shields.io's
// palette.
func badgeColor(percent float64) string {
	switch {
	case percent >= 90:
		return "#4c1"
	case percent >= 80:
		return "#97ca00"
	case percent >= 70:
		return "#dfb317"
	case percent >= 60:
		return "#fe7d37"
	default:
		return "#e05d44"
	}
}

// textWidth estimates the width of Verdana 11px text, wide enough for the
// short labels a badge holds.
func textWidth(s string) int { return int(math.Ceil(6.5*float64(len(s)))) + 10 }

// badgeSVG draws a shields.io-style flat badge, "coverage | 84.6%", made
// here so a private repository needs no outside service to show one.
func badgeSVG(percent float64) string {
	label, value := "coverage", pct(percent)
	lw, vw := textWidth(label), textWidth(value)
	w := lw + vw
	return fmt.Sprintf(`<svg xmlns="http://www.w3.org/2000/svg" width="%[1]d" height="20" role="img"
 aria-label="%[2]s: %[3]s">
<title>%[2]s: %[3]s</title>
<linearGradient id="s" x2="0" y2="100%%">
<stop offset="0" stop-color="#bbb" stop-opacity=".1"/><stop offset="1" stop-opacity=".1"/>
</linearGradient>
<clipPath id="r"><rect width="%[1]d" height="20" rx="3" fill="#fff"/></clipPath>
<g clip-path="url(#r)">
<rect width="%[4]d" height="20" fill="#555"/><rect x="%[4]d" width="%[5]d" height="20" fill="%[6]s"/>
<rect width="%[1]d" height="20" fill="url(#s)"/>
</g>
<g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">
<text x="%[7]d" y="15" fill="#010101" fill-opacity=".3">%[2]s</text><text x="%[7]d" y="14">%[2]s</text>
<text x="%[8]d" y="15" fill="#010101" fill-opacity=".3">%[3]s</text><text x="%[8]d" y="14">%[3]s</text>
</g>
</svg>
`, w, label, value, lw, vw, badgeColor(percent), lw/2, lw+vw/2)
}
