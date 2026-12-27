# Built-in animation review cases

The [seeded animation tests](../apps/web/src/lib/builtinAnimations.test.ts)
track outstanding warnings in `KNOWN_WARNINGS`. Remove a case when its
warning clears. Use these examples to decide where a fix belongs.

## C. Engine defaults

Check that a hold carries momentum through the catch (Box), a 1 moves
smoothly between hands (441), and the scoop scales with throw height
(Five Ball Shower). Fix motion shared by many tricks in the engine.

## D. Collisions

Check arm clearance during a change of crossing order (Mills Mess) and
prop clearance when two throws cross together (Swap Box). Test both
sides. An automatic adjustment should leave explicit choreography intact.

## E. Reusable moves

Use [selected moves](../packages/animator-presets/src/moves.ts) when
only some throws change. A crossunder places the throw across the body
and routes the elbow underneath. A slam approaches from above with the
palm down. A split multiplex changes how the selected props separate.
