// Package patternimage draws a siteswap as a still PNG for link previews:
// the card a chat app shows when a pattern's address is pasted (the page's
// og:image). It is a flat, simpler cousin of the web app's share image
// (apps/web/src/lib/patternImage.ts), which samples the animator's sim:
// here each throw is a parabola from the throwing hand to the catching one,
// drawn faintly in its orbit's colour, with the props where they are at the
// moment they are furthest apart, and the notation and name beside them.
package patternimage

import (
	"bytes"
	"fmt"
	"image"
	"image/color"
	"image/draw"
	"image/png"
	"math"
	"sync"

	"golang.org/x/image/font"
	"golang.org/x/image/font/gofont/gobold"
	"golang.org/x/image/font/gofont/goregular"
	"golang.org/x/image/font/opentype"
	"golang.org/x/image/math/fixed"
	"golang.org/x/image/vector"

	"github.com/gottschali/go-juggle/pkg/siteswap"
)

// The image's size: the 1.91:1 that link previews (Open Graph, X's large
// card) crop to.
const (
	Width  = 1200
	Height = 630
)

// Layout, in pixels: the pattern takes a square on the left, the text the
// rest.
const (
	pad        = 48
	square     = Height - 2*pad
	textLeft   = pad + square + pad
	textWidth  = Width - textLeft - pad
	titleMax   = 132
	titleMin   = 40
	nameSize   = 40
	footerSize = 28
)

// The pattern's model, in beats across and up: a juggler's hands sit
// handGap apart, a prop is held dwell beats before it is thrown, and the
// throw leaves from inside the hand and lands outside it, as in a cascade.
const (
	handGap     = 2.0
	jugglerGap  = 6.0
	dwell       = 0.8
	minFlight   = 0.35
	throwInset  = 0.3
	catchOutset = 0.25
	maxStretch  = 4.0
	samples     = 24 // points per arc
	stillSteps  = 8  // moments per beat tried for the still
)

// The web app's orbit palette (orbitShades in apps/web/src/colors.ts,
// Mantine's default shades), so an orbit has the same colour here.
var orbitColors = []color.NRGBA{
	{0x33, 0x9a, 0xf0, 0xff}, // blue.5
	{0xff, 0x6b, 0x6b, 0xff}, // red.5
	{0x40, 0xc0, 0x57, 0xff}, // green.6
	{0xff, 0x92, 0x2b, 0xff}, // orange.5
	{0xcc, 0x5d, 0xe8, 0xff}, // grape.5
	{0x20, 0xc9, 0x97, 0xff}, // teal.5
	{0xfc, 0xc4, 0x19, 0xff}, // yellow.5
	{0xf0, 0x65, 0x95, 0xff}, // pink.5
	{0x22, 0xb8, 0xcf, 0xff}, // cyan.5
	{0x82, 0xc9, 0x1e, 0xff}, // lime.6
	{0x5c, 0x7c, 0xfa, 0xff}, // indigo.5
	{0x84, 0x5e, 0xf7, 0xff}, // violet.5
}

// patternImageColors in apps/web/src/colors.ts.
var (
	background = color.NRGBA{0xff, 0xff, 0xff, 0xff}
	textColor  = color.NRGBA{0x1f, 0x1f, 0x1f, 0xff} // dark.7
	dimmed     = color.NRGBA{0x86, 0x8e, 0x96, 0xff} // gray.6
	handColor  = color.NRGBA{0xad, 0xb5, 0xbd, 0xff} // gray.5
)

// How much of an orbit line shows, out of 255.
const orbitAlpha = 90

type point struct{ x, y float64 }

// arc is one throw in the model: thrown at beat t0 from a, caught at
// t0+flight at b, then held until the prop's next throw at t0+height.
type arc struct {
	t0, flight, height float64
	a, b               point
	orbit, prop, index int
	to                 int
}

func (r arc) apex() float64 { return r.flight * r.flight / 2 }

// at is where the arc's prop is t beats after the throw.
func (r arc) at(t float64) point {
	if t >= r.flight {
		return r.b
	}
	u := t / r.flight
	return point{r.a.x + (r.b.x-r.a.x)*u, 2 * t * (r.flight - t)}
}

func handX(hand, jugglers int) float64 {
	j := hand / 2
	centre := (float64(j) - float64(jugglers-1)/2) * jugglerGap
	if hand%2 == 0 {
		return centre - handGap/2
	}
	return centre + handGap/2
}

// inward is the direction from a hand to its juggler's centre.
func inward(hand int) float64 {
	if hand%2 == 0 {
		return 1
	}
	return -1
}

func arcOf(f siteswap.Flight, jugglers int) arc {
	h := float64(f.Height)
	flight := math.Max(h-dwell, minFlight)
	return arc{
		t0:     float64(f.Beat),
		flight: flight,
		height: h,
		a:      point{handX(f.Hand, jugglers) + inward(f.Hand)*throwInset, 0},
		b:      point{handX(f.To, jugglers) - inward(f.To)*catchOutset, 0},
		orbit:  f.Orbit,
		prop:   f.Prop,
		index:  f.Index,
		to:     f.To,
	}
}

// Text is what is written beside the pattern.
type Text struct {
	Title    string // the notation
	Subtitle string // the name, if any
	Footer   string
}

// Render draws the pattern of `notation` with its text as a PNG.
func Render(notation string, text Text) ([]byte, error) {
	// One round of the hands, so an odd period's left-hand throws are drawn too.
	l, err := siteswap.NewLadder(notation, siteswap.LadderLength{Span: true})
	if err != nil {
		return nil, err
	}
	img := image.NewNRGBA(image.Rect(0, 0, Width, Height))
	draw.Draw(img, img.Bounds(), image.NewUniform(background), image.Point{}, draw.Src)
	drawPattern(img, l)
	if err := drawText(img, text); err != nil {
		return nil, err
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		return nil, fmt.Errorf("encode the image: %w", err)
	}
	return buf.Bytes(), nil
}

func drawPattern(img *image.NRGBA, l *siteswap.Ladder) {
	jugglers := max(l.Jugglers, 1)
	var span, all []arc
	for _, f := range l.Throws {
		if f.Height > 0 {
			span = append(span, arcOf(f, jugglers))
		}
	}
	all = append(all, span...)
	for _, f := range l.Incoming {
		if f.Height > 0 {
			all = append(all, arcOf(f, jugglers))
		}
	}
	if len(span) == 0 {
		return
	}

	// The model's extent: every arc and the hands under them.
	minX, maxX, top := math.Inf(1), math.Inf(-1), 0.0
	for _, r := range span {
		minX = math.Min(minX, math.Min(r.a.x, r.b.x))
		maxX = math.Max(maxX, math.Max(r.a.x, r.b.x))
		top = math.Max(top, r.apex())
	}
	for h := range 2 * jugglers {
		minX = math.Min(minX, handX(h, jugglers)-handGap/2)
		maxX = math.Max(maxX, handX(h, jugglers)+handGap/2)
	}
	bottom := -0.6
	// Up and across scale apart: a high pattern is a thin column at true
	// proportions, so it is drawn up to maxStretch times as wide.
	sy := square / math.Max(maxX-minX, top-bottom)
	sx := math.Min(square/(maxX-minX), maxStretch*sy)
	ballR := math.Max(square*0.03, math.Min(square*0.045, math.Min(sx, sy)*0.3))
	// Centred in the square, the hands at the bottom of what the arcs need.
	offX := pad + (square-(maxX-minX)*sx)/2 - minX*sx
	baseY := pad + (square+(top-bottom)*sy)/2 + bottom*sy
	toPx := func(p point) point { return point{offX + p.x*sx, baseY - p.y*sy} }

	// The orbits, faint: each throw of the span as its parabola.
	for _, r := range span {
		pts := make([]point, samples+1)
		for k := range pts {
			pts[k] = toPx(r.at(r.flight * float64(k) / samples))
		}
		c := orbitColors[r.orbit%len(orbitColors)]
		c.A = orbitAlpha
		stroke(img, pts, ballR*0.22, c)
	}

	// The hands, a bar under where they catch.
	for h := range 2 * jugglers {
		x := handX(h, jugglers)
		p := toPx(point{x, 0})
		y := p.y + ballR*1.1
		stroke(img, []point{{p.x - ballR*1.4, y}, {p.x + ballR*1.4, y}}, ballR*0.3, handColor)
	}

	t := stillMoment(all, float64(l.Beats), toPx)
	for _, b := range propsAt(all, t, toPx, ballR) {
		fill(img, orbitColors[b.orbit%len(orbitColors)], circle(b.p, ballR))
	}
}

type ball struct {
	p     point
	orbit int
}

// propsAt is where every prop is at beat t: in the air on the throw that
// has it, or in the catching hand until its next throw. A multiplex's props
// in one hand sit side by side.
func propsAt(arcs []arc, t float64, toPx func(point) point, ballR float64) []ball {
	var out []ball
	for _, r := range arcs {
		dt := t - r.t0
		if dt < 0 || dt >= r.height {
			continue
		}
		p := toPx(r.at(dt))
		if dt >= r.flight {
			p.x += float64(r.index) * ballR * 2.1 * inward(r.to)
		}
		out = append(out, ball{p, r.orbit})
	}
	return out
}

// stillMoment is the beat in the first `beats` at which the closest two
// props are furthest apart, so none hides behind another.
func stillMoment(arcs []arc, beats float64, toPx func(point) point) float64 {
	best, bestGap := 0.0, -1.0
	steps := int(beats * stillSteps)
	for k := range steps {
		t := float64(k) / stillSteps
		balls := propsAt(arcs, t, toPx, 0)
		gap := math.Inf(1)
		for i := range balls {
			for j := i + 1; j < len(balls); j++ {
				gap = math.Min(gap, math.Hypot(balls[i].p.x-balls[j].p.x, balls[i].p.y-balls[j].p.y))
			}
		}
		if gap > bestGap {
			best, bestGap = t, gap
		}
	}
	return best
}

// goFonts are the Go fonts the text is set in.
type goFonts struct{ bold, regular *opentype.Font }

// fonts parses them once.
var fonts = sync.OnceValues(func() (goFonts, error) {
	bold, err := opentype.Parse(gobold.TTF)
	if err != nil {
		return goFonts{}, fmt.Errorf("parse the font: %w", err)
	}
	regular, err := opentype.Parse(goregular.TTF)
	if err != nil {
		return goFonts{}, fmt.Errorf("parse the font: %w", err)
	}
	return goFonts{bold, regular}, nil
})

func drawText(img *image.NRGBA, text Text) error {
	f, err := fonts()
	if err != nil {
		return err
	}
	bold, regular := f.bold, f.regular
	face := func(f *opentype.Font, size float64) (font.Face, error) {
		return opentype.NewFace(f, &opentype.FaceOptions{Size: size, DPI: 72, Hinting: font.HintingFull})
	}

	// The notation as large as fits, then the name under it, centred on the
	// image's height together.
	size := float64(titleMax)
	var title font.Face
	for {
		title, err = face(bold, size)
		if err != nil {
			return err
		}
		if font.MeasureString(title, text.Title).Ceil() <= textWidth || size <= titleMin {
			break
		}
		size -= 4
	}
	name, err := face(regular, nameSize)
	if err != nil {
		return err
	}
	footer, err := face(regular, footerSize)
	if err != nil {
		return err
	}

	block := size
	if text.Subtitle != "" {
		block += nameSize * 1.6
	}
	y := (Height-block)/2 + size*0.8
	write(img, title, textColor, text.Title, y)
	if text.Subtitle != "" {
		write(img, name, dimmed, fit(name, text.Subtitle), y+nameSize*1.6)
	}
	if text.Footer != "" {
		write(img, footer, dimmed, fit(footer, text.Footer), Height-pad)
	}
	return nil
}

func write(img *image.NRGBA, face font.Face, c color.Color, s string, baseline float64) {
	d := font.Drawer{Dst: img, Src: image.NewUniform(c), Face: face,
		Dot: fixed.P(textLeft, int(baseline))}
	d.DrawString(s)
}

// fit cuts s, with an ellipsis, to the text column's width.
func fit(face font.Face, s string) string {
	if font.MeasureString(face, s).Ceil() <= textWidth {
		return s
	}
	r := []rune(s)
	for len(r) > 0 && font.MeasureString(face, string(r)+"…").Ceil() > textWidth {
		r = r[:len(r)-1]
	}
	return string(r) + "…"
}

// fill draws the polygons as one shape: where they overlap it is drawn
// once, so a translucent stroke does not darken at its joins.
func fill(img *image.NRGBA, c color.NRGBA, polys ...[]point) {
	// Rasterized within the shape's bounds only: a canvas-sized pass per
	// shape is most of the time an image takes.
	minX, minY, maxX, maxY := math.Inf(1), math.Inf(1), math.Inf(-1), math.Inf(-1)
	for _, poly := range polys {
		for _, p := range poly {
			minX, minY = math.Min(minX, p.x), math.Min(minY, p.y)
			maxX, maxY = math.Max(maxX, p.x), math.Max(maxY, p.y)
		}
	}
	box := image.Rect(int(math.Floor(minX)), int(math.Floor(minY)), int(math.Ceil(maxX))+1, int(math.Ceil(maxY))+1).
		Intersect(img.Bounds())
	if box.Empty() {
		return
	}
	var z vector.Rasterizer
	z.Reset(box.Dx(), box.Dy())
	ox, oy := float64(box.Min.X), float64(box.Min.Y)
	for _, poly := range polys {
		if len(poly) < 3 {
			continue
		}
		// One winding for all, so overlaps add up rather than cancel.
		if area(poly) < 0 {
			for i, j := 0, len(poly)-1; i < j; i, j = i+1, j-1 {
				poly[i], poly[j] = poly[j], poly[i]
			}
		}
		z.MoveTo(float32(poly[0].x-ox), float32(poly[0].y-oy))
		for _, p := range poly[1:] {
			z.LineTo(float32(p.x-ox), float32(p.y-oy))
		}
		z.ClosePath()
	}
	z.Draw(img, box, image.NewUniform(c), image.Point{})
}

// stroke draws a polyline with round joins and caps.
func stroke(img *image.NRGBA, pts []point, width float64, c color.NRGBA) {
	r := width / 2
	var polys [][]point
	for i, p := range pts {
		polys = append(polys, circle(p, r))
		if i == 0 {
			continue
		}
		q := pts[i-1]
		dx, dy := p.x-q.x, p.y-q.y
		n := math.Hypot(dx, dy)
		if n == 0 {
			continue
		}
		nx, ny := -dy/n*r, dx/n*r
		polys = append(polys, []point{{q.x + nx, q.y + ny}, {p.x + nx, p.y + ny}, {p.x - nx, p.y - ny}, {q.x - nx, q.y - ny}})
	}
	fill(img, c, polys...)
}

func circle(c point, r float64) []point {
	n := max(12, int(r*1.5))
	pts := make([]point, n)
	for i := range pts {
		a := 2 * math.Pi * float64(i) / float64(n)
		pts[i] = point{c.x + r*math.Cos(a), c.y + r*math.Sin(a)}
	}
	return pts
}

func area(poly []point) float64 {
	s := 0.0
	for i, p := range poly {
		q := poly[(i+1)%len(poly)]
		s += p.x*q.y - q.x*p.y
	}
	return s / 2
}
