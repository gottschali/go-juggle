package apiwire

// TrickBody is a trick as the API answers with it.
type TrickBody struct {
	ID                     ID              `json:"id"`
	Name                   *string         `json:"name"`
	Siteswap               *string         `json:"siteswap" doc:"Siteswap notation, if the trick is linked to one"`
	Description            *string         `json:"description"`
	Difficulty             *int16          `json:"difficulty" doc:"Published difficulty, 1-10"`
	NumProps               *int16          `json:"numProps"`
	Props                  *int16          `json:"props" doc:"How many props the trick takes: numProps if set, else its siteswap's prop count"`
	Prop                   *string         `json:"prop" enum:"balls,clubs,rings,diabolo,poi,hoop,bounce,plates,other" doc:"What the trick is juggled with, null for anything; a log that does not say counts as this"`
	Community              bool            `json:"community,omitempty" doc:"Whether the trick is part of the public community catalog"`
	ViewerIsPublisher      bool            `json:"viewerIsPublisher,omitempty" doc:"Whether the current user published this community trick"`
	PublishedBy            string          `json:"publishedBy,omitempty" doc:"The publisher's username, while their account exists"`
	PublisherProfilePublic bool            `json:"publisherProfilePublic,omitempty"`
	PublisherPictureURL    string          `json:"publisherPictureUrl,omitempty"`
	PublishedAt            *Time           `json:"publishedAt,omitempty" doc:"When this trick was published to the catalog"`
	Owned                  bool            `json:"owned" doc:"Whether the current user owns, and so can edit, this trick"`
	HasMyData              bool            `json:"hasMyData,omitempty" doc:"On a single trick that is neither the viewer's nor the community's: whether they keep logs, notes or goals on it"`
	CreatedAt              Time            `json:"createdAt"`
	UpdatedAt              Time            `json:"updatedAt"`
	Pattern                *TrickPattern   `json:"pattern,omitempty" doc:"What the trick's siteswap is like, for filtering; absent without a siteswap"`
	Animation              *TrickAnimation `json:"animation,omitempty" doc:"How the trick is animated; absent for the animator's defaults"`
}

// TrickPattern is what a trick's siteswap is like (service.SiteswapFacts).
type TrickPattern struct {
	Props            int      `json:"props"`
	Period           int      `json:"period"`
	MaxHeight        int      `json:"maxHeight"`
	Heights          []int    `json:"heights" nullable:"false" doc:"The distinct throw heights, ascending"`
	Multiplex        int      `json:"multiplex" doc:"Most props one hand throws at once; 1 without multiplex throws"`
	Jugglers         int      `json:"jugglers"`
	IsExcited        bool     `json:"isExcited"`
	IsPrime          bool     `json:"isPrime"`
	IsMultiplex      bool     `json:"isMultiplex"`
	IsSync           bool     `json:"isSync"`
	IsPassing        bool     `json:"isPassing"`
	Orbits           []string `json:"orbits" nullable:"false" doc:"The site orbits of the pattern, one notation each (531: 51, 3); several props can share an orbit"`
	IsScramblable    bool     `json:"isScramblable" doc:"Every permutation of the throws is a valid siteswap"`
	Difficulty       float64  `json:"difficulty" doc:"The library's difficulty heuristic, not the trick's published difficulty"`
	CatchesPerPeriod int      `json:"catchesPerPeriod"`
	CatchesPerMinute float64  `json:"catchesPerMinute"`
	Composition      []string `json:"composition" nullable:"false" doc:"The prime patterns a composite one is made of; empty for a prime one"`
}

// TrickInput is a trick's editable metadata, shared by create and
// update. Omitted fields are unset. huma only flattens an embedded struct
// (CreateTrickRequest embeds it) into the schema when its type is
// exported; unexported, the fields vanish from the spec.
type TrickInput struct {
	Name        *string `json:"name,omitempty" minLength:"1" doc:"Trick name; a trick needs a name, a siteswap, or both"`
	Siteswap    string  `json:"siteswap,omitempty" doc:"Siteswap notation; empty for none"`
	Description *string `json:"description,omitempty"`
	Difficulty  *int16  `json:"difficulty,omitempty" minimum:"1" maximum:"10"`
	NumProps    *int16  `json:"numProps,omitempty" minimum:"1"`
	Prop        string  `json:"prop,omitempty" enum:"balls,clubs,rings,diabolo,poi,hoop,bounce,plates,other" doc:"What the trick is juggled with; left out for anything"`
}

// CreateTrickRequest is a new trick: its id, minted by the client, and its
// metadata.
type CreateTrickRequest struct {
	ID NewID `json:"id"`
	TrickInput
}

// SiteswapTrickBody is the user's trick for a pattern, if they have one.
type SiteswapTrickBody struct {
	Trick *TrickBody `json:"trick,omitempty" doc:"Absent when the user has no trick for this pattern"`
}
