// Vercel function: GET /api/health. Web-standard Request/Response handler.
import { SHARED_VERSION } from '@designi/shared'

export function GET(): Response {
  return Response.json({ success: true, data: { status: 'ok', shared: SHARED_VERSION }, error: null })
}
