// Package devseed populates a dev database with test users and example
// tags, tricks, lists, practice history, goals, a practice template, and
// a snapshot of the juggling-records.com records goals are suggested from,
// on top of the built-in data every deployment gets (internal/builtin) —
// enough to poke at the trick library UI/API
// without data entry by hand every time. Safe to run repeatedly: every
// insert first checks whether its row already exists.
package devseed

import (
	"context"
	"database/sql"
	"fmt"
	"log"
	"math"
	"math/rand/v2"
	"time"

	"github.com/gottschali/go-juggle/internal/builtin"
	"github.com/gottschali/go-juggle/internal/db"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	// Registers the "pgx" database/sql driver Run migrates through.
	_ "github.com/jackc/pgx/v5/stdlib"
)

// TestUser is a seeded account for logging in locally. The passwords are
// public on purpose: these accounts only ever exist in dev databases.
type TestUser struct {
	Email    string
	Password string
	// Admin grants the admin role, for trying the admin panel.
	Admin bool
}

// TestUsers are the accounts Run creates. The first owns the example
// tricks, tags, and lists; the second starts empty, for checking what one
// user can see of another's data; the third is an admin.
var TestUsers = []TestUser{
	{Email: "dev@example.com", Password: "devpassword123"},
	{Email: "test@example.com", Password: "testpassword123"},
	{Email: "admin@example.com", Password: "adminpassword123", Admin: true},
}

// Tag names, shared between seedFixedTags and seedTricks below.
const (
	tagWarmup    = "Warmup"
	tagTechnical = "Technical"
	tagPassing   = "Passing"
	tagMultiplex = "Multiplex"
)

// Seeded tricks referred to by name from more than one place.
const (
	trickCascade     = "3 ball cascade"
	trickShower      = "441 shower"
	trick531         = "531" // nameless, so known by its siteswap
	trickBackcrosses = "Backcrosses"
	trickBox         = "Box (multiplex)"
)

// seedFixedTags is a placeholder starter set of system tags, not a
// finalized taxonomy — adjust freely.
var seedFixedTags = []string{tagWarmup, tagTechnical, tagPassing, tagMultiplex}

// seedTrick is one of the dev user's example tricks: a name, a siteswap,
// or both, and the tags to apply.
type seedTrick struct {
	name     string
	notation string
	tags     []string
}

var seedTricks = []seedTrick{
	{name: trickCascade, notation: "3", tags: []string{tagWarmup}},
	{name: trickShower, notation: "441", tags: []string{tagTechnical}},
	{name: "", notation: "531", tags: []string{tagTechnical}},
	{name: trickBackcrosses, notation: "", tags: []string{tagTechnical}},
	{name: "Two-count passing", notation: "", tags: []string{tagPassing}},
	{name: trickBox, notation: "[33]33", tags: []string{tagMultiplex}},
}

// seedLists are the dev user's example lists, one private and one public,
// by trick name ("" names fall back to the siteswap).
var seedLists = []struct {
	name, description, icon string
	visibility              dbgen.ListVisibility
	tricks                  []string
}{
	{
		name: "Warmup routine", description: "What I run through before a session.", icon: "Fire",
		visibility: dbgen.ListVisibilityPrivate, tricks: []string{trickCascade, trickShower, trick531},
	},
	{
		name: "Show-offs", description: "Crowd pleasers.", icon: "Star",
		visibility: dbgen.ListVisibilityPublic, tricks: []string{trickBox, trickBackcrosses},
	},
}

// weeklyPattern is a community siteswap the built-in data does not have, dated
// a month back. Everything else in the catalog is as old as the database, and
// the trick of the week is picked from what was public before the week began.
const weeklyPattern = "63344"

// Run migrates the database at dsn, loads the built-in data, then seeds
// the dev data.
func Run(ctx context.Context, dsn string) error {
	migrationDB, err := sql.Open("pgx", dsn)
	if err != nil {
		return fmt.Errorf("open migration connection: %w", err)
	}
	if err := db.Migrate(ctx, migrationDB); err != nil {
		return fmt.Errorf("migrate: %w", err)
	}
	if err := migrationDB.Close(); err != nil {
		return fmt.Errorf("close migration connection: %w", err)
	}

	pool, err := db.NewPool(ctx, dsn)
	if err != nil {
		return fmt.Errorf("open pool: %w", err)
	}
	defer pool.Close()

	q := dbgen.New(pool)
	if err := builtin.Seed(ctx, pool, q); err != nil {
		return err
	}
	s := &seeder{builtin.NewSeeder(q), pool, service.NewTrickService(q, pool)}
	if err := s.patternRecords(ctx); err != nil {
		return fmt.Errorf("seed juggling records: %w", err)
	}

	system, err := s.User(ctx, builtin.SystemEmail, "", true)
	if err != nil {
		return fmt.Errorf("seed system account: %w", err)
	}
	if err := s.weeklyTrick(ctx, system.ID); err != nil {
		return fmt.Errorf("seed trick of the week: %w", err)
	}
	var users []dbgen.User
	for _, u := range TestUsers {
		user, err := s.User(ctx, u.Email, u.Password, false)
		if err != nil {
			return fmt.Errorf("seed user %s: %w", u.Email, err)
		}
		if u.Admin {
			user, err = q.SetUserRoleByEmail(ctx, dbgen.SetUserRoleByEmailParams{
				Email: pgtype.Text{String: u.Email, Valid: true},
				Role:  dbgen.UserRoleAdmin,
			})
			if err != nil {
				return fmt.Errorf("make %s an admin: %w", u.Email, err)
			}
		}
		users = append(users, user)
	}
	dev := users[0]

	tagsByName, err := s.FixedTags(ctx, system.ID, seedFixedTags)
	if err != nil {
		return fmt.Errorf("seed tags: %w", err)
	}
	tricksByName, err := s.devTricks(ctx, dev.ID, tagsByName)
	if err != nil {
		return fmt.Errorf("seed tricks: %w", err)
	}
	for _, spec := range seedLists {
		var ids []pgtype.UUID
		for _, name := range spec.tricks {
			if id, ok := tricksByName[name]; ok {
				ids = append(ids, id)
			}
		}
		if err := s.List(ctx, dev.ID, spec.name, spec.description, spec.icon, spec.visibility, "", ids); err != nil {
			return fmt.Errorf("seed list %q: %w", spec.name, err)
		}
	}

	if err := s.practiceHistory(ctx, dev.ID, tricksByName); err != nil {
		return fmt.Errorf("seed practice history: %w", err)
	}
	if err := s.rates(ctx, dev.ID, tricksByName); err != nil {
		return fmt.Errorf("seed rates: %w", err)
	}
	if err := s.details(ctx, dev.ID, tricksByName); err != nil {
		return fmt.Errorf("seed trick details: %w", err)
	}
	if err := s.goals(ctx, dev.ID, tricksByName); err != nil {
		return fmt.Errorf("seed goals: %w", err)
	}
	if err := s.templates(ctx, dev.ID, tricksByName); err != nil {
		return fmt.Errorf("seed templates: %w", err)
	}

	if err := s.watch(ctx, dev.ID, tricksByName); err != nil {
		return fmt.Errorf("seed watch: %w", err)
	}

	log.Println("seed complete; log in as:")
	for _, u := range TestUsers {
		log.Printf("  %s / %s", u.Email, u.Password)
	}
	return nil
}

// seedRates are the dev user's hand-set catches-per-minute: one
// for a trick without a siteswap, which has no pattern rate to fall back
// on, and one overriding a pattern's.
var seedRates = map[string]float64{
	trickBackcrosses: 150,
	trickCascade:     190,
}

// rates sets the dev user's own rates. Setting one again only replaces it.
func (s *seeder) rates(ctx context.Context, owner pgtype.UUID, tricksByName map[string]pgtype.UUID) error {
	rates := service.NewRateService(s.Q)
	for name, perMinute := range seedRates {
		id, ok := tricksByName[name]
		if !ok {
			continue
		}
		if _, err := rates.Set(ctx, owner, id, perMinute); err != nil {
			return fmt.Errorf("set rate for %q: %w", name, err)
		}
	}
	return nil
}

type seeder struct {
	*builtin.Seeder
	pool   *pgxpool.Pool
	tricks *service.TrickService
}

// weeklyTrick adds weeklyPattern to the community catalog.
func (s *seeder) weeklyTrick(ctx context.Context, community pgtype.UUID) error {
	public, err := s.Q.ListPublicTricksForPatterns(ctx, []string{weeklyPattern})
	if err != nil {
		return fmt.Errorf("look up %s: %w", weeklyPattern, err)
	}
	if len(public) > 0 {
		return nil
	}
	siteswapID, err := service.GetOrCreateSiteswap(ctx, s.Q, weeklyPattern)
	if err != nil {
		return err
	}
	earlier := *s.Seeder
	earlier.Now.Time = s.Now.Time.AddDate(0, -1, 0)
	trick, err := earlier.Trick(ctx, community, "", siteswapID, nil, nil)
	if err != nil {
		return err
	}
	_, err = s.Q.PromoteBuiltinCommunityTrick(ctx, dbgen.PromoteBuiltinCommunityTrickParams{ID: trick.ID, Community: community})
	return err
}

// devTricks seeds the dev user's example tricks and returns their ids by
// name (by siteswap for nameless ones).
func (s *seeder) devTricks(
	ctx context.Context, owner pgtype.UUID, tagsByName map[string]dbgen.Tag,
) (map[string]pgtype.UUID, error) {
	existing, err := s.Q.ListTricksByOwner(ctx, owner)
	if err != nil {
		return nil, fmt.Errorf("list existing tricks: %w", err)
	}
	ids := make(map[string]pgtype.UUID, len(existing))
	bySiteswap := make(map[pgtype.UUID]pgtype.UUID, len(existing))
	for _, trick := range existing {
		if trick.Name.Valid {
			ids[trick.Name.String] = trick.ID
		} else if trick.SiteswapID.Valid {
			bySiteswap[trick.SiteswapID] = trick.ID
		}
	}

	for _, spec := range seedTricks {
		key := spec.name
		if key == "" {
			key = spec.notation
		}
		siteswapID, err := service.GetOrCreateSiteswap(ctx, s.Q, spec.notation)
		if err != nil {
			return nil, err
		}
		if _, ok := ids[spec.name]; ok && spec.name != "" {
			continue
		}
		if id, ok := bySiteswap[siteswapID]; ok && spec.name == "" {
			ids[key] = id
			continue
		}

		trick, err := s.Trick(ctx, owner, spec.name, siteswapID, nil, nil)
		if err != nil {
			return nil, err
		}
		ids[key] = trick.ID
		for _, tagName := range spec.tags {
			tag, ok := tagsByName[tagName]
			if !ok {
				continue
			}
			if _, err := s.Q.AddTrickTag(ctx, dbgen.AddTrickTagParams{
				TrickID: trick.ID, TagID: tag.ID, TaggedBy: owner, CreatedAt: s.Now,
			}); err != nil {
				return nil, fmt.Errorf("tag trick %q with %q: %w", key, tagName, err)
			}
		}
	}
	return ids, nil
}

// historyDays is how far back the dev user's made-up practice history
// reaches: enough to fill most of the profile's activity calendar.
const historyDays = 150

// practiceHistory gives the dev user a few months of practice sessions
// and catch logs on their example tricks, ending today, so the activity
// calendar, streaks, and stats have something to show. Skipped once the
// user has any session. Deterministic, so every dev database looks alike.
func (s *seeder) practiceHistory(ctx context.Context, owner pgtype.UUID, tricksByName map[string]pgtype.UUID) error {
	existing, err := s.Q.ListPracticeSessionsByUser(ctx, owner)
	if err != nil {
		return fmt.Errorf("list sessions: %w", err)
	}
	if len(existing) > 0 {
		return nil
	}
	var tricks []pgtype.UUID
	for _, spec := range seedTricks {
		key := spec.name
		if key == "" {
			key = spec.notation
		}
		if id, ok := tricksByName[key]; ok {
			tricks = append(tricks, id)
		}
	}
	if len(tricks) == 0 {
		return nil
	}

	rng := rand.New(rand.NewPCG(1, 2))
	sessions := service.NewPracticeSessionService(s.pool, s.Q)
	logs := service.NewPracticeLogService(s.Q, s.pool)
	today := time.Now()
	created := 0
	for back := historyDays; back >= 0; back-- {
		// Busier lately, and the last week every day, for a live streak.
		chance := 0.25 + 0.4*float64(historyDays-back)/historyDays
		if back > 7 && rng.Float64() > chance {
			continue
		}
		day := today.AddDate(0, 0, -back)
		start := time.Date(day.Year(), day.Month(), day.Day(), 17+rng.IntN(3), rng.IntN(60), 0, 0, time.Local)
		if start.After(today) {
			start = today.Add(-time.Hour)
		}
		minutes := 10 + rng.IntN(80)
		id := builtin.NewUUID()
		if _, err := sessions.Create(ctx, owner, id, start, nil, nil); err != nil {
			return fmt.Errorf("create session: %w", err)
		}
		end := start.Add(time.Duration(minutes) * time.Minute)
		if end.After(today) {
			end = today // a session can't end in the future
		}
		if _, err := sessions.End(ctx, owner, id, end); err != nil {
			return fmt.Errorf("end session: %w", err)
		}
		for i := range 1 + rng.IntN(4) {
			logID := builtin.NewUUID()
			trickID := tricks[rng.IntN(len(tricks))]
			catches := float64(10 + rng.IntN(60+2*(historyDays-back)))
			// Somewhere around 200 catches a minute, so the rate read back
			// off these runs differs a little from the pattern's own.
			seconds := math.Round(catches * 60 / (180 + 40*rng.Float64()))
			at := start.Add(time.Duration(i*5+2) * time.Minute)
			// A run is counted, timed, or now and then both: one log
			// with the catches and the time the run took, which is what the
			// user's own catches-per-minute is read from. Only runs long
			// enough to convert count, so the catches have to be worth a run.
			p := service.CreateLogParams{
				ID: logID, SessionID: id, TrickID: trickID, Grain: dbgen.GrainObservation, Attempts: 1, PerformedAt: at,
				Metric: dbgen.MetricCatches, SumValue: &catches, MaxValue: &catches, MinValue: &catches,
			}
			switch r := rng.Float64(); {
			case catches >= 40 && r < 0.3:
				p.DurationSeconds = &seconds
			case r < 0.5:
				p.Metric, p.SumValue, p.MaxValue, p.MinValue = dbgen.MetricDuration, &seconds, &seconds, &seconds
			}
			if _, err := logs.Create(ctx, owner, p); err != nil {
				return fmt.Errorf("create log: %w", err)
			}
		}
		created++
	}
	if err := s.pyramid(ctx, owner, tricks[0], today.AddDate(0, 0, -1)); err != nil {
		return fmt.Errorf("pyramid: %w", err)
	}
	log.Printf("created %d practice sessions for the dev user", created+1)
	return nil
}

// pyramid gives the dev user one session practised as a pyramid,
// on day: a trick entry set up as one, a finished run with a few drops,
// and its made reps and top run as logs.
func (s *seeder) pyramid(ctx context.Context, owner, trick pgtype.UUID, day time.Time) error {
	plans := service.NewPlanService(s.pool, s.Q, s.tricks)
	pyramids := service.NewPyramidService(s.pool, s.Q)
	logs := service.NewPracticeLogService(s.Q, s.pool)
	start := time.Date(day.Year(), day.Month(), day.Day(), 10, 0, 0, 0, time.Local)
	plan, err := plans.Create(ctx, owner, builtin.NewUUID(), &start, nil, nil)
	if err != nil {
		return err
	}
	item, err := plans.AddEntry(ctx, owner, plan.ID, builtin.NewUUID(), service.PlanEntry{
		Kind: dbgen.PlanItemKindTrick, TrickID: &trick, Pyramid: &service.PyramidSettings{},
	})
	if err != nil {
		return err
	}
	if _, err := plans.Start(ctx, owner, plan.ID, start); err != nil {
		return err
	}
	run := service.SavePyramidRun{
		ID: builtin.NewUUID(), SessionID: plan.ID, PlanItemID: item.ID,
		Rows: []service.PyramidRow{{Catches: 3, Reps: 10}, {Catches: 7, Reps: 7}, {Catches: 15, Reps: 5}, {Catches: 32, Reps: 3}, {Catches: 70, Reps: 1}},
	}
	// The run exists before its first log points at it.
	if _, err := pyramids.Save(ctx, owner, run); err != nil {
		return err
	}
	at := start
	for row, r := range run.Rows {
		attempts := make([]bool, r.Reps)
		for rep := range attempts {
			// A drop now and then in the longer rows; the top run makes it.
			attempts[rep] = row == 4 || (row+rep)%4 != 3
			at = at.Add(time.Minute)
			if !attempts[rep] {
				continue
			}
			catches := float64(r.Catches)
			if row == 4 {
				catches = 84
			}
			pyramidRow := int16(row)
			if _, err := logs.Create(ctx, owner, service.CreateLogParams{
				ID: builtin.NewUUID(), SessionID: plan.ID, TrickID: trick, Metric: dbgen.MetricCatches,
				Grain: dbgen.GrainObservation, Attempts: 1, SumValue: &catches, MaxValue: &catches, MinValue: &catches,
				PerformedAt: at, PyramidRunID: run.ID, PyramidRow: &pyramidRow,
			}); err != nil {
				return err
			}
		}
		run.Result = append(run.Result, service.PyramidRowResult{Attempts: attempts})
	}
	run.CompletedAt = &at
	if _, err := pyramids.Save(ctx, owner, run); err != nil {
		return err
	}
	_, err = service.NewPracticeSessionService(s.pool, s.Q).End(ctx, owner, plan.ID, at.Add(time.Minute))
	return err
}
