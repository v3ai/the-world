'use strict';
/* ================= CHEMISTRY OF A MOLECULE AS A GRAPH (no drawing) =================
   What js/chem.js asks about a molecule, worked out from its atoms and bonds alone: formal charges and lone pairs (with aromatic
   rings kekulised first), the shape round each atom (VSEPR), how polar each bond is, partial charges (Gasteiger–Marsili), the
   formula and molar mass, whether every atom has its usual number of bonds, which of the 250 molecules it is, and a small force
   field that gives a drawn molecule its shape and works out the pull between two molecules.

   A molecule here is { atoms: [[sym, x, y, z, q?], ...], bonds: [[i, j, order], ...] } in Å, as in data/molecules_all.json; order is
   1, 2, 3, or 1.5 for an aromatic bond. Nothing here touches the page: Node loads this file for tools/chem/check_chem.mjs.

   Sources of the numbers (each table says which):
   - Covalent radii for single, double and triple bonds: P. Pyykkö and M. Atsumi, Chem. Eur. J. 15, 186 and 12770 (2009);
     P. Pyykkö, S. Riedel and M. Patzschke, Chem. Eur. J. 11, 3511 (2005). A bond's length is about the sum of the two radii (within a few pm).
   - Average bond energies: OpenStax Chemistry 2e, section 7.5, table 7.2 (kJ/mol, gas phase, averaged over many molecules).
   - Partial charges: J. Gasteiger and M. Marsili, Tetrahedron 36, 3219 (1980), with the parameters and damping RDKit uses.
   - Van der Waals well depths and distances for the pull between molecules: UFF, A. K. Rappé et al., J. Am. Chem. Soc. 114, 10024 (1992).
   - Measured dipole moments: CRC Handbook of Chemistry and Physics, "Dipole moments" (gas phase, debye).
   - Electronegativities (Pauling) and van der Waals radii (Bondi) come from data/elements.json, passed in by the caller (setElements). */
const CHEM = (() => {
  /* ---- element tables ---- */
  const R1 = { H: 32, B: 85, C: 75, N: 71, O: 63, F: 64, Na: 155, Mg: 139, Al: 126, Si: 116, P: 111, S: 103, Cl: 99, Ca: 171, Fe: 116, Se: 116, Br: 114, Pt: 123, I: 133 };
  const R2 = { B: 78, C: 67, N: 60, O: 57, F: 59, Si: 107, P: 102, S: 94, Cl: 95, Se: 107, Br: 109, I: 129 };
  const R3 = { B: 73, C: 60, N: 54, O: 53, Si: 102, P: 94, S: 95 };
  const VE = { H: 1, B: 3, C: 4, N: 5, O: 6, F: 7, Si: 4, P: 5, S: 6, Cl: 7, Se: 6, Br: 7, I: 7, Na: 1, Mg: 2, Al: 3, Ca: 2 };   // valence electrons
  /* the numbers of bonds an atom usually makes when it carries no charge (the first is the usual one); a charge moves them (valenceFor) */
  const VAL = { H: [1], B: [3], C: [4], N: [3], O: [2], F: [1], Si: [4], P: [3, 5], S: [2, 4, 6], Se: [2, 4, 6], Cl: [1], Br: [1], I: [1, 3, 5] };
  const METAL = new Set(['Li', 'Na', 'K', 'Mg', 'Ca', 'Al', 'Fe', 'Pt', 'Cu', 'Zn', 'Co', 'Ni', 'Mn', 'Ti', 'Au', 'Ag']);
  const GROUP = { H: 1, B: 13, C: 14, Si: 14, N: 15, P: 15, O: 16, S: 16, Se: 16, F: 17, Cl: 17, Br: 17, I: 17 };
  /* the bonds an atom with formal charge fc makes: a positive nitrogen four (ammonium), a negative oxygen one (hydroxide), a positive
     or negative carbon three, a negative boron four */
  function valenceFor(sym, fc) {
    const v = VAL[sym]; if (!v) return null; fc = fc || 0; if (!fc) return v.slice();
    const g = GROUP[sym];
    if (g === 14) return [v[0] - Math.abs(fc)];
    if (g === 13) return [v[0] - fc];
    if (sym === 'H') return fc ? [0] : [1];
    return v.map(x => x + fc).filter(x => x >= 0);
  }
  /* OpenStax Chemistry 2e, table 7.2: average bond energies, kJ/mol. Key: the two symbols in alphabetical order and the order */
  const BE_SRC = `H-H1 436,C-H1 415,H-N1 390,H-O1 464,F-H1 569,H-Si1 395,H-P1 320,H-S1 340,Cl-H1 432,Br-H1 370,H-I1 295,
    C-C1 345,C-C2 611,C-C3 837,C-N1 290,C-N2 615,C-N3 891,C-O1 350,C-O2 741,C-O3 1080,C-F1 439,C-Si1 360,C-P1 265,C-S1 260,C-Cl1 330,C-Br1 275,C-I1 240,
    N-N1 160,N-N2 418,N-N3 946,N-O1 200,N-O2 607,F-N1 270,N-P1 210,Cl-N1 200,Br-N1 245,
    O-O1 140,O-O2 498,F-O1 160,O-Si1 370,O-P1 350,Cl-O1 205,I-O1 200,
    F-F1 160,F-Si1 540,F-P1 489,F-S1 285,Cl-F1 255,Br-F1 235,
    Si-Si1 230,P-Si1 215,S-Si1 225,Cl-Si1 359,Br-Si1 290,I-Si1 215,
    P-P1 215,P-S1 230,Cl-P1 330,Br-P1 270,I-P1 215,S-S1 215,Cl-S1 250,Br-S1 215,
    Cl-Cl1 243,Br-Cl1 220,Cl-I1 210,Br-Br1 190,Br-I1 180,I-I1 150`;
  const BE = {}; BE_SRC.split(',').forEach(s => { const m = /([A-Za-z]+-[A-Za-z]+)(\d) (\d+)/.exec(s.trim()); if (m) BE[m[1] + m[2]] = +m[3]; });
  const pairKey = (a, b) => [a, b].sort().join('-');
  function bondEnergy(a, b, order) { return order === 1.5 ? null : BE[pairKey(a, b) + Math.round(order)] || null; }
  /* CRC Handbook, gas-phase dipole moments in debye, for molecules of data/molecules_all.json (by id). 0 where symmetry makes it exactly zero. */
  const DIPOLE = { water: 1.85, ammonia: 1.47, hydrogen_fluoride: 1.83, hydrogen_chloride: 1.11, carbon_monoxide: 0.11, carbon_dioxide: 0, methane: 0,
    methanol: 1.70, ethanol: 1.69, acetone: 2.88, formaldehyde: 2.33, chloroform: 1.04, hydrogen_cyanide: 2.98, sulfur_dioxide: 1.63, hydrogen_sulfide: 0.97,
    ozone: 0.53, nitric_oxide: 0.16, nitrogen_dioxide: 0.32, nitrous_oxide: 0.16, benzene: 0, ethene: 0, ethane: 0, ethyne: 0, nitrogen: 0, oxygen: 0,
    hydrogen: 0, chlorine: 0, fluorine: 0, bromine: 0, carbon_tetrachloride: 0, diethyl_ether: 1.15, formic_acid: 1.41, toluene: 0.38, phenol: 1.22,
    pyridine: 2.22, acetaldehyde: 2.75, propane: 0.08, cyclohexane: 0, cubane: 0, cyclopropane: 0, dmso: 3.96, furan: 0.66, pyrrole: 1.77, aniline: 1.13,
    thf: 1.75, methylamine: 1.31, isobutane: 0.13, butane: 0, hexane: 0, naphthalene: 0, freon12: 0.51, hydrogen_peroxide: 1.57, formamide: 3.73, acetic_acid: 1.70 };
  /* UFF (Rappé et al. 1992): x, the distance at the bottom of the well (Å), and D, its depth (kcal/mol) */
  const UFF = { H: [2.886, .044], B: [4.083, .18], C: [3.851, .105], N: [3.66, .069], O: [3.5, .06], F: [3.364, .05], Na: [2.983, .03], Mg: [3.021, .111],
    Al: [4.499, .505], Si: [4.295, .402], P: [4.147, .305], S: [4.035, .274], Cl: [3.947, .227], Ca: [3.399, .238], Fe: [2.912, .013], Se: [4.205, .291],
    Br: [4.189, .251], Pt: [2.754, .08], I: [4.5, .339] };
  /* Gasteiger–Marsili parameters a, b, c (χ = a + bq + cq²) by element and hybridisation, as RDKit has them */
  const GM = { H: [7.17, 6.24, -.56], C3: [7.98, 9.18, 1.88], C2: [8.79, 9.32, 1.51], C1: [10.39, 9.45, .73], N3: [11.54, 10.82, 1.36], N2: [12.87, 11.15, .85], N1: [15.68, 11.7, -.27],
    O3: [14.18, 12.92, 1.39], O2: [17.07, 13.79, .47], F: [14.66, 13.85, 2.31], Cl: [11, 9.69, 1.35], Br: [10.08, 8.47, 1.16], I: [9.9, 7.96, .96],
    S3: [10.14, 9.13, 1.38], S2: [10.88, 9.49, 1.33], P3: [8.9, 8.24, .96], Si3: [7.3, 6.567, .657], B2: [5.98, 6.82, 1.605], B3: [6.42, 6.82, 1.605], Se3: [10.14, 9.13, 1.38] };
  const KCAL = 4.184, COUL = 1389.35;   // kJ per kcal; e² / (4π ε₀) in kJ·Å/mol
  let EN = {}, VDW = {}, MASS = {};
  /* elements.json records: electronegativity, Bondi radius, atomic mass */
  function setElements(list) { (list || []).forEach(e => { EN[e.symbol] = e.electronegativity; VDW[e.symbol] = e.radius_vdw_pm ? e.radius_vdw_pm / 100 : 1.7; MASS[e.symbol] = +e.mass; }); }

  /* ---- the graph ---- */
  function graph(M) {
    const n = M.atoms.length, nb = Array.from({ length: n }, () => []);
    M.bonds.forEach(([i, j, o], k) => { nb[i].push({ j, o, k }); nb[j].push({ j: i, o, k }); });
    return nb;
  }
  const isMetal = s => METAL.has(s);
  /* bonds that lie in a ring: a bond is in a ring when its two atoms are still joined with it taken out */
  function ringBonds(M, nb) {
    nb = nb || graph(M); const inRing = M.bonds.map(() => false);
    M.bonds.forEach(([a, b], k) => {
      const seen = new Set([a]), st = [a];
      while (st.length) { const x = st.pop(); for (const e of nb[x]) { if (e.k === k || seen.has(e.j)) continue; if (e.j === b) { inRing[k] = true; st.length = 0; break; } seen.add(e.j); st.push(e.j); } }
    });
    return inRing;
  }
  /* the smallest ring through each bond in a ring (its size), by a search from one end to the other without the bond */
  function ringSize(M, nb, k) {
    const [a, b] = M.bonds[k], dist = new Map([[a, 0]]), q = [a];
    while (q.length) { const x = q.shift(); for (const e of nb[x]) { if (e.k === k || dist.has(e.j)) continue; dist.set(e.j, dist.get(x) + 1); if (e.j === b) return dist.get(b) + 1; q.push(e.j); } }
    return 0;
  }
  /* the separate molecules of a model (a base pair is two) */
  function components(M, nb) {
    nb = nb || graph(M); const c = new Array(M.atoms.length).fill(-1); let k = 0;
    for (let i = 0; i < c.length; i++) { if (c[i] >= 0) continue; const st = [i]; c[i] = k; while (st.length) { const x = st.pop(); for (const e of nb[x]) if (c[e.j] < 0) { c[e.j] = k; st.push(e.j); } } k++; }
    return { of: c, count: k };
  }

  /* ---- Kekulé structure, formal charges, lone pairs ----
     Aromatic bonds (1.5) are shared out as single and double bonds so that electrons can be counted. An aromatic atom "needs" a double
     bond when its bonds as singles fall one short of its usual number; a perfect matching of the needy atoms over the aromatic bonds
     is the Kekulé structure. Where none exists, a ring atom that can carry a positive charge with one more bond (a nitrogen with three
     neighbours: the pyridinium of NAD⁺, the thiazolium of thiamine; an oxygen with two: the flavylium of cyanidin) is made positive
     wherever that leaves fewer atoms unmatched, and the search runs again. */
  function kekulize(M, nb) {
    nb = nb || graph(M); const n = M.atoms.length, ord = M.bonds.map(b => b[2]);
    const arom = M.bonds.map(b => b[2] === 1.5);
    if (!arom.some(Boolean)) return { ord, plus: new Set() };
    const plus = new Set(), inArom = i => nb[i].some(e => arom[e.k]);
    const match = () => {
      const need = new Array(n).fill(false);
      for (let i = 0; i < n; i++) {
        if (!inArom(i)) continue;
        const s = M.atoms[i][0], v = valenceFor(s, plus.has(i) ? 1 : 0); if (!v) continue;
        const single = nb[i].reduce((t, e) => t + (arom[e.k] ? 1 : isMetal(M.atoms[e.j][0]) ? 0 : e.o), 0);
        need[i] = single < v[0];
      }
      const mate = new Array(n).fill(-1), mk = new Array(n).fill(-1);
      const aug = (u, seen) => { for (const e of nb[u]) { if (!arom[e.k] || !need[e.j] || seen.has(e.j)) continue; seen.add(e.j); if (mate[e.j] < 0 || aug(mate[e.j], seen)) { mate[u] = e.j; mate[e.j] = u; mk[u] = mk[e.j] = e.k; return true; } } return false; };
      let left = 0;
      for (let i = 0; i < n; i++) if (need[i] && mate[i] < 0 && !aug(i, new Set([i]))) left++;
      return { mk, left };
    };
    let r = match();
    if (r.left) {
      for (let i = 0; i < n && r.left; i++) {
        const s = M.atoms[i][0];
        if (!inArom(i) || !((s === 'N' && nb[i].length === 3) || (s === 'O' && nb[i].length === 2))) continue;
        plus.add(i); const r2 = match(); if (r2.left < r.left) r = r2; else plus.delete(i);
      }
    }
    M.bonds.forEach((b, k) => { if (arom[k]) ord[k] = r.mk[b[0]] === k ? 2 : 1; });
    return { ord, plus, failed: r.left > 0 };
  }
  /* per atom: formal charge, unpaired electrons, bonds (sum of orders in the Kekulé structure), lone pairs, neighbours, π bonds,
     whether it is a metal or bonded to one. net: the molecule's charge, where known (the formula's suffix). An atom that is short of
     its usual bonds is first taken as negative (hydroxide's O, a carboxylate's O); if the charges then add up to less than the net
     charge, as many of those as it takes have an unpaired electron instead (a radical: nitric oxide, nitrogen dioxide). A carbon
     short of bonds takes whatever charge is left over (carbon monoxide's C⁻ beside its O⁺), else it too is a radical. */
  function electrons(M, net) {
    net = net || 0;
    const nb = graph(M), K = kekulize(M, nb), n = M.atoms.length, out = [];
    for (let i = 0; i < n; i++) {
      const s = M.atoms[i][0], metal = isMetal(s);
      let sum = 0, pi = 0, toMetal = 0;
      for (const e of nb[i]) { if (isMetal(M.atoms[e.j][0]) && !metal) { toMetal++; continue; } const o = K.ord[e.k]; sum += o; if (o > 1) pi += o - 1; }
      let fc = 0, short = 0;
      const v = VAL[s];
      if (metal || !v) fc = 0;
      else if (K.plus.has(i)) fc = 1;
      else if (v.includes(sum)) fc = 0;
      else if (sum > v[v.length - 1]) fc = GROUP[s] >= 15 ? sum - v[v.length - 1] : GROUP[s] === 13 ? v[0] - sum : 0;
      else if (sum < v[0]) { short = v[0] - sum; fc = GROUP[s] >= 15 ? -short : GROUP[s] === 13 ? short : 0; }
      else fc = sum - v.filter(x => x <= sum).pop();   // between two usual numbers: S with 3 bonds is a sulfonium, P with 4 a phosphonium
      out.push({ sym: s, fc, sum, pi, nb: nb[i].length, toMetal, metal, short, rad: 0, lp: 0 });
    }
    let tot = out.reduce((t, a) => t + a.fc, 0);
    for (const a of out) { if (tot >= net) break; if (a.short && a.fc < 0 && GROUP[a.sym] >= 15) { a.fc += a.short; a.rad = a.short; tot += a.short; } }
    for (const a of out) { if (!a.short || GROUP[a.sym] !== 14) continue; const want = net - tot; if (want) { const c = Math.sign(want) * Math.min(a.short, Math.abs(want)); a.fc = c; tot += c; a.rad = a.short - Math.abs(c); } else a.rad = a.short; }
    out.forEach(a => { const ve = VE[a.sym]; a.lp = ve !== undefined && !a.metal ? Math.max(0, Math.floor((ve - a.fc - a.sum - a.rad) / 2)) : 0; });
    return { atoms: out, ord: K.ord, nb, kekuleFailed: !!K.failed };
  }
  /* conjugated: an N, O or S with a lone pair next to an atom with a π bond (an amide's N, a phenol's O): its lone pair joins the π
     system and its bonds lie flat, as in an sp² atom */
  function hybrid(E, i) {
    const a = E.atoms[i]; if (a.metal || a.sym === 'H') return null;
    const dom = a.nb - a.toMetal + a.lp;
    if (a.pi >= 2 || (dom === 2 && a.pi >= 1)) return 'sp';
    if (a.pi === 1) return 'sp2';
    if (a.lp > 0 && /^(N|O|S)$/.test(a.sym) && (a.nb >= 2 || a.fc < 0) && E.nb[i].some(e => E.atoms[e.j].pi > 0 && /^(B|C|N|O)$/.test(E.atoms[e.j].sym))) return 'sp2c';   // the "double bonds" of P and S are not π systems of that kind
    return dom >= 4 ? 'sp3' : dom === 3 ? 'sp2' : dom === 2 ? 'sp' : null;
  }
  /* the shape round an atom from its bonded neighbours and lone pairs (VSEPR) */
  const SHAPES = { '2,0': ['linear', 180], '3,0': ['trigonal planar', 120], '2,1': ['bent', 117], '4,0': ['tetrahedral', 109.5], '3,1': ['trigonal pyramidal', 107],
    '2,2': ['bent', 104.5], '5,0': ['trigonal bipyramidal', 90], '4,1': ['seesaw', 90], '3,2': ['T-shaped', 90], '2,3': ['linear', 180], '6,0': ['octahedral', 90],
    '5,1': ['square pyramidal', 90], '4,2': ['square planar', 90] };
  function shape(E, i) {
    const a = E.atoms[i], h = hybrid(E, i), n = a.nb - a.toMetal;
    const lp = h === 'sp2c' ? Math.max(0, a.lp - 1) : a.lp;   // one lone pair of a conjugated atom is in the π system, not pointing out
    const k = n + ',' + lp, s = SHAPES[k];
    return s ? { name: s[0], ideal: s[1], domains: n + lp, bonded: n, lp: a.lp, hyb: h } : { name: null, ideal: null, domains: n + lp, bonded: n, lp: a.lp, hyb: h };
  }
  /* the ideal angle at atom i, for the force field: the shape's angle, or flat (120°) for a conjugated atom */
  function idealAngle(E, i) {
    const sh = shape(E, i); if (sh.hyb === 'sp2c') return 120;
    if (sh.domains >= 5) return null;   // several angles (90°, 120°, 180°): the force field takes the nearest
    if (sh.domains === 4) return sh.ideal || 109.5;
    return sh.ideal || (sh.domains === 3 ? 120 : 180);
  }

  /* ---- bond polarity ---- */
  function polarity(a, b) {
    const ea = EN[a], eb = EN[b]; if (ea == null || eb == null) return null;
    const d = Math.abs(ea - eb);
    /* the usual teaching bands (OpenStax Chemistry 2e, 7.2): a continuum, the lines are a convention */
    const kind = d < 0.4 ? 'nonpolar covalent' : d < 1.8 ? 'polar covalent' : 'mostly ionic';
    return { d, kind, neg: ea > eb ? 0 : eb > ea ? 1 : -1 };
  }
  /* typical lengths of common bonds (pm), from F. H. Allen et al., J. Chem. Soc. Perkin Trans. 2, S1 (1987), the tables of bond lengths
     in organic compounds measured by X-ray and neutron diffraction (rounded; a bond in a particular molecule may differ by a few pm).
     Key: the two symbols in alphabetical order and the order (1.5: aromatic). The sum of covalent radii is used for every other bond:
     it runs long for very polar bonds (P–O, Si–O), which is why those are here. */
  const TYP = { 'C-H1': 109, 'C-C1': 153, 'C-C2': 134, 'C-C3': 120, 'C-C1.5': 139, 'C-N1': 147, 'C-N2': 128, 'C-N3': 115, 'C-N1.5': 134, 'C-O1': 143, 'C-O2': 121,
    'C-F1': 135, 'C-Cl1': 177, 'Br-C1': 194, 'C-I1': 214, 'C-S1': 182, 'H-N1': 101, 'H-O1': 96, 'H-S1': 134, 'N-N1': 145, 'N-N2': 125, 'N-N3': 110, 'N-O1': 140,
    'N-O2': 121, 'O-O1': 148, 'O-P1': 159, 'O-P2': 149, 'O-Si1': 163, 'O-S1': 157, 'O-S2': 144, 'H-H1': 74 };
  const typicalLength = (a, b, order) => { const t = TYP[pairKey(a, b) + order]; return t ? t / 100 : null; };
  /* the bond's length (Å): the typical one where it is in the table, else the sum of the covalent radii */
  function idealLength(a, b, order) {
    const t = TYP[pairKey(a, b) + order]; if (t) return t / 100;
    const r = (s, o) => o >= 2.5 ? (R3[s] || R2[s] || R1[s]) : o >= 1.95 ? (R2[s] || R1[s]) : o > 1.05 ? ((R1[s] + (R2[s] || R1[s])) / 2) : R1[s];
    const ra = r(a, order), rb = r(b, order);
    return ra && rb ? (ra + rb) / 100 : 1.5;
  }

  /* ---- Gasteiger–Marsili partial charges ---- */
  function gasteiger(M, E) {
    E = E || electrons(M); const n = M.atoms.length, q = E.atoms.map(a => a.fc), P = [];
    /* a charge is shared with the atoms of the same element on the same carbon or nitrogen that differ from it only by where the
       double bond is drawn (a carboxylate's two oxygens, a nitro group's, the three nitrogens of arginine's guanidinium), as RDKit
       does: resonance makes them one. Not round P or S, whose "double bonds" are not π systems of that kind. */
    const hyb = M.atoms.map((_, i) => hybrid(E, i)), done = new Set();
    for (let i = 0; i < n; i++) {
      if (!E.atoms[i].fc || done.has(i)) continue;
      for (const ce of E.nb[i]) {
        const c = ce.j; if (!/^(C|N)$/.test(M.atoms[c][0]) || !E.atoms[c].pi) continue;
        const grp = E.nb[c].map(e => e.j).filter(j => M.atoms[j][0] === M.atoms[i][0] && (E.atoms[j].fc === E.atoms[i].fc || E.ord[E.nb[c].find(e => e.j === j).k] > 1 || hyb[j] === 'sp2c'));
        if (grp.length < 2 || !grp.includes(i)) continue;
        const tot = grp.reduce((t, j) => t + (E.atoms[j].fc || 0), 0); grp.forEach(j => { q[j] = tot / grp.length; done.add(j); }); break;
      }
    }
    for (let i = 0; i < n; i++) {
      const s = M.atoms[i][0], h = hybrid(E, i), hn = h === 'sp' ? 1 : h === 'sp2' || h === 'sp2c' ? 2 : 3;
      let p = GM[s] || GM[s + hn] || GM[s + '3'] || GM[s + '2'];
      if (s === 'N' && h === 'sp2c') p = GM.N2; if (s === 'O' && h === 'sp2c') p = GM.O2;
      P.push(p || null);
    }
    const chiP = P.map((p, i) => !p ? 1 : M.atoms[i][0] === 'H' ? 20.02 : p[0] + p[1] + p[2]);
    let damp = .5;
    for (let it = 0; it < 12; it++) {
      const chi = q.map((x, i) => P[i] ? P[i][0] + P[i][1] * x + P[i][2] * x * x : 0), dq = new Array(n).fill(0);
      for (let i = 0; i < n; i++) {
        if (!P[i]) continue;
        for (const e of E.nb[i]) { const j = e.j; if (!P[j]) continue; const dx = chi[j] - chi[i]; dq[i] += dx / (dx < 0 ? chiP[j] : chiP[i]); }
      }
      for (let i = 0; i < n; i++) q[i] += dq[i] * damp;
      damp *= .5;
    }
    return q;
  }
  /* dipole moment from partial charges (debye; 1 e·Å = 4.803 D); null for an ion, whose dipole depends on where it is measured from */
  function dipole(atoms, q) {
    const tot = q.reduce((a, b) => a + b, 0); if (Math.abs(tot) > .05) return null;
    let x = 0, y = 0, z = 0; atoms.forEach((a, i) => { x += q[i] * a[1]; y += q[i] * a[2]; z += q[i] * a[3]; });
    return { v: [x * 4.803, y * 4.803, z * 4.803], D: Math.hypot(x, y, z) * 4.803 };
  }

  /* ---- formula, mass, a check of every atom's bonds ---- */
  function formula(M, net) {
    const c = {}; M.atoms.forEach(a => c[a[0]] = (c[a[0]] || 0) + 1);
    const keys = Object.keys(c).sort((a, b) => (c.C ? (a === 'C' ? -1 : b === 'C' ? 1 : a === 'H' ? -1 : b === 'H' ? 1 : 0) : 0) || a.localeCompare(b));
    const hill = keys.map(k => k + (c[k] > 1 ? c[k] : '')).join('');
    return { counts: c, hill, net: net || 0, key: hill + (net ? (net > 0 ? '+' : '-') + Math.abs(net) : '') };
  }
  function mass(M) { return M.atoms.reduce((t, a) => t + (MASS[a[0]] || 0), 0); }
  /* every atom against the bonds it usually makes, given the formal charge it was set to (fcSet: atom index → charge, from the builder)
     and any unpaired electrons it is allowed (radSet). Aromatic bonds are counted in the Kekulé structure. */
  function check(M, fcSet, radSet) {
    const nb = graph(M), probs = [], K = kekulize(M, nb);
    M.atoms.forEach((a, i) => {
      const s = a[0]; if (isMetal(s)) return;
      const fc = fcSet && fcSet[i] || 0, v = valenceFor(s, fc); if (!v) return;
      const sum = nb[i].reduce((t, e) => t + (isMetal(M.atoms[e.j][0]) ? 0 : K.ord[e.k]), 0) + (radSet && radSet[i] || 0);
      if (v.includes(sum)) return;
      const want = v.find(x => x > sum);
      probs.push({ i, sym: s, sum, want: v, open: want !== undefined ? want - sum : 0, over: want === undefined ? sum - v[v.length - 1] : 0, fc });
    });
    return probs;
  }

  /* ---- which molecule is it ----
     A fingerprint of how the atoms are joined: each atom's element and charge, refined six times with its neighbours' (bond orders
     left out, so a Kekulé benzene and an aromatic one are the same; with every hydrogen drawn, the joins fix the orders in all but
     resonance). Stereoisomers (α- and β-glucose, galactose) share a fingerprint: the joins are the same, only the 3D arrangement differs. */
  function fnv(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(36); }
  function fingerprint(M) {
    const nb = graph(M); let lab = M.atoms.map(a => a[0]);
    for (let r = 0; r < 6; r++) lab = lab.map((l, i) => fnv(l + '(' + nb[i].map(e => lab[e.j]).sort().join(',') + ')'));
    return fnv(lab.slice().sort().join('|'));
  }

  /* ---- the force field ----
     Enough to give a drawn molecule a fair shape, and to show the pull between two molecules; not a quantum calculation.
     Within a molecule: bonds as springs to the length the covalent radii give; angles to the VSEPR angle (cosine form, so a straight
     angle is smooth); twists about double and aromatic bonds kept flat, about single bonds between tetrahedral atoms staggered;
     atoms three or more bonds apart kept from touching. Between molecules: UFF Lennard-Jones and Coulomb's law with partial charges
     (hydrogens on N, O and F have no Lennard-Jones term of their own, as in OPLS and TIP3P, so they can come close to an acceptor). */
  function makeFF(M, opts) {
    opts = opts || {}; const E = electrons(M, opts.net), n = M.atoms.length, nb = E.nb, B = [], A = [], T = [], NB = [];
    M.bonds.forEach(([i, j, o], k) => B.push([i, j, idealLength(M.atoms[i][0], M.atoms[j][0], o)]));
    const theta = M.atoms.map((_, i) => idealAngle(E, i));
    for (let c = 0; c < n; c++) {
      const L = nb[c].map(e => e.j); if (L.length < 2 || E.atoms[c].metal) continue;
      const t0 = theta[c], multi = t0 == null;
      for (let a = 0; a < L.length; a++) for (let b = a + 1; b < L.length; b++) A.push([L[a], c, L[b], multi ? null : Math.cos(t0 * Math.PI / 180)]);
    }
    const hy = M.atoms.map((_, i) => hybrid(E, i));
    M.bonds.forEach(([j, k, o], bi) => {
      const kek = E.ord[bi], flat = o === 1.5 || kek === 2 || (kek === 1 && (hy[j] === 'sp2c' && E.atoms[k].pi || hy[k] === 'sp2c' && E.atoms[j].pi));
      const stag = kek === 1 && hy[j] === 'sp3' && hy[k] === 'sp3';
      if (!flat && !stag) return;
      for (const ei of nb[j]) { if (ei.j === k) continue; for (const el of nb[k]) { if (el.j === j || el.j === ei.j) continue; T.push([ei.j, j, k, el.j, flat ? 2 : 3, flat ? 25 : 1.5]); } }
    });
    // pairs three or more bonds apart
    const near = Array.from({ length: n }, () => new Set());
    for (let i = 0; i < n; i++) { near[i].add(i); for (const e of nb[i]) { near[i].add(e.j); for (const f of nb[e.j]) near[i].add(f.j); } }
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (!near[i].has(j)) NB.push([i, j, .75 * ((VDW[M.atoms[i][0]] || 1.7) + (VDW[M.atoms[j][0]] || 1.7))]);
    return { E, B, A, T, NB, n, theta };
  }
  const KB = 1500, KA = 350, KR = 60;   // kJ/mol/Å², kJ/mol, kJ/mol/Å²
  /* a twist term's energy, its gradient added into G (the dihedral angle's derivatives as in Bekker's form: F = i−j, G = j−k, H = l−k) */
  function torsionGrad(P, Gr, i, j, k, l, mult, kt) {
    const Fx = P[3 * i] - P[3 * j], Fy = P[3 * i + 1] - P[3 * j + 1], Fz = P[3 * i + 2] - P[3 * j + 2];
    const Gx = P[3 * j] - P[3 * k], Gy = P[3 * j + 1] - P[3 * k + 1], Gz = P[3 * j + 2] - P[3 * k + 2];
    const Hx = P[3 * l] - P[3 * k], Hy = P[3 * l + 1] - P[3 * k + 1], Hz = P[3 * l + 2] - P[3 * k + 2];
    const Ax = Fy * Gz - Fz * Gy, Ay = Fz * Gx - Fx * Gz, Az = Fx * Gy - Fy * Gx, Bx = Hy * Gz - Hz * Gy, By = Hz * Gx - Hx * Gz, Bz = Hx * Gy - Hy * Gx;
    const A2 = Ax * Ax + Ay * Ay + Az * Az, B2 = Bx * Bx + By * By + Bz * Bz, Gl = Math.sqrt(Gx * Gx + Gy * Gy + Gz * Gz);
    if (A2 < 1e-8 || B2 < 1e-8 || Gl < 1e-6) return 0;
    const cosP = (Ax * Bx + Ay * By + Az * Bz) / Math.sqrt(A2 * B2), sgn = (Bx * Fx + By * Fy + Bz * Fz) * Gl, phi = -Math.atan2(sgn / Math.sqrt(A2 * B2), cosP);
    const E = mult === 2 ? kt * (1 - Math.cos(2 * phi)) : kt * (1 + Math.cos(3 * phi)), dE = mult === 2 ? 2 * kt * Math.sin(2 * phi) : -3 * kt * Math.sin(3 * phi);
    const FG = Fx * Gx + Fy * Gy + Fz * Gz, HG = Hx * Gx + Hy * Gy + Hz * Gz;
    const a = -Gl / A2, b = Gl / B2, c = FG / (A2 * Gl), d = HG / (B2 * Gl);
    const gi = [a * Ax, a * Ay, a * Az], gl = [b * Bx, b * By, b * Bz];
    const gj = [-gi[0] + c * Ax - d * Bx, -gi[1] + c * Ay - d * By, -gi[2] + c * Az - d * Bz];
    const gk = [-gl[0] - c * Ax + d * Bx, -gl[1] - c * Ay + d * By, -gl[2] - c * Az + d * Bz];
    for (let t = 0; t < 3; t++) { Gr[3 * i + t] += dE * gi[t]; Gr[3 * j + t] += dE * gj[t]; Gr[3 * k + t] += dE * gk[t]; Gr[3 * l + t] += dE * gl[t]; }
    return E;
  }
  /* energy and gradient of the molecule's own terms at positions P (Float64Array, 3n), into G */
  function ffGrad(ff, P, G) {
    G.fill(0); let U = 0;
    for (const [i, j, r0] of ff.B) {
      const dx = P[3 * i] - P[3 * j], dy = P[3 * i + 1] - P[3 * j + 1], dz = P[3 * i + 2] - P[3 * j + 2], r = Math.hypot(dx, dy, dz) || 1e-6, d = r - r0, g = 2 * KB * d / r;
      U += KB * d * d; G[3 * i] += g * dx; G[3 * i + 1] += g * dy; G[3 * i + 2] += g * dz; G[3 * j] -= g * dx; G[3 * j + 1] -= g * dy; G[3 * j + 2] -= g * dz;
    }
    for (const [a, c, b, c0] of ff.A) {
      const ux = P[3 * a] - P[3 * c], uy = P[3 * a + 1] - P[3 * c + 1], uz = P[3 * a + 2] - P[3 * c + 2], vx = P[3 * b] - P[3 * c], vy = P[3 * b + 1] - P[3 * c + 1], vz = P[3 * b + 2] - P[3 * c + 2];
      const lu = Math.hypot(ux, uy, uz) || 1e-6, lv = Math.hypot(vx, vy, vz) || 1e-6, cs = (ux * vx + uy * vy + uz * vz) / (lu * lv);
      let t = c0; if (t == null) { const ang = Math.acos(Math.max(-1, Math.min(1, cs))) * 180 / Math.PI; t = Math.cos((ang > 150 ? 180 : ang > 105 ? 120 : 90) * Math.PI / 180); }
      const d = cs - t; U += KA * d * d; const k = 2 * KA * d;
      // d cos / d u = v/(|u||v|) - cos u/|u|²
      const gux = k * (vx / (lu * lv) - cs * ux / (lu * lu)), guy = k * (vy / (lu * lv) - cs * uy / (lu * lu)), guz = k * (vz / (lu * lv) - cs * uz / (lu * lu));
      const gvx = k * (ux / (lu * lv) - cs * vx / (lv * lv)), gvy = k * (uy / (lu * lv) - cs * vy / (lv * lv)), gvz = k * (uz / (lu * lv) - cs * vz / (lv * lv));
      G[3 * a] += gux; G[3 * a + 1] += guy; G[3 * a + 2] += guz; G[3 * b] += gvx; G[3 * b + 1] += gvy; G[3 * b + 2] += gvz;
      G[3 * c] -= gux + gvx; G[3 * c + 1] -= guy + gvy; G[3 * c + 2] -= guz + gvz;
    }
    for (const [i, j, k, l, m, kt] of ff.T) U += torsionGrad(P, G, i, j, k, l, m, kt);
    for (const [i, j, s] of ff.NB) {
      const dx = P[3 * i] - P[3 * j], dy = P[3 * i + 1] - P[3 * j + 1], dz = P[3 * i + 2] - P[3 * j + 2], r = Math.hypot(dx, dy, dz) || 1e-6; if (r >= s) continue;
      const d = s - r, g = -2 * KR * d / r; U += KR * d * d;
      G[3 * i] += g * dx; G[3 * i + 1] += g * dy; G[3 * i + 2] += g * dz; G[3 * j] -= g * dx; G[3 * j + 1] -= g * dy; G[3 * j + 2] -= g * dz;
    }
    return U;
  }
  /* minimise with FIRE (E. Bitzek et al., Phys. Rev. Lett. 97, 170201, 2006): a slide downhill that speeds up while it keeps going
     down and stops dead when it starts to climb. steps: how many; maxStep: the most an atom moves in one step (Å); fixed: atom indices
     held where they are (an atom being dragged); st: the state to carry from one call to the next (one call a frame, in the page). */
  function relax(ff, P, steps, maxStep, fixed, st) {
    const n = ff.n, G = new Float64Array(P.length); st = st || {};
    if (!st.v || st.v.length !== P.length) { st.v = new Float64Array(P.length); st.dt = .01; st.a = .1; st.np = 0; }
    const v = st.v, ms = maxStep || .1; let U = 0, gmax = 0;
    for (let s = 0; s < steps; s++) {
      U = ffGrad(ff, P, G); gmax = 0;
      if (fixed) for (const i of fixed) { G[3 * i] = G[3 * i + 1] = G[3 * i + 2] = 0; v[3 * i] = v[3 * i + 1] = v[3 * i + 2] = 0; }
      let pw = 0, vn = 0, fn = 0;
      for (let k = 0; k < P.length; k++) { pw -= G[k] * v[k]; vn += v[k] * v[k]; fn += G[k] * G[k]; }
      for (let i = 0; i < n; i++) { const g = Math.hypot(G[3 * i], G[3 * i + 1], G[3 * i + 2]); if (g > gmax) gmax = g; }
      if (gmax < .05) { v.fill(0); break; }
      vn = Math.sqrt(vn); fn = Math.sqrt(fn) || 1;
      if (pw > 0) { for (let k = 0; k < P.length; k++) v[k] = (1 - st.a) * v[k] - st.a * vn * G[k] / fn; if (++st.np > 5) { st.dt = Math.min(st.dt * 1.1, .03); st.a *= .99; } }
      else { v.fill(0); st.dt *= .5; st.a = .1; st.np = 0; }
      for (let i = 0; i < n; i++) {
        let dx = 0, dy = 0, dz = 0;
        v[3 * i] -= G[3 * i] * st.dt; v[3 * i + 1] -= G[3 * i + 1] * st.dt; v[3 * i + 2] -= G[3 * i + 2] * st.dt;
        dx = v[3 * i] * st.dt; dy = v[3 * i + 1] * st.dt; dz = v[3 * i + 2] * st.dt;
        const d = Math.hypot(dx, dy, dz); if (d > ms) { const k = ms / d; dx *= k; dy *= k; dz *= k; }
        P[3 * i] += dx; P[3 * i + 1] += dy; P[3 * i + 2] += dz;
      }
    }
    return { U, gmax };
  }
  /* the pull between two molecules (atoms in Å, charges q): energy split into its Coulomb and van der Waals parts (kJ/mol), and the
     force on each atom of the second (kJ/mol/Å, into FB) */
  function lj(sa, sb, polarHa, polarHb) {
    if (polarHa || polarHb) return null;
    const a = UFF[sa] || UFF.C, b = UFF[sb] || UFF.C; return [Math.sqrt(a[0] * b[0]), Math.sqrt(a[1] * b[1]) * KCAL];
  }
  function polarH(M) { const nb = graph(M); return M.atoms.map((a, i) => a[0] === 'H' && nb[i].some(e => /^(N|O|F)$/.test(M.atoms[e.j][0]))); }
  function between(A, qa, pha, B, qb, phb, FB) {
    let ec = 0, ev = 0; if (FB) FB.fill(0);
    for (let j = 0; j < B.length; j++) {
      const b = B[j];
      for (let i = 0; i < A.length; i++) {
        const a = A[i], dx = b[1] - a[1], dy = b[2] - a[2], dz = b[3] - a[3], r2 = dx * dx + dy * dy + dz * dz, r = Math.sqrt(r2) || 1e-3;
        const c = COUL * qa[i] * qb[j] / r; ec += c; let f = c / r;   // force along r (positive: pushes apart)
        const p = lj(a[0], b[0], pha[i], phb[j]);
        if (p) { const s6 = Math.pow(p[0] / r, 6), s12 = s6 * s6; ev += p[1] * (s12 - 2 * s6); f += p[1] * 12 * (s12 - s6) / r; }
        if (FB) { FB[3 * j] += f * dx / r; FB[3 * j + 1] += f * dy / r; FB[3 * j + 2] += f * dz / r; }
      }
    }
    return { coulomb: ec, vdw: ev, total: ec + ev };
  }
  /* hydrogen bonds between two molecules: a hydrogen on N, O or F of one, an N, O or F of the other 1.5–2.5 Å from it, the three nearly in line (at least 120°) */
  function hbonds(A, pha, B, phb) {
    const out = [], acc = s => s === 'N' || s === 'O' || s === 'F';
    const scan = (D, ph, X, flip) => {
      const nbD = null;
      for (let h = 0; h < D.length; h++) {
        if (!ph[h]) continue; const H = D[h]; let don = -1, dd = 9;
        for (let k = 0; k < D.length; k++) { if (!acc(D[k][0])) continue; const d = Math.hypot(D[k][1] - H[1], D[k][2] - H[2], D[k][3] - H[3]); if (d < dd) { dd = d; don = k; } }
        if (don < 0 || dd > 1.25) continue;
        for (let a = 0; a < X.length; a++) {
          if (!acc(X[a][0])) continue; const r = Math.hypot(X[a][1] - H[1], X[a][2] - H[2], X[a][3] - H[3]); if (r < 1.5 || r > 2.5) continue;
          const u = [D[don][1] - H[1], D[don][2] - H[2], D[don][3] - H[3]], v = [X[a][1] - H[1], X[a][2] - H[2], X[a][3] - H[3]];
          const cs = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (Math.hypot(...u) * Math.hypot(...v)); if (cs > Math.cos(120 * Math.PI / 180)) continue;
          out.push(flip ? { h, a, hIn: 'B', r } : { h, a, hIn: 'A', r });
        }
      }
    };
    scan(A, pha, B, false); scan(B, phb, A, true);
    return out;
  }
  /* the intermolecular forces a molecule takes part in, from what it is made of (dipole: from the measured value where known, else
     from the partial charges, which only says whether it is clearly polar) */
  function forcesOf(M, q, id) {
    const nb = graph(M), donors = polarH(M).filter(Boolean).length;
    const acceptors = M.atoms.filter(a => /^(N|O|F)$/.test(a[0])).length;
    const meas = id && DIPOLE[id] !== undefined ? DIPOLE[id] : null, dp = q ? dipole(M.atoms, q) : null;
    const polar = meas != null ? meas >= .3 : dp ? dp.D >= .5 : null;
    return { donors, acceptors, dipoleMeasured: meas, dipoleModel: dp, polar, london: true, hbond: donors > 0 && acceptors > 0 };
  }
  /* one step of the second molecule moving as a rigid body under the pull of the first, as if through a thick liquid (its speed in
     proportion to the force: no inertia, so it settles where the forces balance). Moves B in place; returns the energy before the step
     and the net force (kJ/mol/Å). maxStep: Å; maxTurn: radians; gain: how far a step goes for a given force (1 if not given). */
  function rigidStep(A, qa, pha, B, qb, phb, maxStep, maxTurn, gain) {
    gain = gain || 1;
    const FB = new Float64Array(3 * B.length), e = between(A, qa, pha, B, qb, phb, FB);
    let cx = 0, cy = 0, cz = 0; B.forEach(b => { cx += b[1]; cy += b[2]; cz += b[3]; }); cx /= B.length; cy /= B.length; cz /= B.length;
    let fx = 0, fy = 0, fz = 0, tx = 0, ty = 0, tz = 0;
    B.forEach((b, j) => { const f0 = FB[3 * j], f1 = FB[3 * j + 1], f2 = FB[3 * j + 2], rx = b[1] - cx, ry = b[2] - cy, rz = b[3] - cz;
      fx += f0; fy += f1; fz += f2; tx += ry * f2 - rz * f1; ty += rz * f0 - rx * f2; tz += rx * f1 - ry * f0; });
    const F = Math.hypot(fx, fy, fz), T = Math.hypot(tx, ty, tz), s = F > 0 ? Math.min(maxStep, .004 * gain * F) / F : 0, w = T > 0 ? Math.min(maxTurn, .0015 * gain * T) : 0;
    const ax = T ? tx / T : 0, ay = T ? ty / T : 0, az = T ? tz / T : 0, cs = Math.cos(w), sn = Math.sin(w);
    B.forEach(b => {
      let rx = b[1] - cx, ry = b[2] - cy, rz = b[3] - cz;
      if (w) { const d = ax * rx + ay * ry + az * rz, kx = ay * rz - az * ry, ky = az * rx - ax * rz, kz = ax * ry - ay * rx;   // Rodrigues
        rx = rx * cs + kx * sn + ax * d * (1 - cs); ry = ry * cs + ky * sn + ay * d * (1 - cs); rz = rz * cs + kz * sn + az * d * (1 - cs); }
      b[1] = cx + rx + fx * s; b[2] = cy + ry + fy * s; b[3] = cz + rz + fz * s;
    });
    return { e, F: [fx, fy, fz], T: [tx, ty, tz] };
  }
  /* a fragment: the atoms on k's side of the bond j–k (for a twist); null if the bond is in a ring */
  function side(M, j, k) {
    const nb = graph(M), seen = new Set([k]), st = [k];
    while (st.length) { const x = st.pop(); for (const e of nb[x]) { if (x === k && e.j === j) continue; if (e.j === j) return null; if (!seen.has(e.j)) { seen.add(e.j); st.push(e.j); } } }
    return seen;
  }

  return { setElements, valenceFor, bondEnergy, polarity, idealLength, typicalLength, graph, ringBonds, ringSize, components, kekulize, electrons, hybrid, shape, idealAngle,
    gasteiger, dipole, formula, mass, check, fingerprint, makeFF, ffGrad, relax, between, rigidStep, hbonds, polarH, forcesOf, side,
    DIPOLE, UFF, VAL, VE, GROUP, isMetal, EN: () => EN, VDW: () => VDW, MASS: () => MASS };
})();
if (typeof module !== 'undefined') module.exports = CHEM;
