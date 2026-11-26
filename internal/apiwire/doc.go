// Package apiwire holds the request and response bodies of the API, and
// the wire types they are made of (ID, NewID, Time): the server
// (internal/web) answers with them and the API's Go clients (the CLI) send
// and read them, so the shapes are written once.
//
// Each body is named after its schema in the OpenAPI spec, which huma
// takes from the Go type's name: the web app's generated types refer to
// those names, so renaming one is an API change.
//
// It imports neither the database nor the server, so a client takes in
// no more than it needs.
package apiwire
