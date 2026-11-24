#!/usr/bin/env python3
"""Reader-text checks for the card, trail and descent data. Run from the repository root:  python3 tools/check_content.py
Fails (exit 1) on:
  - an id in parents, parts, made_of, processes, related, needs or focus that is not a card;
  - a book section slug in `refs` that is not in data/library/books.json;
  - builder's voice in text a visitor reads ("sources opened", "not opened", "by my calculation", "not built yet", "in the collection yet", "not measured here" ...);
  - a raw caret power such as 10^6 (write 10⁶);
  - an American spelling of a word the cards write the British way (colour, centre, behaviour, fibre ...);
  - an unescaped '<' followed by a letter or '<' in a card formula;
  - a `molecules` entry that is neither a card nor a molecule in data/molecules_all.json nor a protein file in data/proteins;
  - a card whose Basics repeats its bold summary word for word.
Figure expressions (data/viz) and ids are not checked."""
import json, re, glob, os, sys
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
man = json.load(open('data/nodes/manifest.json')); files = man['files'] if isinstance(man, dict) else man
nodes = {}
for f in files:
    f = f if f.endswith('.json') else f + '.json'
    for n in json.load(open('data/nodes/' + f)): nodes[n['id']] = (n, f)
books = json.load(open('data/library/books.json')); slugs = set()
def walk(o):
    if isinstance(o, list):
        if len(o) >= 3 and isinstance(o[2], str) and re.match(r'^\d+-\d+', o[2]): slugs.add(o[2])
        for x in o: walk(x)
    elif isinstance(o, dict):
        for v in o.values(): walk(v)
walk(books)
mols = {m['id'] for m in json.load(open('data/molecules_all.json'))['index']}
prot = {os.path.basename(p)[:-5] for p in glob.glob('data/proteins/*.json')}
VOICE = re.compile(r"sources? opened|\bnot opened\b|by my calculation|not built yet|in the collection yet|not (?:measured|confirmed|checked) here|not read for this scene|seen only in a search snippet|\bthe report\b|no source opened", re.I)
AMER = re.compile(r"\b(color\w*|center(?:s|ed)?|behavior\w*|fibers?|neighbor\w*|favor\w*|defenses?|analyze[ds]?|liters?|catalogs?)\b")
errs = []
def texts(o, path=''):
    if isinstance(o, str): yield path, o
    elif isinstance(o, dict):
        for k, v in o.items():
            if k in ('id', 'where', 'ext', 'refs', 'kn', 'lab', 'viz', 'preset', 'hotspot', 'mesh'): continue
            yield from texts(v, path + '/' + k)
    elif isinstance(o, list):
        for i, v in enumerate(o): yield from texts(v, path + '/' + str(i))
for i, (n, f) in nodes.items():
    for k in ('parents', 'parts', 'made_of', 'processes', 'related', 'needs', 'focus'):
        for r in n.get(k) or []:
            if r not in nodes: errs.append(f'{f} {i}: {k} -> unknown card {r}')
    for r in n.get('refs') or []:
        if len(r) >= 3 and r[2] not in slugs: errs.append(f'{f} {i}: refs slug {r[2]} not in books.json')
    for m in n.get('molecules') or []:
        if m not in nodes and m not in mols and m not in prot: errs.append(f'{f} {i}: molecules entry {m} unknown')
    fm = n.get('formula') or ''
    if re.search(r'<[<A-Za-z=]', fm) and not re.search(r'</?(sub|sup|i|b|span)\b', fm.split('<<')[0] if '<<' in fm else fm) and '<' in fm: errs.append(f'{f} {i}: formula has an unescaped <')
    b = (n.get('layers') or {}).get('basics') or ''
    if n.get('summary') and re.sub(r'<[^>]+>', '', b).strip() == n['summary'].strip(): errs.append(f'{f} {i}: basics repeats the summary')
    for p, t in texts(n):
        if VOICE.search(t): errs.append(f'{f} {i}{p}: builder voice: {VOICE.search(t).group(0)}')
        if re.search(r'\b10\^[-−{]?\d', t): errs.append(f'{f} {i}{p}: raw caret power')
        if AMER.search(re.sub(r'<[^>]+>', ' ', t)): errs.append(f'{f} {i}{p}: American spelling {AMER.search(t).group(0)}')
for f in glob.glob('data/trails/*.json') + glob.glob('data/descent/materials.json'):
    if f.endswith('manifest.json'): continue
    for p, t in texts(json.load(open(f))):
        if VOICE.search(t): errs.append(f'{f}{p}: builder voice: {VOICE.search(t).group(0)}')
        if re.search(r'\b10\^[-−{]?\d', t): errs.append(f'{f}{p}: raw caret power')
for e in errs[:80]: print(e)
print(f'{len(nodes)} cards checked, {len(errs)} problems')
sys.exit(1 if errs else 0)
