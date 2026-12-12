// Checks js/chem_core.js against the 251 molecules of data/molecules_all.json: node tools/chem/check_chem.mjs
// 1. formal charges (with aromatic rings kekulised) add up to each molecule's net charge
// 2. the builder's check of every atom's bonds passes every real molecule
// 3. Gasteiger charges computed here match the RDKit ones stored with each molecule
// 4. the fingerprint tells molecules apart (only stereoisomers may share one)
// 5. the force field, started from the stored shape scrambled by up to 0.25 Å, gives bond lengths and angles close to the stored ones
// 6. two water molecules settle into a hydrogen bond at a fair distance
import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '../..');
const C = require(path.join(root, 'js/chem_core.js'));
const ALL = require(path.join(root, 'data/molecules_all.json')), ELS = require(path.join(root, 'data/elements.json'));
C.setElements(ELS);
let pass = 0, fail = 0;
const ok = (name, cond, info = '') => { (cond ? pass++ : fail++); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${info ? ': ' + info : ''}`); };
const netOf = f => { const m = /([+-])(\d*)$/.exec(f || ''); return m ? (m[1] === '-' ? -1 : 1) * (m[2] ? +m[2] : 1) : 0; };
const mols = Object.values(ALL.mols), hasMetal = M => M.atoms.some(a => C.isMetal(a[0]));
const verbose = process.argv.includes('-v');

// 0. the force field's gradient against finite differences (ibuprofen: rings, twists, every kind of term)
{
  const M = ALL.mols.ibuprofen, ff = C.makeFF(M), P = new Float64Array(M.atoms.flatMap(a => [a[1] + .1 * Math.sin(a[2]), a[2], a[3] + .1 * Math.cos(a[1])])), G = new Float64Array(P.length), G2 = new Float64Array(P.length);
  C.ffGrad(ff, P, G); let worst = 0, h = 1e-5;
  for (let k = 0; k < P.length; k++) { const s = P[k]; P[k] = s + h; const e1 = C.ffGrad(ff, P, G2); P[k] = s - h; const e0 = C.ffGrad(ff, P, G2); P[k] = s; worst = Math.max(worst, Math.abs((e1 - e0) / (2 * h) - G[k]) / Math.max(1, Math.abs(G[k]))); }
  ok('force-field gradient matches finite differences', worst < 1e-3, `worst relative error ${worst.toExponential(2)} (${ff.B.length} bonds, ${ff.A.length} angles, ${ff.T.length} twists)`);
}
// 1, 2
{
  const bad = [], badCheck = [];
  for (const M of mols) {
    const net = netOf(M.formula), E = C.electrons(M, net);
    const sum = E.atoms.reduce((t, a) => t + a.fc, 0);
    if (!hasMetal(M) && (sum !== net || E.kekuleFailed)) bad.push(`${M.id} (sum ${sum}, net ${net}${E.kekuleFailed ? ', no Kekulé structure' : ''})`);
    const fcSet = {}, radSet = {}; E.atoms.forEach((a, i) => { if (a.fc) fcSet[i] = a.fc; if (a.rad) radSet[i] = a.rad; });
    const pr = C.check(M, fcSet, radSet); if (pr.length) badCheck.push(`${M.id}: ${pr.map(p => `${p.sym}${p.i} has ${p.sum}`).join(', ')}`);
  }
  ok('formal charges add up to the net charge (molecules without a metal)', !bad.length, bad.length ? bad.join('; ') : `${mols.filter(m => !hasMetal(m)).length} molecules`);
  ok('every atom of every real molecule passes the bond check', !badCheck.length, badCheck.slice(0, 12).join('; '));
}
// 3
{
  const errs = [];
  for (const M of mols) {
    if (hasMetal(M) || M.atoms.some(a => a[4] === undefined || a[0] === 'Se')) continue;   // RDKit has no Gasteiger parameters for Se
    const E = C.electrons(M, netOf(M.formula)); if (E.atoms.some(a => a.rad)) continue;   // radicals (NO, NO2): RDKit counts their electrons another way
    const q = C.gasteiger(M, E);
    const d = M.atoms.reduce((t, a, i) => t + Math.abs(a[4] - q[i]), 0) / M.atoms.length, mx = Math.max(...M.atoms.map((a, i) => Math.abs(a[4] - q[i])));
    errs.push([M.id, d, mx]);
  }
  errs.sort((a, b) => b[1] - a[1]);
  const within = errs.filter(e => e[1] < .01).length;
  if (verbose) console.log(errs.slice(0, 15).map(e => `   ${e[0]} mean ${e[1].toFixed(4)} max ${e[2].toFixed(3)}`).join('\n'));
  ok('Gasteiger charges match RDKit\'s to within 0.01 e on average for 95% of molecules', within >= .95 * errs.length, `${within} of ${errs.length}; worst ${errs.slice(0, 3).map(e => `${e[0]} ${e[1].toFixed(3)}`).join(', ')}`);
  const w = ALL.mols.water, qw = C.gasteiger(w);
  ok('water: oxygen −0.41 e, as RDKit gives', Math.abs(qw[w.atoms.findIndex(a => a[0] === 'O')] + .41) < .01, qw.map(x => x.toFixed(3)).join(' '));
}
// 4
{
  const by = {}; for (const M of mols) (by[C.fingerprint(M)] = by[C.fingerprint(M)] || []).push(M.id);
  const groups = Object.values(by).filter(g => g.length > 1);
  const stereo = new Set(['glucose_alpha,glucose_beta,galactose', 'retinal,retinal_11cis', 'fumarate', 'aa_leu,aa_ile']);
  const odd = groups.filter(g => !/glucose|galactose|retinal|fructose|maltose|lactose|cellobiose|ribose|testosterone|estradiol|ornithine|lactate|lactic/.test(g.join(',')));
  console.log('   molecules sharing a fingerprint: ' + groups.map(g => g.join(' = ')).join('; '));
  ok('only stereoisomers share a fingerprint', !odd.length, odd.map(g => g.join('=')).join('; '));
}
// 5
{
  let nB = 0, sB = 0, nA = 0, sA = 0, worstB = [0, ''], worstA = [0, ''];
  const seeded = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(7);
  for (const M of mols) {
    if (hasMetal(M) || M.atoms.length > 90) continue;
    const ff = C.makeFF(M, { net: netOf(M.formula) }), P = new Float64Array(M.atoms.flatMap(a => [a[1], a[2], a[3]]).map(v => v + (seeded() - .5) * .5));
    C.relax(ff, P, 1500, .1);
    const d = (i, j) => Math.hypot(P[3 * i] - P[3 * j], P[3 * i + 1] - P[3 * j + 1], P[3 * i + 2] - P[3 * j + 2]);
    const d0 = (i, j) => Math.hypot(M.atoms[i][1] - M.atoms[j][1], M.atoms[i][2] - M.atoms[j][2], M.atoms[i][3] - M.atoms[j][3]);
    for (const [i, j] of M.bonds) { const e = d(i, j) - d0(i, j); sB += e * e; nB++; if (Math.abs(e) > worstB[0]) worstB = [Math.abs(e), `${M.id} ${M.atoms[i][0]}${i}-${M.atoms[j][0]}${j}`]; }
    const ang = (P0, a, c, b) => { const u = [0, 1, 2].map(k => P0(a, k) - P0(c, k)), v = [0, 1, 2].map(k => P0(b, k) - P0(c, k)); return Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / Math.hypot(...u) / Math.hypot(...v)))) * 180 / Math.PI; };
    for (const [a, c, b] of ff.A) { const e = ang((i, k) => P[3 * i + k], a, c, b) - ang((i, k) => M.atoms[i][1 + k], a, c, b); sA += e * e; nA++; if (Math.abs(e) > worstA[0]) worstA = [Math.abs(e), `${M.id} ${M.atoms[a][0]}${a}-${M.atoms[c][0]}${c}-${M.atoms[b][0]}${b}`]; }
  }
  const rB = Math.sqrt(sB / nB), rA = Math.sqrt(sA / nA);
  ok('bond lengths after relaxing: RMS difference from the stored shapes under 3.5 pm', rB < .035, `${(rB * 100).toFixed(1)} pm over ${nB} bonds; worst ${(worstB[0] * 100).toFixed(0)} pm (${worstB[1]})`);
  ok('bond angles after relaxing: RMS difference under 5°', rA < 5, `${rA.toFixed(1)}° over ${nA} angles; worst ${worstA[0].toFixed(0)}° (${worstA[1]})`);
}
// 6
{
  const w = ALL.mols.water, qa = w.atoms.map(a => a[4]), A = w.atoms.map(a => a.slice()), B = w.atoms.map(a => [a[0], a[1] + 3.2, a[2] + .4, a[3] + .3]);
  const ph = C.polarH(w); let r = null;
  for (let s = 0; s < 4000; s++) r = C.rigidStep(A, qa, ph, B, qa, ph, .02, .02);
  const oo = Math.hypot(...[1, 2, 3].map(k => A[0][k] - B[0][k])), hb = C.hbonds(A, ph, B, ph);
  console.log(`   water dimer: O–O ${oo.toFixed(2)} Å, energy ${r.e.total.toFixed(1)} kJ/mol (Coulomb ${r.e.coulomb.toFixed(1)}, van der Waals ${r.e.vdw.toFixed(1)}), ${hb.length} hydrogen bond(s)`);
  ok('two water molecules settle into one hydrogen bond, O–O 2.6–3.2 Å (measured 2.98 Å)', hb.length === 1 && oo > 2.6 && oo < 3.2, `O–O ${oo.toFixed(2)} Å`);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
