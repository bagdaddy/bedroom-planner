# Solver contract (W1-6, feeds W1-7). Revision 2

What the solver takes, what it returns, and the test that proves each rule. Rules come from brief section 6. Revision 2 follows the contract review. The headings-then-lengths split is replaced by one joint solve, so angles and lengths can trade against each other.

## Model additions (update W1-1 validation and tests)

- **`Floor.measurements: Measurement[]`**, where `Measurement = { id, a, b, value: Dim }`: a corner-to-corner distance that is not a wall, such as a diagonal.
  - Validation: the id is unique across the project, both corners exist on the floor, `a !== b`, value > 0.
  - `deleteCorner` also deletes the measurements that use the corner.
- **`Floor.anchorCornerId?: string`**: the anchor. `solveFloor` sets it once, to the `from` corner of the first wall it finds confirmed. If it is unset, the solve uses the corner nearest the reference point and stores nothing.
  - Validation: the corner exists.
  - `deleteCorner` clears it when it points at the deleted corner.
- **`Corner.snapOff?: true`**: the user kept the drawn angle, so this corner is never snapped.
- **`Corner.snap`** is set only at two-wall corners. At a corner with three or more walls, each adjacent pair is still snapped on every solve, but nothing is stored there. `snapOff` turns all of them off.
- **`Corner.angle`** is written by the solver from geometry: the interior angle at a two-wall corner on a room boundary, otherwise the angle of the first adjacent pair. A confirmed typed angle is an input, held as a hard term. Typed angles are allowed only at two-wall corners; validation rejects them elsewhere.

## Formulation: one joint weighted least-squares solve

- **Unknowns:** the x and y of every corner except each component's anchor, which is fixed.
- **Terms.** Each term is a residual divided by σ, and the solve minimises Σ (r/σ)².

| Term | Residual | σ in the solve |
|---|---|---|
| Wall length, confirmed | ‖b−a‖ − L | 0.1 mm (hard) |
| Wall length, unconfirmed | ‖b−a‖ − L | the Dim's tolerance |
| Measurement (diagonal), confirmed | ‖b−a‖ − D | 0.1 mm (hard) |
| Angle pair, snapped or typed | φ − target | 0.005° (hard) |
| Angle pair, otherwise | φ − current angle | 0.5° (keeps layout: stretch, not skew) |
| Anchor wall heading | θ − its current heading, snapped to a multiple of 45° when within 3° | 0.005° (hard; fixes rotation) |

  The anchor wall is the first wall at the anchor corner, in array order.
- **Snapping:** an adjacent wall pair at a corner snaps to the nearest multiple of 45° when within 3°, unless the corner has `snapOff`. A two-wall corner stores `snap = { to, drawn }`. On later solves the stored snap stays, and `drawn` keeps the original value.
- **Method:** Levenberg–Marquardt, starting from the current corner positions. Dense normal equations are solved with ml-matrix, since floors are small. Convergence: a step under 0.01 mm, or 50 iterations.
- **Units:** every residual is in mm or radians. Angle Jacobians come from the atan2 of the two wall vectors.

### Contradictions: reported, never averaged

- **Detection:** after the solve, look at every hard term (confirmed lengths, diagonals, snapped or typed angles, and lengths that would fall to zero or below). For lengths and diagonals, compare the residual with 2 × the Dim's own tolerance (10 mm for typed values). For snapped angles, use 0.5°. Any term over its threshold is a contradiction. The floor is returned unchanged and nothing is applied.
- **Small disagreements:** a residual inside the threshold is accepted. The stored confirmed value stays as typed and the geometry may sit up to that far from it. So the invariant test checks corner distance against stored length within the Dim's tolerance.
- **Causes**, in this order:
  1. **Typo:** re-solve with each involved confirmed length or diagonal left out. If that solves, it is a cause, with `impliedValue` set to the geometric value in that solve.
  2. **Not square:** re-solve with each snapped corner of the involved rooms unsnapped and free (σ = 30°), then each adjacent pair of them. If that solves, it is a cause, with `askDiagonal` set to the diagonal joining the corner's two neighbours. The midpoint of that diagonal must lie inside the room; otherwise the next candidate is used.
- **Openings:** a solved length that no longer fits a typed opening (validation rule `opening-fits`) is a contradiction that involves that opening.

### Uncertainty

- **Information matrix:** H = JᵀWJ at the solution, with confirmed terms weighted at their own tolerance (typed 5 mm) instead of 0.1 mm. Covariance C = H⁻¹.
- **Per wall:** σ_L = √(gᵀ C g), where g = ∂L/∂x.
- **For W1-7, exposed:**
  - `uncertainty(floor) → { sigma: Record<wallId, number>, covariance, gradient(wallId) }`;
  - `sigmaAfter(floor, candidateWallIds[]) → Record<wallId, number>`, which assumes the candidates are typed at ±5 mm (rank-one updates of C).
- **σ convention:** `toleranceMm` is read as 1σ. A wall is within target when σ ≤ its target: 10 mm for furniture walls, 30 mm for others.

## Pure API (`shared/src/solver`)

```ts
solveFloor(floor: Floor): SolveResult
type SolveResult =
  | { ok: true; floor: Floor; snapped: string[]; iterations: number }
  | { ok: false; contradiction: Contradiction }
type Cause = { kind: 'typo'; id: string; impliedValue: number } | { kind: 'not-square'; cornerIds: string[]; askDiagonal: { a: string; b: string } }
type Contradiction = { message: string; involved: { kind: 'length' | 'angle' | 'measurement' | 'opening'; id: string; residual: number }[]; causes: Cause[] }
previewMeasurement(project, floorId, target: { wallId } | { measurementId }, value): SolveResult & { needsConfirmation?: { lidarValue: number } }
```

- **`solveFloor`** calls `followWall` on every opening whose wall length changes. A typed opening offset stays pinned to its corner, a sketched one keeps its proportion, and the width never changes.
- **`needsConfirmation`** is set when the wall's current length comes from LiDAR and the typed value is more than 50 mm from it.

## Commands

- **`solveFloor { floorId }`**. On a contradiction the command fails with the message, and the model and history stay unchanged.
- **Raw commands, batched by the UI:** `setLength`, `setOpeningOffset`, `addMeasurement { floorId, measurement }`, `setMeasurement { measurementId, value, source }`, `deleteMeasurement { measurementId }`, `snapOff { cornerId }` (sets `snapOff` and clears `snap`), and `snapOn { cornerId }`. The UI sends `batch [<raw>, solveFloor]`, so a measurement and its solve are one undo step.
- **Collinear merge** is not part of the solve. It belongs to sketch straightening (W1-4), where the first wall's id survives. A decision is recorded.

## Tests (`shared/src/solver/*.test.ts`)

- **Hand wobble:** each corner's drawn angle is off by up to ±2°, bounded per corner, and each length by up to ±3 %. The generator is seeded.
- **Tolerances:** 0.5 mm and 0.05°, unless stated otherwise.

| # | Room | Input | Expected values |
|---|---|---|---|
| 1 | Rectangle | wobbly 4000×3000; w1 typed 4120 | right angles; w1 = w3 = 4120; w2 = w4 = the precision-weighted mean of the two drawn values; anchor c1 unmoved |
| 2 | Square | 3000×3000; w1 = 3050 and w2 = 2980 typed | w3 = 3050, w4 = 2980, 90° everywhere |
| 3 | L-shape | 6000/3000/3000/2000/3000/5000 drawn; w1 = 6100, w2 = 3050, w4 = 2020, w5 = 3000 typed | w3 = 3100, w6 = 5070; angles 90 and 270 at the notch |
| 4 | U-shape | 8 walls; 6 typed | the other two follow from closure (computed in the test); right angles |
| 5 | Chamfer | rectangle with a 45° cut; 4 walls typed, including the chamfer | 135° at both cut corners; the other lengths computed |
| 6 | True odd angle | trapezoid drawn with an 80° corner; base typed longer | 80° not snapped (no `snap`); the angle stays 80 ± 0.5°; the room stretches along the base, so the legs keep their angles |
| 7 | Snap undo | quad drawn with an 88° corner | `snap = {to: 90, drawn: 88}`; after `batch [snapOff, solveFloor]` the angle is 88 ± 0.5° |
| 8 | Three rooms in a row | w_left typed, a wall confirmed in the middle room | the change spreads into the middle room and stops at its confirmed wall; the right room is unmoved |
| 9 | Openings | sketched door at 25 % and typed door offset 300; wall typed 20 % longer | sketched door at 25 % of the new length; typed door offset 300; widths unchanged |
| 10 | Diagonal | quad with all four walls typed (a real trapezoid) plus one diagonal typed | solves; the angles match the law of cosines within 0.05° |

### Further tests

- **Typo contradiction:** a rectangle with w1 typed 4000 and w3 typed 4100. Expect `ok: false`; both walls in `involved`; typo causes with implied values 4100 for w1 and 4000 for w3; a not-square cause; the floor unchanged.
- **2 mm is not a contradiction:** a rectangle with all four walls typed (4000, 3000, 4002, 3000) solves. The invariant then holds within 5 mm.
- **Not-square contradiction:** a room really drawn at 85°, wrongly snapped to 90 by the user, with four sides typed. Expect a not-square cause with an `askDiagonal` whose midpoint lies inside the room.
- **Command level:** a contradiction leaves `history` identical.
- **Three-wall corner (T-junction):** both pairs snap and the T stays straight. A typed angle at a three-wall corner is rejected by validation.
- **Nested room:** an inner room solves with its own anchor, and its walls do not move when the outer room is measured.
- **Anchor:** typing w3 and then w1 leaves the anchor at w3's `from`, which is unmoved. The plan shifts away from it.
- **Idempotent:** solving twice gives the same corners within 0.01 mm.
- **Negative length:** a typed value that would turn another wall to zero or below is reported as a contradiction.
- **`deleteCorner`:** with a measurement on the corner, it succeeds and the measurement is gone.
- **Invariant:** after a successful solve, every wall's corner distance equals its stored length within its tolerance.
- **Uncertainty:**
  - A sketched rectangle has every σ = σ_prior/√2 (computed in the test from the walls' tolerances), within 1 %.
  - After w1 is typed, w1 and w3 are at 5 ± 1 % (typed ±5 combined with w3's wide prior), and w2 and w4 are unchanged.
  - The rectangle has 2 free directions, the L-shape 4: the count of eigenvalues of C above (30 mm)².
  - For an L with all walls marked furniture walls, typing 4 independent walls leaves every σ ≤ 10.

## Revision 3 (second review)

1. **One tolerance figure.** A hard length or diagonal may be off by up to 2 × the Dim's tolerance. The invariant test uses the same 2×.
2. **Drawn angle is stored.** `Corner.drawnAngle?: number` is written at a two-wall corner on its first solve. It holds the angle CCW from the lower-id wall to the other, in (0, 360). The soft term and the snap check aim at `drawnAngle`, not the current angle, so odd angles never drift into a snap. `moveCorner` clears `drawnAngle` and `snap` on the moved corner and its neighbours, because the user re-drew them. `snap.to` and `snap.drawn` are shown folded to ≤ 180 (88, not 272). Corners with three or more walls still aim at the current angle; they are nearly always snapped 90/180 pairs.
   - New test: an 86.5° corner stays unsnapped through three measurements in a row.
3. **Typed angles:** no `setAngle` command in this task. The solver still holds a confirmed angle as a hard term. `addWall` and `splitWall` reset a typed angle, `snap` and `drawnAngle` at any corner whose wall count changes.
   - New test: `addWall` from a corner with a typed angle succeeds.
4. **Corners with no walls** are left out of the solve and the uncertainty.
5. **Not converging** in 50 iterations returns `ok: false`, with message `did not converge` and no causes.
6. **Corrected tests.**
   - **Test 5:** type 3 walls (w1, w5 and the chamfer). The room has n − 2 = 3 free lengths, so a 4th typed wall over-determines it.
   - **Test 7:** a quad drawn with 88° at c1 and 92° at c4. `snapOff` on both, then solve: c1 = 88 ± 0.5. Unsnapping one corner alone can't work, because the angles must sum to 360.
   - **Test 8:**
     - Rooms 3000 wide and 3000 tall in a row. Top T1, T2, T3; bottom B1, B2, B3; verticals V0 to V3.
     - T2 is typed 3000, then T1 typed 3300.
     - Expect T2 = T3 = B2 = B3 = 3000 and B1 = 3300, heights unchanged, and the right room shifted +300 with its shape unchanged.
   - **Typo test:** the rectangle with w1 = 4000 and w3 = 4100 must also give a not-square cause for the pair at the ends of w2 (or w4). Its `askDiagonal` joins the pair's first corner's other neighbour and the pair's second corner, and its midpoint lies inside the room.
   - **Free-direction count:** the number of eigenvalues of the wall-length covariance above (30 mm)².
   - **Test 10:** every angle is more than 3° from a multiple of 45°.
7. **`sigmaAfter`** takes `{ wallId } | { a, b }` candidates, so a diagonal can be ranked. ml-matrix is recorded in `decisions.md`.

## Revision 4 (after the code review of da22817)

What changed, and why:

1. **One solve, not two stages.**
   - Typed lengths and measurements weigh at their own tolerance. Snapped or typed angles are near-exact (0.005°). A disagreement between typed values is absorbed by those values, and it is a contradiction when one is off by more than 2 × its tolerance.
   - The two-stage fit held snapped angles at 0.005° against sketch lengths at 1000 mm. When typed walls disagreed by a few millimetres, the cheapest fix was to stretch the room by metres, and the solve still reported ok.
   - Letting angles bend instead has the same flaw, because a taller room needs less bend to hide the same offset.
2. **Soft targets are the values as first drawn.**
   - `Wall.drawnLength` and `Corner.drawn = { from: wallId, deg }` are written by the first solve and cleared when the user re-draws.
   - Soft lengths and angles aim at them, so the result depends only on drawn and measured values. Solving again changes nothing (within 0.01 mm).
   - Earlier, every solve overwrote the sketch lengths it would aim at next time, so the plan crept.
   - The drawn angle names the wall it is measured from. It is ignored once that wall no longer meets the corner, which happens after `splitWall`.
3. **Unsnapped drawn angles weigh at their real accuracy:** 5° for sketch or photo, 1° for scanned or file. Any measurement outweighs them.
4. **Anchors:** `Floor.anchorCornerIds` holds one per separate group of walls, kept from that group's first typed wall.
5. **Not converging:**
   - LM counts a run where no step is accepted as converged only when the gradient is flat.
   - A solve that does not converge still searches for typo causes. It reports `did not converge` only when none is found.
6. **Not-square causes are ranked by how much they bend the drawing** (the fit's χ²). Only those within 3 × the least-bending one, plus 0.1, are offered.
7. **API as built:**
   - `uncertainty(floor)` returns the σ per wall, the covariance and the information matrix.
   - `distanceSigma` and `covarianceAfter` cover any corner pair.
   - `needsConfirmation` (the LiDAR 50 mm rule) lives in `shared/src/measure/loop.ts`.
   - The answer preview is `web/src/measure/answer.ts`. It runs the raw command and then `solveFloor`.

## Revision 5 (second review of the fixes)

1. **Drawn angles are stored per wall pair, at every corner:** `Corner.drawn = [{ a, b, deg }]`, measured CCW from a to b.
   - Before, corners where three or more walls meet still aimed at their current angle, so the plan crept after `snapOff` or next to a stub wall.
2. **At a junction, any non-neighbouring pair whose drawn angle snaps is held too.** A stub wall added at a room corner no longer silently drops the room's right angle.
3. **The cause search tries only the most strained candidates:** the 4 confirmed values and 5 snapped corners with the largest |residual / σ| in the failed fit, and at most 16 re-solves.
   - Each re-solve starts from where the failed fit ended, and LM steps use Cholesky.
   - On a desktop a contradiction takes about 22–36 ms on a 40-wall floor and 38–74 ms on a 60-wall floor. The budget is 100 ms, now a test; CI runners are about 1.8× slower.
