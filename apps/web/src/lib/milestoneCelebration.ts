import type { AchievementCandidate } from '../api/achievements'

const celebrations = new EventTarget()

export function onMilestoneCelebration(show: (achievements: AchievementCandidate[]) => void) {
  const listener = (event: Event) => {
    show((event as CustomEvent<AchievementCandidate[]>).detail)
    event.preventDefault()
  }
  celebrations.addEventListener('milestone', listener)
  return () => celebrations.removeEventListener('milestone', listener)
}

export function showMilestoneCelebration(achievements: AchievementCandidate[]) {
  return !celebrations.dispatchEvent(
    new CustomEvent('shared.milestone', { detail: achievements, cancelable: true }),
  )
}
