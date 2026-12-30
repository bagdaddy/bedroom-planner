"""Checks the exported fixture files with independent readers (W2-4, W2-5, W2-6).

Run: pnpm check:exports  (uv fetches pinned ezdxf and ifcopenshell; nothing is installed globally)

IFC: schema validation, millimetres, storeys and elevations, each wall in its storey, openings that
void their wall and are filled by a door or window, spaces per storey, not mirrored, and each wall's
volume after its openings are cut (IfcOpenShell's geometry engine) against expected.json.
DXF: strict read and audit with no errors and no fixes, millimetres, layers, centreline lengths
equal to the model, not mirrored, floor name kept.
"""
import json
import math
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


def mitre_points(floor: dict) -> list[tuple[float, float]]:
    """Corner points of the wall faces at every corner where exactly two walls meet, in CAD (y up).

    Worked out here from plan.json alone, not from the exporter: each wall face is its centreline
    offset by half its thickness; at a corner the right points are the face crossings that lie in
    front of both walls (inner) or behind both (outer). A mirrored wall outline misses them.
    """
    pos = {c["id"]: (c["x"], c["y"]) for c in floor["corners"]}
    out = []
    for cid, (cx, cy) in pos.items():
        walls = [w for w in floor["walls"] if cid in (w["from"], w["to"])]
        if len(walls) != 2:
            continue
        rays = []
        for w in walls:
            ox, oy = pos[w["to"] if w["from"] == cid else w["from"]]
            ln = math.hypot(ox - cx, oy - cy)
            rays.append(((ox - cx) / ln, (oy - cy) / ln, w["thickness"]["value"] / 2))
        (ax, ay, ha), (bx, by, hb) = rays
        den = ax * by - ay * bx
        if abs(den) < 1e-9:
            continue
        for sa in (1, -1):
            for sb in (1, -1):
                # c + sa*ha*na + s*a  =  c + sb*hb*nb + r*b, with n = (-dy, dx)
                px, py = -ay * sa * ha, ax * sa * ha
                qx, qy = -by * sb * hb, bx * sb * hb
                s_ = ((qx - px) * by - (qy - py) * bx) / den
                x, y = px + s_ * ax, py + s_ * ay
                along_a = x * ax + y * ay
                along_b = x * bx + y * by
                if along_a * along_b > 0:
                    out.append((cx + x, -(cy + y)))
    return out


def has_point(points, x: float, y: float, tol: float = LENGTH_TOL_MM) -> bool:
    return any(abs(px - x) <= tol and abs(py - y) <= tol for px, py in points)


def check(ok: bool, what: str) -> None:
    if not ok:
        failures.append(what)


def check_ifc(path: Path, expected: dict, plan: dict) -> None:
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
            # where each opening sits along its wall: its placement is relative to the wall's, at its middle
            got = sorted(
                (round(rel.RelatedOpeningElement.ObjectPlacement.RelativePlacement.Location.Coordinates[0] - o_width, 3), round(2 * o_width, 3))
                for rel in wall.HasOpenings
                for o_width in [opening_width(rel.RelatedOpeningElement) / 2]
            )
            want_spans = sorted((round(o["start"], 3), round(o["width"], 3)) for o in w["openings"])
            check(all(abs(a[0] - b[0]) <= LENGTH_TOL_MM and abs(a[1] - b[1]) <= LENGTH_TOL_MM for a, b in zip(got, want_spans)) and len(got) == len(want_spans),
                  f"{path.name}/{storey.Name}/{wall.Name}: openings at {got}, want {want_spans}")
            for rel in wall.HasOpenings:
                check(rel.RelatedOpeningElement.ObjectPlacement.PlacementRelTo == wall.ObjectPlacement,
                      f"{path.name}/{wall.Name}: opening not placed relative to its wall")
        spaces = [o for rel in storey.IsDecomposedBy for o in rel.RelatedObjects if o.is_a("IfcSpace")]
        check(len(spaces) == want["spaces"], f"{path.name}/{storey.Name}: {len(spaces)} spaces, want {want['spaces']}")
        for space in spaces:
            verts = ifcopenshell.util.shape.get_vertices(ifcopenshell.geom.create_shape(settings, space).geometry)
            # every plan is drawn at plan y >= 0, which is CAD y <= 0: a positive y means a mirrored file
            check(max(v[1] for v in verts) <= 1e-6 + 0.0, f"{path.name}/{storey.Name}: space reaches y>0, mirrored?")

    world = ifcopenshell.geom.settings()
    world.set("use-world-coords", True)
    for storey, floor in zip(storeys, sorted(plan["floors"], key=lambda fl: fl["elevation"])):
        verts = []
        for wall in (w for w in f.by_type("IfcWall") if ifcopenshell.util.element.get_container(w) == storey):
            geo = ifcopenshell.geom.create_shape(world, wall).geometry
            verts += [(v[0] * 1000, v[1] * 1000) for v in ifcopenshell.util.shape.get_vertices(geo)]
        for x, y in mitre_points(floor):
            check(has_point(verts, x, y), f"{path.name}/{storey.Name}: no wall corner at ({x:.1f}, {y:.1f}): mitre wrong or mirrored")

    for opening in f.by_type("IfcOpeningElement"):
        check(len(opening.VoidsElements) == 1 and opening.VoidsElements[0].RelatingBuildingElement.is_a("IfcWall"),
              f"{path.name}: opening {opening.GlobalId} voids no wall")
        fills = [r.RelatedBuildingElement for r in opening.HasFillings]
        check(len(fills) == 1 and fills[0].is_a() in ("IfcDoor", "IfcWindow"), f"{path.name}: opening {opening.GlobalId} unfilled")
    want_openings = [o for s in expected["storeys"] for w in s["walls"] for o in w["openings"]]
    check(len(f.by_type("IfcDoor")) == sum(o["kind"] == "door" for o in want_openings), f"{path.name}: door count")
    check(len(f.by_type("IfcWindow")) == sum(o["kind"] == "window" for o in want_openings), f"{path.name}: window count")


def opening_width(opening) -> float:
    """XDim of the opening's rectangle profile: its width along the wall."""
    solid = opening.Representation.Representations[0].Items[0]
    return solid.SweptArea.XDim


def check_dxf(path: Path, want: dict, floor: dict) -> None:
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
    ends = [(p.x, p.y) for e in msp.query("LINE") if e.dxf.layer == "A-WALL" for p in (e.dxf.start, e.dxf.end)]
    for x, y in mitre_points(floor):
        check(has_point(ends, x, y), f"{path.name}: no wall face corner at ({x:.1f}, {y:.1f}): mitre wrong or mirrored")
    texts = [e.dxf.text for e in msp.query("TEXT")]
    check(any(want["floor"] in t for t in texts), f"{path.name}: floor name {want['floor']!r} not in texts")


def check_dxf3d(path: Path, expected: dict, plan: dict) -> None:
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
    for n, floor in enumerate(sorted(plan["floors"], key=lambda fl: fl["elevation"]), start=1):
        pts = [(v.x, v.y) for f in faces if f.dxf.layer == f"F{n}-A-WALL" for v in f.wcs_vertices()]
        for x, y in mitre_points(floor):
            check(has_point(pts, x, y), f"{path.name}: F{n} has no wall corner at ({x:.1f}, {y:.1f}): mitre wrong or mirrored")
    ys = [v.y for f in faces for v in f.wcs_vertices()]
    check(max(ys) <= expected["dxf3d"]["maxHalfThickness"] + 1e-6, f"{path.name}: geometry at y={max(ys)}, mirrored?")


def main(root: Path) -> int:
    plans = sorted(p for p in root.iterdir() if (p / "expected.json").exists())
    if not plans:
        print(f"no export fixtures under {root}")
        return 1
    for plan in plans:
        expected = json.loads((plan / "expected.json").read_text(encoding="utf-8"))
        model = json.loads((plan / "plan.json").read_text(encoding="utf-8"))
        floors = sorted(model["floors"], key=lambda fl: fl["elevation"])
        check_ifc(plan / f"{plan.name}.ifc", expected, model)
        for want, floor in zip(expected["dxf"], floors):
            check_dxf(plan / want["file"], want, floor)
        check_dxf3d(plan / expected["dxf3d"]["file"], expected, model)
        print(f"checked {plan.name}: {len(expected['storeys'])} storeys, {len(expected['dxf'])} DXF plans")
    for f in failures:
        print(f"FAIL {f}")
    print("exports: all checks pass" if not failures else f"exports: {len(failures)} failures")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main(Path(sys.argv[1] if len(sys.argv) > 1 else "fixtures/exports")))
