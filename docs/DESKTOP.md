# A high-definition desktop version

This is a plan, not a build. It says what a desktop edition of The World should be, why, and in what order to make it. It was written in November 2026 from the code as it stands (three.js r128, about 24,000 lines of global scripts, nested real-scale frames) and from a survey of the tools and data available then. Claims that could not be confirmed are marked as such.

The rule does not change on the desktop: it tells the truth. More detail is only worth having where it is real detail: measured stars, scanned anatomy, solved protein structures, photographed and measured ground. Where data runs out, the desktop edition fills in no more than the web edition does, and says so in the same way.

## 1. The decision: one codebase, a desktop shell, local data packs

**Recommendation.** Wrap the same web code in an Electron shell, with a `hd` build profile and local high-definition data packs read from disk. Do not rewrite the app in a native engine.

| option | code reuse | precision across 10⁻¹⁷ to 10²⁷ m | effort | verdict |
|---|---|---|---|---|
| Electron around the web code | all: engine, cards, trails, tracks, labs | already solved by nested frames | weeks per phase | **chosen** |
| Tauri 2 around the web code | all | same | weeks | WebGPU depends on each system's web view: WKWebView only on macOS 26, WebKitGTK on Linux had none at the time of writing, WebView2 not confirmed |
| Unreal Engine 5.7 | the JSON content only | double-precision large world coordinates reach about 88 million km (0.6 AU): frames still needed | a year or more | keep only for an offline film or planetarium render |
| Godot 4 (double build) | the JSON content only | double coordinates in the engine, but shaders stay single precision | a year or more | no |
| Bevy with big_space | the JSON content only | grid-cell floating origins | a year or more, an API that still changes | no |

**Why precision does not decide for a native engine.** A double holds about 16 significant digits. Spanning 10⁻¹⁷ m to 10²⁷ m needs 44. No engine's coordinates cover that range; every serious explorer uses frames or camera-relative coordinates (OpenSpace re-attaches its camera to the nearest object of interest, Celestia uses 128-bit fixed point, Gaia Sky an octree of levels of detail). `js/engine.js` already does this: nested frames, each with its own unit, drawn relative to the eye. A native engine would have to rebuild that, plus the panel, cards, trails, search and labs.

**Why Electron and not Tauri.** Electron ships its own Chromium, so WebGPU behaves the same on Windows, macOS and Linux (on Linux it can be switched on from the command line). The cost is a download of about 100 MB or more. Tauri uses the system's web view, which on Linux had no WebGPU at the time of writing. Revisit Tauri when WebKitGTK ships WebGPU.

## 2. What must happen first, for both editions: the renderer upgrade

The desktop edition's gains (WebGPU compute, millions of stars, physically based skies, compressed textures) need a current three.js. The current release is r187 (October 2026). Moving from r128 breaks these things in this code:

| release | change | where it bites |
|---|---|---|
| r148 | `examples/js` removed | the bloom passes loaded in `index.html` |
| r150 to r161 | `build/three.min.js` deprecated, then removed | the core script tag |
| r152 | `outputEncoding` becomes `outputColorSpace`; colour management on by default | `js/look.js`, `js/teardown.js`, every `texture.encoding` |
| r154 | shader chunk `encodings_fragment` becomes `colorspace_fragment` | the `onBeforeCompile` and `LOOK.patch` string patches (about 61) |
| r155 | physically correct lights by default | punctual lights need about ×π and decay 2 |
| r164 | `lightmap_fragment` removed | patches that name it |
| r180 | `USE_LOGDEPTHBUF` becomes `USE_LOGARITHMIC_DEPTH_BUFFER` | `LDV()`/`LDF()` and the logarithmic depth modes |

**The path, without a build step:**

1. **A small module bootstrap.** Replace the CDN tags with an import map (`three`, `three/addons/`) and one module that imports three and the addons, publishes them as `window.THREE = Object.assign({}, T, { EffectComposer, UnrealBloomPass, ... })` (a module namespace is read-only, so a copy is needed), then loads the existing classic scripts in their current order and calls `startApp()`. Upgrade the vendored three-mesh-bvh at the same time.
2. **Two hops: r128 to r160, then r160 to r187.** Set `ColorManagement.enabled = false` at first so colours do not move, then retune with screenshot comparisons of the landmark views (the browser tests already take them). Re-key the shader patches to the current chunk names.
3. **The public site stays on WebGLRenderer.** WebGPU is on by default in Chrome and Edge (Windows, macOS, ChromeOS, most Android), Safari 26 and Firefox on Windows and Apple Silicon macOS, but not yet on Linux in Firefox or on every Android GPU, and one benchmark found WebGPURenderer slower on the CPU for scenes of many meshes. three.js still recommends WebGLRenderer for pure WebGL 2 work.
4. **WebGPURenderer only where it pays**, first in the desktop edition: it does not run `ShaderMaterial` or `onBeforeCompile`, so the 31 custom shader materials are ported to TSL node materials one at a time, keeping the WebGL 2 path.

## 3. The data packs

A pack is a folder of files and a `manifest.json` (name, version, licence, sources, what it replaces, size). The desktop shell serves packs from disk through a custom protocol that answers range requests, so the engine fetches them exactly as it fetches `data/` today. The web edition keeps its small files; a frame asks for the HD file when `PACKS.has(name)` and falls back otherwise. Formats: meshes as glTF with meshopt compression, textures as KTX2 (Basis) quadtrees, point catalogues as binary octree tiles.

| pack | source | size on disk (estimate) | web edition today | licence to check |
|---|---|---|---|---|
| Stars | Gaia DR3 (1.81 billion sources): a quality-filtered octree of 10 to 100 million stars, with Gaia's own temperatures, radii and luminosities | 2 to 20 GB | HYG, 109,400 stars | ESA Gaia: free with acknowledgement |
| Galaxies | DESI DR1 (13 million galaxies, 1.6 million quasars), 2MRS and Cosmicflows-4 near us | a few hundred MB | 2MRS, 42,294 galaxies within about 285 Mpc, and the catalogued groups | DESI: public with acknowledgement |
| Cosmic microwave background | Planck PR3/PR4 SMICA at full resolution (HEALPix nside 2048) | 200 MB | Planck PR2 SMICA resampled to 2,048 × 1,024 pixels (about 10 arcminutes) | ESA Planck Legacy Archive terms |
| Earth | Blue Marble Next Generation at 500 m, all 12 months; GEBCO sea floor; city lights (Black Marble) | 10 to 30 GB as a texture quadtree | 2,048 to 3,600 pixel maps | NASA: public domain |
| Moon and Mars terrain | LRO LOLA (59 to 118 m) and MGS MOLA (463 m) elevation, with photomosaics | 5 to 20 GB | textures only | NASA/USGS: public domain |
| Anatomy | Z-Anatomy and BodyParts3D at full resolution | 1 to 3 GB | merged, simplified meshes | CC BY-SA; some Z-Anatomy parts (inner ear, kidney) are non-commercial and must be left out or flagged |
| Proteins | AlphaFold DB (over 200 million predicted structures) fetched on demand, the human proteome cached; PDB entries | 20 GB for the human proteome | none drawn | AlphaFold DB: CC BY 4.0; PDB: CC0 |
| Brain tissue | MICrONS cubic millimetre of mouse visual cortex: chosen neurons and a small sub-volume, never the 1.6 PB whole | 1 to 10 GB | none | check the dataset's terms |
| Brain regions | Allen Common Coordinate Framework meshes | 100 MB | none | Allen Institute terms |

Not for packs: Google Photorealistic 3D Tiles. Their terms forbid storing or caching them and forbid derived content, so they can only ever be an online view with a paid key and Google's attribution. The London park could use them that way, labelled; they can never ship.

## 4. What the desktop edition adds beyond more data

- **Millions of stars and galaxies drawn as points**, one buffer per octree node, sized by magnitude in the vertex shader, loaded by screen-space error. With WebGPU, compute-shader culling.
- **A computed atmosphere for every planet with air**: precomputed scattering (Bruneton, as packaged in `@takram/three-atmosphere`, which needs three ≥ r182) or Hillaire's lookup tables, in place of the single-scattering shader the Earth has now.
- **Terrain you can stand on**: the Moon and Mars from their elevation models, at true scale.
- **Proteins and cells from structures**: every protein a card names, drawn from its solved or predicted structure, with confidence colouring for predicted parts (AlphaFold's pLDDT), so the picture says how sure it is.
- **Scanned specimens** (Gaussian splats) for things that cannot be modelled well, with a measured scale bar and a note that the picture cannot be relit.

Everything new keeps the existing notes: what is measured, what is typical, what is convention.

## 5. Phases

| phase | weeks | work | done when |
|---|---|---|---|
| 1 | 0 to 3 | the module bootstrap and the two-hop three.js upgrade; screenshot comparisons of every landmark in both looks | every browser test passes on r187 and the pictures match within tolerance |
| 2 | 3 to 8 | Electron shell, the pack format and protocol, the Stars, Galaxies, Earth and terrain packs | the desktop edition opens offline and every frame that has a pack uses it; the web edition is unchanged |
| 3 | 8 to 14 | WebGPU in the desktop edition for the heavy layers (points, atmosphere); port shaders to TSL one at a time with the WebGL 2 path kept | the performance meter shows 60 frames a second with 10 million stars on a mid-range desktop GPU |
| 4 | 14 and on | Anatomy, Proteins and Brain packs; scanned specimens; WebGPU for the public site once Firefox ships it on Linux and Android | each pack has its report in `docs/REPORT_*.md` with sources, checks and gaps |

Throughout: the learning features (predictions, checks) record their results locally only, so each phase can be judged on whether people learn more, not only on whether it looks better.

## 6. Not confirmed when this was written

- Whether three.js's `reversedDepthBuffer` option can replace the logarithmic depth modes.
- WebGPU in Tauri on Windows (WebView2) and Linux.
- The release in which `useLegacyLights` was removed.
- The pack size estimates, which are orders of magnitude, not measurements.
