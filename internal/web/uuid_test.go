package web

import "testing"

func TestParseNewUUIDRequiresV7(t *testing.T) {
	// A real UUIDv7, as apps/web/src/lib/uuid.ts mints them.
	if _, err := parseNewUUID("01935f3b-7c4a-7def-8123-0123456789ab"); err != nil {
		t.Errorf("a v7 id should be accepted: %v", err)
	}

	for _, tc := range []struct {
		name string
		id   string
	}{
		// crypto.randomUUID() is v4 -- the easy mistake, and the one
		// that silently costs the primary key its append-ordering.
		{"v4", "7f3a9c12-5e8d-4b1a-9c30-1f2e4d6a8b90"},
		{"v1", "c232ab00-9414-11ec-b3c8-9f6bdeced846"},
		{"nil uuid", "00000000-0000-0000-0000-000000000000"},
		{"v7 bits but the wrong variant", "01935f3b-7c4a-7def-0123-0123456789ab"},
		{"not a uuid at all", "up-next"},
		{"empty", ""},
	} {
		if _, err := parseNewUUID(tc.id); err == nil {
			t.Errorf("%s (%q) should be rejected", tc.name, tc.id)
		}
	}
}

func TestParseUUIDStillTakesAnyVersion(t *testing.T) {
	// Ids that refer to an existing row are not re-litigated: whatever
	// is stored is already named, and a wrong one is a 404.
	if _, err := parseUUID("7f3a9c12-5e8d-4b1a-9c30-1f2e4d6a8b90"); err != nil {
		t.Errorf("a path-param id should not be version-checked: %v", err)
	}
	if _, err := parseUUID("nonsense"); err == nil {
		t.Error("a malformed id should still be rejected")
	}
}
