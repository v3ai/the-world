"""The ground under the region frame above Greenwich (js/world_matter.js, FT.region): what covers the land, from ESA WorldCover 2021
(10 m, CC BY 4.0: "© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover
consortium"), drawn in the colours each kind of cover has seen from the air in summer. It is a map of land cover made to look like the
ground, not a photograph: every built-up block, wood, field and river is where WorldCover puts it; the colours are typical, not measured.

Three pictures, square, north up, centred on the park (51.4769 N, 0.0005 W), on a grid of kilometres east and north of it (the region frame's
own axes: x east, z south):
  assets/textures/london_landcover_near_2048.jpg  +-12 km, about 12 m a pixel (WorldCover's own detail)
  assets/textures/london_landcover_2048.jpg   +-60 km, about 59 m a pixel
  assets/textures/london_landcover_far_1024.jpg  +-600 km, about 1.2 km a pixel (out to the haze at the horizon)
and the classes themselves (WorldCover's codes, 10 trees ... 80 water, as grey levels) +-12 km and +-60 km, 1024 pixels:
  assets/textures/london_cover_classes_12km.png, london_cover_classes_60km.png
The land cover is read over HTTP from ESA's open copy on Amazon S3 (cloud-optimised GeoTIFFs: only the windows needed are fetched).
Usage: python tools/region/london_landcover.py   (needs numpy, Pillow, rasterio)
"""
import math, sys
import numpy as np
from PIL import Image
import rasterio
from rasterio.windows import from_bounds
from rasterio.enums import Resampling

LAT0, LON0, R = 51.4769, -0.0005, 6371.0
URL = 'https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_{}_Map.tif'
SEA = 80  # outside the tiles (open sea has none): water

def tile_name(lat, lon):
    a, o = int(math.floor(lat / 3) * 3), int(math.floor(lon / 3) * 3)
    return f"{'N' if a >= 0 else 'S'}{abs(a):02d}{'E' if o >= 0 else 'W'}{abs(o):03d}", a, o

def mosaic(lat_min, lat_max, lon_min, lon_max, deg):
    """land cover classes on a lat/lon grid of `deg` degrees a pixel (north up)"""
    H, W = int(math.ceil((lat_max - lat_min) / deg)), int(math.ceil((lon_max - lon_min) / deg))
    M = np.full((H, W), SEA, np.uint8)
    seen = set()
    for la in np.arange(math.floor(lat_min / 3) * 3, lat_max, 3):
        for lo in np.arange(math.floor(lon_min / 3) * 3, lon_max, 3):
            name, a, o = tile_name(la + .1, lo + .1)
            if name in seen: continue
            seen.add(name)
            b = (max(lon_min, o), max(lat_min, a), min(lon_max, o + 3), min(lat_max, a + 3))
            if b[0] >= b[2] or b[1] >= b[3]: continue
            r0, r1 = int(round((lat_max - b[3]) / deg)), int(round((lat_max - b[1]) / deg))
            c0, c1 = int(round((b[0] - lon_min) / deg)), int(round((b[2] - lon_min) / deg))
            if r1 <= r0 or c1 <= c0: continue
            try:
                with rasterio.open(URL.format(name)) as src:
                    win = from_bounds(*b, transform=src.transform)
                    d = src.read(1, window=win, out_shape=(r1 - r0, c1 - c0), resampling=Resampling.mode if deg > 1 / 2000 else Resampling.nearest, boundless=True, fill_value=0)
            except Exception as e:  # no tile: open sea
                print('  no tile', name, type(e).__name__, file=sys.stderr); continue
            d = np.where(d == 0, SEA, d)
            M[r0:r1, c0:c1] = d
            print('  read', name, d.shape, file=sys.stderr)
    return M

def hashf(ix, iy, k):
    h = (ix * 374761393 + iy * 668265263 + k * 1442695041) & 0xffffffff
    h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff
    return ((h ^ (h >> 16)) & 0xffff) / 65535.0

# summer colours from the air (sRGB), with how much each pixel and each patch varies
COL = {
    10: (47, 62, 37),    # trees: woods, parks' trees, street trees
    20: (88, 92, 58),    # shrubland
    30: (104, 126, 70),  # grassland: pasture, parks, playing fields
    40: None,            # cropland: a colour per field (below)
    50: None,            # built-up: a tone per block (below)
    60: (158, 150, 132), # bare or sparse: quarries, building sites
    70: (230, 234, 238), # snow and ice
    80: None,            # water: the Thames and the sea (below)
    90: (78, 90, 60),    # herbaceous wetland: marsh
    95: (52, 70, 44),    # mangroves (none here)
    100: (110, 112, 90), # moss and lichen
}
CROPS = [(150, 145, 92), (176, 160, 112), (111, 138, 70), (128, 106, 78), (96, 122, 60), (165, 150, 98)]   # ripe cereal, stubble, green crop, ploughed earth, grass ley, rape gone to seed
ROOFS = [(128, 120, 112), (112, 104, 98), (140, 112, 98), (146, 140, 132), (102, 98, 96)]                # grey slate and concrete, red-brown tile, pale roofs and paving, dark tarmac

def colourize(C, X, Y, field_km, block_km):
    """C: classes; X, Y: each pixel's km east and north of the park"""
    out = np.zeros(C.shape + (3,), np.float32)
    rng = np.random.default_rng(7)
    for k, col in COL.items():
        m = C == k
        if not m.any() or col is None: continue
        out[m] = col
    # fields: one crop to a field, fields about field_km across, turned a little
    fx, fy = np.floor((X * .94 + Y * .34) / field_km).astype(np.int64), np.floor((Y * .94 - X * .34) / (field_km * .7)).astype(np.int64)
    m = C == 40
    if m.any():
        h = hashf(fx[m], fy[m], 3); idx = np.minimum((h * len(CROPS)).astype(int), len(CROPS) - 1)
        out[m] = np.array(CROPS, np.float32)[idx]
    # built-up: a tone per block; denser and paler toward the middle of the city is left to the data (more built pixels)
    bx, by = np.floor(X / block_km).astype(np.int64), np.floor(Y / block_km).astype(np.int64)
    m = C == 50
    if m.any():
        h = hashf(bx[m], by[m], 5); idx = np.minimum((h * len(ROOFS)).astype(int), len(ROOFS) - 1)
        out[m] = np.array(ROOFS, np.float32)[idx]
    # water: the Thames is brown-grey with silt; the open sea a dark blue-grey
    m = C == 80
    if m.any(): out[m] = (44, 58, 62)
    # grain: each pixel a little lighter or darker
    out *= (1 + rng.normal(0, .06, C.shape)).astype(np.float32)[..., None]
    return np.clip(out, 0, 255)

def classes(half_km, px, deg, out_path):
    """the classes themselves, one byte a pixel (a greyscale PNG), so the app can tell what is under a point: zooming in there lands in
    woods, grass, water or streets (js/world_matter.js, FT.region spawn)"""
    s = (np.arange(px) + .5) / px * 2 - 1
    X, Y = np.meshgrid(s * half_km, -s * half_km)
    lat = LAT0 + np.degrees(Y / R); lon = LON0 + np.degrees(X / (R * np.cos(np.radians(lat))))
    la0, la1, lo0, lo1 = lat.min() - deg, lat.max() + deg, lon.min() - deg, lon.max() + deg
    M = mosaic(la0, la1, lo0, lo1, deg)
    r = np.clip(((la1 - lat) / deg).astype(int), 0, M.shape[0] - 1); c = np.clip(((lon - lo0) / deg).astype(int), 0, M.shape[1] - 1)
    Image.fromarray(M[r, c]).save(out_path, optimize=True)

def build(half_km, px, ss, deg, out_path, field_km, block_km, quality):
    n = px * ss
    s = (np.arange(n) + .5) / n * 2 - 1
    X, Y = np.meshgrid(s * half_km, -s * half_km)   # row 0 is north
    lat = LAT0 + np.degrees(Y / R)
    lon = LON0 + np.degrees(X / (R * np.cos(np.radians(lat))))
    la0, la1, lo0, lo1 = lat.min() - deg, lat.max() + deg, lon.min() - deg, lon.max() + deg
    print(out_path, 'mosaic', (la0, la1, lo0, lo1), file=sys.stderr)
    M = mosaic(la0, la1, lo0, lo1, deg)
    r = np.clip(((la1 - lat) / deg).astype(int), 0, M.shape[0] - 1); c = np.clip(((lon - lo0) / deg).astype(int), 0, M.shape[1] - 1)
    C = M[r, c]
    img = Image.fromarray(colourize(C, X, Y, field_km, block_km).astype(np.uint8)).resize((px, px), Image.BOX)
    img.save(out_path, quality=quality, optimize=True, progressive=True)
    cls, cnt = np.unique(C, return_counts=True)
    print(out_path, {int(a): round(float(b) / C.size * 100, 1) for a, b in zip(cls, cnt)}, file=sys.stderr)

if __name__ == '__main__':
    build(12, 2048, 1, 1 / 12000, 'assets/textures/london_landcover_near_2048.jpg', .32, .12, 84)
    build(60, 2048, 3, 1 / 6000, 'assets/textures/london_landcover_2048.jpg', .32, .12, 84)
    classes(12, 1024, 1 / 6000, 'assets/textures/london_cover_classes_12km.png')
    classes(60, 1024, 1 / 1500, 'assets/textures/london_cover_classes_60km.png')
    build(600, 1024, 2, 1 / 200, 'assets/textures/london_landcover_far_1024.jpg', 2.5, 1.5, 84)
