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
  const steps = 8
  const path = Array.from({ length: steps + 1 }, (_, i): [number, number] => [from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps])
  await strokeMm(page, testInfo, path)
}

/** Press, move through every world point in order, release: a mouse drag or a one-finger stroke. */
export async function strokeMm(page: Page, testInfo: TestInfo, path: [number, number][]) {
  const o = await planOrigin(page)
  const pts = path.map(([x, y]) => ({ x: o.x + px(x), y: o.y + px(y) }))
  const [first, ...rest] = pts
  if (!first) return
  if (!usesTouch(testInfo)) {
    await page.mouse.move(first.x, first.y)
    await page.mouse.down()
    for (const p of rest) await page.mouse.move(p.x, p.y)
    await page.mouse.up()
    return
  }
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', p?: { x: number; y: number }) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] })
  await touch('touchStart', first)
  for (const p of rest) await touch('touchMove', p)
  await touch('touchEnd')
  await cdp.detach()
}

/** Draws a chain of clicks with the wall tool (assumed selected). */
export async function drawChain(page: Page, testInfo: TestInfo, points: [number, number][]) {
  for (const [x, y] of points) await tapMm(page, testInfo, x, y)
}
