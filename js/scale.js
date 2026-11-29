'use strict';
/* =====================================================================
   SCALE GAMES: two short activities about size, behind the Scale button.
   - Guess the size: a question ("How wide is a red blood cell?"), a guess on a logarithmic slider from a proton to the observable
     universe, then the answer, how far off the guess was in powers of ten, and a flight to the thing. Making a guess before the
     answer is what helps people learn (St. Hilaire et al. 2024), and feedback on a magnitude scale builds a sense of sizes beyond
     experience (Resnick et al. 2017). docs/ROADMAP.md, section 3.
   - How many fit: pick two things; the ratio of their sizes in words and powers of ten, how many of the small one would fit across
     the big one, both drawn as circles to scale where that is possible, an everyday pair with the same ratio, and the principle
     stated after the comparison (Alfieri et al. 2013).
   Data: data/scale/things.json (sizes in metres, with the basis of each). Scores are kept only in this browser (store).
   ===================================================================== */
(function () {
  const $c = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const LO = -16, HI = 27;   // the slider's range, in powers of ten of a metre
  let T = null, loading = null, ENT = null, tab = 'guess', cur = null, cmpA = 'rbc', cmpB = 'hair';
  const load = () => loading || (loading = fetch('data/scale/things.json').then(r => r.json()).then(J => { T = J.things; return T; }));
  const byId = id => T.find(t => t.id === id);
  const len = m => typeof fmtLen === 'function' ? fmtLen(m) : m.toExponential(1) + ' m';

  /* a number in words: "about 300", "about 3 million", "about 10^31" */
  const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  const pow10 = n => '10' + String(n).split('').map(c => SUP[c]).join('');
  function words(x) {
    if (x < 1000) return String(x < 10 ? +x.toPrecision(2) : Math.round(+x.toPrecision(2)));
    const W = [[1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']];
    if (x >= 1e15) return pow10(Math.round(Math.log10(x)));
    for (const [v, w] of W) if (x >= v) return `${+(x / v).toPrecision(2)} ${w}`;
    return String(x);
  }
  const nearest = m => T.reduce((b, t) => Math.abs(Math.log10(t.m / m)) < Math.abs(Math.log10(b.m / m)) ? t : b, T[0]);

  /* a strip from a proton to the universe, with familiar marks and two pins */
  function strip(pins) {
    const marks = [['proton', 'proton'], ['h_atom', 'atom'], ['virus', 'virus'], ['hair', 'hair'], ['person', 'you'], ['earth', 'Earth'], ['au', 'Sun'], ['proxima', 'star'], ['milkyway', 'galaxy'], ['universe', 'universe']].map(([id, w]) => [byId(id), w]).filter(x => x[0]);
    const at = m => ((Math.log10(m) - LO) / (HI - LO) * 100).toFixed(2) + '%';
    return `<div class="sg-strip" aria-hidden="true"><div class="sg-bar"></div>${marks.map(([t, w], i) => `<span class="sg-mk${i % 2 ? ' lo' : ''}" style="left:${at(t.m)}"><i></i><b>${w}</b></span>`).join('')}${pins.map(p => `<span class="sg-pin ${p.cls}" style="left:${at(p.m)}" title="${esc(p.label)}"><em>${esc(p.label)}</em></span>`).join('')}</div>`;
  }

  /* ---------- guess the size ---------- */
  const hist = () => store.get('scaleGuess', []);
  function pick() {
    const done = new Set(hist().slice(-12).map(h => h.id)), pool = T.filter(t => !done.has(t.id));
    const L = pool.length ? pool : T; return L[Math.floor(Math.random() * L.length)];
  }
  function guessHtml() {
    if (!cur) cur = pick();
    const H = hist(), avg = H.length ? H.reduce((a, h) => a + Math.abs(h.miss), 0) / H.length : null;
    return `<p class="sg-q">${esc(cur.q)}</p>
      <label class="sg-lab" for="sgRange">Your guess: <b id="sgVal"></b> <span id="sgNear"></span></label>
      <input id="sgRange" type="range" min="${LO}" max="${HI}" step="0.05" value="0" aria-describedby="sgVal">
      <div class="sg-ends"><span>a proton</span><span>the observable universe</span></div>
      <div class="sg-row"><button class="zoom" id="sgGo">Show me</button><button class="zoom alt" id="sgSkip">Another question</button></div>
      <div id="sgOut"></div>
      ${avg !== null ? `<p class="sg-score">Over your last ${Math.min(H.length, 20)} guesses you were off by ${(avg).toFixed(1)} powers of ten on average. Under 0.5 means within a factor of about 3.</p>` : ''}`;
  }
  function wireGuess(box) {
    const r = box.querySelector('#sgRange'), v = box.querySelector('#sgVal'), nb = box.querySelector('#sgNear');
    const show = () => { const m = Math.pow(10, +r.value), n = nearest(m); v.textContent = len(m); nb.textContent = n && Math.abs(Math.log10(n.m / m)) < .5 ? `(about the size of ${n.name})` : ''; };
    r.oninput = show; show();
    box.querySelector('#sgSkip').onclick = () => { cur = pick(); render(); };
    box.querySelector('#sgGo').onclick = () => {
      const g = Math.pow(10, +r.value), miss = Math.log10(g / cur.m), am = Math.abs(miss), f = Math.pow(10, am);
      const H = hist(); H.push({ id: cur.id, miss: +miss.toFixed(2), t: Date.now() }); store.set('scaleGuess', H.slice(-20));
      const verdict = am < .15 ? 'Spot on.' : am < .5 ? `Close: within a factor of ${f.toFixed(1)}.` : am < 1 ? `Off by a factor of ${Math.round(f)}, less than one power of ten.` : `Off by a factor of ${words(f)}: ${am.toFixed(1)} powers of ten ${miss > 0 ? 'too big' : 'too small'}.`;
      const nb2 = nearest(g), out = box.querySelector('#sgOut');
      out.innerHTML = `<div class="sg-ans"><p class="sg-v">${esc(cur.name[0].toUpperCase() + cur.name.slice(1))}: <b>${len(cur.m)}</b> ${cur.dim === 'away' ? 'away' : cur.dim}. ${verdict}</p>
        ${strip([{ m: g, cls: 'g', label: 'your guess' }, { m: cur.m, cls: 't', label: 'the answer' }])}
        ${am >= .5 && nb2 && nb2.id !== cur.id ? `<p class="sg-hint">Your guess was about the size of ${esc(nb2.name)}.</p>` : ''}
        <p class="sg-basis">Typical value: ${esc(cur.basis)}.</p>
        <div class="sg-row">${cur.go ? '<button class="zoom" id="sgFly">Fly there</button>' : ''}<button class="zoom alt" id="sgNext">Next question</button></div></div>`;
      box.querySelector('#sgGo').disabled = true; r.disabled = true;
      const fl = out.querySelector('#sgFly'); if (fl) fl.onclick = () => flyThing(cur);
      out.querySelector('#sgNext').onclick = () => { cur = pick(); render(); };
    };
  }

  /* ---------- how many fit ---------- */
  const ANALOGY = () => T.filter(t => t.everyday);
  function analogy(R) {
    const lr = Math.log10(R), E = ANALOGY(); let best = null, bd = 9;
    for (const a of E) for (const b of E) { if (a.m <= b.m) continue; const d = Math.abs(Math.log10(a.m / b.m) - lr); if (d < bd) { bd = d; best = [a, b]; } }
    return bd < .35 ? best : null;
  }
  function cmpHtml() {
    const opts = sel => T.map(t => `<option value="${t.id}"${t.id === sel ? ' selected' : ''}>${esc(t.name[0].toUpperCase() + t.name.slice(1))} (${len(t.m)})</option>`).join('');
    const A = byId(cmpA), B = byId(cmpB), big = A.m >= B.m ? A : B, small = big === A ? B : A, R = big.m / small.m, lr = Math.log10(R);
    let h = `<div class="sg-pick"><label>One thing <select id="sgA">${opts(cmpA)}</select></label><label>and another <select id="sgB">${opts(cmpB)}</select></label></div>`;
    if (A === B) return h + '<p class="sg-v">Pick two different things.</p>';
    const objs = big.dim !== 'away' && small.dim !== 'away';
    h += `<div class="sg-ans"><p class="sg-v"><b>${esc(big.name[0].toUpperCase() + big.name.slice(1))}</b> is about <b>${words(R)} times</b> ${big.dim === 'away' || small.dim === 'away' ? 'bigger than' : 'the size of'} ${esc(small.name)}: ${lr < .95 ? 'less than one power of ten apart' : lr < 1.05 ? 'one power of ten apart' : `${lr.toFixed(1)} powers of ten apart`}.</p>`;
    if (objs && R >= 2) h += `<p>Laid side by side, about ${words(R)} copies of ${esc(small.name)} would stretch across ${esc(big.name)}.${R < 1e15 ? ` If both were balls, ${esc(big.name)} would hold about ${words(Math.pow(R, 3))} of them.` : ''}</p>`;
    // both circles to scale while the small one is still at least a pixel; otherwise say how small it would be
    const W = 150, rs = W / 2 / R;
    h += `<svg class="sg-svg" viewBox="0 0 ${W + 10} ${W + 10}" role="img" aria-label="${esc(big.name)} and ${esc(small.name)} drawn as circles to the same scale"><circle cx="${W / 2 + 5}" cy="${W / 2 + 5}" r="${W / 2}" class="sg-c1"/>${rs >= .4 ? `<circle cx="${W / 2 + 5}" cy="${W / 2 + 5}" r="${Math.max(rs, .4)}" class="sg-c2"/>` : ''}</svg>`;
    if (rs < .4) h += `<p class="sg-hint">At this scale ${esc(small.name)} would be ${len(rs * 0.00026)} across on your screen: far too small to draw. Zooming through that gap is what the ruler on the left is for.</p>`;
    const an = analogy(R);
    if (an && an[0] !== big) h += `<p class="sg-hint">The same ratio: ${esc(an[0].name)} next to ${esc(an[1].name)}.</p>`;
    else if (!an && lr > 10) h += `<p class="sg-hint">No two everyday things are this far apart: from a grain of sand to the whole Earth is only ten powers of ten.</p>`;
    h += `<p class="sg-rule"><b>The rule:</b> each power of ten is ten times bigger, and powers add up by multiplying. Three powers of ten are a thousand times, six a million, nine a billion. ${objs && R >= 2 ? 'Areas grow with the square and volumes with the cube, which is why the number that would fill it is so much larger than the number that would fit across.' : ''}</p>`;
    h += `<div class="sg-row">${small.go ? `<button class="zoom alt" data-fly="${small.id}">Fly to ${esc(small.name)}</button>` : ''}${big.go ? `<button class="zoom alt" data-fly="${big.id}">Fly to ${esc(big.name)}</button>` : ''}</div></div>`;
    return h;
  }
  function wireCmp(box) {
    box.querySelector('#sgA').onchange = e => { cmpA = e.target.value; render(); };
    box.querySelector('#sgB').onchange = e => { cmpB = e.target.value; render(); };
    box.querySelectorAll('[data-fly]').forEach(b => b.onclick = () => flyThing(byId(b.dataset.fly)));
  }

  /* ---------- flying to a thing: through search's own flights, so a thing goes where its search result goes ---------- */
  function flyThing(t) {
    if (!t || !t.go) return;
    const ent = () => ENT || (ENT = fetch('data/search/index.json').then(r => r.json()).then(J => new Map(J.e.map(e => [e.id, e]))));
    ent().then(M => { const e = M.get(t.go); if (e && window.SearchCore && SearchCore.go) { close(); SearchCore.go(e); } });
  }

  /* ---------- the pop ---------- */
  function el() {
    let e = $c('#scalepop');
    if (!e) { e = document.createElement('div'); e.id = 'scalepop'; e.className = 'pop'; e.setAttribute('role', 'dialog'); e.setAttribute('aria-label', 'Scale games'); document.body.appendChild(e); e.addEventListener('click', ev => ev.stopPropagation()); }
    return e;
  }
  function render() {
    const e = el();
    e.innerHTML = `<button class="px" aria-label="Close">Close</button><h3>How big?</h3><div class="sub">Two quick ways to get a feel for sizes from a proton to the universe.</div>
      <div class="tabs sg-tabs"><button data-k="guess" class="${tab === 'guess' ? 'on' : ''}">Guess the size</button><button data-k="cmp" class="${tab === 'cmp' ? 'on' : ''}">How many fit?</button></div>
      <div class="sg-body">${tab === 'guess' ? guessHtml() : cmpHtml()}</div>`;
    e.querySelector('.px').onclick = close;
    e.querySelectorAll('.sg-tabs button').forEach(b => b.onclick = () => { tab = b.dataset.k; render(); });
    const body = e.querySelector('.sg-body'); if (tab === 'guess') wireGuess(body); else wireCmp(body);
  }
  function open() { if (typeof closePops === 'function') closePops(); load().then(() => { render(); el().classList.add('open'); const b = $c('#bScale'); if (b) b.classList.add('on'); }); }
  function close() { const e = $c('#scalepop'); if (e) e.classList.remove('open'); const b = $c('#bScale'); if (b) b.classList.remove('on'); }
  window.SCALE = { open, close, load };

  function addButton() {
    const nav = $c('#topright'); if (!nav || $c('#bScale')) return;
    const b = document.createElement('button'); b.className = 'tb'; b.id = 'bScale'; b.textContent = 'How big?'; b.title = 'Guess the size of things, and compare any two';
    const after = $c('#bTracks'); nav.insertBefore(b, after ? after.nextSibling : null);
    b.onclick = e => { e.stopPropagation(); if ($c('#scalepop') && $c('#scalepop').classList.contains('open')) close(); else open(); };
    if (typeof closePops === 'function') { const _cp = closePops; closePops = function () { _cp(); close(); }; }
    ['#bLibrary', '#bTracks', '#bQuestions'].forEach(s => { const x = $c(s); if (x) x.addEventListener('click', close); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(addButton, 0)); else setTimeout(addButton, 0);
})();
