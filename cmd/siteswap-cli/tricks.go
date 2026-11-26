package main

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"text/tabwriter"

	"github.com/spf13/cobra"

	"github.com/gottschali/go-juggle/internal/apiwire"
	"github.com/gottschali/go-juggle/pkg/prelude"
)

func newTricksCmd() *cobra.Command {
	cmd := &cobra.Command{
		Use:   "tricks",
		Short: "The trick library of the account logged in to.",
		Long: `List, show, add and delete the tricks of the account logged in to.

A trick is named by its id or by its siteswap: 531 is the account's own trick
for 531 (or a rotation of it, like 315).`,
	}
	cmd.AddCommand(newTricksListCmd(), newTricksShowCmd(), newTricksAddCmd(), newTricksEditCmd(), newTricksDeleteCmd())
	return cmd
}

// resolveTrick is the id of the trick ref names: an id, or a siteswap the
// user has a trick for.
func resolveTrick(ctx context.Context, c *client, ref string) (string, error) {
	var id apiwire.ID
	if err := id.UnmarshalText([]byte(ref)); err == nil {
		return id.String(), nil
	}
	var found apiwire.SiteswapTrickBody
	if err := c.get(ctx, "/tricks/for-siteswap", url.Values{"siteswap": {ref}}, &found, nil); err != nil {
		return "", err
	}
	if found.Trick == nil {
		return "", noTrickError{ref: ref}
	}
	return found.Trick.ID.String(), nil
}

// noTrickError is a siteswap the user has no trick for.
type noTrickError struct{ ref string }

func (e noTrickError) Error() string {
	return fmt.Sprintf("you have no trick for %s: add one with siteswap-cli tricks add %s", e.ref, e.ref)
}

func newTricksListCmd() *cobra.Command {
	var all, asJSON bool
	var search string
	var props int
	cmd := &cobra.Command{
		Use:   "list",
		Short: "List the account's tricks.",
		Long: `List the account's tricks: id, siteswap, name and props. With --all, also
those on public lists and on the account's lists. --search and --props narrow
the list; --json prints the API's answer, unnarrowed.

Examples:
  siteswap-cli tricks list --search mills
  siteswap-cli tricks list --all --props 4`,
		Args:        cobra.NoArgs,
		Annotations: mirrors("scope=all", "list-tricks"),
		RunE: func(cmd *cobra.Command, _ []string) error {
			c, _, err := newClient()
			if err != nil {
				return err
			}
			scope := "owned"
			if all {
				scope = "readable"
			}
			var tricks []apiwire.TrickBody
			var raw []byte
			if err := c.get(cmd.Context(), "/tricks", url.Values{"scope": {scope}}, &tricks, &raw); err != nil {
				return err
			}
			o := stdout(cmd)
			if asJSON {
				return printRaw(o, raw)
			}
			if len(tricks) == 0 {
				o.Println("No tricks yet: add one with siteswap-cli tricks add <siteswap>")
				return o.err
			}
			tricks = slices.DeleteFunc(tricks, func(t apiwire.TrickBody) bool {
				needle := strings.ToLower(search)
				matches := strings.Contains(strings.ToLower(prelude.Deref(t.Name)), needle) ||
					strings.Contains(strings.ToLower(prelude.Deref(t.Siteswap)), needle) ||
					strings.Contains(strings.ToLower(prelude.Deref(t.Description)), needle)
				return !matches || (props > 0 && (t.Props == nil || int(*t.Props) != props))
			})
			if len(tricks) == 0 {
				o.Println("No tricks match.")
				return o.err
			}
			tw := tabwriter.NewWriter(o.w, 0, 4, 2, ' ', 0)
			tp := &printer{w: tw}
			tp.Println("ID\tSITESWAP\tNAME\tPROPS")
			for _, t := range tricks {
				props := ""
				if t.Props != nil {
					props = strconv.Itoa(int(*t.Props))
				}
				tp.Printf("%s\t%s\t%s\t%s\n", t.ID.String(), prelude.Deref(t.Siteswap), prelude.Deref(t.Name), props)
			}
			if tp.err != nil {
				return tp.err
			}
			return tw.Flush()
		},
	}
	cmd.Flags().BoolVar(&all, "all", false, "Also the tricks on public lists and the account's lists")
	cmd.Flags().StringVar(&search, "search", "", "Only tricks whose name, siteswap or description has this in it")
	cmd.Flags().IntVar(&props, "props", 0, "Only tricks of this many props")
	addJSONFlag(cmd, &asJSON)
	return cmd
}

func newTricksShowCmd() *cobra.Command {
	var limit int
	var asJSON bool
	cmd := &cobra.Command{
		Use:   "show trick",
		Short: "Show a trick and its latest practice logs.",
		Long: `Show a trick and its latest practice logs. The trick is its id or its
siteswap. --json prints the trick alone, as the API answers.`,
		Args:        cobra.ExactArgs(1),
		Annotations: mirrors("", "get-trick", "list-trick-logs"),
		RunE: func(cmd *cobra.Command, args []string) error {
			c, _, err := newClient()
			if err != nil {
				return err
			}
			id, err := resolveTrick(cmd.Context(), c, args[0])
			if err != nil {
				return err
			}
			var t apiwire.TrickBody
			var raw []byte
			if err := c.get(cmd.Context(), "/tricks/"+url.PathEscape(id), nil, &t, &raw); err != nil {
				return err
			}
			o := stdout(cmd)
			if asJSON {
				return printRaw(o, raw)
			}
			var logs []apiwire.PracticeLogBody
			q := url.Values{"limit": {strconv.Itoa(limit)}}
			if err := c.get(cmd.Context(), "/tricks/"+url.PathEscape(id)+"/logs", q, &logs, nil); err != nil {
				return err
			}
			line := func(label, value string) {
				if value != "" {
					o.Printf("%-12s %s\n", label+":", value)
				}
			}
			line("ID", t.ID.String())
			line("Name", prelude.Deref(t.Name))
			line("Siteswap", prelude.Deref(t.Siteswap))
			if t.Props != nil {
				line("Props", strconv.Itoa(int(*t.Props)))
			}
			if t.Difficulty != nil {
				line("Difficulty", strconv.Itoa(int(*t.Difficulty)))
			}
			line("Description", prelude.Deref(t.Description))
			if !t.Owned {
				line("Owner", "someone else (read only)")
			}
			if len(logs) == 0 {
				o.Println("\nNot practised yet: log a run with siteswap-cli practice log " + args[0])
				return o.err
			}
			o.Println("\nLatest practice:")
			for _, l := range logs {
				o.Printf("  %s  %s\n", l.PerformedAt.Time.Local().Format("2006-01-02 15:04"), describeLog(l))
			}
			return o.err
		},
	}
	cmd.Flags().IntVar(&limit, "limit", 10, "How many of the latest logs to show")
	addJSONFlag(cmd, &asJSON)
	return cmd
}

func newTricksAddCmd() *cobra.Command {
	var req apiwire.CreateTrickRequest
	var name, description string
	var difficulty, props int16
	var asJSON bool
	cmd := &cobra.Command{
		Use:   "add [siteswap]",
		Short: "Add a trick to the account's library.",
		Long: `Add a trick: a siteswap, a name, or both.

Examples:
  siteswap-cli tricks add 531
  siteswap-cli tricks add 441 --name "Backcrosses" --difficulty 4
  siteswap-cli tricks add --name "Mills mess" --props 3`,
		Args:        cobra.MaximumNArgs(1),
		Annotations: mirrors("", "create-trick"),
		RunE: func(cmd *cobra.Command, args []string) error {
			if len(args) > 0 {
				req.Siteswap = args[0]
			}
			if req.Siteswap == "" && name == "" {
				return errors.New("give the trick a siteswap, a --name, or both")
			}
			if name != "" {
				req.Name = &name
			}
			if description != "" {
				req.Description = &description
			}
			if cmd.Flags().Changed("difficulty") {
				req.Difficulty = &difficulty
			}
			if cmd.Flags().Changed("props") {
				req.NumProps = &props
			}
			c, _, err := newClient()
			if err != nil {
				return err
			}
			if req.ID, err = newID(); err != nil {
				return err
			}
			var t apiwire.TrickBody
			var raw []byte
			if _, err := c.do(cmd.Context(), http.MethodPost, "/tricks", nil, req, &t, &raw); err != nil {
				return err
			}
			o := stdout(cmd)
			if asJSON {
				return printRaw(o, raw)
			}
			o.Printf("Added %s: %s\n", trickLabel(t), t.ID.String())
			return o.err
		},
	}
	f := cmd.Flags()
	f.StringVar(&name, "name", "", "The trick's name")
	f.StringVar(&description, "description", "", "What the trick is, how to do it")
	f.Int16Var(&difficulty, "difficulty", 0, "How hard it is, 1 to 10")
	f.Int16Var(&props, "props", 0, "How many props it takes, when it has no siteswap to say")
	addJSONFlag(cmd, &asJSON)
	return cmd
}

func newTricksEditCmd() *cobra.Command {
	var name, siteswap, description string
	var difficulty, props int16
	var asJSON bool
	cmd := &cobra.Command{
		Use:   "edit trick",
		Short: "Change a trick's name, siteswap, description, difficulty or props.",
		Long: `Change the details of one of the account's tricks, named by its id or its
siteswap. Only what is given changes; an empty value ("") clears it, and
--difficulty 0 or --props 0 too.

Examples:
  siteswap-cli tricks edit 441 --name "Backcrosses" --difficulty 5
  siteswap-cli tricks edit 531 --description ""`,
		Args:        cobra.ExactArgs(1),
		Annotations: mirrors("", "update-trick"),
		RunE: func(cmd *cobra.Command, args []string) error {
			f := cmd.Flags()
			if !slices.ContainsFunc([]string{"name", "siteswap", "description", "difficulty", "props"}, f.Changed) {
				return errors.New("say what to change: --name, --siteswap, --description, --difficulty or --props")
			}
			c, _, err := newClient()
			if err != nil {
				return err
			}
			id, err := resolveTrick(cmd.Context(), c, args[0])
			if err != nil {
				return err
			}
			path := "/tricks/" + url.PathEscape(id)
			var t apiwire.TrickBody
			if err := c.get(cmd.Context(), path, nil, &t, nil); err != nil {
				return err
			}
			// The API replaces the whole of a trick's details: send what it
			// has, changed where asked.
			in := apiwire.TrickInput{
				Name: t.Name, Siteswap: prelude.Deref(t.Siteswap), Description: t.Description,
				Difficulty: t.Difficulty, NumProps: t.NumProps,
			}
			optional := func(v string) *string {
				if v == "" {
					return nil
				}
				return &v
			}
			optionalInt := func(v int16) *int16 {
				if v == 0 {
					return nil
				}
				return &v
			}
			if f.Changed("name") {
				in.Name = optional(name)
			}
			if f.Changed("siteswap") {
				in.Siteswap = siteswap
			}
			if f.Changed("description") {
				in.Description = optional(description)
			}
			if f.Changed("difficulty") {
				in.Difficulty = optionalInt(difficulty)
			}
			if f.Changed("props") {
				in.NumProps = optionalInt(props)
			}
			var updated apiwire.TrickBody
			var raw []byte
			if _, err := c.do(cmd.Context(), http.MethodPut, path, nil, in, &updated, &raw); err != nil {
				return err
			}
			o := stdout(cmd)
			if asJSON {
				return printRaw(o, raw)
			}
			o.Printf("Updated %s\n", trickLabel(updated))
			return o.err
		},
	}
	f := cmd.Flags()
	f.StringVar(&name, "name", "", "The trick's name")
	f.StringVar(&siteswap, "siteswap", "", "The trick's siteswap")
	f.StringVar(&description, "description", "", "What the trick is, how to do it")
	f.Int16Var(&difficulty, "difficulty", 0, "How hard it is, 1 to 10")
	f.Int16Var(&props, "props", 0, "How many props it takes, when it has no siteswap to say")
	addJSONFlag(cmd, &asJSON)
	return cmd
}

func newTricksDeleteCmd() *cobra.Command {
	var yes bool
	cmd := &cobra.Command{
		Use:   "delete trick",
		Short: "Delete one of the account's tricks.",
		Long: `Delete one of the account's tricks, named by its id or its siteswap (which
finds a rotation of it too). It asks first, saying which trick it found,
unless given --yes.`,
		Args:        cobra.ExactArgs(1),
		Annotations: mirrors("", "delete-trick"),
		RunE: func(cmd *cobra.Command, args []string) error {
			c, _, err := newClient()
			if err != nil {
				return err
			}
			id, err := resolveTrick(cmd.Context(), c, args[0])
			if err != nil {
				return err
			}
			path := "/tricks/" + url.PathEscape(id)
			var t apiwire.TrickBody
			if err := c.get(cmd.Context(), path, nil, &t, nil); err != nil {
				return err
			}
			if !yes {
				stderr(cmd).Printf("Delete %s (%s)? [y/N] ", trickLabel(t), id)
				answer, _ := readLine(bufio.NewReader(cmd.InOrStdin()))
				if a := strings.ToLower(strings.TrimSpace(answer)); a != "y" && a != "yes" {
					return errors.New("not deleted")
				}
			}
			if _, err := c.do(cmd.Context(), http.MethodDelete, path, nil, nil, nil, nil); err != nil {
				return err
			}
			o := stdout(cmd)
			o.Printf("Deleted %s (%s)\n", trickLabel(t), id)
			return o.err
		},
	}
	cmd.Flags().BoolVarP(&yes, "yes", "y", false, "Delete without asking")
	return cmd
}
