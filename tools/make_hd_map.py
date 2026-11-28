# Rasterises the 1938 nation map from the historical-basemaps GeoJSON (GPL-3.0) at a chosen grid size.
# Output: js/map-data.js in the same format as before: {w, h, names, runs}, RLE of nation indices.
# Usage: python3 tools/make_hd_map.py <world_1938.geojson> <width> <height> [--check]
import json, sys, pathlib
import numpy as np
import shapely
from shapely.geometry import shape
from shapely import prepared

root = pathlib.Path(__file__).resolve().parent.parent
geo_path, W, H = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
check = "--check" in sys.argv

src = (root / "js/map-data.js").read_text()
old = json.loads(src[src.index("{"):src.rindex("}") + 1])
names = old["names"]          # index 0 sea, 1 unnamed land, then the nations the game knows

feats = json.load(open(geo_path))["features"]
by_name = {}
for f in feats:
    n = f["properties"].get("NAME")
    if n in names:
        by_name.setdefault(n, []).append(shape(f["geometry"]))

# Cell centres in lon/lat, same orientation as the existing map (row 0 = north).
lon = -180 + (np.arange(W) + 0.5) * 360 / W
lat = 90 - (np.arange(H) + 0.5) * 180 / H
LON, LAT = np.meshgrid(lon, lat)
LON = LON.ravel(); LAT = LAT.ravel()

grid = np.zeros(W * H, dtype=np.uint16)   # 0 = sea
grid[:] = 0
missing = [n for n in names[2:] if n not in by_name]
for idx, n in enumerate(names):
    if idx < 2 or n not in by_name:
        continue
    geom = shapely.unary_union(by_name[n])
    minx, miny, maxx, maxy = geom.bounds
    sel = np.where((LON >= minx) & (LON <= maxx) & (LAT >= miny) & (LAT <= maxy))[0]
    if not len(sel):
        continue
    pg = prepared.prep(geom)
    inside = shapely.contains_xy(geom, LON[sel], LAT[sel])
    grid[sel[inside]] = idx
# Unnamed land (index 1) is not drawn from the GeoJSON; keep it as before: land with no nation.

def rle(arr):
    out = []
    start = 0
    for i in range(1, len(arr) + 1):
        if i == len(arr) or arr[i] != arr[start]:
            out += [int(arr[start]), i - start]
            start = i
    return out

if check:
    old_grid = np.zeros(old["w"] * old["h"], dtype=np.int64)
    p = 0
    r = old["runs"]
    for k in range(0, len(r), 2):
        old_grid[p:p + r[k + 1]] = r[k]; p += r[k + 1]
    print("old size", old["w"], old["h"], "agreement at same size:", end=" ")
    if (W, H) == (old["w"], old["h"]):
        print(round(float((old_grid == grid).mean()) * 100, 2), "%")
    else:
        print("n/a (different size)")
    print("names with no feature:", missing)
    sys.exit(0)

out = {"w": W, "h": H, "names": names, "runs": rle(grid)}
(root / "js/map-data.js").write_text("export const MAP = " + json.dumps(out, separators=(",", ":")) + ";\n")
print("wrote", W, "x", H, "runs", len(out["runs"]) // 2, "missing names:", missing)
