"""Checks the exported fixture files with independent readers (W2-4, W2-5, W2-6).

Run: pnpm check:exports  (uv fetches pinned ezdxf and ifcopenshell; nothing is installed globally)

IFC: schema validation, millimetres, storeys and elevations, each wall in its storey, openings that
void their wall and are filled by a door or window, spaces per storey, not mirrored, and each wall's
volume after its openings are cut (IfcOpenShell's geometry engine) against expected.json.
DXF: strict read and audit with no errors and no fixes, millimetres, layers, centreline lengths
equal to the model, not mirrored, floor name kept.
"""
import json
import sys
from pathlib import Path

import ezdxf
import ifcopenshell
import ifcopenshell.geom
import ifcopenshell.util.element
import ifcopenshell.util.shape
import ifcopenshell.util.unit
import ifcopenshell.validate

DXF_LAYERS = {"A-WALL", "A-WALL-CNTR", "A-DOOR", "A-GLAZ", "A-AREA", "A-ANNO-TEXT"}
LENGTH_TOL_MM = 0.5
VOLUME_REL_TOL = 1e-3

failures: list[str] = []


def check(ok: bool, what: str) -> None:
    if not ok:
        failures.append(what)


def check_ifc(path: Path, expected: dict) -> None:
    f = ifcopenshell.open(str(path))
    check(f.schema == "IFC4", f"{path.name}: schema {f.schema}, want IFC4")
    logger = ifcopenshell.validate.json_logger()
    ifcopenshell.validate.validate(f, logger)
    check(not logger.statements, f"{path.name}: schema validation: {logger.statements[:3]}")
    scale = ifcopenshell.util.unit.calculate_unit_scale(f)
    check(abs(scale - 0.001) < 1e-12, f"{path.name}: unit scale {scale}, want 0.001 (mm)")
    check(f.by_type("IfcProject")[0].Name == expected["project"], f"{path.name}: project name")

    storeys = sorted(f.by_type("IfcBuildingStorey"), key=lambda s: s.Elevation)
    check([(s.Name, s.Elevation) for s in storeys] == [(e["name"], e["elevation"]) for e in expected["storeys"]],
          f"{path.name}: storeys {[(s.Name, s.Elevation) for s in storeys]}")

    settings = ifcopenshell.geom.settings()
    for storey, want in zip(storeys, expected["storeys"]):
        walls = sorted((w for w in f.by_type("IfcWall") if ifcopenshell.util.element.get_container(w) == storey),
                       key=lambda w: int(w.Name.split()[-1]))
        check([w.Name for w in walls] == [w["name"] for w in want["walls"]], f"{path.name}/{storey.Name}: walls {[w.Name for w in walls]}")
        for wall, w in zip(walls, want["walls"]):
            shape = ifcopenshell.geom.create_shape(settings, wall)
            vol_mm3 = ifcopenshell.util.shape.get_volume(shape.geometry) * 1e9
            check(abs(vol_mm3 - w["volume"]) <= VOLUME_REL_TOL * w["volume"],
                  f"{path.name}/{storey.Name}/{wall.Name}: volume {vol_mm3:.0f} mm3, want {w['volume']:.0f} (openings cut?)")
            check(len(wall.HasOpenings) == len(w["openings"]), f"{path.name}/{wall.Name}: {len(wall.HasOpenings)} openings")
        spaces = [o for rel in storey.IsDecomposedBy for o in rel.RelatedObjects if o.is_a("IfcSpace")]
        check(len(spaces) == want["spaces"], f"{path.name}/{storey.Name}: {len(spaces)} spaces, want {want['spaces']}")
        for space in spaces:
            verts = ifcopenshell.util.shape.get_vertices(ifcopenshell.geom.create_shape(settings, space).geometry)
            # every plan is drawn at plan y >= 0, which is CAD y <= 0: a positive y means a mirrored file
            check(max(v[1] for v in verts) <= 1e-6 + 0.0, f"{path.name}/{storey.Name}: space reaches y>0, mirrored?")

    for opening in f.by_type("IfcOpeningElement"):
        check(len(opening.VoidsElements) == 1 and opening.VoidsElements[0].RelatingBuildingElement.is_a("IfcWall"),
              f"{path.name}: opening {opening.GlobalId} voids no wall")
        fills = [r.RelatedBuildingElement for r in opening.HasFillings]
        check(len(fills) == 1 and fills[0].is_a() in ("IfcDoor", "IfcWindow"), f"{path.name}: opening {opening.GlobalId} unfilled")
    want_openings = [o for s in expected["storeys"] for w in s["walls"] for o in w["openings"]]
    check(len(f.by_type("IfcDoor")) == sum(o["kind"] == "door" for o in want_openings), f"{path.name}: door count")
    check(len(f.by_type("IfcWindow")) == sum(o["kind"] == "window" for o in want_openings), f"{path.name}: window count")


def check_dxf(path: Path, want: dict) -> None:
    doc = ezdxf.readfile(str(path))
    audit = doc.audit()
    check(not audit.errors and not audit.fixes, f"{path.name}: audit {len(audit.errors)} errors, {len(audit.fixes)} fixes")
    check(doc.header.get("$INSUNITS") == 4, f"{path.name}: $INSUNITS {doc.header.get('$INSUNITS')}, want 4 (mm)")
    layers = {layer.dxf.name for layer in doc.layers}
    check(DXF_LAYERS <= layers, f"{path.name}: missing layers {DXF_LAYERS - layers}")
    msp = doc.modelspace()
    centre = [e for e in msp.query("LINE") if e.dxf.layer == "A-WALL-CNTR"]
    lengths = sorted(e.dxf.start.distance(e.dxf.end) for e in centre)
    model = sorted(want["wallLengths"])
    check(len(lengths) == len(model) and all(abs(a - b) <= LENGTH_TOL_MM for a, b in zip(lengths, model)),
          f"{path.name}: centrelines {lengths}, want {model}")
    check(all(max(e.dxf.start.y, e.dxf.end.y) <= 1e-6 for e in centre), f"{path.name}: walls at y>0, mirrored?")
    texts = [e.dxf.text for e in msp.query("TEXT")]
    check(any(want["floor"] in t for t in texts), f"{path.name}: floor name {want['floor']!r} not in texts")


def check_dxf3d(path: Path, expected: dict) -> None:
    doc = ezdxf.readfile(str(path))
    audit = doc.audit()
    check(not audit.errors and not audit.fixes, f"{path.name}: audit {len(audit.errors)} errors, {len(audit.fixes)} fixes")
    check(doc.header.get("$INSUNITS") == 4, f"{path.name}: $INSUNITS {doc.header.get('$INSUNITS')}, want 4 (mm)")
    faces = list(doc.modelspace().query("3DFACE"))
    for n, storey in enumerate(expected["storeys"], start=1):
        layer = f"F{n}-A-WALL"
        on = [f for f in faces if f.dxf.layer == layer]
        check(bool(on), f"{path.name}: no faces on {layer}")
        if not on:
            continue
        zs = [v.z for f in on for v in f.wcs_vertices()]
        top = storey["elevation"] + max(w["height"] for w in storey["walls"])
        check(abs(min(zs) - storey["elevation"]) < 1e-6 and abs(max(zs) - top) < 1e-6,
              f"{path.name}: {layer} spans z {min(zs)}..{max(zs)}, want {storey['elevation']}..{top}")
        kinds = {o["kind"] for w in storey["walls"] for o in w["openings"]}
        for kind, suffix in (("door", "A-DOOR"), ("window", "A-GLAZ")):
            if kind in kinds:
                check(any(f.dxf.layer == f"F{n}-{suffix}" for f in faces), f"{path.name}: no {kind} panels on F{n}-{suffix}")
    ys = [v.y for f in faces for v in f.wcs_vertices()]
    check(max(ys) <= expected["dxf3d"]["maxHalfThickness"] + 1e-6, f"{path.name}: geometry at y={max(ys)}, mirrored?")


def main(root: Path) -> int:
    plans = sorted(p for p in root.iterdir() if (p / "expected.json").exists())
    if not plans:
        print(f"no export fixtures under {root}")
        return 1
    for plan in plans:
        expected = json.loads((plan / "expected.json").read_text(encoding="utf-8"))
        check_ifc(plan / f"{plan.name}.ifc", expected)
        for want in expected["dxf"]:
            check_dxf(plan / want["file"], want)
        check_dxf3d(plan / expected["dxf3d"]["file"], expected)
        print(f"checked {plan.name}: {len(expected['storeys'])} storeys, {len(expected['dxf'])} DXF plans")
    for f in failures:
        print(f"FAIL {f}")
    print("exports: all checks pass" if not failures else f"exports: {len(failures)} failures")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main(Path(sys.argv[1] if len(sys.argv) > 1 else "fixtures/exports")))
