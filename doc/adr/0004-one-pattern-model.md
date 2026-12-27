# ADR 0004: Shared pattern model

Accepted · 2026-10-29 · #51, #291, #290

Compile each notation to throws with a start time, height and destination
hand. Validate landings per hand and beat because the average height
alone misses collisions. Expand mirrors and empty beats before analysis.

A state counts future landings per hand and beat. Repeated states mark
composition boundaries. Ground states fill the earliest available catches.

Keep the linear vanilla implementation for search. Check it against the
general model wherever both apply.
