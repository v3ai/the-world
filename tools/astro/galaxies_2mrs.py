"""The real cosmic web near us: every galaxy of the 2MASS Redshift Survey (Huchra et al. 2012, ApJS 199, 26) out to cz = 20,000 km/s
(about 285 Mpc), placed in 3D for FT.cosmos (js/world_space.js).

Input (pipe-separated, from the VizieR mirror at CfA; the Strasbourg site was down when this was made):
  https://vizier.cfa.harvard.edu/viz-bin/asu-tsv?-source=J/ApJS/199/26/table3&-out.max=unlimited&-out=ID,RAJ2000,DEJ2000,GLON,GLAT,Ktmag,type,cz,e_cz,CAT&-out.form=|

How a galaxy is placed:
  - Direction: its Galactic longitude and latitude (l, b) from the catalogue.
  - Distance: from its redshift, d = v_LG / H0 with H0 = 70 km/s/Mpc, where v_LG is the heliocentric cz moved to the Local Group's
    frame (Yahil, Tammann and Sandage 1977: v_LG = cz - 79 cos l cos b + 296 sin l cos b - 36 sin b). This is a "redshift-space" map:
    a galaxy's own motion adds to its redshift, so clusters are stretched along the line of sight ("fingers of God") and distances
    have errors of a few Mpc everywhere. A different H0 (67 to 73) scales the whole map by a few per cent.
  - Galaxies with v_LG < 500 km/s are left out: so near, their own motions swamp the expansion and the redshift says little about
    distance (the catalogued Local Group and nearby galaxies are drawn from data/galaxies.json instead).
Frame: Galactic, three's axes as in FT.cosmos: x toward the Galactic Centre, y toward the north Galactic pole, z = -(toward l = 90).

Output: data/cosmos/2mrs.json  {meta, n, b64}: per galaxy 8 bytes, little-endian: x, y, z as int16 in units of 0.01 Mpc, one byte
absolute K magnitude code (round((M_K + 28) * 20), 0..255), one byte kind (0 unknown, 1 elliptical or lenticular, T <= -1; 2 spiral or
irregular, T >= 0). data/cosmos/2mrs_names.json: the catalogue name (CAT, tidied) or the 2MASS id of each galaxy, in the same order,
fetched only when a galaxy's card is opened.

Run: python3 tools/astro/galaxies_2mrs.py 2mrs_table3.tsv data/cosmos
"""
import sys, math, json, struct, base64, os, re

H0, VMIN, VMAX = 70.0, 500.0, 20000.0

def tidy(cat, ident):
    c = (cat or '').strip()
    if not c: return '2MASX J' + ident.strip()
    m = re.match(r'MESSIER_0*(\d+[a-z]?)$', c)
    if m: return 'M' + m.group(1)
    m = re.match(r'(NGC|IC|UGC|ESO|PGC|MCG|CGCG|UGCA)_0*(.+)$', c)
    if m: return m.group(1) + ' ' + m.group(2).replace('_', ' ')
    return c.replace('_', ' ')

def main(src, outdir):
    rows = [l.rstrip('\n').split('|') for l in open(src, encoding='utf-8') if l.strip() and not l.startswith('#')]
    head = [h.strip() for h in rows[0]]; rows = rows[3:]
    ix = {h: i for i, h in enumerate(head)}
    out, names, skipped = bytearray(), [], 0
    for r in rows:
        try:
            l, b, cz, K = float(r[ix['GLON']]), float(r[ix['GLAT']]), float(r[ix['cz']]), float(r[ix['Ktmag']])
        except ValueError:
            skipped += 1; continue
        L, B = math.radians(l), math.radians(b)
        v = cz - 79 * math.cos(L) * math.cos(B) + 296 * math.sin(L) * math.cos(B) - 36 * math.sin(B)
        if not (VMIN <= v <= VMAX): skipped += 1; continue
        d = v / H0
        x, y, z = d * math.cos(B) * math.cos(L), d * math.sin(B), -d * math.cos(B) * math.sin(L)
        MK = K - 5 * math.log10(d * 1e6) + 5
        t = r[ix['type']].strip()[:2].strip()
        try: T = int(t)
        except ValueError: T = 98
        kind = 0 if T == 98 else 1 if T <= -1 else 2
        out += struct.pack('<hhhBB', round(x * 100), round(y * 100), round(z * 100), max(0, min(255, round((MK + 28) * 20))), kind)
        names.append(tidy(r[ix['CAT']], r[ix['ID']]))
    n = len(names)
    os.makedirs(outdir, exist_ok=True)
    meta = {'source': 'The 2MASS Redshift Survey (Huchra et al. 2012, ApJS 199, 26), VizieR J/ApJS/199/26', 'H0': H0, 'v_min': VMIN, 'v_max': VMAX,
            'frame': 'Galactic; x to the Galactic Centre, y to the north Galactic pole, z = -(l = 90 deg); Mpc', 'record': 'int16 x,y,z (0.01 Mpc), uint8 (M_K+28)*20, uint8 kind'}
    json.dump({'meta': meta, 'n': n, 'b64': base64.b64encode(bytes(out)).decode()}, open(os.path.join(outdir, '2mrs.json'), 'w'), separators=(',', ':'))
    json.dump(names, open(os.path.join(outdir, '2mrs_names.json'), 'w'), separators=(',', ':'), ensure_ascii=False)
    print(f'{n} galaxies written, {skipped} left out (no redshift, or v_LG outside {VMIN:.0f}..{VMAX:.0f} km/s)')

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
