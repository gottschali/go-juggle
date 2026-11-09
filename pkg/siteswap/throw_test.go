package siteswap

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestHeightString(t *testing.T) {
	for h, want := range map[Height]string{0: "0", 1: "1", 9: "9", 10: "a", 11: "b", 24: "o"} {
		assert.Equal(t, want, h.String(), "Height(%d)", h)
	}
	assert.Equal(t, "o", Height(MaxThrowHeight).String(), "the highest throw has a digit")
	assert.Equal(t, "25", Height(MaxThrowHeight+1).String(), "one past it is written in digits")
}

func TestHeightsString(t *testing.T) {
	assert.Equal(t, "0", Heights{}.String(), "no throw is a zero")
	assert.Equal(t, "5", Heights{5}.String(), "one throw is not a multiplex")
	assert.Equal(t, "[34]", Heights{3, 4}.String())
	assert.Equal(t, "[7a]", Heights{7, 10}.String())
}

func TestSimpleThrows(t *testing.T) {
	throws := SimpleThrows(5, 3, 1)
	if assert.Len(t, throws, 3) {
		for i, want := range []Height{5, 3, 1} {
			assert.Equal(t, want, throws[i].Height())
			assert.Equal(t, manipulator{}, throws[i].Source(), "a throw of height only has no hands")
			assert.Equal(t, manipulator{}, throws[i].Target())
		}
		assert.Equal(t, "5", throws[0].String())
	}
	assert.Empty(t, SimpleThrows())
}

func TestGeneralThrow(t *testing.T) {
	th := generalThrow{height: 4, source: manipulator{juggler: 0, hand: 0}}
	var throw Throw = th
	assert.Equal(t, Height(4), throw.Height())
	assert.Equal(t, manipulator{}, throw.Source())
	assert.Equal(t, "4", throw.String())

	th.X()
	assert.True(t, th.crossed)
	assert.Equal(t, manipulator{juggler: 0, hand: 1}, th.target, "a crossing throw goes to the other hand")
	assert.Equal(t, "4x", th.String())

	th.P()
	assert.True(t, th.passed)
	assert.Equal(t, 1, th.target.juggler, "a pass goes to the next juggler")
	assert.Equal(t, "4xp", th.String())
	assert.Equal(t, th.target, th.Target())

	// From the left hand a crossing throw goes to the right.
	left := generalThrow{height: 3, source: manipulator{hand: 1}}
	left.X()
	assert.Equal(t, 0, left.target.hand)
}

func TestJoinThrows(t *testing.T) {
	assert.Equal(t, "53", joinThrows([]Throw{Height(5), Height(3)}))
	assert.Equal(t, "o3", joinThrows([]Throw{Height(24), Height(3)}))
	// a throw above o takes digits, so the throws need commas between them
	assert.Equal(t, "25,3", joinThrows([]Throw{Height(25), Height(3)}))
}
