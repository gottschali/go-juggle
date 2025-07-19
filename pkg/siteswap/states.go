package siteswap

import (
	"fmt"
	"slices"
	"strings"
)

// State represents a state in the siteswap system.
type State interface {
	fmt.Stringer
	Equal(other State) bool
}

type state []int

func (st state) Equal(otherState State) bool {
	switch other := otherState.(type) {
	case state:
		return slices.Equal(st.TrimRight(), other.TrimRight())
	default:
		return false
	}
}

func (st state) String() string {
	var sb strings.Builder
	for _, v := range st {
		sb.WriteString(Height(v).String())
	}
	return sb.String()
}

func (st state) transition(ts ...Throw) (state, error) {
	// TODO this does not handle crossing and passing and multiplex throws
	// need for each hand (degree) a separate state
	head := st[0]
	ts = slices.DeleteFunc(ts, func(t Throw) bool {
		return t.height <= 0
	})
	if head != len(ts) {
		return nil, fmt.Errorf("cannot transition state %s with throws %v: head is not 1", st, ts)
	}
	res := make(state, len(st))
	copy(res, st[1:])
	for _, t := range ts {
		res[t.height-1]++
	}
	return res, nil
}

// Props returns the number of props in the state
func (st state) Props() (p int) {
	for _, v := range st {
		p += v
	}
	return
}

// MaxPeriod is the maximum period of the siteswap states iterator.
const maxPeriod = 1000

// func (s state) iterate(ss *OldSiteswap) (visited []state, err error) {
// 	visited = make([]state, 0, 100)
// 	st := initializeState(ss)
// 	initialState := slices.Clone(st)
// 	if initialState.Props() != ss.Props() {
// 		return nil, fmt.Errorf("invalid initial state: %v", initialState)
// 	}
// 	visited = append(visited, initialState)
// 	for i := 0; i < maxPeriod; i++ {
// 		for _, b := range ss.beats {
// 			for _, handThrows := range b {
// 				newSt, err := st.transition(handThrows...)
// 				if err != nil {
// 					return nil, err
// 				}
// 				alreadVisited := slices.ContainsFunc(visited, func(v state) bool {
// 					return v.Equal(newSt)
// 				})
// 				if !alreadVisited {
// 					visited = append(visited, newSt)
// 				}
// 				st = newSt
// 			}
// 		}
// 		if st.Equal(initialState) {
// 			break
// 		}
// 	}
// 	return visited, nil
// }

// trim the right side of the state, i.e., remove trailing zeros
func (st state) TrimRight() state {
	for len(st) > 0 && st[len(st)-1] == 0 {
		st = st[:len(st)-1]
	}
	return st
}

// Initialize the state for the siteswap
// func initializeState(s *OldSiteswap) (st state) {
// 	st = make(state, s.Height())
// 	thrown := 0
// 	l := s.Len()
// 	// go backwards through thea beats until each prop is thrown
// 	for i := -1; i >= -int(s.Height())-1; i-- {
// 		b := s.beats[((i%l)+l)%l]
// 		for _, handThrows := range b {
// 			for _, throw := range handThrows {
// 				if throw.height <= 0 {
// 					continue
// 				}
// 				t := i + int(throw.height)
// 				if t < 0 || t >= len(st) {
// 					continue
// 				}
// 				st[t]++
// 				thrown++
// 				if thrown >= s.Props() {
// 					return st
// 				}
// 			}
// 		}
// 	}
// 	return st
// }

func initializeVanillaState(s *vanillaSiteswap) (st state) {
	st = make(state, s.Height())
	thrown := 0
	l := s.Len()
	lowerGuard := -int(s.Height()) - 1
	// go backwards through thea beats until each prop is thrown
	for i := -1; i >= lowerGuard; i-- {
		h := s.heights[((i%l)+l)%l]
		t := i + int(h)
		if t < 0 || t >= len(st) {
			continue
		}
		st[t]++
		thrown++
		if thrown >= s.Props() {
			return st
		}
	}
	return st.TrimRight()
}

// weird to ignore receiver here
func (st state) iterate(s *vanillaSiteswap) (visited []state, err error) {
	visited = make([]state, 0, 100)
	initialState := initializeVanillaState(s)
	current := slices.Clone(st)
	if initialState.Props() != s.Props() {
		return nil, fmt.Errorf("invalid initial state: %v", initialState)
	}
	visited = append(visited, current)
	for i := 0; i < maxPeriod; i++ {
		for _, h := range s.heights {
			newSt, err := current.transition(Throw{height: h})
			if err != nil {
				return nil, err
			}
			alreadVisited := slices.ContainsFunc(visited, func(v state) bool {
				return v.Equal(newSt)
			})
			if !alreadVisited {
				visited = append(visited, newSt)
			}
			current = newSt
			if current.Equal(initialState) {
				break
			}
		}
	}
	return visited, nil
}
