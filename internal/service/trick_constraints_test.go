package service

import (
	"encoding/json"
	"errors"
	"os"
	"slices"
	"testing"
)

// constraintsCases is testdata/trick_constraints_cases.json, which
// apps/web/src/lib/trickConstraints.test.ts runs too.
type constraintsCases struct {
	Fields []string `json:"fields"`
	Tricks map[string]struct {
		Props      *int     `json:"props"`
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
	if err != nil {
		t.Fatal(err)
	}
	var cases constraintsCases
	if err := json.Unmarshal(raw, &cases); err != nil {
		t.Fatal(err)
	}
	return cases
}

func TestTrickConstraintsSharedCases(t *testing.T) {
	cases := loadConstraintsCases(t)
	tricks := map[string]ConstrainedTrick{}
	for name, tr := range cases.Tricks {
		c := ConstrainedTrick{Props: tr.Props, Difficulty: tr.Difficulty, TagIDs: tr.TagIDs}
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
			if !slices.Equal(kept, want) {
				t.Errorf("kept %v, want %v", kept, want)
			}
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
	if !slices.Equal(keys, want) {
		t.Errorf("patternFields = %v, shared list = %v", keys, want)
	}
}

func TestTrickConstraintsValidate(t *testing.T) {
	base := TrickConstraints{
		Difficulty: []int{1, 10},
		Pattern:    PatternConstraints{Period: PeriodConstraint{Mode: "range", Range: []int{1, 12}, Parity: "any"}},
	}
	if err := base.Validate(); err != nil {
		t.Fatalf("valid constraints: %v", err)
	}
	bad := []func(c *TrickConstraints){
		func(c *TrickConstraints) { c.Pattern.Modes = map[string]string{"period": "only"} },
		func(c *TrickConstraints) { c.Pattern.Modes = map[string]string{"prime": "maybe"} },
		func(c *TrickConstraints) { c.Pattern.Heights = map[string]string{"x": "must"} },
		func(c *TrickConstraints) { c.Pattern.Custom = []PatternCondition{{Field: "nope", Op: "=", Value: 1}} },
	}
	for i, mutate := range bad {
		c := base
		mutate(&c)
		if err := c.Validate(); !errors.Is(err, ErrInvalidConstraints) {
			t.Errorf("case %d: Validate = %v, want ErrInvalidConstraints", i, err)
		}
	}
}

func TestConstraintsJSONStoresNoneAsNull(t *testing.T) {
	none := TrickConstraints{Difficulty: []int{1, 10}, Pattern: PatternConstraints{
		Period: PeriodConstraint{Mode: "range", Range: []int{1, 12}, Parity: "any"},
		Modes:  map[string]string{"prime": "include"},
	}}
	if raw, err := constraintsJSON(&none); err != nil || raw != nil {
		t.Errorf("constraints that keep nothing out = %s, %v; want NULL", raw, err)
	}
	some := none
	some.Props = []int{3}
	raw, err := constraintsJSON(&some)
	if err != nil || raw == nil {
		t.Fatalf("constraintsJSON = %s, %v", raw, err)
	}
	back, err := ParseConstraints(raw)
	if err != nil || !slices.Equal(back.Props, []int{3}) {
		t.Errorf("round trip = %+v, %v", back, err)
	}
}
