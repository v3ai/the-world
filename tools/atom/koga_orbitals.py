#!/usr/bin/env python3
"""The electron clouds' orbitals (js/atom.js), element by element: Hartree-Fock where it has been solved, written to
data/atomic/orbitals/<Sym>.json and data/atomic/orbitals/index.json.

Source, H to Lr (Z 1-103): the analytical Roothaan-Hartree-Fock wavefunctions of Koga, Thakkar and others, each orbital a sum of
Slater-type functions fitted to the numerical Hartree-Fock solution, with the nuclear cusp and the long-range decay imposed:
  T. Koga, K. Kanayama, S. Watanabe and A. J. Thakkar, Int. J. Quantum Chem. 71, 491 (1999)            (He to Xe)
  T. Koga, K. Kanayama, T. Watanabe, T. Imai and A. J. Thakkar, Theor. Chem. Acc. 104, 411 (2000)      (Cs to Lr)
as distributed in machine-readable form with AtomDB (QC-Devs, https://github.com/theochem/AtomDB, atomdb/data/slater_atom.tar.xz;
fetched by this script, its SHA-256 recorded in the index). Each atom is solved in its ground term (carbon 3P, iron 5D): the radial
functions are those of that term, the same for every orientation, so the cloud drawn, averaged over orientations, is spherical.
Non-relativistic: relativity, large for heavy atoms, is not in these functions (said on the page).

Z 104-118: no Hartree-Fock solution has been published for these; their subshells come from this project's own simpler central-field
calculation (tools/atom/scf.py: local exchange, no relativity), marked as such (why: 'none'). The same for berkelium and lawrencium,
whose non-relativistic Hartree-Fock ground configurations (5f8 6d1, 5f14 6d1) are not the measured ones (5f9, 5f14 7p1): drawn in the
measured configuration, so the cloud and the subshell list agree (why: 'config').

Stored per subshell: the radial function R_nl(r) (r in bohr; integral of R^2 r^2 dr = 1; outermost lobe positive) on a logarithmic
grid, its orbital energy, <r>, the radius of the outermost maximum of r^2 R^2 and the radii of its nodes; per atom: the radii where
the electron localisation function has its minima, the boundaries between shells (A. D. Becke and K. E. Edgecombe, J. Chem. Phys.
92, 5397, 1990; M. Kohout and A. Savin, Int. J. Quantum Chem. 60, 875, 1996), computed from the same orbitals. (For Z 104-118, whose
radial functions are rebuilt from densities and too rough for the ELF's derivatives, the radius beyond which the outer shells' electrons
outnumber the inner ones' instead: for H to Lr the two agree within about 10 percent.)

Checks (in the index): each orbital's norm from the published coefficients; the total energy the expansion gives against the energy
printed with it (the virial: E = -T); <r> against the numerical Hartree-Fock values of J. B. Mann, LA-3691 (1968), Table 11
(tools/atom/reference/mann1968_raw.json), where the configurations agree.

    python3 tools/atom/koga_orbitals.py           (numpy, scipy)
"""
import os, sys, re, io, json, math, hashlib, tarfile, urllib.request
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
OUT = os.path.join(ROOT, 'data/atomic/orbitals')
URL = 'https://raw.githubusercontent.com/theochem/AtomDB/master/atomdb/data/slater_atom.tar.xz'
EL = json.load(open(os.path.join(ROOT, 'data/elements.json'), encoding='utf-8')); BYZ = {e['Z']: e for e in EL}
L = 'spdfg'
GRID = np.exp(np.linspace(np.log(1e-4), np.log(60.0), 260))      # the stored grid, bohr: 260 points, 5% apart
FINE = np.exp(np.linspace(np.log(1e-6), np.log(80.0), 8000))     # for the moments, nodes, maxima and the ELF
SHELL = {'K': [(1, 0, 2)], 'L': [(2, 0, 2), (2, 1, 6)], 'M': [(3, 0, 2), (3, 1, 6), (3, 2, 10)]}
_ng = ['1s2', '2s2', '2p6', '3s2', '3p6', '3d10', '4s2', '4p6', '4d10', '5s2', '5p6', '4f14', '5d10', '6s2', '6p6']
def _core(keys): return {k[:2]: int(k[2:]) for k in keys}
CORE = {'HE': _core(_ng[:1]), 'NE': _core(_ng[:3]), 'AR': _core(_ng[:5]), 'KR': _core(_ng[:8]), 'XE': _core(_ng[:11]),
        'RN': _core(_ng[:11] + ['4f14', '5d10', '6s2', '6p6'])}   # the noble-gas cores the heavier files are written with

def fetch():
    cache = os.path.join(ROOT, '.scratch', 'slater_atom.tar.xz')
    if not os.path.exists(cache):
        os.makedirs(os.path.dirname(cache), exist_ok=True); urllib.request.urlretrieve(URL, cache)
    raw = open(cache, 'rb').read(); return raw, hashlib.sha256(raw).hexdigest()

def parse(text):
    """one .slater file -> (configuration {'3d': 6}, term, E, {'3d': [(n_sto, zeta, coef), ...]}, {'3d': eps})"""
    lines = text.splitlines(); head = lines[0]
    m = re.match(r'\s*([A-Z]+)\s+(.*?),\s*(\S+)\s*$', head); name, conf_s, term = m.group(1), m.group(2), m.group(3)
    conf = {}
    for t in re.finditer(r'\[([A-Z]+)\]|([KLM])\((\d+)\)|(\d)([SPDF])\((\d+)\)', conf_s):
        if t.group(1): conf.update(CORE[t.group(1)])
        elif t.group(2):
            for n, l, k in SHELL[t.group(2)]: conf[f'{n}{L[l]}'] = k
        else: conf[f'{t.group(4)}{t.group(5).lower()}'] = int(t.group(6))
    conf = {k: v for k, v in conf.items() if v}
    E = float(re.search(r'\bE\s*=\s*(-?[\d.]+)', text).group(1))
    orbs, eps, i = {}, {}, 0
    while i < len(lines):
        s = lines[i].split()
        if len(s) >= 2 and s[0] in ('S', 'P', 'D', 'F') and all(re.fullmatch(r'\d[SPDF]', x) for x in s[1:]):
            names = [x.lower() for x in s[1:]]; i += 1
            en = [float(v) for v in lines[i].split()[1:]]; i += 1
            if lines[i].split()[0] == 'CUSP': i += 1
            rows = []
            while i < len(lines):
                t = lines[i].split()
                if len(t) == 2 + len(names) and re.fullmatch(r'\d[SPDF]', t[0]): rows.append((int(t[0][0]), float(t[1]), [float(v) for v in t[2:]])); i += 1
                else: break
            for k, nm in enumerate(names): orbs[nm] = [(n, z, c[k]) for n, z, c in rows]; eps[nm] = en[k]
        else: i += 1
    return name, conf, term, E, orbs, eps

def sto(n, z, r):
    return (2 * z) ** (n + .5) / math.sqrt(math.factorial(2 * n)) * r ** (n - 1) * np.exp(-z * r)

def sto_d(n, z, r):
    return (2 * z) ** (n + .5) / math.sqrt(math.factorial(2 * n)) * ((n - 1) * r ** (n - 2) - z * r ** (n - 1)) * np.exp(-z * r) if n > 1 else -z * sto(n, z, r)

def radial(terms, r, d=False):
    return sum(c * (sto_d if d else sto)(n, z, r) for n, z, c in terms)

def moments(R):
    P2 = R * R * FINE ** 2; rm = float(np.trapezoid(P2 * FINE, FINE))
    pk = np.where((P2[1:-1] > P2[:-2]) & (P2[1:-1] >= P2[2:]) & (P2[1:-1] > .05 * P2.max()))[0] + 1
    return rm, float(FINE[pk[-1]])

def nodes(R):
    big = np.max(np.abs(R) * FINE); s = np.sign(R); out = []
    for k in np.where(s[:-1] * s[1:] < 0)[0]:
        if FINE[k] > 1e-4 and FINE[k] < 40 and max(abs(R[max(k - 40, 0)]) * FINE[max(k - 40, 0)], abs(R[min(k + 40, len(R) - 1)]) * FINE[min(k + 40, len(R) - 1)]) > 1e-3 * big:
            out.append(float(FINE[k] - R[k] * (FINE[k + 1] - FINE[k]) / (R[k + 1] - R[k])))
    return out

def elf_minima(Rs, dRs, occ):
    rho = np.zeros_like(FINE); tau = np.zeros_like(FINE); drho = np.zeros_like(FINE)
    for k, R in Rs.items():
        l = L.index(k[1]); f = occ[k]; dR = dRs[k]
        rho += f * R * R / (4 * np.pi); drho += f * 2 * R * dR / (4 * np.pi); tau += f / (8 * np.pi) * (dR * dR + l * (l + 1) * R * R / FINE ** 2)
    rho = np.maximum(rho, 1e-300)
    D = np.maximum(tau - drho ** 2 / (8 * rho), 0); Dh = .3 * (3 * np.pi ** 2) ** (2 / 3) * rho ** (5 / 3)
    elf = 1 / (1 + (D / Dh) ** 2)
    ok = (FINE > 1e-3) & (rho > 1e-5)
    keep = []
    for k in np.where((elf[1:-1] < elf[:-2]) & (elf[1:-1] <= elf[2:]) & ok[1:-1])[0] + 1:
        lo = (FINE > FINE[k] / 3) & (FINE < FINE[k]); hi = (FINE > FINE[k]) & (FINE < FINE[k] * 3)
        if lo.any() and hi.any() and elf[lo].max() - elf[k] > .05 and elf[hi].max() - elf[k] > .05: keep.append(round(float(FINE[k]), 5))
    return keep

def crossings(Rs, occ):
    """where the electrons of the shells beyond each shell first outnumber those of it and the shells inside it (per unit radius)"""
    ns = sorted({int(k[0]) for k in occ}); D = {n: np.zeros_like(FINE) for n in ns}
    for k, R in Rs.items(): D[int(k[0])] += occ[k] * R * R * FINE ** 2
    out = []
    for a in ns[:-1]:
        inner = sum(D[n] for n in ns if n <= a); outer = sum(D[n] for n in ns if n > a); i = np.where((FINE > 1e-3) & (outer > inner))[0]
        if len(i): out.append(round(float(FINE[i[0]]), 5))
    return out

def record(sym, Z, conf, Rs, dRs, eps, source, extra):
    sub = {}
    for k in sorted(conf, key=lambda k: (int(k[0]), L.index(k[1]))):
        R = Rs[k]; R = R * np.sign(R[np.where(np.abs(R) * FINE > 1e-4 * np.max(np.abs(R) * FINE))[0][-1]])
        rm, rx = moments(R)
        sub[k] = dict(occ=conf[k], eps=round(eps[k], 6), r_mean=round(rm, 5), r_max=round(rx, 5), nodes=[round(v, 5) for v in nodes(R)],
                      R=[float('%.5g' % v) for v in np.interp(np.log(GRID), np.log(FINE), R)])
    doc = dict(symbol=sym, Z=Z, source=source, configuration=conf, shell_bounds=elf_minima(Rs, dRs, conf) if source == 'hf' else crossings(Rs, conf),
               shell_bounds_by='ELF minima' if source == 'hf' else 'density crossing',
               grid=dict(kind='log', r0=float(GRID[0]), r1=float(GRID[-1]), n=len(GRID), unit='bohr'), subshells=sub, **extra)
    json.dump(doc, open(os.path.join(OUT, f'{sym}.json'), 'w'), separators=(',', ':'))
    return doc

def scf_record(Z, extra):
    """the subshells from this project's own central-field calculation, in the NIST configuration: for Z 104-118 (no Hartree-Fock
    solution published), and where non-relativistic Hartree-Fock's ground configuration is not the measured one (Bk, Lr: relativity
    decides which subshell holds the last electron there)"""
    import scf
    e = BYZ[Z]; sym = e['symbol']; occ = {(int(k[0]), L.index(k[1])): v for k, v in e['subshells'].items()}
    res, rec = scf.solve(Z, occ)
    Rs, dRs, eps = {}, {}, {}
    for (n, l), v in res.items():
        k = f'{n}{L[l]}'; R = np.sqrt(np.maximum(np.interp(np.log(FINE), np.log(v['r']), v['P2']), 0)) / FINE   # |R|; the sign of each lobe is not needed for a density
        R[FINE < v['r'][0]] = R[FINE >= v['r'][0]][0] * (FINE[FINE < v['r'][0]] / v['r'][0]) ** l if l else R[FINE >= v['r'][0]][0]
        Rs[k] = R / np.sqrt(np.trapezoid(R * R * FINE ** 2, FINE)); dRs[k] = np.gradient(Rs[k], np.log(FINE)) / FINE; eps[k] = v['e']
    record(sym, Z, dict(e['subshells']), Rs, dRs, eps, 'scf', extra)

def main():
    os.makedirs(OUT, exist_ok=True)
    raw, sha = fetch(); tf = tarfile.open(fileobj=io.BytesIO(raw), mode='r:xz')
    mann = json.load(open(os.path.join(HERE, 'reference/mann1968_raw.json')))
    checks, conf_diff, worst = {}, {}, dict(norm=0, energy=0, mann=0)
    for Z in range(1, 104):
        e = BYZ[Z]; sym = e['symbol']
        name, conf, term, E, orbs, eps = parse(tf.extractfile(f'neutral/{sym.lower()}.slater').read().decode())
        assert sum(conf.values()) == Z, (sym, conf)
        if conf != e['subshells']: conf_diff[sym] = dict(hartree_fock=conf, nist=e['subshells'])
        Rs = {k: radial(orbs[k], FINE) for k in conf}; dRs = {k: radial(orbs[k], FINE, True) for k in conf}
        norm = max(abs(np.trapezoid(Rs[k] ** 2 * FINE ** 2, FINE) - 1) for k in conf)
        # the energy from the orbital energies and the kinetic energy (virial check, -T = E): T = sum f <R| -1/2 d2/dr2 + l(l+1)/2r2 |R>
        T = sum(conf[k] * np.trapezoid(.5 * (dRs[k] ** 2 + L.index(k[1]) * (L.index(k[1]) + 1) * Rs[k] ** 2 / FINE ** 2) * FINE ** 2, FINE) for k in conf)
        dE = abs(-T - E) / abs(E)
        mz = mann.get(str(Z), {}).get('orbitals', {}); dm = {}
        if set(mz) == set(conf):
            for k in conf:
                if 'r_mean' in mz[k]: dm[k] = abs(np.trapezoid(Rs[k] ** 2 * FINE ** 3, FINE) / mz[k]['r_mean'] - 1)
        checks[sym] = dict(term=term, E=E, norm_err=float('%.2g' % norm), virial_err=float('%.2g' % dE), mann_r_mean_max_err=float('%.2g' % max(dm.values())) if dm else None)
        worst['norm'] = max(worst['norm'], norm); worst['energy'] = max(worst['energy'], dE)
        if dm and max(dm.values()) < .05: worst['mann'] = max(worst['mann'], max(dm.values()))   # (rows misread in the scanned report are over 5% off)
        if sym in conf_diff: scf_record(Z, dict(why='config', hf_configuration=conf, hf_term=term))   # drawn in the measured configuration instead
        else: record(sym, Z, conf, Rs, dRs, eps, 'hf', dict(term=term, E_total=E))
        print(sym, term, f'norm {norm:.1e} virial {dE:.1e}', 'Mann %.1e' % max(dm.values()) if dm else '', '' if sym not in conf_diff else 'CONFIG DIFFERS', flush=True)
    for Z in range(104, 119):
        scf_record(Z, dict(why='none')); print(BYZ[Z]['symbol'], 'scf', flush=True)
    idx = dict(sources=dict(hf='Koga, Thakkar and others, analytical Roothaan-Hartree-Fock wavefunctions (Int. J. Quantum Chem. 71, 491, 1999; Theor. Chem. Acc. 104, 411, 2000), via AtomDB',
                            scf='tools/atom/scf.py, local exchange, non-relativistic (no Hartree-Fock solution published)'),
               tables=dict(url=URL, sha256=sha), checks=checks, worst=worst, configurations_differing_from_nist=conf_diff)
    json.dump(idx, open(os.path.join(OUT, 'index.json'), 'w'), indent=1)
    print('worst', worst, 'configs differing', len(conf_diff), sorted(conf_diff))

if __name__ == '__main__':
    main()
