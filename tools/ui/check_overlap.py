#!/usr/bin/env python3
"""Does anything of the interface cover anything else? Opens the page in a headless browser, puts the camera in one place after another
(no flights), opens menus, cards and messages, resizes the window, and asks tools/ui/overlap.js what is covered, cut off or run together.

    pip install playwright && playwright install chromium
    python3 -m http.server 8765 &                                     # the repository, served
    python3 tools/ui/check_overlap.py                                 # the short run: the places and menus that have gone wrong before
    python3 tools/ui/check_overlap.py --all                           # every stop on the ruler, every size (an hour or more)
    python3 tools/ui/check_overlap.py --sizes 390x844 --places Man,"mol build" --shots /tmp/shots
    python3 tools/ui/check_overlap.py --query '&look=1'               # the illustrated look; '&theme=dark' the dark one

One browser, one page, opened again every few places, so that it fits in 2 GB. Ends with status 1 if it found something."""
import argparse, asyncio, collections, json, os, re, sys, time
from playwright.async_api import async_playwright
HERE = os.path.dirname(os.path.abspath(__file__))

# width, height; those under TOUCH are a phone's or a tablet's (touch, device metrics)
DESK = ['1920x1080', '1440x900', '1280x720', '1024x768', '1000x600', '1280x500', '900x700', '870x560']
TOUCH = ['1180x820', '820x1180', '768x1024', '430x932', '390x844', '360x640', '320x568', '844x390', '667x375']
SHORT = ['1280x720', '1000x600', '900x700', '1180x820', '390x844', '320x568', '844x390']

# nothing is drawn (the layout is what is measured), and the introduction has been seen
INIT = "(() => { const t = setInterval(() => { try { if (renderer) { renderer.render = () => {}; clearInterval(t); } } catch (e) {} }, 5); try { localStorage.setItem('cz3_seenHelp', 'true'); } catch (e) {} })()"


def new(kind, name, unit, rad, r1, opts, D):
    """a frame of its own in the park, with the camera at D metres"""
    return ("(() => { window.__nf = window.__nf || {}; const K = %s; let f = __nf[K]; if (!f) { f = new Frame({ type: '%s', name: K, unit: %s, radius: %s, r1: %s, spawnD: %s, pos: new THREE.Vector3(1.2, .01, 1.4), opts: %s });"
            " f.dynamic = true; f.keep = 1e12; FR.park.ensure(); FR.park.addChild(f); __nf[K] = f; } __tp(f, null, %s); })()") % (json.dumps(name), kind, unit, rad, r1, r1, opts, D)


def mol(name, m, D, js='', more=''):
    return name, new('mol', name, '1e-10', 40, '2.5e-8', "{mol:'%s'%s}" % (m, more), D), js


def atom(name, el, js=''):
    return name, new('atom', name, '1e-12', 600, '2.5e-9', "{el:'%s'}" % el, '6e-10'), js


def thing(name, at, D):
    return name, "(() => { const f = FR.things.find(t => t.opts.thing === '%s'); __tp(f, new THREE.Vector3(0, %s, 0), %s); })()" % (name, at, D), ''


def press(words):
    return "[...document.querySelectorAll('#sceneSecs button, #controls button')].filter(b => /%s/.test(b.textContent)).forEach(b => b.click())" % words


MODE = "document.querySelector('.chemModes button[data-k=%s]').click()"
EXTRA = [
    mol('mol caffeine', 'caffeine', '4.5e-9'), mol('mol ethanol', 'ethanol', '4e-9'),
    mol('mol water forces', 'water', '4e-9', MODE % 'forces'), mol('mol ammonia forces', 'ammonia', '4e-9', MODE % 'forces'),
    mol('mol build', 'ethanol', '4e-9', MODE % 'build'),
    mol('mol build from one atom', 'ethanol', '4e-9', MODE % 'build' + "; setTimeout(() => MOLX.bAct('start:C'), 250)"),
    mol('mol long name', 'popc', '9e-9', '', ", cname:'POPC, a common membrane phospholipid (one lipid of the bilayer)'"),
    ('crystal', new('crystal', 'crystal', '1e-10', 18, '2.5e-8', "{id:'halite'}", '3e-9'), ''), ('liquid', new('liquid', 'liquid', '1e-10', 18, '2e-8', '{}', '3e-9'), ''),
    ('gas', new('gas', 'gas', '1e-9', 30, '2e-7', '{}', '4e-8'), ''), ('plasma', new('plasma', 'plasma', '1e-9', 30, '2e-7', '{}', '4e-8'), ''),
    ('plant cell', new('cell', 'plant cell', '1e-6', 16, '2.5e-4', "{type:'plant'}", '4e-5'), ''), ('bacterium', new('cell', 'bacterium', '1e-6', 3, '2.5e-5', "{type:'bacterium'}", '4e-6'), ''),
    atom('atom gold', 'Au'), atom('atom one subshell', 'Fe', press('One subshell')), atom('atom any n, l, m', 'H', press('Any n')), atom('atom bohr', 'H', press('Bohr')),
    ('dna replication', '(() => { __tp(FR.dna, null, 2e-8); })()', press('eplicat')), ('dna chromatin', '(() => { __tp(FR.dna, null, 4e-8); })()', press('hromatin')),
    ('Standard Model', "(() => { FR.nuc.ensure(); FR.proton.ensure(); const f = FR.proton.children.find(c => c.type === 'sm'); f.ensure(); PX.smFocus(f, null); __tp(f, PX.smPos(f, null), PX.smD(3.8e-17)); })()", ''),
    thing('dog', '.3', '1.6'), thing('oak', '6', '24'), thing('flower', '.3', '.6'), thing('mushroom', '.1', '.4'), thing('li_cell', '0', '.12'),
]
SHORT_PLACES = ['Oxygen atom', 'Base pair (molecule)', 'DNA', 'Heart', 'People', 'Earth', 'Nearest stars', 'Solar system (to Neptune)', 'Observable universe', 'mol caffeine', 'mol water forces',
                'mol build', 'mol build from one atom', 'mol long name', 'atom gold', 'atom any n, l, m', 'atom bohr', 'dna replication', 'dog', 'gas', 'Standard Model']

RESET = ("(() => { try { if (TRAILS.cur && TRAILS.leave) TRAILS.leave(); } catch (e) {} try { SCALE.close(); } catch (e) {} closePops(); document.querySelectorAll('.pop.open, #scalePop.open').forEach(e => e.classList.remove('open'));"
         " document.body.classList.remove('trackOpen', 'srchFull'); closeInfo(); cancelTour(); document.querySelectorAll('.seg.open').forEach(e => e.classList.remove('open')); document.getElementById('toasts').innerHTML = ''; crumbMenuClose();"
         " panelShow('test'); document.getElementById('panel').classList.remove('tall'); document.getElementById('panelBody').scrollTop = 0; })()")
CARD = ("(() => { const c = []; for (let y = .3; y <= .62; y += .08) for (let x = .25; x <= .6; x += .07) c.push([x, y]); c.sort((a, b) => Math.hypot(a[0] - .42, a[1] - .45) - Math.hypot(b[0] - .42, b[1] - .45));"
        " for (const [x, y] of c) { if (document.elementFromPoint(x * innerWidth, y * innerHeight) !== document.getElementById('c')) continue; const h = pickAt(x * innerWidth, y * innerHeight); if (h && !isBackdrop(h)) { selectHit(h); panelShow('click'); return 1; } } return 0; })()")
VIEWS = "(() => { const m = [...document.querySelectorAll('#controls .segMore')].find(x => x.offsetParent && getComputedStyle(x).display !== 'none'); if (m) { m.click(); return 1; } return 0; })()"
LONG = "toast('One carbon atom, with four open bonds: click a pale ball to add a carbon atom there.')"
TWO = "toast('Kept in this browser: C₂H₅NO (built 12/12/2026)'); toast('Now click the atom to join it to. Escape cancels.')"
LOAD = "loadNote('the surfaces of the body', new Promise(r => setTimeout(r, 2500)))"
KEY_P = "document.dispatchEvent(new KeyboardEvent('keydown', { key: 'P', code: 'KeyP', shiftKey: true, bubbles: true }))"
SEARCH_ON = "(() => { if (innerWidth < 1000) document.getElementById('srchBtn').click(); const q = document.getElementById('srchQ'); q.focus(); q.value = 'heart'; q.dispatchEvent(new Event('input', { bubbles: true })); })()"
SEARCH_OFF = "(() => { const q = document.getElementById('srchQ'); q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true })); q.blur(); const x = document.getElementById('srchX'); if (x && innerWidth < 1000) x.click(); const p = document.getElementById('srchPanel'); if (p) p.classList.remove('open'); })()"
TIP = "(() => { const L = freeArea(); mouse.has = true; mouse.touch = false; mouse.x = L.r - 12; mouse.y = L.b - 12; tipEl.textContent = 'Click to add a carbon atom here, joined by a single bond'; tipEl.classList.add('show'); tipPlace(); })()"
# what can be opened or can appear: name, how, how long to wait (ms), how to put it away
MENUS = [
    ('long message', LONG, 350, ''), ('two messages', TWO, 350, ''), ('loading note and message', LOAD + '; ' + LONG, 600, ''), ('message while minimised', 'panelMinimise(); ' + TWO, 700, ''),
    ('hint', "message('Keep scrolling to go into the atom')", 350, ''), ('tooltip at the edge', TIP, 60, "tipEl.classList.remove('show')"),
    ('library', 'openLibrary(true)', 900, ''), ('questions', "document.getElementById('bQuestions').click()", 900, "document.getElementById('bQuestions').click()"),
    ('tracks', 'openTracks()', 900, ''), ('how big', 'SCALE.open()', 900, 'SCALE.close()'), ('search results', SEARCH_ON, 1800, SEARCH_OFF),
    ('time open', "document.getElementById('clockBtn').click()", 500, "document.getElementById('timeSec').open = false"),
    ('path menu', "(() => { const m = document.querySelector('#crumbList .more'); if (m) m.click(); })()", 500, 'crumbMenuClose()'),
    ('ruler list', 'openScalePop(innerHeight * .5, innerHeight, innerHeight * .5)', 400, "document.getElementById('scalePop').classList.remove('open')"),
    ('panel tall', "document.getElementById('panel').classList.add('tall')", 500, "document.getElementById('panel').classList.remove('tall')"),
    ('performance meter', KEY_P, 900, KEY_P), ('help', 'helpOpen()', 400, 'helpShut()'), ('tour bar', 'startTour(true)', 1200, 'cancelTour()'),
    ('trail', 'TRAILS.start(TRAILS.list ? TRAILS.list[0].id : Object.keys(TRAILS.by)[0], 0)', 1800, 'try { TRAILS.leave(); } catch (e) {}'),
    ('trail minimised', '(() => { TRAILS.start(TRAILS.list ? TRAILS.list[0].id : Object.keys(TRAILS.by)[0], 0); setTimeout(panelMinimise, 900); })()', 1800, 'try { TRAILS.leave(); } catch (e) {}'),
    ('circuit lab', "openLab('circuit')", 1500, "(document.getElementById('labBack') || { click() {} }).click()"), ('device lab', "openLab('device')", 1500, "(document.getElementById('labBack') || { click() {} }).click()"),
    ('periodic table', 'FR.atom.ensure(); ATM.openPicker(FR.atom)', 900, "(() => { const t = document.getElementById('ptable'); if (t) t.classList.remove('open'); })()"),
    ('topic card', "goToNode('bio_mitosis')", 1500, ''),
]
# the interface has settled: the camera's frame is built and has its controls, and no transition is running
SETTLE = """want => new Promise(done => { const t0 = performance.now(); let f = 0; const go = () => {
  const busy = document.getAnimations().some(a => a.playState === 'running' && a.effect && a.effect.getTiming().iterations !== Infinity);
  const ok = cam.A && uiFrame === cam.A && cam.A.built && !busy; f = ok ? f + 1 : 0;
  if ((f >= 4 && performance.now() - t0 > want) || performance.now() - t0 > 9000) done(ok); else requestAnimationFrame(go); }; go(); })"""


async def run(a, touch, sizes, found, stats):
    sizes = [(s, *map(int, s.split('x'))) for s in sizes]
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        st = {'cx': None, 'pg': None}

        async def open_page():
            if st['cx']: await st['cx'].close()
            st['cx'] = await b.new_context(viewport={'width': sizes[0][1], 'height': sizes[0][2]}, has_touch=touch, is_mobile=touch)
            pg = st['pg'] = await st['cx'].new_page(); pg.on('pageerror', lambda e: stats['errors'].append(str(e)[:200]))
            await pg.add_init_script(INIT); await pg.goto(a.base + '?fx=low&bloom=0&dpr=1&shadows=0' + a.query)
            await pg.wait_for_function("typeof LANDMARKS !== 'undefined' && LANDMARKS.length && cam.A", timeout=120000)
            await pg.wait_for_timeout(3500); await pg.add_script_tag(path=os.path.join(HERE, 'overlap.js'))

        async def ev(js, arg=None, tmo=40):
            try: return await asyncio.wait_for(st['pg'].evaluate(js, arg) if arg is not None else st['pg'].evaluate(js), tmo)
            except Exception as e: stats['errors'].append(js[:60] + ' :: ' + (str(e).split('\n')[0][:140] or 'timeout')); return None

        async def check(place, state, size):
            r = await ev('__audit()')
            if not r: return
            stats['states'] += 1; stats['free'][size].append(r['free'])
            for i in r['issues']:
                bare = lambda s: re.sub(r'\s+', ' ', re.sub(r'"[^"]*"', '', s)).strip()
                k = (i['type'], bare(i['a']), bare(i['b'])); g = found.setdefault(k, {'n': 0, 'sizes': collections.Counter(), 'places': collections.Counter(), 'ex': None, 'what': i['a'], 'shot': ''})
                g['n'] += 1; g['sizes'][size] += 1; g['places'][place + '/' + state] += 1
                if not g['ex']:
                    g['ex'] = f"{size} [{i['where']}] {i['more']}"
                    if a.shots:
                        g['shot'] = os.path.join(a.shots, f'{a.tag}{len(found):03d}.png')
                        try: await st['pg'].screenshot(path=g['shot'], timeout=12000)
                        except Exception: g['shot'] = ''
        await open_page()
        stops = [(l, '(() => { const L = LANDMARKS.find(l => l.label === %s); __tp(L.frame || FR.sm || cam.A, L.at, L.D); })()' % json.dumps(l), '') for l in await ev('LANDMARKS.filter(l => l.frame).map(l => l.label)')]
        every = stops + EXTRA; want = [s.strip() for s in re.split(r',(?! )', a.places)] if a.places else None if a.all else SHORT_PLACES
        jobs = [('place', s) for s in every if want is None or s[0] in want]
        if not a.places or a.menus: jobs += [('menu', (w, m)) for w in (['People', 'mol caffeine'] if a.all else ['mol caffeine']) for m in MENUS if not a.menus or m[0] in a.menus.split(',')]
        for n, (kind, J) in enumerate(jobs):
            if n and n % 12 == 0: await open_page()
            pg = st['pg']; wait = pg.wait_for_timeout
            if kind == 'place':
                name, go, after = J; print(f'  {name}', file=sys.stderr, flush=True)
                await ev(RESET); await ev(go); await ev(SETTLE, 900)
                if after: await ev(after); await ev(SETTLE, 900)
                for state in ('place', 'views', 'card', 'minimised'):
                    if state == 'card':
                        await pg.set_viewport_size({'width': sizes[0][1], 'height': sizes[0][2]}); await ev(SETTLE, 300)
                        if not await ev(CARD): continue
                    if state == 'minimised': await ev('closeInfo(); panelMinimise()')
                    for s, w, h in sizes:
                        await pg.set_viewport_size({'width': w, 'height': h})
                        if state == 'views':
                            await ev(SETTLE, 250)
                            if not await ev(VIEWS): continue
                        await ev(SETTLE, 600); await check(name, state, s)
                        if state == 'views': await ev("document.querySelectorAll('.seg.open').forEach(e => e.classList.remove('open'))")
            else:
                where, (name, js, ms, close) = J; go = next(s for s in every if s[0] == where)[1]; print(f'  {where} + {name}', file=sys.stderr, flush=True)
                for s, w, h in sizes:
                    await pg.set_viewport_size({'width': w, 'height': h}); await ev(RESET); await ev(go); await ev(SETTLE, 450); await ev(js); await wait(ms); await check(where + ' + ' + name, 'menu', s)
                    if close: await ev(close); await wait(150)
        await b.close()


async def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--base', default='http://localhost:8765/index.html'); ap.add_argument('--all', action='store_true'); ap.add_argument('--sizes', default=''); ap.add_argument('--places', default=''); ap.add_argument('--menus', default='')
    ap.add_argument('--query', default=''); ap.add_argument('--shots', default=''); ap.add_argument('--tag', default=''); a = ap.parse_args()
    if a.shots: os.makedirs(a.shots, exist_ok=True)
    sizes = a.sizes.split(',') if a.sizes else DESK + TOUCH if a.all else SHORT
    found, stats, t = {}, {'states': 0, 'free': collections.defaultdict(list), 'errors': []}, time.time()
    for touch, some in ((False, [s for s in sizes if s not in TOUCH]), (True, [s for s in sizes if s in TOUCH])):
        if some: await run(a, touch, some, found, stats)
    for k, g in sorted(found.items(), key=lambda x: (x[0][0], -x[1]['n'])):
        print(f"{g['n']:4d} {k[0]}: {g['what'][:80]}" + (f' / {k[2]}' if k[2] else '') + '\n       ' + ' '.join(f'{s}:{c}' for s, c in g['sizes'].items()) + ' | ' + '; '.join(s for s, _ in g['places'].most_common(3)) + f" | {g['ex']}" + (f" | {g['shot']}" if g['shot'] else ''))
    print('the scene is in view on: ' + ', '.join(f'{s} {sorted(v)[len(v) // 2]:.0%}' for s, v in stats['free'].items()))
    for e, c in collections.Counter(stats['errors']).most_common(12): print(f'error x{c}: {e}')
    print(f"{stats['states']} states, {len(found)} kinds of overlap, {time.time() - t:.0f} s"); return 1 if found else 0


if __name__ == '__main__': sys.exit(asyncio.run(main()))
