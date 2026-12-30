# Decisions

Decisions made while building, beyond those in section 11 of the brief. One line what, one line why.

## 2026-12-30

- **The repo root is the `designi/` root**: `web/`, `app/`, `backend/` and `shared/` sit at the top of `bedroom-planner`, and packages are named `@designi/*`.
  Why: the owner chose this; the repo already existed under that name.
- **Commit straight to `main`** in small conventional commits instead of one PR per task.
  Why: the owner asked for it while the project is brand new.
- **iOS is deferred**: `app/` is a Capacitor scaffold, and I1-1 to I1-3 wait for Xcode and a LiDAR device (P-4).
  Why: this machine has only Command Line Tools, so a Swift plugin could not be built or tested.
- **TypeScript 6.0**, not 7.
  Why: typescript-eslint supports only TypeScript up to 6.0.
- **`shared/` exports TS source**, with no build step. Vite, Vitest and tsx compile it in place.
  Why: one less build to keep in sync; every consumer already compiles TS.
- **`shared/` compiles with `lib: ES2022` and no ambient types.**
  Why: browser and Node globals fail to compile, which enforces the brief's "runs unchanged anywhere" rule.
- **Folder import boundaries are enforced by ESLint `no-restricted-imports`.**
  Why: the rule fails loudly instead of relying on review.
- **The backend runs locally on a small Node server** (`backend/src/dev-server.ts`) that calls the same handlers Vercel would.
  Why: each folder needs one run command, and `vercel dev` needs a linked project and login.
- **W1-8 is device storage only (IndexedDB), with no sync.**
  Why: the handoff lists accounts and sync as out of scope; the older plan doc's sync wording is superseded.
