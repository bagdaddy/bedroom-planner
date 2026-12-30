// W1-4 done when: a roughly drawn rectangle becomes four walls and one room (mouse and finger).
import { expect, test } from '@playwright/test'
import { strokeMm } from './helpers'

/** A wobbly hand-drawn rectangle about 4000 x 3000 mm, ending near where it started. */
function roughRectangle(): [number, number][] {
  const corners: [number, number][] = [[0, 0], [4050, 60], [3980, 3020], [40, 2950], [120, 90]]
  const path: [number, number][] = []
  let k = 0
  for (let i = 0; i < corners.length - 1; i++) {
    const [ax, ay] = corners[i]!
    const [bx, by] = corners[i + 1]!
    for (let j = 0; j < 20; j++) {
      const t = j / 20
      const w = Math.sin(k++ * 2.1) * 50
      path.push([ax + (bx - ax) * t + w * 0.3, ay + (by - ay) * t - w * 0.4])
    }
  }
  return [...path, corners[corners.length - 1]!]
}

test('a roughly drawn rectangle becomes four walls and one room', async ({ page }, testInfo) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Freehand', exact: true }).click()
  await strokeMm(page, testInfo, roughRectangle())
  await expect(page.locator('[data-wall-id]')).toHaveCount(4)
  await expect(page.getByTestId('room-count')).toHaveText('1')
  await expect(page.getByTestId('freehand-stroke')).toHaveCount(0)
  // one undo removes the whole stroke
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.locator('[data-wall-id]')).toHaveCount(0)
})
