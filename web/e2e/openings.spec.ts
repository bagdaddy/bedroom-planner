// W1-5 done when: openings stay attached when their wall moves or changes length.
import { expect, test } from '@playwright/test'
import { dragMm, drawChain, px, tapMm } from './helpers'

test('place a door by tapping a wall, set its sizes, and it follows the wall', async ({ page }, testInfo) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Wall', exact: true }).click()
  await drawChain(page, testInfo, [[0, 0], [4000, 0], [4000, 3000], [0, 3000], [0, 0]])

  await page.getByRole('button', { name: 'Door', exact: true }).click()
  await tapMm(page, testInfo, 1000, 0)
  const door = page.locator('[data-opening-id][data-kind="door"]')
  await expect(door).toHaveCount(1)

  const fields = page.getByTestId('opening-fields')
  await expect(fields).toBeVisible()
  await fields.getByLabel('Width').fill('900')
  await fields.getByLabel('Width').press('Enter')
  await expect(page.getByRole('region', { name: 'Selection' })).toContainText('900 mm')
  await fields.getByLabel('Head height').fill('2050')
  await fields.getByLabel('Head height').press('Enter')
  await expect(fields.getByLabel('Head height')).toHaveValue('2050')

  // Stretch the wall by dragging its right end: the door stays on the wall.
  await page.getByRole('button', { name: 'Select', exact: true }).click()
  await dragMm(page, testInfo, [4000, 0], [5000, 0])
  await expect(page.locator(`[data-corner-id] circle[cx="${px(5000)}"]`).first()).toBeVisible()
  await expect(door).toHaveCount(1)
  const box = await door.boundingBox()
  const plan = await page.getByTestId('plan').boundingBox()
  expect(box && plan).toBeTruthy()
  // still on the top wall (y = 0 mm), and inside its new length
  expect(Math.abs(box!.y + box!.height / 2 - plan!.y - px(0))).toBeLessThan(6)
  expect(box!.x + box!.width - plan!.x).toBeLessThanOrEqual(px(5000))
})

test('a window gets a sill field; a tap off any wall adds nothing', async ({ page }, testInfo) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Wall', exact: true }).click()
  await drawChain(page, testInfo, [[0, 0], [4000, 0], [4000, 3000], [0, 3000], [0, 0]])
  await page.getByRole('button', { name: 'Window', exact: true }).click()
  await tapMm(page, testInfo, 2000, 1500)
  await expect(page.locator('[data-opening-id]')).toHaveCount(0)
  await tapMm(page, testInfo, 4000, 1500)
  await expect(page.locator('[data-opening-id][data-kind="window"]')).toHaveCount(1)
  await expect(page.getByTestId('opening-fields').getByLabel('Sill height')).toHaveValue('900')
  // set the sill and head, then undo once: the field follows the model, so the value was applied
  const fields = page.getByTestId('opening-fields')
  await fields.getByLabel('Sill height').fill('1000')
  await fields.getByLabel('Sill height').press('Enter')
  await fields.getByLabel('Head height').fill('2200')
  await fields.getByLabel('Head height').press('Enter')
  await expect(fields.getByLabel('Sill height')).toHaveValue('1000')
  await expect(fields.getByLabel('Head height')).toHaveValue('2200')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(fields.getByLabel('Head height')).toHaveValue('2100')
  await expect(fields.getByLabel('Sill height')).toHaveValue('1000')
})
