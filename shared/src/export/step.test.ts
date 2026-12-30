import { describe, expect, it } from 'vitest'
import { ifcGuid, real, stepString } from './step'

describe('STEP values', () => {
  it('GlobalIds are 22 IFC base64 characters, stable per key and different across keys', () => {
    const a = ifcGuid('p1:wall:w1')
    expect(a).toMatch(/^[0-3][0-9A-Za-z_$]{21}$/)
    expect(ifcGuid('p1:wall:w1')).toBe(a)
    const many = new Set(Array.from({ length: 2000 }, (_, i) => ifcGuid(`p1:wall:w${i}`)))
    expect(many.size).toBe(2000)
  })

  it('strings escape quotes, backslashes and Lithuanian letters', () => {
    expect(stepString("Tom's room")).toBe("'Tom''s room'")
    expect(stepString('a\\b')).toBe("'a\\\\b'")
    expect(stepString('Antras aukštas')).toBe("'Antras auk\\X2\\0161\\X0\\tas'")
    expect(stepString('Ąžuolas')).toBe("'\\X2\\0104017E\\X0\\uolas'")
  })

  it('reals always carry a decimal point', () => {
    expect(real(2700)).toBe('2700.')
    expect(real(-0)).toBe('0.')
    expect(real(1e-9)).toBe('0.')
    expect(real(12.5)).toBe('12.5')
  })
})
