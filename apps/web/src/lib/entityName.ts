import i18n from '../i18n'
import { capitalizeFirst } from './translationText'

export type EntityName =
  | 'plan'
  | 'routine'
  | 'log'
  | 'trick'
  | 'list'
  | 'goal'
  | 'post'
  | 'session'
  | 'link'
  | 'tag'
  | 'run'
  | 'schedule'
  | 'relation'

export function entityName(
  entity: EntityName,
  count: number,
  capitalization: 'sentence' | 'title' = 'sentence',
): string {
  const name = i18n.t(`entityNames.${entity}`, { count })
  if (capitalization === 'sentence') return name
  return capitalizeFirst(name)
}
