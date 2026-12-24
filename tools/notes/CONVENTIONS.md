# Asset conventions for Hatchling (read before producing any asset)

Project: `/Users/devontounjian/Sites/turtle_game` (Vite + three.js 0.186 WebGL2, branch `next`).
The game is a nature-documentary style sea turtle game set on Casey Key, Florida (Gulf coast).

## Hard rules

- Work only on the files your brief names. Do NOT edit anything in `src/`, `index.html`, `package.json`,
  `vite.config.js`, `PROGRESS.md` or other agents' files. Do not run `npm install` in the project
  (use `npx --yes <tool>` for CLIs). Do not run git commands that change state (no commit, stash, checkout, reset).
- Never play sound. Never open a visible browser window. Never deploy anything.
- `.ref/` holds a competitor's screenshots: never copy, commit or ship them.
- Only CC0 / public-domain source material may be shipped. Log every third-party asset in the CREDITS file your brief names.
- No em dashes in any text you write for the project (use periods, commas, colons).

## Folders

- `assets_src/` (gitignored): raw downloads, high-res bakes, .blend files. Large files are fine here.
- `tools/blender/<name>.py`: your Blender scripts (committed, so they must be re-runnable: `blender -b --python tools/blender/<name>.py`).
- `tools/blender/out/<name>/` (gitignored): turntable and check renders.
- `public/assets/models/<name>.glb`: shipped models. `public/assets/tex/<name>_<map>.webp`: shipped textures.
- `tools/notes/<name>.md`: your hand-over note (what you built, exact node/mesh/bone/animation names, units, known flaws).

## Model export

- glTF 2.0 binary (.glb), +Y up. Creatures and directional props face **+Z** in glTF space
  (in Blender that is facing -Y, with Z up; the exporter's "+Y Up" option does the conversion).
- Units are meters at real-world size unless the brief gives a unit space. Apply all transforms before export.
- Textures inside the GLB: base color (sRGB), normal (OpenGL / +Y), and occlusion-roughness-metallic packed as glTF expects
  (R = AO, G = roughness, B = metallic). 1024 px unless the brief says otherwise. Hero assets may use 2048.
- After export, compress: `npx --yes @gltf-transform/cli optimize in.glb out.glb --compress meshopt --texture-compress webp --texture-size 1024`
  (adjust texture size per brief; if `optimize` welds or simplifies in a way that hurts, use the individual
  `meshopt`, `webp`, `resize` commands instead). Then check with `npx --yes @gltf-transform/cli inspect out.glb`.
  The game loads GLBs with three's GLTFLoader + MeshoptDecoder. Keep every shipped file small: props under 1 MB, creatures under 3 MB.
- Keep triangle counts game-ready (budgets are in each brief). Smooth shading with good normals; bake detail into normal maps.

## Blender (5.3.1, headless)

- Run: `blender -b --python script.py` (add `-- args` if needed). Cycles on GPU: set
  `bpy.context.preferences.addons['cycles'].preferences.compute_device_type = 'METAL'`, enable devices, `scene.cycles.device = 'GPU'`.
- The first Cycles GPU render takes about 90 seconds (kernel load). That is not a hang. Other agents share this GPU, so renders can be slow.
- Keep check renders small (768 px, 48 to 96 samples, denoise on) and look at every render you make (Read the PNG, downscaled if large).
  Judge them hard against real photos of the animal or object; fix the biggest flaw each round.
- You may download a few real reference photos (Wikimedia Commons, NOAA, USFWS, public domain or CC) into `assets_src/refs/<name>/`
  for your own viewing only. Never ship them.

## Reporting

Your final message is read by the lead agent, not a person. Keep it under 300 words: what shipped (paths, sizes, triangle counts),
names needed to use it (meshes, bones, clips), what is weak, and where your note is.
