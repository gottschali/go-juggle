import { PlzIcon } from '../../icons'
import { practiceBadges } from '../../lib/practiceBadges'
import badgeArt from './badge-art.png'
import classes from './ProfileBadges.module.css'

export function BadgeArt({ index }: { index: number }) {
  if (practiceBadges[index]?.[0] === 'first-map-pin') {
    return (
      <div className={`${classes.art} ${classes.mapArt}`} aria-hidden="true">
        <PlzIcon size={32} weight="duotone" />
      </div>
    )
  }

  return (
    <div
      className={classes.art}
      aria-hidden="true"
      style={{
        backgroundImage: `url(${badgeArt})`,
        backgroundPositionX: -48 * index,
        backgroundSize: 'auto 48px',
      }}
    />
  )
}
