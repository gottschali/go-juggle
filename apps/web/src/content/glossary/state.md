---
title: State
aliases: [states]
short: Landing schedule of the next beats, a 1 indicates a prop and 0 a free position.
icon: StateIcon
---

For example the state `10101` reads as

```text
beat  1 2 3 4 5
state 1 0 1 0 1
```
At beat 1 we have a `1` at the position.
This means there is a prop caught that needs to thrown again on this beat.


The holds `0` indicate the possible targets,
here we would have the options for a throw of value 1, 3, 5, 6, 7, or even higher but we usually restrict ourselves to a maximum height.
```text
beat  1 2 3 4 5
state 1 0 1 0 1 0 0 0 ...
        1   3   5 6 7 ...
```
Note that we can extend the state to the right with as many `0`s as we like.
`10101` is the same as `1010100`.

## Transition

Let's continue the above example and throw a 5.
This turns the `1` at the start into a `0` and the `0` at the destination into a `1`. After the throw we shift the state to the left since we move the next beat.
```text
beat  1 2 3 4 5
state 1 0 1 0 1 0 0 0 ...
                5
throw 0 0 1 0 1 1 0 0 ...
shift 0 1 0 1 1 0 0 ...
```
So the resulting state is `01011`.
Here a `0` is at the front which means no prop is caught at that beat and consequently also cannot be thrown.
So we only shift and get to the next state `1011`:
```
state 0 1 0 1 1
shift 1 0 1 1
```


You can test all of this interactively in the [state graph app](app:graph).
It allows you to generate the state graphs for different configuration of number of props and maximum heights.
There you can also highlight and see which states a pattern visits.
Or click through the edges to pick the transitions yourself and find a juggling pattern this way by closing a cycle.

## Alternative Notation
Sometimes you see `x` as landing and `-` for free. as in 
`xx-x` is the same as `1101`.
The advantage of the digit notation is that it generalizes nicely for multiplex by allowing higher digits.
While we previously had at most one prop at a slot, the digit indicates how many props are at that position.
For example `222` is the state the duplex cascade [[33]](siteswap:[33]) visits.

The benefit of using `x-` is that a siteswap and a state cannot be confused since they aren't both strings of numbers.
The example state above `222` reads also a valid siteswap [2](siteswap:2).

