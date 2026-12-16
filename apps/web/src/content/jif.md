# JIF

The Juggling Interchange Format (JIF) is a proposed format to describe juggling patterns.
It describes a juggling pattern as JSON data: who juggles, with which hands, which props, and every throw from one hand to another over time.
Go Juggle uses it to pass patterns between animators,
and to support interoperability with other tools.

Other tools that support it:
- [passist](https://passist.org)
- [Passing Pattern Notations](https://notations.bonauer.me)

It is discussed on this [mailing list](https://groups.google.com/g/juggling-interchange-format).

## Schema

The format is defined by a JSON Schema: [/jif/schema.json](/jif/schema.json). Any JSON Schema validator that supports draft 2020-12 can check a document against it.

## An example

The three-ball cascade, the siteswap 3: the hands take turns, and every throw goes to the other hand three beats later.

```json
{
  "meta": { "name": "3 ball cascade" },
  "jugglers": [{ "position": [0, 0, 0], "lookAt": [0, 0, 1] }],
  "limbs": [
    { "juggler": 0, "type": "right hand" },
    { "juggler": 0, "type": "left hand" }
  ],
  "props": [
    { "color": "#228be6", "type": "ball" },
    { "color": "#fa5252", "type": "ball" },
    { "color": "#40c057", "type": "ball" }
  ],
  "repetition": { "period": 2 },
  "throws": [
    { "time": 0, "duration": 3, "from": 0, "to": 1, "label": "3" },
    { "time": 1, "duration": 3, "from": 1, "to": 0, "label": "3" }
  ]
}
```

## Fields

| Field                          | What it holds                                                                                                                                                                                                                     |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `jugglers`                     | Where each juggler stands (`position`) and the point they face (`lookAt`), in meters as `[x, y, z]` with y up. `[x, z]` is short for a point on the floor.                                                                        |
| `limbs`                        | The hands that throw and catch, each belonging to a juggler.                                                                                                                                                                      |
| `props`                        | Each prop's `type` (ball, club, ring, ...) and `color`.                                                                                                                                                                           |
| `throws`                       | One repetition of the pattern. Each throw has the beat it leaves the hand (`time`), its siteswap height in beats (`duration`), the throwing and catching limbs (`from`, `to`), and optionally the `prop` it throws and a `label`. |
| `repetition`                   | The `period` in beats after which the throws repeat, and optionally which limb and which prop take over each one's throws on the next repetition (`limbPermutation`, `propPermutation`).                                          |
| `timeStretchFactor`            | Scales time: 2 plays the pattern at half speed. 1 when left out.                                                                                                                                                                  |
| `meta`, `highLevelDescription` | The pattern's name, and the notation it was generated from (for example `{ "type": "vanillaSiteswap", "description": "531" }`).                                                                                                   |

Limbs, props and jugglers are referred to by their index in their list. Beyond what the schema says, a throw's limbs and prop have to exist, and the permutations have to be permutations of all limbs and all props. Older documents may give the period as a top-level `period`; it means `repetition.period`.
