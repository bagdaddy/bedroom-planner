# Solver contract (W1-6, feeds W1-7)

What the solver takes, what it returns, and the test that proves each rule. Rules come from brief section 6.

## Model additions

- `Floor.measurements: Measurement[]`, where `Measurement = { id, a, b, value: Dim }`: a corner-to-corner distance (a diagonal) that is not a wall. Validation: unique id, both corners exist on the floor, `a !== b`, value > 0.
- `Corner.snapOff?: true`: the user undid the snap at this corner; never snap it again until `snapOn`.
- `Corner.angle` is derived by the solver from geometry. It is the interior angle where the corner sits on a room boundary, otherwise the angle between its first two walls. A typed angle (`source: typed`, confirmed) is an input: the solver holds it as a hard constraint.

## Pure API (`shared/src/solver`)

```ts
solveFloor(floor: Floor, opts?: { anchorCornerId?: string }): SolveResult
type SolveResult =
  | { ok: true; floor: Floor; uncertainty: Record<wallId, number /* 1-sigma mm */>; snapped: cornerId[] }
  | { ok: false; contradiction: Contradiction }
type Contradiction = {
  message: string
  residualMm: number
  involved: { kind: 'length' | 'angle' | 'measurement'; id: string; value: number }[]
  causes: { kind: 'typo'; id: string; impliedValue: number }[] | { kind: 'not-square'; cornerId: string }[]
  askDiagonal?: { a: cornerId; b: cornerId }
}
```

## Formulation

Two linear stages per connected wall component.

1. **Headings.** The unknowns are the wall directions. At each corner, each pair of angularly adjacent walls gets a relative angle row:
   - **Hard rows:** a confirmed typed angle; or the drawn angle snapped to the nearest multiple of 45° when within 3° and the corner is not `snapOff`.
   - **Soft rows:** every other angle, held at its drawn value with σ = 0.5°. Rooms therefore stretch instead of skewing.
   - **Anchor wall:** its heading is hard, at its drawn heading, snapped to a multiple of 45° when within 3°.
2. **Lengths.** The unknowns are all wall lengths.
   - **Prior:** the current value, with σ = the Dim's tolerance.
   - **Hard rows:** each independent cycle of a spanning tree must close, Σ ±Lᵢ·uᵢ = 0 (x and y); and each confirmed length equals its value.
   - **Solution:** Gaussian conditioning, `x = m + Σ Aᵀ (A Σ Aᵀ)⁺ (b − A m)`. The pseudo-inverse absorbs redundant rows. Corner positions are then rebuilt from the anchor along the spanning tree.
3. **Diagonal measurements** are turned into a confirmed angle with the law of cosines, at the corner they close a triangle with (two adjacent walls, both confirmed). A diagonal with no such triangle is kept and reported as unused.

- **Anchor:** an endpoint of the first confirmed wall (the `from` corner); else the corner nearest the floor's reference point. Its position is fixed. Each disconnected component uses its own anchor, chosen the same way.
- **Contradiction:** after conditioning, a hard row still off by more than 1 mm (length) or 0.05° (angle). The input floor is then returned unchanged, never averaged.
  - **Causes:** re-solve with each confirmed length dropped in turn. If that solves, it is a typo cause, with the value the other constraints imply. Then re-solve with each snapped corner in the cycle unsnapped. If that solves, it is a not-square cause, and `askDiagonal` names the diagonal across that corner.
- **Uncertainty:** the posterior σ of each length. Here confirmed lengths are soft at their own tolerance, so derived walls inherit it.

## Commands

- `solveFloor { floorId }` runs the solver. On a contradiction the command fails with the message, and the model and history are unchanged.
- `setLength` and `setOpeningOffset` stay raw. The UI's measuring action dispatches `batch [setLength, solveFloor]`, so a measurement and its solve are one undo step. A pure `previewMeasurement(project, wallId, value)` returns the `SolveResult` first, for the contradiction dialog.
- `addMeasurement { floorId, measurement }`, `deleteMeasurement { measurementId }`.
- `snapOff { cornerId }`, `snapOn { cornerId }` (per-corner undo of a snap).
- Collinear merge is not part of solving. It belongs to straightening a sketch (W1-4), where the first wall's id survives.

## Tests: the ten rooms (`shared/src/solver/solver.test.ts`)

Each room is drawn with small hand wobble (1–2.5°, ±3 %), then solved. Each case is a set of numeric assertions with 0.5 mm / 0.01° tolerance.

| # | Room | Input | Expect |
|---|---|---|---|
| 1 | Rectangle | wobbly 4000×3000, w1 typed 4120 | right angles; w1 = w3 = 4120; w2 = w4 (unchanged sketch); c1 fixed |
| 2 | Square | 3000×3000, w1 and w2 typed | all four walls match the typed values, angles 90° |
| 3 | L-shape | 6 walls, 4 typed | all lengths determined; closure exact; interior angle 270 at the notch |
| 4 | U-shape | 8 walls | right angles kept, closes |
| 5 | Chamfer | rectangle with one 45° cut corner | two 135° corners kept |
| 6 | True odd angle | trapezoid with an 80° corner drawn | 80° not snapped (`snap` unset), angle kept within 0.5°, room closes |
| 7 | Snap undo | quad drawn with an 88° corner | snapped to 90 with `snap = {to: 90, drawn: 88}`; after `snapOff` it solves back to 88 |
| 8 | Two rooms | shared middle wall, one outer wall typed | change spreads to the neighbour; a confirmed wall in the neighbour does not move |
| 9 | Openings | sketched door + typed door; wall stretched by measurement | sketched door keeps proportion; typed door keeps its offset from its corner; widths unchanged |
| 10 | Diagonal | quad, two adjacent walls typed, diagonal typed | the corner angle follows the law of cosines, confirmed |

Further tests:

- **Contradiction.** A rectangle with w1 typed 4000 and w3 typed 4100. Expect `ok: false`, an `involved` list containing both, typo causes implying 4100 and 4000, and the floor unchanged.
- **Invariant.** After `solveFloor` succeeds, every wall's corner distance equals its stored length within 0.5 mm.
- **Uncertainty.** A sketched rectangle has every σ ≥ 1000. After w1 is typed, w1 and w3 have σ ≤ 5 + ε and w2 and w4 are still ≥ 1000.
- **Anchor.** The anchor corner's coordinates are identical before and after.
