package siteswap

import (
	"fmt"
	"slices"
	"strings"
)

// try to reproduce https://github.com/oisincar/siteswap-diagram

// Diagram generates a visual diagram showing all states and transitions
// for a given number of props and maximum throw height.
func Diagram(props, height int) (string, error) {
	// Validate inputs
	if props <= 0 {
		return "", fmt.Errorf("props must be positive, got %d", props)
	}
	if height <= 0 {
		return "", fmt.Errorf("height must be positive, got %d", height)
	}
	if height < props {
		return "", fmt.Errorf("height (%d) must be at least as large as props (%d)", height, props)
	}

	states := slices.Collect(EnumerateStates(props, Height(height)))
	var sb strings.Builder
	width := len(states)*2 - 1
	sb.WriteString("|" + strings.Repeat("-", width) + "|\n")
	for i := height - 1; i >= 0; i-- {
		sb.WriteString("|")
		for _, state := range states {
			if state.isBitSet(i) {
				sb.WriteString("1|")
			} else {
				sb.WriteString("0|")
			}
		}
		sb.WriteString("\n")
	}
	sb.WriteString("|" + strings.Repeat("-", width) + "|\n")
	stopDown := make([]bool, len(states))
	startUp := make([]bool, len(states))
	for i, s := range states {
		prevs, heights := s.PreviousStates(Height(height))
		slices.Reverse(prevs)
		slices.Reverse(heights)
		j := 0
		sb.WriteRune('|')
		for k, s2 := range states {
			if i == 0 && k == 0 {
				// sb.WriteRune('\u2460' + rune(props-1))
				sb.WriteRune('↻')
				j++
			} else if j < len(prevs) && StatesEqual(prevs[j], s2) {
				h := heights[j]
				sb.WriteString(h.String())
				j++
				if h == Height(height) {
					stopDown[k] = true
				} else if h == 0 {
					stopDown[k] = true
				}
				startUp[k] = true
			} else if i == k {
				sb.WriteRune('·')
			} else if i < k && startUp[k] {
				sb.WriteRune('↑')
			} else if i > k && !stopDown[k] {
				sb.WriteRune('↓')
			} else {
				sb.WriteRune(' ')
			}
			if 0 < j && j < len(prevs) && i <= k {
				sb.WriteRune('←')
			} else if 0 < j && j <= len(prevs) && k < i {
				sb.WriteRune('→')
			} else if k == len(states)-1 {
				sb.WriteRune('|')
			} else {
				sb.WriteRune(' ')
			}
		}
		sb.WriteRune('\n')
	}
	sb.WriteString("|" + strings.Repeat("-", width) + "|\n")
	return sb.String(), nil
}
