# Roadmap: closer to the real world, better at teaching

Written in November 2026 after a review of the science in every part of The World and of the research on how people learn from explorers like it. It records what changed in that round, what to do next, and why, with sources. The desktop edition has its own plan in [DESKTOP.md](DESKTOP.md).

The test for every item is the same as for the rest of the app: put measured data where there is measured data, and say plainly what is drawn from typical values, what is a symbol, and what is unknown.

## 1. Done in this round

### Real data where there were stand-ins

| place | before | now | made by |
|---|---|---|---|
| Observable universe: the shell of the oldest light | invented colours | Planck's SMICA map of the cosmic microwave background, facing the way it lies on our sky, sampled per pixel by Galactic longitude and latitude | `tools/astro/cmb.py` |
| Cosmic web | random points joined into threads | the 42,294 galaxies of the 2MASS Redshift Survey out to about 285 Mpc, placed by redshift in the Local Group's frame, each clickable with its own card | `tools/astro/galaxies_2mrs.py` |
| Milky Way | four generic arms, an artist's bar | the seven arms fitted by Reid et al. 2019 to maser parallaxes, with their own pitch angles, kinks and widths; the bar and boxy bulge at their measured sizes and angle; a button that shows which parts of the arms are measured (the Sun's side only) | `js/world_space.js` (FT.milkyway) |
| The Sun's distance from the centre | 8.2 kpc | 8.277 kpc (GRAVITY 2022) | `js/world_common.js` (SUN_GAL) |
| Solar neighbourhood | stars only | a toggle for the 4,565 stars within 2,500 pc known to have planets, each with a card listing its planets (6,473 confirmed, NASA Exoplanet Archive, 28 Nov 2026) | `tools/astro/exoplanets.py` |
| The ISS | on an orbit of the right shape, at a made-up place | where today's orbital elements put it (CelesTrak, cached six hours), with height, ground point and speed on its card; checked at 56 km from an independent tracker a day after the elements | `issOrbit`, `issState` in `js/world_space.js` |

Checks that the geometry is right: the Milky Way's arm tangents fall at Galactic longitude 327.7°, 306.3°, 285.9° and 337.1°, against Reid's 327.5°, 306.1°, 285.6° and 337.0°. The ISS sits over the right place on the globe (screenshot: 34.9° N, 6.9° W, over the Strait of Gibraltar).

### Facts corrected

The audits found and fixed outdated or wrong statements in the element table, the body cards, the park's animals and plants, the knowledge map and the galaxy and Solar System tables. Among them:

- **Particles:** the W mass (PDG 2026), the Higgs mass and the neutron lifetime (bottle against beam).
- **Masses and sizes:** the bound on the neutrino masses, the proton radius and the Large Magellanic Cloud's mass.
- **Cosmology:** the Hubble tension with its current values.
- **Human biology:** the human cell count (Hatton 2023) and the receptor genes of a dog's nose against a person's.
- **Heavy elements:** the half-lives and discovery credits of the heaviest elements.
- **Solar System:** Eris's day.

A bug in the particle build tool that misplaced the exponent of PDG values such as `1637+-4E-15` is fixed at its source.

The frontier list (`data/knowledge/frontier.json`) has 33 entries, re-dated where the science moved: DESI and DES on dark energy, the little red dots, KATRIN and JUNO, the exoplanet count.

### Learning features

- **Predict first.** Thirty trail stops now ask a question before they show their text. The text opens once you have chosen, and the answer explains itself.
- **Check yourself.** Each of the 15 trails ends with three questions, and the best score is kept in the browser.
- The trail checker (`tools/trails/check_trails.mjs`) checks every question: its options, its answer, and an explanation of at least a sentence.

### Second round (29 Nov 2026)

- **Predict the size and "How many fit".** Items 1 and 3 of section 3, as a "How big?" pop (`js/scale.js`, `data/scale/things.json`, 38 sizes with their sources). The guess is on a logarithmic slider, the miss is given in powers of ten, the answer is placed on a strip among familiar sizes, and the average miss of your guesses is kept. The comparator gives the ratio in words, the gap in powers of ten, both things drawn to scale, an everyday pair at the same ratio, and states the rule after the comparison. It is not yet offered before a ruler jump or "Look inside", as the item proposed.
- **Misconception blocks.** Item 2: 40 entries on 116 cards (`data/knowledge/misconceptions.json`), each with the idea, what is true, the evidence and a checked source; checked by `tools/knowledge/check_misconceptions.mjs`.
- **Spaced review.** Item 5: each check question answered comes back after 1, 3, 7 and 21 days (to the start if answered wrong), at the top of the Questions list, with a count on the Questions button.
- **Live space weather and the Sun today.** Two rows of section 4 (`js/live.js`).
- **Navigation.** The Standard Model view is held flat and upright by default; a drag slides across the table, and a button frees it to turn in 3D. A double click on something already on the screen now flies straight to it: it used to back out first (from 14 m to 41 m before diving into a leaf at 2.5 cm). A click on a new thing no longer first flies to the thing selected before.

### Third round: real surroundings (29 Nov 2026)

- **The realistic picture is the default** (`?look=1` or the Realistic button for the illustrated one); phones get its cheaper level.
- **No black islands.** Every zoomed-in scene sits in what surrounds it, faded into a haze of its own colour (DESIGN.md, section 3): the skin cell packed among its neighbouring keratinocytes (cut ones show their nucleus and mitochondria in section); blood cells in plasma, leaf cells in the leaf, DNA and molecules from it in the nucleoplasm, molecules in water, a gas in air, a crystal in more of itself, a tissue block in more of its tissue; skin, soil, sand, rock, ice, the Moon and Mars running to the horizon under their sky (arm hairs lie along the skin, 8 mm long); organs cut open with the park out of focus behind; the CPU core, logic gates and transistor among copies of themselves.
- **Organs cut open are solid.** The cut faces are filled in the colour of the cut tissue (stencil caps), not hollow shells; the brain is a grey cortex round white matter, its folds smoothed from the reduced mesh.
- **The park's hills** carry as much variety in their turf as the flat lawn.
- **Shadows.** Leaves and other card-drawn plants cast the shadow of what is drawn on them (three r128's shadow pass ignored the cut-out, so an oak's crown cast a mass of square tiles with stepped edges); the woman casts a shadow (only the man did).
- **Organs cut open on a turned body** are cut square to it (the plane assumed an unturned body); the woman's brain section is filled where her reduced parts do not meet.
- **The pond** is seen from a low angle on arrival, so its water shows its ripples and the sky in it, not a dark disc seen from overhead.
- **London is real ground.** Above Greenwich the land is ESA WorldCover 2021's land cover (10 m), drawn in typical summer colours: the Thames, the city, the reservoirs, the green belt and the estuary are where they are, out to the haze at the horizon 600 km off (tools/region/london_landcover.py). It was an 80-km disc of generated pattern ending in the globe's blur.
- **Landing anywhere in London** lands in what is there: within 10 km of the park, houses and streets stand where the map says the ground is built up, woods where it is wooded, and open ground (Blackheath, parks, the river) stays open, on ground coloured by its cover. The houses are a typical pattern of terraces with sash windows, flats and plane trees (the note says they are not the real buildings). Further out a built-up spot gets the same streets everywhere, a wood the forest landscape, the estuary water. Zooming into a house leads into brick. It used to be grass with cone trees in the middle of the city.
- **Greenwich Park stands in London.** Beyond its own 300 m (its lawn, oaks, pond and hills) the park is surrounded by what the land-cover map has there: the real park's woods, the open heath of Blackheath to the south, streets of houses round both, the Thames and the Isle of Dogs beyond, on the real ground from 170 m out (the Environment Agency's lidar, 10 m): the park's hill stands 45 m above the river, the escarpment falls to Greenwich, Blackheath is level with it. It was ringed by invented fields, hedgerows, woods and ridges.
- **Every landscape's ground** lost a 4-m colour ripple that drew mown stripes across it, and a hover no longer lights a 120-m square of it.

### Fourth round: loading and London's streets (29 Nov 2026)

- **The first picture comes in about half the time.** On a 25 Mbit/s connection, measured in a test browser: the park appears after 4.5 s, where it took 8.4 s, and its London surroundings are ready after 16 s, where they took 37 s; the first minute fetches 21 MB, where it fetched 39 MB.
  - **Pictures are fetched for what is seen.** The start builds every scene from the universe down to the park, and each asked for its pictures (the planets' maps, the Moon's, the Milky Way's): 10 MB before the park's own. A picture asked for by a scene not yet drawn is now fetched when that scene is first drawn, and the rest follow in the background once the start is quiet, nearest scenes first (not when the browser asks to save data; `?defer=0` turns it off). A flight fetches the pictures of where it is going as it sets off; a picture held in a shared cache is fetched as soon as a frame that is seen asks for it. The 3.5-MB star catalogue waits for the stars' scene in the same way.
  - **The start's data is asked for all at once.** The steps of the start each waited for their data before the next asked for its own: nine waits in a row. All of it is now asked for at the outset.
  - **Pictures read back into the program are kept in memory** (`willReadFrequently`): reading a map's pixels back from the graphics card stalled the page for seconds in some browsers.
  - **The park's ground no longer recompiles** when London's map arrives (a switch in place of a compile-time define), and the wide land-cover map is fetched only when the region above London is first seen.
- **London's streets are laid out by district.** Squares of 520 m on a grid fixed to the park, each with its own street direction, so the streets turn from one district to the next, and the park's surroundings and a landscape landed in anywhere build the same houses where they overlap (they did not: a landing near the park swapped one street plan for another). A house stands wholly in its district, and is shaded by where it stands, so every frame draws it alike.
- **London's ground is real out to 12 km.** A second lidar map (80 m apart, 140 KB) carries the park's ground past 3 km, where the edge of the first map was smeared outwards, and London landscapes now stand on the real ground too, not a plain; their houses and streets follow the ground's own mesh (they sank into it on one slope and floated over the next). A landscape reached straight from an address before London's maps have come is built again once they have.
- **A London landscape draws 640,000 triangles, not 4.7 million.** Trees beyond 350 m are coarser, without trunks and without shadows of their own, and there are at most 14,000 of them in the woods.
- **The park's houses take the park's own haze**, as its ground and trees do; three.js's fog greyed them out a kilometre off.
- The invented trees round the park are freed when the real ones replace them (they stayed in memory), and the replacement is made before the old ones go.

## 2. Why these features, and what the evidence says

Ordered by learning gained per hour of work. Effect sizes are from meta-analyses unless marked.

1. **Prediction before a reveal.**
   - Asking a question before study, and making the learner guess, gives g ≈ 0.54, rising to 0.65 when a guess is produced (St. Hilaire et al. 2024, *Psychonomic Bulletin & Review*, doi:10.3758/s13423-023-02353-8).
   - The surprise of a wrong prediction tracks learning, but only when a prediction was made (Brod, Hasselhorn and Bunge 2018).
   - Caution: generative tasks help less before secondary school (Brod 2021), and trying before instruction reverses for grades 2 to 5 (Sinha and Kapur 2021, g = 0.36 overall). Predictions therefore always have a skip button.
2. **Low-stakes quizzing.**
   - Classroom quizzing gives g = 0.50 over 222 studies (Yang et al. 2021).
   - Practice tests do best with a gap of 1 to 6 days before the final test (Adesope et al. 2017).
3. **Spacing.** Spreading retrieval out beats massing it: g = 0.74 (Latimier et al. 2021).
4. **Refutation text.**
   - Naming a misconception and explaining why it is wrong gives g = 0.41 (Schroeder and Kucera 2022).
   - A 2024 meta-analysis of 76 studies agrees (Danielson et al. 2024); its pooled effect was not confirmed.
5. **Scale.**
   - Learners anchor scale on their own body and familiar units (Cheek, LaDue and Shipley 2017).
   - Most adults split the number line at thousand, million and billion (Landy et al. 2017).
   - Analogy, prediction and corrective feedback build a linear sense of magnitudes beyond experience (Resnick et al. 2017).
6. **Comparison.** Comparing cases side by side helps, most when the principle is stated after the comparison (Alfieri et al. 2013; an effect of about d = 0.5, not confirmed).
7. **3D and immersion.**
   - Presence alone does not teach: immersive VR raised presence and lowered learning (Makransky, Terkildsen and Mayer 2019).
   - Summarising between segments restored it (Parong and Mayer 2018).
   - Signalling (d ≈ 0.38, Alpizar et al. 2020) and segmenting (Rey et al. 2019) help.
8. **Simulations.** Goals with built-in feedback guide learners better than instructions do (PhET's "implicit scaffolding", Podolefsky, Moore and Perkins 2013). Light guidance alone gives broad, shallow exploration (Chamberlain et al. 2014).

## 3. Next: learning features

| # | feature | what it is | evidence |
|---|---|---|---|
| 1 | Predict the size (done, as a game; not yet before a jump) | Before a ruler jump or "Look inside", a one-tap estimate on a logarithmic slider ("How many cells span a hair?"), then the answer on the ruler, with the miss in powers of ten. The size data already exists. | 1, 5 |
| 2 | Misconception blocks (done: 40) | A `misconception` field on cards and knowledge topics, shown as "A common idea / What is true / Why". Start with the classic ones: electrons orbit like planets, the seasons come from the Earth's distance from the Sun, veins carry blue blood, a tree's mass comes from the soil. | 4 |
| 3 | "How many fit" comparator (done) | Pick any two things and see the ratio, the gap in powers of ten, nested outlines at true scale and one sentence of analogy, with the principle stated after. | 5, 6 |
| 4 | Landmark ladder | During zooms, keep a chain of familiar anchors one power of ten apart on the ruler (skin cell, hair, ant, you, house, city...), and say thousand, million, billion in words as they are crossed. | 5 |
| 5 | Spaced review (done) | On a return visit after 1, 3, 7 or 21 days, three questions from trails already walked, kept only in the browser. | 2, 3 |
| 6 | Checks for tracks | The same end-of-unit questions for the Tracks as for the trails. | 2 |
| 7 | Signalled flights | In a long flight, dim unrelated labels, name each frame as it is crossed with one line, and pause briefly at the boundaries. | 7 |
| 8 | Challenges | Goal-only tasks with feedback: "Find something a million times smaller than you", "Find the place that is mostly empty space". | 8 |
| 9 | Explain it back | At a trail's answer, choose the best of three explanations, or write one sentence and compare it with a model answer. Optional. | 1, 7 |

## 4. Next: real data

| item | source | state | notes |
|---|---|---|---|
| Today's Earth from orbit | NASA GIBS (VIIRS NOAA-20 true colour, CORS open; 2,048 × 1,024 is 0.5 MB) | tested, not built | A toggle on the Earth, in place of the sample cloud image. It has swath gaps and black polar night, which must be explained, not hidden. Use NOAA-20 or 21: the SNPP layer came back black for the date tried. |
| The Sun today | GOES SUVI 171 Å and 304 Å (NOAA SWPC, CORS open) or Helioviewer | built (171 Å) | A toggle on the Sun: today's corona in extreme ultraviolet, labelled as a wavelength the eye cannot see. |
| Space weather | NOAA SWPC planetary K index, solar-wind speed and field (CORS open) | built | Facts on the atmosphere's card, shown only while the date is today: how disturbed the magnetic field is now, and the chance of aurora. |
| Every moon | JPL SSD planetary satellite mean elements (HTML table; each row has its own reference frame) | downloaded | The table lists 115 moons for Jupiter and 292 for Saturn, including provisional designations. Check against the IAU and the Minor Planet Center before quoting counts. |
| Measured star properties | Gaia DR3 astrophysical parameters, through the ARI Heidelberg TAP service (no CORS: bake at build time) | query tested | The brightest stars (G < 4) have no values, and hot stars' GSP-Phot temperatures run low. Prefer `teff_gspspec`. Gaia DR4 is imminent (ESA's archive was down to prepare it on 28 Nov 2026), so wait for it. |
| The cosmic web, deeper | 2M++ (69,160 real galaxies), Cosmicflows-4 (measured distances), later DESI DR1 | identified | Cosmicflows-4 would let a toggle show the difference between redshift space and real distances, a strong lesson about how distances are measured. |
| Public-domain microwave map | WMAP 9-year ILC (NASA LAMBDA) | script ready | `tools/astro/cmb.py` takes it as is. Use it if the Planck map's non-commercial licence ever matters. |

## 5. Next: renderer and desktop

See [DESKTOP.md](DESKTOP.md): first a module bootstrap and the move from three.js r128 to r187 (in two hops, with screenshot comparisons), then an Electron edition with local high-definition data packs. WebGPU comes in only where it pays.

## 6. Known gaps that remain

- **The dog in the park** is still a pale, blobby stand-in. A better model needs a choice of source (a licensed scan, or one made for the site): rollout step 16 of DESIGN.md.
- **The brain's white matter is drawn, not measured.** The man's brain data has the cortex's folds but nothing inside them; the white matter is a smooth solid under the folds (the note says so). The woman's data has real white-matter parts, not yet used in her brain view.
- **Neighbours of a chip part are copies of it**, not the real rest of the die; the notes say so.
- **The park's middle is invented.** Within 170 to 300 m of you the lawn, its hills, pond and oaks are an invented layout on level ground, not the real park's slopes, paths and avenues (Blackheath Avenue, the Observatory). The real fall from the Observatory to the river is squeezed into the ring (170 to 330 m) where the invented middle meets the lidar. The lidar covers 12 km round it (10 m within 3 km, 80 m beyond).
- **London's buildings are typical, not real.** The real streets and buildings (OpenStreetMap, ODbL), baked into one compact file for a few kilometres round the park, would be the next step. Street trees and woods away from the park are faceted crowns, not the park's leafy boards.
- **The start still fetches every topic card** (3.8 MB of JSON in data/nodes, about a quarter of that compressed) before the first picture; they could come after it.
- **The haze at the horizon of a landscape on Earth** is a darker blue than the sky above it, so it reads as a band of sea.
- **The generic grass and forest landscapes** (away from London) are flat colour and cone trees.

- **Check-script warnings that were already there.** `tools/check_content.py` reports 7 problems in cell cards: dangling `related` and `parents` ids, and three phrases in a builder's voice. `tools/astro/check.py` looks for `data/stars/stars.bin`, which no longer exists. Both were the same before this round. The browser test of every trail stop (`tools/trails/test_trails.py`) passes 96 of 100 stops; stops 4 to 7 of "Why is a leaf green?" fail with `no button: Plant cell`, exactly as before this round.
- **CelesTrak refuses repeated downloads.** It answers 403 to an address that fetches the same elements more than once in two hours. A visitor's browser caches them for six hours, but many fresh test browsers in a row trip it, and the browser then logs a console error (the trail UI test counts console errors).
- **A double click on something far behind the thing in front of you** (the dog's coat seen past the bee) still backs out before it goes in: the straight path would pass the camera through the nearer thing.
- **Arms on the far side.** The Milky Way's arms there are the near-side fits continued, not measurements. The stars along all of them are generated.
- **Redshift-space distortion.** The 2MASS galaxies are placed by redshift, so clusters are stretched toward us. That is explained on screen, not corrected.
- **The ISS is not propagated with full SGP4.** Its position drifts by tens of km a day away from its elements' epoch, more during strong solar activity.
- **The total mass of the Milky Way is disputed.** Gaia rotation curves that fall beyond about 15 kpc suggest 2 × 10¹¹ to 6.5 × 10¹¹ solar masses; streams, satellites and the timing argument suggest about 10¹². The frontier entry `milky_way_mass` says so.
