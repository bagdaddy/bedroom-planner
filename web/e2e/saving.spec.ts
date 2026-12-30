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
