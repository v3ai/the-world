"""The real height of the ground round Greenwich Park, for the park's surroundings (js/levels_v2.js londonPark, js/world_matter.js
londonHeight): the Environment Agency's LIDAR Composite DTM (bare ground, buildings and trees taken out; Open Government Licence v3.0:
"Contains public sector information licensed under the Open Government Licence v3.0"), read from its web coverage service at 10 m and
resampled onto the park's own grid (km east and south of the park, 51.4769 N, 0.0005 W, north up).
  assets/textures/london_dtm_6km.png   +-3 km, 600 x 600 pixels (10 m): height above Ordnance Datum (about mean sea level) in centimetres
                                      plus 1000, as red * 256 + green (a canvas reads 8 bits a channel)
  assets/textures/london_dtm_24km.png  +-12 km, 300 x 300 pixels (80 m), the same encoding: the ground further off, out into the haze
Usage: python tools/region/london_terrain.py   (needs numpy, Pillow, rasterio; fetches about 2.5 MB)
"""
import io, math, sys, urllib.request
import numpy as np
from PIL import Image
import rasterio
from rasterio.warp import transform

LAT0, LON0, R = 51.4769, -0.0005, 6371.0
HALF, N = 3.0, 600
WCS = ('https://environment.data.gov.uk/spatialdata/lidar-composite-digital-terrain-model-dtm-1m/wcs?service=WCS&version=2.0.1'
       '&request=GetCoverage&CoverageId=13787b9a-26a4-4775-8523-806d13af58fc__Lidar_Composite_Elevation_DTM_1m&format=image/tiff'
       '&subset=E({},{})&subset=N({},{})&SCALEFACTOR={}')

def main(out='assets/textures/london_dtm_6km.png', HALF=HALF, N=N, sf=0.1):
    s = (np.arange(N) + .5) / N * 2 - 1
    X, Y = np.meshgrid(s * HALF, -s * HALF)            # km east, km north; row 0 is north
    lat = LAT0 + np.degrees(Y / R); lon = LON0 + np.degrees(X / (R * np.cos(np.radians(lat))))
    e, n = transform('EPSG:4326', 'EPSG:27700', lon.ravel().tolist(), lat.ravel().tolist())
    e, n = np.array(e).reshape(N, N), np.array(n).reshape(N, N)
    e0, e1, n0, n1 = math.floor(e.min() / 10) * 10 - 20, math.ceil(e.max() / 10) * 10 + 20, math.floor(n.min() / 10) * 10 - 20, math.ceil(n.max() / 10) * 10 + 20
    url = WCS.format(e0, e1, n0, n1, sf); print('fetching', url, file=sys.stderr)
    data = urllib.request.urlopen(url, timeout=300).read()
    with rasterio.MemoryFile(data) as mf, mf.open() as src:
        D = src.read(1).astype(np.float64); tr = src.transform; nd = src.nodata
    D[(D < -100) | (D > 2000)] = np.nan
    if nd is not None: D[D == nd] = np.nan
    col = (e - tr.c) / tr.a - .5; row = (n - tr.f) / tr.e - .5       # pixel centres
    c0, r0 = np.clip(np.floor(col).astype(int), 0, D.shape[1] - 2), np.clip(np.floor(row).astype(int), 0, D.shape[0] - 2)
    fc, fr = np.clip(col - c0, 0, 1), np.clip(row - r0, 0, 1)
    H = (D[r0, c0] * (1 - fc) * (1 - fr) + D[r0, c0 + 1] * fc * (1 - fr) + D[r0 + 1, c0] * (1 - fc) * fr + D[r0 + 1, c0 + 1] * fc * fr)
    if np.isnan(H).any():   # gaps (water bodies can be empty): the median height
        m = np.isnan(H); print('filling', int(m.sum()), 'gaps', file=sys.stderr); H[m] = np.nanmedian(H)
    v = np.clip(np.round((H + 10) * 100), 0, 65535).astype(np.uint32)
    img = np.zeros((N, N, 3), np.uint8); img[..., 0] = v >> 8; img[..., 1] = v & 255
    Image.fromarray(img).save(out, optimize=True)
    c = N // 2
    print(out, 'min %.1f max %.1f at the park %.1f m' % (np.nanmin(H), np.nanmax(H), H[c, c]), file=sys.stderr)

if __name__ == '__main__':
    main()
    main('assets/textures/london_dtm_24km.png', 12.0, 300, 0.025)
