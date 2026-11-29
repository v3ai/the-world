"""Stars known to have planets, for the solar neighbourhood (FT.neighborhood, js/world_space.js): every confirmed exoplanet in NASA's
Exoplanet Archive, grouped by host star.

Input: the Planetary Systems Composite Parameters table (one row per confirmed planet, the archive's chosen value for each column),
downloaded as CSV (the archive sends no CORS header, so the page cannot read it live):
  https://exoplanetarchive.ipac.caltech.edu/TAP/sync?query=select+pl_name,hostname,hip_name,hd_name,ra,dec,sy_dist,pl_rade,pl_bmasse,pl_orbper,pl_orbsmax,pl_eqt,disc_year,discoverymethod,st_teff,st_rad+from+pscomppars&format=csv
Acknowledgement asked for by the archive: "This research has made use of the NASA Exoplanet Archive, which is operated by the California
Institute of Technology, under contract with the National Aeronautics and Space Administration under the Exoplanet Exploration Program."

Output: data/exoplanets.json
  {meta: {source, read, total, hosts_drawn, planets_drawn, methods: [..]},
   hosts: [[name, ra_deg, dec_deg, dist_pc, teff_K|null, first_planet, n_planets], ...]   (sorted by distance)
   planets: [[name, radius_earth|null, mass_earth|null, period_days|null, a_au|null, eq_temp_K|null, year, method_index], ...]}
Hosts without a distance, or farther than MAXPC (beyond the neighbourhood frame), are counted in meta.total but not drawn.
Masses are the archive's "best mass" (pl_bmasse): a true mass where one is measured, otherwise often a minimum mass (M sin i).

Run: python3 tools/astro/exoplanets.py pscomppars.csv data/exoplanets.json
"""
import sys, csv, json, datetime

MAXPC = 2500.0

def num(s, nd=None):
    try:
        v = float(s)
    except (TypeError, ValueError):
        return None
    return round(v, nd) if nd is not None else v

def sig(v, n=3):
    if v is None: return None
    return float(f'{v:.{n}g}')

def main(src, dst):
    rows = list(csv.DictReader(open(src, encoding='utf-8')))
    methods = sorted({r['discoverymethod'] for r in rows})
    byhost = {}
    for r in rows: byhost.setdefault(r['hostname'], []).append(r)
    hosts, planets, nd = [], [], 0
    order = sorted(byhost.items(), key=lambda kv: num(kv[1][0]['sy_dist']) or 1e99)
    for name, ps in order:
        d = num(ps[0]['sy_dist'])
        if d is None or d > MAXPC: nd += len(ps); continue
        ps.sort(key=lambda r: num(r['pl_orbper']) or num(r['pl_orbsmax']) or 1e99)
        teff = num(ps[0]['st_teff'])
        hosts.append([name, round(float(ps[0]['ra']), 5), round(float(ps[0]['dec']), 5), sig(d, 4), round(teff) if teff else None, len(planets), len(ps)])
        for r in ps:
            yr = int(r['disc_year']) if r['disc_year'] else None
            planets.append([r['pl_name'], sig(num(r['pl_rade'])), sig(num(r['pl_bmasse'])), sig(num(r['pl_orbper']), 4), sig(num(r['pl_orbsmax'])), round(num(r['pl_eqt'])) if num(r['pl_eqt']) else None, yr, methods.index(r['discoverymethod'])])
    meta = {'source': 'NASA Exoplanet Archive, Planetary Systems Composite Parameters (pscomppars)', 'read': datetime.date.today().isoformat(),
            'total': len(rows), 'hosts_total': len(byhost), 'hosts_drawn': len(hosts), 'planets_drawn': len(planets), 'max_pc': MAXPC, 'methods': methods}
    json.dump({'meta': meta, 'hosts': hosts, 'planets': planets}, open(dst, 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
    print(f'{len(rows)} planets around {len(byhost)} stars; drawn: {len(planets)} planets around {len(hosts)} stars within {MAXPC:.0f} pc; {nd} planets left out (no distance or farther)')

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
