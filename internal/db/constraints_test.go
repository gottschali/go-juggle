package db

import (
	"context"
	"crypto/rand"
	"database/sql"
	"errors"
	"fmt"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
	_ "github.com/jackc/pgx/v5/stdlib"
)

// Postgres error codes (SQLSTATE) exercised below.
const (
	uniqueViolation = "23505"
	checkViolation  = "23514"
	// raisedException is what a plain `RAISE EXCEPTION` (no explicit
	// SQLSTATE) surfaces as -- the practice_log_guard trigger's errors.
	raisedException = "P0001"
	// invalidTextRepresentation is what an unknown enum value surfaces as.
	invalidTextRepresentation = "22P02"
)

func openTestDB(t *testing.T) *sql.DB {
	t.Helper()
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL not set; run against `make db-up` to exercise this test")
	}
	sqlDB, err := sql.Open("pgx", dsn)
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	t.Cleanup(func() {
		if err := sqlDB.Close(); err != nil {
			t.Errorf("close: %v", err)
		}
	})
	if err := Migrate(context.Background(), sqlDB); err != nil {
		t.Fatalf("Migrate: %v", err)
	}
	return sqlDB
}

// newUUID generates a random v4 UUID string. Tests don't care about
// UUIDv7's ordering property, just a valid, unique uuid column value.
func newUUID(t *testing.T) string {
	t.Helper()
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil {
		t.Fatalf("rand: %v", err)
	}
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:16])
}

func wantPgErrorCode(t *testing.T, err error, code string) {
	t.Helper()
	if err == nil {
		t.Fatalf("expected a Postgres error with code %s, got nil", code)
	}
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) {
		t.Fatalf("expected a *pgconn.PgError, got %T: %v", err, err)
	}
	if pgErr.Code != code {
		t.Fatalf("expected Postgres error code %s, got %s (%v)", code, pgErr.Code, err)
	}
}

func createTestUser(t *testing.T, db *sql.DB) string {
	t.Helper()
	id := newUUID(t)
	// The username is the UUID's random tail: 'u' and 17 of its hex digits.
	username := "u" + strings.ReplaceAll(id, "-", "")[15:]
	if _, err := db.Exec(`INSERT INTO users (id, email, username) VALUES ($1, $2, $3)`, id, id+"@example.test", username); err != nil {
		t.Fatalf("create user: %v", err)
	}
	return id
}

func createTestTrick(t *testing.T, db *sql.DB, owner, name string) string {
	t.Helper()
	id, now := newUUID(t), time.Now()
	_, err := db.Exec(`
		INSERT INTO tricks (id, owner_id, name, created_at, created_by, updated_at, updated_by)
		VALUES ($1, $2, $3, $4, $2, $4, $2)`, id, owner, name, now)
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}
	return id
}

func createTestSiteswap(t *testing.T, db *sql.DB) string {
	t.Helper()
	id := newUUID(t)
	_, err := db.Exec(`
		INSERT INTO siteswaps (id, notation, num_props, period, max_throw, is_excited, is_prime, is_multiplex, is_sync)
		VALUES ($1, $2, 3, 1, 5, false, true, false, false)`, id, "531-"+id)
	if err != nil {
		t.Fatalf("create siteswap: %v", err)
	}
	return id
}

func createTestPracticeSession(t *testing.T, db *sql.DB, owner string) string {
	t.Helper()
	id, now := newUUID(t), time.Now()
	_, err := db.Exec(`
		INSERT INTO practice_session (id, user_id, started_at, created_at, created_by, updated_at, updated_by)
		VALUES ($1, $2, $3, $3, $2, $3, $2)`, id, owner, now)
	if err != nil {
		t.Fatalf("create practice session: %v", err)
	}
	return id
}

func createTestTrickList(t *testing.T, db *sql.DB, owner string) string {
	t.Helper()
	id, now := newUUID(t), time.Now()
	_, err := db.Exec(`
		INSERT INTO trick_lists (id, user_id, name, created_at, created_by, updated_at, updated_by)
		VALUES ($1, $2, $3, $4, $2, $4, $2)`, id, owner, "list-"+id, now)
	if err != nil {
		t.Fatalf("create trick list: %v", err)
	}
	return id
}

func TestTrickConstraints(t *testing.T) {
	db := openTestDB(t)
	owner := createTestUser(t, db)

	t.Run("duplicate live name rejected", func(t *testing.T) {
		name := "cascade-" + newUUID(t)
		createTestTrick(t, db, owner, name)
		_, err := db.Exec(`
			INSERT INTO tricks (id, owner_id, name, created_at, created_by, updated_at, updated_by)
			VALUES ($1, $2, $3, $4, $2, $4, $2)`, newUUID(t), owner, name, time.Now())
		wantPgErrorCode(t, err, uniqueViolation)
	})

	t.Run("name and siteswap_id both null rejected", func(t *testing.T) {
		now := time.Now()
		var noName, noSiteswap *string
		_, err := db.Exec(`
			INSERT INTO tricks (id, owner_id, name, siteswap_id, created_at, created_by, updated_at, updated_by)
			VALUES ($1, $2, $3, $4, $5, $2, $5, $2)`, newUUID(t), owner, noName, noSiteswap, now)
		wantPgErrorCode(t, err, checkViolation)
	})

	t.Run("two nameless tricks on the same siteswap rejected", func(t *testing.T) {
		siteswap := createTestSiteswap(t, db)
		now := time.Now()
		insert := `
			INSERT INTO tricks (id, owner_id, name, siteswap_id, created_at, created_by, updated_at, updated_by)
			VALUES ($1, $2, NULL, $3, $4, $2, $4, $2)`
		if _, err := db.Exec(insert, newUUID(t), owner, siteswap, now); err != nil {
			t.Fatalf("create first nameless trick: %v", err)
		}
		_, err := db.Exec(insert, newUUID(t), owner, siteswap, now)
		wantPgErrorCode(t, err, uniqueViolation)
	})

	t.Run("same name for a different owner allowed", func(t *testing.T) {
		name := "shared-" + newUUID(t)
		createTestTrick(t, db, owner, name)
		createTestTrick(t, db, createTestUser(t, db), name)
	})

	t.Run("difficulty outside 1-10 rejected", func(t *testing.T) {
		_, err := db.Exec(`
			INSERT INTO tricks (id, owner_id, name, difficulty, created_at, created_by, updated_at, updated_by)
			VALUES ($1, $2, $3, 11, $4, $2, $4, $2)`, newUUID(t), owner, "hard-"+newUUID(t), time.Now())
		wantPgErrorCode(t, err, checkViolation)
	})

	t.Run("deleted_at without deleted_by rejected", func(t *testing.T) {
		now := time.Now()
		_, err := db.Exec(`
			INSERT INTO tricks (id, owner_id, name, created_at, created_by, updated_at, updated_by, deleted_at)
			VALUES ($1, $2, $3, $4, $2, $4, $2, $4)`, newUUID(t), owner, "solo-"+newUUID(t), now)
		wantPgErrorCode(t, err, checkViolation)
	})

	t.Run("deleted_by without deleted_at rejected", func(t *testing.T) {
		now := time.Now()
		_, err := db.Exec(`
			INSERT INTO tricks (id, owner_id, name, created_at, created_by, updated_at, updated_by, deleted_by)
			VALUES ($1, $2, $3, $4, $2, $4, $2, $2)`, newUUID(t), owner, "solo2-"+newUUID(t), now)
		wantPgErrorCode(t, err, checkViolation)
	})
}

func TestTrickListItemConstraints(t *testing.T) {
	db := openTestDB(t)
	owner := createTestUser(t, db)
	list := createTestTrickList(t, db, owner)
	trickA := createTestTrick(t, db, owner, "a-"+newUUID(t))
	trickB := createTestTrick(t, db, owner, "b-"+newUUID(t))

	insertItem := `
		INSERT INTO trick_list_items (trick_list_id, trick_id, position, created_at, created_by, updated_at, updated_by)
		VALUES ($1, $2, $3, $4, $5, $4, $5)`

	t.Run("duplicate (list, trick) rejected", func(t *testing.T) {
		now := time.Now()
		if _, err := db.Exec(insertItem, list, trickA, "m", now, owner); err != nil {
			t.Fatalf("create item: %v", err)
		}
		_, err := db.Exec(insertItem, list, trickA, "n", now, owner)
		wantPgErrorCode(t, err, uniqueViolation)
	})

	t.Run("duplicate (list, position) among live items rejected", func(t *testing.T) {
		now := time.Now()
		if _, err := db.Exec(insertItem, list, trickB, "shared-pos", now, owner); err != nil {
			t.Fatalf("create item: %v", err)
		}
		trickC := createTestTrick(t, db, owner, "c-"+newUUID(t))
		_, err := db.Exec(insertItem, list, trickC, "shared-pos", now, owner)
		wantPgErrorCode(t, err, uniqueViolation)
	})
}

func TestTagConstraints(t *testing.T) {
	db := openTestDB(t)
	owner := createTestUser(t, db)

	insertTag := `
		INSERT INTO tags (id, owner_id, name, is_fixed, created_at, created_by, updated_at, updated_by)
		VALUES ($1, $2, $3, $4, $5, $2, $5, $2)`

	t.Run("duplicate (owner, name) among live tags rejected", func(t *testing.T) {
		name := "warmup-" + newUUID(t)
		now := time.Now()
		if _, err := db.Exec(insertTag, newUUID(t), owner, name, false, now); err != nil {
			t.Fatalf("create tag: %v", err)
		}
		_, err := db.Exec(insertTag, newUUID(t), owner, name, false, now)
		wantPgErrorCode(t, err, uniqueViolation)
	})

	t.Run("fixed tag with non-null owner rejected", func(t *testing.T) {
		now := time.Now()
		_, err := db.Exec(insertTag, newUUID(t), owner, "fixed-"+newUUID(t), true, now)
		wantPgErrorCode(t, err, checkViolation)
	})

	t.Run("re-tagging after untagging succeeds", func(t *testing.T) {
		// Proves the upsert actually works at runtime, not just that it
		// compiles: a hard-deleted trick_tags row must not permanently
		// block re-adding the same tag.
		trick := createTestTrick(t, db, owner, "tagtarget-"+newUUID(t))
		tag := newUUID(t)
		now := time.Now()
		if _, err := db.Exec(insertTag, tag, owner, "fav-"+newUUID(t), false, now); err != nil {
			t.Fatalf("create tag: %v", err)
		}

		addTag := `
			INSERT INTO trick_tags (trick_id, tag_id, tagged_by, created_at)
			VALUES ($1, $2, $3, $4)
			ON CONFLICT (trick_id, tag_id, tagged_by) DO UPDATE
				SET created_at = EXCLUDED.created_at`
		if _, err := db.Exec(addTag, trick, tag, owner, now); err != nil {
			t.Fatalf("first tag assignment: %v", err)
		}

		removeTag := `DELETE FROM trick_tags WHERE trick_id = $1 AND tag_id = $2 AND tagged_by = $3`
		if _, err := db.Exec(removeTag, trick, tag, owner); err != nil {
			t.Fatalf("remove tag assignment: %v", err)
		}

		if _, err := db.Exec(addTag, trick, tag, owner, now); err != nil {
			t.Fatalf("re-tag after untag should succeed, got: %v", err)
		}
	})
}

func TestTrickReferenceConstraints(t *testing.T) {
	db := openTestDB(t)
	owner := createTestUser(t, db)
	trickA := createTestTrick(t, db, owner, "ref-a-"+newUUID(t))
	trickB := createTestTrick(t, db, owner, "ref-b-"+newUUID(t))

	insertRef := `
		INSERT INTO trick_references (id, from_trick_id, to_trick_id, kind, created_at, created_by)
		VALUES ($1, $2, $3, $4, $5, $6)`

	t.Run("self-reference rejected", func(t *testing.T) {
		_, err := db.Exec(insertRef, newUUID(t), trickA, trickA, "variation", time.Now(), owner)
		wantPgErrorCode(t, err, checkViolation)
	})

	t.Run("duplicate (from, to, kind) among live references rejected", func(t *testing.T) {
		now := time.Now()
		if _, err := db.Exec(insertRef, newUUID(t), trickA, trickB, "prerequisite", now, owner); err != nil {
			t.Fatalf("create reference: %v", err)
		}
		_, err := db.Exec(insertRef, newUUID(t), trickA, trickB, "prerequisite", now, owner)
		wantPgErrorCode(t, err, uniqueViolation)
	})
}

func TestPracticeLogConstraints(t *testing.T) {
	db := openTestDB(t)
	owner := createTestUser(t, db)
	trick := createTestTrick(t, db, owner, "log-target-"+newUUID(t))

	// id, user_id, session_id, trick_id, metric, grain, attempts, sum_value,
	// max_value, min_value, performed_at (reused for created_at/
	// updated_at), owner reused for created_by/updated_by.
	insertLog := `
		INSERT INTO practice_log (id, user_id, session_id, trick_id, metric, grain, attempts, sum_value, max_value, min_value, performed_at, created_at, created_by, updated_at, updated_by)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11, $2, $11, $2)`

	t.Run("attempts less than 1 rejected", func(t *testing.T) {
		_, err := db.Exec(insertLog, newUUID(t), owner, nil, trick, "catches", "observation", 0, nil, 40.0, nil, time.Now())
		wantPgErrorCode(t, err, checkViolation)
	})

	t.Run("observation with attempts != 1 rejected", func(t *testing.T) {
		_, err := db.Exec(insertLog, newUUID(t), owner, nil, trick, "catches", "observation", 3, 100.0, 40.0, 20.0, time.Now())
		wantPgErrorCode(t, err, checkViolation)
	})

	t.Run("removed qualify metric rejected", func(t *testing.T) {
		_, err := db.Exec(insertLog, newUUID(t), owner, nil, trick, "qualify", "observation", 1, nil, nil, nil, time.Now())
		wantPgErrorCode(t, err, invalidTextRepresentation)
	})

	t.Run("summary then observation for the same key rejected", func(t *testing.T) {
		session := createTestPracticeSession(t, db, owner)
		if _, err := db.Exec(insertLog, newUUID(t), owner, session, trick, "catches", "summary", 10, 500.0, 80.0, 20.0, time.Now()); err != nil {
			t.Fatalf("create summary: %v", err)
		}
		_, err := db.Exec(insertLog, newUUID(t), owner, session, trick, "catches", "observation", 1, 40.0, 40.0, 40.0, time.Now())
		wantPgErrorCode(t, err, raisedException)
	})

	t.Run("observation then summary for the same key rejected", func(t *testing.T) {
		session := createTestPracticeSession(t, db, owner)
		if _, err := db.Exec(insertLog, newUUID(t), owner, session, trick, "duration", "observation", 1, 30.0, 30.0, 30.0, time.Now()); err != nil {
			t.Fatalf("create observation: %v", err)
		}
		_, err := db.Exec(insertLog, newUUID(t), owner, session, trick, "duration", "summary", 5, 200.0, 60.0, 20.0, time.Now())
		wantPgErrorCode(t, err, raisedException)
	})

	t.Run("two observations for the same key succeed", func(t *testing.T) {
		session := createTestPracticeSession(t, db, owner)
		if _, err := db.Exec(insertLog, newUUID(t), owner, session, trick, "catches", "observation", 1, 40.0, 40.0, 40.0, time.Now()); err != nil {
			t.Fatalf("first observation: %v", err)
		}
		if _, err := db.Exec(insertLog, newUUID(t), owner, session, trick, "catches", "observation", 1, 55.0, 55.0, 55.0, time.Now()); err != nil {
			t.Fatalf("second observation should succeed, got: %v", err)
		}
	})

	t.Run("log user_id mismatched with session owner rejected", func(t *testing.T) {
		other := createTestUser(t, db)
		session := createTestPracticeSession(t, db, owner)
		_, err := db.Exec(insertLog, newUUID(t), other, session, trick, "catches", "observation", 1, 40.0, 40.0, 40.0, time.Now())
		wantPgErrorCode(t, err, raisedException)
	})
}

func TestGoalConstraints(t *testing.T) {
	db := openTestDB(t)
	owner := createTestUser(t, db)
	trick := createTestTrick(t, db, owner, "goal-target-"+newUUID(t))

	insertGoal := `
		INSERT INTO goal (id, user_id, trick_id, metric, stat, comparator, target, created_at, created_by, updated_at, updated_by)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $2, $8, $2)`

	t.Run("removed consistency stat rejected", func(t *testing.T) {
		_, err := db.Exec(insertGoal, newUUID(t), owner, trick, "catches", "consistency", "gte", 0.9, time.Now())
		wantPgErrorCode(t, err, invalidTextRepresentation)
	})

	t.Run("valid goal succeeds", func(t *testing.T) {
		_, err := db.Exec(insertGoal, newUUID(t), owner, trick, "catches", "best", "gte", 100, time.Now())
		if err != nil {
			t.Fatalf("expected valid goal to succeed, got: %v", err)
		}
	})
}

func TestTrickLinkConstraints(t *testing.T) {
	db := openTestDB(t)
	owner := createTestUser(t, db)
	trick := createTestTrick(t, db, owner, "linked-"+newUUID(t))

	insertLink := `
		INSERT INTO trick_links (id, trick_id, kind, url, created_at, created_by)
		VALUES ($1, $2, $3, $4, $5, $6)`

	t.Run("non-http url rejected", func(t *testing.T) {
		_, err := db.Exec(insertLink, newUUID(t), trick, "source", "javascript:alert(1)", time.Now(), owner)
		wantPgErrorCode(t, err, checkViolation)
	})

	t.Run("duplicate (trick, kind, url) rejected", func(t *testing.T) {
		url := "https://example.com/" + newUUID(t)
		if _, err := db.Exec(insertLink, newUUID(t), trick, "media", url, time.Now(), owner); err != nil {
			t.Fatalf("create link: %v", err)
		}
		_, err := db.Exec(insertLink, newUUID(t), trick, "media", url, time.Now(), owner)
		wantPgErrorCode(t, err, uniqueViolation)
	})
}

func TestTrickNoteConstraints(t *testing.T) {
	db := openTestDB(t)
	owner := createTestUser(t, db)
	trick := createTestTrick(t, db, owner, "noted-"+newUUID(t))

	_, err := db.Exec(`
		INSERT INTO trick_notes (user_id, trick_id, difficulty, created_at, updated_at)
		VALUES ($1, $2, 0, $3, $3)`, owner, trick, time.Now())
	wantPgErrorCode(t, err, checkViolation)
}

func TestPracticeSessionTimeConstraints(t *testing.T) {
	db := openTestDB(t)
	owner := createTestUser(t, db)
	session := createTestPracticeSession(t, db, owner)
	setTimes := func(start, end time.Time) error {
		_, err := db.Exec(`UPDATE practice_session SET started_at = $2, ended_at = $3 WHERE id = $1`, session, start, end)
		return err
	}
	now := time.Now()

	if err := setTimes(now.Add(-2*time.Hour), now.Add(-time.Hour)); err != nil {
		t.Fatalf("a valid hour-long session: %v", err)
	}
	t.Run("ends before it starts", func(t *testing.T) {
		wantPgErrorCode(t, setTimes(now.Add(-time.Hour), now.Add(-2*time.Hour)), checkViolation)
	})
	t.Run("longer than a day", func(t *testing.T) {
		wantPgErrorCode(t, setTimes(now.Add(-26*time.Hour), now.Add(-time.Hour)), checkViolation)
	})
	t.Run("ends in the future", func(t *testing.T) {
		wantPgErrorCode(t, setTimes(now.Add(-time.Hour), now.Add(time.Hour)), checkViolation)
	})
	t.Run("starts in the future", func(t *testing.T) {
		_, err := db.Exec(`UPDATE practice_session SET started_at = $2, ended_at = NULL WHERE id = $1`, session, now.Add(time.Hour))
		wantPgErrorCode(t, err, checkViolation)
	})
}
