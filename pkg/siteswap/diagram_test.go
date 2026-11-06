package siteswap

import (
	"os"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

// TestDiagramASCIIRoundTrip guards against any change in the textual diagram:
// the structured grid must reproduce the captured golden output exactly, and
// Diagram itself must keep deriving from the grid.
func TestDiagramASCIIRoundTrip(t *testing.T) {
	cases := []struct{ props, height int }{
		{2, 3},
		{3, 4},
		{3, 5},
		{4, 6},
	}
	for _, c := range cases {
		t.Run(goldenName(c.props, c.height), func(t *testing.T) {
			golden := goldenName(c.props, c.height)
			want, err := os.ReadFile(golden)
			require.NoError(t, err, "read golden %s", golden)

			got, err := Diagram(c.props, c.height)
			require.NoError(t, err, "Diagram(%d,%d)", c.props, c.height)
			assert.Equal(t, string(want), got, "Diagram(%d,%d) mismatch:\n--- got ---\n%s\n--- want ---\n%s", c.props, c.height, got, want)

			grid := must.OK(BuildDiagramGrid(c.props, c.height))(t, "BuildDiagramGrid(%d,%d)", c.props, c.height)
			assert.Equal(t, string(want), grid.ASCII(), "grid.ASCII(%d,%d) does not match golden", c.props, c.height)
		})
	}
}

func goldenName(props, height int) string {
	return "testdata/diagram_" + itoa(props) + "_" + itoa(height) + ".txt"
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	var b []byte
	for n > 0 {
		b = append([]byte{byte('0' + n%10)}, b...)
		n /= 10
	}
	return string(b)
}
