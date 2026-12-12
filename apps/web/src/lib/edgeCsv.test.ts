import { describe, expect, it } from 'vitest'
import { EdgeCsvError, parseConnectionsCsv } from './edgeCsv'

const sample = [
  'ItemType,ItemID,RankID,Hide,Added',
  'Event,6359,7,1,2024-01-01',
  'Event,6637,1,0,2024-02-01',
  'Club,12,7,0,2020-01-01',
  'GroupSub,3,0,0,2020-01-01',
  '"Event",6409,3,0,"2024, March"',
  'Event,oops,7,0,',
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
    const profile = 'UserID,Name,Email,Country\n1,Someone,someone@example.org,ch'
    expect(() => parseConnectionsCsv(profile)).toThrow(/MyProfile\.csv/)
  })

  it('refuses other files', () => {
    expect(() => parseConnectionsCsv('')).toThrow(EdgeCsvError)
    expect(() => parseConnectionsCsv('a,b\n1,2')).toThrow(/MyConnections\.csv/)
  })

  it('returns no rows for a file with no events', () => {
    expect(parseConnectionsCsv('ItemType,ItemID,RankID,Hide\nClub,1,7,0').rows).toEqual([])
  })
})
