# Designi: floor plan capture

Designi is an interior design platform. This repo is its first step: turn a freehand sketch, a photo of a paper plan, a LiDAR scan or a DXF file into one verified, multi-floor wall model with heights, show it in 3D, and export it to IFC (Revit) and DXF (AutoCAD). Lithuanian plans first.

The brief is the source of truth for scope, model, solver rules and tasks: https://claude.ai/artifact/2gBqcfd3nUWseffNLcBHqZ. Decisions made since live in `docs/decisions.md`.

## Layout

```
web/        React client: editor, measurement loop, 3D view
app/        mobile shell (Capacitor) and native plugins
backend/    all server code
shared/     model, commands, solver, file import and export
fixtures/   safe-to-commit test plans, scans, DXF and kadastro samples
docs/       decisions
```

## Cross-folder rules (enforced by `pnpm lint` and `shared/tsconfig.json`)

| Folder | May import | Rule |
|---|---|---|
| `shared/` | nothing else in the repo | No React, no browser or Node-only APIs. Runs unchanged in browser, tests and server. |
| `web/` | `shared/` | Changes the model only through `shared` commands. Never imports `backend/`. |
| `app/` | built `web/` bundle, `shared/` | Native code only for LiDAR scanning. |
| `backend/` | `shared/` | Never imported by `web/` or `app/`. They meet only at the API contract in `shared/`. |

- Every model change is a named command in `shared/`. Nothing else mutates the model.
- Walls have stable IDs. Openings anchor to a wall corner plus an offset.
- Every dimension carries source, confidence, tolerance and confirmed.
- Units are millimetres. Rooms are derived, never stored.

## Commands (repo root)

- `pnpm install` once.
- `pnpm dev` runs the web app on http://localhost:5173.
- `pnpm test` unit tests in every folder; `pnpm test:e2e` Playwright; `pnpm lint`; `pnpm typecheck`.
- `bash .claude/verify.sh` runs all of it. Green verify is the bar for "done".

Each folder also runs and tests alone: `pnpm --filter @designi/<folder> dev|test`.

## Working rules

- Follow the brief's phases and "Done when" checks; each check becomes a test where a test can express it.
- Commit straight to `main` in small conventional commits (`feat(shared): …`) and push.
- Record each new decision in `docs/decisions.md` (one line what, one line why).
- Stop at the brief's person checkpoints (section 10). Never commit real client files or secrets.
