---
title: Dual
aliases: [duals, self-dual]
short: The siteswap made by subtracting each throw from twice the number of props and reading the result backwards; the dual of 552 is 633.
---

> To find the dual of a siteswap, subtract each number in the sequence from twice the number of objects in the pattern, and read the resulting sequence backwards. This will always result in a valid pattern for the same number of objects. If the dual of pattern A is pattern B, the dual of pattern B is pattern A.[^fandom]

$$
d_i = 2n - a_{p-1-i} \quad \text{for } i = 0, \dots, p-1
$$
where $a_0 a_1 \dots a_{p-1}$ is the siteswap, $d_0 d_1 \dots d_{p-1}$ its dual, $p$ the period and $n$ the number of props.

When you subtract each number in the 4 object siteswap [552](siteswap:552) from 8 (twice the number of objects), you get [336](siteswap:336), and reading that sequence backwards you get another 4 object pattern: [633](siteswap:633). When you do the same thing with [633](siteswap:633), you get the pattern you started with: [552](siteswap:552).

## Self-Dual

A siteswap can be its own dual. For example, [666000](siteswap:666000), [62340](siteswap:62340), and all arithmetic progression siteswaps, such as [12345](siteswap:12345), [741](siteswap:741), and [9753](siteswap:9753), are self-dual.

## Ground State and Prime

The dual of a ground state siteswap is always a ground state siteswap, and the dual of a prime siteswap is always a prime siteswap.

## Negative Throws

If a siteswap contains a number greater than twice the number of objects in the pattern, its dual will contain a negative number, which means the dual isn't actually jugglable, but you can turn it into a non-negative pattern for a higher number of objects by adding a certain number to each number in the siteswap.

[^fandom]: Juggling Wiki, [Dual siteswaps](https://juggle.fandom.com/wiki/Dual_siteswaps), CC BY-SA.
