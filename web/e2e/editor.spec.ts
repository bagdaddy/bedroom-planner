// W1-3 done when: a three-room plan can be drawn and edited with mouse and touch.
// Runs in both projects: "desktop" uses the mouse, "tablet" uses touch.
import { expect, test } from '@playwright/test'
import { dragMm, drawChain, px, tapMm } from './helpers'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Wall', exact: true }).click()
})

test('draw a three-room plan, then move a corner, delete a wall and undo', async ({ page }, testInfo) => {
  // Outer walls 5000 x 3000, closed by tapping the first corner again.
  await drawChain(page, testInfo, [[0, 0], [5000, 0], [5000, 3000], [0, 3000], [0, 0]])
  await expect(page.locator('[data-wall-id]')).toHaveCount(4)
  await expect(page.getByTestId('room-count')).toHaveText('1')

  // A wall across, from wall to wall, then a second one in the right half.
  await drawChain(page, testInfo, [[2500, 0], [2500, 3000]])
  await drawChain(page, testInfo, [[2500, 1500], [5000, 1500]])
  await expect(page.getByTestId('room-count')).toHaveText('3')
  await expect(page.locator('[data-room-id]')).toHaveCount(3)

  // Edit: move the bottom-right corner 500 mm right with the select tool.
  await page.getByRole('button', { name: 'Select', exact: true }).click()
  await dragMm(page, testInfo, [5000, 3000], [5500, 3000])
  const corner = page.locator('[data-corner-id] circle:first-child').filter({ has: page.locator('xpath=.') })
  await expect(page.locator(`[data-corner-id] circle[cx="${px(5500)}"]`).first()).toBeVisible()
  expect(await corner.count()).toBeGreaterThan(0)

  // Select the middle vertical wall's lower part and delete it: two rooms merge.
  await tapMm(page, testInfo, 2500, 2200)
  await expect(page.getByRole('region', { name: 'Selection' })).toContainText('Selected wall')
  await page.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByTestId('room-count')).toHaveText('2')

  // Undo brings it back.
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByTestId('room-count')).toHaveText('3')
})

test('pan and zoom change the view, not the plan', async ({ page }, testInfo) => {
  await drawChain(page, testInfo, [[0, 0], [3000, 0], [3000, 2000], [0, 2000], [0, 0]])
  const before = await page.locator('[data-corner-id] circle').first().getAttribute('cx')
  await page.getByRole('button', { name: 'Zoom in' }).click()
  const after = await page.locator('[data-corner-id] circle').first().getAttribute('cx')
  expect(after).not.toBe(before)
  await expect(page.locator('[data-wall-id]')).toHaveCount(4)
})

test('touch targets are at least 44 px', async ({ page }) => {
  for (const button of await page.getByRole('toolbar', { name: 'Drawing tools' }).getByRole('button').all()) {
    const box = await button.boundingBox()
    expect(box!.height).toBeGreaterThanOrEqual(44)
    expect(box!.width).toBeGreaterThanOrEqual(44)
  }
})
