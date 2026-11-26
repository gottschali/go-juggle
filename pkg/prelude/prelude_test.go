package prelude

import (
	"strconv"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
)

func TestSum(t *testing.T) {
	assert.Equal(t, 0, Sum([]int(nil)))
	assert.Equal(t, 9, Sum([]int{5, 3, 1}))
	assert.InDelta(t, 1.5, Sum([]float64{0.5, 1}), 1e-9)
}

func TestMap(t *testing.T) {
	assert.Equal(t, []string{"5", "3", "1"}, Map([]int{5, 3, 1}, strconv.Itoa))
	assert.Empty(t, Map([]int(nil), strconv.Itoa))
}

func TestJoinStringer(t *testing.T) {
	assert.Empty(t, JoinStringer([]time.Duration(nil), ", "))
	assert.Equal(t, "1s", JoinStringer([]time.Duration{time.Second}, ", "))
	assert.Equal(t, "1s, 2m0s", JoinStringer([]time.Duration{time.Second, 2 * time.Minute}, ", "))
}

func TestDeref(t *testing.T) {
	s := "x"
	assert.Equal(t, "x", Deref(&s))
	assert.Empty(t, Deref[string](nil))
	assert.Zero(t, Deref[int](nil))
}
