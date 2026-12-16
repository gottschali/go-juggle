---
title: Scramblable
short: Each permutation of the siteswap is also a valid siteswap.
---

For example you can permute [714](siteswap:714) to get the different pattern
[741](siteswap:741).
This pattern are scramblable, all their permutations are are either 714 or 741 in normalized form.

| permutation | normalized |
|------------|------------|
| 714        | 714        |
| 741        | 741        |
| 174        | 741        |
| 147        | 714        |
| 471        | 714        |
| 417        | 741        |


[531](siteswap:531) on the other hand is not scramblable,
the permuation `513` is not a valid siteswap.


All period 1 and 2 siteswaps are trivially scramblable since the only other permutation is a cyclic rotation of the original siteswap.

A siteswap $a_0 a_1 \dots a_{n-1}$ is scramblable exactly when all its throws are congruent modulo its period:

$$
a_i \equiv a_j \pmod{n} \quad \text{for all } i, j
$$
