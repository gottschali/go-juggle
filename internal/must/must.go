// Package must unwraps (value, error) results in tests, so a call that has to
// succeed is one line instead of an assignment and a NoError check.
package must

import (
	"testing"

	"github.com/stretchr/testify/require"
)

// OK returns v, failing the test now when err is not nil. Call it with the
// two results of a function and pass the test last, because a call that
// returns two values cannot take another argument:
//
//	trick := must.OK(tricks.Create(ctx, owner, id, fields))(t)
//
// The optional msgAndArgs are testify's.
func OK[T any](v T, err error) func(testing.TB, ...any) T {
	return func(t testing.TB, msgAndArgs ...any) T {
		t.Helper()
		require.NoError(t, err, msgAndArgs...)
		return v
	}
}
