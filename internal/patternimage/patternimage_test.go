package patternimage

import (
	"bytes"
	"image/png"
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
	"github.com/gottschali/go-juggle/pkg/siteswap"
)

func TestRender(t *testing.T) {
	for _, p := range []string{"3", "531", "441", "97531", "(4,4)", "(6x,4)*", "[43]23", "<3p|3p>", "0", "b"} {
		t.Run(p, func(t *testing.T) {
			out := must.OK(Render(p, Text{Title: p, Subtitle: "A name", Footer: "Go Juggle"}))(t)
			img := must.OK(png.Decode(bytes.NewReader(out)))(t)
			assert.Equal(t, Width, img.Bounds().Dx())
			assert.Equal(t, Height, img.Bounds().Dy())
			if dir := os.Getenv("PATTERNIMAGE_DUMP"); dir != "" {
				require.NoError(t, os.WriteFile(filepath.Join(dir, "og-"+filepath.Base(p)+".png"), out, 0o644))
			}
		})
	}
}

func TestRenderRejectsAnInvalidPattern(t *testing.T) {
	_, err := Render("54", Text{Title: "54"})
	assert.Error(t, err)
}

func TestEveryPropIsSomewhereOnce(t *testing.T) {
	for _, p := range []string{"3", "531", "441", "(4,4)", "[43]23", "<3p|3p>"} {
		t.Run(p, func(t *testing.T) {
			l := must.OK(siteswap.NewLadder(p, siteswap.LadderLength{Span: true}))(t)
			var arcs []arc
			for _, f := range append(l.Throws, l.Incoming...) {
				if f.Height > 0 {
					arcs = append(arcs, arcOf(f, l.Jugglers))
				}
			}
			id := func(q point) point { return q }
			for k := range l.Beats * stillSteps {
				assert.Len(t, propsAt(arcs, float64(k)/stillSteps, id, 0), l.Props, "beat %v", float64(k)/stillSteps)
			}
		})
	}
}

func BenchmarkRender(b *testing.B) {
	for b.Loop() {
		if _, err := Render("97531", Text{Title: "97531", Subtitle: "A name", Footer: "Go Juggle"}); err != nil {
			b.Fatal(err)
		}
	}
}
