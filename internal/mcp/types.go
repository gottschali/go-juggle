package mcp

import "encoding/json"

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
	InputSchema json.RawMessage
	Params      []paramSpec
}
