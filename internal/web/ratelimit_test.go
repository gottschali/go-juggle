package web

import (
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
)

func TestIPLimiter(t *testing.T) {
	now := time.Date(2026, 11, 3, 12, 0, 0, 0, time.UTC)
	l := newIPLimiter(2, time.Hour)
	l.now = func() time.Time { return now }

	assert.True(t, l.allow("1.1.1.1"))
	assert.True(t, l.allow("1.1.1.1"))
	assert.False(t, l.allow("1.1.1.1"), "the third in the window is refused")
	assert.True(t, l.allow("2.2.2.2"), "another address has its own count")

	now = now.Add(61 * time.Minute)
	assert.True(t, l.allow("1.1.1.1"), "the window passes")
}
