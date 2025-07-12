package siteswap

import (
	"fmt"
)

//go:generate go tool github.com/pointlander/peg -output=grammar.peg.go grammar.peg

func Parse(s string) (Simple, error) {
	p := parser{Buffer: s}
	err := p.Init()
	if err != nil {
		return Simple{}, fmt.Errorf("failed to initialize parser: %w", err)
	}
	if err := p.Parse(1); err != nil {
		return Simple{}, fmt.Errorf("failed to parse siteswap: %w", err)
	}
	p.PrintSyntaxTree()
	return Simple{}, nil
}
