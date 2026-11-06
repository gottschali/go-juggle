package siteswap

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestLadderModel(t *testing.T) {
	l, err := NewLadder("741", LadderLength{Full: true})
	require.NoError(t, err)
	assert.Equal(t, 1, l.Step)
	assert.Equal(t, 12, l.Beats)
	assert.Equal(t, 4, l.Props)
	assert.Equal(t, 1, l.Orbits)
	assert.Equal(t, 6, l.Span)
	assert.Equal(t, 12, l.FullPeriod)
	assert.Len(t, l.Throws, 12) // one throw a beat, no gaps

	l, err = NewLadder("531", LadderLength{Periods: 2})
	require.NoError(t, err)
	assert.Equal(t, 6, l.Beats)

	_, err = NewLadder("54", LadderLength{})
	require.Error(t, err)
	_, err = NewLadder("3", LadderLength{Beats: MaxLadderBeats + 1})
	require.Error(t, err)
}
