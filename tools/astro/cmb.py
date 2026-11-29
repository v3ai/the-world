"""Make the picture of the cosmic microwave background drawn on the last-scattering shell (js/world_space.js, FT.cosmos).

Input: a HEALPix temperature map in Galactic coordinates, downloaded by hand (no account needed):
  Planck PR2 SMICA, nside 1024 (176 MB, ESA Planck Legacy Archive via IRSA; CC BY-NC 3.0 IGO, "Credit: ESA, Planck Collaboration"):
    https://irsa.ipac.caltech.edu/data/Planck/release_2/all-sky-maps/maps/component-maps/cmb/COM_CMB_IQU-smica_1024_R2.02_full.fits
  WMAP 9-year ILC, nside 512 (25 MB, NASA LAMBDA, public domain; Bennett et al. 2013, ApJS 208, 20), smoother (1 degree):
    https://lambda.gsfc.nasa.gov/data/map/dr5/dfp/ilc/wmap_ilc_9yr_v5.fits
Both are NESTED; healpy converts to RING on reading. SMICA is in K, the WMAP ILC in mK.

Output: an equirectangular JPEG in Galactic coordinates. Column i is longitude l = (i + 0.5) / W * 360 degrees (l = 0 toward the
Galactic Centre at the left edge, increasing to the right); row j is latitude b = 90 - (j + 0.5) / H * 180 (north at the top). The
shader in FT.cosmos turns a direction into (l, b) and samples it, so no UV convention of a sphere mesh is involved.
Colours are a code for temperature: blue colder, cream average, red warmer, clipped at +/- LIM microkelvin around the mean
(2.7255 K). The code is this file's own; it is not Planck's colour table.

Run (needs healpy and numpy, e.g. in a venv: pip install healpy pillow):
  python3 tools/astro/cmb.py COM_CMB_IQU-smica_1024_R2.02_full.fits assets/textures/cmb_planck_smica_2k.jpg
  python3 tools/astro/cmb.py wmap_ilc_9yr_v5.fits assets/textures/cmb_wmap_ilc9_2k.jpg
"""
import sys
import numpy as np
import healpy as hp
from PIL import Image

W, H, LIM = 2048, 1024, 400.0   # pixels; microkelvin at either end of the colour code
STOPS = [(-1.00, (8, 30, 110)), (-0.55, (40, 105, 205)), (-0.18, (150, 200, 240)), (0.00, (246, 241, 224)),
         (0.18, (248, 205, 120)), (0.55, (225, 110, 40)), (1.00, (120, 18, 12))]

def colour(x):
    x = np.clip(x, -1, 1); out = np.zeros(x.shape + (3,))
    xs = [s[0] for s in STOPS]
    for c in range(3):
        out[..., c] = np.interp(x, xs, [s[1][c] for s in STOPS])
    return out.astype(np.uint8)

def main(src, dst):
    m = hp.read_map(src, field=0, nest=False)
    m = np.where(np.abs(m) > 1e20, np.nan, m)                      # BAD_DATA (-1.6375e30) and UNSEEN
    uk = m * (1e6 if np.nanstd(m) < 1e-2 else 1e3)                  # K (SMICA) or mK (WMAP ILC) to microkelvin
    uk = uk - np.nanmean(uk); uk = np.nan_to_num(uk, nan=0.0)
    nside = hp.get_nside(uk)
    l = (np.arange(W) + 0.5) / W * 2 * np.pi
    b = np.pi / 2 - (np.arange(H) + 0.5) / H * np.pi
    L, B = np.meshgrid(l, b)
    T = hp.get_interp_val(uk, np.pi / 2 - B, L)                     # theta = colatitude, phi = Galactic longitude
    print(f'nside {nside}, rms {T.std():.1f} uK, min {T.min():.0f}, max {T.max():.0f}, clipped {(np.abs(T) > LIM).mean() * 100:.2f}%')
    Image.fromarray(colour(T / LIM)).save(dst, quality=88, optimize=True, progressive=True)
    print('wrote', dst)

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
