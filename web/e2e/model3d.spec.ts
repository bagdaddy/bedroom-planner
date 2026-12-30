// W2-3 done when: the verified plan shows in 3D, walls at their heights with doors and windows cut,
// and an edit shows up in 3D straight away.
import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { drawChain, tapMm } from './helpers'

test('a verified plan with a door shows in 3D, and a new height shows straight away', async ({ page }, testInfo) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Wall', exact: true }).click()
  await drawChain(page, testInfo, [[0, 0], [4000, 0], [4000, 3000], [0, 3000], [0, 0]])
  await page.getByRole('button', { name: 'Door', exact: true }).click()
  await tapMm(page, testInfo, 2000, 0)
  await expect(page.locator('[data-opening-id]')).toHaveCount(1)

  const steps = page.getByRole('navigation', { name: 'Steps' })
  await steps.getByRole('button', { name: 'Measure' }).click()
  await page.getByLabel('Length').fill('4000')
  await page.getByRole('button', { name: 'Confirm' }).click()
  await page.getByLabel('Length').fill('3000')
  await page.getByRole('button', { name: 'Confirm' }).click()
  await page.getByRole('button', { name: 'Go to 3D and export' }).click()

  const view = page.getByTestId('model-3d')
  await expect(view).toHaveAttribute('data-walls', '4')
  await expect(view).toHaveAttribute('data-openings', '1')
  await expect(view).toHaveAttribute('data-top', '2700')
  // three.js drew into a canvas of real size
  const canvas = view.locator('canvas')
  await expect(canvas).toBeVisible()
  await expect.poll(async () => (await canvas.boundingBox())?.width ?? 0).toBeGreaterThan(400)
  await expect.poll(async () => (await canvas.boundingBox())?.height ?? 0).toBeGreaterThan(400)

  // W2-4 / W2-5: the exports download, in millimetres
  const [ifc] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download IFC (Revit)' }).click()])
  expect(ifc.suggestedFilename()).toBe('new-plan.ifc')
  const ifcText = readFileSync(await ifc.path(), 'utf8')
  expect(ifcText).toContain("FILE_SCHEMA(('IFC4'));")
  expect(ifcText.match(/=IFCWALL\(/g)).toHaveLength(4)
  expect(ifcText.match(/=IFCDOOR\(/g)).toHaveLength(1)
  const [dxf] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Download DXF plan: Floor 1/ }).click()])
  expect(dxf.suggestedFilename()).toBe('new-plan-floor-1.dxf')
  expect(readFileSync(await dxf.path(), 'utf8')).toMatch(/\$INSUNITS\s+70\s+4/)
  const [dxf3d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download DXF 3D (all floors)' }).click()])
  expect(dxf3d.suggestedFilename()).toBe('new-plan-3d.dxf')
  expect(readFileSync(await dxf3d.path(), 'utf8')).toContain('F1-A-WALL')

  // a room height set in Draw shows in 3D
  await steps.getByRole('button', { name: 'Draw' }).click()
  await page.getByRole('button', { name: 'Select', exact: true }).click()
  await tapMm(page, testInfo, 2000, 1500)
  await page.getByTestId('room-fields').getByLabel('Room height').fill('3100')
  await page.getByTestId('room-fields').getByLabel('Room height').press('Enter')
  await steps.getByRole('button', { name: /3D and export/ }).click()
  await expect(view).toHaveAttribute('data-top', '3100')
})

test('a two-floor plan shows both floors stacked in 3D and follows a height change (W2-3)', async ({ page }, testInfo) => {
  await page.goto('/')
  const steps = page.getByRole('navigation', { name: 'Steps' })
  const floors = page.getByRole('navigation', { name: 'Floors' })
  const drawAndMeasure = async () => {
    await steps.getByRole('button', { name: 'Draw' }).click()
    await page.getByRole('button', { name: 'Wall', exact: true }).click()
    await drawChain(page, testInfo, [[0, 0], [4000, 0], [4000, 3000], [0, 3000], [0, 0]])
    await steps.getByRole('button', { name: 'Measure' }).click()
    await page.getByLabel('Length').fill('4000')
    await page.getByRole('button', { name: 'Confirm' }).click()
    await page.getByLabel('Length').fill('3000')
    await page.getByRole('button', { name: 'Confirm' }).click()
    await expect(page.getByTestId('verified')).toBeVisible()
  }
  await drawAndMeasure()
  await steps.getByRole('button', { name: 'Draw' }).click()
  await floors.getByRole('button', { name: '+ Add floor' }).click()
  await drawAndMeasure()
  await page.getByRole('button', { name: 'Go to 3D and export' }).click()

  const view = page.getByTestId('model-3d')
  await expect(view).toHaveAttribute('data-floors', '2')
  await expect(view).toHaveAttribute('data-walls', '8')
  // floor 2 sits on floor 1: 2700 wall + 200 slab, then its own 2700
  await expect(view).toHaveAttribute('data-top', '5600')

  await steps.getByRole('button', { name: 'Draw' }).click()
  await page.getByRole('button', { name: 'Select', exact: true }).click()
  await tapMm(page, testInfo, 2000, 1500)
  await page.getByTestId('room-fields').getByLabel('Room height').fill('3100')
  await page.getByTestId('room-fields').getByLabel('Room height').press('Enter')
  await steps.getByRole('button', { name: /3D and export/ }).click()
  await expect(view).toHaveAttribute('data-top', '6000')
})
