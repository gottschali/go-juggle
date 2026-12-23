---
title: The Average Rule & Rearrangeability
summary: The average test is a necessary condition to recognize siteswaps. What is less known is that any sequence with a whole average can be rearranged into a juggling pattern.
published: 2026-12-23
author: excitedstate
tags: [theory]
pinned: false
visibility: unlisted
notify: Collaboration Blog Post with @ExcitedState about the Average theorem
related: [app:explorer, app:transform, /help/glossary/average-theorem]
---

## The Average Rule

The “Average Rule” is a siteswap principle known to most jugglers: the number of objects in a pattern is equal to its average throw.
That is, the sum of all its throws, divided by the period.
Usually, we just take that fact for granted, but why is it true?
We’ll take a little tangent to demonstrate.
In any siteswap, you can swap the starting positions of two throws, while keeping their end points the same, and receive another valid siteswap.
We can write this slightly more formally as:

For two throws $a$ and $b$ that are $k$ places apart, written as $(\dots, a, \dots, b, \dots)$, you may create $(\dots, b+k, \dots, a-k, \dots)$ (as long as $a-k \ge 0$).

For example, when you swap the second and third throws of [97531](siteswap:97531) (beats 1 and 2 in the diagram below), you end up with [96631](siteswap:96631).
One important fact is that using only this transformation, you can change any siteswap into any other siteswap that has the same period and number of objects.

```swaps
97531
```

So, logically, since swapping throws never changes the pattern’s average (one throw increases and the other decreases, always by the same amount), we know that every pattern with the same period and number of objects must also have the same average.
Since the average of the base pattern is always the same as the number of objects (111 averages to 1, 33 averages to 3, and so on), we know that the average of a pattern must be the same as the number of objects it has.

There are, of course, multiple ways to show this.
One way to derive the rule algebraically is shown [here](https://drive.google.com/file/d/1QXS119KGfnqTpkDyh_LUrlNfwpufG27e/view?usp=sharing).
We should also note that the rule isn’t a way to test validity.
If a set of numbers doesn’t average nicely (to a non-decimal number), then it definitely isn’t valid.
But some sets can average nicely and still be invalid.
Which brings us to our next idea:

## Rearrangeability

There’s a principle related to the average that isn’t quite as well-known: any set of numbers that averages nicely (ie. to an integer) can be rearranged into a valid pattern.
This one is a little harder to justify, but there are a few different proofs showing that it’s true.
Interestingly, one of them was made by a mathematician, Marshall Hall Jr., who didn’t even know it could apply to juggling.
In fact, it was written before siteswap had even been conceived of![^hall]

> [!TIP] Try it
> Input a sequence of numbers and see how they can be rearranged to a siteswap if their average is a whole number.
>
> ```rearrange
> 456
> ```

Knowing that some invalid patterns can be reorganized into valid ones, we can categorize them: not all invalid patterns are equally invalid.
Some sets of throws are actually valid in multiple arrangements, like the three-ball patterns [630](siteswap:630) and [603](siteswap:603).
Should we consider these patterns ‘more valid’ than others?
You can decide for yourself.

[^hall]: Marshall Hall Jr., [A combinatorial problem on abelian groups](https://doi.org/10.1090/S0002-9939-1952-0050579-7), Proceedings of the American Mathematical Society 3(4), 584–587, 1952.
