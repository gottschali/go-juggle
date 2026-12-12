import { describe, expect, it } from 'vitest'
import { EdgeCsvError, parseConnectionsCsv } from './edgeCsv'

const sample = [
  'ItemType,ItemID,RankID,Hide,DisplayNotice,EmailAlert,LastEdit',
  'Event,6359,7,1,0,0,"2024-01-01"',
  'Event,6637,1,0,0,1,"2024-02-01"',
  'Club,12,7,0,0,0,x',
  'GroupSub,3,0,0,0,0,x',
  '"Event",6409,3,0,0,0,"2024, March"',
  'Event,oops,7,0,0,0,',
  '',
].join('\r\n')

describe('parseConnectionsCsv', () => {
  it('keeps only the id, role and hide flag of Event rows', () => {
    const { rows, ignored } = parseConnectionsCsv(sample)
    expect(rows).toEqual([
      { eventId: 6359, rankId: 7, hide: true },
      { eventId: 6637, rankId: 1, hide: false },
      { eventId: 6409, rankId: 3, hide: false },
    ])
    expect(ignored).toBe(3) // the Club and GroupSub rows and the row with a bad id
    for (const row of rows) expect(Object.keys(row).sort()).toEqual(['eventId', 'hide', 'rankId'])
  })

  it('handles a BOM, LF endings, reordered columns and quoted commas', () => {
    const text = '﻿Hide,ItemID,ItemType,Title\n0,5,Event,"Con, the sequel"\n1,6,event,x'
    expect(parseConnectionsCsv(text).rows).toEqual([
      { eventId: 5, rankId: 0, hide: false },
      { eventId: 6, rankId: 0, hide: true },
    ])
  })

  it('refuses MyProfile.csv from its header, without reading the data rows', () => {
    const profile = 'Setting,Value\nUserID,1\nEmail,someone@example.org'
    expect(() => parseConnectionsCsv(profile)).toThrow(/MyProfile\.csv/)
  })

  it('refuses other files', () => {
    expect(() => parseConnectionsCsv('')).toThrow(EdgeCsvError)
    expect(() => parseConnectionsCsv('a,b\n1,2')).toThrow(/My connections/)
  })

  it('returns no rows for a file with no events', () => {
    expect(parseConnectionsCsv('ItemType,ItemID,RankID,Hide\nClub,1,7,0').rows).toEqual([])
  })
})
