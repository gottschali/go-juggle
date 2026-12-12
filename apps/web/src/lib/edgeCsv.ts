/**
 * Reads Juggling Edge's MyConnections.csv (jugglingedge.com/mydata.php) in the browser.
 *
 * Only the Event rows' ItemID, RankID and Hide columns are ever kept: nothing else in the
 * file is sent to the server. MyProfile.csv, which holds the user's email, is refused
 * from its header line alone, before any of its data rows are read. The check is on
 * that header only: MyConnections.csv itself has an EmailAlert column.
 */

export type EdgeRow = { eventId: number; rankId: number; hide: boolean }

export type EdgeCsv = {
  rows: EdgeRow[]
  /** Rows of another ItemType (clubs, group subscriptions), left out. */
  ignored: number
}

export class EdgeCsvError extends Error {}

/** Splits CSV text into records, one at a time, so a caller can stop after the header. */
function* records(text: string): Generator<string[]> {
  let field = ''
  let record: string[] = []
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"'
        i++
      } else if (c === '"') {
        quoted = false
      } else {
        field += c
      }
    } else if (c === '"') {
      quoted = true
    } else if (c === ',') {
      record.push(field)
      field = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      record.push(field)
      field = ''
      if (record.length > 1 || record[0] !== '') yield record
      record = []
    } else {
      field += c
    }
  }
  record.push(field)
  if (record.length > 1 || record[0] !== '') yield record
}

const normalise = (header: string) => header.replace(/^﻿/, '').trim().toLowerCase()

/** Parses MyConnections.csv text, or throws an EdgeCsvError saying what is wrong with the file. */
export function parseConnectionsCsv(text: string): EdgeCsv {
  const it = records(text)
  const first = it.next()
  if (first.done) throw new EdgeCsvError('The file is empty.')
  const header = first.value.map(normalise)
  if (header[0] === 'setting' && header[1] === 'value') {
    throw new EdgeCsvError('This is MyProfile.csv. Choose the file from My connections instead.')
  }
  const column = (name: string) => header.indexOf(name)
  const [type, id, rank, hide] = ['itemtype', 'itemid', 'rankid', 'hide'].map(column)
  if (type < 0 || id < 0) {
    throw new EdgeCsvError(
      'This is not the My connections file: it has no ItemType and ItemID columns.',
    )
  }

  const rows: EdgeRow[] = []
  let ignored = 0
  for (const record of it) {
    if (record[type]?.trim().toLowerCase() !== 'event') {
      ignored++
      continue
    }
    const eventId = Number.parseInt(record[id] ?? '', 10)
    if (!Number.isSafeInteger(eventId) || eventId <= 0) {
      ignored++
      continue
    }
    const rankId = Number.parseInt(record[rank] ?? '', 10)
    rows.push({
      eventId,
      rankId: Number.isSafeInteger(rankId) && rankId >= 0 ? rankId : 0,
      hide: ['1', 'true', 'yes'].includes((record[hide] ?? '').trim().toLowerCase()),
    })
  }
  return { rows, ignored }
}
