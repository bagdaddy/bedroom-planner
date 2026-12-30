import { expect, test } from '@playwright/test'

test('app loads the editor', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('application', { name: 'Floor plan editor' })).toBeVisible()
  await expect(page.getByRole('toolbar', { name: 'Drawing tools' })).toBeVisible()
})
