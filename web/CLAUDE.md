# web/

React client: 2D editor (SVG), measurement loop, later the 3D view (react-three-fiber).

- `pnpm --filter @designi/web dev` on http://localhost:5173.
- `pnpm --filter @designi/web test` runs Vitest (jsdom); `test:e2e` runs Playwright (desktop and touch tablet projects) against a production build.
- State is Zustand. The store holds the project and history and exposes `dispatch(command)`, `undo`, `redo` only. Components never build a new `Project` themselves.
- Every wall is an SVG node with `data-wall-id`; corners `data-corner-id`; openings `data-opening-id`. Tests select on these.
- Look and feel: section 13 of the brief. Colours in `src/theme.css`. Wall states differ by more than colour: confirmed solid, unsure dashed, asked-about thicker. Touch targets ≥ 44 px.
- Never import from `backend/`.
