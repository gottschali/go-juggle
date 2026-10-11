package web

import (
	"log"
	"net/http"
	"sync"

	"github.com/danielgtaylor/huma/v2"
)

// hideServerErrorDetails replaces huma's default error constructor so that
// server-side failures don't describe themselves to the client.
//
// huma's default serialises every error passed to huma.ErrorNNN(msg, errs...)
// into the response's "errors" array. The handlers hand it the wrapped
// service error, which for a database failure carries the schema's table,
// column and constraint names plus the SQLSTATE code -- a free read on the
// internals for anyone who can provoke a 500.
//
// 4xx details are kept: those are huma's own validation messages ("expected
// string, got number" and the field that caused it), which the client needs
// in order to fix the request and which say nothing about the server.
// huma.NewError is a package-level variable, so it is replaced once per
// process: wrapping it again on a second call would chain the wrappers and
// log every error twice.
var hideErrorDetailsOnce sync.Once

func hideServerErrorDetails() {
	hideErrorDetailsOnce.Do(hideServerErrorDetailsNow)
}

func hideServerErrorDetailsNow() {
	inner := huma.NewError
	huma.NewError = func(status int, msg string, errs ...error) huma.StatusError {
		if status < http.StatusInternalServerError {
			return inner(status, msg, errs...)
		}
		for _, err := range errs {
			if err != nil {
				log.Printf("%d %s: %v", status, msg, err)
			}
		}
		return inner(status, msg)
	}
}
