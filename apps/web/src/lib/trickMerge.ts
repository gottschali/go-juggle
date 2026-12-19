// Merging tricks that are one pattern (1663 and 6631, say, from an import):
// the fields the tricks disagree on are for the user to pick.

import type { Trick, TrickInput } from '../api/types'
import i18next from 'i18next'
import { noun } from './noun'
import { propLabels, type PropKind } from './props'

/** The fields a merge picks, one value each. */
export type MergeField = 'name' | 'siteswap' | 'description' | 'difficulty' | 'numProps' | 'prop'

export const mergeFields: { field: MergeField; label: string }[] = [
  {
    field: 'name',
    get label() {
      return i18next.t('common.name')
    },
  },
  {
    field: 'siteswap',
    get label() {
      return i18next.t('common.notation')
    },
  },
  {
    field: 'description',
    get label() {
      return i18next.t('common.description')
    },
  },
  {
    field: 'difficulty',
    get label() {
      return i18next.t('common.difficulty')
    },
  },
  {
    field: 'numProps',
    get label() {
      return noun('prop', 2, 'title')
    },
  },
  {
    field: 'prop',
    get label() {
      return i18next.t('tricks.detail.juggledWith')
    },
  },
]

type Value = string | number

/** A field's value as the merge dialog shows it. */
export const fieldText = (field: MergeField, v: Value): string =>
  field === 'prop' ? propLabels[v as PropKind] : String(v)

/** The distinct values the tricks have for field, in trick order; blanks left out. */
export function fieldValues(tricks: Trick[], field: MergeField): Value[] {
  const values: Value[] = []
  for (const t of tricks) {
    const v = t[field]
    if (v == null || (typeof v === 'string' && v.trim() === '')) continue
    if (!values.includes(v)) values.push(v)
  }
  return values
}

/** The fields with more than one value: the ones to reconcile. */
export const conflictingFields = (tricks: Trick[]): MergeField[] =>
  mergeFields.map((f) => f.field).filter((field) => fieldValues(tricks, field).length > 1)

/**
 * The merged trick's fields: picked where the tricks disagree, else the
 * one value any of them has. The siteswap defaults to the pattern (the
 * canonical rotation) when it is among the values, the rest to the kept
 * trick's.
 */
export function defaultPicks(
  tricks: Trick[],
  keep: Trick,
  pattern?: string,
): Partial<Record<MergeField, Value>> {
  const picks: Partial<Record<MergeField, Value>> = {}
  for (const { field } of mergeFields) {
    const values = fieldValues(tricks, field)
    if (values.length === 0) continue
    const own = keep[field]
    if (field === 'siteswap' && pattern && values.includes(pattern)) picks[field] = pattern
    else picks[field] = own != null && values.includes(own) ? own : values[0]
  }
  return picks
}

/** The picks as the merged trick's fields. */
export function mergedInput(picks: Partial<Record<MergeField, Value>>): TrickInput {
  const text = (v: Value | undefined) => (v == null ? undefined : String(v))
  const num = (v: Value | undefined) => (v == null ? undefined : Number(v))
  return {
    name: text(picks.name),
    siteswap: text(picks.siteswap),
    description: text(picks.description),
    difficulty: num(picks.difficulty),
    numProps: num(picks.numProps),
    // The update writes every field as sent, so a prop left out would clear it.
    prop: picks.prop == null ? undefined : (picks.prop as PropKind),
  }
}
