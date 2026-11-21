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
export {
  buildSim,
  choreoBeat,
  DEFAULT_THROW_STYLE,
  DWELL_BEATS,
  INVERTED_HEIGHT_CM,
  MULTIPLEX_SPACING_CM,
  MULTIPLEX_SPREAD_CM,
  MULTIPLEX_STYLES,
  throwKey,
  type BuildSimResult,
  type MultiplexStyle,
  type ThrowStyle,
  type ThrowStyles,
} from './sim'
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
export {
  BONES,
  JOINTS,
  PARENT,
  elbowHint,
  palmUpRoll,
  PALM_TILT,
  restOffsets,
  side,
  solvePose,
  solveTwoBone,
  toeTipOffset,
  type FootTarget,
  type JointName,
  type JointState,
  type Pose,
  type PoseInput,
  type PoseRotations,
  type PosableJoint,
  type Side,
} from './skeleton'
export { qAxisAngle, qEuler, qFromTo, qInv, qMul, qRotate } from './vec'
export { eventsFromChoreo, choreoFromEvents, type EventChoreo } from './eventChoreo'
export {
  crEval,
  lerp3,
  sampleSeg,
  sampleTrack,
  sampleHandPose,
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
export {
  blendPose,
  gripAt,
  HAND_GRIP,
  HAND_POSES,
  HAND_STYLES,
  NEUTRAL_POSE,
  type HandPose,
  type HandStyle,
} from './pose'
