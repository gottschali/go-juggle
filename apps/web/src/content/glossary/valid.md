---
title: Valid
short: A juggling pattern that can be juggled.
icon: ValidTermIcon
---

For standard siteswaps no two props land on the same beat.
For example, 531 is valid, but 532 is not, since its 3 and 2 land together.

531:
```ladder
531
```

532:
```ladder
532
```

To account for multiplex this has to be generalized,
at each beat the number of props that land must be tossed again.

```ladder
5[33]1
```
