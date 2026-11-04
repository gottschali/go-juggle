package service

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

func TestDeriveSteps(t *testing.T) {
	svc := NewSiteswapService()
	res := must.OK(svc.DeriveSteps("531", "3"))(t)
	require.NotEmpty(t, res.Steps)
	assert.Equal(t, DeriveStepInfo{Type: "repeat", K: 3, Before: "3", After: "333"}, res.Steps[0])
	assert.Equal(t, "531", res.Steps[len(res.Steps)-1].After)

	_, err := svc.DeriveSteps("54", "3")
	require.Error(t, err)
	_, err = svc.DeriveSteps("531", "4")
	require.Error(t, err)
}
