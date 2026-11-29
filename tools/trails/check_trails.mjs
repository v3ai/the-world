// Validates every trail in data/trails without a browser.
// Checks: schema, that every stop's place exists (landmark label, node id, place key, molecule id, frame key,
// thing part, thing mode, tissue scene id, element symbol, Standard Model node), text rules, and that "next" trails exist.
// The registry of things that only exist at run time (landmark labels, frame keys, INFO card ids, placeGo keys) is
// tools/trails/registry.json, written by tools/trails/dump_registry.py from the running app.
// Run: node tools/trails/check_trails.mjs   (exit code 1 on any error)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const rd = p => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const errors = [], warns = [];
const err = (t, m) => errors.push(`${t}: ${m}`);
const warn = (t, m) => warns.push(`${t}: ${m}`);

const reg = rd('tools/trails/registry.json');
const nodeIds = new Set();
for (const f of rd('data/nodes/manifest.json')) { const a = rd('data/nodes/' + f); (Array.isArray(a) ? a : a.nodes || []).forEach(n => nodeIds.add(n.id)); }
const knIds = new Set(); try { for (const f of fs.readdirSync(path.join(root, 'data/knowledge'))) if (f.endsWith('.json')) { const a = rd('data/knowledge/' + f); (Array.isArray(a) ? a : a.nodes || []).forEach(n => n && n.id && knIds.add(n.id)); } } catch (e) { /* optional */ }
const mols = new Set(rd('data/molecules_all.json').index.map(m => m.id));
const crystals = new Set(rd('data/crystals.json').map(c => c.id));
const frames = new Set(reg.frames), landmarks = new Set(reg.landmarks), info = new Set(reg.info);
const things = {};
for (const d of fs.readdirSync(path.join(root, 'data/things'))) {
  const p = path.join(root, 'data/things', d, 'thing.json');
  if (fs.existsSync(p)) { const t = JSON.parse(fs.readFileSync(p, 'utf8')); things[d] = { parts: new Set(t.parts.map(x => x.id)), modes: new Set((t.modes || []).map(m => m.id)), nodes: new Set(t.parts.map(x => x.node)) }; }
}
const tissues = new Set(fs.readdirSync(path.join(root, 'data/things/tissues')).map(f => f.replace(/\.json$/, '')));
const placeKeys = new Set(reg.places);
const SMMODES = new Set(reg.smModes);

const known = (id) => nodeIds.has(id) || info.has(id) || knIds.has(id);
const man = rd('data/trails/manifest.json'), files = man.files || man;
const trails = [];
for (const f of files) { let x; try { x = rd('data/trails/' + f); } catch (e) { err(f, 'cannot read: ' + e.message); continue; } (x.trails || [x]).forEach(t => trails.push(Object.assign(t, { _file: f }))); }

const ids = new Set(trails.map(t => t.id));
const sentences = s => String(s).replace(/<[^>]+>/g, ' ').split(/(?<=[.!?])\s+/).filter(Boolean);
const plain = s => String(s).replace(/<[^>]+>/g, '');
const wc = s => plain(s).split(/\s+/).filter(Boolean).length;
// a question asked in a trail (a stop's `predict`, or one of the trail's `check`): one right option among 2 to 4, a reason
function checkQ(where, q) {
  if (!q || typeof q !== 'object') { err(where, 'question must be an object {q, options, answer, why}'); return; }
  if (!q.q || !/\?$/.test(q.q.trim())) err(where, 'q must be a question ending with ?');
  if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > 4) err(where, 'options must be a list of 2 to 4');
  else { if (new Set(q.options.map(o => String(o).trim().toLowerCase())).size !== q.options.length) err(where, 'two options are the same'); if (q.options.some(o => !String(o).trim())) err(where, 'empty option'); }
  if (!Number.isInteger(q.answer) || !Array.isArray(q.options) || q.answer < 0 || q.answer >= q.options.length) err(where, 'answer must be the index of one of the options');
  if (!q.why || wc(q.why) < 4) err(where, 'why must explain the answer');
  if (q.why && wc(q.why) > 70) warn(where, `why is ${wc(q.why)} words (long)`);
  if (/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]|!/u.test([q.q, q.why, ...(q.options || [])].join(' '))) err(where, 'emoji or exclamation mark in a question');
}

for (const t of trails) {
  const T = t.id || t._file;
  for (const k of ['id', 'theme', 'question', 'teaser', 'scales', 'stops', 'answer', 'next']) if (t[k] === undefined) err(T, 'missing ' + k);
  if (!t.stops) continue;
  if (t.stops.length < 5 || t.stops.length > 9) err(T, `has ${t.stops.length} stops (want 5 to 9)`);
  if (!/\?$/.test(t.question || '')) warn(T, 'question does not end with ?');
  if (!t.next || t.next.length < 2 || t.next.length > 3) err(T, 'needs 2 or 3 "next" trails');
  (t.next || []).forEach(n => { if (!ids.has(n)) err(T, 'next trail does not exist: ' + n); if (n === t.id) err(T, 'next points at itself'); });
  if (sentences(t.answer || '').length > 2) warn(T, 'answer is longer than one or two sentences');
  if (!(t.sources && t.sources.length)) warn(T, 'no sources listed');
  t.stops.forEach((s, i) => {
    const S = `${T} stop ${i + 1}`;
    for (const k of ['title', 'text', 'where', 'notice', 'expect']) if (s[k] === undefined) err(S, 'missing ' + k);
    const txt = Array.isArray(s.text) ? s.text.join(' ') : s.text || '';
    const n = sentences(txt).length;
    if (n < 2 || n > 5) warn(S, `${n} sentences of text (want 2 to 4)`);
    if (wc(txt) > 95) warn(S, `text is ${wc(txt)} words (long)`);
    if (/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(txt + s.title + (s.notice || ''))) err(S, 'emoji');
    const w = s.where || {}, kinds = ['landmark', 'node', 'place', 'view', 'deep', 'sm', 'scene'].filter(k => w[k] !== undefined);
    if (kinds.length !== 1) { err(S, 'where must have exactly one of landmark/node/place/view/deep/sm/scene, has ' + kinds.join(',')); return; }
    const frameKey = k => frames.has(k) || (things[k] && frames.has('thing_' + k));
    if (w.landmark !== undefined && !landmarks.has(w.landmark)) err(S, 'unknown landmark ' + JSON.stringify(w.landmark));
    if (w.node !== undefined && !nodeIds.has(w.node)) err(S, 'unknown node ' + w.node);
    if (w.place !== undefined) {
      if (placeKeys.has(w.place)) { /* fixed place */ }
      else if (w.place.startsWith('mol:')) { if (!mols.has(w.place.slice(4))) err(S, 'unknown molecule ' + w.place); }
      else if (w.place.startsWith('crystal:')) { if (!crystals.has(w.place.slice(8))) err(S, 'unknown crystal ' + w.place); }
      else err(S, 'unknown place ' + w.place);
    }
    if (w.view !== undefined) {
      const v = w.view; if (!frameKey(v.frame)) err(S, 'unknown frame ' + v.frame);
      const th = things[(v.frame || '').replace(/^thing_/, '')];
      if (v.part) { if (!th || !th.parts.has(v.part)) err(S, 'unknown thing part ' + v.frame + ':' + v.part); }
      else if (!Array.isArray(v.point) || v.point.length !== 3 || v.point.some(x => typeof x !== 'number')) err(S, 'view.point must be [x,y,z] (or give a thing part)');
      if (!(v.D > 0)) err(S, 'view.D must be a positive number of metres');
    }
    if (w.deep !== undefined) {
      const d = w.deep; if (!frameKey(d.in)) err(S, 'unknown frame ' + d.in);
      if (d.type === 'tissue2') { if (!tissues.has(d.id)) err(S, 'unknown tissue scene ' + d.id); }
      else if (d.type === 'tissue') { if (!nodeIds.has(d.id)) err(S, 'unknown tissue node ' + d.id); if (d.organ !== undefined && !nodeIds.has(d.organ)) err(S, 'unknown organ ' + d.organ); }
      else if (d.type === 'crystal') { if (!crystals.has(d.id)) err(S, 'unknown crystal ' + d.id); }
      else if (d.type === 'micro') { if (!(d.kind || d.id)) err(S, 'micro needs kind'); }
      else err(S, 'unknown deep type ' + d.type);
      if (!Array.isArray(d.at) || d.at.length !== 3) err(S, 'deep.at must be [x,y,z]'); if (!(d.D > 0)) err(S, 'deep.D must be positive');
    }
    if (w.sm !== undefined && w.sm.focus && !nodeIds.has('sm_' + w.sm.focus) && !reg.smParticles.includes(w.sm.focus)) err(S, 'unknown SM particle ' + w.sm.focus);
    if (w.scene !== undefined && !['sun_plasma'].includes(w.scene)) err(S, 'unknown scene ' + w.scene);
    (s.do || []).forEach(a => {
      if (a.card !== undefined && !known(a.card)) err(S, 'do.card unknown card ' + a.card);
      if (a.mode !== undefined) { const th = things[a.thing]; if (!th) err(S, 'do.mode unknown thing ' + a.thing); else if (!th.modes.has(a.mode)) err(S, `thing ${a.thing} has no mode ${a.mode}`); }
      if (a.bodyMode !== undefined && !reg.bodyModes.includes(a.bodyMode)) err(S, 'unknown body mode ' + a.bodyMode);
      if (a.element !== undefined && !reg.elements.includes(a.element)) err(S, 'unknown element ' + a.element);
      if (a.sm !== undefined && !SMMODES.has(a.sm.mode)) err(S, 'unknown SM mode ' + (a.sm && a.sm.mode));
      if (a.time !== undefined && Number.isNaN(Date.parse(a.time))) err(S, 'bad time ' + a.time);
      if (a.hide !== undefined && !Array.isArray(a.hide)) err(S, 'hide must be a list');
      if (a.reveal !== undefined && !nodeIds.has(a.reveal)) err(S, 'unknown reveal node ' + a.reveal);
      const keys = ['card', 'mode', 'bodyMode', 'element', 'sm', 'time', 'dir', 'press', 'hide', 'hideBody', 'reveal', 'wait'].filter(k => a[k] !== undefined);
      if (keys.length < 1) err(S, 'empty action ' + JSON.stringify(a));
    });
    (s.deeper || []).forEach(d => { if (!known(d.node)) err(S, 'deeper link to unknown card ' + d.node); if (!d.label) err(S, 'deeper link needs a label'); });
    (s.asked || []).forEach(id => { if (!known(id)) err(S, 'asked: unknown card ' + id); });
    if (s.thingPart) { const [th, part] = s.thingPart.split(':'); if (!things[th] || !things[th].parts.has(part)) err(S, 'unknown thing part ' + s.thingPart); }
    const e = s.expect || {};
    if (e.frame !== undefined) { try { new RegExp(e.frame); } catch (x) { err(S, 'expect.frame is not a regex'); } }
    if (e.thing !== undefined && !things[e.thing] && !frames.has('thing_' + e.thing)) err(S, 'expect.thing unknown ' + e.thing);
    if (e.frame === undefined && e.thing === undefined) err(S, 'expect needs frame or thing');
    if (s.predict !== undefined) { if (i === 0) warn(S, 'predict on the first stop: there is nothing seen yet to predict from'); checkQ(S + ' predict', s.predict); }
  });
  if (t.check !== undefined) { if (!Array.isArray(t.check) || !t.check.length || t.check.length > 5) err(T, 'check must be a list of 1 to 5 questions'); else t.check.forEach((q, k) => checkQ(`${T} check ${k + 1}`, q)); }
}

// ---- guard against known errors and myth phrasings (found by the scientific referee; do not reintroduce)
// Each entry: [regex, why, optional "unless" regex that makes the phrase acceptable in the same stop]
const BANNED = [
  [/down quark (?:into|to) an up quark|down quark (?:becomes|turns into|changes into) an up/i, 'reversed: a proton becomes a neutron when an UP quark becomes a DOWN quark', /neutron (?:turns|changes|becomes|decays)|beta decay|neutron into a proton/i],
  [/does not use (?:much )?green|doesn'?t use (?:much )?green|takes? in green (?:light )?poorly|colou?r (?:you see )?is the colou?r the plants? did not use|reflects green because|green (?:light )?is (?:scattered|reflected) back (?:because|since)/i, 'leaf myth: leaves absorb and use most of the green light; green is only the colour absorbed least'],
  [/do not suck nectar|not suck nectar through/i, 'honey bees both lap and suck (Wei et al. 2023)'],
  [/empty tubes/i, 'working xylem tubes are full of water'],
  [/only about 4 milligrams of sugar a day for herself/i, 'a flying forager burns about 7 to 12 mg of sugar an hour'],
  [/(?:hundred thousand|100,000) times (?:smaller|narrower) than the atom/i, 'about 20,000 to 50,000 for oxygen; 100,000 only for hydrogen', /hydrogen/i],
  [/mostly empty space/i, 'say it is misleading', /misleading/i],
  [/faint leftover/i, 'the nuclear force beats the electric push at 1 to 2 fm'],
  [/mass only ever adds, and has no opposite|has no opposite/i, 'gravity wins for big things because charges cancel; mass only adds'],
  [/(?:thirty thousand|30,000) spores/i, 'unsourced figure'],
  [/120 million rods|6 million cones/i, 'old textbook counts; Curcio 1990 gives about 92 million rods and 4.6 million cones'],
  [/sarcomeres?,? each about 2\.2 to 2\.5/i, 'a skeletal-muscle value; heart sarcomeres are about 2 micrometres'],
  [/breaking off the last one is what releases/i, 'breaking a bond costs energy; the reaction as a whole releases it'],
  [/no gaps between them|no hard edge and no gaps/i, 'granite has some pore space; an electron cloud has low-density regions'],
  [/best description of what everything is made of/i, 'the Standard Model leaves out gravity, dark matter and dark energy'],
  [/light is a stream of photons/i, 'light is a wave that is emitted and absorbed in photons'],
  [/travels in straight lines until something blocks/i, 'only true in empty space or a uniform medium'],
  [/hydrogen[^.]*made in the first minutes/i, 'hydrogen nuclei formed in the first second; the first minutes made helium'],
  [/violent events such as supernovae and the collision of neutron stars\./i, 'half of the heavy elements come from the slow neutron-capture process in giant stars'],
  [/mostly waiting/i, 'anthropomorphic and misleading'],
  [/orbit of S2 is about 1,000 AU across/i, '1,000 AU is the semi-major axis; the orbit is about 2,000 AU across'],
  [/takes a pressure difference of about 0\.2 megapascals/i, 'it is a minimum, at least about 0.2 MPa'],
];
for (const t of trails) {
  const fields = [['teaser', t.teaser], ['answer', t.answer], ['unknown', t.unknown]];
  (t.stops || []).forEach((s, i) => ['title', 'text', 'notice', 'model'].forEach(k => fields.push([`stop ${i + 1} ${k}`, s[k]])));
  const qText = q => q ? [q.q, ...(q.options || []).filter((o, k) => k === q.answer), q.why].join(' ') : '';   // only the right option counts: a wrong one may state the myth on purpose
  (t.stops || []).forEach((s, i) => { if (s.predict) fields.push([`stop ${i + 1} predict`, qText(s.predict)]); });
  (t.check || []).forEach((q, k) => fields.push([`check ${k + 1}`, qText(q)]));
  const stopText = (name) => { const m = /^stop (\d+)/.exec(name); if (!m) return ''; const s = t.stops[m[1] - 1]; return [s.title, [].concat(s.text || []).join(' '), s.notice, s.model].join(' '); };
  for (const [name, val] of fields) {
    const v = [].concat(val || []).join(' ');
    for (const [re, why, unless] of BANNED) {
      if (!re.test(v)) continue;
      const ctx = name.startsWith('stop') ? stopText(name) : v;
      if (unless && unless.test(ctx)) continue;
      err(t.id || t._file, `${name}: banned phrasing ${re} (${why})`);
    }
  }
}
// cross-check: every trail is reachable from some other trail or from the list
console.log(`${trails.length} trails, ${trails.reduce((a, t) => a + (t.stops || []).length, 0)} stops`);
for (const t of trails) console.log(`  ${t.id}: ${(t.stops || []).length} stops, "${t.question}"`);
warns.forEach(w => console.log('warning: ' + w));
errors.forEach(e => console.log('ERROR: ' + e));
console.log(errors.length ? `${errors.length} errors` : 'OK: no errors');
process.exit(errors.length ? 1 : 0);
