// Command mcpgen reads a filtered OpenAPI 3.1.0 specification (from
// `cmd/openapi -mcp`) and generates internal/mcp/tools_gen.go containing the
// MCP tool definitions, JSON InputSchemas, and HTTP dispatch metadata.
package main

import (
	"bytes"
	"encoding/json"
	"flag"
	"fmt"
	"go/format"
	"log"
	"maps"
	"os"
	"slices"
	"strconv"
	"strings"
)

func main() {
	specPath := flag.String("spec", "", "path to filtered OpenAPI JSON file (required)")
	outPath := flag.String("out", "internal/mcp/tools_gen.go", "output Go file path")
	flag.Parse()

	if *specPath == "" {
		log.Fatal("-spec is required")
	}

	raw, err := os.ReadFile(*specPath)
	if err != nil {
		log.Fatalf("read spec: %v", err)
	}

	tools, serverURL, err := parseTools(raw)
	if err != nil {
		log.Fatalf("parse OpenAPI spec: %v", err)
	}

	src, err := renderGo(tools, serverURL)
	if err != nil {
		log.Fatalf("render Go code: %v", err)
	}

	if err := os.WriteFile(*outPath, src, 0o644); err != nil {
		log.Fatalf("write %s: %v", *outPath, err)
	}
}

type paramSpec struct {
	Name     string
	In       string
	Required bool
	IsArray  bool
	Explode  bool
}

type toolSpec struct {
	Name        string
	Title       string
	Description string
	Method      string
	Path        string
	ReadOnly    bool
	InputSchema string
	Params      []paramSpec
}

type openAPIDoc struct {
	Servers []struct {
		URL string `json:"url"`
	} `json:"servers"`
	Paths map[string]map[string]json.RawMessage `json:"paths"`
}

type openAPIOp struct {
	OperationID string          `json:"operationId"`
	Summary     string          `json:"summary"`
	Description string          `json:"description"`
	Parameters  []openAPIParam  `json:"parameters"`
	Extensions  bool            `json:"-"`
	Raw         map[string]any  `json:"-"`
	RequestBody *openAPIReqBody `json:"requestBody"`
}

type openAPIParam struct {
	Name        string         `json:"name"`
	In          string         `json:"in"`
	Description string         `json:"description"`
	Required    bool           `json:"required"`
	Explode     *bool          `json:"explode"`
	Schema      map[string]any `json:"schema"`
}

type openAPIReqBody struct {
	Required bool `json:"required"`
	Content  map[string]struct {
		Schema map[string]any `json:"schema"`
	} `json:"content"`
}

var methodOrder = []string{"get", "post", "put", "patch", "delete"}

func parseTools(raw []byte) ([]toolSpec, string, error) {
	var doc openAPIDoc
	if err := json.Unmarshal(raw, &doc); err != nil {
		return nil, "", err
	}

	serverURL := "https://juggle.ch/api/v1"
	if len(doc.Servers) > 0 && doc.Servers[0].URL != "" {
		serverURL = strings.TrimRight(doc.Servers[0].URL, "/")
	}

	var tools []toolSpec
	paths := slices.Sorted(maps.Keys(doc.Paths))
	for _, path := range paths {
		pathItem := doc.Paths[path]
		for _, method := range methodOrder {
			opRaw, ok := pathItem[method]
			if !ok {
				continue
			}
			var rawMap map[string]any
			if err := json.Unmarshal(opRaw, &rawMap); err != nil {
				return nil, "", fmt.Errorf("%s %s: %w", method, path, err)
			}
			if rawMap["x-mcp"] != true {
				continue
			}
			var op openAPIOp
			if err := json.Unmarshal(opRaw, &op); err != nil {
				return nil, "", fmt.Errorf("%s %s: %w", method, path, err)
			}
			if op.OperationID == "" {
				return nil, "", fmt.Errorf("%s %s: missing operationId", method, path)
			}

			tool, err := buildToolSpec(strings.ToUpper(method), path, op)
			if err != nil {
				return nil, "", fmt.Errorf("%s %s: %w", method, path, err)
			}
			tools = append(tools, tool)
		}
	}

	slices.SortFunc(tools, func(a, b toolSpec) int {
		return strings.Compare(a.Name, b.Name)
	})
	return tools, serverURL, nil
}

func buildToolSpec(method, path string, op openAPIOp) (toolSpec, error) {
	props := map[string]any{}
	var required []string
	var params []paramSpec

	for _, p := range op.Parameters {
		if p.In != "path" && p.In != "query" {
			continue
		}
		propSchema := normalizeSchema(p.Schema)
		if p.Description != "" {
			if _, ok := propSchema["description"]; !ok {
				propSchema["description"] = p.Description
			}
		}
		props[p.Name] = propSchema
		if p.Required {
			required = append(required, p.Name)
		}
		explode := true
		if p.Explode != nil {
			explode = *p.Explode
		}
		isArray := propSchema["type"] == "array"
		params = append(params, paramSpec{
			Name:     p.Name,
			In:       p.In,
			Required: p.Required,
			IsArray:  isArray,
			Explode:  explode,
		})
	}

	inputSchema := map[string]any{
		"type":                 "object",
		"properties":           props,
		"additionalProperties": false,
	}
	if len(required) > 0 {
		inputSchema["required"] = required
	}

	schemaBytes, err := json.Marshal(inputSchema)
	if err != nil {
		return toolSpec{}, err
	}

	desc := strings.TrimSpace(op.Description)
	if desc == "" {
		desc = strings.TrimSpace(op.Summary)
	}

	return toolSpec{
		Name:        strings.ReplaceAll(op.OperationID, "-", "_"),
		Title:       strings.TrimSpace(op.Summary),
		Description: desc,
		Method:      method,
		Path:        path,
		ReadOnly:    method == "GET",
		InputSchema: string(schemaBytes),
		Params:      params,
	}, nil
}

// normalizeSchema converts Huma's OpenAPI 3.1 schema quirks (such as
// ["array", "null"]) into clean JSON Schema types expected by MCP hosts.
func normalizeSchema(in map[string]any) map[string]any {
	out := maps.Clone(in)
	if out == nil {
		return map[string]any{"type": "string"}
	}
	if types, ok := out["type"].([]any); ok {
		var nonNull []string
		for _, t := range types {
			if s, ok := t.(string); ok && s != "null" {
				nonNull = append(nonNull, s)
			}
		}
		if len(nonNull) == 1 {
			out["type"] = nonNull[0]
		}
	}
	return out
}

func renderGo(tools []toolSpec, serverURL string) ([]byte, error) {
	var b bytes.Buffer
	b.WriteString("// Code generated by cmd/mcpgen; DO NOT EDIT.\n\n")
	b.WriteString("package mcp\n\n")
	b.WriteString("import \"encoding/json\"\n\n")
	fmt.Fprintf(&b, "const defaultAPIBaseURL = %s\n\n", strconv.Quote(serverURL))
	b.WriteString("var generatedTools = []toolSpec{\n")
	for _, t := range tools {
		b.WriteString("\t{\n")
		fmt.Fprintf(&b, "\t\tName:        %s,\n", strconv.Quote(t.Name))
		fmt.Fprintf(&b, "\t\tTitle:       %s,\n", strconv.Quote(t.Title))
		fmt.Fprintf(&b, "\t\tDescription: %s,\n", strconv.Quote(t.Description))
		fmt.Fprintf(&b, "\t\tMethod:      %s,\n", strconv.Quote(t.Method))
		fmt.Fprintf(&b, "\t\tPath:        %s,\n", strconv.Quote(t.Path))
		fmt.Fprintf(&b, "\t\tReadOnly:    %t,\n", t.ReadOnly)
		fmt.Fprintf(&b, "\t\tInputSchema: json.RawMessage(%s),\n", strconv.Quote(t.InputSchema))
		if len(t.Params) > 0 {
			b.WriteString("\t\tParams: []paramSpec{\n")
			for _, p := range t.Params {
				fmt.Fprintf(&b, "\t\t\t{Name: %s, In: %s, Required: %t, IsArray: %t, Explode: %t},\n",
					strconv.Quote(p.Name), strconv.Quote(p.In), p.Required, p.IsArray, p.Explode)
			}
			b.WriteString("\t\t},\n")
		}
		b.WriteString("\t},\n")
	}
	b.WriteString("}\n")

	formatted, err := format.Source(b.Bytes())
	if err != nil {
		return nil, fmt.Errorf("gofmt: %w\n%s", err, b.String())
	}
	return formatted, nil
}
