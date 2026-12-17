import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createElement, useEffect } from 'react'
import { claimBadgeAnnouncements, profileQueries } from '../api/profile'
import { practiceBadges } from '../lib/practiceBadges'
import classes from './useBadgeAnnouncements.module.css'
import i18next from 'i18next'

/** Celebrate newly earned badges on whichever page the user is using. */
export function useBadgeAnnouncements(userId: string | undefined) {
  const queryClient = useQueryClient()
  const { data, dataUpdatedAt } = useQuery(profileQueries.announcements(userId))

  useEffect(() => {
    if (!userId || !data?.length) return
    let canceled = false
    async function announce(pending: string[]) {
      const [toasts, { BadgeArt }] = await Promise.all([
        import('@mantine/notifications'),
        import('../pages/profile/BadgeArt'),
      ])
      if (canceled) return
      const claimed = await claimBadgeAnnouncements(pending)
      if (canceled) return
      const names = practiceBadges.filter(([id]) => claimed.includes(id)).map(([, name]) => name)
      if (names.length === 0) return
      void queryClient.invalidateQueries({ queryKey: profileQueries.highlights().queryKey })
      toasts.notifications.show({
        title: i18next.t('shared.newBadgesEarned', {
          defaultValue_one: 'Badge earned!',
          defaultValue_other: 'New badges earned!',
          count: names.length,
        }),
        icon: createElement(BadgeArt, {
          index: practiceBadges.findIndex(([id]) => claimed.includes(id)),
        }),
        classNames: { icon: classes.icon },
        message: names.join(', '),
        autoClose: 6500,
      })
    }
    void announce(data).catch(() => {
      // The next poll can pick up awards whose claim failed.
    })
    return () => {
      canceled = true
    }
  }, [data, dataUpdatedAt, queryClient, userId])
}
