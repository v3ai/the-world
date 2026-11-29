// Builds the search index from the app's own data.
//   node tools/search/build.mjs            (from the repo root; the venv node is fine)
// Reads:  data/molecules_all.json, data/crystals.json, data/elements.json, data/nodes/*, data/knowledge/nodes.json,
//         data/trails/*, data/labs/*_presets.json, data/solar.json, tools/search/snapshot.json (what the running app can fly to;
//         regenerate with tools/search/snapshot.py), tools/search/aliases_src.txt (curated), data/search/overrides.txt (hand additions)
// Writes: data/search/index.json   (one record per thing that can be found)
//         data/search/aliases.json (the merged, validated everyday-word table; every entry names its source)
// Fails (exit 1) when an alias points at an id that does not exist, has no source, or a source is unknown.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '..', '..');
const require = createRequire(import.meta.url);
const SC = require(path.join(root, 'js', 'search.js'));
const J = f => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
const exists = f => fs.existsSync(path.join(root, f));

// ---------- inventory ----------
const snap = J('tools/search/snapshot.json');
const nodes = []; J('data/nodes/manifest.json').forEach(f => J('data/nodes/' + f).forEach(n => nodes.push(n)));
const NODE = Object.fromEntries(nodes.map(n => [n.id, n]));
const kn = J('data/knowledge/nodes.json');
const mols = J('data/molecules_all.json').index, crystals = J('data/crystals.json'), elements = J('data/elements.json');
const solar = J('data/solar.json');
const trailFiles = J('data/trails/manifest.json').files || J('data/trails/manifest.json');
const trails = (Array.isArray(trailFiles) ? trailFiles : trailFiles.files).map(f => J('data/trails/' + f));
const labPresets = [['circuit', 'Circuit Lab', J('data/labs/circuit_presets.json')], ['device', 'Semiconductor Device Lab', J('data/labs/device_presets.json')]];

const first = (s, n = 118) => { s = String(s || '').replace(/\s+/g, ' ').trim(); const m = s.match(/^.{20,}?[.!?](\s|$)/); let o = m ? m[0].trim() : s; if (o.length > n) o = o.slice(0, n - 1).replace(/\s+\S*$/, '') + '…'; return o; };
const stripParen = t => t.replace(/\s*\([^)]*\)/g, '').trim();
const parens = t => [...t.matchAll(/\(([^)]*)\)/g)].map(m => m[1]);

const E = []; const add = e => { E.push(e); return e; };

// elements
elements.forEach(el => add({ id: 'el:' + el.symbol, c: 'el', g: 'model', t: el.name, sy: el.symbol, z: el.Z, s: first(el.summary) }));
// molecules
const molAlt = (m) => {
  const a = new Set(); parens(m.name).forEach(p => { if (!/^zwitterion|^gas-phase|one isoprene|hydrogen phosphate|protoporphyrin|cyclic|^T4$/i.test(p)) a.add(p); });
  let b = stripParen(m.name); a.add(b);
  const b2 = b.replace(/^(L|D|DL)-/i, '').replace(/^(alpha|beta)-D-/i, ''); if (b2 && b2 !== b) a.add(b2);
  b = b.replace(/ ion$/i, ''); a.add(b);
  if (/^aa_/.test(m.id)) a.add(m.id.slice(3));
  const dn = m.name.replace(/\s*\([^)]*\)/g, ''); a.add(dn);
  a.delete(m.name); return [...a].filter(x => x && x.length > 1);
};
const DN = { glucose_alpha: 'Glucose (alpha form)', glucose_beta: 'Glucose (beta form)', fructose: 'Fructose', galactose: 'Galactose' };
mols.forEach(m => add({ id: 'mol:' + m.id, dn: DN[m.id], c: 'mol', g: 'model', t: m.name, f: m.formula, a: molAlt(m), s: `${m.category || 'molecule'}, ${m.mw ? m.mw.toFixed(1) + ' g/mol' : ''}`.replace(/, $/, '') }));
crystals.forEach(x => add({ id: 'crystal:' + x.id, c: 'crystal', g: 'model', t: x.name, f: x.formula, a: parens(x.name).concat([stripParen(x.name)]).filter(Boolean), s: first(x.notes) }));
// topic cards
const modelKind = k => !k ? '' : k === 'tear' ? 'phone' : /^via:/.test(k) ? modelKind(k.slice(4)) : k === 'place' ? 'place' : k === 'mol' ? 'molecule' : k === 'crystal' ? 'crystal' : k === 'thing' ? 'park' : k === 'atom' ? 'atom' : 'body';
const PLACE_NAME = { park: 'Greenwich Park', human: 'the human body', skin: 'your skin', cell: 'a cell', dna: 'DNA', base_pair: 'a base pair', atom: 'an atom', earth: 'Earth', leaf: 'a leaf', pond: 'the pond', soil: 'the soil', air: 'the air' };
const MOLT = Object.fromEntries(mols.map(m => [m.id, ({ glucose_alpha: 'glucose (alpha form)', glucose_beta: 'glucose (beta form)', fructose: 'fructose', galactose: 'galactose' })[m.id] || m.name.replace(/\s*\([^)]*\)/g, '')])), CRT = Object.fromEntries(crystals.map(c => [c.id, c.name.replace(/\s*\([^)]*\)/g, '')]));
const tearSet = new Set(snap.tear);
nodes.forEach(n => {
  if (/^at_el_/.test(n.id)) return; // elements come from elements.json
  const sk = snap.nodes[n.id]; let mk = modelKind(sk), wh = '';
  if (mk === 'phone' && /^sm_/.test(n.id)) mk = 'particle';
  else if (sk === 'tear' && !tearSet.has(n.id)) { mk = 'via'; const t = n.where && tearSet.has(n.where) ? n.where : n.hotspot && n.hotspot.of; wh = ((NODE[t] || {}).title || t) + ' in your phone'; }
  else if (mk === 'place') wh = PLACE_NAME[(n.where || '').replace('place:', '')] || '';
  else if (mk === 'molecule') wh = 'the ' + (MOLT[(n.where || '').slice(4)] || 'molecule') + ' molecule';
  else if (mk === 'crystal') wh = 'a crystal of ' + (CRT[(n.where || '').slice(8)] || 'it').toLowerCase();
  else if (/^via:/.test(sk || '')) { mk = 'via'; wh = (NODE[n.where] || {}).title || ''; }
  // a topic card that merely stands in a generic place (the pond, the park, a cell, DNA ...) is a card that also flies there, not a model of the thing
  const proxy = mk === 'place' || (mk === 'via' && /^via:place/.test(sk || '') );
  const e = { id: 'node:' + n.id, c: 'node', g: mk && !proxy ? 'model' : 'card', t: n.title, s: first(n.summary || (n.layers && n.layers.basics)) };
  if (mk) e.m = mk; if (wh) e.wh = wh; if (n.kind) e.k = n.kind;
  add(e);
});
kn.forEach(n => add({ id: 'kn:' + n.id, c: 'kn', g: 'card', t: n.title, s: first(n.basics), k: 'knowledge' }));
// places: landmarks, planets, moons, park things
const LM_SKIP = new Set(['Brain', 'Heart', 'Skin', 'Your brain', 'Your heart', 'Your phone', 'Phone processor', 'CPU core', 'Your skin', 'Oxygen atom', 'Honey bee (14 mm)', 'Proton', 'Transistor', 'Logic gates']);
const LM_CARD = { 'The Sun': ['sun'], 'Earth': ['earthPlanet', 'earth'], 'Black hole Sgr A*': ['sgr', 'sgra'], 'Milky Way': ['milkyway', 'mw'] };
// the word a row shows for what it is (js/search.js describe): what the thing IS, never a guess from its subtitle
const LM_KIND = { 'The Sun': 'Star', 'Earth': 'Planet', 'Earth & Moon': 'Planet and moon', 'Black hole Sgr A*': 'Black hole', 'Milky Way': 'Galaxy', 'Nearest stars': 'Stars', 'Local stars': 'Stars', 'Inner planets': 'Planets', 'Solar system (to Neptune)': 'Planetary system', 'Inside the Sun (cut-away)': 'Star', "The Sun's core": 'Star', 'Local Group': 'Group of galaxies', 'Cosmic web': 'Structure of the universe', 'Observable universe': 'The universe', 'Oort cloud': 'Cloud of comets', 'DNA': 'Molecule', 'Base pair (molecule)': 'Molecule', 'Oxygen nucleus': 'Nucleus', 'Skin cell': 'Cell', 'You': 'Person', 'Greenwich Park': 'Park', 'London': 'City', 'Standard Model': 'Particles', 'Pond': 'In the park', 'Soil block': 'In the park', 'European robin (14 cm)': 'In the park' };
snap.landmarks.forEach(l => { if (LM_SKIP.has(l.label)) return; add({ id: 'lm:' + l.label, c: 'lm', g: 'model', t: l.label.replace(/ \(\d+ mm\)/, ''), s: 'A place on the scale', ko: LM_KIND[l.label] || 'Place', card: LM_CARD[l.label] }); });
const PLANETS = ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto', 'Ceres', 'Eris', 'Haumea', 'Makemake'];
PLANETS.forEach(p => { const b = solar.find(s => s.name === p); add({ id: 'pl:' + p, c: 'pl', g: 'model', t: p, s: p === 'Ceres' || p === 'Eris' || p === 'Haumea' || p === 'Makemake' || p === 'Pluto' ? 'Dwarf planet' : 'Planet', ko: p === 'Ceres' || p === 'Eris' || p === 'Haumea' || p === 'Makemake' || p === 'Pluto' ? 'Dwarf planet' : 'Planet', card: [p.toLowerCase()], rkm: b && b.radius_km }); });
solar.filter(b => b.parent && b.parent !== 'Sun' && b.name !== 'Moon').forEach(b => add({ id: 'pl:' + b.name, c: 'pl', g: 'model', t: b.name, s: `Moon of ${b.parent}`, ko: 'Moon', parent: b.parent, rkm: b.radius_km, card: ['moon_' + b.name] }));
add({ id: 'pl:Moon', c: 'pl', g: 'model', t: 'The Moon', s: "Earth's Moon", ko: 'Moon', card: ['moon'] });
add({ id: 'pl:ISS', c: 'pl', g: 'model', t: 'International Space Station', s: 'A crewed laboratory orbiting Earth', ko: 'Space station', card: ['iss'] });
add({ id: 'pl:Exohosts', c: 'pl', g: 'model', t: 'Stars with planets', s: 'The stars near the Sun known to have planets, from NASA\'s Exoplanet Archive', ko: 'Stars', card: ['exohosts'] });
[['Dog', 'dog'], ['Tree', 'tree'], ['Flowers', 'flower'], ['Honeybee', 'bee'], ['Mushroom', 'mushroom'], ['Bird', 'bird'], ['Cloud', 'cloud']].forEach(([t, k]) => add({ id: 'pl:' + t, c: 'pl', g: 'model', t, s: 'In Greenwich Park', ko: 'In the park', card: [k] }));
add({ id: 'pl:Air', c: 'pl', g: 'model', t: 'Air', s: 'In Greenwich Park: what the air is made of', ko: 'In the park', card: ['air'] });
add({ id: 'pl:Soil', c: 'pl', g: 'model', t: 'Soil and rock', s: 'In Greenwich Park: down into the soil', ko: 'In the park', card: ['soil'] });
// the galaxies the Local Group view draws at their catalogued places (js/world_space.js, FT.localgroup: within 3.1 Mpc): each can be flown to
J('data/galaxies.json').filter(g => g.dist_mpc <= 3.1 && g.name !== 'Milky Way').forEach(g => add({ id: 'gx:' + g.name, c: 'gx', g: 'model', t: g.name, ko: 'Galaxy', s: `A galaxy, ${g.group === 'Local Group' ? 'in the Local Group' : 'near the Local Group'}`, ra: g.ra_deg, dec: g.dec_deg, mpc: g.dist_mpc, kpc: g.diam_kpc }));
add({ id: 'act:ptable', c: 'act', g: 'model', t: 'Periodic table of the elements', s: 'Choose any element and fly to its atom' });
// trails and labs
trails.forEach(t => add({ id: 'trail:' + t.id, c: 'trail', g: 'trail', t: t.question, kw: t.keywords || [], s: first(t.teaser), n: (t.stops || []).length, min: t.minutes }));
labPresets.forEach(([lab, name, presets]) => presets.forEach(p => add({ id: `lab:${lab}/${p.id}`, c: 'lab', g: 'lab', t: p.title || p.name || p.id, s: name })));

// ids that the snapshot calls "model" only because the topic is placed at a loosely related part: show them as cards in search
const FORCE_CARD = new Set();
const forceFile = path.join(root, 'tools/search/force_card.txt');
if (fs.existsSync(forceFile)) fs.readFileSync(forceFile, 'utf8').split('\n').map(s => s.replace(/#.*/, '').trim()).filter(Boolean).forEach(id => FORCE_CARD.add(id));
E.forEach(e => { if (e.c === 'node' && FORCE_CARD.has(e.id.slice(5))) { e.g = 'card'; delete e.m; e.fc = 1; } });

// ---------- what a flight really does ----------
// tools/search/snapshot.py runs the app's own goToNode1 with the camera stubbed and records whether each card moves the camera (snap.flies).
// A row's words ("Fly to ...", "No 3D model yet") are decided from that record, not from a guess about where the card is placed, and the build
// refuses to run on a snapshot that does not know every card.
{
  const stale = nodes.filter(n => !/^at_el_/.test(n.id) && snap.flies && snap.flies[n.id] === undefined);
  if (!snap.flies || stale.length) { console.error(`tools/search/snapshot.json is out of date: ${snap.flies ? stale.length + ' cards are not in it (for example ' + stale.slice(0, 3).map(n => n.id).join(', ') + ')' : 'it has no flight record'}. Run tools/search/snapshot.py against the running app, then build again.`); process.exit(1); }
  let fixed = [];
  E.forEach(e => {
    if (e.c !== 'node') return; const id = e.id.slice(5), fl = snap.flies[id]; if (fl === undefined) return;
    if (fl === -1) { console.error(`goToNode1(${id}) throws in the app`); process.exit(1); }
    if (fl === 1 && e.g === 'card' && !e.m && !e.fc) { e.g = 'model'; e.m = 'goto'; fixed.push(id + ' flies but was listed as a card'); }
    if (fl === 0 && e.g === 'model') { e.g = 'card'; delete e.m; delete e.wh; fixed.push(id + ' does not fly but was listed as a model'); }
  });
  if (fixed.length) console.log(`flight record corrected ${fixed.length} rows: ${fixed.slice(0, 4).join('; ')}`);
}
// things that stand somewhere other than the park (the lithium-ion cell stands in the phone): their rows say where
{
  const idx = J('data/things/index.json').things, where = { phone: 'your phone', body: 'the body', earth: 'a place on Earth', orbit: 'orbit' };
  idx.forEach(t => {
    const def = J(`data/things/${t.id}/thing.json`), pl = t.placements && t.placements[0] || {}, at = pl.in ? String(pl.in).split(':')[0] : 'park'; if (at === 'park') return;
    const ids = new Set([def.node, ...(def.answers || []), ...def.parts.map(p => p.node), ...(def.hotspots || []).map(h => h.node)].filter(Boolean));
    E.forEach(e => { if (e.c === 'node' && ids.has(e.id.slice(5)) && e.g === 'model' && (e.m === 'park' || e.m === 'goto')) { e.m = 'thing'; e.wh = at === 'phone' ? `your phone's ${String(def.label || def.title).toLowerCase()}` : `${String(def.title).toLowerCase()} in ${where[at] || at}`; } });
  });
}
// a thing that has a stop on the scale ruler (the pond, the robin, the soil block, the bee) is ONE row, its card: choosing it flies the ruler's flight (the framing the ruler uses),
// and the ruler's own entry is not listed a second time
{
  J('data/things/index.json').things.forEach(t => {
    const def = J(`data/things/${t.id}/thing.json`); if (!def.ruler) return;
    const e = E.find(x => x.id === 'node:' + def.node), li = E.findIndex(x => x.id === 'lm:' + def.ruler.label);
    if (e && li >= 0) { e.rl = def.ruler.label; E.splice(li, 1); }
  });
}
// tissue close-ups: the scene files, the cards that belong to them, and the part whose "look inside" leads into each.
// A scene is {key: 'tissue2:<id>' (data/things/tissues) | 'tissue:<kind>' (js/nodes.js, FT.tissue), node: its own card, host: a card that flies to the part that leads into it}.
// The hosts are read from the descent tables (data/descent/materials.json and assign/*.json), the human body first, then the organ views, then the things;
// tools/search/scene_hosts.txt overrides one, tools/search/scene_cards.txt adds the cards that open a scene besides its own.
const SCENES = [];
{
  const MAT = J('data/descent/materials.json'), M = MAT.materials, flies = id => snap.flies[id] === 1;
  const TISSUE_NODE = { cardiac: 'cardiac_muscle_tissue', skeletal: 'skeletal_muscle_tissue', smooth: 'smooth_muscle_tissue', blood: 'blood_tissue', bone: 'bone_tissue', cartilage: 'cartilage_tissue', adipose: 'adipose_tissue', nervous: 'nervous_tissue', epithelium: 'epithelial_tissue' };   // as js/descent.js
  const matScene = {};   // material -> [scene key]
  Object.keys(M).forEach(k => (M[k].inside || []).forEach(c => {
    const sc = typeof c.scene === 'string' ? c.scene : c.scene && c.scene.type ? c.scene.type + ':' + (c.scene.id || c.scene.kind || '') : '';
    if (/^tissue2?:./.test(sc) && !(c.scene && c.scene.variant)) (matScene[k] = matScene[k] || []).push(sc);
  }));
  const hostsOf = {}; const addHost = (key, node, why, thing) => { if (node && NODE[node] && flies(node)) (hostsOf[key] = hostsOf[key] || []).push({ node, why, thing }); };
  const things = J('data/things/index.json').things.map(t => t.id), partNode = {}, thingTitle = {};
  things.forEach(t => { const def = J(`data/things/${t}/thing.json`); partNode[t] = Object.fromEntries(def.parts.map(p => [p.id, p.node])); thingTitle[t] = String(def.title || def.label || t).toLowerCase(); def.parts.forEach(p => { if (p.deeper && p.deeper.type === 'tissue2') addHost('tissue2:' + p.deeper.id, p.node, `${t}.${p.id} deeper`, t); }); });
  ['body', 'organ'].concat(things).forEach(k => {
    if (!exists(`data/descent/assign/${k}.json`)) return; const a = J(`data/descent/assign/${k}.json`);
    Object.entries(a.ids || {}).forEach(([pid, m]) => (matScene[typeof m === 'string' ? m : ''] || []).forEach(sc => addHost(sc, partNode[k] ? partNode[k][pid] : pid, `${k}.${pid} -> ${m}`, partNode[k] ? k : '')));
    Object.entries(a.nodes || {}).forEach(([nid, m]) => (matScene[typeof m === 'string' ? m : ''] || []).forEach(sc => addHost(sc, nid, `${k} node ${nid} -> ${m}`, partNode[k] ? k : '')));
  });
  const lines = f => exists(f) ? fs.readFileSync(path.join(root, f), 'utf8').split('\n').map(l => l.replace(/#.*/, '').trim()).filter(Boolean) : [];
  const HOST_OVERRIDE = {}; lines('tools/search/scene_hosts.txt').forEach(l => { const [a, b] = l.split(/\s*=>\s*/); if (b === 'none') { HOST_OVERRIDE[a] = null; return; } if (!NODE[b] || !flies(b)) { console.error('scene_hosts.txt: ' + b + ' is not a card that flies'); process.exit(1); } HOST_OVERRIDE[a] = b; });
  const EXTRA = {}; lines('tools/search/scene_cards.txt').forEach(l => { const [a, b] = l.split(/\s*=>\s*/); EXTRA[a] = b.split(/[ ,]+/).filter(Boolean); EXTRA[a].forEach(c => { if (!NODE[c]) { console.error('scene_cards.txt: unknown card ' + c); process.exit(1); } }); });
  const keys = new Set(); Object.values(matScene).forEach(l => l.forEach(k => keys.add(k)));
  fs.readdirSync(path.join(root, 'data/things/tissues')).filter(f => /\.json$/.test(f)).forEach(f => keys.add('tissue2:' + f.replace(/\.json$/, '')));
  [...keys].sort().forEach(key => {
    const [type, id] = key.split(':'); let node, title;
    if (type === 'tissue2') { const d = J(`data/things/tissues/${id}.json`); node = d.node; title = d.title; } else { node = TISSUE_NODE[id]; title = node && NODE[node] && NODE[node].title; }
    const host = HOST_OVERRIDE[key] === null ? [] : HOST_OVERRIDE[key] ? [{ node: HOST_OVERRIDE[key], why: 'scene_hosts.txt', thing: (hostsOf[key] || []).find(h => h.node === HOST_OVERRIDE[key])?.thing }] : hostsOf[key] || [];
    if (!host.length || !node || !NODE[node]) return;
    SCENES.push({ key, title, node, host: host[0].node, thing: host[0].thing ? thingTitle[host[0].thing] : '', why: host[0].why, cards: [node].concat(EXTRA[key] || []).filter(c => NODE[c]) });
  });
  console.log(`tissue close-ups: ${SCENES.length} scenes with a way in`);
  const taken = new Set();
  SCENES.forEach(sc => sc.cards.forEach(c => {
    const e = E.find(x => x.id === 'node:' + c); if (!e || e.g === 'model' || taken.has(c) || c === sc.host) return;   // a card that already flies somewhere keeps that
    taken.add(c); e.g = 'model'; e.m = 'scene'; e.sc = sc.key; e.via = sc.host; e.wh = sc.title; if (sc.thing) { e.ht = sc.thing; e.hv = String((NODE[sc.host] || {}).title || '').toLowerCase(); } delete e.fc;
  }));
}
// cell models (data/cells, js/cells.js): a cell's card, and the general card for that kind of cell, fly into the man's organ that holds one
// (CELLS.openIn). Only cells whose organ has a view: blood cells in the heart, the cortex's cells in the brain, the liver's, the lung's. (The heart
// muscle cell is left to the cardiac muscle close-up, which a search for it should find first.)
{
  /* where in the organ (metres from the organ view's middle, a few millimetres behind its cut, so the cut face is not in front of the cell): points
     tested against the man's meshes (inside the tissue, or for blood inside the left ventricle's cavity); the cortex point is 1.5 mm under the surface */
  const SPOT = { cortex: ['brain', [-0.053, 0.0345, -0.0049], "brain's cortex"], blood: ['heart', [0.03, -0.015, -0.004], "blood in the heart's left ventricle"],
    liver: ['liver', [-0.01, 0, -0.004], 'liver'], lung: ['lung_r', [0.02, 0.06, -0.004], 'right lung'] };
  const CELL_HOST = { neuron_pyramidal: 'cortex', astrocyte: 'cortex', red_blood_cell: 'blood', neutrophil: 'blood', lymphocyte_t: 'blood', lymphocyte_b: 'blood', platelet: 'blood',
    hepatocyte: 'liver', type2_pneumocyte: 'lung', alveolar_macrophage: 'lung' };
  const GENERAL = { red_blood_cell: ['red_blood_cell'], neuron_pyramidal: ['neuron'], platelet: ['platelet'], neutrophil: ['neutrophil'], hepatocyte: ['hepatocyte'] };
  let n = 0;
  Object.entries(CELL_HOST).forEach(([spec, spot]) => { const [organ, at, word] = SPOT[spot];
    if (!exists(`data/cells/${spec}.json`)) return;
    ['cell_' + spec, ...(GENERAL[spec] || [])].forEach(c => {
      const e = E.find(x => x.id === 'node:' + c); if (!e || (e.g === 'model' && e.m !== 'place' && e.m !== 'via')) return;   // a card that already flies to its own model keeps it
      e.g = 'model'; e.m = 'cell'; e.cs = spec; e.org = organ; e.at = at; e.wh = word; delete e.fc; n++;
    });
  });
  console.log(`cell models: ${n} cards fly into an organ`);
}
const byId = new Map(E.map(e => [e.id, e]));
if (byId.size !== E.length) { const seen = new Set(); E.forEach(e => { if (seen.has(e.id)) console.error('duplicate entity id', e.id); seen.add(e.id); }); process.exit(1); }

// ---------- aliases ----------
const sources = {}; const aliases = []; const problems = [];
const resolveTarget = t => { t = t.trim(); if (byId.has(t)) return t; if (byId.has('node:' + t)) return 'node:' + t; return null; };
function parseFile(rel, label, pass) {
  if (!exists(rel)) return;
  fs.readFileSync(path.join(root, rel), 'utf8').split('\n').forEach((raw, i) => {
    const line = raw.trim(); if (!line || line[0] === '#') return;
    const where = `${rel}:${i + 1}`;
    if (line[0] === '@') { if (pass === 2) return; const m = line.match(/^@src\s+(\S+)\s*\|\s*(.*?)\s*\|\s*(\S*)\s*$/); if (!m) { problems.push(`${where}: bad @src line`); return; } sources[m[1]] = { text: m[2], url: m[3] }; return; }
    if (pass === 1) return;
    const [lhs, rhsAll] = line.split('=>'); if (rhsAll === undefined) { problems.push(`${where}: no "=>"`); return; }
    const parts = rhsAll.split('//').map(s => s.trim()); const tl = parts.shift();
    const a = { q: lhs.split(',').map(s => s.trim()).filter(Boolean), t: [], from: label };
    tl.split(',').map(s => s.trim()).filter(Boolean).forEach(t => { const r = resolveTarget(t); if (!r) problems.push(`${where}: unknown target "${t}"`); else a.t.push(r); });
    parts.forEach(p => {
      let m;
      if ((m = p.match(/^src:\s*(.+)$/))) a.src = m[1].split(/[ ,]+/).filter(Boolean);
      else if ((m = p.match(/^near:\s*(.+)$/))) a.near = m[1].split(',').map(s => resolveTarget(s)).filter(Boolean);
      else if ((m = p.match(/^hint:\s*(.+)$/))) a.hint = m[1];
      else if (p) a.note = p;
    });
    if (!a.q.length || !a.t.length) { problems.push(`${where}: empty alias or no valid target`); return; }
    if (!a.src || !a.src.length) problems.push(`${where}: no src`);
    else a.src.forEach(s => { if (!sources[s]) problems.push(`${where}: unknown source "${s}"`); });
    a.where = where; aliases.push(a);
  });
}
const FILES = [['tools/search/aliases_src.txt', 'curated']].concat(fs.readdirSync(path.join(root, 'tools/search')).filter(f => /^aliases_src_.*\.txt$/.test(f)).sort().map(f => ['tools/search/' + f, 'curated']), [['data/search/overrides.txt', 'overrides']]);
[1, 2].forEach(pass => FILES.forEach(([f, l]) => parseFile(f, l, pass)));

if (problems.length) { console.error(problems.join('\n')); console.error(`${problems.length} problem(s); nothing written`); process.exit(1); }

// every alias phrase, normalised exactly as the runtime does, must be non-empty
let phraseCount = 0; aliases.forEach(a => { a.q.forEach(p => { if (!SC.contentTokens(p).length) problems.push(`${a.where}: phrase "${p}" has no content`); }); phraseCount += a.q.length; });
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }

const used = new Set(); aliases.forEach(a => a.t.forEach(t => used.add(t)));
fs.mkdirSync(path.join(root, 'data/search'), { recursive: true });
fs.writeFileSync(path.join(root, 'data/search/index.json'), JSON.stringify({ v: 1, e: E }));
const out = { v: 1, note: 'Generated by tools/search/build.mjs from tools/search/aliases_src*.txt and data/search/overrides.txt. Do not edit by hand.', sources, aliases: aliases.map(a => { const o = { q: a.q, t: a.t }; if (a.near) o.near = a.near; if (a.note) o.note = a.note; if (a.hint) o.hint = a.hint; o.src = a.src; return o; }) };
fs.writeFileSync(path.join(root, 'data/search/aliases.json'), JSON.stringify(out));
const by = {}; E.forEach(e => by[e.c] = (by[e.c] || 0) + 1);
console.log(`entities ${E.length}`, JSON.stringify(by));
console.log(`aliases ${aliases.length} entries, ${phraseCount} phrases, pointing at ${used.size} distinct things; sources ${Object.keys(sources).length}`);
const sz = f => (fs.statSync(path.join(root, f)).size / 1024).toFixed(0) + ' KB';
console.log('index.json', sz('data/search/index.json'), 'aliases.json', sz('data/search/aliases.json'));
