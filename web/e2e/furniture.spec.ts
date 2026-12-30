// I4-3 done when: a plan with an unconfirmed furniture wall cannot be marked verified.
import { expect, test } from '@playwright/test'
import { drawChain, tapMm } from './helpers'

test('a furniture wall is asked for even when the rest implies it, and export waits for it', async ({ page }, testInfo) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Wall', exact: true }).click()
  await drawChain(page, testInfo, [[0, 0], [4000, 0], [4000, 3000], [0, 3000], [0, 0]])
  await page.getByRole('button', { name: 'Select', exact: true }).click()
  // the bottom wall (plan y 3000) will carry a wardrobe
  await tapMm(page, testInfo, 2000, 3000)
  await page.getByLabel(/Furniture goes against this wall/).check()

  const steps = page.getByRole('navigation', { name: 'Steps' })
  const exportStep = steps.getByRole('button', { name: /3D and export/ })
  await steps.getByRole('button', { name: 'Measure' }).click()
  // the furniture wall comes first, then the two the rectangle needs
  await expect(page.getByText('Measurement 1 of 3')).toBeVisible()
  await expect(page.locator('[data-wall-id][data-state="asking"]')).toHaveAttribute('data-wall-id', /.+/)
  await page.getByRole('button', { name: 'Skip' }).click()
  // skipping it leaves export locked even after the other walls are measured
  for (let i = 0; i < 2; i++) {
    await page.getByLabel('Length').fill(i === 0 ? '4000' : '3000')
    await page.getByRole('button', { name: 'Confirm' }).click()
  }
  await expect(exportStep).toBeDisabled()
  await expect(page.getByTestId('not-verified')).toBeVisible()
  // the furniture wall stays dashed: tapping it asks for it, and typing it verifies the plan
  await expect(page.locator('[data-wall-id][data-state="unsure"]')).toHaveCount(2)
  await tapMm(page, testInfo, 2000, 3000)
  await page.getByLabel('Length').fill('4000')
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expect(page.getByTestId('verified')).toBeVisible()
  await expect(exportStep).toBeEnabled()
})
