PARTIAL

# Package 6 (v2): `volunteer` (`src/creatures/volunteer.js`)

Base branch: `gemini/volunteer`
Branch: `gemini/volunteer-v2`

## 1. What Is Done
- Created isolated branch `gemini/volunteer-v2` from `gemini/volunteer` without modifying any existing `gemini/*` branch.
- Designed continuous 24-bone `THREE.SkinnedMesh` character architecture sharing a single `1024x1024` procedural PBR texture atlas (albedo + normal + roughness) and analytical 2-bone Leg IK for non-sliding feet.

## 2. What Is Left
- Implement continuous `THREE.SkinnedMesh` character, face/eyes/hair/hands, field clothes, and props in `src/creatures/volunteer.js` (`<= 6` draw calls total without shadows).
- Implement analytical 2-bone Leg IK for non-sliding `walkTo`, grounded `kneel`/`inspect`/`stake`, and natural `write`/`photo`/`smile`/`wave`/`idle`.
- Update `tools/demos/volunteer.html` with close-up camera presets for face, hands, shoulders, elbows, and knees.
- Verify close-ups by day and moonlight, iterate until they hold up, push after each real improvement, and flip line 1 to `READY`.

## 3. Exact Next Step
- Author the continuous `THREE.SkinnedMesh` builder and analytical IK runtime in `src/creatures/volunteer.js` and run the first close-up contact sheet check.
