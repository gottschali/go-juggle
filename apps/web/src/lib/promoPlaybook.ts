import {
  buildSim,
  dwellPctToBeats,
  eventsFromChoreo,
  joinRoutine,
  PROP_SPINS,
  simInputFromLadder,
  spinTurns,
  startClock,
  type Routine,
  type RoutineThrows,
  type Sim,
} from '@gojuggle/animator-core'
import { specFor } from '@gojuggle/animator-presets'
import { endingOf, type Ending, type Act } from '@gojuggle/animator-three'
import { callGo } from '@gojuggle/siteswap-core'
import animations from '../../../../internal/builtin/data/libraryofjuggling-animation.json' with { type: 'json' }
import { fetchLadder } from '../api/siteswap'
import type { TrickAnimation } from '../api/types'
import { animatorPropColors } from '../colors'
import { type AnimatorSettings, fromTrickAnimation, motionSettingsOf } from './animatorSettings'
import type { ThrowSound } from './propSounds'

/** One scene of the promotion video: a pattern, how it is juggled, and with what. */
export interface PromoScene {
  label: string
  pattern: string
  beats: number
  /** What is changed on the animator's settings, or on those of the library's `trick`. */
  settings?: Partial<AnimatorSettings>
  trick?: string
  /** The props' colors, by their place in animatorPropColors: the scene's before where left out. */
  colors?: number[]
  /** Whether the props paint their paths. */
  traces?: boolean
  camera?: Act['camera']
}

const { club, ring } = PROP_SPINS
const clubs = { prop: 'club' } as const
const rings = { prop: 'ring' } as const

// Separate the throws into Chops in depth, and widen the columns as
// more props arrive. Coordinates are centimetres relative to the juggler.
function scoop(release: number, catchX: number, depth = 0) {
  return eventsFromChoreo((hand) => {
    const side = hand === 0 ? 1 : -1
    return {
      thr: [side * release, depth, 100],
      cat: [side * catchX, 0, 100],
      carryVia: [],
      emptyVia: [[side * 22, 0, 108]],
    }
  }, 2)
}

/** The playbook, in order. The last scene releases its props after its specified number of beats. */
export const PLAYBOOK: PromoScene[] = [
  { label: 'Cascade', colors: [0], pattern: '3', beats: 6 },
  {
    label: 'Claws',
    camera: { turn: 25, tilt: 8 },
    pattern: '3',
    beats: 6,
    settings: { modifiers: ['claw'], choreo: scoop(7, 33, -12) },
  },
  { label: 'Chops', camera: { turn: -20 }, pattern: '3', beats: 6, trick: '3balltricks/Chops' },
  { label: 'Cascade', pattern: '3', beats: 3 },
  {
    label: 'Mills Mess',
    colors: [0, 1, 2],
    traces: true,
    pattern: '3',
    beats: 10,
    trick: '3balltricks/MillsMess',
  },
  {
    label: 'Reverse Mills Mess',
    // Keep the right arm underneath as the crossing reverses.
    settings: { rules: [{ select: { hand: 0 }, ops: [{ op: 'elbow', elbow: 'under' }] }] },
    camera: { turn: -25, drift: 50 },
    pattern: '3',
    beats: 6,
    trick: '3balltricks/ReverseMillsMess',
  },
  {
    label: 'Reverse Mills Mess, clubs',
    colors: [4, 5, 6],
    camera: { turn: 20, tilt: 10 },
    pattern: '3',
    beats: 6,
    trick: '3balltricks/ReverseMillsMess',
    settings: clubs,
  },
  {
    label: 'Flats',
    camera: { tilt: 20 },
    pattern: '3',
    beats: 8,
    trick: '3balltricks/ReverseMillsMess',
    settings: { ...clubs, spin: club.flat },
  },
  { label: 'Singles', camera: { turn: 60 }, pattern: '3', beats: 4, settings: clubs },
  {
    label: 'Doubles',
    camera: { turn: 50 },
    pattern: '3',
    beats: 5,
    settings: { ...clubs, tempo: 3.2, spin: { ...club.normal, turns: 2 } },
  },
  {
    label: 'Triples',
    camera: { turn: 35 },
    pattern: '3',
    beats: 5,
    settings: { ...clubs, tempo: 2.6, spin: { ...club.normal, turns: 3 } },
  },
  {
    label: 'Halfs',
    camera: { turn: 60, tilt: 5 },
    pattern: '3',
    beats: 6,
    settings: { ...clubs, spin: { ...club.normal, turns: 0.5 } },
  },
  { label: 'Singles', pattern: '3', beats: 4, settings: clubs },
  {
    label: 'Rings',
    colors: [3, 9, 8],
    camera: { turn: 50 },
    pattern: '3',
    beats: 4,
    settings: rings,
  },
  {
    label: 'Flat fronts',
    camera: { turn: 15 },
    pattern: '3',
    beats: 6,
    settings: { ...rings, spin: ring.flatFront },
  },
  {
    label: 'Pancakes',
    camera: { turn: -20, tilt: 20 },
    pattern: '3',
    beats: 6,
    settings: { ...rings, spin: ring.pancake },
  },
  { label: 'Cascade', colors: [0, 1, 2], pattern: '3', beats: 3 },
  { label: 'Yo-Yo', pattern: '(4,2)', beats: 8, settings: { preset: 'yoyo' } },
  { label: 'Oy-Oy', pattern: '(4,2)', beats: 8, trick: '3balltricks/Oy-Oy' },
  {
    label: 'Box',
    camera: { eyes: true },
    traces: true,
    pattern: '(4,2x)(2x,4)',
    beats: 16,
    trick: '3balltricks/Box',
  },
  {
    label: 'Broken Box',
    camera: { turn: -20 },
    pattern: '(4,2x)*',
    beats: 8,
    trick: '3balltricks/BrokenBox',
  },
  { label: 'Box', pattern: '(4,2x)(2x,4)', beats: 4, trick: '3balltricks/Box' },
  {
    label: 'Inverted Box',
    camera: { turn: 15 },
    pattern: '(4,2x)(2x,4)',
    beats: 10,
    trick: '3balltricks/InvertedBox',
  },
  { label: 'Gattoplex', colors: [0, 1, 2, 3, 4, 5, 8, 9, 10, 11], pattern: '[54]24', beats: 6 },
  {
    label: 'Split duplex',
    camera: { turn: 20, tilt: 10 },
    pattern: '([44x],[44x])',
    beats: 8,
    settings: { choreo: scoop(16, 34) },
  },
  {
    label: '10 teapots, penguin catches',
    camera: { turn: -40, drift: 60 },
    pattern: 'a',
    beats: 16,
    settings: { prop: 'teapot', choreo: scoop(3, 42), modifiers: ['penguin'], tempo: 6.5 },
  },
]

const tricks = animations.tricks as Record<string, TrickAnimation>

export function settingsOf({ trick, settings }: PromoScene): AnimatorSettings {
  if (trick && !tricks[trick]) throw new Error(`the library has no trick ${trick}`)
  return { ...fromTrickAnimation(trick ? tricks[trick] : null), ...settings }
}

/** The scenes joined into one run, for buildSim. */
export async function joinScenes(scenes: PromoScene[]): Promise<Routine> {
  const steps = JSON.stringify(scenes.map(({ pattern, beats }) => ({ pattern, beats })))
  const [throws, ...ladders] = await Promise.all([
    callGo<RoutineThrows>((api) => api.routine(steps)),
    ...scenes.map((s) => fetchLadder(s.pattern, 'full')),
  ])
  return joinRoutine(
    throws,
    scenes.map((scene, i) => {
      const s = settingsOf(scene)
      const input = simInputFromLadder(ladders[i])
      return {
        period: input.period,
        spec: specFor(input, motionSettingsOf(s)),
        dwellBeats: dwellPctToBeats(s.dwellPct),
        tempo: s.tempo,
      }
    }),
  )
}

/** The scenes ready to play. */
export interface PromoRun {
  sim: Sim
  tempo: number
  acts: Act[]
  /** When each scene begins, in seconds from the start of the run played at a speed, and when the last one ends. */
  secondsAt(speed: number): number[]
  /** The final release and return to the opening pose. */
  ending: Ending
  /** What is heard on a beat. */
  soundsOn(beat: number): ThrowSound[]
}

const mod = (a: number, n: number) => ((a % n) + n) % n

export async function buildRun(scenes: PromoScene[]): Promise<PromoRun> {
  const { input, opts, starts, ends } = await joinScenes(scenes)
  if (opts.spec.problems.length) throw new Error(opts.spec.problems.join(', '))
  const { sim } = buildSim(input, { ...opts, minBeats: 0 })
  const settings = scenes.map(settingsOf)

  let colors = animatorPropColors
  const acts = scenes.map((scene, i): Act => {
    if (scene.colors) colors = scene.colors.map((c) => animatorPropColors[c])
    const { prop, spin } = settings[i]
    return {
      beat: starts[i],
      // the last goes on until the film ends
      until: Math.max(ends[i], i === scenes.length - 1 ? starts[i] + scene.beats : -Infinity),
      prop: {
        type: prop,
        colors,
        colorBy: 'prop',
        overrides: {},
        ...(spin && { spins: { [prop]: spin } }),
      },
      traces: scene.traces,
      camera: scene.camera,
    }
  })

  const end = starts[starts.length - 1] + scenes[scenes.length - 1].beats
  const ending = endingOf(sim, end, 1 / opts.tempo)
  const clock = startClock(sim)
  const STEP = 1 / 20
  const secondsTo = (beat: number) => {
    let s = 0
    for (let t = clock.beat; t < beat; t += STEP)
      s += Math.min(STEP, beat - t) / (t < 0 ? input.tempoAt!(t) : opts.tempo)
    return s
  }
  const played = [...starts.slice(1), end].map(secondsTo)
  played.push(played.at(-1)! + ending.over)

  return {
    sim,
    tempo: opts.tempo,
    acts,
    secondsAt: (speed) => [0, ...played.map((s) => clock.wait + s / speed)],
    ending,
    soundsOn(beat) {
      const { spin, prop, modifiers } =
        settings[
          Math.max(
            0,
            starts.findLastIndex((s) => s <= beat),
          )
        ]
      const at = beat < 0 ? beat : beat % input.fullPeriod
      return (beat < 0 ? input.entry! : input.throws)
        .filter((t) => t.beat === at)
        .filter((t) => t.tossed || t.height !== 2 || t.to !== t.hand) // a held 2 is no throw
        .map(({ hand, height }) => {
          const events = beat < 0 ? opts.spec.entry! : opts.spec.events
          const on = beat < 0 ? beat : mod(beat, opts.spec.cycle)
          return {
            hand,
            height,
            prop,
            turns: spin ? Math.abs(spinTurns(spin, height)) : 1,
            pose: events[hand].find((e) => e.beat === on)?.catchPose,
            reversed: modifiers.includes('reverse'),
          }
        })
    },
  }
}
