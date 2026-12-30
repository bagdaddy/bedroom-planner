// W1-7 done when: a rectangle asks for 2 measurements and the loop stops within tolerance;
// the asked wall is highlighted, values update live, contradictions are explained, and export
// stays locked until the plan is verified.
import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { drawChain, tapMm } from './helpers'

async function rectangleThenMeasure(page: Page, testInfo: TestInfo) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Wall', exact: true }).click()
  await drawChain(page, testInfo, [[0, 0], [4000, 0], [4000, 3000], [0, 3000], [0, 0]])
  await expect(page.getByTestId('room-count')).toHaveText('1')
  await page.getByRole('navigation', { name: 'Steps' }).getByRole('button', { name: 'Measure' }).click()
}

const exportStep = (page: Page) => page.getByRole('navigation', { name: 'Steps' }).getByRole('button', { name: /3D and export/ })
const lengthField = (page: Page) => page.getByLabel('Length')

test('a rectangle asks for two measurements, then export unlocks', async ({ page }, testInfo) => {
  await rectangleThenMeasure(page, testInfo)
  await expect(page.getByText('Measurement 1 of 2')).toBeVisible()
  await expect(page.locator('[data-wall-id][data-state="asking"]')).toHaveCount(1)
  await expect(page.locator('[data-wall-id][data-state="unsure"]')).toHaveCount(3)
  await expect(exportStep(page)).toBeDisabled()
  await expect(page.getByTestId('not-verified')).toBeVisible()

  // typing previews the result live, with the plan before it as a ghost outline
  await lengthField(page).fill('4500')
  await expect(page.locator('[data-layer="ghost"]')).toHaveCount(1)
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expect(page.getByText('Measurement 2 of 2')).toBeVisible()
  await expect(page.locator('[data-wall-id][data-state="confirmed"]')).toHaveCount(1)
  await expect(page.locator('[data-wall-id][data-state="asking"]')).toHaveCount(1)

  await lengthField(page).fill('3200')
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expect(page.getByTestId('verified')).toBeVisible()
  await expect(page.locator('[data-wall-id][data-state="asking"]')).toHaveCount(0)
  await expect(exportStep(page)).toBeEnabled()
  await page.getByRole('button', { name: 'Go to 3D and export' }).click()
  await expect(page.getByRole('heading', { name: 'The plan is verified' })).toBeVisible()
})

test('an L-shaped room asks for four measurements', async ({ page }, testInfo) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Wall', exact: true }).click()
  await drawChain(page, testInfo, [[0, 0], [4000, 0], [4000, 1500], [2000, 1500], [2000, 3000], [0, 3000], [0, 0]])
  await expect(page.locator('[data-wall-id]')).toHaveCount(6)
  await expect(page.getByTestId('room-count')).toHaveText('1')
  await page.getByRole('navigation', { name: 'Steps' }).getByRole('button', { name: 'Measure' }).click()
  await expect(page.getByText('Measurement 1 of 4')).toBeVisible()
})

test('skip moves on to another wall', async ({ page }, testInfo) => {
  await rectangleThenMeasure(page, testInfo)
  const asked = await page.locator('[data-wall-id][data-state="asking"]').getAttribute('data-wall-id')
  await page.getByRole('button', { name: 'Skip' }).click()
  await expect(page.locator('[data-wall-id][data-state="asking"]')).toHaveCount(1)
  await expect(page.locator(`[data-wall-id="${asked}"]`)).toHaveAttribute('data-state', 'unsure')
})

test('two opposite walls that disagree are explained, and one tap fixes it', async ({ page }, testInfo) => {
  await rectangleThenMeasure(page, testInfo)
  // measure the top wall, then the bottom one with a value 100 mm off
  await tapMm(page, testInfo, 2000, 0)
  await lengthField(page).fill('4000')
  await page.getByRole('button', { name: 'Confirm' }).click()
  // with the right wall measured too the plan is verified; then the bottom wall comes in 100 mm off
  await tapMm(page, testInfo, 4000, 1500)
  await lengthField(page).fill('3000')
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expect(page.getByTestId('verified')).toBeVisible()
  await tapMm(page, testInfo, 2000, 3000)
  await lengthField(page).fill('4100')
  await page.getByRole('button', { name: 'Confirm' }).click()

  const dialog = page.getByTestId('contradiction')
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('cannot all be true')
  // walls are named by number, never by id
  await expect(dialog).not.toContainText('w-')
  // the likely typo on wall 1: keep the new value and measure wall 1 again (no invented value)
  const fix = dialog.getByRole('button', { name: /^Wall 1 may be wrong .*4\s100 mm.*measure it again/ })
  await expect(fix).toBeVisible()
  await fix.click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('[data-wall-id][data-state="confirmed"]')).toHaveCount(2)
  // wall 1 is asked again straight away, and the plan is not verified until it is measured
  await expect(page.getByRole('heading', { name: 'Measure wall 1' })).toBeVisible()
  await expect(page.locator('[data-wall-id]').first()).toHaveAttribute('data-state', 'asking')
  await expect(page.getByTestId('verified')).toHaveCount(0)
  await expect(exportStep(page)).toBeDisabled()
  // skipping it does not verify either
  await page.getByRole('button', { name: 'Skip' }).click()
  await expect(page.getByTestId('verified')).toHaveCount(0)
  await expect(exportStep(page)).toBeDisabled()
  // measuring it does
  await tapMm(page, testInfo, 2000, 0)
  await lengthField(page).fill('4100')
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expect(page.getByTestId('verified')).toBeVisible()
  await expect(exportStep(page)).toBeEnabled()
})

test('Backspace while measuring never deletes the wall selected while drawing', async ({ page }, testInfo) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Wall', exact: true }).click()
  await drawChain(page, testInfo, [[0, 0], [4000, 0], [4000, 3000], [0, 3000], [0, 0]])
  await page.getByRole('button', { name: 'Select', exact: true }).click()
  await tapMm(page, testInfo, 2000, 0)
  await expect(page.locator('[data-wall-id][data-selected]')).toHaveCount(1)
  await page.getByRole('navigation', { name: 'Steps' }).getByRole('button', { name: 'Measure' }).click()
  await page.locator('body').press('Backspace')
  await page.locator('body').press('Delete')
  await expect(page.locator('[data-wall-id]')).toHaveCount(4)
  await page.getByRole('navigation', { name: 'Steps' }).getByRole('button', { name: 'Draw' }).click()
  await expect(page.locator('[data-wall-id][data-selected]')).toHaveCount(0)
})

test('walls are numbered on the plan while measuring', async ({ page }, testInfo) => {
  await rectangleThenMeasure(page, testInfo)
  await expect(page.locator('[data-wall-number]')).toHaveCount(4)
})

test('a negative value is refused with a message', async ({ page }, testInfo) => {
  await rectangleThenMeasure(page, testInfo)
  await lengthField(page).fill('-5')
  await expect(page.getByRole('alert')).toContainText('above 0')
})
