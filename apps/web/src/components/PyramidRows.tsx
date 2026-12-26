import { Box, Group, Stack, Text } from '@mantine/core'
import { useTranslation } from 'react-i18next'
import { accentColor, achievedColor, dangerColor } from '../colors'
import { rowProgress, rowStatus, type PyramidRunState, type RowStatus } from '../lib/pyramid'

const statusKey = {
  done: 'plans.pyramid.statusDone',
  now: 'plans.pyramid.statusNow',
  next: 'plans.pyramid.statusNext',
  locked: 'plans.pyramid.statusLocked',
} as const

const rowOpacity: Record<RowStatus, number> = { done: 1, now: 1, next: 0.75, locked: 0.45 }

type Dot = 'made' | 'dropped' | 'open'

/**
 * Each rep of a row as a dot. Every attempt counts by default, so a drop
 * stays red in its place; strict, a drop restarts the row and the dots show
 * the made reps since.
 */
function rowDots(run: PyramidRunState, row: number): Dot[] {
  const attempts = run.result[row]?.attempts ?? []
  const progress = rowProgress(run, row)
  return Array.from({ length: run.rows[row].reps }, (_, k) => {
    if (run.strict) return k < progress ? 'made' : 'open'
    if (k >= attempts.length) return 'open'
    return attempts[k] ? 'made' : 'dropped'
  })
}

/**
 * A pyramid as a dot grid: one row per step, one dot per rep, the long
 * top run above and the many short runs of the base below. With `live`,
 * each row says where it stands (done, now, next up, locked) and the next
 * rep is ringed; without, it is a preview of the rows a run would have.
 * The panel that drives a run is PyramidPanel.
 */
export function PyramidRows({ run, live = false }: { run: PyramidRunState; live?: boolean }) {
  const { t } = useTranslation()
  const top = run.rows.length - 1
  return (
    <Stack gap={6}>
      {run.rows
        .map((row, i) => {
          const status = rowStatus(run, i)
          const dots = rowDots(run, i)
          const next = live && status === 'now' ? rowProgress(run, i) : -1
          const attempts = run.result[i]?.attempts ?? []
          return (
            <Group key={i} gap="xs" wrap="nowrap">
              <Text size="xs" c="dimmed" w={32} ta="right">
                {t('plans.pyramid.reps', { reps: row.reps })}
              </Text>
              <Group
                gap={4}
                wrap="nowrap"
                justify="center"
                flex={1}
                // Only the dots fade, so the row's text keeps its contrast.
                style={{ opacity: live ? rowOpacity[status] : 1 }}
                role="img"
                aria-label={t('plans.pyramid.rowLabel', {
                  count: row.reps,
                  catches: row.catches,
                  made: attempts.filter(Boolean).length,
                  dropped: attempts.filter((a) => !a).length,
                  status: t(statusKey[status]),
                })}
              >
                {dots.map((dot, k) => (
                  <Box
                    key={k}
                    w={i === top ? 28 : 12}
                    h={12}
                    bg={
                      dot === 'made' ? achievedColor : dot === 'dropped' ? dangerColor : undefined
                    }
                    // The ring around the next rep takes the accent through currentColor.
                    c={accentColor}
                    style={{
                      borderRadius: 6,
                      border: '1px solid var(--mantine-color-default-border)',
                      outline: k === next ? '2px solid currentColor' : 'none',
                      outlineOffset: 1,
                    }}
                  />
                ))}
              </Group>
              <Stack gap={0} w={76} align="flex-end">
                <Text size="xs" fw={500}>
                  {t('plans.pyramid.catches', { count: row.catches })}
                </Text>
                {live ? (
                  <Text size="xs" c={status === 'now' ? accentColor : 'dimmed'}>
                    {t(statusKey[status])}
                  </Text>
                ) : null}
              </Stack>
            </Group>
          )
        })
        .reverse()}
    </Stack>
  )
}
