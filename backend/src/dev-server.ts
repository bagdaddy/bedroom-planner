// Local stand-in for `vercel dev`: serves the handlers in api/ on http://localhost:3001.
import { createServer } from 'node:http'
import * as health from '../api/health'

type Handler = (req: Request) => Response | Promise<Response>
const routes: Record<string, Partial<Record<string, Handler>>> = {
  '/api/health': { GET: health.GET },
}

const PORT = Number(process.env.PORT ?? 3001)

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`)
  const handler = routes[url.pathname]?.[req.method ?? 'GET']
  if (!handler) {
    res.writeHead(404, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ success: false, data: null, error: 'Not found' }))
    return
  }
  try {
    const response = await handler(new Request(url, { method: req.method }))
    res.writeHead(response.status, Object.fromEntries(response.headers))
    res.end(Buffer.from(await response.arrayBuffer()))
  } catch (error) {
    process.stderr.write(`Handler failed for ${req.method} ${url.pathname}: ${String(error)}\n`)
    res.writeHead(500, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ success: false, data: null, error: 'Internal error' }))
  }
}).listen(PORT, () => process.stdout.write(`backend dev server on http://localhost:${PORT}\n`))
