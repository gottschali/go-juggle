// Sets of icons looked up by a name or a kind from the data, where icons.ts
// has one name per meaning. Apart from it because a set carries all its
// icons wherever one is used: the header and navigation, in the first load
// of every page, take theirs from icons.ts and do without these.

import type { Icon } from '@phosphor-icons/react'
import { AndroidLogoIcon } from '@phosphor-icons/react/dist/icons/AndroidLogo'
import { AppleLogoIcon } from '@phosphor-icons/react/dist/icons/AppleLogo'
import { BookOpenIcon } from '@phosphor-icons/react/dist/icons/BookOpen'
import { BirdIcon } from '@phosphor-icons/react/dist/icons/Bird'
import { BugIcon } from '@phosphor-icons/react/dist/icons/Bug'
import { EyeIcon } from '@phosphor-icons/react/dist/icons/Eye'
import { InfoIcon } from '@phosphor-icons/react/dist/icons/Info'
import { LightbulbIcon } from '@phosphor-icons/react/dist/icons/Lightbulb'
import { WarningIcon } from '@phosphor-icons/react/dist/icons/Warning'
import { WarningCircleIcon } from '@phosphor-icons/react/dist/icons/WarningCircle'
import { WarningOctagonIcon } from '@phosphor-icons/react/dist/icons/WarningOctagon'
import { VideoCameraIcon } from '@phosphor-icons/react/dist/icons/VideoCamera'
import { CompassIcon } from '@phosphor-icons/react/dist/icons/Compass'
import { FireIcon } from '@phosphor-icons/react/dist/icons/Fire'
import { GoogleChromeLogoIcon } from '@phosphor-icons/react/dist/icons/GoogleChromeLogo'
import { HeartIcon } from '@phosphor-icons/react/dist/icons/Heart'
import { LightningIcon } from '@phosphor-icons/react/dist/icons/Lightning'
import { ListBulletsIcon } from '@phosphor-icons/react/dist/icons/ListBullets'
import { NumberThreeIcon } from '@phosphor-icons/react/dist/icons/NumberThree'
import { NumberCircleZeroIcon } from '@phosphor-icons/react/dist/icons/NumberCircleZero'
import { NumberCircleOneIcon } from '@phosphor-icons/react/dist/icons/NumberCircleOne'
import { NumberCircleTwoIcon } from '@phosphor-icons/react/dist/icons/NumberCircleTwo'
import { NumberCircleThreeIcon } from '@phosphor-icons/react/dist/icons/NumberCircleThree'
import { NumberCircleFourIcon } from '@phosphor-icons/react/dist/icons/NumberCircleFour'
import { NumberCircleFiveIcon } from '@phosphor-icons/react/dist/icons/NumberCircleFive'
import { NumberCircleSixIcon } from '@phosphor-icons/react/dist/icons/NumberCircleSix'
import { NumberCircleSevenIcon } from '@phosphor-icons/react/dist/icons/NumberCircleSeven'
import { NumberCircleEightIcon } from '@phosphor-icons/react/dist/icons/NumberCircleEight'
import { NumberCircleNineIcon } from '@phosphor-icons/react/dist/icons/NumberCircleNine'
import { SparkleIcon } from '@phosphor-icons/react/dist/icons/Sparkle'
import { StarIcon } from '@phosphor-icons/react/dist/icons/Star'
import { TargetIcon } from '@phosphor-icons/react/dist/icons/Target'
import { TrophyIcon } from '@phosphor-icons/react/dist/icons/Trophy'
import { TriangleIcon } from '@phosphor-icons/react/dist/icons/Triangle'
import { UsersThreeIcon } from '@phosphor-icons/react/dist/icons/UsersThree'
import { WatchIcon } from '@phosphor-icons/react/dist/icons/Watch'
import { WindowsLogoIcon } from '@phosphor-icons/react/dist/icons/WindowsLogo'
import { FirefoxIcon } from './components/FirefoxIcon'
import { MultiplexIcon } from './components/ConceptIcons'
import { cameraViewIcon, FrontFigureIcon, SideFigureIcon } from './components/CameraViewIcons'
import {
  BallPropIcon,
  BouncePropIcon,
  ClubPropIcon,
  DiaboloPropIcon,
  HoopPropIcon,
  PlatePropIcon,
  PoiPropIcon,
  RingPropIcon,
} from './components/PropIcons'
import type { PropKind } from './lib/props'

/** Each kind of prop's icon, for the prop picker and wherever a prop is shown. */
export const propIcons: Record<PropKind, Icon> = {
  balls: BallPropIcon,
  clubs: ClubPropIcon,
  rings: RingPropIcon,
  diabolo: DiaboloPropIcon,
  poi: PoiPropIcon,
  hoop: HoopPropIcon,
  bounce: BouncePropIcon,
  plates: PlatePropIcon,
  other: TriangleIcon,
}

/** The icons available to Markdown through `![](icon:apple)` and similar references. */
export const markdownIcons = new Map<string, Icon>([
  // A callout's kind (lib/markdown), before its title
  ['callout-note', InfoIcon],
  ['callout-tip', LightbulbIcon],
  ['callout-important', WarningCircleIcon],
  ['callout-warning', WarningIcon],
  ['callout-caution', WarningOctagonIcon],
  ['apple', AppleLogoIcon],
  ['safari', CompassIcon],
  ['android', AndroidLogoIcon],
  ['chrome', GoogleChromeLogoIcon],
  ['firefox', FirefoxIcon],
  ['windows', WindowsLogoIcon],
  ['watch', WatchIcon],
])

/**
 * The icons a list can pick, keyed by the Phosphor name stored in
 * trick_lists.icon. A curated set rather than every Phosphor icon, so the
 * bundle only carries these.
 */
export const listIcons: Record<string, Icon> = {
  ListBullets: ListBulletsIcon,
  Star: StarIcon,
  Fire: FireIcon,
  Heart: HeartIcon,
  Lightning: LightningIcon,
  Trophy: TrophyIcon,
  Target: TargetIcon,
  Sparkle: SparkleIcon,
  Multiplex: MultiplexIcon,
  BookOpen: BookOpenIcon,
  NumberThree: NumberThreeIcon,
  UsersThree: UsersThreeIcon,
  NumberCircleZero: NumberCircleZeroIcon,
  NumberCircleOne: NumberCircleOneIcon,
  NumberCircleTwo: NumberCircleTwoIcon,
  NumberCircleThree: NumberCircleThreeIcon,
  NumberCircleFour: NumberCircleFourIcon,
  NumberCircleFive: NumberCircleFiveIcon,
  NumberCircleSix: NumberCircleSixIcon,
  NumberCircleSeven: NumberCircleSevenIcon,
  NumberCircleEight: NumberCircleEightIcon,
  NumberCircleNine: NumberCircleNineIcon,
}

/** The animator's points of view. */
export const FrontViewIcon = cameraViewIcon('FrontViewIcon', FrontFigureIcon, VideoCameraIcon)
export const SideViewIcon = cameraViewIcon('SideViewIcon', SideFigureIcon, VideoCameraIcon)
export const JugglersViewIcon = cameraViewIcon('JugglersViewIcon', EyeIcon, VideoCameraIcon)
export const FrogViewIcon = cameraViewIcon('FrogViewIcon', BugIcon, VideoCameraIcon)
export const BirdViewIcon = cameraViewIcon('BirdViewIcon', BirdIcon, VideoCameraIcon)
