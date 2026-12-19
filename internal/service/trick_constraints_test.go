package service

import (
	"encoding/json"
	"os"
	"slices"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

// constraintsCases is testdata/trick_constraints_cases.json, which
// apps/web/src/lib/trickConstraints.test.ts runs too.
type constraintsCases struct {
	Fields []string `json:"fields"`
	Tricks map[string]struct {
		Props      *int     `json:"props"`
		Prop       string   `json:"prop"`
		Difficulty *int     `json:"difficulty"`
		TagIDs     []string `json:"tagIds"`
		Pattern    *struct {
			Props            int      `json:"props"`
			Period           int      `json:"period"`
			MaxHeight        int      `json:"maxHeight"`
			Heights          []int    `json:"heights"`
			Multiplex        int      `json:"multiplex"`
			Jugglers         int      `json:"jugglers"`
			IsExcited        bool     `json:"isExcited"`
			IsPrime          bool     `json:"isPrime"`
			IsMultiplex      bool     `json:"isMultiplex"`
			IsSync           bool     `json:"isSync"`
			IsPassing        bool     `json:"isPassing"`
			Orbits           []string `json:"orbits"`
			IsScramblable    bool     `json:"isScramblable"`
			Difficulty       float64  `json:"difficulty"`
			CatchesPerPeriod int      `json:"catchesPerPeriod"`
			CatchesPerMinute float64  `json:"catchesPerMinute"`
			Composition      []string `json:"composition"`
		} `json:"pattern"`
	} `json:"tricks"`
	Cases []struct {
		Name        string           `json:"name"`
		Constraints TrickConstraints `json:"constraints"`
		Keep        []string         `json:"keep"`
	} `json:"cases"`
}

func loadConstraintsCases(t *testing.T) constraintsCases {
	t.Helper()
	raw, err := os.ReadFile("testdata/trick_constraints_cases.json")
	require.NoError(t, err)
	var cases constraintsCases
	require.NoError(t, json.Unmarshal(raw, &cases))
	return cases
}

func TestTrickConstraintsSharedCases(t *testing.T) {
	cases := loadConstraintsCases(t)
	tricks := map[string]ConstrainedTrick{}
	for name, tr := range cases.Tricks {
		c := ConstrainedTrick{Props: tr.Props, PropKind: tr.Prop, Difficulty: tr.Difficulty, TagIDs: tr.TagIDs}
		if p := tr.Pattern; p != nil {
			c.Pattern = &SiteswapFacts{
				Props: p.Props, Period: p.Period, MaxHeight: p.MaxHeight, Heights: p.Heights,
				Multiplex: p.Multiplex, Jugglers: p.Jugglers, IsExcited: p.IsExcited, IsPrime: p.IsPrime,
				IsMultiplex: p.IsMultiplex, IsSync: p.IsSync, IsPassing: p.IsPassing, Orbits: p.Orbits,
				IsScramblable: p.IsScramblable, Difficulty: p.Difficulty,
				CatchesPerPeriod: p.CatchesPerPeriod, CatchesPerMinute: p.CatchesPerMinute,
				Composition: p.Composition,
			}
		}
		tricks[name] = c
	}
	for _, tc := range cases.Cases {
		t.Run(tc.Name, func(t *testing.T) {
			var kept []string
			for name, tr := range tricks {
				if tc.Constraints.Matches(tr) {
					kept = append(kept, name)
				}
			}
			slices.Sort(kept)
			want := slices.Clone(tc.Keep)
			slices.Sort(want)
			assert.Equal(t, want, kept)
		})
	}
}

func TestPatternFieldsMatchTheSharedList(t *testing.T) {
	cases := loadConstraintsCases(t)
	var keys []string
	for k := range patternFields {
		keys = append(keys, k)
	}
	slices.Sort(keys)
	want := slices.Clone(cases.Fields)
	slices.Sort(want)
	assert.Equal(t, want, keys)
}

func TestTrickConstraintsValidate(t *testing.T) {
	base := TrickConstraints{
		Difficulty: []int{1, 10},
		Pattern:    PatternConstraints{Period: PeriodConstraint{Mode: "range", Range: []int{1, 12}, Parity: "any"}},
	}
	err := base.Validate()
	require.NoError(t, err, "valid constraints")
	bad := []func(c *TrickConstraints){
		func(c *TrickConstraints) { c.Pattern.Modes = map[string]string{"period": "only"} },
		func(c *TrickConstraints) { c.Pattern.Modes = map[string]string{"prime": "maybe"} },
		func(c *TrickConstraints) { c.Pattern.Heights = map[string]string{"x": "must"} },
		func(c *TrickConstraints) { c.Pattern.Custom = []PatternCondition{{Field: "nope", Op: "=", Value: 1}} },
	}
	for _, mutate := range bad {
		c := base
		mutate(&c)
		err := c.Validate()
		require.ErrorIs(t, err, ErrInvalidConstraints)
	}
}

func TestConstraintsJSONStoresNoneAsNull(t *testing.T) {
	none := TrickConstraints{Difficulty: []int{1, 10}, Pattern: PatternConstraints{
		Period: PeriodConstraint{Mode: "range", Range: []int{1, 12}, Parity: "any"},
		Modes:  map[string]string{"prime": "include"},
	}}
	raw, err := constraintsJSON(&none)
	require.NoError(t, err)
	assert.Nil(t, raw, "constraints that keep nothing out = %s, %v; want NULL", raw, err)
	some := none
	some.Props = []int{3}
	raw = must.OK(constraintsJSON(&some))(t, "constraintsJSON = %s", raw)
	require.NotNil(t, raw, "constraintsJSON = %s, %v", raw, err)
	back, err := ParseConstraints(raw)
	require.NoError(t, err, "round trip = %+v", back)
	assert.Equal(t, []int{3}, back.Props, "round trip = %+v, %v", back, err)
}
