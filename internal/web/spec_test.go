package web

import (
	"net/http"
	"reflect"
	"slices"
	"sort"
	"strings"
	"testing"

	"github.com/danielgtaylor/huma/v2"
	"github.com/stretchr/testify/assert"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
)

// TestResponseSchemasAllowTheNullsTheyCanSend checks the OpenAPI document
// does not promise a value its routes can send as null. The frontend types
// are generated from the document, so a promise it breaks is one the client
// has to patch over by hand, and nothing says where: huma gives a field of a
// pointer-to-struct type no null in its schema, though `null` is what it
// marshals to when the pointer is nil.
//
// A field tagged nullable:"false" is exempt: the route has promised to send
// it non-nil (an empty slice, not a nil one).
//
// It reads the Go type behind every schema a response can reach, so it
// covers a route whatever its fake services return.
func TestResponseSchemasAllowTheNullsTheyCanSend(t *testing.T) {
	api := newAPI(http.NewServeMux(), Deps{Queries: dbgen.New(nil)})
	reg := api.OpenAPI().Components.Schemas

	var lies []string
	seen := map[string]bool{}
	var visit func(s *huma.Schema)
	visitRef := func(ref string) {
		if seen[ref] {
			return
		}
		seen[ref] = true
		schema, typ := reg.SchemaFromRef(ref), reg.TypeFromRef(ref)
		if schema == nil {
			return
		}
		visit(schema)
		for typ != nil && typ.Kind() == reflect.Pointer {
			typ = typ.Elem()
		}
		if typ == nil || typ.Kind() != reflect.Struct {
			return
		}
		for name, prop := range schema.Properties {
			if !slices.Contains(schema.Required, name) || admitsNull(prop) {
				continue
			}
			if field, ok := jsonField(typ, name); ok && canMarshalToNull(field.Type) && field.Tag.Get("nullable") != "false" {
				lies = append(lies, strings.TrimPrefix(ref, schemaRefPrefix)+"."+name+" ("+field.Type.String()+")")
			}
		}
	}
	visit = func(s *huma.Schema) {
		if s == nil {
			return
		}
		if s.Ref != "" {
			visitRef(s.Ref)
		}
		for _, p := range s.Properties {
			visit(p)
		}
		visit(s.Items)
		if ap, ok := s.AdditionalProperties.(*huma.Schema); ok {
			visit(ap)
		}
		for _, group := range [][]*huma.Schema{s.AllOf, s.AnyOf, s.OneOf} {
			for _, sub := range group {
				visit(sub)
			}
		}
	}

	for _, item := range api.OpenAPI().Paths {
		for _, op := range []*huma.Operation{item.Get, item.Put, item.Post, item.Delete, item.Patch} {
			if op == nil {
				continue
			}
			for _, response := range op.Responses {
				for _, media := range response.Content {
					visit(media.Schema)
				}
			}
		}
	}

	sort.Strings(lies)
	assert.Empty(t, lies, "required in the spec, but the Go type can send null: give the field `nullable:\"true\"` (or `omitempty` if absent is right)")
}

// admitsNull is whether a property's schema allows null.
func admitsNull(s *huma.Schema) bool {
	if s.Nullable || s.Type == nullType {
		return true
	}
	return slices.ContainsFunc(append(slices.Clone(s.AnyOf), s.OneOf...), admitsNull)
}

// canMarshalToNull is whether a value of the type can be encoded as JSON
// null: the zero value of a pointer, map, slice or interface.
func canMarshalToNull(t reflect.Type) bool {
	switch t.Kind() {
	case reflect.Pointer, reflect.Map, reflect.Slice, reflect.Interface:
		return true
	default:
		return false
	}
}
