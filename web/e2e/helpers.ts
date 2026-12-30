import type { Page, TestInfo } from '@playwright/test'

/** World mm -> px inside the plan SVG at the default view (0.1 px/mm, origin at 80,80). */
export const px = (mm: number) => 80 + mm * 0.1

export function usesTouch(testInfo: TestInfo): boolean {
  return Boolean(testInfo.project.use.hasTouch)
}

async function planOrigin(page: Page) {
  const box = await page.getByTestId('plan').boundingBox()
  if (!box) throw new Error('plan not visible')
  return box
}

/** Tap or click at world coordinates (mm). */
export async function tapMm(page: Page, testInfo: TestInfo, x: number, y: number) {
  const o = await planOrigin(page)
  if (usesTouch(testInfo)) await page.touchscreen.tap(o.x + px(x), o.y + px(y))
  else await page.mouse.click(o.x + px(x), o.y + px(y))
}

/** Drag from one world point to another with the mouse or one finger. */
export async function dragMm(page: Page, testInfo: TestInfo, from: [number, number], to: [number, number]) {
  const o = await planOrigin(page)
  const a = { x: o.x + px(from[0]), y: o.y + px(from[1]) }
  const b = { x: o.x + px(to[0]), y: o.y + px(to[1]) }
  const steps = 8
  if (!usesTouch(testInfo)) {
    await page.mouse.move(a.x, a.y)
    await page.mouse.down()
    for (let i = 1; i <= steps; i++) await page.mouse.move(a.x + ((b.x - a.x) * i) / steps, a.y + ((b.y - a.y) * i) / steps)
    await page.mouse.up()
    return
  }
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', p?: { x: number; y: number }) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] })
  await touch('touchStart', a)
  for (let i = 1; i <= steps; i++) await touch('touchMove', { x: a.x + ((b.x - a.x) * i) / steps, y: a.y + ((b.y - a.y) * i) / steps })
  await touch('touchEnd')
  await cdp.detach()
}

/** Draws a chain of clicks with the wall tool (assumed selected). */
export async function drawChain(page: Page, testInfo: TestInfo, points: [number, number][]) {
  for (const [x, y] of points) await tapMm(page, testInfo, x, y)
}
