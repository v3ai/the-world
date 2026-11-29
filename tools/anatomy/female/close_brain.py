#!/usr/bin/env python3
"""Close the woman's brain parts (data/anatomy_f/nervous.json) into solid, watertight surfaces, so the organ view's cut through them is filled.

The atlas builds each brain part from many smaller meshes (a hemisphere is some forty gyri; the white matter of the forebrain comes with
gaps), merged and decimated (build_f.py). The result is a surface with holes and with shells that overlap, so the cut-open brain's cut
face, which is filled where a line of sight crosses a part's surface an odd number of times (js/nodes.js, FT.organ), showed hollow
shells and stray slabs. Here each listed part is turned into a solid: on a voxel grid (VOX metres), a voxel is inside if, along each of
the three axes, the oriented surface crossings before it add up to more than zero (the union of overlapping shells), and inside by at
least two of the three axes (a hole in the surface spoils only the lines through it). The solid is closed by a voxel, its small cavities
filled, and its surface taken (marching cubes on the lightly smoothed solid), reduced back to the part's triangle count and written in
the same quantised form. Shapes move by under a voxel.
One part is more than the source: the white matter. The atlas draws each hemisphere as its gyri, solid to the middle, and its white
matter as a thin core, so a cut through the brain was grey almost throughout. In a real brain the grey matter of the cortex is a ribbon
about 2.5 mm thick (1 to 4.5 mm; Fischl and Dale 2000, PNAS 97, 11050) over white matter. So each side's white matter is drawn as the
atlas's own white matter together with everything in that hemisphere deeper than CORTEX below its surface (the deep nuclei, drawn over
it, keep their own shapes; the ventricles are not in the data and are not drawn). Where the hemisphere meets the corpus callosum, the
thalamus, the basal ganglia or the hypothalamus (within DEEP_GAP of them), its face is not cortex, and no grey band is drawn along it.
Run it after build_f.py (which writes nervous.json afresh), then bake the occlusion again.

    .scratch/venv/bin/python tools/anatomy/female/close_brain.py        (numpy, scipy, scikit-image, fast_simplification)
    node tools/anatomy/bake_ao.mjs data/anatomy_f                       (the occlusion is per vertex: bake it again after)
"""
import json, os, sys, collections
import numpy as np
from scipy import ndimage
from skimage import measure
import fast_simplification as fs

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
FILE = os.path.join(ROOT, 'data/anatomy_f/nervous.json')
PARTS = ['cerebrum_l', 'cerebrum_r', 'frontal_lobe_l', 'frontal_lobe_r', 'temporal_lobe_l', 'temporal_lobe_r', 'occipital_lobe_l', 'occipital_lobe_r',
         'cingulate_insula_l', 'cingulate_insula_r', 'cerebral_white_matter_l', 'cerebral_white_matter_r', 'thalamus', 'basal_ganglia',
         'amygdala', 'hypothalamus', 'cerebellum']
VOX = .0006
CORTEX = .0025
DEEP_GAP = .003
DEEP = ['corpus_callosum', 'thalamus', 'basal_ganglia', 'hypothalamus']

def decode(p):
    q = np.array(p['pos'], np.float64).reshape(-1, 3); return q * np.array(p['scale']) + np.array(p['offset']), np.array(p['idx'], np.int64).reshape(-1, 3)

def open_edges(f):
    E = collections.Counter()
    for a, b, c in f:
        for u, v in ((a, b), (b, c), (c, a)): E[(min(u, v), max(u, v))] += 1
    return sum(1 for n in E.values() if n == 1), sum(1 for n in E.values() if n > 2)

def solid(v, f, lo, n):
    """inside by the nonzero rule along each axis; a voxel is inside if two of the three axes say so"""
    votes = np.zeros(n, np.uint8)
    T = v[f]                                                  # triangles, (m, 3, 3)
    for ax in range(3):
        a1, a2 = [k for k in range(3) if k != ax]
        acc = np.zeros(n, np.int32)
        P = (T - lo) / VOX - .5                                # in voxel-centre units
        for t in P:
            x0, x1 = int(np.ceil(t[:, a1].min())), int(np.floor(t[:, a1].max())); y0, y1 = int(np.ceil(t[:, a2].min())), int(np.floor(t[:, a2].max()))
            if x0 > x1 or y0 > y1: continue
            x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, n[a1] - 1), min(y1, n[a2] - 1)   # a part may reach past another part's grid
            if x0 > x1 or y0 > y1: continue
            gx, gy = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1), indexing='ij'); gx, gy = gx.ravel(), gy.ravel()
            (ax_, ay), (bx, by), (cx, cy) = t[:, [a1, a2]]
            d = (by - cy) * (ax_ - cx) + (cx - bx) * (ay - cy)
            if abs(d) < 1e-12: continue
            l1 = ((by - cy) * (gx - cx) + (cx - bx) * (gy - cy)) / d; l2 = ((cy - ay) * (gx - cx) + (ax_ - cx) * (gy - cy)) / d; l3 = 1 - l1 - l2
            m = (l1 >= 0) & (l2 >= 0) & (l3 >= 0)
            if not m.any(): continue
            z = l1[m] * t[0, ax] + l2[m] * t[1, ax] + l3[m] * t[2, ax]
            k = np.clip(np.ceil(z).astype(int), 0, n[ax] - 1)
            s = 1 if d > 0 else -1                             # the triangle's facing along the axis: entering or leaving
            if (a1, a2) != ((ax + 1) % 3, (ax + 2) % 3): s = -s   # keep the handedness of (a1, a2, ax)
            idx = [None] * 3; idx[a1], idx[a2], idx[ax] = gx[m], gy[m], k
            np.add.at(acc, tuple(idx), -s)
        c = np.cumsum(acc, axis=ax)
        ins = (c != 0)
        votes += ins.astype(np.uint8)
    return votes >= 2

def clean(S):
    S = ndimage.binary_closing(S, structure=ndimage.generate_binary_structure(3, 1), iterations=1)
    return ndimage.binary_fill_holes(S)

HEMI = {}   # side -> (the hemisphere's solid, its grid)
def close(p, by):
    v, f = decode(p); be, nm = open_edges(f)
    if p['id'].startswith('cerebral_white_matter_'):   # on its hemisphere's grid: its own solid, and the hemisphere below the cortex
        H, lo, n = HEMI[p['id'][-1]]
        D = np.zeros(n, bool)
        for d in DEEP:
            if d in by: dv, df = decode(by[d]); D |= solid(dv, df, lo, n)
        H2 = H | ndimage.binary_dilation(D, iterations=int(round(DEEP_GAP / VOX)))   # the faces against the deep parts are not surface
        S = clean(solid(v, f, lo, n)) | ((ndimage.distance_transform_edt(H2) * VOX > CORTEX) & H)
    else:
        w = v
        if p['id'].startswith('cerebrum_'): w = np.vstack([v, decode(by['cerebral_white_matter_' + p['id'][-1]])[0]])   # a grid that holds both
        lo = w.min(0) - 4 * VOX; n = tuple(np.ceil((w.max(0) + 4 * VOX - lo) / VOX).astype(int) + 1)
        S = clean(solid(v, f, lo, n))
        if p['id'].startswith('cerebrum_'): HEMI[p['id'][-1]] = (S, lo, n)
    lab, k = ndimage.label(S)
    if k > 1:   # keep the pieces that matter (a part can be several real pieces: drop only crumbs)
        sz = np.bincount(lab.ravel())[1:]; keep = np.where(sz >= max(30, sz.max() * .01))[0] + 1; S = np.isin(lab, keep)
    G = ndimage.gaussian_filter(S.astype(np.float32), .7)
    V, F, _, _ = measure.marching_cubes(np.pad(G, 1), .5)
    V = (V - 1 + .5) * VOX + lo
    target = p['tris']
    if len(F) > target:
        V2, F2 = fs.simplify(V.astype(np.float64), F.astype(np.int64), target_reduction=1 - target / len(F), agg=5)
    else: V2, F2 = V, F
    vol0 = S.sum() * VOX ** 3
    be2, nm2 = open_edges(F2)
    # write back, quantised as build_f.py does
    mn, mx = V2.min(0), V2.max(0); off = (mn + mx) / 2; half = np.maximum((mx - mn) / 2, 1e-6); scale = half / 32767
    q = np.round((V2 - off) / scale).astype(np.int64)
    center = (mn + mx) / 2; rad = float(np.linalg.norm(V2 - center, axis=1).max())
    p.update({'center': [round(float(c), 4) for c in center], 'radius': round(rad, 4), 'tris': int(len(F2)), 'pos': q.reshape(-1).tolist(),
              'scale': [float('%.6g' % s) for s in scale], 'offset': [round(float(o), 5) for o in off], 'idx': F2.reshape(-1).tolist()})
    print(f"{p['id']:26s} open {be:4d}/{nm:4d} -> {be2}/{nm2}  tris {len(f)} -> {len(F2)}  volume {vol0 * 1e6:7.1f} cm3", file=sys.stderr)
    return center, rad

def main():
    D = json.load(open(FILE)); by = {p['id']: p for p in D['parts']}
    new = {pid: close(by[pid], by) for pid in PARTS if pid in by}   # the hemispheres come before their white matter
    json.dump(D, open(FILE, 'w'), separators=(',', ':'))
    ixf = os.path.join(ROOT, 'data/anatomy_f/index.json'); ix = json.load(open(ixf))
    for e in ix['parts']:
        if e['id'] in new: c, r = new[e['id']]; e['center'] = [round(float(x), 4) for x in c]; e['radius'] = round(r, 4); e['tris'] = by[e['id']]['tris']
    json.dump(ix, open(ixf, 'w'), separators=(',', ':'))

if __name__ == '__main__':
    main()
