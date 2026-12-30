// W1-8 done when: a project reloads exactly after closing the browser.
// Uses a real persistent browser profile: draw, close the browser, launch it again on the same profile.
import { chromium, expect, test } from '@playwright/test'
import { drawChain } from './helpers'

test('a plan comes back exactly after the browser is closed and opened again', async ({ browserName }, testInfo) => {
  test.skip(browserName !== 'chromium', 'persistent profile test runs on Chromium')
  const profile = testInfo.outputPath('profile')
  const use = testInfo.project.use
  const options = { baseURL: use.baseURL, viewport: use.viewport ?? null, hasTouch: use.hasTouch ?? false }

  const first = await chromium.launchPersistentContext(profile, options)
  const page = await first.newPage()
  await page.goto('/')
  await expect(page.getByTestId('save-status')).toHaveText('Saved on this device')
  await page.getByRole('button', { name: 'Wall', exact: true }).click()
  await drawChain(page, testInfo, [[0, 0], [4000, 0], [4000, 3000], [0, 3000], [0, 0]])
  await page.getByRole('navigation', { name: 'Steps' }).getByRole('button', { name: 'Measure' }).click()
  await page.getByLabel('Length').fill('4500')
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expect(page.getByTestId('save-status')).toHaveText('Saved on this device')
  await page.getByRole('navigation', { name: 'Steps' }).getByRole('button', { name: 'Draw' }).click()
  const before = await page.locator('[data-layer="walls"]').innerHTML()
  await first.close()

  const second = await chromium.launchPersistentContext(profile, options)
  const again = await second.newPage()
  await again.goto('/')
  await expect(again.getByTestId('save-status')).toHaveText('Saved on this device')
  await expect(again.locator('[data-wall-id]')).toHaveCount(4)
  await expect(again.getByTestId('room-count')).toHaveText('1')
  // same walls, same order, same geometry
  expect(await again.locator('[data-layer="walls"]').innerHTML()).toBe(before)
  // and the measurement itself survived: one confirmed wall, one more to ask
  await again.getByRole('navigation', { name: 'Steps' }).getByRole('button', { name: 'Measure' }).click()
  await expect(again.locator('[data-wall-id][data-state="confirmed"]')).toHaveCount(1)
  await expect(again.getByText('Measurement 2 of 2')).toBeVisible()
  await second.close()
})

test('a wall added just before a reload is still there after it', async ({ page }, testInfo) => {
  await page.goto('/')
  await expect(page.getByTestId('save-status')).toHaveText('Saved on this device')
  await page.getByRole('button', { name: 'Wall', exact: true }).click()
  await drawChain(page, testInfo, [[0, 0], [4000, 0], [4000, 3000], [0, 3000], [0, 0]])
  await expect(page.getByTestId('save-status')).toHaveText('Saved on this device')
  await drawChain(page, testInfo, [[0, 0], [2000, 1500]])
  await expect(page.locator('[data-wall-id]')).toHaveCount(5)
  // reload at once, inside the save delay
  await page.reload()
  await expect(page.getByTestId('save-status')).toHaveText('Saved on this device')
  await expect(page.locator('[data-wall-id]')).toHaveCount(5)
})

test('a second tab that saves on top of the first is told so, and nothing is lost silently', async ({ page, context }, testInfo) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Wall', exact: true }).click()
  await drawChain(page, testInfo, [[0, 0], [4000, 0], [4000, 3000], [0, 3000], [0, 0]])
  await expect(page.getByTestId('save-status')).toHaveText('Saved on this device')

  const other = await context.newPage()
  await other.goto('/')
  await expect(other.locator('[data-wall-id]')).toHaveCount(4)

  // tab A adds a wall and saves; then tab B, still on the old version, adds another
  await drawChain(page, testInfo, [[0, 0], [2000, 1500]])
  await expect(page.getByTestId('save-status')).toHaveText('Saved on this device')
  await other.getByRole('button', { name: 'Wall', exact: true }).click()
  await drawChain(other, testInfo, [[4000, 0], [2000, 1500]])
  await expect(other.getByTestId('save-status')).toContainText('Changed in another tab')

  // what is stored is tab A's plan, not a silent mix
  const fresh = await context.newPage()
  await fresh.goto('/')
  await expect(fresh.getByTestId('save-status')).toHaveText('Saved on this device')
  await expect(fresh.locator('[data-wall-id]')).toHaveCount(5)
})

test('leaving and coming back in one tab (hidden, then pagehide) keeps saving', async ({ page }, testInfo) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Wall', exact: true }).click()
  await drawChain(page, testInfo, [[0, 0], [4000, 0], [4000, 3000], [0, 3000], [0, 0]])
  await expect(page.getByTestId('save-status')).toHaveText('Saved on this device')
  await drawChain(page, testInfo, [[0, 0], [2000, 1500]])
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(page.getByTestId('save-status')).toHaveText('Saved on this device')
  await drawChain(page, testInfo, [[4000, 0], [2000, 1500]])
  await expect(page.getByTestId('save-status')).toHaveText('Saved on this device')
  await page.reload()
  await expect(page.locator('[data-wall-id]')).toHaveCount(6)
})
