import type { Icon } from '@phosphor-icons/react'
import { BookOpenIcon } from '@phosphor-icons/react/dist/icons/BookOpen'
import { FireIcon } from '@phosphor-icons/react/dist/icons/Fire'
import { HeartIcon } from '@phosphor-icons/react/dist/icons/Heart'
import { LightningIcon } from '@phosphor-icons/react/dist/icons/Lightning'
import { ListBulletsIcon } from '@phosphor-icons/react/dist/icons/ListBullets'
import { NumberThreeIcon } from '@phosphor-icons/react/dist/icons/NumberThree'
import { SparkleIcon } from '@phosphor-icons/react/dist/icons/Sparkle'
import { StarIcon } from '@phosphor-icons/react/dist/icons/Star'
import { TargetIcon } from '@phosphor-icons/react/dist/icons/Target'
import { TrophyIcon } from '@phosphor-icons/react/dist/icons/Trophy'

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
  BookOpen: BookOpenIcon,
  NumberThree: NumberThreeIcon,
}
