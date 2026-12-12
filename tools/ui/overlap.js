/* What covers what on the screen, as it is drawn now. Injected into the page by tools/ui/check_overlap.py.
   window.__audit() -> { issues: [{ type, a, b, where, more }], free: the share of the screen where the scene can be seen }
   window.__tp(frame, point, distance) puts the camera somewhere without a flight. */
(() => {
  const txt = e => (e.innerText || e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 34);
  const name = e => {
    if (!e || !e.tagName) return String(e);
    if (e.id) return '#' + e.id;
    const c = [...e.classList].filter(x => !/^(on|off|open|folded|near|show|new|lk-\w+|cur)$/.test(x)).slice(0, 2).join('.');
    return e.tagName.toLowerCase() + (c ? '.' + c : '');
  };
  const rootOf = e => { let r = e; while (r && r.parentElement && r.parentElement !== document.body) r = r.parentElement; return r; };
  const path = e => { const r = rootOf(e); return r === e ? name(e) : name(r) + ' > ' + name(e); };
  const box = r => ({ l: r.left, t: r.top, r: r.right, b: r.bottom });
  const inter = (a, b) => { const l = Math.max(a.l, b.l), t = Math.max(a.t, b.t), r = Math.min(a.r, b.r), bt = Math.min(a.b, b.b); return r > l && bt > t ? { l, t, r, b: bt, w: r - l, h: bt - t } : null; };
  const fmt = b => [b.l, b.t, b.r, b.b].map(Math.round).join(',');
  const opac = e => { let o = 1; for (let x = e; x && x !== document.documentElement; x = x.parentElement) o *= +getComputedStyle(x).opacity; return o; };
  const seen = e => !e.classList.contains('lk-far') && e.checkVisibility && e.checkVisibility({ checkVisibilityCSS: true }) && opac(e) > .3;
  function scrollAnc(e) { for (let x = e.parentElement; x && x !== document.body; x = x.parentElement) { const s = getComputedStyle(x); if (/(auto|scroll)/.test(s.overflowY + s.overflowX) && (x.scrollHeight > x.clientHeight + 1 || x.scrollWidth > x.clientWidth + 1)) return x; if (s.position === 'fixed') return null; } return null; }
  function clipped(e, r) { let b = r ? box(r) : box(e.getBoundingClientRect()); for (let x = e; x && x !== document.body; x = x.parentElement) { if (x !== e) { const s = getComputedStyle(x); if (s.overflowX !== 'visible' || s.overflowY !== 'visible') { b = inter(b, box(x.getBoundingClientRect())); if (!b) return null; } } if (getComputedStyle(x).position === 'fixed') break; } return inter(b, { l: 0, t: 0, r: innerWidth, b: innerHeight }); }
  const MODAL = new Set(['help', 'lab', 'ptable', 'vizModal', 'fade']);
  /* a menu hangs over what is under it while it is open: that is what a menu is. So does the list of search results over the panel */
  const menu = e => !!(e && e.closest && e.closest('#scalePop, .seg.open, #srchPanel, #crumbMenu'));
  const sticky = e => { for (let x = e; x && x !== document.body; x = x.parentElement) if (getComputedStyle(x).position === 'sticky') return true; return false; };
  const paints = e => { const s = getComputedStyle(e); return (s.backgroundColor !== 'rgba(0, 0, 0, 0)' && s.backgroundColor !== 'transparent') || s.boxShadow !== 'none' || (parseFloat(s.borderTopWidth) > 0 && s.borderTopStyle !== 'none'); };
  window.__audit = function () {
    const out = [], VW = innerWidth, VH = innerHeight, V = { l: 0, t: 0, r: VW, b: VH };
    const add = (type, a, b, where, more) => out.push({ type, a, b: b || '', where: where ? fmt(where) : '', more: more || '' });
    const kids = [...document.body.children].filter(e => !['SCRIPT', 'CANVAS', 'STYLE', 'LINK'].includes(e.tagName) && !['tip', 'selMark', 'labels'].includes(e.id));
    const modal = kids.find(e => (MODAL.has(e.id) && e.id !== 'fade' && seen(e)) || (e.id === 'srch' && document.body.classList.contains('srchFull')));
    const parts = [];   // painted boxes that float on the scene
    for (const k of kids) {
      if (k.id === 'fade' || !seen(k)) { if (k.id !== 'controls' && k.id !== 'msgs' && k.id !== 'fov') continue; }
      if (modal && k !== modal) continue;
      let L = [k];
      if (k.id === 'controls') L = [...k.children];
      else if (k.id === 'msgs') L = [...k.children].flatMap(e => e.id === 'toasts' ? [...e.children] : [e]);
      else if (k.id === 'fov') L = [...k.children];
      else if (k.id === 'ruler') L = [k, k.querySelector('.ro')].filter(Boolean);
      else if (k.id === 'srch') L = [...k.children];
      L.filter(seen).forEach(e => { const r = e.getBoundingClientRect(); if (r.width > 2 && r.height > 2) parts.push({ e, k, b: box(r), n: k === e ? name(e) : name(k) + ' > ' + name(e) }); });
    }
    // A. separate boxes that cover each other
    for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
      const A = parts[i], B = parts[j]; if (A.e.contains(B.e) || B.e.contains(A.e) || menu(A.e) || menu(B.e)) continue;
      const x = inter(A.b, B.b); if (!x || x.w < 3 || x.h < 3) continue;
      const share = x.w * x.h / Math.min((A.b.r - A.b.l) * (A.b.b - A.b.t), (B.b.r - B.b.l) * (B.b.b - B.b.t));
      add('box-over-box', A.n, B.n, x, Math.round(share * 100) + '% of the smaller; ' + Math.round(x.w) + 'x' + Math.round(x.h));
    }
    // B. boxes past the edge of the screen
    for (const P of parts) { const o = [P.b.l < -1 && 'left ' + Math.round(-P.b.l), P.b.t < -1 && 'top ' + Math.round(-P.b.t), P.b.r > VW + 1 && 'right ' + Math.round(P.b.r - VW), P.b.b > VH + 1 && 'bottom ' + Math.round(P.b.b - VH)].filter(Boolean); if (o.length && P.e.id !== 'panel') add('off-screen', P.n, '', P.b, o.join(', ')); }
    // C. controls that cannot be pressed where they are drawn
    const scope = modal ? [modal] : kids.filter(seen).concat(['controls', 'msgs', 'fov'].map(i => document.getElementById(i)).filter(Boolean));
    const inter_ = [...new Set(scope.flatMap(k => [...k.querySelectorAll('button, a[href], input, select, textarea, summary, [role=button], [tabindex="0"]')]))].filter(e => seen(e) && !e.disabled);
    const popOpen = kids.filter(k => k.classList.contains('pop') && k.classList.contains('open') || k.id === 'scalePop' && k.classList.contains('open'));
    const moving = typeof fly !== 'undefined' && fly;   // in flight the names on the ruler are changing places
    for (const e of inter_) {
      if (moving && e.classList.contains('lm')) continue;
      const full = box(e.getBoundingClientRect()), c = clipped(e); if (!c || c.w < 4 || c.h < 4) { if (!scrollAnc(e) && !(full.r - full.l < 4)) add('clipped-away', path(e) + ' "' + txt(e) + '"', '', full); continue; }
      const pts = [[.5, .5], [.15, .25], [.85, .25], [.15, .75], [.85, .75]]; const hits = {}; let bad = 0;
      for (const [fx, fy] of pts) { const x = c.l + c.w * fx, y = c.t + c.h * fy, h = document.elementFromPoint(x, y); if (!h || !(e === h || e.contains(h) || h.contains(e) && h !== document.body && rootOf(h) === rootOf(e) || (h.tagName === 'LABEL' && h.control === e))) { if (menu(h)) continue; bad++; const n = h ? path(h) : 'nothing'; hits[n] = (hits[n] || 0) + 1; } }
      if (bad) { const by = Object.keys(hits).sort((a, b) => hits[b] - hits[a])[0], hr = by; const br = document.elementFromPoint(c.l + c.w / 2, c.t + c.h / 2), under = popOpen.some(p => p.contains(br) || hr.startsWith(name(p))) && rootOf(e).id === 'panel'; if (!under && !menu(br) && !(sticky(br || e))) add('blocked-control', path(e) + ' "' + txt(e) + '"', by, c, bad + '/5 points'); }
      if (!scrollAnc(e)) {   // D. spills out of the painted box it sits in
        let p = e.parentElement; while (p && p !== document.body && !paints(p)) p = p.parentElement;
        if (p && p !== document.body) { const q = box(p.getBoundingClientRect()), o = [full.l < q.l - 2 && 'left ' + Math.round(q.l - full.l), full.r > q.r + 2 && 'right ' + Math.round(full.r - q.r), full.t < q.t - 2 && 'top ' + Math.round(q.t - full.t), full.b > q.b + 2 && 'bottom ' + Math.round(full.b - q.b)].filter(Boolean); if (o.length) add('spills-out', path(e) + ' "' + txt(e) + '"', name(p), full, o.join(', ')); }
      }
    }
    // E. text: fragments that collide, are cut without an ellipsis, or run together
    const frags = [];
    for (const k of scope) {
      if (popOpen.length && k.id === 'panel' || moving && k.id === 'ruler') continue;
      const w = document.createTreeWalker(k, NodeFilter.SHOW_TEXT); let n;
      while ((n = w.nextNode()) && frags.length < 900) {
        if (!n.data.trim()) continue; const e = n.parentElement; if (!e || ['SCRIPT', 'STYLE', 'OPTION', 'TEXTAREA'].includes(e.tagName) || e.classList.contains('sr-only') || !seen(e)) continue;
        const R = document.createRange(); R.selectNodeContents(n);
        for (const r of R.getClientRects()) { if (r.width < 2 || r.height < 4) continue; let c = clipped(e, r); if (c && getComputedStyle(e).overflowX !== 'visible') c = inter(c, box(e.getBoundingClientRect())); if (!c || c.w < 2 || c.h < 4) continue; frags.push({ e, k, c, full: box(r), s: n.data.trim().slice(0, 24), n }); }
        const s = getComputedStyle(e); if (s.overflowX !== 'visible' && s.textOverflow !== 'ellipsis' && e.scrollWidth > e.clientWidth + 2 && !/(auto|scroll)/.test(s.overflowX)) add('text-cut', path(e) + ' "' + txt(e) + '"', '', box(e.getBoundingClientRect()), (e.scrollWidth - e.clientWidth) + ' px');
      }
    }
    const done = new Set();
    for (let i = 0; i < frags.length; i++) for (let j = i + 1; j < frags.length; j++) {
      const A = frags[i], B = frags[j]; if (A.k !== B.k || A.n === B.n) continue; if (A.c.b < B.c.t || B.c.b < A.c.t) continue;
      const x = inter(A.c, B.c), mh = Math.min(A.c.h, B.c.h);
      if (x && x.w > 3 && x.h > mh * .45) { if (sticky(A.e) !== sticky(B.e)) continue; const key = A.s + '|' + B.s; if (done.has(key)) continue; done.add(key); add('text-on-text', path(A.e) + ' "' + A.s + '"', path(B.e) + ' "' + B.s + '"', x, Math.round(x.w) + 'x' + Math.round(x.h)); }
      else { const gap = Math.max(B.c.l - A.c.r, A.c.l - B.c.r), vo = Math.min(A.c.b, B.c.b) - Math.max(A.c.t, B.c.t); const bl = q => { let p = q.e; while (p && getComputedStyle(p).display === 'inline' && p.tagName !== 'LI') p = p.parentElement; return p; }; if (gap > -2 && gap < 2 && vo > mh * .6 && bl(A) !== bl(B) && !/\s$/.test(A.n.data)) { const key = A.s + '~' + B.s; if (!done.has(key)) { done.add(key); add('text-runs-together', path(A.e) + ' "' + A.s + '"', path(B.e) + ' "' + B.s + '"', A.c, 'gap ' + gap.toFixed(1)); } } }
    }
    // F. names in the scene: under the interface, or on each other
    if (!modal) {
      const L = [...document.querySelectorAll('#labels .lbl')].filter(seen).map(e => ({ e, b: box(e.getBoundingClientRect()) })).filter(q => q.b.r - q.b.l > 4 && inter(q.b, V));
      for (const q of L) for (const P of parts) { const x = inter(q.b, P.b); if (x && x.w > 4 && x.h > 4) add('label-under-ui', '.lbl', P.n, x, '"' + txt(q.e) + '"'); }
      for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const x = inter(L[i].b, L[j].b); if (x && x.w > 4 && x.h > 5) add('label-on-label', '.lbl "' + txt(L[i].e) + '"', '.lbl "' + txt(L[j].e) + '"', x); }
      for (const q of L) if (q.b.l < -2 || q.b.r > VW + 2) add('label-off-screen', '.lbl', '', q.b, '"' + txt(q.e) + '"');
    }
    // G. how much of the picture is left
    let f = 0, n = 0; for (let y = 8; y < VH; y += 16) for (let x = 8; x < VW; x += 16) { n++; const h = document.elementFromPoint(x, y); if (h && (h.id === 'c' || h.closest('#labels'))) f++; }
    return { issues: out, free: +(f / n).toFixed(3), modal: modal ? modal.id : '' };
  };
  // jump to a place without a flight
  window.__tp = function (f, p, D, dir) {
    chainOf(f).reverse().forEach(x => { x.ensure(); if (x.place) x.place(); });
    fly = null; zoom.pending = 0; zoom.pivot = null; anchored.length = 0; if (typeof ztDrop === 'function') ztDrop('test');
    cam.A = f; cam.T.copy(p || new THREE.Vector3()); cam.D = D; if (dir) cam.dir.copy(dir).normalize(); camHold = f; lastInput = performance.now();
  };
})();
