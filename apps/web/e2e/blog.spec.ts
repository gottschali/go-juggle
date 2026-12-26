import { expect, test } from '@playwright/test'

test('a post is reached from the home page, and its author from the post', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Try a siteswap')).toBeVisible()
  // What is further down the page comes once it is scrolled to, or a key is pressed.
  await page.keyboard.press('End')

  const fromTheBlog = page.getByRole('region', { name: 'From the blog' })
  await fromTheBlog.getByRole('link', { name: 'All posts' }).click()
  await expect(page).toHaveURL(/\/blog$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Blog' })).toBeVisible()

  await page.getByRole('link', { name: 'Welcome to the blog' }).click()
  await expect(page).toHaveURL(/\/blog\/welcome$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Welcome to the blog' })).toBeVisible()
  await expect(
    page.getByRole('heading', { level: 2, name: 'Test Features', exact: true }),
  ).toBeVisible()

  await page.getByRole('link', { name: 'alig', exact: true }).click()
  await expect(page).toHaveURL(/\/blog\/authors\/alig$/)
  await expect(page.getByRole('link', { name: 'Welcome to the blog' })).toBeVisible()
})

test('the index is searched and narrowed to a tag', async ({ page }) => {
  await page.goto('/blog')

  await page.getByRole('textbox', { name: 'Search posts' }).fill('no such post anywhere')
  await expect(page.getByText('No posts match.')).toBeVisible()
  await page.getByRole('textbox', { name: 'Search posts' }).fill('')

  await page.getByRole('link', { name: 'news', exact: true }).first().click()
  await expect(page).toHaveURL(/\/blog\?tag=news$/)
  await expect(page.getByRole('link', { name: 'Welcome to the blog' })).toBeVisible()
})

test('a post that does not exist is not found', async ({ page }) => {
  await page.goto('/blog/no-such-post')
  await expect(page.getByRole('heading', { name: /not found/i })).toBeVisible()
})
