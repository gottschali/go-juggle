package siteswap

// try to reproduce https://github.com/oisincar/siteswap-diagram

// Diagram generates a visual diagram showing all states and transitions
// for a given number of props and maximum throw height. The textual output is
// derived from the structured BuildDiagramGrid model.
func Diagram(props, height int) (string, error) {
	grid, err := BuildDiagramGrid(props, height)
	if err != nil {
		return "", err
	}
	return grid.ASCII(), nil
}
