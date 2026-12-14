package main

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestDatabaseURL(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://juggle@localhost:6000/juggle?sslmode=disable")
	t.Setenv("TEST_DATABASE_URL", "")
	assert.Equal(t, "postgres://juggle@localhost:6000/juggle?sslmode=disable", databaseURL(false))
	assert.Equal(t, "postgres://juggle@localhost:6000/juggle_test"+worktreeSuffix()+"?sslmode=disable",
		databaseURL(true), "the test database on the dev one's server")

	// scripts/with-postgres names both.
	t.Setenv("TEST_DATABASE_URL", "postgres://juggle@localhost:6000/juggle_test?sslmode=disable")
	assert.Equal(t, "postgres://juggle@localhost:6000/juggle_test?sslmode=disable", databaseURL(true))
	assert.Equal(t, "postgres://juggle@localhost:6000/juggle?sslmode=disable", databaseURL(false))
}
