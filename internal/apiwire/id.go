package apiwire

import (
	"encoding/json"
	"fmt"

	"github.com/danielgtaylor/huma/v2"
	"github.com/jackc/pgx/v5/pgtype"
)

// ID is a uuid on the wire: a path or query parameter, a request field, or
// a response field. huma documents it as a uuid string and checks the
// format; UnmarshalText parses it, which huma calls for parameters and
// encoding/json for bodies, so a handler gets the pgtype.UUID the
// generated queries take with nothing left to parse. A malformed one is
// huma's own 422, naming the field (path.id, body.trickId).
//
// The zero ID is "none": an optional parameter or field left out, or a
// nullable column with nothing in it, which MarshalJSON writes as null.
// A response field that can be none says so with a nullable:"true" tag.
type ID pgtype.UUID

// UUID is the id as the queries take it.
func (id ID) UUID() pgtype.UUID { return pgtype.UUID(id) }

// UnmarshalText parses a uuid, in any of the forms pgtype reads.
func (id *ID) UnmarshalText(text []byte) error {
	var u pgtype.UUID
	if err := u.Scan(string(text)); err != nil {
		return fmt.Errorf("invalid id %q: %w", text, err)
	}
	*id = ID(u)
	return nil
}

// String is the uuid's canonical form, or "" for none.
func (id ID) String() string {
	if !id.Valid {
		return ""
	}
	return pgtype.UUID(id).String()
}

// MarshalText is the uuid's canonical form, or nothing for none.
func (id ID) MarshalText() ([]byte, error) {
	if !id.Valid {
		return nil, nil
	}
	return []byte(pgtype.UUID(id).String()), nil
}

// MarshalJSON is the uuid as a JSON string, or null for none.
func (id ID) MarshalJSON() ([]byte, error) {
	if !id.Valid {
		return []byte("null"), nil
	}
	return json.Marshal(pgtype.UUID(id).String())
}

// Schema is a fresh schema on every call: huma sets a field's nullable tag
// on the schema it is handed.
func (ID) Schema(huma.Registry) *huma.Schema {
	return &huma.Schema{Type: huma.TypeString, Format: "uuid"}
}

// NewID is the id of a row the request creates, in a create request's
// body. Primary keys are minted client-side (doc/adr), and those must be
// UUIDv7. The server takes the client's word for what a row is called,
// and v7's embedded timestamp is what keeps the primary-key index roughly
// append-ordered; a v4 gives that up with nothing failing, so it is worth
// rejecting at the edge rather than discovering it in a query plan.
//
// An id that merely refers to an existing row is an ID: what is already
// stored is already named, and a bad one is a 404 anyway.
//
// UnmarshalText takes any uuid, and Resolve checks it is a v7: huma names
// the field of a resolver's error (body.id), where a failed unmarshal in
// a body is only "body".
type NewID pgtype.UUID

// UUID is the id as the queries take it.
func (id NewID) UUID() pgtype.UUID { return pgtype.UUID(id) }

// UnmarshalText parses any uuid, as ID does; Resolve checks the version.
func (id *NewID) UnmarshalText(text []byte) error {
	return (*ID)(id).UnmarshalText(text)
}

// MarshalText is the uuid's canonical form.
func (id NewID) MarshalText() ([]byte, error) { return ID(id).MarshalText() }

// Resolve rejects an id that is not a UUIDv7, at the field it came in.
func (id *NewID) Resolve(_ huma.Context, prefix *huma.PathBuffer) []error {
	if !id.Valid {
		return nil // left out, which the schema already reports
	}
	// RFC 9562: version in the high nibble of octet 6, variant in the
	// top two bits of octet 8. The nil UUID fails the version check.
	var problem string
	if v := id.Bytes[6] >> 4; v != 7 {
		problem = fmt.Sprintf("a new id must be a UUIDv7, got version %d", v)
	} else if id.Bytes[8]>>6 != 0b10 {
		problem = "a new id must be an RFC 9562 variant UUID"
	}
	if problem == "" {
		return nil
	}
	return []error{&huma.ErrorDetail{Location: prefix.String(), Message: problem, Value: ID(*id)}}
}

// Schema is ID's, saying the id is the client's to mint.
func (NewID) Schema(huma.Registry) *huma.Schema {
	return &huma.Schema{Type: huma.TypeString, Format: "uuid", Description: "Client-generated UUIDv7"}
}
