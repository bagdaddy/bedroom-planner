// W2-1 done when: two floors line up at the stairwell corner after alignment.
// W2-2 done when: changing a room's height changes only that room's walls (unit-tested in shared;
// here: a room can be selected and given its own height).
import { expect, test } from '@playwright/test'
import { drawChain, px, tapMm } from './helpers'

/** Corners (not their circles: each corner has a dot and a wider tap area) at a point. */
const cornerAt = (x: number, y: number) => `[data-corner-id]:has(circle[cx="${px(x)}"][cy="${px(y)}"])`

test('two floors line up at the stairwell corner after alignment', async ({ page }, testInfo) => {
  await page.goto('/')
  const floors = page.getByRole('navigation', { name: 'Floors' })
  await page.getByRole('button', { name: 'Wall', exact: true }).click()
  await drawChain(page, testInfo, [[0, 0], [4000, 0], [4000, 3000], [0, 3000], [0, 0]])
  // the stairwell is the corner at (4000, 3000)
  await page.getByRole('button', { name: 'Select', exact: true }).click()
  await tapMm(page, testInfo, 4000, 3000)
  await page.getByRole('button', { name: 'Use as reference point' }).click()

  await floors.getByRole('button', { name: '+ Add floor' }).click()
  await expect(floors.getByRole('button', { name: 'Floor 2' })).toHaveAttribute('aria-pressed', 'true')
  // the floor below shows faintly to draw over
  await expect(page.locator('[data-layer="floor-below"]')).toHaveCount(1)
  // the upper floor drawn 500 mm right and 300 mm down of the one below
  await page.getByRole('button', { name: 'Wall', exact: true }).click()
  await drawChain(page, testInfo, [[500, 300], [4500, 300], [4500, 3300], [500, 3300], [500, 300]])
  await expect(page.locator('[data-wall-id]')).toHaveCount(4)
  await page.getByRole('button', { name: 'Select', exact: true }).click()
  await tapMm(page, testInfo, 4500, 3300)
  await page.getByRole('button', { name: 'Use as reference point' }).click()
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: /Line up with Floor 1/ }).click()
  await expect(page.locator(cornerAt(4000, 3000))).toHaveCount(1)
  await expect(page.locator(cornerAt(0, 0))).toHaveCount(1)
  await expect(page.locator(cornerAt(4500, 3300))).toHaveCount(0)

  // switching floors shows each floor's own walls
  await floors.getByRole('button', { name: 'Floor 1' }).click()
  await expect(page.locator('[data-wall-id]')).toHaveCount(4)
  await expect(page.locator(cornerAt(4000, 3000))).toHaveCount(1)
})

test('a room can be given its own height, and set back to the floor height', async ({ page }, testInfo) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Wall', exact: true }).click()
  await drawChain(page, testInfo, [[0, 0], [4000, 0], [4000, 3000], [0, 3000], [0, 0]])
  await page.getByRole('button', { name: 'Select', exact: true }).click()
  await tapMm(page, testInfo, 2000, 1500)
  const fields = page.getByTestId('room-fields')
  await expect(fields.getByLabel('Room height')).toHaveValue('2700')
  await fields.getByLabel('Room height').fill('3200')
  await fields.getByLabel('Room height').press('Enter')
  await expect(fields.getByRole('button', { name: /Use the floor height/ })).toBeVisible()
  await fields.getByRole('button', { name: /Use the floor height/ }).click()
  await expect(fields.getByLabel('Room height')).toHaveValue('2700')
})

test('a floor can be renamed and raised from its fields', async ({ page }) => {
  await page.goto('/')
  const floor = page.getByRole('region', { name: 'Floor' })
  await floor.getByLabel('Name').fill('Ground floor')
  await floor.getByLabel('Name').press('Enter')
  await expect(page.getByRole('navigation', { name: 'Floors' }).getByRole('button', { name: 'Ground floor' })).toBeVisible()
  await floor.getByLabel('Slab thickness').fill('250')
  await floor.getByLabel('Slab thickness').press('Enter')
  await expect(floor.getByLabel('Slab thickness')).toHaveValue('250')
})

test('lining up waits until the floor below has a reference point', async ({ page }, testInfo) => {
  await page.goto('/')
  const floors = page.getByRole('navigation', { name: 'Floors' })
  await page.getByRole('button', { name: 'Wall', exact: true }).click()
  await drawChain(page, testInfo, [[0, 0], [4000, 0], [4000, 3000], [0, 3000], [0, 0]])
  await floors.getByRole('button', { name: '+ Add floor' }).click()
  await page.getByRole('button', { name: 'Wall', exact: true }).click()
  await drawChain(page, testInfo, [[500, 300], [4500, 300], [4500, 3300], [500, 3300], [500, 300]])
  await page.getByRole('button', { name: 'Select', exact: true }).click()
  await tapMm(page, testInfo, 4500, 3300)
  await page.getByRole('button', { name: 'Use as reference point' }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: /Line up with Floor 1/ })).toBeDisabled()
  await expect(page.getByTestId('align-hint')).toContainText('Floor 1')
  // nothing moved
  await expect(page.locator(cornerAt(4500, 3300))).toHaveCount(1)
})
