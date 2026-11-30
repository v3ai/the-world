#!/usr/bin/env python3
"""How much relativity changes each subshell's size, element by element: data/atomic/relativity.json.

The clouds (js/atom.js) are drawn from non-relativistic Hartree-Fock orbitals (tools/atom/koga_orbitals.py). In heavy atoms relativity
shrinks the s and p shells and swells the d and f shells; this gives the size of that change for every occupied subshell, as the
ratio of its mean radius <r> with scalar relativity to <r> without, both from the same calculation: spherically averaged restricted
Hartree-Fock (PySCF, pyscf.scf.atom_hf) in the element's NIST ground configuration, once with the spin-free exact two-component
Hamiltonian (sf-X2C-1e) and once without. Spin-orbit splitting is not included. Basis: K. G. Dyall's relativistic quadruple-zeta
sets (dyall-v4z, H to Og), uncontracted; for closed-shell atoms the energies come within 0.04 millihartree of the published Hartree-Fock
limits for Ne, Ar, Kr and Xe, and within 0.5 for Rn. The fractional occupations of this scheme leave each open-shell electron repelling part of
itself, which makes open shells too big; it does so with and without relativity alike, so only the ratio is kept.

    .scratch/venv/bin/python tools/atom/relativity.py        (pyscf; some 20 minutes on 14 cores)
"""
import os, sys, json, time
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(ROOT, 'data/atomic/orbitals')
EL = json.load(open(os.path.join(ROOT, 'data/elements.json'), encoding='utf-8'))
BYS = {e['symbol']: e for e in EL}
L = 'spdfg'
GRID = np.exp(np.linspace(np.log(1e-4), np.log(60.0), 260))      # the stored grid, bohr: 260 points, 5% apart
FINE = np.exp(np.linspace(np.log(1e-5), np.log(60.0), 6000))     # for the moments, maxima and ELF
# published non-relativistic Hartree-Fock limits (hartree): S. Koga and others / C. F. Bunge and others, as tabulated in
# C. F. Bunge, J. A. Barrientos and A. V. Bunge, At. Data Nucl. Data Tables 53, 113 (1993) and T. Koga and others (Rn)
HF_LIMIT = {'Ne': -128.547098, 'Ar': -526.817513, 'Kr': -2752.054977, 'Xe': -7232.138364, 'Rn': -21866.772240}

def conf_table():
    from pyscf.data import elements as E
    T = [list(x) for x in E.NRSRHF_CONFIGURATION]
    for e in EL:
        c = [0, 0, 0, 0]
        for k, v in e['subshells'].items(): c[L.index(k[1])] += v
        T[e['Z']] = c
    return T

def solve(sym, rel):
    from pyscf import gto, lib
    from pyscf.scf import atom_hf
    lib.num_threads(2)
    b = gto.uncontract(gto.load('dyall-v4z', sym))
    mol = gto.M(atom=f'{sym} 0 0 0', basis={sym: b}, spin=BYS[sym]['Z'] % 2, verbose=0)
    mf = atom_hf.AtomSphAverageRHF(mol); mf.atomic_configuration = conf_table()
    if rel: mf = mf.x2c()
    mf.conv_tol = 1e-10; mf.max_cycle = 300
    e = mf.kernel()
    if not mf.converged:
        mf.level_shift = .3; mf.damp = .5; e = mf.kernel()
    return mol, mf, e

def radials(mol, mf, subshells):
    """{'3d': R on FINE}: the subshell's radial function, from its 2l+1 orbitals by the addition theorem:
    sum_m phi_m(r z) phi_m(r0 z) = (2l+1)/(4 pi) R(r) R(r0)."""
    c, e, occ = mf.mo_coeff, mf.mo_energy, mf.mo_occ
    ang = np.concatenate([[mol.bas_angular(i)] * (mol.bas_nctr(i) * (2 * mol.bas_angular(i) + 1)) for i in range(mol.nbas)])
    pts = np.zeros((len(FINE), 3)); pts[:, 2] = FINE
    ao = mol.eval_gto('GTOval_sph', pts)
    out, eps = {}, {}
    for l in range(4):
        js = [j for j in np.argsort(e) if abs(c[ang == l, j]).sum() > .5 * abs(c[:, j]).sum()]   # orbitals of this l
        groups = []
        for j in js:   # degenerate sets of 2l+1, lowest first
            if groups and abs(e[j] - e[groups[-1][0]]) < 1e-5: groups[-1].append(j)
            else: groups.append([j])
        for k, g in enumerate(groups):
            n = l + 1 + k; key = f'{n}{L[l]}'
            if key not in subshells: continue
            assert len(g) == 2 * l + 1, (key, len(g))
            V = ao @ c[:, g]                                    # (r, m)
            S = (V ** 2).sum(1); i0 = int(np.argmax(S * FINE ** 2))
            R = (V @ V[i0]) * 4 * np.pi / (2 * l + 1) / np.sqrt(S[i0] * 4 * np.pi / (2 * l + 1))
            R /= np.sqrt(np.trapezoid(R * R * FINE ** 2, FINE))
            nz = np.where(np.abs(R) * FINE > 1e-4 * np.max(np.abs(R) * FINE))[0]; R *= np.sign(R[nz[-1]])   # outermost lobe positive
            out[key] = R; eps[key] = float(e[g[0]])
    return out, eps

def moments(R):
    P2 = R * R * FINE ** 2; rm = float(np.trapezoid(P2 * FINE, FINE))
    pk = np.where((P2[1:-1] > P2[:-2]) & (P2[1:-1] >= P2[2:]) & (P2[1:-1] > .05 * P2.max()))[0] + 1
    return rm, float(FINE[pk[-1]])

def nodes(R):
    s = np.sign(R); i = np.where((s[:-1] * s[1:] < 0) & (np.abs(R[:-1]) * FINE[:-1] > 0))[0]
    big = np.max(np.abs(R) * FINE)
    return [float(FINE[k]) for k in i if FINE[k] < 40 and max(abs(R[k - 5]) * FINE[k - 5], abs(R[k + 5]) * FINE[k + 5]) > 1e-3 * big]

def elf_minima(Rs, occ):
    """the radii of the minima of the electron localisation function, ELF = 1 / (1 + (D/Dh)^2) with D = tau - |grad rho|^2 / (8 rho)"""
    x = np.log(FINE); rho = np.zeros_like(FINE); tau = np.zeros_like(FINE); drho = np.zeros_like(FINE)
    for k, R in Rs.items():
        l = L.index(k[1]); f = occ[k]; dR = np.gradient(R, x) / FINE
        rho += f * R * R / (4 * np.pi); drho += f * 2 * R * dR / (4 * np.pi); tau += f / (8 * np.pi) * (dR * dR + l * (l + 1) * R * R / FINE ** 2)
    rho = np.maximum(rho, 1e-300)
    D = np.maximum(tau - drho ** 2 / (8 * rho), 0); Dh = .3 * (3 * np.pi ** 2) ** (2 / 3) * rho ** (5 / 3)
    elf = 1 / (1 + (D / Dh) ** 2)
    ok = (FINE > 1e-3) & (rho > 1e-6)
    i = np.where((elf[1:-1] < elf[:-2]) & (elf[1:-1] <= elf[2:]) & ok[1:-1])[0] + 1
    # keep clear minima only (the ELF drops by at least 0.05 on both sides within a factor 3 in radius)
    keep = []
    for k in i:
        lo = (FINE > FINE[k] / 3) & (FINE < FINE[k]); hi = (FINE > FINE[k]) & (FINE < FINE[k] * 3)
        if lo.any() and hi.any() and elf[lo].max() - elf[k] > .05 and elf[hi].max() - elf[k] > .05: keep.append(float(FINE[k]))
    return keep

def one(sym):
    t = time.time(); e = BYS[sym]; occ = dict(e['subshells'])
    mol, mf, Er = solve(sym, True); Rr, er = radials(mol, mf, occ)
    mol0, mf0, En = solve(sym, False); Rn, en = radials(mol0, mf0, occ)
    ratio = {k: round(moments(Rr[k])[0] / moments(Rn[k])[0], 4) for k in occ}
    return sym, round(time.time() - t, 1), bool(mf.converged and mf0.converged), En, ratio

if __name__ == '__main__':
    syms = sys.argv[1:] or [e['symbol'] for e in sorted(EL, key=lambda e: -e['Z'])]   # heaviest first, to finish together
    from multiprocessing import Pool
    with Pool(int(os.environ.get('NPROC', '14'))) as P:
        res = []
        for r in P.imap_unordered(one, syms): print(*r[:3], flush=True); res.append(r)
    json.dump(dict(what='<r> with scalar relativity (sf-X2C-1e) over <r> without, per subshell: the relativistic shrinking (below 1) or swelling (above 1). Spherically averaged Hartree-Fock in a fractional-occupation scheme, which over-sizes open shells in both calculations alike; the ratio is used, not the sizes.',
                   method='PySCF ' + __import__('pyscf').__version__ + ', dyall-v4z uncontracted', ratio={s: r for s, _, _, _, r in sorted(res, key=lambda x: BYS[x[0]]['Z'])},
                   not_converged=[s for s, _, c, _, _ in res if not c]), open(os.path.join(ROOT, 'data/atomic/relativity.json'), 'w'), separators=(',', ':'))
    if not sys.argv[1:]:
        checks = {s: dict(E_nonrel=round(En, 6), HF_limit=HF_LIMIT[s], error_mEh=round((En - HF_LIMIT[s]) * 1000, 4)) for s, _, _, En, _ in res if s in HF_LIMIT}
        print('closed-shell check against the Hartree-Fock limit:', checks)
