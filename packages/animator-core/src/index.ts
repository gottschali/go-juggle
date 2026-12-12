export { default as ORBIT_COLORS } from './orbitColors.json'
export type {
  Vec3,
  ChoreoEvent,
  ChoreoFn,
  FlightSeg,
  CarrySeg,
  Segment,
  Ball,
  Sim,
  SimInput,
  SimThrow,
  Preset,
} from './types'
export { gcd, lcm } from './math'
export { buildSim, choreoBeat, DWELL_BEATS, MULTIPLEX_SPACING_CM, type BuildSimResult } from './sim'
export { dwellPctToBeats, dwellBeatsToPct } from './dwell'
export { simInputFromLadder, type LadderInput } from './ladder'
export {
  BODY,
  bodyFor,
  reachOf,
  reachingShoulder,
  HUMAN_PROPORTIONS,
  HAND_HOME_Z,
  IK_MARGIN_CM,
  type Body,
  type BodyProportions,
} from './body'
export { eventsFromChoreo, choreoFromEvents, type EventChoreo } from './eventChoreo'
export {
  crEval,
  lerp3,
  sampleSeg,
  sampleTrack,
  flightVel,
  carryDebug,
  type CarryDebug,
  type CarryHandle,
  G,
  MAX_TANGENT_OFFSET_CM,
} from './curve'
export {
  sampleOrientation,
  spinTurnsForHeight,
  SPIN_AXIS_LATERAL,
  QUAT_IDENTITY,
  type Quat,
} from './orientation'
export {
  checkContinuity,
  checkBallisticResidual,
  checkHandEqualsProp,
  checkSeamlessLoop,
  checkReachBudget,
  checkHandSpeed,
  checkCarryVelocityMatch,
  checkPropCollision,
  REACH_BUDGET_CM,
  MAX_HAND_SPEED_CM_S,
  COLLISION_DIST_CM,
  type Violation,
} from './invariants'
