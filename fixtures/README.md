# fixtures/

Test material that is **safe to commit**: invented plans, anonymised scans, sample DXF files, redacted kadastro pages.

Never put real client files here. Real material (kadastro bylos, designer DXF files, apartment scans) stays outside the repo. Point tests at it through a local path; the gitignored `private-fixtures/` folder is a convenient place.

Planned folders:

- `scans/`: RoomPlan JSON exports (I1-4)
- `dxf/`: designer DXF samples (P-2, W3-*)
- `kadastro/`: kadastro byla pages (P-2, W4-*)
