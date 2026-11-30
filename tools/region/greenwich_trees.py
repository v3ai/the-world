"""The trees of Greenwich Park where they really stand, for the park scene (js/levels_v2.js, the far trees): from OpenStreetMap
(© OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright), read through the Overpass API.
Inside the park's boundary the scene places a tree on every mapped tree, along every mapped line of trees (the avenues) and through every
mapped wood, instead of inventing where they stand; outside it the land-cover map still decides (tools/region/london_landcover.py).

Writes data/things/greenwich_trees.json, in metres on the park's own grid (x east, z south of 51.4769 N, 0.0005 W):
  park:  the boundary, a list of rings [[x, z], ...]
  trees: [[x, z, leaf], ...]   one mapped tree each; leaf 1 broadleaved, 2 needleleaved, 0 not recorded
  rows:  [[[x, z], ...], ...]  lines of trees (natural=tree_row): the avenues
  woods: [[[x, z], ...], ...]  outlines of woods (natural=wood, landuse=forest)
The heights and the trees along rows and in woods are not mapped: the scene spaces and sizes them (its note says so).
Usage: python tools/region/greenwich_trees.py
"""
import json, math, os, urllib.parse, urllib.request

LAT0, LON0, R = 51.4769, -0.0005, 6371000.0
BBOX = (51.4680, -0.0160, 51.4860, 0.0120)   # the park and a little round it
ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
Q = f"""[out:json][timeout:90];
(way["leisure"="park"]["name"="Greenwich Park"];relation["leisure"="park"]["name"="Greenwich Park"];
 node["natural"="tree"]{BBOX};way["natural"="tree_row"]{BBOX};way["natural"="wood"]{BBOX};way["landuse"="forest"]{BBOX};);
out geom;"""

def xz(lat, lon):
    return [round((lon - LON0) * math.pi / 180 * R * math.cos(math.radians(LAT0)), 1), round(-(lat - LAT0) * math.pi / 180 * R, 1)]

def main():
    req = urllib.request.Request('https://overpass-api.de/api/interpreter', data=urllib.parse.urlencode({'data': Q}).encode(), headers={'User-Agent': 'the-world-builder'})
    d = json.load(urllib.request.urlopen(req, timeout=120))
    out = {'about': 'Trees of Greenwich Park from OpenStreetMap (© OpenStreetMap contributors, ODbL 1.0); metres east (x) and south (z) of 51.4769 N, 0.0005 W. tools/region/greenwich_trees.py',
           'park': [], 'trees': [], 'rows': [], 'woods': []}
    for e in d['elements']:
        t = e.get('tags', {})
        if t.get('leisure') == 'park':
            rings = [e['geometry']] if e['type'] == 'way' else [m['geometry'] for m in e.get('members', []) if m.get('role') == 'outer' and m.get('geometry')]
            out['park'] += [r for r in ([xz(p['lat'], p['lon']) for p in g] for g in rings) if all(abs(q[0]) < 5000 and abs(q[1]) < 5000 for q in r)]   # (other parks of the name are far away)
        elif t.get('natural') == 'tree':
            lt = t.get('leaf_type'); out['trees'].append(xz(e['lat'], e['lon']) + [1 if lt == 'broadleaved' else 2 if lt == 'needleleaved' else 0])
        elif t.get('natural') == 'tree_row':
            out['rows'].append([xz(p['lat'], p['lon']) for p in e['geometry']])
        elif t.get('natural') == 'wood' or t.get('landuse') == 'forest':
            out['woods'].append([xz(p['lat'], p['lon']) for p in e['geometry']])
    p = os.path.join(ROOT, 'data', 'things', 'greenwich_trees.json')
    with open(p, 'w') as f: json.dump(out, f, separators=(',', ':'))
    print(p, {k: len(v) for k, v in out.items() if isinstance(v, list)}, os.path.getsize(p), 'bytes')

if __name__ == '__main__':
    main()
