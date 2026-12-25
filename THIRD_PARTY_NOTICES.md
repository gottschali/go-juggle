# Third-party notices

Go Juggle's own code is under the [PolyForm Noncommercial License](LICENSE.md).
The files below are, or derive from, the work of others. Their terms apply to
them instead of ours. Dependencies installed by Go and pnpm are not listed; each
carries its own license.

## Code

| Files | From | License |
| --- | --- | --- |
| `pkg/siteswap/primegraph.go`, `search.go`, `search_work.go`, `testdata/jprime/` | [jprime](https://github.com/jkboyce/jprime) | MIT, below |
| `pkg/siteswap/passing_interface.go`, `internal/builtin/data/named-four-handed-siteswaps.txt`, `pkg/siteswap/testdata/named_siteswaps.csv` | [CompatSiteswaps](https://github.com/ckaestne/CompatSiteswaps) | MIT, below |
| `packages/jif-io/src/jlHands.ts`, `packages/animator-presets/data/`, `packages/animator-core/fixtures/jml/` | [Juggling Lab](https://github.com/jkboyce/jugglinglab), Copyright 2002-2026 Jack Boyce and the Juggling Lab contributors | [GPL-2.0](https://github.com/jkboyce/jugglinglab/blob/main/COPYING.txt) |
| `packages/jif-io/fixtures/jif/` | [passist](https://github.com/helbling/passist) by Christian Helbling | [GPL-3.0](https://github.com/helbling/passist/blob/main/LICENSE) |
| The club's shape and dimensions in `packages/animator-three/src/props.ts` | [parameterized_club](https://github.com/kilian-m/parameterized_club) by kilian-m, redrawn as a lathe profile | [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) |
| `apps/web/public/mockServiceWorker.js` | [Mock Service Worker](https://github.com/mswjs/msw) | MIT |
| `.claude/skills/mantine-*` | [mantinedev/skills](https://github.com/mantinedev/skills) | MIT |

## Pictures and models

| Files | From | License |
| --- | --- | --- |
| `apps/web/public/models/mannequin.glb` | [Wooden Mannequin](https://grab3d.com/models/characters/stylized-mannequin/) from Grab3D, simplified | CC0 |
| `apps/web/public/mountains/` | Wikimedia Commons | The artist and license of each are in `apps/web/public/data/mountain-siteswaps.json` |
| `apps/web/public/flags/` | Coats of arms of Swiss cantons and towns, from Wikimedia Commons (the towns through `cmd/fetchcoats`) | Public domain as official works ([PD-Coa-Switzerland](https://commons.wikimedia.org/wiki/Template:PD-Coa-Switzerland)). Some drawings are tagged CC BY or CC BY-SA by their uploader, as stated on their Commons pages. Swiss law restricts the use of coats of arms regardless of copyright |
| `apps/web/src/assets/lists/four-handed-siteswaps.webp` | [Cmitasch](https://commons.wikimedia.org/wiki/File:Juggling_Clubs_Manuel_and_Christoph_Mitasch_11_club_passing.jpg), cropped | CC BY-SA 3.0 |
| `apps/web/src/assets/lists/early-egyptian-juggling-art.jpg` | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Early_Egyptian_juggling_art.jpg) | Public domain |
| `apps/web/src/content/blog/images/` | Credited in each post | As credited |
| `apps/web/public/brand/` | ETH Student Project House | Its logo, all rights reserved |

## Text and data

- Blog posts (`apps/web/src/content/blog/`) belong to the author each one names.
- Glossary quotes from the [Juggling Wiki](https://juggle.fandom.com) are CC BY-SA.
- `internal/builtin/data/` holds facts (names, siteswaps, difficulties, links)
  collected from [Library of Juggling](https://libraryofjuggling.com/),
  [The Passing Zone](https://passing.zone/) and
  [Juggling Records](https://www.juggling-records.com/).

## MIT license texts

### jprime

Copyright (c) 2023 Jack Boyce

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

### CompatSiteswaps

Copyright (c) 2015-2026 Christian Kästner

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
