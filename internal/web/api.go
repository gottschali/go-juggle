package web

import (
	"reflect"
	"slices"
	"strings"

	"github.com/danielgtaylor/huma/v2"
)

// schemaNamer is huma's, but names a request or response body that has no
// type name of its own after its operation id in PascalCase:
// CreatePracticeLogRequest rather than Create-practice-logRequest. Those
// names become the generated client's type names.
func schemaNamer(t reflect.Type, hint string) string {
	parts := strings.Split(hint, "-")
	for i, p := range parts {
		if p != "" {
			parts[i] = strings.ToUpper(p[:1]) + p[1:]
		}
	}
	return huma.DefaultSchemaNamer(t, strings.Join(parts, ""))
}

// output is a response that is a JSON body.
type output[T any] struct{ Body T }

func respond[T any](body T) *output[T] { return &output[T]{Body: body} }

// render makes f, which renders a row as a response body, into the
// response to a service call's results: the body, or the error's status.
//
//	var respondTag = render(toTagBody)
//	return respondTag(tags.Update(ctx, ...))
func render[T, B any](f func(T) B) func(T, error) (*output[B], error) {
	return func(v T, err error) (*output[B], error) {
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return respond(f(v)), nil
	}
}

// renderAll is render for a service call that returns a list of rows.
func renderAll[T, B any](f func(T) B) func([]T, error) (*output[[]B], error) {
	return render(func(list []T) []B { return mapAll(list, f) })
}

// done is the response to a service call that leaves nothing to send: no
// content, or the error's status.
func done(err error) (*struct{}, error) {
	if err != nil {
		return nil, serviceErrStatus(err)
	}
	return &struct{}{}, nil
}

// idPath is the input of a route that takes nothing but the id in its path.
type idPath struct {
	ID ID `path:"id"`
}

// mapAll is f applied to each of in: a list of rows as response bodies. An
// empty list stays a list, so it goes out as [] rather than null.
func mapAll[T, U any](in []T, f func(T) U) []U {
	out := make([]U, len(in))
	for i, v := range in {
		out[i] = f(v)
	}
	return out
}

// tagged is api with tag on every operation registered through it, which
// is what groups the operations on the docs page.
func tagged(api huma.API, tag string) huma.API {
	group := huma.NewGroup(api)
	group.UseSimpleModifier(func(o *huma.Operation) {
		// The group modifies an operation once to document it and once to
		// route it.
		if !slices.Contains(o.Tags, tag) {
			o.Tags = append(o.Tags, tag)
		}
	})
	return group
}

// allowNullStructPointers is an OnAddOperation hook that makes the schema of
// a field of pointer-to-struct type admit null, unless it has omitempty. A nil pointer marshals to
// null, but huma has no way to say so: it refuses `nullable:"true"` on a field
// that refers to another schema, and documents it as a plain object. The
// generated client types then promise an object the route does not always
// send, and have to be patched by hand.
func allowNullStructPointers(oapi *huma.OpenAPI, _ *huma.Operation) {
	reg := oapi.Components.Schemas
	for name, schema := range reg.Map() {
		typ := reg.TypeFromRef(schemaRefPrefix + name)
		for typ != nil && typ.Kind() == reflect.Pointer {
			typ = typ.Elem()
		}
		if typ == nil || typ.Kind() != reflect.Struct {
			continue
		}
		for prop, ps := range schema.Properties {
			field, ok := jsonField(typ, prop)
			if !ok || ps.Ref == "" || field.Type.Kind() != reflect.Pointer || field.Type.Elem().Kind() != reflect.Struct {
				continue
			}
			// A field with omitempty is left out when nil, not sent as null.
			_, opts, _ := strings.Cut(field.Tag.Get("json"), ",")
			if slices.Contains(strings.Split(opts, ","), "omitempty") || slices.Contains(strings.Split(opts, ","), "omitzero") {
				continue
			}
			schema.Properties[prop] = &huma.Schema{
				Description: ps.Description,
				AnyOf:       []*huma.Schema{{Ref: ps.Ref}, {Type: nullType}},
			}
		}
	}
}

const (
	schemaRefPrefix = "#/components/schemas/"
	// nullType is the JSON schema type of null.
	nullType = "null"
)

// jsonField is the field of struct type t that encodes as the JSON name.
func jsonField(t reflect.Type, name string) (reflect.StructField, bool) {
	for f := range t.Fields() {
		tag, _, _ := strings.Cut(f.Tag.Get("json"), ",")
		if tag == name || (tag == "" && f.Name == name) {
			return f, true
		}
		if f.Anonymous && f.Tag.Get("json") == "" {
			ft := f.Type
			if ft.Kind() == reflect.Pointer {
				ft = ft.Elem()
			}
			if ft.Kind() == reflect.Struct {
				if inner, ok := jsonField(ft, name); ok {
					return inner, true
				}
			}
		}
	}
	return reflect.StructField{}, false
}
