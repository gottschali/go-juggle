import { describe, expect, it, vi } from 'vitest'
import {
  currentSubstep,
  emitTourEvent,
  onTourEvent,
  stepTargets,
  tourSteps,
  type TourContext,
  type TourEvent,
} from './tour'

const step = (id: string) => {
  const found = tourSteps.find((s) => s.id === id)
  if (!found) throw new Error(`no step ${id}`)
  return found
}

describe('tour events', () => {
  it('reach listeners until they unsubscribe', () => {
    const listener = vi.fn()
    const off = onTourEvent(listener)
    emitTourEvent({ name: 'trick-created' })
    off()
    emitTourEvent({ name: 'trick-created' })
    expect(listener).toHaveBeenCalledTimes(1)
  })
})

describe('tourSteps', () => {
  it('runs in the order of the issue', () => {
    expect(tourSteps.map((s) => s.id)).toEqual([
      'create-trick',
      'copy-trick',
      'edit-trick',
      'search',
      'create-goal',
      'add-to-list',
      'log-practice',
    ])
  })

  it('ignores events of other steps', () => {
    expect(
      step('create-trick').complete({ name: 'trick-copied', data: { id: 't' } }, {}),
    ).toBeNull()
    expect(
      step('log-practice').complete({ name: 'goal-created', data: { id: 'g' } }, {}),
    ).toBeNull()
  })

  it('follows the copied trick through the later steps', () => {
    let ctx: TourContext = {}
    ctx = step('create-trick').complete({ name: 'trick-created', data: { id: 'mine' } }, ctx)!
    ctx = step('copy-trick').complete({ name: 'trick-copied', data: { id: 'copy' } }, ctx)!
    expect(ctx.trickId).toBe('copy')
    expect(step('edit-trick').route(ctx)).toBe('/apps/tricks/copy')
    ctx = step('edit-trick').complete({ name: 'trick-updated', data: { id: 'copy' } }, ctx)!
    expect(ctx.trickId).toBe('copy')
  })

  it("finishes the search once it turns up the tour's trick", () => {
    const search = step('search')
    const ctx = { trickId: 'copy' }
    const searched = (term: string, trickIds: string[]): TourEvent => ({
      name: 'library-searched',
      data: { search: term, trickIds },
    })
    expect(search.complete(searched('', ['copy']), ctx)).toBeNull()
    expect(search.complete(searched('casc', ['other']), ctx)).toBeNull()
    expect(search.complete(searched('casc', ['other', 'copy']), ctx)).toEqual(ctx)
    // Without a trick (an earlier step skipped), any hit counts.
    expect(search.complete(searched('casc', ['other']), {})).toEqual({})
  })

  it('remembers the goal and spotlights its own lists menu', () => {
    const ctx = step('create-goal').complete(
      { name: 'goal-created', data: { id: 'g1', trickId: 'copy' } },
      { trickId: 'copy' },
    )!
    expect(ctx).toEqual({ trickId: 'copy', goalId: 'g1' })
    expect(step('add-to-list').targets(ctx)[0]).toBe(
      '[data-tour="goal-lists"][data-tour-goal="g1"]',
    )
  })

  it('counts the goal going onto a list, not coming off one', () => {
    const addToList = step('add-to-list')
    const ctx = { trickId: 'copy', goalId: 'g1' }
    expect(
      addToList.complete({ name: 'goal-listed', variables: { listId: 'l', add: true } }, ctx),
    ).toEqual(ctx)
    expect(
      addToList.complete({ name: 'goal-listed', variables: { listId: 'l', add: false } }, ctx),
    ).toBeNull()
    expect(addToList.complete({ name: 'goal-created', data: { id: 'g1' } }, ctx)).toBeNull()
  })
})

describe('substeps', () => {
  const copy = step('copy-trick')

  it('follow the user from the lists to a list to a trick', () => {
    expect(currentSubstep(copy, '/apps/lists')).toBe(0)
    expect(currentSubstep(copy, '/apps/lists/01a2-list')).toBe(1)
    expect(currentSubstep(copy, '/apps/tricks/01a2-trick')).toBe(2)
    expect(currentSubstep(copy, '/apps/practice')).toBe(0)
  })

  it('spotlight what the current one asks for', () => {
    expect(stepTargets(copy, {}, '/apps/lists/01a2-list')[0]).toContain('list-entries')
    expect(stepTargets(copy, {}, '/apps/tricks/01a2-trick')).toEqual(['[data-tour="copy-trick"]'])
    expect(stepTargets(step('create-trick'), {}, '/apps/tricks')).toEqual(
      step('create-trick').targets({}),
    )
  })
})
