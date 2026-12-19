// The levels of the Siteswap Game. Their patterns come from the original Java
// game (SebisSiteswapPackage): each ball count has a pool of short, valid
// siteswaps ("chunks") that are strung together at random. A human needs
// time on the low ball counts, so the first counts take several levels each,
// starting slow and getting quicker, before the next ball is added. The chunks are the original's data, kept as
// they were (a few appear twice, which just weights them).

import { throwHeight } from './engine'

export interface GameLevel {
  /** 1-based, as the player sees it. */
  number: number
  name: string
  /** Seconds between two throws: the game's pace, faster in later levels. */
  beatSeconds: number
  /** The props every chunk of the level is juggled with. */
  props: number
  /** The highest throw among the level's chunks. */
  maxHeight: number
  /** Valid siteswaps of `props` props, joined at random into the level's pattern. */
  chunks: string[]
  /** The fewest throws a generated pattern has; it may run two longer. */
  minThrows: number
}

const BALL_COUNT_DATA: { name: string; chunks: string[] }[] = [
  {
    name: 'Noob',
    chunks: [
      '3',
      '423',
      '441',
      '531',
      '45141',
      '5511',
      '6411',
      '4440',
      '46131',
      '55500',
      '63141',
      '461511',
    ],
  },
  {
    name: 'Beginner',
    chunks: [
      '4',
      '534',
      '53',
      '55514',
      '64514',
      '633',
      '56414',
      '66314',
      '74414',
      '75314',
      '73334',
      '55613',
      '57413',
      '75314',
      '63551',
      '63641',
      '64613',
      '66611',
      '73451',
      '6366151',
    ],
  },
  {
    name: 'Easy',
    chunks: [
      '5',
      '645',
      '744',
      '753',
      '663',
      '67345',
      '74635',
      '7733',
      '84445',
      '84535',
      '86335',
      '77722',
      '66661',
      '67363',
      '67561',
      '67741',
      '68344',
      '68551',
      '68641',
      '8448641',
      '64744',
      '74734',
      '88441',
      '97531',
      '94444',
      '97441',
      '95641',
    ],
  },
  {
    name: 'Intermediate',
    chunks: [
      '6',
      '756',
      '774',
      '855',
      '864',
      '77736',
      '78456',
      '78636',
      '85746',
      '86736',
      '88446',
      '95556',
      '96456',
      '96636',
      '97536',
      '77835',
      '78474',
      '79635',
      '79734',
      '88833',
      '99444',
      'b975316',
      'b97441',
      'b88441',
      '88888800',
    ],
  },
  {
    name: 'Hard',
    chunks: [
      '7',
      '867',
      '885',
      '966',
      '975',
      '88847',
      '89567',
      '89747',
      '96857',
      '97847',
      '99557',
      'a6667',
      'a8647',
      'a7567',
      '88883',
      '88973',
      '89585',
      '89963',
      '8a863',
      '96884',
      '96956',
      '96974',
      'db97531',
      'b9753',
      'b9663',
      'b9645',
      'b8844',
      'cc88441',
      'cc97441',
      'db97441',
      '999999900',
    ],
  },
  {
    name: 'Advanced',
    chunks: [
      '8',
      '978',
      '996',
      'a77',
      'a86',
      '99958',
      '9a678',
      '9a858',
      'a7968',
      'a8958',
      'aa668',
      'aa758',
      'b7778',
      'b7868',
      'b8678',
      'b8858',
      'b9668',
      'b9758',
      '99994',
      '99a57',
      '99a84',
      '9a696',
      '9a894',
      '9aa74',
      '9b677',
      '9b686',
      '9b974',
      'a8994',
      'aaa55',
      'ab685',
      'ab964',
      'c7777',
      'c7975',
      'c9955',
      'ca864',
      'aaaaaaaa00',
      '99999991',
    ],
  },
  {
    name: 'Pro',
    chunks: [
      '9',
      'aa7',
      'a89',
      'b88',
      'b97',
      'aaa69',
      'ab789',
      'ab969',
      'b8a79',
      'b9a69',
      'bb779',
      'bb869',
      'c8889',
      'c8979',
      'c9789',
      'c9969',
      'ca779',
      'ca869',
      'aaaa5',
      'aab68',
      'aab95',
      'ab9a5',
      'abb85',
      'ac797',
      'aca85',
      'b9b95',
      'bbb75',
      'bca75',
      'cab75',
      'cc777',
      'cc885',
      'cc966',
      'd8888',
      'db975',
      'aaaaaaaa1',
      'bbbbbbbbb00',
    ],
  },
  {
    name: 'Legend',
    chunks: [
      'a',
      'bb8',
      'c99',
      'ca8',
      'b9a',
      'bbb7a',
      'bc89a',
      'bca7a',
      'c9b8a',
      'cab7a',
      'cc88a',
      'cc97a',
      'd999a',
      'd9a8a',
      'da89a',
      'daa7a',
      'db88a',
      'db97a',
      'bbbb6',
      'bbca6',
      'bcab6',
      'bcc96',
      'bd8a8',
      'bdb96',
      'c9ca7',
      'cabb6',
      'caca6',
      'ccc77',
      'caca6',
      'cd889',
      'dbc86',
      'dd888',
      'dbc86',
      'ea8a8',
      'eab96',
      'eca86',
      'dbd8c94',
      'bbbbbbbbb1',
      'cccccccc31',
      'cccccccccc00',
    ],
  },
  {
    name: 'Juggod',
    chunks: [
      'b',
      'cab',
      'cc9',
      'daa',
      'db9',
      'ccc8b',
      'cd9ab',
      'cdb8b',
      'dac9b',
      'dbc8b',
      'dd99b',
      'dda8b',
      'eaaab',
      'eab9b',
      'eb9ab',
      'ebb8b',
      'ec99b',
      'eca8b',
      'cccc7',
      'ccd8a',
      'ccdb7',
      'cdbc7',
      'cdd89',
      'ce9aa',
      'ceca7',
      'dacc8',
      'dad9a',
      'dadb8',
      'dbdb7',
      'ddd88',
      'dec97',
      'eabc8',
      'ebbc7',
      'ec9c8',
      'eeaa7',
      'faaaa',
      'fdb97',
      'fda89',
      'fdb88',
      'cfcada5',
      'cfcc9c5',
      'ddddddddd22',
    ],
  },
]

/** The number of props a siteswap is juggled with: its average throw. */
function propsOf(siteswap: string): number {
  const sum = [...siteswap].reduce((total, c) => total + (throwHeight(c) ?? 0), 0)
  return sum / siteswap.length
}

/**
 * The levels in order: which ball count's pool, and the seconds per throw.
 * Three balls and four take three levels each, five and six two, and from
 * seven balls on each has one. Each ball count starts slower than the one
 * before ended, and speeds up within itself.
 */
const SCHEDULE: [group: number, beatSeconds: number][] = [
  [0, 2.0],
  [0, 1.7],
  [0, 1.4],
  [1, 1.6],
  [1, 1.4],
  [1, 1.2],
  [2, 1.3],
  [2, 1.1],
  [3, 1.2],
  [3, 1.0],
  [4, 1.1],
  [5, 1.0],
  [6, 0.9],
  [7, 0.8],
  [8, 0.7],
]

const ROMAN = ['', ' II', ' III']

export const LEVELS: GameLevel[] = SCHEDULE.map(([group, beatSeconds], i) => {
  const data = BALL_COUNT_DATA[group]
  // Which level this is among those of the same ball count.
  const repeat = SCHEDULE.slice(0, i).filter(([g]) => g === group).length
  return {
    name: `${data.name}${ROMAN[repeat]}`,
    chunks: data.chunks,
    beatSeconds,
    number: i + 1,
    // The first chunk of a pool is the plain fountain of its ball count (3, 4, 5, ... b).
    props: propsOf(data.chunks[0]),
    maxHeight: Math.max(...data.chunks.flatMap((c) => [...c].map((ch) => throwHeight(ch) ?? 0))),
    // The first two ball counts are short, to be learnt before they are long.
    minThrows: (group < 2 ? 4 : 8) + 2 * group + 2 * repeat,
  }
})

/**
 * Hardcore's help: like the other levels' but never coming back, so the hints
 * only fade as the run goes on.
 */
export const hardcoreAssist = (level: GameLevel): Assist =>
  ([3, 3, 2, 2, 2, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0] as const)[level.number - 1]

/**
 * How much help a level starts with, easing off as the levels go up:
 * 3 only the throws the walk allows can be keyed, 2 those are highlighted,
 * 1 the time to the next throw is marked, 0 nothing.
 */
export type Assist = 0 | 1 | 2 | 3
export const levelAssist = (level: GameLevel): Assist =>
  ([3, 3, 2, 3, 2, 2, 2, 1, 1, 1, 1, 0, 0, 0, 0] as const)[level.number - 1]

/** A random source returning a float in [0, 1), so tests can pass a seeded one. */
export type Random = () => number

const randomInt = (random: Random, min: number, max: number) =>
  min + Math.floor(random() * (max - min + 1))

/**
 * A level's siteswap for one play: chunks of the level, one or two copies at
 * a time, until it is as long as the level asks (10 to 12 throws in level 1,
 * two more with each level). Chunks of one level share a prop count, so
 * their concatenation is a valid siteswap too.
 */
export function generateLevelPattern(level: GameLevel, random: Random = Math.random): string {
  const target = randomInt(random, level.minThrows, level.minThrows + 2)
  let pattern = ''
  while (pattern.length < target) {
    const chunk = level.chunks[randomInt(random, 0, level.chunks.length - 1)]
    pattern += chunk.repeat(randomInt(random, 1, 2))
  }
  return pattern
}
