import { Group, Progress, Text, Tooltip } from '@mantine/core'
import type { ReactNode } from 'react'
import { achievedColor, partialColor, partialTextColor } from '../colors'
import { useTranslation, Trans } from 'react-i18next'
import { noun, type Noun } from '../lib/noun'

const pct = (f: number) => Math.round(f * 100)

/**
 * The two completion measures of a set of goals (a list's) in one bar:
 * the solid part is the share of goals achieved, the lighter part on top
 * of it how much closer the unfinished goals have got.
 */
export function CompletionProgress({
  total,
  relative,
  size = 'md',
  withLabel = true,
  note,
  counting = 'goal',
}: {
  total: number
  relative: number
  size?: 'sm' | 'md' | 'lg'
  withLabel?: boolean
  /** More to say on the labels' line, such as how many goals are achieved. */
  note?: ReactNode
  /** What is counted, in the tooltips and for a screen reader: goals for a list, entries for a plan. */
  counting?: Noun
}) {
  const { t } = useTranslation()
  const nouns = noun(counting, 2)
  const extra = Math.max(0, relative - total)
  return (
    <div>
      <Progress.Root size={size}>
        <Tooltip
          label={t('practice.completionProgress.pctNounAchieved', {
            pct: pct(total),
            noun: nouns,
          })}
        >
          <Progress.Section
            value={total * 100}
            color={achievedColor}
            aria-label={t('practice.completionProgress.nounAchieved', { noun: nouns })}
          />
        </Tooltip>
        <Tooltip
          label={t('practice.completionProgress.pctWayCounting', {
            pct: pct(relative),
            noun: nouns,
          })}
        >
          <Progress.Section
            value={extra * 100}
            color={partialColor}
            aria-label={t('practice.completionProgress.progressOpenNoun', { noun: nouns })}
          />
        </Tooltip>
      </Progress.Root>
      {withLabel ? (
        <Group gap="sm" mt={4}>
          <Text size="xs" c="dimmed">
            <Text span fw={700} c={achievedColor}>
              {pct(total)}%
            </Text>{' '}
            {t('practice.completionProgress.complete')}
          </Text>
          <Text size="xs" c="dimmed">
            <Trans
              i18nKey="practice.completionProgress.ofTheWay"
              values={{ pct: pct(relative) }}
              components={{ pct: <Text span fw={700} c={partialTextColor} /> }}
            />
          </Text>
          {note}
        </Group>
      ) : null}
    </div>
  )
}
