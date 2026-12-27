package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/pkg/siteswap"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// This file gives a watch the plans to practise, as the plan document of the
// Open Juggling Log (doc/watch/contract.md).

// PlanDocument is what a watch fetches: the plans sent to it, and other
// tricks the juggler may want.
type PlanDocument struct {
	Version int             `json:"version"`
	Plans   []DocumentPlan  `json:"plans,omitempty"`
	Tricks  []DocumentTrick `json:"tricks"`
}

// DocumentPlan is one plan, its tricks in order.
type DocumentPlan struct {
	ID    string          `json:"id"`
	Title string          `json:"title"`
	Date  string          `json:"date,omitempty"`
	Items []DocumentTrick `json:"items"`
}

// DocumentTrick is a trick with what a watch may show about it.
type DocumentTrick struct {
	TrickID  string        `json:"trickId"`
	Name     string        `json:"name"`
	Siteswap string        `json:"siteswap,omitempty"`
	Props    int           `json:"props,omitempty"`
	PropType string        `json:"propType,omitempty"`
	Entry    string        `json:"entry,omitempty"`
	Goal     *DocumentGoal `json:"goal,omitempty"`
	Best     *DocumentBest `json:"best,omitempty"`
}

// DocumentGoal is what to reach: catches, seconds or a number of runs.
type DocumentGoal struct {
	Stat    string  `json:"stat"`
	Catches int     `json:"catches,omitempty"`
	Seconds float64 `json:"seconds,omitempty"`
	Runs    int     `json:"runs,omitempty"`
}

// DocumentBest is the juggler's best run so far.
type DocumentBest struct {
	Catches int     `json:"catches,omitempty"`
	Seconds float64 `json:"seconds,omitempty"`
}

// maxPlanDocument is how large a document may get, in bytes, since a watch
// has little memory. Only a first plan that is larger goes out anyway.
const maxPlanDocument = 8 << 10

// recentWatchTricks is how many recently practised tricks a watch gets next
// to the plans.
const recentWatchTricks = 10

// WatchDocument is the plan document for owner's watch, and marks the plans
// in it as fetched. The next plans come first; what makes it too large is
// left out, the other tricks before any plan.
func (s *PlanService) WatchDocument(ctx context.Context, owner pgtype.UUID) (PlanDocument, error) {
	plans, err := s.q.ListPlansForWatch(ctx, owner)
	if err != nil {
		return PlanDocument{}, fmt.Errorf("watch plan: list: %w", err)
	}
	doc := PlanDocument{Version: 1, Tricks: []DocumentTrick{}}
	// Before the plans are read, so a change while they are counts as one.
	now := requiredTimestamptz(time.Now())
	size := jsonSize(doc)
	var fetched []pgtype.UUID
	planned := map[string]bool{}
	for _, p := range plans {
		plan, err := s.documentPlan(ctx, owner, p)
		if err != nil {
			return PlanDocument{}, err
		}
		size += jsonSize(plan) + 1
		if size > maxPlanDocument && len(doc.Plans) > 0 {
			break
		}
		doc.Plans = append(doc.Plans, plan)
		fetched = append(fetched, p.ID)
		for _, item := range plan.Items {
			planned[item.TrickID] = true
		}
	}
	recent, err := s.recentTricks(ctx, owner)
	if err != nil {
		return PlanDocument{}, err
	}
	for _, trick := range recent {
		if planned[trick.TrickID] {
			continue
		}
		if size += jsonSize(trick) + 1; size > maxPlanDocument {
			break
		}
		doc.Tricks = append(doc.Tricks, trick)
	}
	if len(fetched) > 0 {
		if err := s.q.MarkPlansFetched(ctx, dbgen.MarkPlansFetchedParams{Ids: fetched, Now: now}); err != nil {
			return PlanDocument{}, fmt.Errorf("watch plan: mark fetched: %w", err)
		}
	}
	return doc, nil
}

func jsonSize(v any) int {
	b, _ := json.Marshal(v) //nolint:errchkjson // plain structs
	return len(b)
}

// documentPlan is a plan's tricks. Its notes, and the review slots nobody has
// filled yet, are nothing a run could be counted for.
func (s *PlanService) documentPlan(ctx context.Context, owner pgtype.UUID, plan dbgen.PracticeSession) (DocumentPlan, error) {
	title, err := s.planTitle(ctx, plan)
	if err != nil {
		return DocumentPlan{}, err
	}
	doc := DocumentPlan{ID: plan.ID.String(), Title: title, Items: []DocumentTrick{}}
	if plan.ScheduledFor.Valid {
		doc.Date = plan.ScheduledFor.Time.Format(time.DateOnly)
	}
	entries, err := s.Entries(ctx, owner, plan.ID)
	if err != nil {
		return DocumentPlan{}, err
	}
	var tricks []*TrickView
	for _, e := range entries {
		if e.Trick != nil {
			tricks = append(tricks, e.Trick)
		}
	}
	bests, err := s.trickBests(ctx, owner, tricks)
	if err != nil {
		return DocumentPlan{}, err
	}
	for _, e := range entries {
		if e.Trick == nil {
			continue
		}
		prop := e.Trick.Prop
		if e.Bar != nil && e.Bar.Prop != nil {
			prop = nullPropKind(e.Bar.Prop)
		}
		item := documentTrick(e.Trick, prop, bests)
		item.Goal = documentGoal(e.Bar)
		doc.Items = append(doc.Items, item)
	}
	return doc, nil
}

// planTitle is the template a plan was made from, else its day.
func (s *PlanService) planTitle(ctx context.Context, plan dbgen.PracticeSession) (string, error) {
	if plan.TemplateID.Valid {
		template, err := s.q.GetPracticeTemplate(ctx, plan.TemplateID)
		if err == nil {
			return template.Name, nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return "", fmt.Errorf("watch plan: get template: %w", err)
		}
	}
	if plan.ScheduledFor.Valid {
		return plan.ScheduledFor.Time.Format("Mon 2 Jan"), nil
	}
	return "Up next", nil
}

// recentTricks are the tricks owner practised last.
func (s *PlanService) recentTricks(ctx context.Context, owner pgtype.UUID) ([]DocumentTrick, error) {
	rows, err := s.q.ListRecentTricks(ctx, dbgen.ListRecentTricksParams{UserID: owner, RowLimit: recentWatchTricks})
	if err != nil {
		return nil, fmt.Errorf("watch plan: recent tricks: %w", err)
	}
	ids := make([]pgtype.UUID, len(rows))
	for i, r := range rows {
		ids[i] = r.TrickID
	}
	views, err := s.tricks.readableViewsByID(ctx, owner, ids)
	if err != nil {
		return nil, err
	}
	var tricks []*TrickView
	for _, id := range ids {
		if v := views[id]; v != nil {
			tricks = append(tricks, v)
		}
	}
	bests, err := s.trickBests(ctx, owner, tricks)
	if err != nil {
		return nil, err
	}
	docs := make([]DocumentTrick, len(tricks))
	for i, t := range tricks {
		docs[i] = documentTrick(t, t.Prop, bests)
	}
	return docs, nil
}

func (s *PlanService) trickBests(ctx context.Context, owner pgtype.UUID, tricks []*TrickView) (map[readingKey]float64, error) {
	ids := make([]pgtype.UUID, len(tricks))
	for i, t := range tricks {
		ids[i] = t.ID
	}
	return trickBests(ctx, s.q, owner, ids)
}

func documentTrick(t *TrickView, prop dbgen.NullPropKind, bests map[readingKey]float64) DocumentTrick {
	doc := DocumentTrick{TrickID: t.ID.String(), Name: t.Name.String, Siteswap: t.Siteswap, Props: int(t.NumProps.Int16)}
	if doc.Name == "" {
		doc.Name = t.Siteswap
	}
	if doc.Props == 0 {
		doc.Props = int(t.SiteswapProps)
	}
	if prop.Valid && prop.PropKind != dbgen.PropKindOther {
		doc.PropType = strings.TrimSuffix(string(prop.PropKind), "s")
	}
	if t.Siteswap != "" {
		if pattern, err := siteswap.New(t.Siteswap); err == nil {
			doc.Entry = pattern.Entry
		}
	}
	best := DocumentBest{
		Catches: int(bests[readingKey{t.ID, dbgen.MetricCatches, prop}]),
		Seconds: bests[readingKey{t.ID, dbgen.MetricDuration, prop}],
	}
	if best != (DocumentBest{}) {
		doc.Best = &best
	}
	return doc
}

// documentGoal is a bar as a watch can follow it. A limit and a bar for one
// hand are not: the watch would count towards them what does not belong.
func documentGoal(bar *Bar) *DocumentGoal {
	if bar == nil || bar.Comparator != dbgen.ComparatorGte || bar.Side != nil {
		return nil
	}
	goal := &DocumentGoal{Stat: string(bar.Stat)}
	switch {
	case bar.Stat == dbgen.CriterionStatCount:
		goal.Stat, goal.Runs = "runs", int(math.Ceil(bar.Target))
	case bar.Metric == dbgen.MetricCatches:
		goal.Catches = int(math.Ceil(bar.Target))
	default:
		goal.Seconds = bar.Target
	}
	return goal
}

// WatchState is where a plan stands with the watch.
type WatchState struct {
	// SentAt is when the juggler sent it, zero for a plan that was not.
	SentAt pgtype.Timestamptz
	// FetchedAt is when a watch last asked for it, zero for not yet.
	FetchedAt pgtype.Timestamptz
	// Changed is whether the plan changed since then.
	Changed bool
}

// SendToWatch puts a plan among those a watch fetches, or takes it back out.
// A plan cannot be pushed: the watch gets it when its app opens next.
func (s *PlanService) SendToWatch(ctx context.Context, owner, id pgtype.UUID, send bool) (WatchState, error) {
	params := dbgen.SendPlanToWatchParams{ID: id, UserID: owner}
	if send {
		params.SentAt = requiredTimestamptz(time.Now())
	}
	plan, err := s.q.SendPlanToWatch(ctx, params)
	if errors.Is(err, pgx.ErrNoRows) {
		return WatchState{}, ErrNotFound
	}
	if err != nil {
		return WatchState{}, fmt.Errorf("watch plan: send: %w", err)
	}
	return WatchState{SentAt: plan.WatchSentAt}, nil
}

// WatchState says whether a watch has asked for a plan yet.
func (s *PlanService) WatchState(ctx context.Context, owner, id pgtype.UUID) (WatchState, error) {
	plan, err := s.getOwnedPlan(ctx, owner, id)
	if err != nil {
		return WatchState{}, err
	}
	state := WatchState{SentAt: plan.WatchSentAt, FetchedAt: plan.WatchFetchedAt}
	if state.FetchedAt.Valid {
		changed, err := s.q.PlanChangedAt(ctx, id)
		if err != nil {
			return WatchState{}, fmt.Errorf("watch plan: last change: %w", err)
		}
		state.Changed = changed.Time.After(state.FetchedAt.Time)
	}
	return state, nil
}
