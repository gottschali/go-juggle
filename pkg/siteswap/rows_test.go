package siteswap

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

// Juggler rows read as the passing pattern they write (ADR 0013).
func TestRows(t *testing.T) {
	for _, tc := range []struct {
		name, rows, notation, normalized string
	}{
		{"3-count", "3B 3  3\n3A 3  3", "<3p33|3p33>", "<3p33|3p33>"},
		{"two passes and a self", "3B 3B 3\n3A 3A 3", "<3p3p3|3p3p3>", "<3p3p3|3p3p3>"},
		{"walking feed", "3B 3  3C 3  3B 3 \n3A 3  3  3  3A 3 \n3  3  3A 3  3  3 ", "<3p33pC33p3|3pA3333pA3|333p333>", "<3p33p33pC3|3pA33pA333|33333p3>"},
		{"one line", "3B 3 3 | 3A 3 3", "<3p33|3p33>", "<3p33|3p33>"},
		{"one line, no pass", "3 3|3 3", "<33|33>", "<3|3>"},
		{"tens", "4B 10 1\n4A 10 1", "<4pa1|4pa1>", "<a14p|a14p>"},
		{"letters", "4B a 1\n4A a 1", "<4pa1|4pa1>", "<a14p|a14p>"},
		{"one throw each", "11 | 11", "<b|b>", "<b|b>"},
		{"one pass each", "10B | 10A", "<ap|ap>", "<ap|ap>"},
		{"windows lines", "3B 3 3\r\n3A 3 3\r\n", "<3p33|3p33>", "<3p33|3p33>"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			s, err := New(tc.rows)
			if tc.notation == "" {
				require.Error(t, err)
				return
			}
			require.NoError(t, err)
			assert.True(t, s.Valid, s.Error)
			assert.Equal(t, tc.notation, s.Notation)
			assert.Equal(t, tc.normalized, s.Normalized)
		})
	}
}

func TestRowsInvalid(t *testing.T) {
	for rows, want := range map[string]string{
		"3B 3 3":             "a line per juggler",
		"3B 3 3\n3A 3":       "juggler B has 2 throws, juggler A 3",
		"3B 3 3\n3A 3 3x":    `"3x" is not a height`,
		"3C 3 3\n3A 3 3":     "there is no juggler C among 2",
		"3A 3 3\n3A 3 3":     "juggler A passes to themself",
		"3B 3 3\n3A 3 4":     "invalid siteswap",
		"4.5B 3 3\n4.5A 3 3": `"4.5B" is not a height`,
	} {
		t.Run(rows, func(t *testing.T) {
			_, err := New(rows)
			require.ErrorContains(t, err, want)
		})
	}
}

// Text with no row's marker reads as before.
func TestNotRows(t *testing.T) {
	for _, notation := range []string{"531", "5 3 1", "<3p|3p>", "<3|3>", "(4,2x)*", "4.5p 3 3", "3: 3p 3 3"} {
		assert.False(t, looksLikeRows(notation), notation)
	}
}

// An async passing pattern is written as rows, whichever way it was read.
func TestPatternRows(t *testing.T) {
	for _, tc := range []struct {
		notation string
		rows     [][]string
	}{
		{"<3p33|3p33>", [][]string{{"3B", "3", "3"}, {"3A", "3", "3"}}},
		{"<3p|3p|3p>", [][]string{{"3B"}, {"3C"}, {"3A"}}},
		{"<4p3|34p>", [][]string{{"4B", "3"}, {"3", "4A"}}},
		{"<3|3>", [][]string{{"3"}, {"3"}}},
		{"<4p0|4p0>", [][]string{{"4B", "0"}, {"4A", "0"}}},
		{"<(4p,4)|(4p,4)>", nil}, // sync
		{"<[33p]3|3[33p]>", nil}, // multiplex
		{"531", nil},
		{"<3p|3p|3p|3p|3p|3p|3p|3p|3p|3p|3p>", nil}, // more jugglers than A to J
	} {
		t.Run(tc.notation, func(t *testing.T) {
			s := must.OK(New(tc.notation))(t)
			assert.Equal(t, tc.rows, s.Rows)
		})
	}
}

// Rows read back as the pattern they were written from.
func TestRowsRoundTrip(t *testing.T) {
	for _, notation := range []string{"<3p33|3p33>", "<4p3|34p>", "<3p|3p|3p>", "<3p33p33pC3|3pA33pA333|33333p3>"} {
		s := must.OK(New(notation))(t)
		var text string
		for _, row := range s.Rows {
			for i, th := range row {
				if i > 0 {
					text += " "
				}
				text += th
			}
			text += "\n"
		}
		assert.Equal(t, s.Normalized, must.OK(New(text))(t).Normalized, text)
	}
}
