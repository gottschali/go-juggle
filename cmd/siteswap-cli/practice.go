package main

import (
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/spf13/cobra"

	"github.com/gottschali/go-juggle/internal/apiwire"
	"github.com/gottschali/go-juggle/pkg/prelude"
)

// practiceCmd is the practice command's name.
const practiceCmd = "practice"

func newPracticeCmd() *cobra.Command {
	cmd := &cobra.Command{
		Use:   practiceCmd,
		Short: "Log practice runs, and look back at them.",
		Long: `Log practice runs of the account's tricks, and list and delete them.

A trick is named by its id or by its siteswap, as in the tricks commands.`,
	}
	cmd.AddCommand(newPracticeLogCmd(), newPracticeListCmd(), newPracticeDeleteCmd())
	return cmd
}

// describeLog is a log's run in words: "42 catches", "1m30s", "42 catches in 30s".
func describeLog(l apiwire.PracticeLogBody) string {
	value := prelude.Deref(l.SumValue)
	if l.Grain == "summary" {
		value = prelude.Deref(l.MaxValue)
	}
	var s string
	if l.Metric == "duration" {
		s = formatSeconds(value)
	} else {
		s = strconv.FormatFloat(value, 'f', -1, 64) + " catches"
		if l.DurationSeconds != nil {
			s += " in " + formatSeconds(*l.DurationSeconds)
		}
	}
	if l.Grain == "summary" {
		s = fmt.Sprintf("best %s over %d attempts", s, l.Attempts)
	}
	if l.Side != nil {
		s += ", " + *l.Side + " hand"
	}
	return s
}

func formatSeconds(s float64) string {
	return (time.Duration(s * float64(time.Second))).Round(100 * time.Millisecond).String()
}

// parseSeconds reads a run's time: seconds (42, 42.5) or a duration (1m30s).
func parseSeconds(s string) (float64, error) {
	if v, err := strconv.ParseFloat(s, 64); err == nil {
		if v <= 0 {
			return 0, fmt.Errorf("a run takes some time, not %s", s)
		}
		return v, nil
	}
	d, err := time.ParseDuration(s)
	if err != nil || d <= 0 {
		return 0, fmt.Errorf("invalid time %q: give seconds (42) or a duration (1m30s)", s)
	}
	return d.Seconds(), nil
}

// parseWhen reads when a run was: RFC 3339, a date and time, or a date.
func parseWhen(s string, now time.Time) (time.Time, error) {
	if s == "" || s == "now" {
		return now, nil
	}
	if t, err := time.Parse(time.RFC3339, s); err == nil {
		return t, nil
	}
	for _, layout := range []string{"2006-01-02 15:04", "2006-01-02T15:04", "2006-01-02"} {
		if t, err := time.ParseInLocation(layout, s, time.Local); err == nil {
			return t, nil
		}
	}
	return time.Time{}, fmt.Errorf("invalid time %q: give it as 2006-01-02 15:04, or RFC 3339", s)
}

func newPracticeLogCmd() *cobra.Command {
	var catches int
	var seconds, side, at string
	var add, asJSON bool
	cmd := &cobra.Command{
		Use:   "log trick (--catches n | --seconds t)",
		Short: "Log a practice run of a trick.",
		Long: `Log one practice run of a trick: how many catches, how long it lasted, or
both. The trick is its id or its siteswap; with --add a siteswap the account
has no trick for yet becomes one.

Examples:
  siteswap-cli practice log 531 --catches 42
  siteswap-cli practice log 441 --seconds 1m30s
  siteswap-cli practice log 531 --catches 120 --seconds 45
  siteswap-cli practice log 423 --catches 30 --side left --at "2026-11-20 18:30"
  siteswap-cli practice log 55550 --catches 12 --add`,
		Args:        cobra.ExactArgs(1),
		Annotations: mirrors("", "create-practice-log"),
		RunE: func(cmd *cobra.Command, args []string) error {
			hasCatches, hasSeconds := cmd.Flags().Changed("catches"), cmd.Flags().Changed("seconds")
			if !hasCatches && !hasSeconds {
				return errors.New("say how the run went: --catches, --seconds, or both")
			}
			if hasCatches && catches < 0 {
				return errors.New("--catches cannot be negative")
			}
			if side != "" && side != "left" && side != "right" {
				return fmt.Errorf("--side is left or right, not %s", side)
			}
			performedAt, err := parseWhen(at, time.Now())
			if err != nil {
				return err
			}
			// As the web app logs a run (LogPracticeForm): one attempt, its
			// value as sum, max and min; a run measured both ways is a
			// catches log that carries its time.
			req := apiwire.CreatePracticeLogRequest{
				Grain: "observation", Attempts: 1, PerformedAt: performedAt.UTC(), Side: side,
			}
			var value float64
			if hasSeconds {
				s, err := parseSeconds(seconds)
				if err != nil {
					return err
				}
				req.Metric, value = "duration", s
				if hasCatches {
					req.DurationSeconds = &s
				}
			}
			if hasCatches {
				req.Metric, value = "catches", float64(catches)
			}
			req.SumValue, req.MaxValue, req.MinValue = &value, &value, &value

			c, _, err := newClient()
			if err != nil {
				return err
			}
			trickID, err := resolveTrick(cmd.Context(), c, args[0])
			if errors.As(err, new(noTrickError)) && add {
				trickID, err = addTrickFor(cmd, c, args[0])
			}
			if err != nil {
				return err
			}
			if err := req.TrickID.UnmarshalText([]byte(trickID)); err != nil {
				return err
			}
			req.ID = newID()
			var logged apiwire.PracticeLogBody
			var raw []byte
			if _, err := c.do(cmd.Context(), http.MethodPost, "/practice-logs", nil, req, &logged, &raw); err != nil {
				return err
			}
			o := stdout(cmd)
			if asJSON {
				return printRaw(o, raw)
			}
			o.Printf("Logged %s of %s\n", describeLog(logged), args[0])
			return o.err
		},
	}
	f := cmd.Flags()
	f.IntVarP(&catches, "catches", "c", 0, "How many catches the run made")
	f.StringVarP(&seconds, "seconds", "s", "", "How long the run lasted: seconds (42) or a duration (1m30s)")
	f.StringVar(&side, "side", "", "The hand a one-sided pattern was done on: left or right")
	f.StringVar(&at, "at", "", "When the run was (default now): 2006-01-02 15:04, or RFC 3339")
	f.BoolVar(&add, "add", false, "Add a trick for the siteswap if the account has none")
	addJSONFlag(cmd, &asJSON)
	return cmd
}

// addTrickFor adds a trick for a siteswap and returns its id.
func addTrickFor(cmd *cobra.Command, c *client, siteswap string) (string, error) {
	id := newID()
	var t apiwire.TrickBody
	req := apiwire.CreateTrickRequest{ID: id, Siteswap: siteswap}
	if _, err := c.do(cmd.Context(), http.MethodPost, "/tricks", nil, req, &t, nil); err != nil {
		return "", fmt.Errorf("add a trick for %s: %w", siteswap, err)
	}
	stderr(cmd).Printf("Added the trick %s\n", trickLabel(t))
	return t.ID.String(), nil
}

func newPracticeListCmd() *cobra.Command {
	var trick, before string
	var limit, offset int
	var asJSON bool
	cmd := &cobra.Command{
		Use:   "list",
		Short: "List the latest practice logs.",
		Long: `List the latest practice logs, newest first: of every trick, or of one with
--trick. --before lists those before a time, and --offset skips the latest
few, to page back.`,
		Args:        cobra.NoArgs,
		Annotations: mirrors("beforeId=-", "list-practice-logs", "list-trick-logs"),
		RunE: func(cmd *cobra.Command, _ []string) error {
			c, _, err := newClient()
			if err != nil {
				return err
			}
			q := url.Values{"limit": {strconv.Itoa(limit)}}
			path := "/practice-logs"
			if trick != "" {
				if before != "" {
					return errors.New("--before lists every trick's logs; leave out --trick")
				}
				if offset != 0 {
					return errors.New("--offset skips through every trick's logs; leave out --trick")
				}
				id, err := resolveTrick(cmd.Context(), c, trick)
				if err != nil {
					return err
				}
				path = "/tricks/" + url.PathEscape(id) + "/logs"
			}
			if before != "" {
				t, err := parseWhen(before, time.Now())
				if err != nil {
					return err
				}
				q.Set("before", t.UTC().Format(time.RFC3339Nano))
			}
			if offset != 0 {
				q.Set("offset", strconv.Itoa(offset))
			}
			var logs []apiwire.PracticeLogBody
			var raw []byte
			if err := c.get(cmd.Context(), path, q, &logs, &raw); err != nil {
				return err
			}
			o := stdout(cmd)
			if asJSON {
				return printRaw(o, raw)
			}
			if len(logs) == 0 {
				o.Println("No practice logged yet: log a run with siteswap-cli practice log <trick> --catches <n>")
				return o.err
			}
			names, err := trickNames(cmd, c, logs)
			if err != nil {
				return err
			}
			for _, l := range logs {
				o.Printf("%s  %s  %-24s  %s\n", l.ID.String(), l.PerformedAt.Time.Local().Format("2006-01-02 15:04"),
					names[l.TrickID.String()], describeLog(l))
			}
			return o.err
		},
	}
	f := cmd.Flags()
	f.StringVar(&trick, "trick", "", "Only this trick's logs: its id or siteswap")
	f.StringVar(&before, "before", "", "Only logs before this time: 2006-01-02 15:04, or RFC 3339")
	f.IntVarP(&limit, "limit", "l", 20, "How many logs, up to 500")
	f.IntVar(&offset, "offset", 0, "How many of the latest logs to skip")
	addJSONFlag(cmd, &asJSON)
	return cmd
}

// trickNames is the label of each trick the logs are of, by id: the user's
// own tricks in one request, and any other (on a list of someone else's)
// one by one, rather than every readable trick, the built-in lists' too.
func trickNames(cmd *cobra.Command, c *client, logs []apiwire.PracticeLogBody) (map[string]string, error) {
	var tricks []apiwire.TrickBody
	if err := c.get(cmd.Context(), "/tricks", url.Values{"scope": {"owned"}}, &tricks, nil); err != nil {
		return nil, err
	}
	names := make(map[string]string, len(tricks))
	for _, t := range tricks {
		names[t.ID.String()] = trickLabel(t)
	}
	for _, l := range logs {
		id := l.TrickID.String()
		if _, ok := names[id]; ok {
			continue
		}
		var t apiwire.TrickBody
		if err := c.get(cmd.Context(), "/tricks/"+url.PathEscape(id), nil, &t, nil); err != nil {
			names[id] = id
			continue
		}
		names[id] = trickLabel(t)
	}
	return names, nil
}

func newPracticeDeleteCmd() *cobra.Command {
	return &cobra.Command{
		Use:         "delete log-id...",
		Short:       "Delete practice logs, by the ids practice list prints.",
		Args:        cobra.MinimumNArgs(1),
		Annotations: mirrors("", "delete-practice-log"),
		RunE: func(cmd *cobra.Command, args []string) error {
			c, _, err := newClient()
			if err != nil {
				return err
			}
			o := stdout(cmd)
			for _, id := range args {
				var parsed apiwire.ID
				if err := parsed.UnmarshalText([]byte(id)); err != nil {
					return fmt.Errorf("%q is not a log id: practice list prints them", id)
				}
				path := "/practice-logs/" + url.PathEscape(strings.TrimSpace(id))
				if _, err := c.do(cmd.Context(), http.MethodDelete, path, nil, nil, nil, nil); err != nil {
					return fmt.Errorf("delete %s: %w", id, err)
				}
				o.Printf("Deleted %s\n", id)
			}
			return o.err
		},
	}
}
