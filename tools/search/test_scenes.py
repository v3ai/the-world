"""Every tissue close-up that search offers (rows marked m:"scene" in data/search/index.json) must be reachable with the real keyboard:
types the row's title into the search field, presses Enter, waits for the flights, and checks the camera ended INSIDE the scene (a frame of that scene
in the camera's chain) with a card open. Prints PASS/FAIL per scene; exit code 1 on any FAIL, console error or warning.
  WT_URL=http://127.0.0.1:8195/index.html /home/rhett/projects/how/.devtools/venv/bin/python -I tools/search/test_scenes.py [look=2] [part of a row id ...]
One browser, slow machine: about one to two minutes per scene."""
import sys, os, json, time, re
sys.path.insert(0, '/home/rhett/projects/how/.devtools/harness')
os.environ.setdefault('WT_URL', 'http://127.0.0.1:8195/index.html')
os.environ.setdefault('WT_SHOTS', '/home/rhett/projects/how/.devtools/shots/search')
from wt import World
here = os.path.dirname(os.path.abspath(__file__))
IX = json.load(open(os.path.join(here, '..', '..', 'data', 'search', 'index.json')))['e']
rows = [e for e in IX if e.get('m') == 'scene']
only = [a for a in sys.argv[1:] if a != 'look=2']
if only: rows = [e for e in rows if any(o in e['id'] for o in only)]   # e.g. test_scenes.py kidney cornea
url = os.environ['WT_URL'] + ('?look=2' if 'look=2' in sys.argv else '')
bad = 0
with World(url=url) as w:
    w.settle(4)
    for e in rows:
        stype, sid = e['sc'].split(':')
        w.js("closeInfo(); jumpTo(FR.park, new V3(0,1,0), 8); fly=null"); w.settle(1.5)
        w.page.keyboard.press('/'); w.page.evaluate("document.querySelector('#srchQ').value=''")
        w.page.type('#srchQ', e['t'], delay=15); w.settle(.6)
        first = w.js("(()=>{const r=document.querySelector('#srchPanel .srow'); return r ? r.querySelector('b').textContent : null})()")
        w.page.keyboard.press('Enter'); w.settle(2); w.wait_fly(300)
        for _ in range(10):
            w.settle(2.5)
            if not w.js("!!fly"): break
            w.wait_fly(240)
        inn = w.js("chainOf(cam.A).some(f => f.type === '%s' && f.opts && (%s))" % (stype, ("f.opts.id === '%s'" % sid) if stype == 'tissue2' else ("f.opts.kind === '%s'" % sid)))
        t1 = time.time()
        while time.time() - t1 < 12 and not w.js("!!(document.querySelector('#info.open h2')||{}).textContent"): w.settle(0.6)   # the card is put back a moment after the camera is still
        card = w.js("(document.querySelector('#info.open h2')||{}).textContent||''")
        ok = bool(inn) and bool(card) and first and e['t'].lower()[:12] in first.lower()
        bad += 0 if ok else 1
        print('%s %-28s typed %-44r first row %-40r inside=%s card=%r via %s D=%.3g' % ('PASS' if ok else 'FAIL', e['id'], e['t'], first, inn, card, e['via'], w.js('cam.D')), flush=True)
    warns = [l for l in w.logs if l.startswith('warning') and 'GPU stall' not in l and 'GL Driver' not in l]
    print('console errors:', w.errors[:3], 'warnings:', warns[:3])
    bad += len(w.errors) + len(warns)
print('RESULT: %d failures of %d scenes' % (bad, len(rows)))
sys.exit(1 if bad else 0)
