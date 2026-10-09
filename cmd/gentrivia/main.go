// gentrivia writes the built-in siteswap trivia (internal/builtin's
// data/trivia.json) from the web app's PLZ and mountain datasets. Rerun it
// after regenerating either (cmd/postleitzahlen, cmd/mountains):
//
//	go run ./cmd/gentrivia
//
// The server loads the file at startup (builtin.Seed).
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"path/filepath"

	"github.com/gottschali/go-juggle/internal/builtin"
)

func main() {
	public := flag.String("public", "./apps/web/public", "the web app's public directory")
	out := flag.String("out", "./internal/builtin/data/trivia.json", "output path")
	flag.Parse()

	data, err := builtin.TriviaFromPublicDir(*public)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	if err := os.WriteFile(filepath.Clean(*out), data, 0o644); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	var trivia []json.RawMessage
	_ = json.Unmarshal(data, &trivia)
	fmt.Printf("Wrote %d facts to %s\n", len(trivia), *out)
}
