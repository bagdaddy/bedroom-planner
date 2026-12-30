import { describe, expect, it } from 'vitest'
import { GET } from './health'

describe('GET /api/health', () => {
  it('reports ok', async () => {
    const res = GET()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ success: true, data: { status: 'ok', shared: '0.0.0' }, error: null })
  })
})
