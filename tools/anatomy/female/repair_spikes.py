"""Remove spike triangles left by mesh reduction in the woman's data (data/anatomy_f).

Reducing some thin, sheet-like source meshes threw a few vertices far from the surface, which drew as large flat shards (the lining of
the mouth showed as a diamond across the face). A spike is a triangle whose longest edge is far longer than the mesh's own triangles:
longer than LIMIT[part] metres. The triangles are dropped from the index; vertices are kept (their per-vertex data, such as the baked
occlusion in ao.json, stays aligned), so a part may keep a few unused vertices.

Run from the repository root:  python3 tools/anatomy/female/repair_spikes.py [--dry]
build_f.py calls repair() after writing the data, so a rebuild gives the same result."""
import json, math, os, sys

D = 'data/anatomy_f'
LIMIT = {'gums_palate': 0.012}   # metres: the longest edge a triangle of the part may have

def repair(dry=False, d=D):
    ix = json.load(open(os.path.join(d, 'index.json'))); files = {}; out = []
    for p in ix['parts']:
        lim = LIMIT.get(p['id'])
        if not lim: continue
        f = p['file']
        if f not in files: files[f] = json.load(open(os.path.join(d, f)))
        q = next(x for x in files[f]['parts'] if x['id'] == p['id'])
        s, o, P, I = q['scale'], q['offset'], q['pos'], q['idx']
        V = lambda i: (P[i * 3] * s[0] + o[0], P[i * 3 + 1] * s[1] + o[1], P[i * 3 + 2] * s[2] + o[2])
        keep = []
        for t in range(0, len(I), 3):
            a, b, c = V(I[t]), V(I[t + 1]), V(I[t + 2])
            if max(math.dist(a, b), math.dist(b, c), math.dist(c, a)) <= lim: keep += I[t:t + 3]
        out.append((p['id'], len(I) // 3, len(keep) // 3))
        if not dry and len(keep) != len(I): q['idx'] = keep; q['tris'] = p['tris'] = len(keep) // 3
    if not dry:
        for f, data in files.items(): json.dump(data, open(os.path.join(d, f), 'w'), separators=(',', ':'))
        json.dump(ix, open(os.path.join(d, 'index.json'), 'w'), separators=(',', ':'))
    return out

if __name__ == '__main__':
    for pid, before, after in repair('--dry' in sys.argv): print(f'{pid}: {before} triangles -> {after}')
