# backend/

Server code. For the MVP: TypeScript functions deployable to Vercel (`api/*.ts`, web-standard `Request`/`Response` handlers). Planned: plan reading through the Claude API, QR photo handoff. A Python service joins later only when wall detection or IFC validation needs it.

- `pnpm --filter @designi/backend dev` serves `api/` on http://localhost:3001 via `src/dev-server.ts` (add each new route to its table).
- `pnpm --filter @designi/backend test` runs Vitest.
- Request and response shapes come from the API contract schemas in `shared/`. Validate every request body with them.
- Responses use `{ success, data, error }`.
- Secrets only from environment variables. Never log or commit them. The Anthropic key is set by the owner.
