# Ten to a hundred times more detail

A plan, written 30 November 2026. It covers what has to be true for the world to hold 10 times, and then 100 times, as much detail. Realism, meaning how real things *look*, is paused (see [DESIGN.md](DESIGN.md) section 5); this plan is about how much there *is*.

"More detail" here means more distinct, named, sourced things to find, at every scale and in every branch of the zoom. It also means deeper descents, finer parts within each model, and more states over time. It does not mean more polygons for their own sake.

## Contents

1. [What we count](#1-what-we-count)
2. [Foundations: what makes 10× possible at all](#2-foundations-what-makes-10-possible-at-all)
3. [Content, branch by branch](#3-content-branch-by-branch)
4. [Already noted elsewhere, folded in](#4-already-noted-elsewhere-folded-in)
5. [Order of work](#5-order-of-work)
6. [Constraints and risks](#6-constraints-and-risks)

---

## 1. What we count

Detail has to be measured, or "10×" means nothing. Five numbers, tracked by a script (F1 below) and shown in a coverage report:

| measure | what it is | why |
|---|---|---|
| **Density** | distinct named things visible, per factor of 10 in scale, along each branch of the zoom | the felt quantity: how often something new appears as you zoom |
| **Depth** | for each part of each model, how many levels it leads through before a generic stand-in or an honest stop | the descent: every part should lead somewhere specific |
| **Resolution** | named parts per model (a dog's 134, a cell spec's 10) | how much you can click inside one thing |
| **States** | distinct states or processes you can play per model (open or shut, firing, beating) | detail in time |
| **Facts** | sourced numbers per card and per part | detail in what you can learn |

### Where it stands now (30 Nov 2026)

| layer | now | ×10 | ×100 |
|---|---|---|---|
| topic cards | 2,103 | 20,000 | (a card per named thing; most scaffolded, then checked) |
| park things (models) | 11, with 645 parts | 100 species | 1,000 (the species recorded in the park) |
| parts of park things leading to a specific tissue or material | dog 128 of 134, flower 23 of 47, grass 28 of 58 (the rest fall to a generic plant or animal cell) | all | all, each to its own tissue |
| tissue scenes | 45, with 326 populations | 200 | 1,000 |
| cell types with a measured model | 58 of 110 listed (531 parts in all) | 300 | 1,000+ (the Cell Ontology lists about 2,500) |
| cell shapes (builders) | 15 | 30 (composed from a part library) | the part library makes new shapes data, not code |
| organelles as places to go into | 0 (organelles are parts of cells, never scenes) | 15 | 100 |
| materials in the descent | 256 (51 lean on a stand-in, 29 stop) | 1,000, stand-ins under 5% | 5,000 |
| molecules | 251 | 2,500 | 25,000 |
| protein structures | 18 | 500 | 5,000 (every protein named on a card) |
| crystals | 19 | 200 | 2,000 |
| human anatomy parts | 236 | 1,500 | 4,000+ (every named muscle, bone, vessel and nerve) |
| elements, nuclides | 118 elements; nuclei drawn by rule | all 3,300 known nuclides | with their excited states |
| particles | 49 | 200 (the hadron table) | 500 |
| stars | 109,400 (HYG) | 2 million (Gaia, by tiles) | 100 million |
| galaxies | 42,294 (2MRS) | 70,000 (2M++), measured distances | 10+ million (DESI) |
| solar-system bodies | 36 | 450 (every moon) | 1.4 million asteroids as points, with named features on every surface |
| exoplanets | 6,165 (as data) | system views for all | (already complete as a list) |
| processes you can play | about 6 (firing, swimming, beating, stoma, heartbeat, orbits) | 60 | 300 |
| trails (question journeys) | 16 | 100 | 300 |

**Zoom gaps.** "Nothing new to draw here: the next level is N times further in" appears wherever a descent has an empty stretch. Today nobody knows how many there are or how long they are. Counting them is the first job (F1).

---

## 2. Foundations: what makes 10× possible at all

Content at 10× cannot be hand-built the way the last eight rounds were. Each new cell has meant a new builder in `js/cells.js` (now 1,830 lines), a spec, a check, a wiring pass and screenshots. These foundations change the cost per new thing.

### F1. A coverage audit and a zoom walker

- A headless script walks every descent: every landmark, every part of every thing, every tissue population, every cell spec part and every material. It records:
  - the chain of frames;
  - each stretch where nothing new appears, with its ratio;
  - where each chain ends (a molecule, an honest stop, or a stand-in).
- The output is a coverage report: the five measures of section 1 per branch, and the worst gaps first.
- It runs on every change, so detail can only go up.
- The parts exist already: `tools/descent/check.mjs` (static), `.scratch/shot2.py` (driving the browser), `zoomStretch()` in `js/engine.js`, and `CELLS.specFor`.

### F2. Streaming, level of detail and a memory budget

At 10× the content no longer fits in the start download or in GPU memory at once.

- **By frame.** Each frame's data loads when the frame is approached (as the cell specs already do) and is dropped when the frame is left far behind. The memory budget is enforced by a manager that knows each frame's cost.
- **By space.**
  - Stars, galaxies and asteroids live in octree tiles.
  - Planet surfaces and the Earth's terrain live in quadtree tiles.
  - The park's species live in a grid of cells, each loaded within its distance.
- **By zoom.** Each model has two or three levels: a far impostor or instanced blob, a middle mesh, and full parts close in. The anatomy's quantised int16 bundles and the things' `lod` field are the pattern to extend.
- **Workers.** Geometry is generated off the main thread (`js/mesh_worker.js` exists, for a few things); cell builders, generators and bakes should all use it.
- **The move to three.js r187** (DESKTOP.md) brings:
  - `BatchedMesh`, for thousands of different small models in one draw;
  - better instancing;
  - KTX2 and meshopt decoders, for compressed geometry and textures without a build step.
  This move is a prerequisite for ×100.
- **The start.** The start download stops fetching every topic card (3.8 MB; noted in ROADMAP section 6). Cards come by area, on demand.

### F3. A part library for cells and organelles

Today each shape builder draws its own nucleus, mitochondria and membranes. Instead, one library of reusable parts, each parametric, measured and labelled:

- mitochondrion, with cristae (lamellar or tubular) and its matrix granules;
- nuclear envelope with its pores (count per µm²), nucleolus, chromatin domains;
- rough and smooth ER (sheets and tubules);
- Golgi stack (cisternae, cis to trans);
- lysosome, peroxisome, endosome, lipid droplet;
- centrosome (two centrioles, 9 triplets);
- cilium and flagellum: the 9+2 axoneme in section, basal body;
- microvilli, stereocilia;
- cytoskeleton (actin cortex, microtubules from the centrosome, intermediate filaments);
- chloroplast with grana and stroma thylakoids; vacuole with tonoplast;
- cell wall layers (plant, fungal, bacterial: the rod's envelope generalised);
- synapse (vesicle pool, active zone, cleft, receptors);
- junctions (tight, adherens, desmosome, gap), plasmodesmata.

A cell spec then lists parts with counts and sizes; the builder only lays out the body and places library parts in it. New shapes become mostly data. The `lacks` list in `data/cells/_shapes.json` shrinks to the truly new body plans.

### F4. Generators with measured parameters

The world is mostly made of a few kinds of arrangement. One generator for each, fed with measured numbers:

| generator | makes | measured inputs |
|---|---|---|
| packing and crowding | cytoplasm (proteins at true size and number), blood, soil grains, crowds of cells | counts per volume, size distributions |
| branching (space colonisation) | blood vessels to the arterioles, airways, neurons (where no real morphology exists), roots, tree crowns, fungal mycelium, coral | branch angles, diameter ratios (Murray's law), lengths |
| tessellation | epithelia, plant epidermis (jigsaw outlines), bone osteons, honeycomb | cell size, sidedness, wall thickness |
| fibres and bundles | muscle (fibre, myofibril, sarcomere), tendon, collagen, nerves, wood | diameters, packing, crimp |
| layered sheets | skin, the gut wall, blood vessel walls, leaves, the retina, soil horizons | layer thicknesses |
| lattices | crystals (from CIF files), the sarcomere, viral capsids, the nuclear pore | unit cells and symmetry |

The rule stays: a generator's output is labelled illustrative where its layout is invented; only its inputs are measured.

### F5. Pipelines from structured, open sources

Hand transcription does not scale to ×10. Baked at build time by `tools/`, each value keeps its source and licence:

| source | gives | licence |
|---|---|---|
| RCSB/PDBe (the Protein Data Bank) | structures, biological assemblies | CC0 |
| AlphaFold DB | a model of every catalogued protein | CC BY 4.0 |
| PubChem, ChEBI | small molecules, properties, identifiers | mostly public domain; ChEBI CC BY 4.0 |
| UniProt | protein names, sizes, locations, functions | CC BY 4.0 |
| Human Protein Atlas (subcellular) | which proteins sit in which organelle | CC BY-SA 3.0 |
| OpenOrganelle (Janelia COSEM) | real organelles segmented in whole cells at 4–8 nm | CC BY 4.0 |
| Allen Cell Explorer | 3D shapes of cells and their organelles | Allen Institute terms (to check) |
| NeuroMorpho.org | real neuron morphologies | mostly CC BY (per archive) |
| MICrONS, H01 | cortex at synapse resolution: neurons, synapses, glia | CC BY 4.0 |
| Cell Ontology, Uberon | the list of cell types and anatomical parts, with links | CC BY 4.0 / CC BY 3.0 |
| Z-Anatomy (from BodyParts3D) | thousands of named anatomical meshes | CC BY-SA 4.0 |
| GBIF | species recorded in Greenwich Park and London | per record: CC0 or CC BY only (drop NC) |
| Wikidata | identifiers, sizes and masses as cross-checks, links between all of the above | CC0 |
| BioNumbers | measured cell-biology numbers | free with citation |
| Crystallography Open Database | crystal structures (CIF) | public domain |
| NIST Atomic Spectra Database, NUBASE2020 / AME2020 | spectra; every nuclide's mass, half-life, spin | US government; published tables |
| Particle Data Group | the particle table | free with citation |
| Gaia DR3 (DR4 soon), 2M++, Cosmicflows-4, DESI DR1 | stars and galaxies | ESA CC BY-SA 3.0 IGO; published catalogues |
| JPL SSD, Minor Planet Center, IAU Gazetteer of Planetary Nomenclature | moons, asteroids, named surface features | public |
| OpenStreetMap, BGS geology, EA lidar | London, the ground under the park | ODbL; OGL |
| SkyWater SKY130 PDK and open designs | real transistor-level chip layouts | Apache 2.0 |

A licence register (`assets/ATTRIBUTION.md` extended to data) is checked by script. Share-alike data stays in separate files with its notice. Non-commercial data is not used.

### F6. Authoring speed

- **A spec bench.** A page that loads one spec (cell, tissue or thing) beside its JSON, rebuilds on save, and shows the check's errors, the measured and illustrative flags, and the parts list. It replaces the edit, reload, fly and screenshot loop.
- **Screenshot regression per spec.** A fixed camera per spec, compared against the last accepted picture. `.scratch/shot2.py` becomes a tool.
- **Wiring done by tools.** `tools/cells/wire.mjs` exists; the same is needed for tissues and things. Adding a thing should be one data file plus a command.
- **Split `js/cells.js`** into a core, the part library and one file per body plan, loaded on demand (F2).

### F7. Identity and links for every thing

- Every thing, part, cell type, material and molecule gets stable external identifiers: Wikidata, Cell Ontology, Uberon, ChEBI, UniProt, PDB, GBIF taxon, Gazetteer feature.
- Cards are scaffolded from them (name, size, mass, parents, what it is part of) and then checked against the sources.
- Links come for free: "made of", "part of", "found in", "does".
- Search indexes the new names by shard.
- This is how 2,103 cards become 20,000 without 18,000 hand-written ones. The scaffold gives the facts table and links; the prose is written only where someone will read it, and flagged until then.

### F8. Time as a dimension

- One shared timeline: every process shows its real rate and its slow-down factor, as the flagella and cilia now do.
- A process player: a spec names its states and transitions, and the player plays, scrubs and pauses them.
- Rates come from sources: enzyme turnover numbers, ion-channel kinetics, the cell cycle's phase lengths, growth rates, the seasons.

---

## 3. Content, branch by branch

Each programme lists what ×10 adds and where its data comes from. Within a programme, work runs in the order of the coverage report's worst gaps.

### 3.1 Molecules and their machines

- **Proteins from 18 to 500.**
  - Every protein named on a card or in a cell spec: ribosome, ATP synthase, actin, myosin, haemoglobin (done), photosystem II, RuBisCO, the nuclear pore complex, kinesin and dynein, ion channels, collagen, keratin, aquaporin.
  - Far off, a coarse surface; closer, each chain; then residues; then atoms.
- **Molecular machines in motion**, using F8. ATP synthase turning (about 100 Hz), kinesin stepping 8 nm, ribosome translation (about 15 amino acids a second in bacteria), a channel opening.
- **The crowded cytoplasm (mesoscale).** A 100–300 nm cube of a real cell's cytoplasm, with every macromolecule at its true size, number and shape. The proteome comes from abundance data (PaxDb) and the shapes from the PDB. This is the level between organelle and molecule that is missing today, and it is where "detail" is most striking.
- **Small molecules from 251 to 2,500.** Every metabolite on a card, every drug and pigment named, every material's constituents. That leaves the 22 "mol standIn" materials needing a stand-in only where none can be drawn.
- **Molecular orbitals and spectra.** Computed at build time (PySCF) for small molecules: bonding orbitals as clouds, like the atom view; absorption spectra and the colours they give, from NIST.

### 3.2 Organelles as places (a new level)

Today you can see a mitochondrion in a cell but never go into one. From 0 to 15 places:

- the mitochondrion (cristae, ATP synthase rows, matrix);
- the chloroplast (grana stacks, thylakoid membrane with its photosystems);
- the nucleus (the chromatin hierarchy: the 10 nm fibre, loops, territories; the nucleolus; the nuclear pore in its envelope);
- the rough ER with ribosomes;
- the Golgi stack;
- the synapse;
- the sarcomere;
- the axoneme of a cilium;
- a membrane patch (lipids, proteins at measured density, rafts);
- the centrosome;
- a lysosome;
- a vacuole and its tonoplast;
- a bacterial envelope patch (the rod's measured layers, with porins, LPS and the flagellar motor);
- the cell wall's cellulose microfibrils.

Real data: OpenOrganelle has segmented mitochondria, ER, nuclear pores, ribosomes and microtubules in whole HeLa cells, macrophages, T cells and neurons. Using it gives true shapes, not drawn ones.

### 3.3 Cells

- **From 58 to 300.**
  - First, the 52 listed types still without a model: the robin's, the bee's, the grass's, the oak's and the flower's (`data/cells/_inventory.json`).
  - Then the human body's main cell types, about 200 named in the Cell Ontology's human slim.
  - Then the park's microbes (soil bacteria, Streptomyces filaments, cyanobacteria, amoebae, tardigrade cells, nematodes, rotifers), plant tissues and insect tissues.
- **Real shapes where they exist.** NeuroMorpho for neurons (all types: Purkinje, granule, motor neuron, retinal), and MICrONS meshes for cortex.
- **States.** Every dividing cell gets the cell cycle: interphase, prophase to telophase, cytokinesis. Mitosis is a played process, its phase lengths measured.
- **The `lacks` list** (`data/cells/_shapes.json`): the glial wrap, sieve tube and companion pair, sperm acrosome and egg corona, jigsaw plant epidermis, insect cells. Each becomes a library body plan.

### 3.4 Tissues

- **From 45 scenes to 200**, one per organ layer: each layer of the skin, gut wall, artery, retina, cortex, bone, cartilage, kidney nephron segment, lung, liver lobule, leaf, root, stem, wood, petal and fungal tissue. Built by the F4 generators from measured thicknesses, cell sizes and densities.
- **Populations from 326 to 3,000.** Every cell population in a tissue leads to its cell model (F1 measures this; today 217 of 326 carry a material).
- **The generic fallbacks go.** In the flower (24 of 47 parts) and grass (30 of 58), parts that fall to "generic plant cell" each get their own tissue.

### 3.5 Organs and the body

- **Anatomy parts from 236 to 1,500, then 4,000**, from Z-Anatomy: every named bone, muscle, ligament and major vessel and nerve. Vessels continue by the branching generator to the arterioles, then into the tissue scenes' capillaries.
- **Organ interiors**: the heart's valves and conduction system; the kidney's nephrons; the lung's airway tree to the alveoli; the brain's nuclei and white-matter tracts (noted gap: the woman's data has real white matter, not yet used); the eye's layers; the ear's cochlea.
- **Processes**: heartbeat with real flow, breathing, peristalsis, a reflex arc, muscle contraction from the action potential to the sarcomere.

### 3.6 The living park

- **From 11 species to 100, then 1,000.** The list is the species actually recorded in and around Greenwich Park (GBIF occurrences in the park's OpenStreetMap boundary, CC0 and CC BY only). Its first use: a card per species, "recorded here N times".
- **Body-plan kits instead of one-off models.** One parametric kit each for the insect (segments, legs, wings, mouthparts), spider, worm, snail, bird (the robin, generalised), small mammal (squirrel, fox, mouse), grass, rosette plant, broadleaf and conifer tree, moss, lichen and mushroom. A species is a parameter file plus measured sizes.
- **Populations at measured densities.** Earthworms per m² of lawn; ants, springtails and mites per litre of soil; grass shoots per m²; bacteria per gram of soil. A metre of lawn holds tens of thousands of animals, and a cubic centimetre of soil billions of bacteria; the zoom should show that.
- **The soil**: horizons from BGS data under the park, roots, mycorrhizal networks (F4 branching), soil fauna, bacteria on grains.
- **The seasons**: leaf-out, flowering and leaf fall by date, from phenology records (the UK Nature's Calendar). Not realism: what is there, when.

### 3.7 Places

These add named things, not prettier ones.

- **London.** Real buildings, streets and paths from OpenStreetMap (noted gap), each building with its use and height. The park's own paths, the Observatory, the Queen's House and the real middle of the park (noted gap: the middle 300 m is invented).
- **The Thames.** Tidal range, depth and flow, with what lives in it.
- **The Earth.** Tiled terrain and land cover for anywhere (F2); geology; the ocean floor (GEBCO); the atmosphere's layers with their real composition; the Earth's interior with measured layer depths (PREM).

### 3.8 Space

- **Stars**: Gaia by octree tiles (2 million, then 100 million), with measured temperatures and radii where given. Open and globular clusters as places; nebulae (OpenNGC).
- **Galaxies**: 2M++ then DESI, with measured distances from Cosmicflows-4 (a toggle between redshift and true distance; ROADMAP section 4).
- **The solar system**:
  - every moon (JPL; about 450);
  - the asteroid belt and Kuiper belt as real points (MPC orbits; 1.4 million);
  - comets, spacecraft and the rings' structure;
  - every named surface feature on every body (the IAU Gazetteer, about 15,000) as labels that appear by zoom.
- **Exoplanets**: a system view for each of the 6,165 already in the data.

### 3.9 Atoms, nuclei and particles

- **Every nuclide** (NUBASE2020 and AME2020, about 3,300): the chart of nuclides as a place to fly over, each nucleus with its measured size, shape (deformation) and decay.
- **Atoms**: excited states and their spectral lines (NIST ASD; `data/atomic/lines.json` exists), ions, Rydberg atoms.
- **Particles**: the full hadron table (PDG), resonances, decays as played processes.

### 3.10 Devices

- **Real chip layouts.** The phone's die and the FinFET are drawn by rule now (and the die's neighbours are copies: noted gap). An open chip (SkyWater SKY130 designs, Apache 2.0) gives real standard cells, wires and vias at transistor scale: thousands of real named cells instead of one inverter.
- **More devices** through the same pipeline: a PCB with real components, an LED, a solar cell, a speaker, a camera sensor (pixels and microlenses), a hard drive and an SSD's flash cells.

### 3.11 Knowledge

- **Cards from 2,103 to 20,000** (F7): scaffolded, linked, checked. Each card shows its sources and how sure it is (the `certainty` field exists).
- **Trails from 16 to 100.** Every major descent gets a question trail (CONTENT.md has the format).
- **The learning features still open** (ROADMAP section 3): the landmark ladder, checks for tracks, signalled flights, challenges, explain it back. These all get richer as density rises.

---

## 4. Already noted elsewhere, folded in

| where | item | fits in |
|---|---|---|
| ROADMAP section 3 | landmark ladder; checks for tracks; signalled flights; challenges; explain it back | 3.11 |
| ROADMAP section 4 | today's Earth (GIBS); every moon; Gaia star properties (wait for DR4); the cosmic web deeper (2M++, Cosmicflows-4, DESI); WMAP map | 3.7, 3.8 |
| ROADMAP section 5, DESKTOP.md | modules, three.js r128 to r187, the desktop edition with data packs | F2 |
| ROADMAP section 6 | the dog's model; the brain's white matter (the woman's data); a chip part's neighbours are copies; the park's invented middle; London's buildings typical; the start fetches every card; check-script warnings; trail stops 4–7 of "Why is a leaf green?"; double-click backing out through a nearer thing; the ISS without full SGP4 | 3.6, 3.5, 3.10, 3.7, F2, F1 |
| `data/cells/_shapes.json` `lacks` | glial wrap, sieve tube pair, sperm acrosome, egg corona, jigsaw epidermis, insect cells | F3, 3.3 |
| `data/cells/_inventory.json` | 52 cell types without a model | 3.3 |
| `data/descent/materials.json` | 51 materials leaning on a stand-in, 29 honest stops | 3.1, 3.4 |
| DESIGN.md section 5 | realism rollout steps 4–17 (surfaces, lawn, sky, shadows, skin, occlusion, leaves and fur, planets' maps, figures as plates, top quality, replacement models) | **paused**; step 14 (labels, ruler, numbers) matters for density and moves into F1/F2 |

---

## 5. Order of work

Each phase ends with the coverage report's numbers, not a feeling.

1. **Measure.**
   - F1: the zoom walker and coverage report, with today's baseline.
   - F6: the spec bench and screenshot regression.
   - The worst gaps list, published in this file.
2. **Make room.**
   - F2: frame-level loading and eviction; cards on demand; the r187 move with BatchedMesh; geometry in workers.
   - Split `js/cells.js`.
   - Without this, ×10 content means ×10 start time.
3. **Make it cheap to add.** F3 (part library), F4 (generators) and F7 (identity and scaffolded cards). Prove each by rebuilding three existing models with them, with no loss.
4. **×10 content, worst gaps first.** Typically:
   - the mesoscale cytoplasm and the first organelle places (3.1, 3.2);
   - the remaining 52 cell types (3.3);
   - tissues for every generic fallback (3.4);
   - the first 100 park species (3.6);
   - Z-Anatomy (3.5);
   - Gaia tiles and every moon (3.8);
   - the nuclide chart (3.9).
5. **Time.** F8 and the first 60 processes.
6. **×100.** The same pipelines at full scale, with streaming by tiles: Gaia at 100 million, asteroids, a species per GBIF record, cards for every identified thing, OpenOrganelle cells, MICrONS cortex, a real chip.

---

## 6. Constraints and risks

- **No build step at run time.** All baking is in `tools/`, and the browser loads plain files. Compressed formats need decoders that load as scripts (meshopt and KTX2 do).
- **Phones.**
  - ×100 content cannot all be on a phone.
  - Streaming must keep the phone's start view and memory where they are now, and the quality levels (`?lookq`) decide how deep tiles go.
  - The desktop edition with local data packs (DESKTOP.md) is where ×100 is fully at home.
- **The truth rule.**
  - Every value is measured (with a source) or marked illustrative, and every note says which.
  - Generators make this harder: their layouts are invented even when their inputs are measured. The checkers (`tools/cells/check.mjs`, `tools/descent/check.mjs`) must extend to every new kind of spec.
- **Checking at scale.**
  - 20,000 cards cannot be checked by hand. Scaffolded facts must come from structured sources with identifiers.
  - Prose stays flagged until checked.
  - Sampling audits by an independent reader, as was done for the biology facts, should run on every batch.
- **Licences.** Share-alike data (Z-Anatomy, Gaia, OSM, HPA) stays in its own files with its notice; NC data is never used; each source's terms are checked before its pipeline is written (the Allen Cell terms are unchecked).
- **Download size.** Today the site is about 97 MB (47 MB of data, 50 MB of assets). ×10 content at the same density of bytes is about 1 GB, which is only acceptable streamed by frame and tile, never up front.
- **Maintainability.** One builder per cell in one file does not scale. The part library, generators and per-body-plan files (F3, F4, F6) are what keep ×10 maintainable.
