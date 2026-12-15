package siteswap

import (
	"cmp"
	"fmt"
	"slices"
	"strconv"
	"strings"
)

// LadderColor says what the throws of a ladder are told apart by.
type LadderColor string

// The ways to colour a ladder.
const (
	ColorOrbit  LadderColor = "orbit"  // the site orbit of a throw
	ColorProp   LadderColor = "prop"   // the prop thrown
	ColorHeight LadderColor = "height" // the height of a throw
	ColorNone   LadderColor = "none"
)

// LadderText is how a ladder is drawn as text.
type LadderText struct {
	// Hands is the rows each juggler has: 1 draws a single axis with all
	// throws as arcs above it, 2 a ladder with a row for each hand. Zero
	// is 2.
	Hands int
	// Color is what the throws are coloured by, with ANSI escapes. Zero is
	// ColorNone.
	Color LadderColor
}

// beatWidth is the columns a beat takes, and gutter those before the first
// beat, which name the hands.
const (
	beatWidth = 4
	gutter    = 4
)

// The directions a box-drawing character joins.
const (
	dirN uint8 = 1 << iota
	dirE
	dirS
	dirW
)

// boxRunes draws the lines through a cell, by the directions it joins.
var boxRunes = [16]rune{
	' ', '╵', '╶', '╰', '╷', '│', '╭', '├', '╴', '╯', '─', '┴', '╮', '┤', '┬', '┼',
}

// cell is one character of the drawing: the lines through it, or a mark
// that stands for them, and its colour (-1 for none).
type cell struct {
	lines uint8
	mark  rune
	color int
}

type canvas [][]cell

func newCanvas(rows, cols int) canvas {
	c := make(canvas, rows)
	for y := range c {
		c[y] = make([]cell, cols)
		for x := range c[y] {
			c[y][x].color = -1
		}
	}
	return c
}

// join draws lines through a cell, coloured.
func (c canvas) join(y, x int, lines uint8, color int) {
	c[y][x].lines |= lines
	if color >= 0 {
		c[y][x].color = color
	}
}

// mark puts a character in a cell, over any lines.
func (c canvas) mark(y, x int, r rune, color int) {
	c[y][x].mark = r
	if color >= 0 {
		c[y][x].color = color
	}
}

// stairs draws a throw from the row ys at column xs to the row ye at xe as
// a path of horizontal runs, one row lower (or higher) each, the steps
// spread from just after the start to just before the end.
func (c canvas) stairs(xs, xe, ys, ye, color int) {
	dir := 1
	if ye < ys {
		dir = -1
	}
	steps := (ye - ys) * dir
	column := func(i int) int { // the column of step i, 1 to steps
		if steps == 1 {
			return (xs + xe) / 2
		}
		return xs + 1 + (xe-xs-2)*(i-1)/(steps-1)
	}
	vertical := func(col, r1, r2 int) {
		lo, hi := min(r1, r2), max(r1, r2)
		c.join(lo, col, dirS, color)
		c.join(hi, col, dirN, color)
		for r := lo + 1; r < hi; r++ {
			c.join(r, col, dirN|dirS, color)
		}
	}
	for i := 1; i <= steps; i++ {
		r := ys + (i-1)*dir
		col := column(i)
		if i > 1 {
			if prev := column(i - 1); prev < col {
				c.join(r, prev, dirE, color)
				c.join(r, col, dirW, color)
				for x := prev + 1; x < col; x++ {
					c.join(r, x, dirE|dirW, color)
				}
			}
		}
		vertical(col, r, r+dir)
	}
}

// arc is a throw that lands in the hand it left, drawn as a bracket over
// or under the hand's row.
type arc struct {
	t     Flight
	line  int
	above bool
	level int // 1 is the closest to the row
}

// Text draws the ladder as text: a row for each hand (or one a juggler),
// the beats along it, an arc for a throw that stays in a hand and a slanted
// line for one that crosses to another.
func (l *Ladder) Text(style LadderText) string {
	perJuggler := 2
	if style.Hands == 1 {
		perJuggler = 1
	}
	lines := l.Jugglers * perJuggler
	lineOf := func(hand int) int {
		if perJuggler == 1 {
			return hand / 2
		}
		return hand
	}
	colorOf := func(t Flight) int {
		switch style.Color {
		case ColorOrbit:
			return t.Orbit
		case ColorProp:
			return t.Prop
		case ColorHeight:
			return int(t.Height)
		default:
			return -1
		}
	}

	// the arcs, longest first so that they nest
	var arcs []*arc
	for _, t := range l.Throws {
		if from := lineOf(t.Hand); from == lineOf(t.To) {
			above := perJuggler == 1 || t.Hand%2 == 0
			arcs = append(arcs, &arc{t: t, line: from, above: above})
		}
	}
	slices.SortStableFunc(arcs, func(a, b *arc) int { return -cmp.Compare(a.t.Height, b.t.Height) })
	type side struct {
		line  int
		above bool
	}
	taken := map[side][][]*arc{}
	levels := map[side]int{}
	for _, a := range arcs {
		key := side{a.line, a.above}
		for level := 0; ; level++ {
			if level == len(taken[key]) {
				taken[key] = append(taken[key], nil)
			}
			clash := slices.ContainsFunc(taken[key][level], func(b *arc) bool {
				return a.t.Beat < b.t.Beat+int(b.t.Height) && b.t.Beat < a.t.Beat+int(a.t.Height)
			})
			if !clash {
				taken[key][level] = append(taken[key][level], a)
				a.level = level + 1
				levels[key] = max(levels[key], a.level)
				break
			}
		}
	}

	// the rows: each line with room over and under it for its arcs
	row := make([]int, lines)
	y := 0
	for i := range lines {
		y += levels[side{i, true}]
		row[i] = y
		y += 1 + levels[side{i, false}]
		if i < lines-1 {
			y += 3 // room for the slanted lines
		}
	}
	numbers := y + 1
	last := 0
	for _, t := range l.Throws {
		last = max(last, t.Beat+int(t.Height))
	}
	cols := gutter + (last+1)*beatWidth + 2
	c := newCanvas(numbers+1, cols)
	x := func(beat int) int { return gutter + beat*beatWidth + beatWidth/2 }

	// the hands' rows, from the first beat to the last
	for i := range lines {
		for j, r := range handName(i, perJuggler, l.Jugglers) {
			c.mark(row[i], j, r, -1)
		}
		for col := x(0) - 1; col <= x(last)+1; col++ {
			c.join(row[i], col, dirE|dirW, -1)
		}
	}
	for _, a := range arcs {
		from, to := x(a.t.Beat)+1, x(a.t.Beat+int(a.t.Height))-1
		color := colorOf(a.t)
		top, linkDir, cornerDir := row[a.line]-a.level, dirN, dirS
		if !a.above {
			top, linkDir, cornerDir = row[a.line]+a.level, dirS, dirN
		}
		// legs from the row to the end of the arc
		for y := min(top, row[a.line]) + 1; y < max(top, row[a.line]); y++ {
			c.join(y, from, dirN|dirS, color)
			c.join(y, to, dirN|dirS, color)
		}
		c.join(row[a.line], from, linkDir, color)
		c.join(row[a.line], to, linkDir, color)
		c.join(top, from, dirE|cornerDir, color)
		c.join(top, to, dirW|cornerDir, color)
		for col := from + 1; col < to; col++ {
			c.join(top, col, dirE|dirW, color)
		}
		label := strconv.Itoa(int(a.t.Height))
		if h := int(a.t.Height); h >= 10 {
			label = string(rune('a' + h - 10))
		}
		c.mark(top, (from+to)/2, rune(label[0]), color)
	}

	// the stairs from hand to hand
	for _, t := range l.Throws {
		from, to := lineOf(t.Hand), lineOf(t.To)
		if from == to {
			continue
		}
		c.stairs(x(t.Beat), x(t.Beat+int(t.Height)), row[from], row[to], colorOf(t))
	}

	// the beats: a dot where a hand throws or catches, and their numbers
	for _, t := range l.Throws {
		c.mark(row[lineOf(t.Hand)], x(t.Beat), '●', colorOf(t))
		end := t.Beat + int(t.Height)
		if end >= l.Beats {
			if r, col := row[lineOf(t.To)], x(end); c[r][col].mark == 0 {
				c.mark(r, col, '○', colorOf(t))
			}
		}
	}
	for beat := 0; beat <= last; beat++ {
		s := strconv.Itoa(beat)
		start := x(beat) - len(s)/2
		for i, r := range s {
			if col := start + i; col >= 0 && col < cols {
				c.mark(numbers, col, r, -1)
			}
		}
	}
	return c.String(style.Color != ColorNone && style.Color != "")
}

// palette is the ANSI 256-colour codes the colours of a ladder cycle through.
var palette = []int{9, 12, 10, 11, 13, 14, 208, 141, 203, 118}

// String is the drawing, in colour if asked.
func (c canvas) String(colour bool) string {
	var sb strings.Builder
	for _, line := range c {
		active := -1
		var out strings.Builder
		for _, ce := range line {
			r := ce.mark
			if r == 0 {
				r = boxRunes[ce.lines]
			}
			want := -1
			if colour && r != ' ' && ce.color >= 0 {
				want = palette[ce.color%len(palette)]
			}
			if want != active {
				if active >= 0 {
					out.WriteString("\x1b[0m")
				}
				if want >= 0 {
					fmt.Fprintf(&out, "\x1b[38;5;%dm", want)
				}
				active = want
			}
			out.WriteRune(r)
		}
		if active >= 0 {
			out.WriteString("\x1b[0m")
		}
		sb.WriteString(strings.TrimRight(out.String(), " "))
		sb.WriteByte('\n')
	}
	return sb.String()
}

// handName labels a row: R and L for a juggler's hands, and the juggler's
// number among several.
func handName(line, perJuggler, jugglers int) string {
	juggler, side := line, 0
	if perJuggler == 2 {
		juggler, side = line/2, line%2
	}
	name := ""
	if perJuggler == 2 {
		name = string("RL"[side])
	}
	if jugglers > 1 {
		name += strconv.Itoa(juggler + 1)
	}
	return name
}
