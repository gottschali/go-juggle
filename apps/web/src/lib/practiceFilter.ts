import type { PracticeFilter } from '../api/types'

type PracticeRecordFilter = NonNullable<PracticeFilter['record']>
type RecordFields = Omit<PracticeRecordFilter, 'min' | 'max'> & {
  min?: number | string
  max?: number | string
}
type PracticeMode = NonNullable<PracticeFilter['practiced']>['mode']

/** The library's date inputs speak in local calendar days. */
export interface PracticeFilterFields {
  record?: RecordFields
  practiced?: { mode: PracticeMode; from?: string; through?: string }
}

export const reversedRecordRange = ({ min, max }: RecordFields) =>
  typeof min === 'number' && typeof max === 'number' && min > max

export const reversedPracticeDates = ({
  from,
  through,
}: NonNullable<PracticeFilterFields['practiced']>) => Boolean(from && through && from > through)

function localDayStart(day: string | undefined, next = false) {
  if (!day) return undefined
  const date = new Date(`${day}T00:00:00`)
  if (Number.isNaN(date.getTime())) return undefined
  if (next) {
    date.setDate(date.getDate() + 1)
    date.setHours(0, 0, 0, 0)
  }
  return date.toISOString()
}

/** Only complete criteria are applied. The last day includes its full local day. */
export function practiceFilterRequest({ record, practiced }: PracticeFilterFields): PracticeFilter {
  const request: PracticeFilter = {}
  if (record && !reversedRecordRange(record)) {
    const min = typeof record.min === 'number' ? record.min : undefined
    const max = typeof record.max === 'number' ? record.max : undefined
    if (min !== undefined || max !== undefined) {
      request.record = { metric: record.metric, side: record.side, min, max }
    }
  }
  if (practiced && !reversedPracticeDates(practiced)) {
    const from = localDayStart(practiced.from)
    const until = localDayStart(practiced.through, true)
    if (practiced.mode === 'never') request.practiced = { mode: 'never' }
    if (practiced.mode === 'not-since' && from) request.practiced = { mode: 'not-since', from }
    if (practiced.mode === 'during' && (from || until)) {
      request.practiced = { mode: 'during', from, until }
    }
  }
  return request
}
