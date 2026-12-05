import { lazy, Suspense, useEffect, useState } from 'react'
import type { AchievementCandidate } from '../../api/achievements'
import { onMilestoneCelebration } from '../../lib/milestoneCelebration'

const MilestoneCelebration = lazy(() => import('./MilestoneCelebration'))

export function MilestoneCelebrationHost() {
  const [events, setEvents] = useState<AchievementCandidate[][]>([])
  useEffect(() => onMilestoneCelebration((event) => setEvents((queue) => [...queue, event])), [])

  const next = events[0]
  if (!next) return null
  return (
    <Suspense>
      <MilestoneCelebration
        key={next[0].sourceId}
        candidates={next}
        onClose={() => setEvents((queue) => queue.slice(1))}
      />
    </Suspense>
  )
}
