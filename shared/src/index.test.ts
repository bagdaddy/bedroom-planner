import { describe, expect, it } from 'vitest'
import { SHARED_VERSION } from './index'

describe('shared package', () => {
  it('exports its version', () => {
    expect(SHARED_VERSION).toBe('0.0.0')
  })
})
