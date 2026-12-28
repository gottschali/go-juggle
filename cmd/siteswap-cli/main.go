// CLI entry point for siteswap operations using the service layer
package main

import (
	"encoding/json"
	"fmt"
	"io"
	"os"
	"strings"

	"github.com/spf13/cobra"

	"github.com/gottschali/go-juggle/internal/buildinfo"
)

// The annotations a command carries to say which API operations it mirrors
// (sync_test.go holds the two to each other).
const (
	// annotationAPI is the operation IDs the command mirrors, comma separated.
	annotationAPI = "api"
	// annotationParams maps an operation's query parameters to the command's
	// flags where the names differ, as param=flag pairs, comma separated.
	// A parameter taken as the command's arguments maps to "args", one the
	// command fills in itself (a page's cursor, say) to "-".
	annotationParams = "api-params"
)

// mirrors is the annotations of a command that does what the API operations
// ops do, with params as in annotationParams.
func mirrors(params string, ops ...string) map[string]string {
	a := map[string]string{annotationAPI: strings.Join(ops, ",")}
	if params != "" {
		a[annotationParams] = params
	}
	return a
}

// printer writes to w and keeps the first error, for the command to return.
type printer struct {
	w   io.Writer
	err error
}

func stdout(cmd *cobra.Command) *printer { return &printer{w: cmd.OutOrStdout()} }

// stderr is for the notes beside a command's output, whose errors it drops.
func stderr(cmd *cobra.Command) *printer { return &printer{w: cmd.ErrOrStderr()} }

func (p *printer) Printf(format string, a ...any) {
	if p.err == nil {
		_, p.err = fmt.Fprintf(p.w, format, a...)
	}
}

func (p *printer) Println(a ...any) {
	if p.err == nil {
		_, p.err = fmt.Fprintln(p.w, a...)
	}
}

func (p *printer) Print(a ...any) {
	if p.err == nil {
		_, p.err = fmt.Fprint(p.w, a...)
	}
}

func newRootCmd() *cobra.Command {
	root := &cobra.Command{
		Use:   "siteswap-cli",
		Short: "siteswap analysis and generation tool",
		Long: `siteswap-cli is a command-line tool for analyzing and generating siteswap juggling patterns.

You can use it to generate siteswap patterns, create state diagrams, and analyze specific patterns.
Some commands allow you to pipe in patterns for processing.

The commands that mirror an API operation take --json, which prints what the
API answers with.

login, tricks and practice work with an account on a go-juggle server
(https://juggle.ch unless --server says otherwise): its trick library and
practice log.`,
		Version:       buildinfo.Version(),
		Args:          cobra.ArbitraryArgs,
		SilenceUsage:  true,
		SilenceErrors: true,
	}
	root.AddCommand(siteswapCommands()...)
	root.AddCommand(accountCommands()...)
	return root
}

// addJSONFlag adds --json, printing the API operation's response body.
func addJSONFlag(cmd *cobra.Command, v *bool) {
	cmd.Flags().BoolVar(v, "json", false, "Print the result as JSON, as the API answers")
}

// printJSON writes v as indented JSON.
func printJSON(w io.Writer, v any) error {
	enc := json.NewEncoder(w)
	enc.SetIndent("", "  ")
	return enc.Encode(v)
}

// colorWanted is whether to colour the output: on a terminal, unless
// NO_COLOR asks otherwise, and into a pipe only if CLICOLOR_FORCE says so.
func colorWanted(w io.Writer) bool {
	if os.Getenv("NO_COLOR") != "" {
		return false
	}
	if os.Getenv("CLICOLOR_FORCE") != "" {
		return true
	}
	f, ok := w.(*os.File)
	if !ok {
		return false
	}
	info, err := f.Stat()
	return err == nil && info.Mode()&os.ModeCharDevice != 0
}

func main() {
	if err := newRootCmd().Execute(); err != nil {
		fmt.Fprintln(os.Stderr, "Error:", err)
		os.Exit(1)
	}
}
