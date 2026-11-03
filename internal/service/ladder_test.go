package service

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

func TestMakeLadder(t *testing.T) {
	s := NewSiteswapService()

	l := must.OK(s.MakeLadder("741", "full", 0))(t)
	assert.Equal(t, 12, l.Beats)
	assert.Equal(t, 12, l.FullPeriod)

	assert.Equal(t, 6, must.OK(s.MakeLadder("531", "2", 0))(t).Beats)
	assert.Equal(t, 6, must.OK(s.MakeLadder("531", "span", 0))(t).Beats, "the hands swap every period of an odd pattern")
	assert.Equal(t, 2, must.OK(s.MakeLadder("4", "span", 0))(t).Beats)
	assert.Equal(t, 3, must.OK(s.MakeLadder("531", "", 0))(t).Beats, "a period unless told otherwise")
	assert.Equal(t, 24, must.OK(s.MakeLadder("531", "full", 24))(t).Beats, "beats win over repeat")

	for _, bad := range []struct{ pattern, repeat string }{
		{"54", "period"}, {"531", "often"}, {"531", "0"},
	} {
		_, err := s.MakeLadder(bad.pattern, bad.repeat, 0)
		require.Error(t, err, bad)
	}
}

func TestMakeLadderText(t *testing.T) {
	s := NewSiteswapService()

	text := must.OK(s.MakeLadderText("531", "period", 0, 2, ""))(t)
	assert.Contains(t, text, "●")
	assert.NotContains(t, text, "\x1b[")
	assert.Contains(t, must.OK(s.MakeLadderText("531", "period", 0, 1, "prop"))(t), "\x1b[")

	_, err := s.MakeLadderText("531", "period", 0, 3, "")
	require.Error(t, err)
	_, err = s.MakeLadderText("531", "period", 0, 2, "pink")
	require.Error(t, err)
}
