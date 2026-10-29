import { describe, expect, it } from 'vitest'
import { helpQueries, helpTopicOf, isHelpTopic } from './help'
import { helpArticle } from './helpArticles'

describe('helpArticle', () => {
  it('has every article, with its icon', () => {
    const goals = helpArticle('goals')
    expect(goals).toMatchObject({ topic: 'goals', title: 'Goals' })
    expect(goals?.summary).toMatch(/^A goal is what you are aiming for/)
    expect(goals?.icon).toBeTruthy()
    expect(helpArticle('index')?.title).toBe('Help')
    expect(helpArticle('nonsense')).toBeUndefined()
  })

  it('is what a preview loads', async () => {
    const queryFn = helpQueries.preview('tags').queryFn as () => Promise<unknown>
    await expect(queryFn()).resolves.toBe(helpArticle('tags'))
  })
})

describe('isHelpTopic', () => {
  it('knows every article but the index', () => {
    expect(isHelpTopic('goals')).toBe(true)
    expect(isHelpTopic('index')).toBe(false)
    expect(isHelpTopic('nonsense')).toBe(false)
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
