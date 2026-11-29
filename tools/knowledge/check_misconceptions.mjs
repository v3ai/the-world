// Checks data/knowledge/misconceptions.json, the "A common idea / What is true" blocks shown on cards (misHtml, js/engine_ui.js),
// and data/scale/things.json, the sizes used by the scale games (js/scale.js).
// Run: node tools/knowledge/check_misconceptions.mjs     Exits 1 on any error; warnings do not fail.
import fs from 'fs';
const J = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const errors = [], warns = [], err = (w, m) => errors.push(`${w}: ${m}`), warn = (w, m) => warns.push(`${w}: ${m}`);

// every card id the app knows: the hand-written cards (js/content*.js), the topic cards (data/nodes) and the knowledge map
const ids = new Set();
for (const f of ['js/content.js', 'js/content_extra.js']) for (const m of fs.readFileSync(f, 'utf8').matchAll(/\bI\('[a-zA-Z]+', '([a-zA-Z0-9_]+)'/g)) ids.add(m[1]);
const man = J('data/nodes/manifest.json');
for (const f of (man.files || man)) { const d = J('data/nodes/' + f); for (const n of Array.isArray(d) ? d : (d.nodes || Object.values(d))) if (n && n.id) ids.add(n.id); }
for (const n of J('data/knowledge/nodes.json')) ids.add(n.id);

const words = s => String(s || '').trim().split(/\s+/).filter(Boolean).length;
const M = J('data/knowledge/misconceptions.json'), seen = new Set(), perCard = {};
if (!Array.isArray(M)) err('misconceptions.json', 'not an array');
for (const m of M) {
  const w = m.id || '(no id)';
  if (!/^[a-z0-9_]+$/.test(m.id || '')) err(w, 'id must be snake_case');
  if (seen.has(m.id)) err(w, 'duplicate id'); seen.add(m.id);
  for (const k of ['idea', 'truth', 'why']) { if (!m[k] || typeof m[k] !== 'string') err(w, `missing ${k}`); else if (/!/.test(m[k])) err(w, `${k} has an exclamation mark`); }
  if (words(m.idea) > 35) warn(w, 'idea is long (over 35 words)');
  if (words(m.truth) > 50) warn(w, 'truth is long (over 50 words)');
  if (words(m.why) < 12) err(w, 'why is too short to explain (under 12 words)'); else if (words(m.why) > 110) warn(w, 'why is long (over 110 words)');
  if (!Array.isArray(m.cards) || !m.cards.length) err(w, 'no cards'); else m.cards.forEach(c => { if (!ids.has(c)) err(w, `unknown card ${c}`); (perCard[c] = perCard[c] || []).push(m.id); });
  if (!['C1', 'C2', 'C3', 'C4'].includes(m.certainty)) err(w, 'certainty must be C1 to C4');
  if (!Array.isArray(m.sources) || !m.sources.length) warn(w, 'no source'); else m.sources.forEach(s => { if (!s.title || !/^https:\/\//.test(s.url || '')) err(w, 'a source needs a title and an https url'); });
  if (/\b(simply|obviously|just)\b/i.test(m.truth + ' ' + m.why)) warn(w, 'uses simply, obviously or just');
}
for (const c in perCard) if (perCard[c].length > 3) warn(c, `${perCard[c].length} misconceptions on one card; the card shows the first 3`);

// the scale games' sizes
const T = J('data/scale/things.json').things, tid = new Set();
const idx = J('data/search/index.json').e.map(e => e.id), ent = new Set(idx);
for (const t of T) {
  const w = 'scale:' + t.id;
  if (tid.has(t.id)) err(w, 'duplicate id'); tid.add(t.id);
  if (!(t.m > 1e-17 && t.m < 1e28)) err(w, 'size out of range');
  if (!/\?$/.test(t.q || '')) err(w, 'question must end with ?');
  if (!['across', 'long', 'tall', 'thick', 'away'].includes(t.dim)) err(w, 'dim must be across, long, tall, thick or away');
  if (!t.basis) err(w, 'no basis for the size');
  if (t.go && !ent.has(t.go)) err(w, `search id ${t.go} is not in data/search/index.json`);
}
console.log(`${M.length} misconceptions on ${Object.keys(perCard).length} cards; ${T.length} sizes for the scale games`);
warns.forEach(x => console.log('warn ', x)); errors.forEach(x => console.log('ERROR', x));
console.log(errors.length ? `${errors.length} errors` : 'OK: no errors');
process.exit(errors.length ? 1 : 0);
