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
- **Starting tolerance per source**: laser ±2 mm, typed ±5 mm, file ±10 mm, LiDAR ±30 mm, photo ±100 mm, sketch ±25 % of the value (at least 1 m). Confidence: 1, 1, 0.9, 0.75, 0.5, 0.
  Why: turns the brief's "final / high / within a few cm / medium / none" table into numbers the measurement loop can compare with its ±10/±30 mm targets.
- **IDs are unique across the whole project**, not per floor.
  Why: walls are referenced from outside a floor (furniture, AI commands), so an id alone must find the thing.
- **Only `typed` or `laser` dims may be `confirmed`.**
  Why: the brief defines confirmed as "typed or laser-measured"; a LiDAR wall is confirmed by measuring it.
- **Opening head is checked against the tallest height on its floor** (default or any room override).
  Why: which room an opening faces is derived, and a room override may raise the wall.
- **Commands are plain JSON objects** (a discriminated union on `type`), applied by one pure `applyCommand`, with `batch` for multi-step edits that undo as one.
  Why: an AI agent or MCP server can send the same objects, and they can be logged and replayed.
- **Undo stores the project before each step**, not inverse commands. Immer shares structure, and results are deep-frozen.
  Why: exact undo for every command with no per-command inverse to get wrong; freezing makes a mutation outside a command throw.
- **Every command result is validated**; a command that would make the model invalid is rejected and history is unchanged.
  Why: the model can never hold an invalid state, whoever sends the command.
- **IDs are supplied by the caller**, never generated inside `shared/`.
  Why: commands stay deterministic and replayable, and `shared/` needs no random or crypto API.
- **Splitting a wall keeps the original id on the first half.** A measured length becomes sketch on both halves, and openings move to the half they sit in.
  Why: stable wall ids. The halves' lengths are not individually measured.
- **A room id is a hash of its set of boundary wall ids** (`r-<fnv1a>`).
  Why: rooms are derived, but `roomHeights` must key on something stable. Moving corners keeps the id. Splitting or adding a boundary wall changes it, so a command that does that must carry any height override across (W2-2).
- **Rooms report both a centreline `area` and a `netArea`** between inner wall faces. Nested rooms are holes in the smallest room around them, and dangling walls are ignored.
  Why: kadastro tables list net floor area, which the W4-6 cross-check compares against.

## W1-6 solver

- **ml-matrix in `shared/` for linear algebra** (solve, inverse, eigenvalues).
  - Why: it is small, has no DOM or Node dependencies, and compiles under `lib: ES2022` with no ambient types. Hand-rolling a matrix inverse and a symmetric eigen solver is risk without benefit.
- **Joint Levenberg–Marquardt over corner positions** (`docs/solver-contract.md`, revision 3).
  - Why: it lets angles and lengths trade off against each other. A two-step linear solve could not.
- **The fit runs in two stages.** First every term is weighted at its tolerance, and contradictions are flagged there. Only a consistent plan is then tightened to hard σ.
  - Why: with fully hard terms, contradicting inputs make the fit ill-posed. Weak sketch priors let the room stretch without bound, so the fit never converged.
- **Uncertainty weights snapped angles as near-exact (σ 0.005°).** The consistency check uses 0.25°, so a contradiction is an angle more than 0.5° off.
  - Why: with 0.25° in the uncertainty, a rectangle could never meet ±10 mm with 2 measurements, which the brief requires.
- **Typo causes are searched over every confirmed value in the affected component**, not only the terms that ended up violated.
  - Why: the fit may push the conflict into the angles. The user still needs to hear "w1 and w3 cannot both be true".
- **Merging collinear walls belongs to W1-4** (freehand to straight walls), not to the solver.
  - Why: the solver keeps wall ids stable. Merging changes topology and is a drawing action.
- **Uncertainty weights unsnapped, untyped angles at their real accuracy:** 5° for sketch or photo angles, 1° for scanned or file angles. The solve still uses 0.5°.
  - Why: 0.5° only keeps the layout steady. Used as uncertainty, it made a room with no square corner look settled once its sides were typed, so nobody was asked for the diagonal.
- **Measurements are added to the information matrix, which is then inverted again** (no rank-one covariance updates).
  - Why: near-hard snapped angles make H badly conditioned, and the rank-one updates lost precision. Typing one wall reported the perpendicular wall as known to ±2.5 mm.
- **A typed corner angle is an interior angle.** The solver maps it onto its pair convention by whichever of a or 360 − a the drawing is nearer.
- **The measurement loop watches room diagonals as well as walls, all at ±30 mm**, and asks a diagonal only when walls can't settle the room. A skip lasts for the session and is not stored in the model.
- **The solver contract's revision 4 supersedes the two-stage fit:** one solve, values as first drawn, snapped angles near-exact. See `docs/solver-contract.md`.
  - Why: the code review showed the room stretching by metres when typed walls disagreed by millimetres, and repeated solves drifting.
- **The cause search is capped by strain:** the top 4 typed values and top 5 snapped corners, at most 16 re-solves.
  - Why: the brief needs solves to fit in the UI, and every candidate costs a full re-solve.
  - Re-solves start from the failed fit (warm start), and LM uses Cholesky on the symmetrised normal matrix. A 60-wall, partly typed floor now takes about 74 ms on a desktop.
  - If plans get much bigger, move the cause search to a worker.
- **W1-8 saves the project in IndexedDB (raw API, no wrapper library),** 300 ms after each change, and flushes when the page is hidden. Nothing is saved until the start-up load has finished. A stored project is checked with `validateProject` before use.
  - Why: the brief says to save on the device first, and a blank start must never overwrite a saved plan. Stored data is input, so it is validated like any other input.
- **Each new blank plan gets a fresh id.**
  - Why: if the last plan can't be read (damaged), it stays stored under its own id and is not overwritten by the new one.
- **Contradiction fixes never invent a confirmed value.** If the value just typed is the likely typo, the fix asks for it again and suggests the value that would fit. If another value is the likely typo, the new answer is kept and that value is marked doubted in `Floor.recheck` (by `clearLength`, or by `doubtMeasurement` for a diagonal). A doubted value counts as unsure, so the plan asks for it first and stays unverified until it is measured again, even after Skip. Without this the solver would infer it from the other values and unlock export. A not-square fix stops snapping those corners and solves, and the plan then picks the next question.
  - Why: only typed or laser values may be confirmed (decision above). Writing the value the solver implied would mark as verified something nobody measured.
- **Walls are named by number in drawing order** ("Wall 3"), and the numbers are shown on the plan while measuring. Ids never reach the screen.
  - Why: ids mean nothing to the person holding the tape.
- **A joined wall's tolerance is the sum of its two halves' tolerances.**
  - Why: the sum of two measurements is less certain than one measurement.
- **Saved projects carry a revision number.** A save only lands on the revision this tab last saw. Otherwise the tab shows "Changed in another tab" and stops saving.
  - Why: two tabs must never silently overwrite each other. Merging edits from two tabs is out of scope for Phase 1.
- **When the page is hidden or closed with a save still pending, the plan is also written to localStorage.** On the next start it is recovered, but only on top of the same revision.
  - Why: an IndexedDB write started in `pagehide` may never commit. localStorage writes at once.
- **Freehand refuses a stroke that crosses itself or runs through an existing wall, and says why.** A stroke ending on a door or window gets its own message too. Unexpected errors are no longer caught silently.
  - Why: crossing walls without a corner where they meet break room derivation. Splitting walls where a stroke crosses them is a later improvement.
  - Open: the wall tool can still draw one wall across another. `crossingWalls` in shared is ready for it.
- **`isVerified` checks only what is still unsure (one uncertainty pass) and does not plan questions.** The planner scores each candidate with one exact Sherman–Morrison step from the current covariance, then inverts afresh after each chosen question, so updates never pile up.
  - Why: export gating runs on every change. On a 40-wall plan it took about 200 ms and now takes about 5 ms; planning takes about 10 ms. Both have timing tests.
- **Saves run one at a time.** A flush that arrives while a save is running queues a single follow-up.
  - Why: browsers fire `visibilitychange` and `pagehide` back to back. Two saves on the same revision made a single tab report a conflict with itself and stop saving.

## Phase 2

- **The owner deferred the end-of-Phase-1 hand test (2026-12-30) and asked to continue.** It is still owed: a person draws and measures a real room. Phase 1 is not marked as passed by a person.
  - Why: the owner's call. Person testing is batched for later.
- **Openings do not count toward "verified" yet.** Only walls, room diagonals and furniture walls do.
  - Why: the brief's verified rule names walls only. Asked the owner and no answer yet, so the brief stands.
- **I2-x, W3-1..3 and W4-x are not started.** They wait for real scans, designer DXF files and kadastro bylos (section 10 checkpoints). Phase 2 covers W2-1..W2-6, plus W3-4 and I4-3, which need no samples.
- **Floors line up on a reference point.** `alignFloor` moves the whole floor so its reference point lands on the other floor's. A new floor starts on top of the highest one, with that floor's reference point, wall height and slab.
  - Why: the brief's stairwell-corner alignment. Moving corners keeps wall ids, lengths and room ids.
- **A wall is as tall as the tallest room beside it.** A wall beside no room takes the floor height. Openings are validated against their own wall's height.
  - Why: a wall between a 2.7 m and a 3.2 m room reaches the higher ceiling.
- **When walls change, room-height overrides are carried to the new room ids.** A new room inherits from the smallest old room that contains it.
  - Why: room ids hash their walls, so splitting a room changes its id. Both halves keep the height.
- **Export needs every floor with walls verified.**
- **One wall outline for every output.** `shared/model3d/faces.ts` mitres each wall's two faces where they meet the next wall around the corner. Collinear walls end square.
  - IFC and the 2D DXF use that outline directly.
  - The 3D view and the 3D DXF cut it into vertical prisms around the openings (`wallPieces`).
  - Why: the brief says no boolean geometry, and the view and the files must agree. The first version extended 3D walls by half a thickness, which left teeth at angled corners and overlaps at T junctions (review).
- **The 3D view loads only when opened** (944 kB, 249 kB gzipped). Vite's chunk-size warning is about that chunk.
  - Why: the draw and measure screens, which every user opens, stay small.
- **Exports are written in TypeScript in `shared/`, not with IfcOpenShell or ezdxf on a server.** The plan doc's stack table names the Python libraries. Those two libraries now check every export in `pnpm check:exports`.
  - Why: the brief puts file export in `shared/`, and keeps the Python service for later IFC validation. Exporting on the device needs no server.
- **The 2D DXF uses `@tarikjabiri/dxf`** (MIT, no dependencies, maintained). It writes DXF 2007: UTF-8 text and `$INSUNITS` = 4 (mm).
  - Why: hand-writing R2000+ handles and owner tables is error-prone. ezdxf's strict reader and audit find no errors and make no fixes.
- **Exports flip y.** The plan is stored y-down, as drawn; CAD and IFC are y-up. `export/cad.ts` is the only place this happens, and the export check fails on a mirrored file.
- **One 2D DXF per floor.** Each file keeps the floor's own coordinates, so floors lined up in the app line up when overlaid in AutoCAD.
  - Each wall's centreline (A-WALL-CNTR) equals the model length; the faces are mitred at corners.
- **IFC4.** Walls are whole extrusions of their mitred outline. Openings are IfcOpeningElements that void the wall, and doors and windows fill them. Spaces are aggregated to storeys.
  - GlobalIds are hashed from project and element ids, so a re-export keeps its ids.
  - Openings reach 50 mm past the wall faces and under the floor, so cuts are clean.
  - Why: this is what Revit needs to put walls on levels and have doors cut walls. Revit cuts the walls, so the app still uses no boolean geometry.
- **Fixed export test plans** (`shared/src/test-fixtures/exportPlans.ts`) and their files are committed in `fixtures/exports/`. Verify fails when the files are stale. `docs/export-checklist.md` is the hand check in Revit and AutoCAD.
- **CI installs `uv`** for the export check. verify.sh stops if `uv` is missing rather than skipping the check.
- **A furniture wall must be typed or laser-measured** (I4-3). An unconfirmed furniture wall is handled like a doubted value: it is asked first, and it counts as unsure until confirmed, even when the solver already pins its length. Skipping it keeps export locked. You mark a furniture wall while drawing, with the selected wall's checkbox.
  - Why: the brief says a plan is verified only when every furniture wall is confirmed. Furniture is built to these walls, so inference is not enough.
- **A drag that changes a measured value marks it to measure again.** A measured wall or diagonal stretched beyond its tolerance by a corner drag goes back to sketch and is asked first, as with "Measure it again". Nudges within tolerance keep the measurement.
  - Why: the plan otherwise stayed verified while the exports disagreed with the typed lengths (review).
- **A merged room keeps the tallest override among the rooms it came from.** A wall bounding fewer than two rooms also takes the room around its middle (an island or a stub wall).
  - Why: the merged room's height used to depend on edge order. Island walls ignored the room around them (review).
- **A reference point can be unset** (null), and "Line up" waits until both floors have one. A new floor no longer copies the point of the floor below.
  - Why: an unset point at (0, 0) looked like a chosen one and threw floors off-screen (review).
- **Openings may not overlap when placed or resized, but a typed wall length that squeezes them is accepted.** The 3D model clips any overlap that remains. Two floors may not share an elevation. A height for a room that does not exist is refused.
