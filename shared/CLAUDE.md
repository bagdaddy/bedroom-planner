# shared/

The model, command layer, solver, room derivation, and later file import/export. Pure TypeScript.

- `pnpm --filter @designi/shared test` runs Vitest; `dev` runs it in watch mode.
- `tsconfig.json` has `lib: ES2022` and no ambient types, so `document`, `window`, `process` and `Buffer` fail to compile. Keep it that way.
- No imports from other repo folders, React, three or `node:*` (lint enforces).
- Exported through `src/index.ts` as TS source; consumers compile it.
- Model objects are immutable. Functions return new objects; never mutate inputs.
- Only `src/commands` may produce a changed `Project`. Everything else reads.
- Tests sit next to the code as `*.test.ts`. Test plans live in `src/test-fixtures/`.
