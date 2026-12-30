import { describe, expect, it } from 'vitest'
import config from './capacitor.config'

describe('capacitor config', () => {
  it('wraps the built web bundle', () => {
    expect(config.webDir).toBe('../web/dist')
    expect(config.appId).toMatch(/^[a-z]+(\.[a-z]+)+$/)
  })
})
