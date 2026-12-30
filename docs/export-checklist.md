# Export checklist: Revit and AutoCAD by hand (W2-6)

Anyone on the team can run this in under 30 minutes. It covers the end-of-Phase-2 person checkpoint: "Exports opened in real Revit and AutoCAD."

Automated checks run first, on every commit (`pnpm check:exports`, part of `.claude/verify.sh`):
- IfcOpenShell checks the IFC: schema, units, storeys, openings, and wall volumes with the openings cut.
- ezdxf checks the DXF: strict read, units, layers and centreline lengths.

This checklist covers what those checks cannot: whether the real programs open the files the way a designer expects.

## Files

The fixed test plans and their exports live in `fixtures/exports/`, one folder per plan:

| Folder | What it tests | Files |
|---|---|---|
| `one-room/` | One 4.0 × 3.0 m room with one door and one window: the simplest case | `one-room.ifc`, `one-room-ground-floor.dxf`, `one-room-3d.dxf` |
| `two-floors/` | Two storeys, 250 mm outer walls, a 100 mm inner wall (T junctions), a 3.1 m room on the upper floor, Lithuanian names, an apostrophe in the project name | `two-floors.ifc`, `two-floors-pirmas-aukstas.dxf`, `two-floors-antras-aukstas.dxf`, `two-floors-3d.dxf` |
| `angled/` | A 135° corner and a diagonal wall with a window | `angled.ifc`, `angled-ground-floor.dxf`, `angled-3d.dxf` |
| `island/` | A 6 × 6 m room, 3000 mm high, around a 1 × 1 m shaft: a room with a hole | `island.ifc`, `island-ground-floor.dxf`, `island-3d.dxf` |

Each folder also holds:
- `expected.json`: every number below, per wall.
- `plan.json`: the model the files were made from.

If the exporters change, regenerate the files with `pnpm export:fixtures`. Verify fails while they are stale.

Write the result of each step (pass, or fail with a screenshot) in the record at the bottom.

## Revit (about 15 minutes)

Open each `.ifc` with **File → Open → IFC**, using the default import options.

1. **Opens without errors** (all three files). Note any warning dialog.
2. **Levels.** In an elevation view:
   - `two-floors.ifc` shows two levels: *Pirmas aukštas* at 0 and *Antras aukštas* at 2900. The names show with ą, š and ž, not `?` or `\X2\`.
   - The project name reads *Namas 'Žvėrynas'*.
3. **Walls on the right levels.**
   - On *Pirmas aukštas*, 7 walls. Select one: its level is *Pirmas aukštas*.
   - On *Antras aukštas*, 4 walls, each 3100 mm high (the room override).
   - Ground floor walls are 2700 mm high.
4. **Doors cut their walls.**
   - In 3D, every door and window shows as a hole through its wall, with the panel inside.
   - `one-room`: the door is in the top wall (Wall 1), 500 mm from the top-left corner, 800 wide and 2100 high.
   - The window is in the right wall: sill at 900, head at 2100.
5. **Not mirrored.**
   - In the plan view of `one-room`, the door is in the top wall near the top-left corner, as drawn in the app.
   - In `angled`, the diagonal wall is at the bottom right.
6. **Sizes.**
   - Measure `one-room` Wall 1 from corner to corner along its centre: 4000 mm.
   - Measure `angled` Wall 3, the diagonal: 2828 mm.
7. **Rooms.**
   - Spaces appear: 2 on *Pirmas aukštas*, 1 on *Antras aukštas*.
   - In `island.ifc`, the big room's space has a hole where the shaft is, and the shaft is its own space. They do not overlap.
   - The shaft walls are 3000 mm high, like the room around them.
8. **Stacking.** In 3D, the upper floor sits over the left room of the ground floor. Its right-hand outer wall lines up with the ground floor's inner wall at x = 5000.

## AutoCAD (about 10 minutes)

Open each `.dxf`.

1. **Opens without errors or a recovery prompt.** Type `AUDIT` and answer No: it reports 0 errors.
2. **Units.** Type `UNITS`: the insertion scale is Millimeters.
3. **Layers.** The layer manager lists A-WALL, A-WALL-CNTR, A-DOOR, A-GLAZ, A-AREA and A-ANNO-TEXT.
4. **True scale.**
   - In `one-room-ground-floor.dxf`, run `DIST` along a line on A-WALL-CNTR: 4000 and 3000.
   - In `angled-ground-floor.dxf`, the diagonal centreline is 2828.43.
   - These equal the measured lengths in the app.
5. **Wall faces.**
   - Outer and inner faces meet cleanly at every corner, including the 135° one and the T junctions in `two-floors-pirmas-aukstas.dxf`.
   - There are gaps with jamb lines at doors and windows.
   - Doors show a swing arc.
6. **Not mirrored.** The door in `one-room` is in the top wall near the top-left corner. The diagonal in `angled` is at the bottom right.
7. **Text.**
   - The title reads *Namas 'Žvėrynas': Pirmas aukštas* (and *Antras aukštas* in the other file), with Lithuanian letters intact.
   - Each room is labelled with its area: *Room 1 11.31 m²* in `one-room`. That is the floor area inside the wall faces, not the 12.00 m² between centrelines.

## AutoCAD 3D (about 5 minutes, W3-4)

Open `two-floors-3d.dxf`.

1. **Opens without errors.** `AUDIT` reports 0 errors.
2. **3D at true scale.**
   - Switch to a 3D view (`-VIEW` → SWISO) with the Realistic visual style.
   - Two stacked floors of walls. Ground walls run from z 0 to 2700, upper walls from 2900 to 6000.
   - `DIST` between the two outer front corners at the top of the ground walls: 8250. That is 8000 between centres plus half of each 250 mm corner wall. The front is two walls, split at the inner wall, so measure corner to corner, not along one edge.
3. **Openings.** Doors and windows are holes with a thin panel inside, on their own layers.
4. **Layers.** F1-A-WALL, F1-A-DOOR, F1-A-GLAZ and F2-A-WALL, F2-A-GLAZ. Turning off F2-A-WALL hides the upper floor's walls only.

## Record

| Date | Who | Revit version | AutoCAD version | Result | Notes |
|---|---|---|---|---|---|
| | | | | | |
