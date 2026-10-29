package service

import (
	"context"
	"errors"
	"testing"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5/pgtype"
)

// TestConstraintErrors checks that a write the database refuses for a row
// already there comes back as the service's own error, not Postgres's.
func TestConstraintErrors(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	tags := NewTagService(q)
	templates := NewTemplateService(pool, q, tricks)
	ctx := context.Background()
	owner := createTestUser(t, q)

	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("cascade"))
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}
	other, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("mills mess"))
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}

	t.Run("trick name", func(t *testing.T) {
		if _, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("cascade")); !errors.Is(err, ErrTrickNameTaken) {
			t.Errorf("Create = %v, want ErrTrickNameTaken", err)
		}
		if _, err := tricks.Rename(ctx, owner.ID, other.ID, "cascade"); !errors.Is(err, ErrTrickNameTaken) {
			t.Errorf("Rename = %v, want ErrTrickNameTaken", err)
		}
	})

	t.Run("unnamed trick's siteswap", func(t *testing.T) {
		if _, err := tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Siteswap: "441"}); err != nil {
			t.Fatalf("create: %v", err)
		}
		if _, err := tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Siteswap: "441"}); !errors.Is(err, ErrTrickSiteswapTaken) {
			t.Errorf("Create = %v, want ErrTrickSiteswapTaken", err)
		}
	})

	t.Run("link", func(t *testing.T) {
		const url = "https://example.com/cascade"
		if _, err := tricks.AddLink(ctx, owner.ID, trick.ID, newTestUUID(t), dbgen.LinkKindMedia, url, nil); err != nil {
			t.Fatalf("add link: %v", err)
		}
		if _, err := tricks.AddLink(ctx, owner.ID, trick.ID, newTestUUID(t), dbgen.LinkKindMedia, url, nil); !errors.Is(err, ErrLinkExists) {
			t.Errorf("AddLink = %v, want ErrLinkExists", err)
		}
	})

	t.Run("reference", func(t *testing.T) {
		if _, err := tricks.AddReference(ctx, owner.ID, other.ID, newTestUUID(t), trick.ID, dbgen.RefKindPrerequisite); err != nil {
			t.Fatalf("add reference: %v", err)
		}
		if _, err := tricks.AddReference(ctx, owner.ID, other.ID, newTestUUID(t), trick.ID, dbgen.RefKindPrerequisite); !errors.Is(err, ErrReferenceExists) {
			t.Errorf("AddReference = %v, want ErrReferenceExists", err)
		}
		if _, err := tricks.AddReference(ctx, owner.ID, trick.ID, newTestUUID(t), trick.ID, dbgen.RefKindRelated); !errors.Is(err, ErrSelfReference) {
			t.Errorf("AddReference to itself = %v, want ErrSelfReference", err)
		}
	})

	t.Run("tag name", func(t *testing.T) {
		if _, err := tags.Create(ctx, owner.ID, newTestUUID(t), "warmup", nil); err != nil {
			t.Fatalf("create tag: %v", err)
		}
		if _, err := tags.Create(ctx, owner.ID, newTestUUID(t), "warmup", nil); !errors.Is(err, ErrTagNameTaken) {
			t.Errorf("Create = %v, want ErrTagNameTaken", err)
		}
	})

	t.Run("template name", func(t *testing.T) {
		if _, err := templates.Create(ctx, owner.ID, newTestUUID(t), TemplateFields{Name: "morning"}); err != nil {
			t.Fatalf("create template: %v", err)
		}
		if _, err := templates.Create(ctx, owner.ID, newTestUUID(t), TemplateFields{Name: "morning"}); !errors.Is(err, ErrTemplateNameTaken) {
			t.Errorf("Create = %v, want ErrTemplateNameTaken", err)
		}
	})
}

// TestPracticeLogErrors checks the errors a log is refused with: its values
// not fitting together, or a session that cannot take it beside the logs
// it holds.
func TestPracticeLogErrors(t *testing.T) {
	q, pool := newTestDB(t)
	sessions := NewPracticeSessionService(pool, q)
	logs := NewPracticeLogService(q)
	tricks := NewTrickService(q, pool)
	ctx := context.Background()
	owner := createTestUser(t, q)

	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("cascade"))
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}
	session, err := sessions.Create(ctx, owner.ID, newTestUUID(t), time.Now().Add(-time.Hour), nil, nil)
	if err != nil {
		t.Fatalf("create session: %v", err)
	}
	value, seconds := 40.0, 30.0
	observation := CreateLogParams{
		SessionID: session.ID, TrickID: trick.ID,
		Metric: dbgen.MetricCatches, Grain: dbgen.GrainObservation, Attempts: 1,
		SumValue: &value, MaxValue: &value, MinValue: &value, PerformedAt: time.Now(),
	}
	withID := func(p CreateLogParams) CreateLogParams {
		p.ID = newTestUUID(t)
		return p
	}

	run, err := logs.Create(ctx, owner.ID, withID(observation))
	if err != nil {
		t.Fatalf("create observation: %v", err)
	}

	t.Run("observation of several attempts", func(t *testing.T) {
		p := withID(observation)
		p.Attempts = 3
		if _, err := logs.Create(ctx, owner.ID, p); !errors.Is(err, ErrInvalidLog) {
			t.Errorf("Create = %v, want ErrInvalidLog", err)
		}
		update := UpdateLogParams{Attempts: 3, SumValue: &value, MaxValue: &value, MinValue: &value, PerformedAt: time.Now()}
		if _, err := logs.Update(ctx, owner.ID, run.ID, update); !errors.Is(err, ErrInvalidLog) {
			t.Errorf("Update = %v, want ErrInvalidLog", err)
		}
	})

	t.Run("time on a duration log", func(t *testing.T) {
		p := withID(observation)
		p.Metric, p.DurationSeconds = dbgen.MetricDuration, &seconds
		if _, err := logs.Create(ctx, owner.ID, p); !errors.Is(err, ErrInvalidLog) {
			t.Errorf("Create = %v, want ErrInvalidLog", err)
		}
	})

	t.Run("summary beside the session's runs", func(t *testing.T) {
		p := withID(observation)
		p.Grain, p.Attempts = dbgen.GrainSummary, 5
		if _, err := logs.Create(ctx, owner.ID, p); !errors.Is(err, ErrLogConflict) {
			t.Errorf("Create = %v, want ErrLogConflict", err)
		}
	})

	t.Run("attaching a summary beside the session's runs", func(t *testing.T) {
		p := withID(observation)
		p.SessionID = pgtype.UUID{}
		p.Grain, p.Attempts = dbgen.GrainSummary, 5
		summary, err := logs.Create(ctx, owner.ID, p)
		if err != nil {
			t.Fatalf("create sessionless summary: %v", err)
		}
		if _, err := sessions.AttachLogs(ctx, owner.ID, session.ID, []pgtype.UUID{summary.ID}); !errors.Is(err, ErrLogConflict) {
			t.Errorf("AttachLogs = %v, want ErrLogConflict", err)
		}
	})
}
