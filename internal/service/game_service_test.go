package service

import (
	"context"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

func TestGameService_RecordsOnlyGoUp(t *testing.T) {
	q := newTestQueries(t)
	games := NewGameService(q)
	ctx := context.Background()
	user := createTestUser(t, q)

	assert.Equal(t, GameRecords{}, must.OK(games.Get(ctx, user.ID))(t), "no records before any are set")

	got := must.OK(games.Raise(ctx, user.ID, GameRecords{ClearedLevel: 3, HardcoreBest: 2}))(t)
	require.Equal(t, GameRecords{ClearedLevel: 3, HardcoreBest: 2}, got)

	// A device that only knows an older record cannot lower a better one, and
	// each record is raised on its own.
	got = must.OK(games.Raise(ctx, user.ID, GameRecords{ClearedLevel: 1, HardcoreBest: 5}))(t)
	assert.Equal(t, GameRecords{ClearedLevel: 3, HardcoreBest: 5}, got)
	assert.Equal(t, got, must.OK(games.Get(ctx, user.ID))(t))
}
