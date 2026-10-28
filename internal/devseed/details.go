package devseed

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/gottschali/go-juggle/internal/builtin"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"

	"github.com/jackc/pgx/v5/pgtype"
)

// seedReferences relate the dev user's tricks (#237): from, kind, to, by
// the names tricksByName has them under.
var seedReferences = []struct {
	from string
	kind dbgen.RefKind
	to   string
}{
	{trickShower, dbgen.RefKindPrerequisite, trickCascade},
	{trickBackcrosses, dbgen.RefKindPrerequisite, trickCascade},
	{trick531, dbgen.RefKindRelated, trickShower},
	{trickBox, dbgen.RefKindVariation, trickCascade},
}

const libraryOfJuggling = "https://libraryofjuggling.com/Tricks/3balltricks/"

// seedLinks are where a few of the tricks are explained.
var seedLinks = []struct {
	trick string
	kind  dbgen.LinkKind
	url   string
	label string
}{
	{trickCascade, dbgen.LinkKindSource, libraryOfJuggling + "Cascade.html", "Library of Juggling"},
	{trickBackcrosses, dbgen.LinkKindSource, libraryOfJuggling + "Backcrosses.html", "Library of Juggling"},
}

// seedNotes are the dev user's private notes and felt difficulty.
var seedNotes = []struct {
	trick      string
	note       string
	difficulty int16
}{
	{trickCascade, "Throws at eye height, catch low. Watch the peaks, not the hands.", 1},
	{trickBackcrosses, "Lean forward a little; the throw comes from the wrist.", 5},
}

// seedCriteria are the bars a run has to clear to count as practised.
var seedCriteria = map[string]service.Bar{
	trickCascade: {
		Metric: dbgen.MetricCatches, Stat: dbgen.CriterionStatBest, Comparator: dbgen.ComparatorGte, Target: 50,
	},
	trickShower: {
		Metric: dbgen.MetricDuration, Stat: dbgen.CriterionStatTotal, Comparator: dbgen.ComparatorGte, Target: 120,
	},
}

// details gives the dev user's tricks what the trick page shows besides
// the practice history: references, links, notes and criteria. Each kind
// is skipped once the first trick that would get it has one.
func (s *seeder) details(ctx context.Context, owner pgtype.UUID, tricksByName map[string]pgtype.UUID) error {
	if refs, err := s.tricks.ListReferences(ctx, owner, tricksByName[seedReferences[0].from]); err != nil {
		return fmt.Errorf("list references: %w", err)
	} else if len(refs) == 0 {
		for _, r := range seedReferences {
			id, err := builtin.NewUUID()
			if err != nil {
				return err
			}
			if _, err := s.tricks.AddReference(ctx, owner, tricksByName[r.from], id, tricksByName[r.to], r.kind); err != nil {
				return fmt.Errorf("reference %q -> %q: %w", r.from, r.to, err)
			}
		}
	}

	if links, err := s.tricks.ListLinks(ctx, owner, tricksByName[seedLinks[0].trick]); err != nil {
		return fmt.Errorf("list links: %w", err)
	} else if len(links) == 0 {
		for _, l := range seedLinks {
			id, err := builtin.NewUUID()
			if err != nil {
				return err
			}
			if _, err := s.tricks.AddLink(ctx, owner, tricksByName[l.trick], id, l.kind, l.url, &l.label); err != nil {
				return fmt.Errorf("link on %q: %w", l.trick, err)
			}
		}
	}

	// Setting a note again only replaces it.
	for _, n := range seedNotes {
		if _, err := s.tricks.SetNote(ctx, owner, tricksByName[n.trick], &n.note, &n.difficulty); err != nil {
			return fmt.Errorf("note on %q: %w", n.trick, err)
		}
	}

	criteria := service.NewCriterionService(s.Q, s.tricks)
	for name, bar := range seedCriteria {
		_, err := criteria.Get(ctx, owner, tricksByName[name])
		if err == nil {
			continue
		}
		if !errors.Is(err, service.ErrNotFound) {
			return fmt.Errorf("criterion of %q: %w", name, err)
		}
		id, err := builtin.NewUUID()
		if err != nil {
			return err
		}
		if _, err := criteria.Set(ctx, owner, id, tricksByName[name], bar); err != nil {
			return fmt.Errorf("criterion of %q: %w", name, err)
		}
	}
	return nil
}

// goals gives the dev user one goal of each kind: a stat goal that is a
// milestone, one with a session window and a deadline, one on a list,
// a duration goal, and a custom goal already achieved. Skipped once the
// user has any goal.
func (s *seeder) goals(ctx context.Context, owner pgtype.UUID, tricksByName map[string]pgtype.UUID) error {
	goals := service.NewGoalService(s.Q)
	existing, err := goals.ListByUser(ctx, owner)
	if err != nil {
		return fmt.Errorf("list goals: %w", err)
	}
	if len(existing) > 0 {
		return nil
	}
	warmup, err := s.Q.GetTrickListByOwnerName(ctx, dbgen.GetTrickListByOwnerNameParams{
		UserID: owner, Name: seedLists[0].name,
	})
	if err != nil {
		return fmt.Errorf("list %q: %w", seedLists[0].name, err)
	}

	catches := func(stat dbgen.GoalStat, target float64) *service.GoalTarget {
		return &service.GoalTarget{Metric: dbgen.MetricCatches, Stat: stat, Comparator: dbgen.ComparatorGte, Target: target}
	}
	window := int32(5)
	deadline := time.Now().AddDate(0, 1, 0)
	backcrosses := "Ten backcrosses in a row"
	specs := []struct {
		params    service.CreateGoalParams
		trick     string
		milestone bool
		achieved  bool
	}{
		{params: service.CreateGoalParams{Target: catches(dbgen.GoalStatBest, 300)}, trick: trickCascade, milestone: true},
		{params: service.CreateGoalParams{
			Target: catches(dbgen.GoalStatMean, 40), WindowSessions: &window, Deadline: &deadline,
		}, trick: trickShower},
		{params: service.CreateGoalParams{Target: catches(dbgen.GoalStatBest, 31), TrickListID: warmup.ID}, trick: trick531},
		{params: service.CreateGoalParams{Target: &service.GoalTarget{
			Metric: dbgen.MetricDuration, Stat: dbgen.GoalStatTotal, Comparator: dbgen.ComparatorGte, Target: 600,
		}}, trick: trickBox},
		{params: service.CreateGoalParams{Description: &backcrosses}, trick: trickBackcrosses, achieved: true},
	}
	milestone := true
	for _, spec := range specs {
		id, err := builtin.NewUUID()
		if err != nil {
			return err
		}
		spec.params.ID, spec.params.TrickID = id, tricksByName[spec.trick]
		goal, err := goals.Create(ctx, owner, spec.params)
		if err != nil {
			return fmt.Errorf("goal on %q: %w", spec.trick, err)
		}
		if spec.milestone {
			if _, err := goals.Update(ctx, owner, goal.ID, service.UpdateGoalParams{
				Stat: spec.params.Target.Stat, Comparator: spec.params.Target.Comparator, Target: spec.params.Target.Target,
				Milestone: &milestone,
			}); err != nil {
				return fmt.Errorf("make the goal on %q a milestone: %w", spec.trick, err)
			}
		}
		if spec.achieved {
			if _, err := goals.MarkAchieved(ctx, owner, goal.ID, time.Now().AddDate(0, 0, -3)); err != nil {
				return fmt.Errorf("achieve the goal on %q: %w", spec.trick, err)
			}
		}
	}
	return nil
}

// templates gives the dev user a practice template to start a session
// from: a note, two tricks, one with its own bar, and a review slot.
// Skipped once the user has any template.
func (s *seeder) templates(ctx context.Context, owner pgtype.UUID, tricksByName map[string]pgtype.UUID) error {
	templates := service.NewTemplateService(s.pool, s.Q, s.tricks)
	existing, err := templates.List(ctx, owner)
	if err != nil {
		return fmt.Errorf("list templates: %w", err)
	}
	if len(existing) > 0 {
		return nil
	}
	id, err := builtin.NewUUID()
	if err != nil {
		return err
	}
	description, icon := "Fifteen minutes before anything new.", "Fire"
	template, err := templates.Create(ctx, owner, id, service.TemplateFields{
		Name: "Evening warmup", Description: &description, Icon: &icon,
	})
	if err != nil {
		return fmt.Errorf("create template: %w", err)
	}

	note := "Loosen the shoulders and wrists first."
	cascade, shower := tricksByName[trickCascade], tricksByName[trickShower]
	entries := []service.PlanEntry{
		{Kind: dbgen.PlanItemKindNote, Note: &note},
		{Kind: dbgen.PlanItemKindTrick, TrickID: &cascade},
		{Kind: dbgen.PlanItemKindTrick, TrickID: &shower, Alarm: true, Bar: &service.Bar{
			Metric: dbgen.MetricDuration, Stat: dbgen.CriterionStatTotal, Comparator: dbgen.ComparatorGte, Target: 180,
		}},
		{Kind: dbgen.PlanItemKindReviewSlot},
	}
	for _, e := range entries {
		itemID, err := builtin.NewUUID()
		if err != nil {
			return err
		}
		if _, err := templates.AddEntry(ctx, owner, template.ID, itemID, e); err != nil {
			return fmt.Errorf("add a %s entry: %w", e.Kind, err)
		}
	}
	return nil
}
