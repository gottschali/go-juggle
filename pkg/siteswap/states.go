package siteswap

import (
	"fmt"
	"slices"
	"strings"
)

type state []int

func (s state) Equal(otherState state) bool {
	return slices.Equal(s.TrimRight(), otherState.TrimRight())
}

func (s state) String() string {
	var sb strings.Builder
	for _, v := range s {
		sb.WriteString(Height(v).String())
	}
	return sb.String()
}

func (s state) transition(ts ...Throw) (state, error) {
	// TODO this does not handle crossing and passing and multiplex throws
	// need for each hand (degree) a separate state
	head := s[0]
	ts = slices.DeleteFunc(ts, func(t Throw) bool {
		return t.height <= 0
	})
	if head != len(ts) {
		return nil, fmt.Errorf("cannot transition state %s with throws %v: head is not 1", s, ts)
	}
	res := make(state, len(s))
	copy(res, s[1:])
	for _, t := range ts {
		res[t.height-1]++
	}
	return res, nil
}

// Props returns the number of props in the state
func (s state) Props() (p int) {
	for _, v := range s {
		p += v
	}
	return
}

// MaxPeriod is the maximum period of the siteswap states iterator.
const maxPeriod = 1000

func (s state) iterate(ss *Siteswap) (visited []state, err error) {
	visited = make([]state, 0, 100)
	st := initializeState(ss)
	initialState := slices.Clone(st)
	if initialState.Props() != ss.Props() {
		return nil, fmt.Errorf("invalid initial state: %v", initialState)
	}
	visited = append(visited, initialState)
	for i := 0; i < maxPeriod; i++ {
		for _, b := range ss.beats {
			for _, handThrows := range b {
				newSt, err := st.transition(handThrows...)
				if err != nil {
					return nil, err
				}
				alreadVisited := slices.ContainsFunc(visited, func(v state) bool {
					return v.Equal(newSt)
				})
				if !alreadVisited {
					visited = append(visited, newSt)
				}
				st = newSt
			}
		}
		if st.Equal(initialState) {
			break
		}
	}
	return visited, nil
}

// trim the right side of the state, i.e., remove trailing zeros
func (s state) TrimRight() state {
	for len(s) > 0 && s[len(s)-1] == 0 {
		s = s[:len(s)-1]
	}
	return s
}

// Initialize the state for the siteswap
func initializeState(s *Siteswap) (st state) {
	st = make(state, s.highestThrow)
	thrown := 0
	l := len(s.beats)
	// go backwards through thea beats until each prop is thrown
	for i := -1; i >= -int(s.Height())-1; i-- {
		b := s.beats[((i%l)+l)%l]
		for _, handThrows := range b {
			for _, throw := range handThrows {
				if throw.height <= 0 {
					continue
				}
				t := i + int(throw.height)
				if t < 0 || t >= len(st) {
					continue
				}
				st[t]++
				thrown++
				if thrown >= s.Props() {
					return st
				}
			}
		}
	}
	return st
}
