import { practiceBadges } from '../../lib/practiceBadges'
import badgeArt from './badge-art.png'
import classes from './ProfileBadges.module.css'

export function BadgeArt({ index }: { index: number }) {
  return (
    <div
      className={classes.art}
      aria-hidden="true"
      style={{
        backgroundImage: `url(${badgeArt})`,
        backgroundPositionX: -48 * index,
        backgroundSize: `${practiceBadges.length * 48}px 48px`,
      }}
    />
  )
}
