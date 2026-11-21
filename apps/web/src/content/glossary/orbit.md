---
title: Orbit
aliases: [orbits, site orbit, site orbits]
short: A cycle of a siteswap's throws, each landing where the next is thrown; 531 has two, the 5 and 1, and the 3, however many props share them.
icon: OrbitIcon
---

An orbit, more exactly a site orbit, is a cycle of the landing permutation: follow a throw to the beat it lands on, then the throw made there, and so on until you are back where you started. In 531 the 5 lands where the 1 is thrown and the 1 where the 5 is, so they are one orbit, and the 3 lands on its own beat, so it is another.

An orbit is a fact about the notation. It says which throws follow one another, and nothing about hands or props:

- **Several props can share an orbit.** A prop makes every throw of its orbit in turn, but the props in an orbit are the sum of its throws divided by the period $n$:

  $$
  \text{props in an orbit} = \frac{\sum a_i}{n}
  $$

  741 has a single orbit but four props, which is why colouring a diagram by orbit gives it one colour; colour by prop to tell them apart.

- **A prop's path is more than its orbit.** A prop also has a side. In an even pattern a prop can stay in one hand for ever, and in an odd one it swaps hands every time round, so the props of a single orbit need the full period to return to where they started.

- **Equal orbits are not the same orbit.** In 35223 the throws 3 2 at beats 0 and 3 and the throws 2 3 at beats 2 and 4 make two orbits of the same shape, so counting the distinct shapes finds one where there are two.

A siteswap with a single orbit is a monorb.
