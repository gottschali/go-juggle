import type { ComponentType } from 'react'
import {
  buildSim,
  dwellPctToBeats,
  type LibraryEntry,
  type PathView,
  type SimInput,
} from '@gojuggle/animator-core'
import {
  ReverseModifierIcon,
  CrossedArmsModifierIcon,
  MirrorIcon,
  InvertedHandStyleIcon,
  ClawHandStyleIcon,
  PenguinHandStyleIcon,
  CrossunderMoveIcon,
  MiddlecolumnMoveIcon,
  CrossoverMoveIcon,
  SlamMoveIcon,
  TapMoveIcon,
  DragMoveIcon,
  SplitMoveIcon,
  CircleMoveIcon,
  CircleroundMoveIcon,
  HandoverMoveIcon,
  PeakcatchMoveIcon,
  BehindbackMoveIcon,
  MillsthrowMoveIcon,
  SwitcharmsMoveIcon,
  ArmswapMoveIcon,
  WimpyMoveIcon,
  OutsideMoveIcon,
  ReverseThrowMoveIcon,
} from '../icons'
import { MODIFIERS, MOVES, specFor, type MotionSettings } from '@gojuggle/animator-presets'

export const MODIFIER_ICONS: Record<string, ComponentType<{ size?: number }>> = {
  reverse: ReverseModifierIcon,
  crossed: CrossedArmsModifierIcon,
  mirror: MirrorIcon,
  inverted: InvertedHandStyleIcon,
  claw: ClawHandStyleIcon,
  penguin: PenguinHandStyleIcon,
}

const MOVE_ICONS: Record<string, ComponentType<{ size?: number }>> = {
  crossunder: CrossunderMoveIcon,
  middlecolumn: MiddlecolumnMoveIcon,
  crossover: CrossoverMoveIcon,
  slam: SlamMoveIcon,
  tap: TapMoveIcon,
  drag: DragMoveIcon,
  split: SplitMoveIcon,
  circle: CircleMoveIcon,
  circleround: CircleroundMoveIcon,
  handover: HandoverMoveIcon,
  peakcatch: PeakcatchMoveIcon,
  behindback: BehindbackMoveIcon,
  millsthrow: MillsthrowMoveIcon,
  switcharms: SwitcharmsMoveIcon,
  armswap: ArmswapMoveIcon,
  wimpy: WimpyMoveIcon,
  outside: ReverseThrowMoveIcon,
  overthetop: OutsideMoveIcon,
}

export function previewMotion(
  input: SimInput,
  motion: MotionSettings,
  dwellPct: number,
  tempo: number,
) {
  return buildSim(input, {
    dwellBeats: dwellPctToBeats(dwellPct),
    spec: specFor(input, motion),
    tempo,
  }).sim
}

/**
 * The view a move's picture (MoveGrid) shows it best from, where that is
 * not the front: behind the back is a move in depth.
 */
const TILE_VIEWS: Partial<Record<string, PathView>> = {
  behindback: 'top',
}

/** The library's moves, then the modifiers, as the grid shows them. */
export const LIBRARY_TILES: {
  id: string
  label: string
  note: string
  Icon: ComponentType<{ size?: number }>
  params?: LibraryEntry['params']
  kind: 'move' | 'modifier'
  view: PathView
}[] = [
  ...Object.entries(MOVES).map(([id, m]) => ({
    id,
    label: m.label,
    note: m.note ?? '',
    Icon: MOVE_ICONS[id],
    params: m.params,
    kind: 'move' as const,
    view: TILE_VIEWS[id] ?? 'front',
  })),
  ...Object.entries(MODIFIERS).map(([id, m]) => ({
    id,
    label: m.label,
    note: m.note,
    Icon: MODIFIER_ICONS[id],
    kind: 'modifier' as const,
    view: TILE_VIEWS[id] ?? 'front',
  })),
]
