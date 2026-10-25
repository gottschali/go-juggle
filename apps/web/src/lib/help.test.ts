import { describe, expect, it } from 'vitest'
import { helpArticle, helpTopicOf } from './help'

describe('helpArticle', () => {
  it('has every article, with its icon', () => {
    const goals = helpArticle('goals')
    expect(goals).toMatchObject({ topic: 'goals', title: 'Goals' })
    expect(goals?.summary).toMatch(/^A goal is what you are aiming for/)
    expect(goals?.icon).toBeTruthy()
    expect(helpArticle('index')?.title).toBe('Help')
    expect(helpArticle('nonsense')).toBeUndefined()
  })
})

describe('helpTopicOf', () => {
  it.each([
    ['/help/goals', 'goals'],
    ['/help/plans#spaced-repetition', 'plans'],
    ['/help/tags/', 'tags'],
    ['/help', undefined],
    ['/help/index', undefined],
    ['/help/nonsense', undefined],
    ['/help/glossary/prime', undefined],
    ['/apps/lists', undefined],
    ['https://example.com/help/goals', undefined],
  ])('%s is %s', (href, topic) => {
    expect(helpTopicOf(href)).toBe(topic)
  })
})
