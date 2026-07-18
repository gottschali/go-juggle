export type { Vec3, ChoreoEvent, ChoreoFn, FlightSeg, CarrySeg, Segment, Ball, Sim, Preset } from './types'
export { orbitDecomposition, gcd, lcm } from './orbit'
export { buildSim } from './sim'
export { crEval, lerp3, sampleSeg, sampleTrack, flightVel, G, MAX_TANGENT_OFFSET_CM } from './curve'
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
  REACH_BUDGET_CM,
  MAX_HAND_SPEED_CM_S,
  type Violation,
} from './invariants'
