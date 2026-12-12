package patternimage

import (
	"bytes"
	"fmt"
	"image"
	"image/color"
	"image/draw"
	"image/gif"
	"math"

	"github.com/gottschali/go-juggle/pkg/siteswap"
)

const (
	gifWidth       = 480
	gifHeight      = 360
	gifPad         = 28
	gifFramesPerBt = 8
	gifDelayCs     = 4 // 40ms per frame (25 fps)
	gifMaxFrames   = 120
	gifOrbAlpha    = 80
)

// RenderGIF renders a looping animated GIF of the siteswap pattern's throws
// and props over one span of the pattern.
func RenderGIF(notation string) ([]byte, error) {
	l, err := siteswap.NewLadder(notation, siteswap.LadderLength{Span: true})
	if err != nil {
		return nil, err
	}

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

	// Build a compact background frame (orbit arcs + hands) once, then stamp
	// props onto each frame.
	bg := image.NewNRGBA(image.Rect(0, 0, gifWidth, gifHeight))
	draw.Draw(bg, bg.Bounds(), image.NewUniform(background), image.Point{}, draw.Src)

	toPx, ballR := gifTransform(span, jugglers)
	if len(span) > 0 {
		for _, r := range span {
			pts := make([]point, samples+1)
			for k := range pts {
				pts[k] = toPx(r.at(r.flight * float64(k) / samples))
			}
			c := orbitColors[r.orbit%len(orbitColors)]
			c.A = gifOrbAlpha
			stroke(bg, pts, ballR*0.2, c)
		}
	}
	for h := range 2 * jugglers {
		x := handX(h, jugglers)
		p := toPx(point{x, 0})
		y := p.y + ballR*1.1
		stroke(bg, []point{{p.x - ballR*1.4, y}, {p.x + ballR*1.4, y}}, ballR*0.28, handColor)
	}

	palette := gifPalette()
	totalBeats := max(l.Beats, 1)
	totalFrames := min(totalBeats*gifFramesPerBt, gifMaxFrames)
	frames := make([]*image.Paletted, totalFrames)
	delays := make([]int, totalFrames)

	for i := range totalFrames {
		t := float64(i) / float64(totalFrames) * float64(totalBeats)
		frameImg := image.NewNRGBA(bg.Bounds())
		copy(frameImg.Pix, bg.Pix)
		for _, b := range propsAt(all, t, toPx, ballR) {
			fill(frameImg, orbitColors[b.orbit%len(orbitColors)], circle(b.p, ballR))
		}
		pal := image.NewPaletted(frameImg.Bounds(), palette)
		draw.Draw(pal, pal.Bounds(), frameImg, image.Point{}, draw.Src)
		frames[i] = pal
		delays[i] = gifDelayCs
	}

	var buf bytes.Buffer
	if err := gif.EncodeAll(&buf, &gif.GIF{
		Image: frames,
		Delay: delays,
	}); err != nil {
		return nil, fmt.Errorf("encode gif: %w", err)
	}
	return buf.Bytes(), nil
}

func gifTransform(span []arc, jugglers int) (func(point) point, float64) {
	w := float64(gifWidth - 2*gifPad)
	h := float64(gifHeight - 2*gifPad)
	minX, maxX, top := math.Inf(1), math.Inf(-1), 2.0
	for _, r := range span {
		minX = math.Min(minX, math.Min(r.a.x, r.b.x))
		maxX = math.Max(maxX, math.Max(r.a.x, r.b.x))
		top = math.Max(top, r.apex())
	}
	for hand := range 2 * jugglers {
		minX = math.Min(minX, handX(hand, jugglers)-handGap/2)
		maxX = math.Max(maxX, handX(hand, jugglers)+handGap/2)
	}
	bottom := -0.6
	sy := h / math.Max(maxX-minX, top-bottom)
	sx := math.Min(w/(maxX-minX), maxStretch*sy)
	ballR := math.Max(h*0.032, math.Min(h*0.048, math.Min(sx, sy)*0.3))
	offX := gifPad + (w-(maxX-minX)*sx)/2 - minX*sx
	baseY := gifPad + (h+(top-bottom)*sy)/2 + bottom*sy
	return func(p point) point { return point{offX + p.x*sx, baseY - p.y*sy} }, ballR
}

func gifPalette() color.Palette {
	pal := color.Palette{background, handColor, textColor, dimmed}
	for _, c := range orbitColors {
		pal = append(pal, c)
		// Blended faint orbit color against white background.
		a := float64(gifOrbAlpha) / 255.0
		blend := func(ch uint8) uint8 { return uint8(math.Round(float64(ch)*a + 255.0*(1-a))) }
		pal = append(pal, color.NRGBA{blend(c.R), blend(c.G), blend(c.B), 0xff})
	}
	return pal
}
