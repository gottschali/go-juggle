package siteswapsvc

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
	assert.Equal(t, PatternStep{Type: "repeat", K: 3, Before: "3", Raw: "333", After: "333"}, res.Steps[0])
	assert.Equal(t, "531", res.Steps[len(res.Steps)-1].After)

	_, err := svc.DeriveSteps("54", "3")
	require.Error(t, err)
	_, err = svc.DeriveSteps("531", "4")
	require.Error(t, err)
}

func TestSwapPatternSites(t *testing.T) {
	svc := NewSiteswapService()
	step := must.OK(svc.SwapPatternSites("531", 0, 1))(t)
	assert.Equal(t, PatternStep{Type: "swap", From: 0, To: 1, Before: "531", Raw: "441", After: "441"}, *step)

	// Swapping lands the throws on other beats, so the canonical form can differ.
	step = must.OK(svc.SwapPatternSites("42", 1, 0))(t)
	assert.Equal(t, "51", step.After)

	_, err := svc.SwapPatternSites("531", 2, 1)
	require.ErrorContains(t, err, "too low")
}

func TestRepeatPattern(t *testing.T) {
	svc := NewSiteswapService()
	step := must.OK(svc.RepeatPattern("531", 2))(t)
	assert.Equal(t, "531531", step.After)
	step = must.OK(svc.RepeatPattern("315", 1))(t)
	assert.Equal(t, "531", step.After)
	_, err := svc.RepeatPattern("531", 0)
	require.Error(t, err)
}

func TestFillPatternGraph(t *testing.T) {
	svc := NewSiteswapService()
	g := must.OK(svc.FillPatternGraph("3", []string{"3", "33"}))(t)
	assert.Equal(t, []string{"3", "33", "42", "51", "60"}, g.Nodes)
	assert.Equal(t, 2, g.Cap)
	assert.Contains(t, g.Edges, PatternEdgeInfo{A: "33", B: "42", Kind: "swap"})
}
