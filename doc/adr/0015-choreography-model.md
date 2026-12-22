# ADR 0015: One choreography model, from a style to every point

- Status: accepted
- Date: 2026-11-26
- Issues: #366 (poses and modifiers)
- Amended: 2026-11-27, after the review of the Library of Juggling
  animations (`doc/animator-review-triage.md`): the paths no rule sets,
  avoidance after the rules, a `place` that mirrors, a `prop` selector, and
  what a library entry's parameters are. From the ideas ledger: named
  positions, drawn curves as keys, one address for a moment (timeline,
  comments, comparing tricks), turning directions, and the start and drops
  as open points.

## Context

How the animator's juggler moves is set in five places today, each with its
own reach and its own precedence:

| what | where | reaches | travels to another pattern |
|---|---|---|---|
| the hands' movement | a preset (`ChoreoFn`, or an `EventChoreo` of slots) | every slot | yes |
| a whole-trick change | `MODIFIERS` (reverse, crossed, mirror, inverted, claw, penguin) | every slot, fixed order, no parameters | yes |
| how a hand catches and throws | `ChoreoEvent.catchPose/throwPose`, one of four `HandStyle`s | a slot | yes |
| the same, for the trick | `ThrowStyles`: a style for all throws plus `overrides` by `throwKey` ("2.1": beat in the full period, index in the hand) | all, or one throw | no: the key is a beat of one pattern |
| the trick's own movement | `TrickAnimation.choreo`, absolute slots | every slot | only if the period fits |

The owner's notes (the "Animator Board" sketch) ask for more than these can
say: a catch moved outward on beat 2 only, a backcross on every 5, a slam
catch made of two smaller changes, a 360, and a way from a sane default up to
full control of every point, all on one underlying object, with the
animators each reading as much of it as they understand. Two things block
that:

- **Each layer has its own selector.** Modifiers reach everything, styles
  reach everything or one throw of one pattern, presets reach slots. There is
  no "left hand only", no "every 5", and nothing between the whole trick and
  one throw except a preset of its own.
- **Each layer has its own precedence.** Modifiers apply in `MODIFIERS`'
  order whatever order they were picked in; a trick's styles win over a
  slot's poses; a trick's choreo replaces the preset outright. A new kind of
  change (an offset, an elbow route) would need a sixth rule.

## Decisions

### Three layers: library, document, compiled spec

1. **Library**: definitions of modifiers and styles. Built-ins ship as data
   in `animator-presets`, covered by the golden tests. A user's own live in
   the database, the way the built-in lists belong to the system account.
2. **ChoreoDoc**: what is stored with a trick, in the URL, and edited by the
   UI. It refers to library entries by id and parameters.
3. **AnimationSpec**: compiled from a doc, a pattern and the library; never
   stored. Every value resolved for every event of the pattern's cycle, with
   the rule it came from. The animators read only this. It is rebuilt when
   any of the three changes.

### One shape: a list of rules

A style, a library modifier, a saved choreography and an expert's dragged
point are all the same thing, a list of rules:

```ts
interface Rule {
  select: Selector
  track?: Track                // which part moves; a hand by default
  at?: Anchor                  // where in the event; see Keyframes
  ops?: Op[]                   // changes made here
  mods?: ModRef[]              // library entries applied here
}

type ModRef = { id: string; params?: Record<string, number | string>; v?: number }

interface ChoreoDoc {
  version: 1
  rules: Rule[]                // the first is usually the style: { select: {}, mods: [{ id: 'cascade' }] }
  defs?: Record<string, Rule[]> // other users' modifiers, copied in when added
}
```

A library modifier is a named `Rule[]` with parameters. Applying one at a
selector puts its rules inside it: an inner rule's selector is combined with
the outer one (both must match). So Mills mess (rules per beat of 3) with
Claws on top is a claw Mills mess, with no code for the pair.

### Selectors combine

```ts
interface Selector {
  hand?: 0 | 1                     // 0 right, 1 left, as in SimThrow
  juggler?: number                 // passing; one juggler for now
  height?: number                  // the throw this event makes
  crossing?: boolean
  index?: number                   // which of a multiplex's throws
  prop?: number                    // the throws one prop makes, as the sim numbers the props
  beat?: { period: number; i: number }   // a beat of the pattern
  event?: { cycle: number; i: number }   // one event in a cycle of any length
}
```

All fields set must match. The editor's three levels are ready-made
selectors: **All** is `{}`, **Per beat** is `{ beat }`, **Per event** is
`{ event }`; any of them can take a condition such as "left hand only".
Throw-kind selectors (`height`, `crossing`) do not depend on the period, so
"behind the back on every left-hand 5" is one rule that carries to any
pattern with 5s.

Today's `throwKey` overrides become `{ event: { cycle: fullPeriod, i: beat }, index }`.

`prop` picks what a reviewer sees: "the green ball is always thrown outside"
(Juggler's Tennis), "the ball with the 2x and the 4" (Column Box Var). The
props are numbered as the sim numbers them, so a `prop` rule carries only to
patterns that number their props the same way; elsewhere it is dropped like
a `beat` rule whose period does not fit. On a plain 3, `{ prop: 0 }` is
`{ beat: { period: 3, i: 0 } }`; the editor may write either.

### Precedence: implication, then order

Offsets add up and never conflict. For any value that is set (a position, a
pose, an elbow route, a dwell), between two rules that both set it on one
event:

- **The narrower selector wins**: A is narrower than B when every event A
  matches is matched by B too, checked on the fields alone: A sets every
  field B sets, to the same value, and more. An `event` selector is narrower
  than any selector without one. So `{ hand: 1, height: 5 }` beats
  `{ height: 5 }`, and `{ beat }` beats `{}` wherever each sits in the list.
- **Otherwise the later rule wins**, and the editor marks the overlap
  ("2 rules set the palm here, the later one wins"). `{ hand: 1 }` against
  `{ height: 5 }` is decided this way.

Precedence is decided between the rules of one list. A modifier applied as a
whole competes through the rule that applies it; its own rules decide among
themselves inside it. So Claw catches applied to all, after the style, beats
the poses the style sets per beat: what the user adds on top of a style
wins over the style's details, as it should. Without this a style's
per-beat rules would always win by being narrower, and no modifier applied
to all could change them.

### Operations

```ts
type Op =
  | { op: 'offset'; v: Vec3 }               // added; in the hand's frame
  | { op: 'place' | 'via'; v: Vec3 }        // set; body frame, x measured outward for the hand; via: a point the hand passes
  | { op: 'place' | 'via'; position: string } // the same, a library position by name
  | { op: 'pose'; pose: Partial<HandPose> | string }          // set; a string names a library pose
  | { op: 'elbow'; elbow: 'over' | 'under' }                   // set; over or under the other arm where they cross (a pole point: later)
  | { op: 'circle'; radius: number; turn: 'outward' | 'inward' } // a loop in the dwell or empty way, from where it starts
  | { op: 'peak' }                                             // at a catch: where the prop stops rising (buildSim places it)
  | { op: 'multiplex'; style: MultiplexStyle }                // set
  | { op: 'dwell'; beats: number }                           // set; how long before its throw the event catches
  | { op: 'spin'; turns: number; beats: number }              // root track
  | { op: 'transform'; kind: 'reverse' | 'crossed' | 'mirror' }
```

- **Offsets are in the hand's own frame**: out (away from the body's middle),
  forward, up. Hand 1's out is hand 0's mirrored, so "outwards hand" is one
  offset that is right for both hands, and several add up.
- **A place is where the hand is, mirrored the same way.** Its x is the
  distance out from the body's middle on the hand's own side, so a hand
  across the middle has a negative x. One `place` rule without a `hand`
  therefore puts both hands at mirrored points, which is what a symmetric
  trick needs and what the editor's symmetry axis writes. A rule for one
  hand says `hand`. Juggling Lab's tables, the GIF reader and today's
  absolute slots convert by negating hand 1's x.
- **Positions have names**, the way poses do, so people can say where a
  hand goes ("caught across, thrown from the middle") and a modifier can
  use the words instead of numbers. A named position is a library entry
  holding a `Vec3` in the mirrored frame, so one name means the mirrored
  point for each hand. Which names, and on what grid (a sketch: a top row
  across, middle and out; a lower row far across, across, middle, own side,
  far out), is left to the library.
- **A pose is the wrist's three turns and the fingers**, relative to the
  forearm:

  ```ts
  interface HandPose {
    twist: number      // turns of the forearm about its axis from palm up (0.5 palm down)
    flex: number       // the hand bent up (+) or down (-) at the wrist, in turns
    deviation: number  // the hand bent toward the thumb (+) or the little finger (-)
    curl: number       // fingers, 0 straight to 1 closed round a prop
    grip?: number      // how far they close on a held prop
  }
  ```

  That covers everything a hand does at a catch or a throw: a claw is palm
  down with the fingers half bent, a penguin the forearm turned three
  quarters, an overhead catch the wrist bent back. Normal, claw, penguin and
  inverted are library poses by name. A partial pose sets only its fields,
  so "fingers closed" composes with any wrist.
- **Transforms** rewrite what the rules listed before them produced, for the
  events they select, like an adjustment layer: reverse swaps catch and
  throw (points, vias and poses), crossed mirrors the points, mirror swaps
  the hands. Rules after a transform are not transformed, so a claw catch
  added after Reverse stays a claw catch. The simple editor puts its
  transform chips directly after the style, so its chips stay a set: the
  order they are picked in does not matter.
- **A macro** is a library entry made only of other entries (Claws, Slam =
  a claw pose, an upward offset and a via from above). It compiles down and
  leaves no trace in the spec beyond its provenance.

### Keyframes along the event

A hand's event runs from its catch, through its dwell, to its throw, and
empty to its next catch. A rule's anchor is a point on that:

```ts
type Anchor = 'catch' | 'throw' | `dwell@${number}` | `empty@${number}` // t in 0..1 of that part
```

The anchor is one string (`dwell@0.5`) so that it is one value on the wire,
where Go and the API's schema handle unions badly; the compiler takes it
apart.

`t` is a fraction of its part, so a key stays where it was when the dwell
changes. The points between the throws and "show the palm here" are the same
thing: a key on a track at an anchor. A via point now has a time as well as
a place, so the hand passes it when the rule says, not where the spline
happens to put it.

A curve drawn by hand (a mouse or a finger on a canvas) or read from a GIF
becomes `via` keys at anchors, as few as keep its shape: a point only where
the curve bends away from the line between its neighbours, snapped to a
grid when the user asks.

### One address for a moment

An event selector and an anchor (`{ event, at }`) name one moment of the
animation and one hand. Everything that points at a moment uses it:

- the timeline (a ladder or causal diagram beside the animation, its
  playhead at the animation's time), where events, the rules that set them
  and comments sit;
- review comments, kept at the moment they are about, each with its time,
  so a trick keeps their history once the remark is addressed;
- selecting in the editor, which jumps the animation there;
- a view of one hand or one place, which is a selector applied as a filter;
- comparing two tricks (Kara's Box and Bizarre Box, the shuffles): two
  specs of patterns with the same cycle compared event by event at the same
  addresses, shown on one timeline and as two animations side by side.

Comments and comparisons are not part of the doc; they only refer into it,
so editing the choreography never loses one, and one whose event a pattern
change dropped says so.

### Paths no rule sets

The rules set keys; between the keys the engine draws the path. The review
found the drawn path the cause of most remarks that were not about a
missing move (frozen holds, dead stops, rough corners), so how it is drawn
is part of the model, not of one preset:

- **The hand carries the prop's momentum.** At a catch it goes on, slowing,
  the way the prop arrived; at a throw it is moving the way the prop leaves.
  The dwell's path is a curve with those tangents at its ends, through the
  keys between. A hold never stands still unless a rule says so (a `dwell`
  key of its own, or a pose held on purpose).
- **The scoop scales with the throw.** The dip between catch and throw is
  deeper the higher the throw, and the pattern wider the more props there
  are.
- **A 1 with the arms crossed is a hand-off** (a 531 Mills Mess): the
  hands meet and the prop passes, without a flight of its own to speak of.
  Any other 1 flies to the other hand; a hand-off there is asked for with
  the handover move (amended 2026-12-03, the owner's call).
- **An event's own dwell** (amended 2026-12-22): `dwell` gives the events it
  selects their own time in the hand, in the pattern's beats, in place of
  the animation's dwell: the catch comes that long before the throw. It is
  in beats rather than a fraction, as the timeline shows and drags it.
  buildSim keeps it a quarter beat short of what the landing throw leaves,
  as it does the animation's, and warns where it has to.
- **The ways follow their ends** (amended 2026-12-21): a via keeps its
  place between the two ends of its part (the catch and throw for the
  dwell, the throw and the next catch for the empty way) as the rule that
  set it left them. A later rule that moves an end moves the via with it,
  by as much as its `t` is near that end, so a style's ways follow a move
  on one throw, the way into a moved catch too. Transforms carry the ends
  with the via, so a reverse of the whole trick changes nothing; the
  engine's own passes (hand-offs, split catches) do not move them.
- **The elbow hangs**: with no `elbow` key, the arm's pole points down and a
  little out, not to the side.
- **A multiplex leaves together**: the props of a stacked multiplex share
  their peak's x; the props of a split one leave upward before they part.

These are the compiler's defaults, written into the spec like any value with
`default` as where they came from, so the editor can show them and any rule
that sets the same value replaces them. Changing them changes every trick,
so they change together, with one golden update reviewed.

### Avoidance after the rules

Arms that pass through each other and props that meet in the air are found
on the resolved events, so they cannot be avoided by a rule written before
them. After the rules, a pass looks at each moment where two arms or two
flights come too close and sets what no rule set: an `elbow` over or under
for crossing arms (the arms allowed to touch; depth before height, so the
orbits keep their heights), an `offset` for the catch and throw of crossed
arms (closer together, as a crossed hand cannot make a full scoop), and a
separation for two props crossing at once (the swap of two 2x, a wimpy
cross), in depth by default.

Its values are marked `auto`. A value a rule set is never changed by the
pass; where a rule's own values collide, the warning stays and says which
rule. Warnings run on what the pass leaves, both hands, every event: a
symmetric pattern shows its warnings on both sides. A hand that jumps (a
speed far above its neighbours') is a warning too, which catches a bad
reading of a GIF.

### Tracks for every part that moves

```ts
type Track = 'hand' | 'root' | 'legR' | 'legL' | 'head'
```

`hand` is the hand of the event being resolved. The model names the legs and
head now so that under-the-leg throws, kicks and head balances are new
modifiers, not a new model; only `hand` and `root` are built. Each renderer
reads the tracks it knows and ignores the rest.

**A 360** is a `spin` on the root, anchored at a throw and lasting `beats`.
Hand keys stay relative to the body: at each catch and throw they are taken
to world coordinates with the body's turn at that moment, and the flight
between is the usual ballistic arc in the world. A spin longer than the
throw's flight is a warning on `buildSim`'s channel, like the reach budget.

### Changing the pattern

Rules without `beat` or `event` always apply. A `beat` rule is kept, and
repeated, when the new period is a multiple of its period; an `event` rule
the same with the new full period against its cycle. Otherwise it is dropped,
and the editor says how many were.

### Levels in the editor

- **Simple**: pick a style and add chips (Reverse, Claws, Outwards). Every
  chip is a rule with `select: {}`.
- **Compose**: per beat rows, each with "+ Add catch modifier", from the
  library's grid.
- **Expert**: per event; drag points and set poses. A drag writes a `place`
  (or `via`, `pose`) rule on `{ event }`.

Going up a level loses nothing: the wider rules show as inherited. Going down
removes the narrower rules, after saying how many. **Save as modifier** turns
an expert's edits into a library entry: each `place` becomes the `offset`
from what the rules before it produced at that event, so it works on other
patterns and styles.

Selecting anything in the editor jumps the animation to its moment and
highlights it there, using the spec's provenance.

### What the spec holds, and who reads it

```ts
interface AnimationSpec {
  cycle: number                       // beats until it repeats
  events: ResolvedEvent[][]           // [hand][event of that hand]
  root?: RootKey[]
  from: Map<string, RuleRef | 'default' | 'auto'> // value path -> what set it
}

interface ResolvedEvent {
  cat: Vec3
  thr: Vec3
  keys: { at: Anchor; via?: Vec3; pose?: HandPose; elbow?: Vec3 | 'over' | 'under' }[] // in order
  multiplex?: MultiplexStyle
  dwell?: number
}
```

- `buildSim` reads positions, timed via points, dwell and multiplex, and
  takes the spec in place of a `ChoreoFn` and `ThrowStyles`.
- `animator-three` reads poses, elbow hints and the root.
- The 2D preview and Juggling Lab export read positions only; the export
  drops the rest, as it does poses today.

### Parameters of a library entry

An entry declares its parameters, each with a default, so a reference
without `params` is the entry as shipped:

```ts
type Param =
  | { kind: 'number'; default: number; min?: number; max?: number; unit?: 'cm' | 'turns' | 'beats' }
  | { kind: 'choice'; default: string; options: string[] }
```

Inside the entry's rules a parameter is used two ways (built so, after a
first sketch had any value name one): a rule says `when: { turn: 'inward' }`
to apply only for that value of a choice, and an offset or circle says
`by: 'raise'` to be scaled by a number. That covers the choices and sizes
the review asked for without a value type that is a number or a name. The review asked for: which
column is outside (Columns), which way two crossing props part (`depth` or
`height`), which arm is on top and whether they switch each throw (crossed
arms, Frantic Cascade), how deep a slam starts.

A direction of turning is a choice in the hand's own frame, not clockwise
or anticlockwise: `outward` when the hand goes out at the top of its circle
and in at the bottom (as in a cascade's scoop seen from the juggler's
side), `inward` the other way. Like `offset`, it then means the same for
both hands, and the same from the front and from behind. A reference with a
parameter the entry no longer declares keeps the entry's default and the
editor says so.

### Library references follow the library

A doc names a built-in by id, so a better built-in improves every trick that
uses it; the golden tests show what changed. A modifier made by another user
is copied into the doc's `defs` when added, so their editing or deleting it
changes nothing. A reference may pin a version (`v`) where a trick must never
change.

### Rules on a trick, before the switch

Until the stored animation becomes one doc (below), a trick's animation
carries `rules: Rule[]` beside its old fields, applied after the
movement, modifiers and styles those give: a move on the throws it
selects (a crossunder on every 4x), an elbow over or under. The switch
then only adds the old fields' own rules in front of them.

### What the stored animation becomes

`TrickAnimation`'s `preset`, `modifiers`, `choreo`, `throwStyle`,
`catchStyle`, `multiplex` and `throws` become one `choreo: ChoreoDoc`.
`dwellPct`, `tempo`, `speed` and `prop` stay as they are: they are how it is
played, not how the juggler moves.

Everything the old fields say has a rule that says it, so stored animations
convert once and nothing is lost:

| old | new |
|---|---|
| `preset: 'millsmess'` | `{ select: {}, mods: [{ id: 'millsmess' }] }` |
| `modifiers: ['reverse', 'claw']` | transform and pose rules directly after the style |
| `throwStyle`, `catchStyle`, `multiplex` | `pose` and `multiplex` rules on `{}` |
| `throws['2.1']` | the same ops on `{ event: { cycle: fullPeriod, i: 2 }, index: 1 }` |
| `choreo` (slots) | `place` and `via` rules per beat, in place of the style |

A preset becomes a library style the same way: its slots are `place`, `via`
and `pose` rules per beat. Juggling Lab's `hands=` tables and JML patterns
import through the same path. The model is not bound to reproduce today's
animations exactly: timed via points and the wider pose will move some
paths and hands a little, and the golden tests are updated once, reviewed,
when the engine switches over.

## Consequences

- One resolution rule for everything, and one place (the compiler) that
  implements it. The editor, the trick page and the animators agree because
  they read one spec.
- Styles, modifiers and edits made for one pattern carry to others where
  they make sense, and say so where they do not.
- The stored animation changes shape: a migration rewrites stored rows, and
  the server validates the new shape only.
- The spec is computed per pattern; compiling must stay cheap enough to run
  on every drag (a pattern's cycle has at most a few hundred events).
- The defaults and the avoidance pass are part of the compiler, so the
  editor shows them where they set a value and the user overrides them with
  an ordinary rule.
- Left open: selecting an event by the throw it catches rather than the one
  it makes, passing beyond the `juggler` field, and the legs and head.
  Also points measured from something other than the body or the hand: a
  carry circling another prop (Relf's Factory, Peter's Shuffle), a 2 handed
  over at the other hand (Alex, Bizarre Box). The catch at the prop's peak
  is built as its own op, which buildSim places from the flight's time; a
  circle loops round a point of the hand's own way, not round a prop.
  Decided 2026-12-03: `place` and `via` take `rel: 'otherHand' | 'prop' |
  'otherProp'` (the other hand, the event's own prop, the prop the other
  hand threw last) and a circle `round` with the same values. The offset
  is in the hand's mirrored frame. buildSim builds the pattern without
  them, finds each reference at the point's moment, and builds it again;
  one pass, so a point measured from another such point takes where that
  one would have been. A way with such a point is timed by its anchors'
  `t`, so the hand is beside the prop when the prop is there.
- Also left open: what happens outside the cycle. A start, where the props
  rest in the hands and the throws begin (the pattern does not start in the
  air), and events beyond throw and catch: a drop (a prop not caught,
  falling), a pick-up, arranging the props in a hand. They tie to the video
  analysis, which could replay a clip on the juggler with the body's moves
  taken from the pose. The likely shape is more anchors for a hand
  (`'pickup' | 'drop'`) and a start before the cycle that rules can select
  (`{ phase: 'start' }`), resolved by the same compiler.
  Smaller follow-ups are tracked in `doc/animator-ideas.md`.
