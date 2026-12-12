'use strict';
/* ================= CHEMISTRY AT THE MOLECULE SCALE (MOLX) =================
   Every molecule scene (FT.mol, js/world_matter.js) gets three ways to look at it, chosen in the control row:

   Explore  the molecule as before, with fuller cards: a click on an atom says what it is joined to, its lone pairs, the shape round it
            and the bond angles measured in the model (drawn as arcs), its partial and formal charge; a click on a bond says how polar
            it is (an arrow from its δ+ end to its δ− end), how much energy it takes to break, how long it is against the tables, and
            whether it can turn.
   Forces   atoms coloured by partial charge, the molecule's dipole, and a second molecule beside it (another of the same, or water)
            that moves under the pull of the first: it can be dragged, and it settles where the forces balance, with hydrogen bonds
            drawn as they form and the energy read out in its Coulomb and van der Waals parts.
   Build    the molecule becomes editable: attach atoms, change elements, bond orders and charges, join atoms into rings, twist
            bonds, drag atoms. Hydrogens fill empty bonds by themselves (unless switched off). The shape comes from a small force field
            and settles as you watch; the panel gives the formula and molar mass, says which atom has too many or too few bonds, and
            recognises any of the 250 molecules in the explorer (or says it is an isomer of one).

   The chemistry itself (no drawing) is in js/chem_core.js (CHEM), which tools/chem/check_chem.mjs checks against every molecule in
   data/molecules_all.json. This file draws, picks and explains. Hooks: FT.mol calls MOLX.built(F, o, {holder, style}) at the end of
   its build, and MOLX.loaded(F, {...}) whenever its molecule (re)loads. */
const MOLX = (() => {
  if (typeof CHEM === 'undefined' || typeof THREE === 'undefined') return undefined;
  const PALETTE = ['H', 'C', 'N', 'O', 'F', 'P', 'S', 'Cl', 'Br', 'I', 'B', 'Si'];
  const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
  const nm = s => ((ELJ[s] || {}).name || s).toLowerCase(), Nm = s => (ELJ[s] || {}).name || s;
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const minus = x => (x < 0 ? '−' : '') + Math.abs(x);
  const fmtQ = q => (q < -.005 ? '−' : q > .005 ? '+' : '') + Math.abs(q).toFixed(2) + ' e';
  const plural = (n, w, ws) => `${NUM[n] || n} ${n === 1 ? w : ws || w + 's'}`;
  const ORDER_WORD = o => o >= 2.5 ? 'triple' : o >= 1.95 ? 'double' : o > 1.05 ? 'delocalised' : 'single';
  const BOND_SYM = o => o >= 2.5 ? '≡' : o >= 1.95 ? '=' : o > 1.05 ? '⋯' : '–';
  let elDone = false;
  const ensureEl = () => { if (elDone) return; const L = Object.values(ELJ); if (L.length) { CHEM.setElements(L); elDone = true; } };

  /* ---------- a molecule and what follows from it (cached until it changes) ---------- */
  class Mol {
    constructor(atoms, bonds, o = {}) {
      this.atoms = atoms; this.bonds = bonds; this.fc = o.fc || atoms.map(() => 0); this.id = o.id || null; this.name = o.name || null;
      this.qSrc = o.qSrc || null; this.net = o.net; this.ver = 0; this._v = -1; this._d = null;
    }
    touch() { this.ver++; this.qSrc = null; this.net = undefined; }   // an edit: the charges are recomputed here, the net charge is the sum of the atoms' own
    get d() {
      if (this._v === this.ver) return this._d; ensureEl();
      const M = { atoms: this.atoms, bonds: this.bonds }, net = this.net !== undefined ? this.net : this.fc.reduce((a, b) => a + b, 0);
      const E = CHEM.electrons(M, net), q = this.qSrc || CHEM.gasteiger(M, E), fcSet = {};
      this.fc.forEach((v, i) => { if (v) fcSet[i] = v; });
      this._d = { M, E, q, net, probs: CHEM.check(M, fcSet), comp: CHEM.components(M, E.nb), rings: CHEM.ringBonds(M, E.nb), f: CHEM.formula(M, net), mass: CHEM.mass(M), fp: CHEM.fingerprint(M), ff: null };
      this._v = this.ver; return this._d;
    }
    ff() { const d = this.d; if (!d.ff) d.ff = CHEM.makeFF(d.M, { net: d.net }); return d.ff; }
    copy() { return new Mol(this.atoms.map(a => a.slice()), this.bonds.map(b => b.slice()), { fc: this.fc.slice(), id: this.id, name: this.name, qSrc: this.qSrc && this.qSrc.slice(), net: this.net }); }
  }
  const formulaText = d => molFormula(d.f.key).text;

  /* the 250 molecules, for recognising a built one */
  let LIB = null;
  function lib() {
    if (LIB) return LIB;
    LIB = { ready: false, byFp: {}, byF: {}, name: {} };
    getJSON('data/molecules_all.json').then(ALL => {
      ensureEl();
      for (const id in ALL.mols) {
        const M = ALL.mols[id], net = molFormula(M.formula).charge; if (CHEM.components(M).count > 1) continue;
        (LIB.byFp[CHEM.fingerprint(M)] = LIB.byFp[CHEM.fingerprint(M)] || []).push(id);
        (LIB.byF[CHEM.formula(M, net).key] = LIB.byF[CHEM.formula(M, net).key] || []).push(id); LIB.name[id] = M.name;
      }
      LIB.ready = true; const F = cam.A; if (F && F.chem && F.chem.mode === 'build') refreshBuild(F);
    }).catch(() => { });
    return LIB;
  }

  /* ---------- drawing a molecule that can change: one instanced mesh of balls, one of sticks ---------- */
  const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _up = new V3(0, 1, 0), _c = new THREE.Color();
  const Q_NEG = new THREE.Color(0xc4473a), Q_POS = new THREE.Color(0x3d6cc4), Q_MID = new THREE.Color(0xeeeeea);
  function chargeColor(q, out) { const t = Math.min(1, Math.abs(q) / .45); return out.copy(Q_MID).lerp(q < 0 ? Q_NEG : Q_POS, t); }
  class LiveView {
    constructor(F, parent, mol, role) {
      this.F = F; this.mol = mol; this.role = role; this.g = new THREE.Group(); parent.add(this.g); this.color = 'cpk'; this.dirty = true; this.meshes = [];
      this.style = 'bs'; this.build();
    }
    pos(i, out) { const a = this.mol.atoms[i]; return (out || new V3()).set(a[1], a[2], a[3]); }
    rad(s) { return this.style === 'sf' ? elVdw(s) : elVdw(s) * .26; }
    mat() { const m = MD.on ? MD.atomMat(0xffffff, 'plastic') : new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .4, metalness: 0 }); m.userData.noHL = true; return m; }
    dispose() { const F = this.F; this.meshes.forEach(m => { m.geometry.dispose(); const k = F.pickables.indexOf(m); if (k >= 0) F.pickables.splice(k, 1); this.g.remove(m); }); this.meshes = []; }
    remove() { this.dispose(); if (this.g.parent) this.g.parent.remove(this.g); }
    build() {
      this.dispose(); const F = this.F, mol = this.mol, n = mol.atoms.length, view = this;
      const big = n > 150, sg = new THREE.SphereGeometry(1, big ? 16 : 28, big ? 12 : 20);
      const am = new THREE.InstancedMesh(sg, this.mat(), Math.max(1, n)); am.count = n;
      am.userData = {
        id: 'atom', priority: 3, madeOf: 'atom', chemView: view,
        infoFn: h => atomCard(F, view, h.hit.instanceId), tipFn: h => atomTip(view, h.hit.instanceId),
        extent: h => ({ p: view.pos(h.hit.instanceId).applyMatrix4(view.g.matrixWorld).add(h.frame.C), r: null }),
        center: h => view.pos(h.hit.instanceId).applyMatrix4(view.g.matrixWorld).add(h.frame.C), radius: h => view.rad(mol.atoms[h.hit.instanceId][0]),
        atomAt: k => mol.atoms[k], atomIx: k => k, onPick: h => picked(F, h),
      };
      am.frustumCulled = false; this.atomMesh = am; this.g.add(am); F.pickables.push(am); this.meshes.push(am);
      this.plan = mol.bonds.map(([i, j, o]) => o >= 2.5 ? [[-.22, .065], [0, .065], [.22, .065]] : o >= 1.95 ? [[-.13, .07], [.13, .07]] : o > 1.05 ? [[-.07, .09], [.2, .04]] : [[0, .11]]);
      const total = this.plan.reduce((s, p) => s + p.length * 2, 0), cg = new THREE.CylinderGeometry(1, 1, 1, 12, 1); cg.translate(0, .5, 0);
      const bm = new THREE.InstancedMesh(cg, this.mat(), Math.max(1, total)); bm.count = total;
      this.bondOf = []; this.plan.forEach((p, bi) => { for (let k = 0; k < p.length * 2; k++) this.bondOf.push(bi); });
      bm.userData = { id: 'bond', priority: 1, chemView: view, infoFn: h => bondCard(F, view, view.bondOf[h.hit.instanceId] || 0), tipFn: h => bondTip(view, view.bondOf[h.hit.instanceId] || 0), onPick: h => picked(F, h), bondIx: k => view.bondOf[k] || 0 };
      bm.frustumCulled = false; this.bondMesh = bm; this.g.add(bm); F.pickables.push(bm); this.meshes.push(bm);
      this.stubMesh = this.ghostMesh = null;
      if (this.role === 'live') {
        this.slotMem = this.slotMem || new Map(); this.slots = openSlots(mol, this.slotMem); const ns = Math.max(1, this.slots.length);
        const tip = h => { const sl = view.slots[h.hit.instanceId], ch = F.chem; return sl ? `Open bond on ${nm(mol.atoms[sl.i][0])}: click to add ${nm(ch.pen || 'C')} here` : ''; };
        const ud = () => ({ id: 'openbond', priority: 5, chemView: view, tipFn: tip, noZoom: true });
        const sg2 = new THREE.CylinderGeometry(1, 1, 1, 8, 1); sg2.translate(0, .5, 0);
        const smat = new THREE.MeshBasicMaterial({ color: 0xdfe6ee, transparent: true, opacity: .7 }); smat.userData.noHL = true;
        const sm = new THREE.InstancedMesh(sg2, smat, ns); sm.userData = ud(); sm.frustumCulled = false;
        const gmat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .6, emissive: 0x3a4652, transparent: true, opacity: .55, depthWrite: false }); gmat.userData.noHL = true;
        const gm = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 18, 12), gmat, ns); gm.userData = ud(); gm.frustumCulled = false;
        for (let k = 0; k < ns; k++) gm.setColorAt(k, elColor('C'));   // the colour attribute must exist before the first draw
        sm.count = gm.count = 0; this.stubMesh = sm; this.ghostMesh = gm;
        [sm, gm].forEach(m => { this.g.add(m); F.pickables.push(m); this.meshes.push(m); });
      }
      this.g.visible = true; this.dirty = true; this.sync();
    }
    sync() {
      if (!this.dirty) return; this.dirty = false;
      const mol = this.mol, A = mol.atoms, am = this.atomMesh, q = this.color === 'charge' ? mol.d.q : null;
      A.forEach((a, i) => { const r = this.rad(a[0]); _m4.makeScale(r, r, r).setPosition(a[1], a[2], a[3]); am.setMatrixAt(i, _m4); am.setColorAt(i, q ? chargeColor(q[i], _c) : elColor(a[0])); });
      am.instanceMatrix.needsUpdate = true; if (am.instanceColor) am.instanceColor.needsUpdate = true;
      if (this.stubMesh) this.syncSlots();
      const bm = this.bondMesh; if (this.style === 'sf') { bm.visible = false; return; } bm.visible = true;
      const nb = A.map(() => []); mol.bonds.forEach(([i, j]) => { nb[i].push(j); nb[j].push(i); });
      let k = 0; const a = new V3(), b = new V3(), dir = new V3(), mid = new V3(), v = new V3(), pp = new V3(), d = new V3();
      mol.bonds.forEach(([i, j], bi) => {
        this.pos(i, a); this.pos(j, b); dir.copy(b).sub(a).normalize(); mid.copy(a).lerp(b, .5);
        let perp = null;
        for (const [c0, L] of [[a, nb[i]], [b, nb[j]]]) { for (const x of L) { if (x === i || x === j) continue; this.pos(x, v).sub(c0); v.addScaledVector(dir, -v.dot(dir)); if (v.length() > .2) { perp = v.clone().normalize(); break; } } if (perp) break; }
        if (!perp) { perp = new V3(0, 0, 1).cross(dir); if (perp.length() < .1) perp = new V3(1, 0, 0).cross(dir); perp.normalize(); }
        this.plan[bi].forEach(([off, rad]) => {
          [[a, A[i][0]], [b, A[j][0]]].forEach(([p, s]) => { pp.copy(p).addScaledVector(perp, off); d.copy(mid).addScaledVector(perp, off).sub(pp); const L = d.length(); _q.setFromUnitVectors(_up, d.normalize()); _m4.compose(pp, _q, new V3(rad, L, rad)); bm.setMatrixAt(k, _m4); bm.setColorAt(k, elColor(s)); k++; });
        });
      });
      bm.instanceMatrix.needsUpdate = true; if (bm.instanceColor) bm.instanceColor.needsUpdate = true;
    }
  }
  /* the open bonds while building: a short stub from the atom and a pale ball, in the colour of the element a click would add, where it would go */
  LiveView.prototype.syncSlots = function () {
    const ch = this.F.chem, sm = this.stubMesh, gm = this.ghostMesh, show = !!ch && ch.mode === 'build' && ch.live === this;
    if (!show) { sm.count = gm.count = 0; sm.visible = gm.visible = false; return; }
    const sl = openSlots(this.mol, this.slotMem); if (sl.length > sm.instanceMatrix.count) { this.build(); return; }
    this.slots = sl; sm.count = gm.count = sl.length; sm.visible = gm.visible = sl.length > 0;
    const pen = ch.pen || 'C', sf = this.style === 'sf', col = elColor(pen).clone().lerp(new THREE.Color(0xffffff), .7), P = new V3(), E = new V3();
    sl.forEach((s, k) => {
      const a = this.mol.atoms[s.i], ra = this.rad(a[0]), rg = sf ? .3 : Math.max(.16, this.rad(pen) * .7);
      const L = sf ? ra + .5 : Math.max(CHEM.idealLength(a[0], pen, 1) * .95, ra + rg + .2);
      P.set(a[1], a[2], a[3]); _q.setFromUnitVectors(_up, s.dir); _m4.compose(P, _q, E.set(.045, Math.max(.05, L - rg), .045)); sm.setMatrixAt(k, _m4);
      _m4.makeScale(rg, rg, rg).setPosition(P.x + s.dir.x * L, P.y + s.dir.y * L, P.z + s.dir.z * L); gm.setMatrixAt(k, _m4); gm.setColorAt(k, col);
    });
    sm.instanceMatrix.needsUpdate = true; gm.instanceMatrix.needsUpdate = true; if (gm.instanceColor) gm.instanceColor.needsUpdate = true;
  };
  /* the molecule as Explore draws it (js/world_matter.js atomSet), seen through the same interface as a LiveView */
  const srcView = (F, ch) => ({ F, mol: ch.src, role: 'src', pos: (i, out) => { const a = ch.src.atoms[i]; return (out || new V3()).set(a[1], a[2], a[3]); } });

  /* ---------- cards ---------- */
  function bondsOf(view, i) { return view.mol.d.E.nb[i].map(e => ({ j: e.j, o: view.mol.bonds[e.k][2], k: e.k })); }
  function angleAt(view, a, c, b) { const C = view.pos(c), u = view.pos(a).sub(C), v = view.pos(b).sub(C); return u.angleTo(v) * 180 / Math.PI; }
  const DOMAINS = { 2: 'point in opposite directions', 3: 'spread out to the corners of a triangle', 4: 'point to the corners of a tetrahedron', 5: 'point to the corners of a double pyramid (a trigonal bipyramid)', 6: 'point to the corners of an octahedron' };
  function atomTip(view, i) {
    const d = view.mol.d, a = view.mol.atoms[i], ea = d.E.atoms[i];
    return `${Nm(a[0])} atom · ${plural(d.E.nb[i].length, 'bond')}${ea.lp ? `, ${plural(ea.lp, 'lone pair')}` : ''}`;
  }
  function atomCard(F, view, i) {
    const mol = view.mol, d = mol.d, a = mol.atoms[i], s = a[0], e = ELJ[s] || {}, ea = d.E.atoms[i], sh = CHEM.shape(d.E, i), ch = F.chem;
    const B = bondsOf(view, i), q = d.q[i], P = [], facts = [];
    const who = view.role === 'nbr' ? 'the neighbouring molecule' : mol.name || (view.role === 'live' && mol.ver ? 'your molecule' : 'this molecule');
    if (B.length) {
      const groups = {}; B.forEach(b => { const k = `${nm(mol.atoms[b.j][0])}|${ORDER_WORD(b.o)}`; groups[k] = (groups[k] || 0) + 1; });
      P.push(`Joined to ${Object.entries(groups).map(([k, n]) => { const [el, w] = k.split('|'); return `${n > 1 ? NUM[n] + ' ' : ''}${el}${n > 1 ? (el.endsWith('s') ? '' : ' atoms') : ''} by ${n > 1 ? w + ' bonds' : 'a ' + w + ' bond'}`; }).join(', ')}.`);
    } else P.push('Not joined to any other atom.');
    if (ea.metal) P.push(`A metal atom: the bonds drawn to it are the pull between its positive charge and the lone pairs of the atoms round it (coordinate bonds), not shared pairs of the ordinary kind.`);
    else if (sh.domains >= 2) {
      const lpOut = sh.hyb === 'sp2c' ? Math.max(0, ea.lp - 1) : ea.lp;
      let t = `Its ${plural(sh.bonded, 'bond')}${lpOut ? ` and ${plural(lpOut, 'lone pair')} (${lpOut === 1 ? 'a pair' : 'pairs'} of electrons it does not share)` : ''} push each other as far apart as they can, so they ${DOMAINS[sh.domains] || 'spread out round it'}`;
      t += sh.name ? (lpOut ? `; the atoms alone make a <b>${sh.name}</b> shape.` : `: a <b>${sh.name}</b> shape.`) : '.';
      if (sh.hyb === 'sp2c') t += ` One more lone pair is shared with the double bond next to it, so its bonds lie flat, as round a carbon with a double bond.`;
      P.push(t);
      const L = []; for (let x = 0; x < B.length; x++) for (let y = x + 1; y < B.length; y++) L.push([B[x].j, B[y].j]);
      if (L.length && L.length <= 15) {
        const ang = L.map(([p, r]) => `${mol.atoms[p][0]}–${s}–${mol.atoms[r][0]} ${angleAt(view, p, i, r).toFixed(1)}°`);
        const ideal = sh.ideal && sh.domains <= 4 ? ` The ideal for this shape is ${sh.ideal === 109.5 ? '109.5°' : sh.ideal + '°'}${lpOut && sh.domains === 4 ? ' (lone pairs take more room than bonds, so the bonds close up a little: 107° in ammonia, 104.5° in water)' : ''}.` : '';
        P.push(`Bond angles in this model (drawn as arcs): ${ang.slice(0, 6).join(', ')}${ang.length > 6 ? ' …' : ''}.${ideal}`);
      }
    } else if (ea.lp && !B.length) P.push(`It keeps ${plural(ea.lp, 'pair')} of electrons to itself.`);
    if (!ea.metal) {
      let t = `Partial charge ${fmtQ(q)}: `;
      if (q < -.1) t += `it pulls the shared electrons toward itself (electronegativity ${e.electronegativity}${B.length ? `, against ${[...new Set(B.map(b => `${(ELJ[mol.atoms[b.j][0]] || {}).electronegativity} for ${nm(mol.atoms[b.j][0])}`))].join(', ')}` : ''}), so this end of the molecule is slightly negative (δ−).`;
      else if (q > .1) t += `its neighbours pull the shared electrons away from it, so it is slightly positive (δ+).`;
      else t += `about neutral: it shares its electrons nearly evenly.`;
      P.push(t);
    }
    if (ea.fc) P.push(`Formal charge ${ea.fc > 0 ? '+' : '−'}${Math.abs(ea.fc)}: with ${plural(ea.sum, 'bond')} instead of its usual ${CHEM.VAL[s] ? CHEM.VAL[s][0] : '?'}, it has ${ea.fc > 0 ? 'given' : 'taken'} ${plural(Math.abs(ea.fc), 'electron')} in the bookkeeping of a Lewis structure.${ea.fc < 0 && s === 'O' ? ' Here the charge is spread over the oxygens that share it (resonance).' : ''}`);
    if (ea.rad) P.push(`${cap(plural(ea.rad, 'unpaired electron'))}: a radical, which reacts readily.`);
    facts.push(['Element', `${e.name || s} (${s}), atomic number ${e.Z || '—'}`]);
    if (!ea.metal) {
      facts.push(['Bonds', `${B.length}${B.some(b => b.o > 1.05) ? ` (${ea.sum} counting a double bond as two)` : ''}`], ['Lone pairs', String(ea.lp)]);
      if (sh.name) facts.push(['Shape round it', sh.name]);
      const hy = CHEM.hybrid(d.E, i); if (hy && B.length > 1) facts.push(['Hybridisation (a description)', hy === 'sp3' ? 'sp³' : hy === 'sp' ? 'sp' : 'sp²']);
      facts.push(['Partial charge', `${fmtQ(q)} (${mol.qSrc ? 'Gasteiger, from RDKit' : 'Gasteiger, worked out here'})`]);
      if (ea.fc) facts.push(['Formal charge', (ea.fc > 0 ? '+' : '−') + Math.abs(ea.fc)]);
    }
    if (e.electronegativity) facts.push(['Electronegativity (Pauling)', e.electronegativity]);
    if (e.radius_covalent_pm) facts.push(['Covalent radius', `${e.radius_covalent_pm} pm`]);
    let body = P.map(t => `<p>${t}</p>`).join('');
    if (e.summary) body += `<p class="mini">${e.summary} Part of ${who}. Double-click the atom to go inside it.</p>`;
    let pre = '';
    if (ch && ch.mode === 'build' && view.role === 'live') pre = buildAtomActions(F, i);
    else if (ch && view.role === 'src') pre = `<div class="chemAct"><button class="act" data-chem="mode" data-v="build" data-i="${i}">Edit this molecule</button></div>`;
    return { title: `${e.name || s} atom (${s})`, tag: `Atom in ${who === 'this molecule' ? 'the molecule' : who}${ea.fc ? ` · formal charge ${ea.fc > 0 ? '+' : '−'}${Math.abs(ea.fc)}` : ''}`, body: pre + body, facts };
  }
  function bondTip(view, k) { const [i, j, o] = view.mol.bonds[k], A = view.mol.atoms; return `${cap(ORDER_WORD(o))} bond ${A[i][0]}${BOND_SYM(o)}${A[j][0]}`; }
  const BOND_TXT = {
    single: 'One shared pair of electrons (2 electrons) holds these two atoms together.',
    double: 'Two shared pairs of electrons (4 electrons): shorter and stronger than a single bond.',
    triple: 'Three shared pairs of electrons (6 electrons): the shortest and strongest of the three kinds, as in nitrogen gas, N₂.',
    delocalised: 'Between single and double: the electrons are shared over several atoms (as in benzene), so every such bond is the same. It is drawn as a thick stick plus a thin one.',
  };
  function bondCard(F, view, k) {
    const mol = view.mol, d = mol.d, [i, j, o] = mol.bonds[k], A = mol.atoms, sa = A[i][0], sb = A[j][0], ch = F.chem, w = ORDER_WORD(o);
    const L = view.pos(i).distanceTo(view.pos(j)), P = [`<p>${BOND_TXT[w]}</p>`], facts = [['Atoms', `${nm(sa)} and ${nm(sb)}`], ['Length in this model', `${Math.round(L * 100)} pm (${L.toFixed(2)} Å)`]];
    const typ = CHEM.typicalLength(sa, sb, o), rad = CHEM.idealLength(sa, sb, o);
    if (typ) facts.push(['Typical length', `${Math.round(typ * 100)} pm (measured in many molecules)`]);
    else if (rad) facts.push(['Sum of covalent radii', `${Math.round(rad * 100)} pm (an estimate)`]);
    const pol = CHEM.polarity(sa, sb);
    if (pol && sa !== sb) {
      const neg = pol.neg === 0 ? sa : sb, pos = pol.neg === 0 ? sb : sa, en = s => (ELJ[s] || {}).electronegativity;
      P.push(`<p>${pol.kind === 'nonpolar covalent' ? `The two atoms pull on the shared electrons almost equally (electronegativity ${en(sa)} and ${en(sb)}, a difference of ${pol.d.toFixed(2)}): a <b>nonpolar</b> bond.` : `${Nm(neg)} pulls harder on the shared electrons (electronegativity ${en(neg)} against ${en(pos)}), so its end is slightly negative (δ−) and the ${nm(pos)} end slightly positive (δ+): a <b>${pol.kind}</b> bond. The arrow points the way the electrons are pulled.`}</p>`);
      facts.push(['Electronegativity difference', `${pol.d.toFixed(2)} (${pol.kind})`]);
    } else if (pol) P.push(`<p>Two atoms of the same element share the electrons equally: a <b>nonpolar</b> bond.</p>`);
    const be = CHEM.bondEnergy(sa, sb, o);
    if (be) { P.push(`<p>Breaking it takes about <b>${be} kJ</b> for a mole of such bonds: an average over many molecules (the exact value depends on the neighbours).</p>`); facts.push(['Average bond energy', `${be} kJ/mol`]); }
    const hy = x => CHEM.hybrid(d.E, x), conj = (hy(i) === 'sp2c' && d.E.atoms[j].pi) || (hy(j) === 'sp2c' && d.E.atoms[i].pi);
    const rot = o === 1.5 ? 'It cannot turn: it is part of a ring whose electrons are shared all the way round (aromatic).'
      : o >= 1.95 ? 'It cannot turn: twisting it would break the side-by-side overlap that makes the second shared pair (the π bond).'
      : d.rings[k] ? 'It is part of a ring, so it cannot turn all the way round.'
      : conj ? 'It turns only with difficulty: a lone pair at one end is shared with the double bond at the other, which gives it some of a double bond’s stiffness (as in the peptide bonds of a protein).'
      : d.E.nb[i].length > 1 && d.E.nb[j].length > 1 ? 'It can turn: the groups at its two ends twist past each other, and the staggered arrangement is the one they settle in.' : '';
    if (rot) P.push(`<p>${rot}</p>`);
    facts.push(['Bond order', o === 1.5 ? '1.5 (aromatic)' : String(o)]);
    let pre = '';
    if (ch && ch.mode === 'build' && view.role === 'live') pre = buildBondActions(F, k, !!(rot && /It can turn/.test(rot)));
    return { title: `${cap(w)} bond, ${sa}${BOND_SYM(o)}${sb}`, tag: `Chemical bond · ${nm(sa)}–${nm(sb)}`, body: pre + P.join(''), facts };
  }
  /* the molecule's card: the forces between molecules like it */
  function forcesHtml(mol, id) {
    const d = mol.d, fo = CHEM.forcesOf(d.M, d.q, id), P = [];
    const dip = fo.dipoleMeasured != null ? `${fo.dipoleMeasured.toFixed(2)} D measured` : fo.dipoleModel ? `about ${fo.dipoleModel.D.toFixed(1)} D from the model’s charges (a rough estimate)` : null;
    P.push(`<b>London (dispersion) forces:</b> yes, as between all molecules: a brief lopsidedness in one electron cloud pulls on the next. They grow with the size of the molecule (${d.M.atoms.length} atoms here).`);
    if (d.net) P.push(`<b>Charge:</b> it is an ion (net charge ${d.net > 0 ? '+' : '−'}${Math.abs(d.net)}), so it pulls hard on other charges and on the ends of polar molecules such as water.`);
    else if (fo.polar === true) P.push(`<b>Dipole–dipole forces:</b> yes. It is polar (dipole ${dip}): one side slightly negative, the other slightly positive, and neighbours line up end to end.`);
    else if (fo.polar === false) P.push(`<b>Dipole–dipole forces:</b> hardly any. Its dipole is ${dip}${fo.dipoleMeasured === 0 ? ': its polar bonds, if any, cancel by symmetry' : ''}.`);
    if (fo.hbond) P.push(`<b>Hydrogen bonds:</b> yes. It has ${plural(fo.donors, 'hydrogen')} on N, O or F to give and ${plural(fo.acceptors, 'N, O or F atom')} to take a hydrogen bond.`);
    else if (fo.acceptors) P.push(`<b>Hydrogen bonds:</b> it can take them from water (it has ${plural(fo.acceptors, 'N, O or F atom')}) but has no hydrogen on N, O or F to give.`);
    else P.push(`<b>Hydrogen bonds:</b> none: no hydrogen on N, O or F, and no N, O or F to take one.`);
    return { html: `<div class="chemForces"><div class="rh">Forces between molecules like this</div>${P.map(t => `<p>${t}</p>`).join('')}<p class="mini">Choose <b>Forces</b> at the top of the scene to watch two of them pull on each other.</p></div>`, dip };
  }

  /* ---------- annotations: bond angles, a bond's polarity, the dipole, hydrogen bonds, the net pull ---------- */
  const annMat = () => new THREE.MeshBasicMaterial({ color: 0xe9eef3, transparent: true, opacity: .92, depthTest: false, depthWrite: false, fog: false });
  const lineMat = () => new THREE.LineBasicMaterial({ color: 0xe9eef3, transparent: true, opacity: .9, depthTest: false, depthWrite: false, fog: false });
  function arrow(from, to, rad, cross) {
    const g = new THREE.Group(), d = to.clone().sub(from), L = d.length(); if (L < 1e-3) return g;
    const head = Math.min(.35, L * .35), m = annMat(), sh = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, L - head, 10), m), cone = new THREE.Mesh(new THREE.ConeGeometry(rad * 2.6, head, 14), m);
    sh.position.y = (L - head) / 2; cone.position.y = L - head / 2; g.add(sh, cone);
    if (cross) { const c = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, rad * 9, 8), m); c.rotation.z = Math.PI / 2; c.position.y = Math.min(.25, L * .2); g.add(c); }   // the chemist's crossed arrow: the cross is the δ+ end
    g.quaternion.setFromUnitVectors(_up, d.normalize()); g.position.copy(from); g.renderOrder = 30; g.traverse(o => { o.renderOrder = 30; });
    return g;
  }
  function addLabel(F, ch, parent, p, text, info) {
    const o = new THREE.Object3D(); o.position.copy(p); o.userData = { id: 'chemnote', noZoom: true, info: info || { title: text, tag: 'A note on the picture', body: '' } }; parent.add(o);
    const L = F.label(o, text, { cls: 'chemLbl' }); ch.ann.labels.push(L); ch.ann.objs.push(o); return L;
  }
  function clearAnn(F, ch) {
    if (!ch.ann) ch.ann = { objs: [], labels: [], key: '' };
    ch.ann.labels.forEach(L => { L.el.remove(); const k = F.labels.indexOf(L); if (k >= 0) F.labels.splice(k, 1); });
    ch.ann.objs.forEach(o => { if (o.parent) o.parent.remove(o); o.traverse(x => { if (x.geometry) x.geometry.dispose(); }); });
    ch.ann.labels = []; ch.ann.objs = [];
  }
  function annAngles(F, ch, view, i) {
    const B = bondsOf(view, i); if (B.length < 2 || B.length > 6) return;
    const C = view.pos(i), parent = ch.holder, r = view.role === 'src' && ch.style() === 'sf' || view.style === 'sf' ? 1.9 : .62;
    for (let x = 0; x < B.length; x++) for (let y = x + 1; y < B.length; y++) {
      const u = view.pos(B[x].j).sub(C).normalize(), v = view.pos(B[y].j).sub(C).normalize(), th = u.angleTo(v); if (th < .05) continue;
      const pts = []; for (let t = 0; t <= 24; t++) { const f = t / 24, w1 = Math.sin((1 - f) * th) / Math.sin(th), w2 = Math.sin(f * th) / Math.sin(th); pts.push(C.clone().add(u.clone().multiplyScalar(w1).add(v.clone().multiplyScalar(w2)).multiplyScalar(r))); }
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMat()); line.renderOrder = 30; parent.add(line); ch.ann.objs.push(line);
      if (B.length <= 4) { const A = view.mol.atoms, deg = th * 180 / Math.PI; addLabel(F, ch, parent, pts[12].clone().sub(C).multiplyScalar(1.35).add(C), `${deg.toFixed(1)}°`, { title: `Bond angle ${A[B[x].j][0]}–${A[i][0]}–${A[B[y].j][0]}: ${deg.toFixed(1)}°`, tag: 'Measured in this model', body: '<p>The angle between two bonds from the same atom, measured in the 3D model. Click the atom in the middle for the shape it makes and the ideal angle for that shape.</p>' }); }
    }
  }
  /* a direction across the bond that points up the screen (or across it, for a bond that runs up the screen), in the holder's space */
  function screenSide(F, ch, dir) {
    const inv = new THREE.Quaternion(); ch.holder.getWorldQuaternion(inv); inv.invert(); const d = dir.clone().normalize();
    for (const ax of [new V3(0, 1, 0), new V3(1, 0, 0)]) { const v = ax.applyQuaternion(F.cam.quaternion).applyQuaternion(inv); v.addScaledVector(d, -v.dot(d)); if (v.length() > .35) return v.normalize(); }
    return new V3(0, 0, 1);
  }
  function annBond(F, ch, view, k) {
    const [i, j] = view.mol.bonds[k], A = view.mol.atoms, pol = CHEM.polarity(A[i][0], A[j][0]); if (!pol || pol.neg < 0 || pol.d < .3) return;
    const a = view.pos(i), b = view.pos(j), dir = b.clone().sub(a), mid = a.clone().lerp(b, .5);
    const side = screenSide(F, ch, dir).multiplyScalar(view.style === 'sf' || ch.style() === 'sf' ? 1.7 : .55);
    const [pos, neg] = pol.neg === 0 ? [b, a] : [a, b], u = neg.clone().sub(pos).normalize(), half = Math.max(.35, a.distanceTo(b) * .45);
    const g = arrow(mid.clone().add(side).addScaledVector(u, -half), mid.clone().add(side).addScaledVector(u, half), .025, true); ch.holder.add(g); ch.ann.objs.push(g);
    addLabel(F, ch, ch.holder, pos.clone().add(side).add(side.clone().multiplyScalar(.4)), 'δ+'); addLabel(F, ch, ch.holder, neg.clone().add(side).add(side.clone().multiplyScalar(.4)), 'δ−');
  }
  function annDipole(F, ch, view, id) {
    const d = view.mol.d, dp = CHEM.dipole(view.mol.atoms, d.q); if (!dp || dp.D < .05) return;
    const meas = id && CHEM.DIPOLE[id] != null ? CHEM.DIPOLE[id] : null; if (meas === 0) return;
    let cx = new V3(); view.mol.atoms.forEach((a, i) => cx.add(view.pos(i))); cx.divideScalar(view.mol.atoms.length);
    const u = new V3(-dp.v[0], -dp.v[1], -dp.v[2]).normalize(), L = 1.2 + .6 * Math.min(4, meas != null ? meas : dp.D);   // the crossed arrow points to the negative end
    const g = arrow(cx.clone().addScaledVector(u, -L / 2), cx.clone().addScaledVector(u, L / 2), .05, true); ch.holder.add(g); ch.ann.objs.push(g);
    addLabel(F, ch, ch.holder, cx.clone().addScaledVector(u, L / 2 + .45), meas != null ? `Dipole ${meas.toFixed(2)} D` : `Dipole ≈ ${dp.D.toFixed(1)} D`, { title: 'The molecule’s dipole', tag: meas != null ? 'Measured (CRC Handbook), gas phase' : 'Estimated from the model’s partial charges', body: `<p>The crossed arrow points from the molecule’s positive side to its negative side (the cross marks the positive end; physicists draw the dipole the other way round). Its size, in debye (D), is how much charge is separated and how far apart: water’s is 1.85 D.</p>${meas == null ? '<p class="mini">With no measured value to hand, this is worked out from Gasteiger partial charges, which are only a rough guide to the size of a dipole.</p>' : ''}` });
  }
  /* rebuild the annotations for what is selected (Explore and Build), the dipole (Forces) */
  function annFor(F, ch) {
    const h = typeof selHit !== 'undefined' && selHit && selHit.frame === F ? selHit : null, u = h && h.obj.userData;
    const view = u && u.chemView ? u.chemView : u && (u.id === 'atom' || u.id === 'bond') && ch.mode === 'explore' ? ch.srcV : null;
    const key = `${ch.mode}|${view ? view.role : ''}|${u ? u.id : ''}|${h && h.hit ? h.hit.instanceId : ''}|${ch.style()}|${ch.showDipole}|${ch.live ? ch.live.mol.ver : ''}`;
    if (key === ch.ann.key && !ch.annMoving) return; ch.ann.key = key; ch.annMoving = false;
    clearAnn(F, ch);
    if (ch.mode === 'forces' && ch.showDipole && ch.live) annDipole(F, ch, ch.live, ch.live.mol.id);
    if (!view || !h.hit) return;
    if (u.id === 'atom') { const i = u.atomIx ? u.atomIx(h.hit.instanceId) : h.hit.instanceId; if (i >= 0 && i < view.mol.atoms.length) annAngles(F, ch, view, i); }
    else if (u.id === 'bond') { const k = u.bondIx(h.hit.instanceId); if (k < view.mol.bonds.length) annBond(F, ch, view, k); }
  }

  /* ---------- building ---------- */
  const btn = (act, label, attrs = '', cls = 'act') => `<button type="button" class="${cls}" data-chem="${act}" ${attrs}>${label}</button>`;
  function buildAtomActions(F, i) {
    const ch = F.chem, s = ch.live.mol.atoms[i][0], isH = s === 'H', fc = ch.live.mol.fc[i] || 0;
    const pal = (act, skip) => PALETTE.filter(x => x !== skip).map(x => btn(act, x, `data-el="${x}" title="${Nm(x)}"`, 'act el')).join('');
    return `<div class="chemAct">`
      + (isH ? '' : `<div class="carow"><span class="cal">Attach</span>${pal('add', '')}</div>`)
      + `<div class="carow"><span class="cal">${isH ? 'Replace with' : 'Change to'}</span>${pal('el', s)}</div>`
      + (isH ? '' : `<div class="carow"><span class="cal">Charge</span>${[-1, 0, 1].map(v => btn('fc', v > 0 ? '+1' : v < 0 ? '−1' : '0', `data-v="${v}"${v === fc ? ' aria-pressed="true"' : ''}`, 'act seg1')).join('')}</div>`)
      + `<div class="carow">${isH ? '' : btn('join', 'Join to another atom…', `data-i="${i}"`)}${btn('del', 'Remove this atom', `data-i="${i}"`)}</div></div>`;
  }
  function buildBondActions(F, k, canTwist) {
    const o = F.chem.live.mol.bonds[k][2];
    return `<div class="chemAct"><div class="carow"><span class="cal">Make it</span>${[[1, 'Single'], [2, 'Double'], [3, 'Triple']].map(([v, l]) => btn('order', l, `data-v="${v}"${v === o ? ' aria-pressed="true"' : ''}`, 'act seg1')).join('')}</div>`
      + `<div class="carow">${canTwist ? btn('twist', 'Twist it 120°') : ''}${btn('unbond', 'Remove this bond')}</div></div>`;
  }
  /* where a new atom goes: the direction round atom i furthest from its bonds */
  const FIB = (() => { const L = [], n = 48, g = Math.PI * (3 - Math.sqrt(5)); for (let k = 0; k < n; k++) { const y = 1 - 2 * (k + .5) / n, r = Math.sqrt(1 - y * y); L.push(new V3(Math.cos(g * k) * r, y, Math.sin(g * k) * r)); } return L; })();
  function freeDir(mol, i) {
    const a = mol.atoms[i], P = new V3(a[1], a[2], a[3]), us = [];
    mol.bonds.forEach(([x, y]) => { const j = x === i ? y : y === i ? x : -1; if (j >= 0) us.push(new V3(mol.atoms[j][1], mol.atoms[j][2], mol.atoms[j][3]).sub(P).normalize()); });
    if (!us.length) return new V3(1, 0, 0);
    let best = FIB[0], bs = -9; for (const d of FIB) { let m = 9; for (const u of us) m = Math.min(m, -d.dot(u)); if (m > bs) { bs = m; best = d; } }
    return best.clone();
  }
  /* An atom's open bonds (room for more, by its usual valence), each with the direction a new atom would take: the bonds it has, the
     open ones and its lone pairs push apart on a sphere (VSEPR), so a lone carbon's four point to a tetrahedron's corners and a lone
     oxygen's two make water's bend. mem keeps each atom's directions from one frame to the next, so the stubs do not jump. */
  function openSlots(mol, mem) {
    const out = [], d = mol.d; if (!d.probs.length) return out;
    d.probs.forEach(p => {
      const n = Math.min(6, Math.round(p.open)); if (n < 1) return;
      const i = p.i, a = mol.atoms[i], P = new V3(a[1], a[2], a[3]);
      const fixedD = nbIdx(mol, i).map(([j]) => new V3(mol.atoms[j][1], mol.atoms[j][2], mol.atoms[j][3]).sub(P)).filter(u => u.lengthSq() > 1e-6).map(u => u.normalize());
      const ve = (CHEM.VE[a[0]] || 4) - (mol.fc[i] || 0), lp = a[0] === 'H' ? 0 : Math.max(0, Math.min(6 - n - fixedD.length, Math.floor((ve - p.sum - n) / 2)));
      let ds = mem && mem.get(a);
      if (!ds || ds.length !== n + lp) {
        ds = [];
        for (let k = 0; k < n + lp; k++) {
          const all = fixedD.concat(ds); let best = FIB[0], bs = -9;
          for (const f of FIB) { let m = 9; for (const u of all) m = Math.min(m, -f.dot(u)); if (m > bs + 1e-9) { bs = m; best = f; } }
          ds.push(best.clone().addScaledVector(FIB[(k * 7 + 3) % FIB.length], .2).normalize());   // a nudge off the symmetric start, which repulsion alone would keep
        }
      }
      for (let it = 0; it < 60; it++) ds.forEach((d0, k) => {
        const f = new V3();
        fixedD.forEach(u => { const w = d0.clone().sub(u), L = Math.max(.05, w.length()); f.addScaledVector(w, 1 / (L * L * L)); });
        ds.forEach((u, m) => { if (m === k) return; const w = d0.clone().sub(u), L = Math.max(.05, w.length()); f.addScaledVector(w, 1 / (L * L * L)); });
        f.addScaledVector(d0, -f.dot(d0)); d0.addScaledVector(f, .12).normalize();
      });
      if (mem) mem.set(a, ds);
      for (let k = 0; k < n; k++) out.push({ i, dir: ds[k].clone() });
    });
    return out;
  }
  function nbIdx(mol, i) { const L = []; mol.bonds.forEach(([x, y], k) => { if (x === i) L.push([y, k]); else if (y === i) L.push([x, k]); }); return L; }
  function addAtom(mol, s, at, near) { const p = new V3(at[1], at[2], at[3]); mol.atoms.push([s, p.x, p.y, p.z, 0]); mol.fc.push(0); return mol.atoms.length - 1; }
  function placeFrom(mol, i, s, o) { const a = mol.atoms[i], d = freeDir(mol, i), L = CHEM.idealLength(a[0], s, o || 1); return ['', a[1] + d.x * L, a[2] + d.y * L, a[3] + d.z * L]; }
  function removeAtoms(mol, set) {
    const map = []; let k = 0; mol.atoms.forEach((_, i) => { map[i] = set.has(i) ? -1 : k++; });
    mol.atoms = mol.atoms.filter((_, i) => !set.has(i)); mol.fc = mol.fc.filter((_, i) => !set.has(i));
    mol.bonds = mol.bonds.filter(([i, j]) => !set.has(i) && !set.has(j)).map(([i, j, o]) => [map[i], map[j], o]);
    return map;
  }
  /* hydrogens to fill atom i's empty bonds, or taken away where it has too many */
  function fixH(mol, i) {
    const s = mol.atoms[i] && mol.atoms[i][0]; if (!s || s === 'H' || CHEM.isMetal(s)) return;
    const v = CHEM.valenceFor(s, mol.fc[i] || 0); if (!v) return;
    const nb = nbIdx(mol, i), hs = nb.filter(([j]) => mol.atoms[j][0] === 'H' && nbIdx(mol, j).length === 1).map(([j]) => j);
    const heavy = nb.reduce((t, [j, k]) => t + (hs.includes(j) ? 0 : mol.bonds[k][2]), 0);
    const target = v.find(x => x >= Math.round(heavy)); const want = target === undefined ? 0 : Math.max(0, Math.round(target - heavy));
    if (hs.length > want) return removeAtoms(mol, new Set(hs.slice(want)));
    for (let n = hs.length; n < want; n++) { const p = placeFrom(mol, i, 'H'); const h = addAtom(mol, 'H', p); mol.bonds.push([i, h, 1]); }
    return null;
  }
  function fixAllH(mol, list) {
    // indices move when hydrogens are removed: track the atoms by object
    const objs = (list || mol.atoms.map((_, i) => i)).map(i => mol.atoms[i]).filter(Boolean);
    for (const a of objs) { const i = mol.atoms.indexOf(a); if (i >= 0) fixH(mol, i); }
  }
  /* after any change to the built molecule's atoms or bonds: redraw, recompute, let the shape settle */
  function liveChanged(F) {
    const ch = F.chem, m = ch.live.mol; m.touch(); ch.live.build(); ch.relaxSt = null; ch.relaxing = true; F.atomSet = { grp: ch.live.g, atoms: m.atoms };
    const r = recognise(m); m.id = r.same.length && !m.d.probs.length ? r.same[0] : null; m.name = m.id ? LIB.name[m.id] : null;   // measured values (the dipole) follow the molecule it has become
  }
  function edit(F, fn) {
    const ch = F.chem, mol = ch.live.mol; ch.undo.push(mol.copy()); if (ch.undo.length > 40) ch.undo.shift();
    const selA = ch.selAtom != null ? mol.atoms[ch.selAtom] : null;
    const r = fn(mol); liveChanged(F);
    const keep = r && r.select !== undefined ? r.select : selA ? mol.atoms.indexOf(selA) : -1;
    reselect(F, keep, r && r.bond);
    refreshBuild(F);
  }
  function reselect(F, i, k) {
    const ch = F.chem, v = ch.live; if (!F.C) return;   // the scene is not placed yet (still being flown to): nothing to select in it
    if (k != null && k >= 0 && k < v.mol.bonds.length) { const inst = v.bondOf.indexOf(k); if (inst >= 0) { selectHit({ obj: v.bondMesh, hit: { instanceId: inst }, frame: F, id: 'bond', pointLocal: v.pos(v.mol.bonds[k][0]).add(F.C) }); return; } }
    if (i != null && i >= 0 && i < v.mol.atoms.length) { ch.selAtom = i; selectHit({ obj: v.atomMesh, hit: { instanceId: i }, frame: F, id: 'atom', pointLocal: v.pos(i).add(F.C) }); return; }
    ch.selAtom = null; if (typeof closeInfo === 'function') closeInfo();
  }
  function act(F, a, el) {
    const ch = F.chem; if (!ch) return;
    if (a === 'mode') { setMode(F, el.dataset.v, el.dataset.i != null ? +el.dataset.i : null); return; }
    if (a === 'neighbour') { setNeighbour(F, el.dataset.v); return; }
    if (a === 'shake') { shake(F); return; }
    if (a === 'color') { ch.color = el.dataset.v; [ch.live, ch.nbr].forEach(v => { if (v) { v.color = ch.color; v.dirty = true; } }); modeNote(F); renderForces(F); return; }
    if (a === 'dipole') { ch.showDipole = !ch.showDipole; renderForces(F); return; }
    if (!ch.live || ch.mode !== 'build') return;
    const mol = ch.live.mol, h = selHit && selHit.frame === F ? selHit : null, u = h && h.obj.userData, i = u && u.id === 'atom' && u.chemView === ch.live ? h.hit.instanceId : -1;
    const k = u && u.id === 'bond' && u.chemView === ch.live ? ch.live.bondOf[h.hit.instanceId] : -1;
    if (a === 'add' && i >= 0) edit(F, m => {
      const s = el.dataset.el, hs = nbIdx(m, i).filter(([j]) => m.atoms[j][0] === 'H' && nbIdx(m, j).length === 1);
      let n; if (ch.autoH && hs.length) { n = hs[0][0]; m.atoms[n][0] = s; m.fc[n] = 0; } else { n = addAtom(m, s, placeFrom(m, i, s)); m.bonds.push([i, n, 1]); }
      const A = m.atoms[i]; if (ch.autoH) fixAllH(m, [m.atoms.indexOf(A), n]); return { select: m.atoms.indexOf(A) };
    });
    else if (a === 'el' && i >= 0) edit(F, m => { const A = m.atoms[i]; A[0] = el.dataset.el; m.fc[i] = 0; if (ch.autoH) fixAllH(m, [i, ...nbIdx(m, i).map(([j]) => j)]); return { select: m.atoms.indexOf(A) }; });
    else if (a === 'fc' && i >= 0) edit(F, m => { const A = m.atoms[i]; m.fc[i] = +el.dataset.v; if (ch.autoH) fixAllH(m, [i]); return { select: m.atoms.indexOf(A) }; });
    else if (a === 'del' && i >= 0) edit(F, m => {
      const nbs = nbIdx(m, i).map(([j]) => m.atoms[j]), set = new Set([i]);
      if (m.atoms[i][0] !== 'H') nbIdx(m, i).forEach(([j]) => { if (m.atoms[j][0] === 'H' && nbIdx(m, j).length === 1) set.add(j); });
      removeAtoms(m, set); if (ch.autoH) fixAllH(m, nbs.map(A => m.atoms.indexOf(A)).filter(x => x >= 0)); return { select: -1 };
    });
    else if (a === 'join' && i >= 0) { ch.joinFrom = mol.atoms[i]; toast('Now click the atom to join it to. Escape cancels.'); }
    else if (a === 'order' && k >= 0) edit(F, m => { const b = m.bonds[k], A = m.atoms[b[0]], Bt = m.atoms[b[1]]; b[2] = +el.dataset.v; if (ch.autoH) fixAllH(m, [b[0], b[1]]); const k2 = m.bonds.findIndex(x => (m.atoms[x[0]] === A && m.atoms[x[1]] === Bt)); return { select: -1, bond: k2 }; });
    else if (a === 'unbond' && k >= 0) edit(F, m => { const b = m.bonds[k], ends = [m.atoms[b[0]], m.atoms[b[1]]]; m.bonds.splice(k, 1); if (ch.autoH) fixAllH(m, ends.map(A => m.atoms.indexOf(A))); return { select: m.atoms.indexOf(ends[0]) }; });
    else if (a === 'twist' && k >= 0) edit(F, m => {
      const [j0, k0] = m.bonds[k], s1 = CHEM.side(m, j0, k0), s2 = CHEM.side(m, k0, j0); if (!s1 || !s2) return { bond: k };
      const [piv, other, set] = s1.size <= s2.size ? [j0, k0, s1] : [k0, j0, s2], P0 = new V3(...m.atoms[piv].slice(1, 4)), ax = new V3(...m.atoms[other].slice(1, 4)).sub(P0).normalize(), R = new THREE.Quaternion().setFromAxisAngle(ax, 2 * Math.PI / 3);
      set.forEach(x => { if (x === other) return; const p = new V3(...m.atoms[x].slice(1, 4)).sub(P0).applyQuaternion(R).add(P0); m.atoms[x][1] = p.x; m.atoms[x][2] = p.y; m.atoms[x][3] = p.z; });
      return { bond: k };
    });
  }
  function addAtSlot(F, k) {
    const ch = F.chem, v = ch.live, sl = v && v.slots && v.slots[k]; if (!sl) return; const pen = ch.pen || 'C';
    edit(F, m => {
      const A = m.atoms[sl.i], L = CHEM.idealLength(A[0], pen, 1), n = addAtom(m, pen, ['', A[1] + sl.dir.x * L, A[2] + sl.dir.y * L, A[3] + sl.dir.z * L]), N = m.atoms[n];
      m.bonds.push([sl.i, n, 1]); if (ch.autoH) fixAllH(m, [sl.i, n]); return { select: m.atoms.indexOf(N) };
    });
  }
  function bAct(F, a) {
    const ch = F.chem; if (!ch || !ch.live) return;
    if (a === 'fillH') edit(F, m => { fixAllH(m); return {}; });
    else if (a === 'undo') { const prev = ch.undo.pop(); if (!prev) return; ch.live.mol.atoms = prev.atoms; ch.live.mol.bonds = prev.bonds; ch.live.mol.fc = prev.fc; liveChanged(F); reselect(F, -1); refreshBuild(F); }
    else if (a === 'autoH') { ch.autoH = !ch.autoH; store.set('chemAutoH', ch.autoH); refreshBuild(F); }
    else if (a === 'tidy') edit(F, m => { m.atoms.forEach(x => { x[1] += (Math.random() - .5) * .4; x[2] += (Math.random() - .5) * .4; x[3] += (Math.random() - .5) * .4; }); return {}; });
    else if (a.startsWith('start:')) {
      // one atom alone, its bonds left open (hydrogens are not added by themselves from here on: the stubs are where the next atoms go)
      const s = a.slice(6); ch.undo.push(ch.live.mol.copy()); ch.autoH = false;
      const m = ch.live.mol; m.atoms = [[s, 0, 0, 0, 0]]; m.bonds = []; m.fc = [0]; m.id = null; m.name = null;
      if (!ch.pen) ch.pen = 'C';
      liveChanged(F); reselect(F, 0); refreshBuild(F);
      const open = (ch.live.slots || []).length, pn = nm(ch.pen);
      toast(open ? `One ${nm(s)} atom, with ${plural(open, 'open bond')}: click a pale ball to add ${'aeiou'.includes(pn[0]) ? 'an' : 'a'} ${pn} atom there.` : `One ${nm(s)} atom: it makes no bonds of the usual kind.`);
    }
    else if (a.startsWith('pen:')) { ch.pen = a.slice(4); store.set('chemPen', ch.pen); if (ch.live) ch.live.dirty = true; refreshBuild(F); }
    else if (a === 'keep') {
      const d = ch.live.mol.d, L = store.get('chemKept', []), rec = recognise(ch.live.mol), name = rec.same.length && !d.probs.length ? LIB.name[rec.same[0]] : `${formulaText(d)} (built ${new Date().toLocaleDateString('en-GB')})`;
      L.unshift({ name, atoms: ch.live.mol.atoms.map(a => [a[0], +a[1].toFixed(3), +a[2].toFixed(3), +a[3].toFixed(3)]), bonds: ch.live.mol.bonds, fc: ch.live.mol.fc }); store.set('chemKept', L.slice(0, 20)); toast(`Kept in this browser: ${name}`); refreshBuild(F);
    }
    else if (a.startsWith('open:')) { const r = store.get('chemKept', [])[+a.slice(5)]; if (!r) return; ch.undo.push(ch.live.mol.copy()); const m = ch.live.mol; m.atoms = r.atoms.map(x => [x[0], x[1], x[2], x[3], 0]); m.bonds = r.bonds.map(b => b.slice()); m.fc = (r.fc || m.atoms.map(() => 0)).slice(); m.id = null; m.name = r.name; liveChanged(F); reselect(F, -1); refreshBuild(F); }
    else if (a.startsWith('forget:')) { const L = store.get('chemKept', []); L.splice(+a.slice(7), 1); store.set('chemKept', L); refreshBuild(F); }
    else if (a.startsWith('see:')) { const id = a.slice(4); setMode(F, 'explore'); if (F.chem.sel) { F.chem.sel.value = id; F.chem.sel.onchange(); } }
  }
  function recognise(mol) {
    const L = lib(), d = mol.d; if (!L.ready) return { ready: false, same: [], iso: [] };
    const same = d.comp.count === 1 ? (L.byFp[d.fp] || []).filter(id => (L.byF[d.f.key] || []).includes(id)) : [];
    const iso = d.comp.count === 1 ? (L.byF[d.f.key] || []).filter(id => !same.includes(id)) : [];
    return { ready: true, same, iso };
  }
  function probText(mol, p) {
    const s = Nm(p.sym), w = p.want, usual = w.length > 1 ? w.slice(0, -1).join(', ') + ' or ' + w[w.length - 1] : String(w[0]);
    const atomWord = `${s} ${p.i + 1}`;
    if (p.open) return `${atomWord} has ${plural(Math.round(p.sum * 2) / 2, 'bond')} where ${nm(p.sym)}${p.fc ? ` with charge ${p.fc > 0 ? '+' : '−'}${Math.abs(p.fc)}` : ''} usually makes ${usual}: room for ${plural(p.open, 'more', 'more')}.`;
    return `${atomWord} has ${plural(p.sum, 'bond')}, more than ${nm(p.sym)}${p.fc ? ` with charge ${p.fc > 0 ? '+' : '−'}${Math.abs(p.fc)}` : ''} makes (${usual})${p.sym === 'N' && !p.fc && p.sum === 4 ? ': set its charge to +1, as in ammonium' : p.sym === 'O' && !p.fc && p.sum === 3 ? ': set its charge to +1, as in hydronium' : ''}.`;
  }
  function refreshBuild(F) {
    const ch = F.chem; if (!ch || !ch.secB || ch.mode !== 'build' || !ch.live) return;
    const mol = ch.live.mol, d = mol.d, rec = recognise(mol), kept = store.get('chemKept', []);
    let st = `<p class="chemSum"><b>${formulaText(d)}</b> · ${d.mass.toFixed(2)} g/mol · ${mol.atoms.length} atom${mol.atoms.length === 1 ? '' : 's'}${d.comp.count > 1 ? ` · ${d.comp.count} separate pieces` : ''}</p>`;
    if (d.probs.length) st += `<ul class="chemProbs">${d.probs.slice(0, 5).map(p => `<li>${probText(mol, p)}</li>`).join('')}${d.probs.length > 5 ? `<li>and ${d.probs.length - 5} more</li>` : ''}</ul>`;
    else if (mol.atoms.length) st += `<p class="chemOk">Every atom has its usual number of bonds.</p>`;
    if (!d.probs.length && rec.ready) {
      if (rec.same.length) st += `<p>This is <b>${rec.same.map(id => LIB.name[id]).join('</b> or <b>')}</b>${rec.same.length > 1 ? ' (the same atoms joined the same way; they differ only in how they sit in 3D: stereoisomers)' : ''}. ${btn('see:' + rec.same[0], 'See the computed model', '', 'act')}</p>`;
      else st += `<p>Not one of the 250 molecules in this explorer${rec.iso.length ? `, but it has the same formula as <b>${rec.iso.slice(0, 4).map(id => LIB.name[id]).join('</b>, <b>')}</b>: an <b>isomer</b>, the same atoms joined differently` : ''}. It may still be a known compound.</p>`;
    }
    const sel = selHit && selHit.frame === F && selHit.obj.userData.chemView === ch.live;
    const open = (ch.live.slots || []).length, pen = ch.pen || 'C';
    ch.secB.innerHTML = `<div class="carow"><span class="cal">Start from one atom</span>${PALETTE.map(s => btn('start:' + s, s, `title="Start again from one ${nm(s)} atom" aria-label="Start from one ${nm(s)} atom"`, 'act el')).join('')}</div>`
      + `<p class="mini">${open ? `Open bonds are the stubs with pale balls: <b>click one to add ${nm(pen)}</b> there.` : 'Click an atom to attach to it or change it, a bond to change it.'} Drag an atom to pull on it: the bonds pull back. ${open || sel ? '' : '<b>Click an atom to begin.</b>'}</p>`
      + `<div class="carow"><span class="cal">A click on an open bond adds</span>${PALETTE.map(s => btn('pen:' + s, s, `aria-pressed="${pen === s}" title="${Nm(s)}" aria-label="Add ${nm(s)}"`, 'act el')).join('')}</div>`
      + st
      + `<div class="carow">${btn('undo', 'Undo', ch.undo.length ? '' : 'disabled', 'act')}${btn('fillH', 'Fill empty bonds with hydrogen')}${btn('tidy', 'Shake out the shape')}</div>`
      + `<div class="carow"><label class="chemChk"><input type="checkbox" data-chem="autoH" ${ch.autoH ? 'checked' : ''}> Add and remove hydrogens by themselves (off: bonds stay open until you fill them)</label></div>`
      + `<div class="carow">${btn('keep', 'Keep this molecule')}</div>`
      + (kept.length ? `<div class="chemKept"><div class="cal">Kept in this browser</div>${kept.map((r, k) => `<div class="carow">${btn('open:' + k, 'Open ' + r.name, '', 'act link')}${btn('forget:' + k, 'Forget', `aria-label="Forget ${r.name}"`, 'act link')}</div>`).join('')}</div>` : '')
      + `<p class="mini">Model: the shape comes from a small force field (bond lengths from tables of measured bonds or from covalent radii, angles from VSEPR, flat double bonds, staggered single bonds), checked against 250 computed molecules: within about 3 pm and 3° on average. Not a quantum-chemical calculation; charges are Gasteiger estimates.</p>`;
    refreshBuildInfo(F);
  }
  /* the built molecule's card in the panel and its name in the scene */
  function refreshBuildInfo(F) {
    const ch = F.chem, mol = ch.live.mol, d = mol.d, rec = recognise(mol);
    if (!mol.ver) { F.info = ch.srcInfo; F.name = ch.srcName; F.blurb = ch.srcBlurb; if (F.molLabel) F.molLabel.el.textContent = ch.src.name; refreshCaption(F); return; }   // not changed yet
    const done = !d.probs.length, rn = done && rec.same.length ? LIB.name[rec.same[0]] : null, fh = forcesHtml(mol, done ? rec.same[0] : null);   // named only once every atom has its usual bonds (recognition ignores bond orders)
    F.info = { title: rn ? `${rn} (built)` : 'Your molecule', tag: `Molecule you built · ${formulaText(d)}`, body: `<p>${rn ? `Built by hand, and the same as the explorer’s ${rn}.` : 'A molecule built by hand in this scene.'} ${d.probs.length ? 'Some atoms do not yet have their usual number of bonds.' : ''}</p>${fh.html}`, facts: [['Formula', formulaText(d)], ['Molar mass', `${d.mass.toFixed(2)} g/mol`], ['Atoms', mol.atoms.length]] };
    if (F.molLabel) F.molLabel.el.textContent = rn || 'Your molecule';
    F.name = rn ? `${rn} (built)` : 'Your molecule'; F.blurb = `A molecule built by hand: ${formulaText(d)}, ${mol.atoms.length === 1 ? "one atom" : mol.atoms.length + " atoms"}${rn ? `, the same as the explorer’s ${rn}` : ''}.`;
    refreshCaption(F);
  }

  /* ---------- forces ---------- */
  function setNeighbour(F, kind) {
    const ch = F.chem; if (ch.nbr) { ch.nbr.remove(); ch.nbr = null; }
    ch.nbrKind = kind; if (!kind || kind === 'none') { renderForces(F); return; }
    const make = M => {
      if (!F.built || ch.mode !== 'forces') return;
      const atoms = M.atoms.map(a => a.slice()), c = new V3(); atoms.forEach(a => c.add(new V3(a[1], a[2], a[3]))); c.divideScalar(atoms.length); atoms.forEach(a => { a[1] -= c.x; a[2] -= c.y; a[3] -= c.z; });
      const mol = new Mol(atoms, M.bonds.map(b => b.slice()), { qSrc: atoms.map(a => a[4]), net: molFormula(M.formula).charge, id: M.id, name: M.name });
      const rA = Math.max(...ch.live.mol.atoms.map(a => Math.hypot(a[1], a[2], a[3]))), rB = Math.max(...atoms.map(a => Math.hypot(a[1], a[2], a[3])));
      // beside it on the left of the view (the panel is on the right), near enough to feel the pull at once
      F.root.updateMatrixWorld(true); const left = new V3(-1, 0, 0).applyQuaternion(F.cam.quaternion), inv = new THREE.Quaternion(); ch.holder.getWorldQuaternion(inv); left.applyQuaternion(inv.invert()).normalize();
      const off = left.multiplyScalar(rA + rB + 2.2); atoms.forEach(a => { a[1] += off.x; a[2] += off.y; a[3] += off.z; });
      ch.nbr = new LiveView(F, ch.holder, mol, 'nbr'); ch.nbr.style = ch.style(); ch.nbr.color = ch.color; ch.nbr.build();
      ch.phA = CHEM.polarH(ch.live.mol.d.M); ch.phB = CHEM.polarH(mol.d.M); ch.settle = 0;
      if (cam.A === F && typeof flyKeep === 'function') { const mid = off.clone().multiplyScalar(.5).applyMatrix4(ch.holder.matrixWorld).add(F.C); flyKeep(F, mid, Math.max(cam.D, fitD(F, (off.length() + rA + rB) / 2 + .6))); }
      renderForces(F);
    };
    const L = ch.live && ch.live.mol;
    if (kind !== 'water' && L && L.ver) { const d = L.d; make({ atoms: L.atoms.map((a, i) => [a[0], a[1], a[2], a[3], d.q[i]]), bonds: L.bonds, formula: d.f.key, id: null, name: L.name || 'your molecule' }); return; }
    getJSON('data/molecules_all.json').then(ALL => make(kind === 'water' ? ALL.mols.water : ALL.mols[ch.src.id] || ALL.mols.water));
  }
  function shake(F) {
    const ch = F.chem, B = ch.nbr; if (!B) return;
    const A = B.mol.atoms, c = new V3(); A.forEach(a => c.add(new V3(a[1], a[2], a[3]))); c.divideScalar(A.length);
    const R = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6.3, Math.random() * 6.3, Math.random() * 6.3)), push = c.clone().normalize().multiplyScalar(1.5);
    A.forEach(a => { const p = new V3(a[1], a[2], a[3]).sub(c).applyQuaternion(R).add(c).add(push); a[1] = p.x; a[2] = p.y; a[3] = p.z; });
    B.dirty = true; ch.settle = 0; ch.eLast = undefined; ch.gain = 4;
  }
  function renderForces(F) {
    const ch = F.chem; if (!ch.secF) return;
    const mol = ch.live ? ch.live.mol : ch.src, fh = forcesHtml(mol, mol.id), r = ch.reading;
    const nbName = ch.nbrKind === 'water' ? 'the water molecule' : `the other ${((ch.live && ch.live.mol.ver ? ch.live.mol.name : ch.src.name) || 'molecule').toLowerCase()}`;
    let read = '';
    if (ch.nbr && r) {
      const e = r.e, hb = r.hb.length;
      read = `<div class="chemRead"><p><b>Pull between them: ${minus(+e.total.toFixed(1))} kJ/mol</b>${e.total < -.05 ? ' (negative: they hold together)' : e.total > .05 ? ' (positive: they push apart)' : ''}</p>`
        + `<p>From the charges: ${minus(+e.coulomb.toFixed(1))} kJ/mol · van der Waals: ${minus(+e.vdw.toFixed(1))} kJ/mol${hb ? ` · ${plural(hb, 'hydrogen bond')} (dashed)` : ''}</p>`
        + `<p>Closest atoms ${r.close.toFixed(1)} Å apart · ${r.settled ? 'settled' : r.close > 6 ? 'too far apart to feel much pull' : 'moving'}</p></div>`;
    }
    ch.secF.innerHTML = fh.html.replace(/<div class="rh">.*?<\/div>/, '').replace(/<p class="mini">Choose.*?<\/p>/, '')
      + `<div class="carow"><span class="cal">Colour atoms by</span>${btn('color', 'Element', `data-v="cpk"${ch.color === 'cpk' ? ' aria-pressed="true"' : ''}`, 'act seg1')}${btn('color', 'Partial charge', `data-v="charge"${ch.color === 'charge' ? ' aria-pressed="true"' : ''}`, 'act seg1')}</div>`
      + (ch.color === 'charge' ? `<div class="chemKey"><span>−0.45 e</span><i></i><span>+0.45 e</span></div><p class="mini">Red: the atom carries a little negative charge; blue: a little positive (Gasteiger partial charges). Colours are a code.</p>` : '')
      + `<div class="carow">${btn('dipole', ch.showDipole ? 'Hide the dipole' : 'Show the dipole')}</div>`
      + `<div class="carow"><span class="cal">Bring in</span>${btn('neighbour', 'Another one', `data-v="same"${ch.nbrKind === 'same' ? ' aria-pressed="true"' : ''}`, 'act seg1')}${btn('neighbour', 'Water', `data-v="water"${ch.nbrKind === 'water' ? ' aria-pressed="true"' : ''}`, 'act seg1')}${btn('neighbour', 'Nothing', `data-v="none"${!ch.nbr ? ' aria-pressed="true"' : ''}`, 'act seg1')}</div>`
      + (ch.nbr ? `<p class="mini">Drag ${nbName} to move it; let go and it slides to where the pulls balance, turning to bring opposite charges together. ${btn('shake', 'Shake it loose', '', 'act link')}</p>${read}` : '')
      + `<p class="mini">Model: Coulomb’s law between partial charges plus UFF van der Waals terms, both molecules rigid, in empty space, with no heat motion. It shows which way the forces pull; their size only roughly. For two water molecules it gives about −6 kJ/mol where the measured well is about −21 kJ/mol (13 kJ/mol to pull them apart from rest; Rocher-Casterline et al. 2011), because Gasteiger charges are small.</p>`;
  }
  function stepForces(F, dt) {
    const ch = F.chem, A = ch.live, B = ch.nbr; if (!A || !B || ch.dragging) return;
    /* the step grows while the energy keeps falling and is halved when it rises, so a far neighbour comes in at a visible pace and a
       near one does not rattle in its well */
    let res = null; const steps = ch.settle > 600 ? 0 : 6;
    for (let s = 0; s < steps; s++) {
      res = CHEM.rigidStep(A.mol.atoms, A.mol.d.q, ch.phA, B.mol.atoms, B.mol.d.q, ch.phB, .04, .04, ch.gain || 4);
      ch.gain = ch.eLast !== undefined && res.e.total > ch.eLast + 1e-4 ? Math.max(.25, (ch.gain || 4) * .5) : Math.min(12, (ch.gain || 4) * 1.04); ch.eLast = res.e.total;
    }
    if (steps) { B.dirty = true; ch.settle = res && Math.hypot(...res.F) < .2 && Math.hypot(...res.T) < .2 ? ch.settle + 1 : 0; }
  }
  function readForces(F) {
    const ch = F.chem, A = ch.live, B = ch.nbr; if (!A || !B) { ch.reading = null; return; }
    const e = CHEM.between(A.mol.atoms, A.mol.d.q, ch.phA, B.mol.atoms, B.mol.d.q, ch.phB), hb = CHEM.hbonds(A.mol.atoms, ch.phA, B.mol.atoms, ch.phB);
    let close = 1e9; for (const a of A.mol.atoms) for (const b of B.mol.atoms) close = Math.min(close, Math.hypot(a[1] - b[1], a[2] - b[2], a[3] - b[3]));
    ch.reading = { e, hb, close, settled: ch.settle > 30 && close < 3.6 };
    // hydrogen bonds as dashes
    if (!ch.hbMesh) { const g = new THREE.CylinderGeometry(1, 1, 1, 8, 1); g.translate(0, .5, 0); ch.hbMesh = new THREE.InstancedMesh(g, MD.on ? MD.atomMat(MD.HB, 'plastic') : new THREE.MeshStandardMaterial({ color: 0x9fb0c2 }), 160); ch.hbMesh.frustumCulled = false; ch.hbMesh.userData = { id: 'hbond', priority: 1, info: { title: 'Hydrogen bond', tag: 'Between two molecules', body: '<p>A hydrogen on N, O or F of one molecule, slightly positive, held by the lone pair of an N, O or F on the other. About a tenth as strong as a covalent bond, and the force that holds water together and the two strands of DNA.</p>' } }; ch.holder.add(ch.hbMesh); F.pickables.push(ch.hbMesh); }
    let n = 0; const dash = .2, gap = .13;
    for (const x of hb) {
      const H = x.hIn === 'A' ? A.mol.atoms[x.h] : B.mol.atoms[x.h], Ac = x.hIn === 'A' ? B.mol.atoms[x.a] : A.mol.atoms[x.a], p = new V3(H[1], H[2], H[3]), q = new V3(Ac[1], Ac[2], Ac[3]), L = p.distanceTo(q), k = Math.max(2, Math.round((L + gap) / (dash + gap))), st = L / k;
      for (let t = 0; t < k && n < 160; t++) { const a = p.clone().lerp(q, (t * st + gap / 2) / L), b = p.clone().lerp(q, ((t + 1) * st - gap / 2) / L), d = b.clone().sub(a), l = d.length(); _q.setFromUnitVectors(_up, d.normalize()); _m4.compose(a, _q, new V3(.05, l, .05)); ch.hbMesh.setMatrixAt(n++, _m4); }
    }
    ch.hbMesh.count = n; ch.hbMesh.instanceMatrix.needsUpdate = true; ch.hbMesh.visible = n > 0;
  }

  /* ---------- modes ---------- */
  function liveFromSrc(F) {
    const ch = F.chem, m = ch.src.copy(); m.fc = ch.src.d.E.atoms.map(a => a.fc); m.net = undefined;
    if (ch.live) ch.live.remove();
    ch.live = new LiveView(F, ch.holder, m, 'live'); ch.live.style = ch.style(); ch.live.color = ch.mode === 'forces' ? ch.color : 'cpk'; ch.live.build();
  }
  function showSrc(F, on) {
    const ch = F.chem, g = ch.g; if (!g) return; g.visible = on;
    const ms = [...(g.userData.meshes || []), ...g.children.filter(c => c.userData && c.userData.id === 'bond')];
    ms.forEach(m => { const k = F.pickables.indexOf(m); if (on && k < 0) F.pickables.push(m); if (!on && k >= 0) F.pickables.splice(k, 1); });
    if (F.hbLabel) F.hbLabel.el.style.visibility = on ? '' : 'hidden';
    ch.holder.children.forEach(c => { if (c.userData && c.userData.id === 'hbond' && c !== ch.hbMesh) { c.visible = on; const k = F.pickables.indexOf(c); if (on && k < 0) F.pickables.push(c); if (!on && k >= 0) F.pickables.splice(k, 1); } });
  }
  function setMode(F, mode, selIdx) {
    const ch = F.chem; if (!ch || !ch.src) return; const was = ch.mode; ch.mode = mode;
    if (ch.modeSeg) ch.modeSeg.querySelectorAll('button[data-k]').forEach(b => b.classList.toggle('on', b.dataset.k === mode));
    if (ch.nbr) { ch.nbr.remove(); ch.nbr = null; } if (ch.hbMesh) ch.hbMesh.visible = false; ch.reading = null; ch.joinFrom = null;
    if (mode === 'explore') { if (ch.live) { ch.live.remove(); ch.live = null; } showSrc(F, true); F.atomSet = ch.srcAtomSet; F.info = ch.srcInfo; F.name = ch.srcName; F.blurb = ch.srcBlurb; if (F.molLabel) F.molLabel.el.textContent = ch.src.name; refreshCaption(F); }
    else {
      if (was === 'explore' || !ch.live) liveFromSrc(F);
      else { ch.live.color = mode === 'forces' ? ch.color : 'cpk'; ch.live.dirty = true; }
      showSrc(F, false); F.atomSet = { grp: ch.live.g, atoms: ch.live.mol.atoms };
      if (mode === 'forces') { if (!ch.live.mol.ver) F.info = ch.srcInfo; if (F.molLabel) F.molLabel.el.textContent = ch.live.mol.ver ? ch.live.mol.name || 'Your molecule' : ch.src.name; refreshCaption(F); if (!ch.nbrKind) ch.nbrKind = ch.src.d.M.atoms.length > 60 ? 'water' : 'same'; if (ch.nbrKind !== 'none') setNeighbour(F, ch.nbrKind); }
    }
    modeNote(F);
    const want = mode === 'build' ? ch.secB : mode === 'forces' ? ch.secF : null;
    F.uiEls = (F.uiEls || []).filter(e => e !== ch.secB && e !== ch.secF); if (want) F.uiEls.push(want);
    if (typeof uiFrame !== 'undefined' && uiFrame === F && typeof updateControls === 'function') { uiFrame = null; updateControls(F); }
    if (mode === 'build') { refreshBuild(F); lib(); }
    if (mode === 'forces') renderForces(F);
    ch.ann.key = '';
    if (typeof closeInfo === 'function' && was !== mode) closeInfo();
    if (selIdx != null && mode === 'build') setTimeout(() => reselect(F, selIdx), 0);
    if (mode !== 'explore' && typeof panelShow === 'function') panelShow('chem');
  }
  /* the scene's note says what the picture is now (DESIGN 3.2: it begins with its kind, which MD.kind adds) */
  function modeNote(F) {
    const ch = F.chem, mode = ch.mode;
    if (F.molLabel) F.molLabel.hideFn = () => !!(F.chem && F.chem.mode === 'build');
    F.note = mode === 'build' ? 'a molecule being built by hand. Its shape comes from a simple force field (typical bond lengths, VSEPR angles), not from a measurement or a quantum calculation; it settles as you watch. Colours are the CPK convention.'
      : mode === 'forces' ? `${ch.color === 'charge' ? 'colours show each atom’s partial charge (red negative, blue positive), a code and not real colours.' : 'colours are the CPK convention, not real colours.'} The second molecule moves under forces worked out from partial charges and van der Waals terms, in empty space and without heat motion; the arrow is the dipole.`
      : ch.srcNote;
    refreshCaption(F);
  }
  /* a click on something of ours: in Build and Forces, the click selects and the view stays where it is (no flight to frame it) */
  function picked(F, h) {
    const ch = F.chem; if (!ch) return; const u = h.obj.userData;
    if (ch.mode === 'build' && ch.joinFrom && u.chemView === ch.live && u.id === 'atom') {
      const mol = ch.live.mol, i = mol.atoms.indexOf(ch.joinFrom), j = h.hit.instanceId; ch.joinFrom = null;
      if (i >= 0 && i !== j && !mol.bonds.some(([x, y]) => (x === i && y === j) || (x === j && y === i))) { setTimeout(() => edit(F, m => { const A = m.atoms[i], Bt = m.atoms[j]; m.bonds.push([i, j, 1]); if (ch.autoH) fixAllH(m, [i, j]); return { select: m.atoms.indexOf(A) }; }), 0); }
    }
    if (u.chemView && ch.mode !== 'explore') { if (u.id === 'atom') ch.selAtom = h.hit.instanceId; setTimeout(() => { if (typeof dropClickFraming === 'function') dropClickFraming(); }, 0); }
  }

  /* ---------- dragging: an atom in Build, the neighbour in Forces ---------- */
  let drag = null; const _ray = new THREE.Raycaster(), _nd = new THREE.Vector2(), _pl = new THREE.Plane(), _hitP = new V3();
  function rayPoint(F, x, y, plane, out) { _nd.set(x / W * 2 - 1, -(y / H) * 2 + 1); _ray.setFromCamera(_nd, F.cam); return _ray.ray.intersectPlane(plane, out); }
  if (typeof canvas !== 'undefined') {
    canvas.addEventListener('pointerdown', e => {
      const F = cam.A, ch = F && F.chem; if (!ch || ch.mode === 'explore' || e.button > 0 || (typeof pointers !== 'undefined' && pointers.size)) return;
      const h = pickAt(e.clientX, e.clientY); if (!h || h.frame !== F || !h.hit) return; const u = h.obj.userData;
      if (u.id === 'openbond') {
        if (ch.mode !== 'build' || u.chemView !== ch.live) return;
        e.stopImmediatePropagation(); e.preventDefault(); try { canvas.setPointerCapture(e.pointerId); } catch (_) { }
        drag = { F, v: u.chemView, stub: h.hit.instanceId, x0: e.clientX, y0: e.clientY, moved: false, id: e.pointerId }; return;
      }
      const v = u.chemView; if (!v || u.id !== 'atom' || !((ch.mode === 'build' && v === ch.live) || (ch.mode === 'forces' && v === ch.nbr))) return;
      e.stopImmediatePropagation(); e.preventDefault(); try { canvas.setPointerCapture(e.pointerId); } catch (_) { }
      const wp = v.pos(h.hit.instanceId).applyMatrix4(v.g.matrixWorld), n = new V3(); F.cam.getWorldDirection(n);
      drag = { F, v, i: h.hit.instanceId, x0: e.clientX, y0: e.clientY, moved: false, id: e.pointerId, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(n, wp), last: wp.clone() };
    }, true);
    canvas.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return; const { F, v } = drag, ch = F.chem;
      if (drag.stub != null) { if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) >= 5) drag.moved = true; return; }
      if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 5) return;
      drag.moved = true; ch.dragging = true; lastInput = performance.now();
      if (!rayPoint(F, e.clientX, e.clientY, drag.plane, _hitP)) return;
      const inv = new THREE.Matrix4().copy(v.g.matrixWorld).invert(), a = _hitP.clone().applyMatrix4(inv), b = drag.last.clone().applyMatrix4(inv), dl = a.sub(b); drag.last.copy(_hitP);
      if (v.role === 'nbr') v.mol.atoms.forEach(x => { x[1] += dl.x; x[2] += dl.y; x[3] += dl.z; });
      else { const x = v.mol.atoms[drag.i]; x[1] += dl.x; x[2] += dl.y; x[3] += dl.z; ch.relaxing = true; }
      v.dirty = true; ch.annMoving = true;
    }, true);
    const end = e => {
      if (!drag || e.pointerId !== drag.id) return; const d = drag; drag = null;
      if (d.stub != null) { if (!d.moved && e.type === 'pointerup') addAtSlot(d.F, d.stub); return; }
      d.F.chem.dragging = false; d.F.chem.settle = 0; d.F.chem.eLast = undefined; d.F.chem.gain = 4;
      if (!d.moved && e.type === 'pointerup' && typeof onClick === 'function') onClick(e.clientX, e.clientY, e.pointerType === 'touch', e.timeStamp);
    };
    canvas.addEventListener('pointerup', end, true); canvas.addEventListener('pointercancel', end, true);
    document.addEventListener('click', e => {
      const b = e.target.closest && e.target.closest('[data-chem]'); if (!b || b.disabled) return; const F = cam.A; if (!F || !F.chem) return;
      const a = b.dataset.chem; e.preventDefault();
      if (['add', 'el', 'fc', 'del', 'join', 'order', 'unbond', 'twist', 'mode', 'neighbour', 'shake', 'color', 'dipole'].includes(a)) act(F, a, b); else bAct(F, a);
    });
    addEventListener('keydown', e => { if (e.key === 'Escape') { const F = cam.A; if (F && F.chem && F.chem.joinFrom) F.chem.joinFrom = null; } });
  }

  /* ---------- each frame ---------- */
  function tick(F, dt) {
    const ch = F.chem; if (!ch || !ch.src) return;
    if (F.molLabel && !F.molLabel.hideFn) F.molLabel.hideFn = () => !!(F.chem && F.chem.mode === 'build');   // the name over the molecule stays clear of the open bonds while building
    if (ch.mode !== 'explore' && F._pkB) F._pkB.ok = false;   // atoms move, appear and go here every frame: the pick's bound for the whole scene (pkFrameSphere, js/engine.js) is not trusted
    if (ch.pendingStart && cam.A === F && F.C && !(typeof fly !== 'undefined' && fly)) { const s = ch.pendingStart; ch.pendingStart = null; ch.started = true; setMode(F, 'build'); bAct(F, 'start:' + s); }
    if (ch.mode === 'build' && ch.live && !ch.dragging && ch.live.mol.atoms.length) {
      const A = ch.live.mol.atoms, c = [0, 0, 0]; A.forEach(a => { c[0] += a[1]; c[1] += a[2]; c[2] += a[3]; });
      const k = Math.min(1, dt * 2.5) / A.length, L = Math.hypot(...c) / A.length;
      if (L > .02) { A.forEach(a => { a[1] -= c[0] * k; a[2] -= c[1] * k; a[3] -= c[2] * k; }); ch.live.dirty = true; ch.annMoving = true; lastInput = performance.now(); }
    }
    if (ch.mode === 'build' && ch.live && (ch.relaxing || ch.dragging)) {
      const v = ch.live, mol = v.mol, ff = mol.ff(), P = new Float64Array(mol.atoms.length * 3); mol.atoms.forEach((a, i) => { P[3 * i] = a[1]; P[3 * i + 1] = a[2]; P[3 * i + 2] = a[3]; });
      ch.relaxSt = ch.relaxSt || {}; const fixed = drag && drag.v === v && drag.moved ? new Set([drag.i]) : null;
      const r = CHEM.relax(ff, P, 12, .08, fixed, ch.relaxSt);
      mol.atoms.forEach((a, i) => { a[1] = P[3 * i]; a[2] = P[3 * i + 1]; a[3] = P[3 * i + 2]; });
      v.dirty = true; ch.annMoving = true; if (!ch.dragging && r.gmax < .5) { ch.relaxing = false; ch.relaxSt = null; }
      lastInput = performance.now();
    }
    if (ch.mode === 'forces' && ch.nbr) { stepForces(F, dt); const now = performance.now(); if (!ch.readT || now - ch.readT > 250) { ch.readT = now; readForces(F); renderForces(F); } if (ch.settle < 600) lastInput = now; }
    [ch.live, ch.nbr].forEach(v => { if (v) v.sync(); });
    // the ring round a selected atom of ours follows it as it moves
    if (typeof selHit !== 'undefined' && selHit && selHit.frame === F && selHit.obj.userData.chemView && selHit.hit) { const v = selHit.obj.userData.chemView; if (selHit.obj.userData.id === 'atom' && selHit.hit.instanceId < v.mol.atoms.length) selHit.selP = v.pos(selHit.hit.instanceId).applyMatrix4(v.g.matrixWorld).add(F.C); }
    const now = performance.now(); if (!ch.annT || now - ch.annT > (ch.annMoving ? 200 : 0)) { ch.annT = now; annFor(F, ch); }
  }

  /* ---------- hooks from FT.mol ---------- */
  function built(F, o, x) {
    ensureEl();
    F.chem = { mode: 'explore', holder: x.holder, style: x.style, color: 'charge', showDipole: true, autoH: store.get('chemAutoH', true), pen: store.get('chemPen', 'C'), o, undo: [], ann: { objs: [], labels: [], key: '' } };
    const ch = F.chem;
    ch.modeSeg = seg([['explore', 'Explore'], ['forces', 'Forces'], ['build', 'Build']], 'explore', k => setMode(F, k));
    ch.modeSeg.classList.add('chemModes'); ch.modeSeg.title = 'Explore the molecule, see the forces between molecules, or build your own';
    ch.secB = document.createElement('div'); ch.secB.dataset.sec = 'Build a molecule'; ch.secB.dataset.secKey = 'chemBuild'; ch.secB.dataset.secOpen = 'always'; ch.secB.className = 'chemSec';
    ch.secF = document.createElement('div'); ch.secF.dataset.sec = 'Forces between molecules'; ch.secF.dataset.secKey = 'chemForces'; ch.secF.dataset.secOpen = 'always'; ch.secF.className = 'chemSec';
    ch.sel = (F.uiEls || []).find(e => e.classList && e.classList.contains('molsel')) || null;
    const u0 = F.update; F.update = function (dt, t) { if (u0) u0.call(this, dt, t); tick(F, dt); };
  }
  function loaded(F, x) {
    const ch = F.chem; if (!ch) return; ensureEl();
    const net = molFormula(x.M.formula).charge, keep = ch.src && ch.src.id === x.id && ch.mode !== 'explore' && ch.live;   // the same molecule drawn in the other style: what is being built or watched stays
    ch.src = new Mol(x.atoms, x.bonds, { id: x.id, name: x.M.name, qSrc: x.atoms.map(a => a[4] || 0), net }); ch.g = x.g; ch.srcAtomSet = F.atomSet; ch.srcV = srcView(F, ch);
    ch.src.fc = ch.src.d.E.atoms.map(a => a.fc);
    // Explore's own meshes get the fuller cards
    (x.g.userData.meshes || []).forEach(m => { const u = m.userData; u.infoFn = h => atomCard(F, ch.srcV, u.atomIx(h.hit.instanceId)); u.tipFn = h => atomTip(ch.srcV, u.atomIx(h.hit.instanceId)); });
    x.g.children.forEach(m => { const u = m.userData; if (u && u.id === 'bond' && u.bondIx) { u.infoFn = h => bondCard(F, ch.srcV, u.bondIx(h.hit.instanceId)); u.tipFn = h => bondTip(ch.srcV, u.bondIx(h.hit.instanceId)); } });
    // the molecule's card: the forces it takes part in
    try {
      const fh = forcesHtml(ch.src, x.id); x.info.body += fh.html; if (fh.dip) x.info.facts.push(['Dipole moment', fh.dip]);
    } catch (e) { console.warn('chem: forces for', x.id, e); }
    ch.srcInfo = x.info; ch.srcName = F.name; ch.srcBlurb = F.blurb; ch.srcNote = F.note; ch.ann.key = ''; clearAnn(F, ch); ch.hbMesh = null;
    if (keep) {
      [ch.live, ch.nbr].forEach(v => { if (!v) return; x.holder.add(v.g); v.style = x.style; v.build(); });
      showSrc(F, false); F.atomSet = { grp: ch.live.g, atoms: ch.live.mol.atoms };
      if (ch.mode === 'build') refreshBuild(F); else { if (ch.live.mol.ver) refreshBuildInfo(F); renderForces(F); }
      return;
    }
    if (ch.mode !== 'explore') { const m = ch.mode; ch.mode = 'explore'; if (ch.live) { ch.live.remove(); ch.live = null; } setMode(F, m); }
    if (ch.o && ch.o.start && !ch.started) ch.pendingStart = ch.o.start;   // opened to build from one atom (buildFrom): begins once the flight there lands (tick)
  }
  /* "Build a molecule from this atom", from an atom's scene: a molecule scene opens in Build, holding that one atom */
  function buildFrom(sym) {
    if (typeof FR === 'undefined' || !FR.park || typeof placeChild !== 'function') return;
    if (typeof closeInfo === 'function') closeInfo();
    FR.park.ensure();
    placeChild(FR.park, new Frame({ type: 'mol', name: `Molecule from one ${nm(sym)} atom`, unit: 1e-10, radius: 30, r1: 2e-8, spawnD: 1e-9, pos: new V3(1.2, .01, 1.4), opts: { mol: 'water', start: sym } }), 1.3e-9);
  }
  /* the atom scene's panel gets a section that starts a molecule with its atom (js/atom.js calls this while it builds) */
  function atomBuilt(F, S) {
    const sec = uiEl(document.createElement('div')); sec.className = 'chemSec'; sec.dataset.sec = 'Build a molecule'; sec.dataset.secKey = 'chemFromAtom';
    const draw = () => { sec.innerHTML = `<p>Start a molecule with this ${nm(S.el)} atom, then add atoms to its open bonds one at a time and watch the shape settle.</p><div class="carow"><button type="button" class="act" data-buildfrom="1">Build a molecule from this atom</button></div>`; };
    draw(); sec.addEventListener('click', e => { if (e.target.closest('[data-buildfrom]')) buildFrom(S.el); });
    sec.addEventListener('pointerenter', draw);   // the element can change in the scene (its picker)
  }
  return { built, loaded, buildFrom, atomBuilt, openSlots, Mol, LiveView, setMode, act: (a, el) => { const F = cam.A; if (F && F.chem) act(F, a, el); }, bAct: a => { const F = cam.A; if (F && F.chem) bAct(F, a); } };
})();
