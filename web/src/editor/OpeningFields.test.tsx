import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { Opening, Wall } from '@designi/shared'
import { OpeningFields } from './OpeningFields'

const d = (value: number) => ({ value, source: 'sketch' as const, confidence: 0, toleranceMm: 100, confirmed: false })
const door: Opening = { id: 'd1', kind: 'door', anchorCorner: 'c1', offset: d(600), width: d(800), sill: 0, head: 2100 }
const wall: Wall = { id: 'w1', from: 'c1', to: 'c2', length: d(4000), thickness: d(100), carriesFurniture: false, openings: [door] }

afterEach(cleanup)

describe('OpeningFields', () => {
  it('emptying a field and leaving it restores the value instead of setting 0', () => {
    const dispatch = vi.fn(() => ({ ok: true as const }))
    render(<OpeningFields opening={door} wall={wall} dispatch={dispatch} />)
    const field = screen.getByLabelText(/From corner/)
    fireEvent.change(field, { target: { value: '  ' } })
    fireEvent.blur(field)
    expect(dispatch).not.toHaveBeenCalled()
    expect((field as HTMLInputElement).value).toBe('600')
  })

  it('a typed value is sent as a measurement', () => {
    const dispatch = vi.fn(() => ({ ok: true as const }))
    render(<OpeningFields opening={door} wall={wall} dispatch={dispatch} />)
    const field = screen.getByLabelText(/Width/)
    fireEvent.change(field, { target: { value: '900' } })
    fireEvent.blur(field)
    expect(dispatch).toHaveBeenCalledWith({ type: 'setOpeningWidth', openingId: 'd1', value: 900, source: 'typed' })
  })
})
