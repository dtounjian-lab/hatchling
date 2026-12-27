READY

# Package 6 (v2): `volunteer` (`src/creatures/volunteer.js`)

Base branch: `gemini/volunteer`
Branch: `gemini/volunteer-v2`

## 1. Summary of Improvements Over `gemini/volunteer`

1. **Single Continuous `THREE.SkinnedMesh` (Zero Joint Seams)**: Rebuilt the entire character (pelvis, khaki field shorts, sea-teal volunteer shirt with plain sea-turtle silhouette, neck, sculpted face, ears, layered blonde hair, articulated 2-segment ponytail, baseball cap, continuous arms from deltoid through elbow and wrist to 5 sculpted fingers, and continuous legs from shorts cuff through knee and ankle to trail sandals) as ONE continuous `THREE.SkinnedMesh` driven by a 24-bone `THREE.Skeleton` with smooth cross-joint `skinWeight` blending.
2. **Draw Calls Reduced from ~42 to `1 - 3` (Without Shadows)**: All character surfaces and all field props share ONE procedural PBR texture atlas (`1024x1024` High / `512x512` Low, albedo + roughness). Without shadows, `Volunteer` renders in `1` draw call when idle/walking/smiling/waving/kneeling, `2` draw calls during `photo`/`inspect`, and `3` draw calls during `write`/`stake` (well below the `<= 6` limit).
3. **Natural Late-Twenties Face, Hair, Hands, and Relaxed Posture**: Sculpted oval jawline, cheekbones, nose bridge/tip, recessed eye sockets, and lips paired with a dedicated `512x512` face atlas quadrant featuring detailed hazel-blue irises with corneal catchlights, feathered golden-taupe brows, subtle freckles, and warm rose lips. Natural contrapposto idle stance and 5 individual fingers per hand.
4. **Non-Sliding Feet and Grounded Actions via Analytical 2-Bone Leg IK**: `walkTo(pos, t0)` locks foot stance speed to ground travel (`stanceSlideZ = 0.0244` world units ~ `1.1 cm` over a 0.2s mid-stance sample at `scale = 2.1`) and uses analytical 2-bone Leg IK for both walking and grounded one-knee kneeling (`kneel`, `inspect`, `stake`). Refined clipboard, pen, camera, and stake/mallet alignment.

## 2. Exact API Contract (Unchanged)

```js
import Volunteer, { Volunteer as NamedVolunteer } from './creatures/volunteer.js';

const vol = new Volunteer(scene, { scale: 2.1, seed: 6042 }); // also works at scale: 6.8
await vol.load('high'); // 'low' or 'high'
vol.place({ x: 0, y: 0, z: 0 }, 0.12);
vol.walkTo({ x: 3.0, y: 0, z: 1.0 }, t0);
vol.play('write', t0); // 'idle' | 'kneel' | 'inspect' | 'write' | 'photo' | 'smile' | 'wave' | 'stake'
vol.lookAt({ x: 2.0, y: 1.5, z: 4.0 });
vol.update(dt, time, camera);
console.log(vol.state); // { pos, dir, action, busy } in world units
vol.dispose();
```

### Contract Guarantees
- Exact same API, `this.object`, and `this.state` shape as `gemini/volunteer`.
- Works at both `scale = 2.1` and `scale = 6.8`, and both `'low'` and `'high'` tiers.
- Zero `THREE.Light` objects, zero `Math.random()`, zero `Date.now()`, zero per-frame heap allocations, zero network calls or outside assets.

## 3. Geometry, Draw Call, and Texture Budgets

| Metric | High Tier | Low Tier |
| --- | ---: | ---: |
| `SkinnedMesh` count | `1` (24-bone skeleton) | `1` (24-bone skeleton) |
| Volunteer draw calls without shadows (idle / write / stake) | `1` / `3` / `3` | `1` / `3` / `3` |
| Demo total draw calls (incl. beach plane + shadows on High) | `3` (idle) / `6` (write) | `4` (write, no shadows) |
| Triangles (character + active props) | `~12,750 - 12,850` | `~3,626` |
| Shared PBR Atlas Textures (albedo + roughness) | `2 x 1024x1024` | `2 x 512x512` |

## 4. Sources and Licenses

- 100% original procedural Three.js `SkinnedMesh` geometry, 24-bone skeleton, analytical 2-bone IK solver, and HTML5 Canvas PBR atlas generated inside `src/creatures/volunteer.js`.
- Zero external models, textures, logos, brands, or real-person likenesses.

## 5. How to Test

```bash
npm run build
npx vite --port 5186
# Open http://127.0.0.1:5186/tools/demos/volunteer.html
```
- Use the HUD buttons for Day, Sunset, and Moonlight, High and Low tiers, Scale `2.1` and `6.8`, `walkTo`, and all 8 actions (`idle`, `kneel`, `inspect`, `write`, `photo`, `smile`, `wave`, `stake`).
- Close-up views can also be invoked from devtools via `window.demo.setCameraView('face' | 'hands' | 'shoulders' | 'knees' | 'full')`.

## 6. Honest Known Weaknesses

- **Procedural sculpted realism vs photogrammetry**: Because the character is built procedurally in JS without Blender sculpting, extreme macro close-ups (`< 0.5 m` from face) show smooth stylized-realist facial topology rather than pore-level skin micro-relief or individual 3D eyelashes, and fingers curl together on a single `fingersL`/`fingersR` bone per hand rather than 15 individual phalanx bones.
- **Underarm fold during high overhead wave**: At extreme overhead shoulder elevation (`~135 deg` in `'wave'`), linear blend skinning produces a slight crease under the short-sleeve armpit fold, though no gap or seam opens.
- **Facial expression**: `'smile'` uses the warm relaxed expression painted in the face atlas combined with head tilt and open body posture rather than separate facial morph targets.

## 7. Status

- **What Is Done**: Built continuous 24-bone `THREE.SkinnedMesh` volunteer (`1 - 3` draw calls without shadows), shared `1024x1024`/`512x512` PBR atlas, analytical 2-bone Leg IK, and completed 3 rounds of close-up visual verification (face, hands, shoulders, elbows, knees, and actions across Day, Sunset, and Moonlight, High and Low, `scale = 2.1` and `6.8`). Verified `npm run build` passes, `0` console/page errors, `0` lights, and clean code hygiene.
- **What Is Left**: None. Branch `gemini/volunteer-v2` is `READY` for comparison and integration.
- **Exact Next Step**: Ready for in-game comparison by Claude.
