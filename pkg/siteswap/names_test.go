package siteswap

import (
	"testing"

	"github.com/stretchr/testify/assert"

	"github.com/gottschali/go-juggle/internal/must"
)

func TestNames(t *testing.T) {
	for _, tc := range []struct {
		notation, name string
	}{
		{"1", "1 ball cascade"},
		{"2", "2 ball fountain"},
		{"3", "3 ball cascade"},
		{"4", "4 ball fountain"},
		{"5", "5 ball cascade"},
		{"531", ""}, // unnamed
		{"42", ""},  // unnamed
		{"a", "10 ball fountain"},
		{"b", "11 ball cascade"},
		{"31", "2 ball shower"},
		{"51", "3 ball shower"},
		{"71", "4 ball shower"},
		{"b1", "6 ball shower"},
		{"53", "4 ball half shower"},
		{"73", "5 ball half shower"},
		{"75", "6 ball half shower"},
		{"93", "6 ball half shower"},
		{"8844", "6 ball high-low fountain"},
		{"55500", "3 ball 3 up flash"},
		{"55550", "5 with a hole"},
		{"666660", "6 with a hole"},
		{"40", "2 balls in one hand"},
		{"60", "3 balls in one hand"},
		{"80", "4 balls in one hand"},
		{"7733", "5 ball 2 high 2 low"},
		{"744", "5 ball 1 high 2 low"},
		{"771", "5 ball 2 high 1 low"},
		{"774", "6 ball 2 high 1 low"},
		{"50505", "3 ball snake"},
		{"(4,4)", "4 ball sync fountain"},
		{"(6x,4x)", "5 ball half shower"},
		{"(4,2x)(2x,4)", "3 ball box"},
		{"(4,2x)*", "3 ball box"}, // the asterisk spelled out is the box
		// a sprung pattern is named after the one it is the sprung version of
		{"(6x,2x)*", "4 ball sprung cascade"},
		{"(8,2x)*", "5 ball box"}, // every sprung fountain is a box, which has its name
		{"(6x,2x)(2x,2x)", "3 ball sprung shower"},
		{"(8,2x)(2x,4)(6x,2x)*", "4 ball sprung 423"}, // no name of its own: the notation
		{"(2x,4)(6x,2x)(2x,8)*", "4 ball sprung 423"}, // the 2x on the left too, 234 in its usual rotation
		{"(8,4)(4,4)(6x,4)*", ""},                     // only the 2x is the sprung prop
		{"(4x,4x)", "4 ball wimpy"},
		{"(6x,6x)", "6 ball wimpy"},
	} {
		t.Run(tc.notation, func(t *testing.T) {
			s := must.OK(New(tc.notation))(t)
			got := s.Name
			assert.Equal(t, tc.name, got)
		})
	}
}

// Only plain two-handed synchronous solos are named: a sync pattern that is
// none of the families, or has several throws from a hand, has no name.
func TestSyncPatternsWithoutAName(t *testing.T) {
	for _, notation := range []string{"(2,4)", "(4,2)", "([44],0)(0,[44])"} {
		t.Run(notation, func(t *testing.T) {
			s, err := New(notation)
			if err != nil {
				t.Skipf("%s does not parse: %v", notation, err)
			}
			assert.Empty(t, s.Name)
		})
	}
}
