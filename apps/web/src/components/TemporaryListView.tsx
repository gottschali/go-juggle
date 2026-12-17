import {
  ActionIcon,
  Anchor,
  Button,
  Group,
  Stack,
  Table,
  Text,
  Title,
  Tooltip,
} from '@mantine/core'
import { BackIcon, CopyIcon, DoneIcon, SaveToListIcon, WarningIcon } from '../icons'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { parseVanillaThrows } from '../lib/siteswapNotation'
import type { TemporaryList } from '../lib/temporaryList'
import { SaveSiteswapsToListModal } from './SaveSiteswapsToListModal'
import { SiteswapLink } from './SiteswapLink'
import { warningColor } from '../colors'
import { StatusMark } from './StatusMark'
import { useTranslation, Trans } from 'react-i18next'
import i18next from 'i18next'
import { countOf } from '../lib/noun'

/** "3 balls, period 5" for a vanilla pattern, '' for anything else. */
function describePattern(pattern: string): string {
  const throws = parseVanillaThrows(pattern)
  if (!throws?.length) return ''
  const balls = throws.reduce((a, b) => a + b, 0) / throws.length
  return i18next.t('lists.temporaryList.countBallsPeriod', { count: balls, length: throws.length })
}

/**
 * A temporary list's page: its patterns, linking to Siteswap Info, with
 * actions to save them as a real list (when logged in) or copy them.
 */
export function TemporaryListView({ list }: { list: TemporaryList }) {
  const { t } = useTranslation()
  const loggedIn = Boolean(useCurrentUser().data)
  const [saving, setSaving] = useState(false)
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    await navigator.clipboard.writeText(list.patterns.join('\n'))
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <Stack gap="md">
      <Group justify="space-between" wrap="nowrap">
        <Group gap="xs" wrap="nowrap">
          {list.source ? (
            <Tooltip label={t('lists.temporaryList.backLabel', { label: list.source.label })}>
              <ActionIcon
                component={Link}
                to={list.source.href}
                aria-label={t('lists.temporaryList.backLabel', {
                  label: list.source.label,
                })}
              >
                <BackIcon size={16} />
              </ActionIcon>
            </Tooltip>
          ) : null}
          <Title order={4}>{list.title}</Title>
          <StatusMark
            icon={WarningIcon}
            color={warningColor}
            tooltip={t('lists.temporaryList.notSavedSave')}
          >
            {t('lists.temporaryList.unsaved')}
          </StatusMark>
        </Group>
        <Group gap={4} wrap="nowrap">
          <Button
            size="xs"
            variant="subtle"
            leftSection={copied ? <DoneIcon size={14} /> : <CopyIcon size={14} />}
            onClick={() => void copy()}
          >
            {copied ? t('common.copied') : t('lists.copy')}
          </Button>
          {loggedIn ? (
            <Button
              size="xs"
              leftSection={<SaveToListIcon size={14} />}
              onClick={() => setSaving(true)}
              disabled={list.patterns.length === 0}
            >
              {t('lists.temporaryList.saveList')}
            </Button>
          ) : (
            <Tooltip label={t('lists.temporaryList.logSaveList')}>
              <Button
                size="xs"
                component={Link}
                to="/apps/lists"
                variant="light"
                leftSection={<SaveToListIcon size={14} />}
              >
                {t('lists.temporaryList.saveList')}
              </Button>
            </Tooltip>
          )}
        </Group>
      </Group>
      {list.description ? (
        <Text size="sm" c="dimmed">
          {list.description}
        </Text>
      ) : null}
      <Text size="xs" c="dimmed">
        {list.source ? (
          <Trans
            i18nKey="lists.temporaryList.countPatternsFrom"
            count={list.patterns.length}
            values={{ source: list.source.label }}
            components={{
              anchor: (
                <Anchor component={Link} to={list.source.href} inherit>
                  {list.source.label}
                </Anchor>
              ),
            }}
          />
        ) : (
          countOf('pattern', list.patterns.length)
        )}
      </Text>
      <Table verticalSpacing={4} highlightOnHover>
        <Table.Tbody>
          {list.patterns.map((p, i) => (
            <Table.Tr key={`${i}-${p}`}>
              <Table.Td w={40} ta="right">
                <Text size="xs" c="dimmed">
                  {i + 1}
                </Text>
              </Table.Td>
              <Table.Td>
                <SiteswapLink pattern={p} />
              </Table.Td>
              <Table.Td>
                <Text size="xs" c="dimmed">
                  {describePattern(p)}
                </Text>
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      {saving ? (
        <SaveSiteswapsToListModal
          opened
          onClose={() => setSaving(false)}
          notations={list.patterns}
          defaultName={list.title}
          defaultDescription={list.description}
        />
      ) : null}
    </Stack>
  )
}
