package apiwire

// How a trick is animated (doc/adr/0015): the animator's settings as
// the web app keeps them (apps/web/src/lib/animatorSettings.ts), its own
// movement, and rules for chosen throws. service checks the same bounds for
// the settings that do not come through the API (trick_animation.go,
// choreo_rules.go).

// TrickAnimation is how a trick is animated: the animator's settings
// as the web app keeps them (apps/web/src/lib/animatorSettings.ts), each one
// left out for the animator's default. A preset brings its own dwell and
// tempo, so {"preset": "millsmess"} is a whole Mills Mess. The presets live
// in the web app's animator-presets package, so the server checks a preset
// is shaped like a key, not that it is one: the app reads an unknown one as
// its default.
type TrickAnimation struct {
	Preset   *string   `json:"preset,omitempty" pattern:"^[a-z0-9]{1,32}$" doc:"Key of the animator's hand movement preset, e.g. millsmess"`
	DwellPct *float64  `json:"dwellPct,omitempty" minimum:"0" maximum:"100" doc:"How long a hand holds a prop: the share of its time, in percent (the animator plays 20-95%, 1.3 beats is 65%)"`
	Tempo    *float64  `json:"tempo,omitempty" minimum:"2" maximum:"6" doc:"Juggling pace in beats per second"`
	Speed    *float64  `json:"speed,omitempty" minimum:"0.1" maximum:"2" doc:"Playback speed, independent of the pace"`
	Prop     *string   `json:"prop,omitempty" enum:"ball,ring,club,teapot" doc:"The props' shape"`
	Spin     *PropSpin `json:"spin,omitempty" doc:"How the prop turns in the air: singles, flats, pancakes; left out for its usual spin"`
	// How every throw is made: Multiplex is how the props a hand throws
	// together sit in it, ThrowStyle and CatchStyle how a hand throws and
	// catches. Throws is what differs for a throw, by key: the beat in the
	// pattern's full period and which of the hand's throws on that beat,
	// "2.1".
	Multiplex  *string              `json:"multiplex,omitempty" enum:"stacked,side" doc:"How a multiplex's props sit in the hand: stacked (the highest on top) or side by side"`
	ThrowStyle *string              `json:"throwStyle,omitempty" enum:"normal,claw,penguin,inverted" doc:"How the hand throws"`
	CatchStyle *string              `json:"catchStyle,omitempty" enum:"normal,claw,penguin,inverted" doc:"How the hand catches"`
	Throws     map[string]BeatStyle `json:"throws,omitempty" doc:"The throws that are made differently, keyed by beat and index in the hand (\"2.1\")"`
	// Modifiers change the hands of the preset (or of Choreo): reverse,
	// inverted, ... (the animator-presets package's MODIFIERS). The
	// animator applies them in its own order, so they are a set. Like a
	// preset, a key the app does not know is skipped.
	Modifiers []string `json:"modifiers,omitempty" maxItems:"8" uniqueItems:"true" doc:"Keys of the animator's modifiers, applied to the hand movement: reverse, inverted, ..."`
	// Choreo is the trick's own hand movement, in place of the preset's.
	Choreo *Choreo `json:"choreo,omitempty" doc:"The trick's own hand movement, in place of the preset's"`
	// Rules refine the rest, for chosen events (service/choreo_rules.go).
	Rules []ChoreoRule `json:"rules,omitempty" maxItems:"64" doc:"Rules of the choreography model applied after the movement, modifiers and styles: a crossunder on every 4x, a slam on one beat (doc/adr/0015)"`
}

// PropSpin is how a prop leaves the hand and turns (animator-core's Spin),
// in the throwing hand's frame: x out to its side, y up, z forward.
type PropSpin struct {
	Orient  string   `json:"orient" enum:"+x,-x,+y,-y,+z,-z" doc:"Where the prop's axis points at release: a club's body, the face of a ring"`
	Axis    *string  `json:"axis,omitempty" enum:"x,y,z" doc:"What it turns about; left out for a flat (no spin)"`
	Reverse *bool    `json:"reverse,omitempty" doc:"Turns the other way"`
	Turns   *float64 `json:"turns,omitempty" minimum:"0.5" maximum:"6" multipleOf:"0.5" doc:"Turns in the air, a double 2; left out to follow the throw's height"`
}

// Choreo is a hand movement of a trick's own: for each hand a loop of
// slots, a slot being where the hand catches and throws one prop and how
// (animator-core's EventChoreo). A hand's n-th throw takes slot n modulo
// its number of slots, Period / 2.
type Choreo struct {
	Period int            `json:"period" minimum:"2" maximum:"64" multipleOf:"2" doc:"Beats until the movement repeats, even: each hand has Period/2 slots"`
	Events [][]ChoreoSlot `json:"events" minItems:"2" maxItems:"2" doc:"The right hand's slots, then the left's"`
}

// ChoreoSlot is one slot of a hand: points in cm, x to the juggler's
// right, y forward, z up from the floor.
type ChoreoSlot struct {
	Thr       []float64   `json:"thr" minItems:"3" maxItems:"3" doc:"Where the hand throws, x y z in cm"`
	Cat       []float64   `json:"cat" minItems:"3" maxItems:"3" doc:"Where the hand catches, x y z in cm"`
	CarryVia  [][]float64 `json:"carryVia" maxItems:"8" nullable:"false" doc:"Points the hand passes holding the prop, from the catch to the throw"`
	EmptyVia  [][]float64 `json:"emptyVia" maxItems:"8" nullable:"false" doc:"Points the hand passes empty, from the throw to its next catch"`
	CarryT    []float64   `json:"carryT,omitempty" maxItems:"8" doc:"When the hand passes each carryVia, as a fraction of the hold, rising; left out, their spacing times them"`
	EmptyT    []float64   `json:"emptyT,omitempty" maxItems:"8" doc:"When the hand passes each emptyVia, as a fraction of the empty way, rising; left out, their spacing times them"`
	Dwell     *float64    `json:"dwell,omitempty" exclusiveMinimum:"0" maximum:"8" doc:"How long before its throw the hand catches here, in beats; left out, the animation's dwell"`
	CatchPose *string     `json:"catchPose,omitempty" enum:"normal,claw,penguin,inverted" doc:"How the hand catches here"`
	ThrowPose *string     `json:"throwPose,omitempty" enum:"normal,claw,penguin,inverted" doc:"How the hand throws here"`
}

// BeatStyle is how one throw differs from the trick's: each part left out
// for the trick's own.
type BeatStyle struct {
	Multiplex *string `json:"multiplex,omitempty" enum:"stacked,side"`
	Throw     *string `json:"throw,omitempty" enum:"normal,claw,penguin,inverted"`
	Catch     *string `json:"catch,omitempty" enum:"normal,claw,penguin,inverted"`
}

// ChoreoRule is a rule of the choreography model (doc/adr/0015): which
// events it applies to (Select), where in an event (At), and what it does
// there (Ops) or which library entries it applies (Mods). A trick's Rules
// apply after its movement, modifiers and styles, so they refine them: the
// web app's animator-core compiles them (choreoDoc.ts), the server only
// checks their shape.
type ChoreoRule struct {
	Select ChoreoSelector `json:"select" doc:"The events the rule applies to: every field set must match"`
	At     *string        `json:"at,omitempty" pattern:"^(catch|throw|(dwell|empty)@(0(\\.[0-9]+)?|1(\\.0+)?))$" doc:"Where in the event: catch, throw, or a fraction of the dwell or the empty way after the throw, dwell@0.5"`
	Ops    []ChoreoOp     `json:"ops,omitempty" maxItems:"8" doc:"What the rule does there"`
	Mods   []ChoreoModRef `json:"mods,omitempty" maxItems:"8" doc:"Library entries applied at the selector"`
	// When is for a rule inside a library entry: it applies only where the
	// entry's choice parameters have these values.
	When map[string]string `json:"when,omitempty" doc:"In a library entry: the values of its choice parameters the rule applies for"`
}

// ChoreoSelector picks events: the hand, the throw the event makes, a beat
// of the pattern (as its presets count them) or of the sim's cycle.
type ChoreoSelector struct {
	Hand      *int           `json:"hand,omitempty" minimum:"0" maximum:"1" doc:"0 the right hand, 1 the left"`
	Juggler   *int           `json:"juggler,omitempty" minimum:"0" maximum:"0" doc:"The juggler, for passing; one for now"`
	Height    *float64       `json:"height,omitempty" minimum:"0" maximum:"64" doc:"The height of the throw the event makes, in the pattern's beats"`
	Crossing  *bool          `json:"crossing,omitempty" doc:"Whether that throw goes to the other hand"`
	Tossed    *bool          `json:"tossed,omitempty" doc:"Whether that throw is written tossed (2T), not held (2)"`
	Index     *int           `json:"index,omitempty" minimum:"0" maximum:"15" doc:"Which of a multiplex's throws"`
	Prop      *int           `json:"prop,omitempty" minimum:"0" maximum:"63" doc:"The throws one prop makes"`
	Multiplex *bool          `json:"multiplex,omitempty" doc:"Whether the event throws several props at once, or one"`
	Caught    *ChoreoCaught  `json:"caught,omitempty" doc:"The throw the event catches: an event that catches one with these values"`
	Beat      *ChoreoCycleAt `json:"beat,omitempty" doc:"A beat of the pattern, as its presets count them: i of every period"`
	Event     *ChoreoEventAt `json:"event,omitempty" doc:"One event of the sim's cycle: i of every cycle"`
}

// ChoreoCaught picks an event by the throw it catches, where Height and
// Crossing pick it by the one it makes.
type ChoreoCaught struct {
	Height   *float64 `json:"height,omitempty" minimum:"0" maximum:"64" doc:"The caught throw's height, in the pattern's beats"`
	Crossing *bool    `json:"crossing,omitempty" doc:"Whether the caught throw came from the other hand"`
	Tossed   *bool    `json:"tossed,omitempty" doc:"Whether the caught throw was tossed (2T), not held (2)"`
}

// ChoreoCycleAt is the i-th beat of every Period.
type ChoreoCycleAt struct {
	Period int `json:"period" minimum:"1" maximum:"512"`
	I      int `json:"i" minimum:"0" maximum:"511"`
}

// ChoreoEventAt is the i-th sim beat of every Cycle.
type ChoreoEventAt struct {
	Cycle int `json:"cycle" minimum:"1" maximum:"512"`
	I     int `json:"i" minimum:"0" maximum:"511"`
}

// ChoreoOp is one change a rule makes. Which fields it takes depends on Op:
// offset takes V; place and via take V or Position; pose takes Pose;
// multiplex takes Style; transform takes Kind; elbow takes Elbow; circle
// takes Radius and Turn; peak takes nothing; part takes Axis; nodefault takes Default. Place and
// via may say what they are measured from (Rel), a circle what it goes
// round (Round). By scales an offset or a
// circle by a number parameter of the entry the rule is in.
type ChoreoOp struct {
	Op       string    `json:"op" enum:"offset,place,via,pose,multiplex,transform,elbow,circle,peak,part,nodefault"`
	V        []float64 `json:"v,omitempty" minItems:"3" maxItems:"3" doc:"cm: out from the body's middle for the hand, forward, up"`
	Position *string   `json:"position,omitempty" pattern:"^[a-z0-9]{1,32}$" doc:"A library position by name, in place of V"`
	Pose     *string   `json:"pose,omitempty" enum:"normal,claw,penguin,inverted"`
	Style    *string   `json:"style,omitempty" enum:"stacked,side"`
	Kind     *string   `json:"kind,omitempty" enum:"reverse,crossed,mirror"`
	Elbow    *string   `json:"elbow,omitempty" enum:"over,under,throwing" doc:"Whether this hand's arm goes over or under the other where they cross; throwing: over while it throws next, switching at each throw"`
	Radius   *float64  `json:"radius,omitempty" exclusiveMinimum:"0" maximum:"60" doc:"A circle's radius, cm"`
	Turn     *string   `json:"turn,omitempty" enum:"outward,inward" doc:"Which way a circle turns: outward is out at the top"`
	Rel      *string   `json:"rel,omitempty" enum:"otherHand,prop,otherProp" doc:"For place and via: what the point is measured from, where not the body: the other hand, this event's prop, or the prop the other hand threw last"`
	Round    *string   `json:"round,omitempty" enum:"otherHand,prop,otherProp" doc:"For a circle: what it goes round, as rel"`
	Axis     *string   `json:"axis,omitempty" enum:"depth,height" doc:"How this throw passes another it would meet in the air: in front or above"`
	Default  *string   `json:"default,omitempty" enum:"handoff,splitcatch" doc:"For nodefault: the engine's default to leave out for these events: a 1 handed over with the arms crossed, or a split multiplex's prop caught near where it left"`
	By       *string   `json:"by,omitempty" pattern:"^[a-z0-9]{1,32}$" doc:"A number parameter of the entry to scale an offset or a circle by"`
}

// ChoreoModRef applies a library entry by id.
type ChoreoModRef struct {
	ID string `json:"id" pattern:"^[a-z0-9]{1,32}$"`
	V  *int   `json:"v,omitempty" minimum:"1" doc:"A pinned version of the entry"`
	// Params are the entry's parameters: a choice's value (a key) or a number.
	Params map[string]any `json:"params,omitempty" doc:"Values for the entry's parameters, a choice by name or a number"`
}
