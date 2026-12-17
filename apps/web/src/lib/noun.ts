import i18n from '../i18n'
import { capitalizeFirst } from './translationText'

/**
 * The nouns the UI names things by, each with its plural forms under
 * `nouns.<name>` in the translation file. Add one here and there rather
 * than a key for "Notes" next to one for "Note".
 */
export type Noun =
  | 'account'
  | 'ball'
  | 'day'
  | 'entry'
  | 'goal'
  | 'guest'
  | 'hand'
  | 'height'
  | 'link'
  | 'list'
  | 'log'
  | 'mountain'
  | 'note'
  | 'orbit'
  | 'pattern'
  | 'plan'
  | 'post'
  | 'postalCode'
  | 'prerequisite'
  | 'prop'
  | 'record'
  | 'relatedTrick'
  | 'relation'
  | 'routine'
  | 'run'
  | 'schedule'
  | 'session'
  | 'state'
  | 'statistic'
  | 'step'
  | 'tag'
  | 'trick'
  | 'variation'
  | 'video'

/** "trick" or "tricks" by `count`; "Tricks" for a title or label. */
export function noun(
  name: Noun,
  count = 1,
  capitalization: 'sentence' | 'title' = 'sentence',
): string {
  const text = i18n.t(`nouns.${name}`, { count })
  return capitalization === 'sentence' ? text : capitalizeFirst(text)
}

/** "3 tricks", "1 trick". */
export function countOf(name: Noun, count: number): string {
  return i18n.t('common.countNoun', { count, noun: noun(name, count) })
}
