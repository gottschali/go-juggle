package builtin

import (
	"context"
	_ "embed"
	"encoding/json"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/gottschali/go-juggle/pkg/prelude"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5/pgtype"
)

// triviaJSON is the built-in siteswap trivia, generated from the PLZ and
// mountain datasets by `go run ./cmd/gentrivia` (see BuildTrivia).
//
//go:embed data/trivia.json
var triviaJSON []byte

// factsJSON is the hand-written trivia, one fact at a time. Each links to
// its source; pictures are CC0, under apps/web/public/trivia.
//
//go:embed data/facts.json
var factsJSON []byte

// Trivia is one built-in fact about a siteswap (see the siteswap_trivia
// table). Key identifies it across loads, so an edit of the data updates
// the fact in place.
type Trivia struct {
	Key         string `json:"key"`
	Notation    string `json:"notation"`
	Title       string `json:"title"`
	Description string `json:"description,omitempty"`
	LinkURL     string `json:"linkUrl,omitempty"`
	ImagePath   string `json:"imagePath,omitempty"`
	ImageCredit string `json:"imageCredit,omitempty"`
	ImageSource string `json:"imageSource,omitempty"`
}

// plzDataset is apps/web/public/data/plz-siteswaps.json, as far as the
// trivia need it (cmd/postleitzahlen writes it).
type plzDataset struct {
	Entries []struct {
		Plz    string `json:"plz"`
		Town   string `json:"town"`
		Canton string `json:"canton"`
	} `json:"entries"`
}

// mountainDataset is apps/web/public/data/mountain-siteswaps.json, as far
// as the trivia need it (cmd/mountains writes it).
type mountainDataset struct {
	Entries []struct {
		Name         string  `json:"name"`
		Height       string  `json:"height"`
		Region       string  `json:"region"`
		Massif       string  `json:"massif"`
		Article      *string `json:"article"`
		Image        *string `json:"image"`
		ImagePage    *string `json:"imagePage"`
		ImageArtist  *string `json:"imageArtist"`
		ImageLicense *string `json:"imageLicense"`
	} `json:"entries"`
}

// BuildTrivia makes the built-in trivia from the PLZ and mountain
// datasets: every Swiss postal code and mountain height that is a valid
// siteswap. hasImage reports whether the web app serves a picture (a path
// under apps/web/public), so only existing coats of arms are referenced.
func BuildTrivia(plzJSON, mountainJSON []byte, hasImage func(path string) bool) ([]Trivia, error) {
	var plz plzDataset
	if err := json.Unmarshal(plzJSON, &plz); err != nil {
		return nil, fmt.Errorf("PLZ dataset: %w", err)
	}
	var mountains mountainDataset
	if err := json.Unmarshal(mountainJSON, &mountains); err != nil {
		return nil, fmt.Errorf("mountain dataset: %w", err)
	}

	var trivia []Trivia
	for _, e := range plz.Entries {
		t := Trivia{
			Key:         "plz:" + e.Plz,
			Notation:    e.Plz,
			Title:       fmt.Sprintf("%s is the postal code of %s (%s)", e.Plz, e.Town, e.Canton),
			Description: fmt.Sprintf("One of the %d Swiss postal codes that are valid siteswaps.", len(plz.Entries)),
			LinkURL:     "/apps/plz",
		}
		if coat := "flags/towns/" + e.Plz + ".png"; hasImage(coat) {
			t.ImagePath = coat
		}
		trivia = append(trivia, t)
	}
	for _, e := range mountains.Entries {
		name := e.Name
		where := slices.DeleteFunc([]string{e.Region, e.Massif}, func(s string) bool { return s == "" })
		if len(where) > 0 {
			name += " (" + strings.Join(where, ", ") + ")"
		}
		t := Trivia{
			Key:      "mountain:" + e.Name,
			Notation: e.Height,
			Title:    fmt.Sprintf("%s is %s m high", e.Name, e.Height),
			Description: fmt.Sprintf("%s is one of the %d mountains in Switzerland whose height in metres is a valid siteswap.",
				name, len(mountains.Entries)),
			LinkURL: prelude.Deref(e.Article),
		}
		if e.Image != nil && hasImage(*e.Image) {
			t.ImagePath = *e.Image
			t.ImageSource = prelude.Deref(e.ImagePage)
			switch {
			case e.ImageArtist != nil && e.ImageLicense != nil:
				t.ImageCredit = *e.ImageArtist + ", " + *e.ImageLicense
			case e.ImageArtist != nil:
				t.ImageCredit = *e.ImageArtist
			case e.ImageLicense != nil:
				t.ImageCredit = *e.ImageLicense
			}
		}
		trivia = append(trivia, t)
	}
	return trivia, nil
}

// TriviaFromPublicDir builds the built-in trivia from the datasets in the
// web app's public directory, as the content of data/trivia.json.
func TriviaFromPublicDir(public string) ([]byte, error) {
	plz, err := os.ReadFile(filepath.Join(public, "data", "plz-siteswaps.json"))
	if err != nil {
		return nil, err
	}
	mountains, err := os.ReadFile(filepath.Join(public, "data", "mountain-siteswaps.json"))
	if err != nil {
		return nil, err
	}
	trivia, err := BuildTrivia(plz, mountains, func(path string) bool {
		_, err := os.Stat(filepath.Join(public, filepath.FromSlash(path)))
		return err == nil
	})
	if err != nil {
		return nil, err
	}
	data, err := json.MarshalIndent(trivia, "", " ")
	if err != nil {
		return nil, err
	}
	return append(data, '\n'), nil
}

// builtinTrivia is all the built-in trivia, generated and hand-written.
func builtinTrivia() ([]Trivia, error) {
	var all []Trivia
	for _, data := range [][]byte{triviaJSON, factsJSON} {
		var trivia []Trivia
		if err := json.Unmarshal(data, &trivia); err != nil {
			return nil, fmt.Errorf("parse data: %w", err)
		}
		all = append(all, trivia...)
	}
	return all, nil
}

// trivia loads the built-in trivia: adds new facts, updates changed ones
// and removes those the data no longer has. Admins' facts are untouched.
func (s *Seeder) trivia(ctx context.Context, system pgtype.UUID) error {
	data, err := builtinTrivia()
	if err != nil {
		return err
	}
	keys := make([]string, len(data))
	changed := int64(0)
	for i, t := range data {
		keys[i] = t.Key
		pattern, notation, err := service.TriviaPattern(t.Notation)
		if err != nil {
			return fmt.Errorf("%s: %w", t.Key, err)
		}
		id := NewUUID()
		n, err := s.Q.UpsertBuiltinTrivia(ctx, dbgen.UpsertBuiltinTriviaParams{
			ID: id, Notation: notation, Pattern: pattern, Title: t.Title, Description: Text(t.Description),
			LinkUrl: Text(t.LinkURL), ImagePath: Text(t.ImagePath), ImageCredit: Text(t.ImageCredit),
			ImageSource: Text(t.ImageSource), BuiltinKey: Text(t.Key), CreatedAt: s.Now, CreatedBy: system,
		})
		if err != nil {
			return fmt.Errorf("%s: %w", t.Key, err)
		}
		changed += n
	}
	removed, err := s.Q.DeleteBuiltinTriviaExcept(ctx, keys)
	if err != nil {
		return fmt.Errorf("remove stale trivia: %w", err)
	}
	if changed+removed > 0 {
		log.Printf("trivia: added or updated %d, removed %d", changed, removed)
	}
	return nil
}
