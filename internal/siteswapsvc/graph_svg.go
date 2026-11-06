//go:build !wasm

package siteswapsvc

import (
	"context"
	"fmt"
	"os/exec"
	"strings"

	"github.com/gottschali/go-juggle/pkg/siteswap"
)

// MakeGraphSVG generates a siteswap state diagram as SVG
func (s *SiteswapService) MakeGraphSVG(
	ctx context.Context, pattern, props, height, multiplex string, compress bool,
) (string, error) {
	var dotString string
	var err error
	if pattern != "" {
		dotString, err = s.MakeGraphForPattern(pattern, compress)
		if err != nil {
			return "", err
		}
	} else {
		_, maxHeight, err := ParseBoundedRange(height, 0, 20)
		if err != nil {
			return "", fmt.Errorf("invalid height: %w", err)
		}
		p, err := parseStrictIntInRange(props, 1, 20)
		if err != nil {
			return "", fmt.Errorf("invalid props: %w", err)
		}
		m, err := parseStrictIntInRange(multiplex, 1, 10)
		if err != nil {
			return "", fmt.Errorf("invalid multiplex: %w", err)
		}
		// Those ranges still admit graphs far too big to build, lay out and
		// ship as SVG; graphviz would be handed the whole thing.
		if err := checkGraphSize(p, siteswap.Height(maxHeight), m); err != nil {
			return "", err
		}
		dotString, err = s.MakeGraph(props, height, multiplex)
		if err != nil {
			return "", err
		}
	}
	cmd := exec.CommandContext(ctx, "dot", "-Tsvg")
	cmd.Stdin = strings.NewReader(dotString)

	output, err := cmd.Output()
	if err != nil {
		return "", fmt.Errorf("failed to convert DOT to SVG: %w", err)
	}

	return string(output), nil
}
