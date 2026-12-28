// Debug benchmark: puts the game into fixed scenes and measures frame cost.
// Used only in ?nolock test runs. Times are wall-clock per frame with a GPU sync
// (readPixels), so they include CPU update + render submission + GPU work.
import * as THREE from 'three';
import { groundHeight } from '../world/terrain.js';
import { GpuTimer } from './gputimer.js';
import { MOMENT } from '../world/ephemeris.js';
import { stageSpot } from '../creatures/sealife.js'; // [sealife]

export const ground = groundHeight; // (for tools/looks.mjs)

export const SPOTS = {
  // the judged views: hatchling height on the real beach under the real sky
  dawnWest: { ch: 1, time: 'runEnd', sky: 'cirrus', pos: [1.5, null, 20], yaw: Math.PI, pitch: 0.12, mode: 'land', growth: 0 },
  dawnEast: { ch: 1, time: 'sunrise', min: 5, sky: 'cirrus', pos: [1.5, null, 14], yaw: 0.15, pitch: 0.14, mode: 'land', growth: 0 },
  morningBeach: { ch: 1, time: 'morning', sky: 'fair', pos: [2, null, 30], yaw: Math.PI, pitch: 0.08, mode: 'land', growth: 0 },
  morningShells: { ch: 1, time: 'morning', sky: 'fair', pos: [-4, null, 13.5], yaw: Math.PI * 0.8, pitch: 0.02, mode: 'land', growth: 0 },
  noonBeach: { ch: 1, time: 'noon', sky: 'fair', pos: [2, null, 30], yaw: Math.PI, pitch: 0.08, mode: 'land', growth: 0 },
  sunsetWest: { ch: 7, time: 'sunset', min: -6, sky: 'towering', pos: [1.5, null, 9], yaw: Math.PI * 1.1, pitch: 0.14, mode: 'land', growth: 1 },
  duskNest: { ch: 7, time: 'moonrise', min: 25, sky: 'cirrus', pos: [0.5, null, 50], yaw: 0.3, pitch: 0.16, mode: 'land', growth: 1 },
  seaSunset: { ch: 6, time: 'sunset', min: -9, sky: 'cirrus', pos: [0, -0.4, -200], yaw: Math.PI * 1.12, pitch: 0.12, mode: 'swim', growth: 1 },
  seaSunsetBack: { ch: 6, time: 'sunset', min: -4, sky: 'towering', pos: [0, -0.4, -60], yaw: 0, pitch: 0.12, mode: 'swim', growth: 1 },
  surfSunrise: { ch: 2, time: 'sunrise', min: 4, sky: 'cirrus', pos: [2, -0.3, -24], yaw: 0, pitch: 0.14, mode: 'swim', growth: 0 },
  surfMoonset: { ch: 2, time: 'runEnd', min: 4, sky: 'cirrus', pos: [2, -0.3, -18], yaw: Math.PI, pitch: 0.14, mode: 'swim', growth: 0 },
  seaNoon: { ch: 3, time: 'noon', sky: 'fair', pos: [10, -0.35, -120], yaw: Math.PI * 0.9, pitch: 0.18, mode: 'swim', growth: 0.5 },
  beach: { ch: 1, day: 0, pos: [2, null, 6], yaw: Math.PI, pitch: 0.05, mode: 'land', growth: 0 },
  breach: { ch: 3, day: 1, pos: [10, -0.35, -120], yaw: Math.PI * 0.9, pitch: 0.18, mode: 'swim', growth: 0.5 },
  reefBelow: { ch: 3, day: 1, pos: [4, -5, -140], yaw: Math.PI, pitch: 0.55, mode: 'swim', growth: 0.3 },
  sunset: { ch: 6, day: 0.4, pos: [0, -0.4, -260], yaw: Math.PI, pitch: 0.15, mode: 'swim', growth: 1 },
  deep: { ch: 3, day: 1, pos: [-30, -125, -1180], yaw: Math.PI, pitch: -0.15, mode: 'swim', growth: 0.9 },
  // the wreck site: the trench mouth, inside the trench, where it opens on the basin, and over the ship
  trenchMouth: { ch: 3, day: 1, pos: [-52, -19, -524], yaw: Math.PI * 0.9, pitch: -0.25, mode: 'swim', growth: 0.6 },
  trench: { ch: 3, day: 1, pos: [-14, -31, -584], yaw: Math.PI * 0.72, pitch: 0.0, mode: 'swim', growth: 0.6 },
  trenchEnd: { ch: 3, day: 1, pos: [22, -33, -638], yaw: Math.PI * 0.75, pitch: 0.08, mode: 'swim', growth: 0.6 },
  wreckWide: { ch: 3, day: 1, pos: [20, -20, -640], yaw: Math.PI * 0.7, pitch: -0.22, mode: 'swim', growth: 0.7 },
  wreckDeck: { ch: 3, day: 1, pos: [64, -16, -640], yaw: Math.PI, pitch: -0.35, mode: 'swim', growth: 0.7 },
  // extra views used while tuning
  surfBeach: { ch: 2, day: 0.35, pos: [3, -0.3, -18], yaw: 0, pitch: 0.12, mode: 'swim', growth: 0.15 },
  openSea: { ch: 3, day: 1, pos: [0, -0.3, -560], yaw: Math.PI * 0.75, pitch: 0.1, mode: 'swim', growth: 0.8 },
  boats: { ch: 6, day: 0.75, pos: [6, -0.3, -330], yaw: Math.PI * 0.5, pitch: 0.12, mode: 'swim', growth: 1 },
  surfBack: { ch: 2, day: 0.3, pos: [0, -0.4, -40], yaw: 0, pitch: 0.1, mode: 'swim', growth: 0.15 },
  openUnder: { ch: 3, day: 1, pos: [0, -20, -860], yaw: Math.PI, pitch: 0.12, mode: 'swim', growth: 0.8 },
  kelpUnder: { ch: 3, day: 1, pos: [10, -9, -560], yaw: Math.PI, pitch: 0.05, mode: 'swim', growth: 0.6 },
  sargBelow: { ch: 3, day: 1, pos: [0, -3.5, -505], yaw: 0, pitch: 0.7, mode: 'swim', growth: 0.6 },
  studio: { ch: 1, day: 0.82, pos: [-16, null, 24], yaw: Math.PI * 1.1, pitch: 0, mode: 'land', growth: 0 },
  beachSwash: { ch: 1, day: 0.8, pos: [3, null, 3.5], yaw: Math.PI, pitch: -0.25, mode: 'land', growth: 0.35 },
  beachDay: { ch: 1, day: 1, pos: [4, null, 22], yaw: Math.PI * 1.15, pitch: 0.2, mode: 'land', growth: 0 },
  shallows: { ch: 3, day: 1, pos: [6, -3.2, -70], yaw: Math.PI * 0.85, pitch: -0.35, mode: 'swim', growth: 0.3 },
  reefFloor: { ch: 3, day: 1, pos: [-8, -6.5, -160], yaw: Math.PI * 1.1, pitch: -0.3, mode: 'swim', growth: 0.4 },
  reefGrassTop: { ch: 3, day: 1, pos: [14, -0.9, -50], yaw: Math.PI, pitch: -0.75, mode: 'swim', growth: 0.25 }, // [reef]
  reefGrassBlade: { ch: 3, day: 1, pos: [12, -4.3, -58], yaw: Math.PI * 0.9, pitch: 0.06, mode: 'swim', growth: 0.15 }, // [reef]
  reefFirstLedge: { ch: 3, day: 1, pos: [8, -6.0, -98], yaw: Math.PI, pitch: -0.14, mode: 'swim', growth: 0.3 }, // [reef]
  reefCloseUp: { ch: 3, day: 1, pos: [2.6, -6.3, -103.0], yaw: Math.PI * 0.9, pitch: -0.15, mode: 'swim', growth: 0.25 }, // [reef]
  reefArch: { ch: 3, day: 1, pos: [-45, -8.6, -221], yaw: Math.PI, pitch: -0.04, mode: 'swim', growth: 0.6 }, // [reef]
  reefSpongeGarden: { ch: 3, day: 1, pos: [63, -8.0, -287], yaw: Math.PI, pitch: -0.55, mode: 'swim', growth: 0.6 }, // [reef]
  reefPlumeField: { ch: 3, day: 1, pos: [-20, -10.4, -361], yaw: Math.PI, pitch: -0.42, mode: 'swim', growth: 0.6 }, // [reef]
  reefTrenchWall: { ch: 3, day: 1, pos: [-6, -30.5, -596], yaw: Math.PI * 0.8, pitch: 0.12, mode: 'swim', growth: 0.6 }, // [reef]
  reefHardBottom: { ch: 3, day: 1, pos: [-117, -15.0, -503], yaw: Math.PI, pitch: -0.38, mode: 'swim', growth: 0.7 }, // [reef]
  jellyTrench: { ch: 3, day: 1, pos: [-16, -29.2, -582], yaw: Math.PI * 0.75, pitch: 0.06, mode: 'swim', growth: 0.6 }, // [drift] in the river of light, at her eye level
  jellyRim: { ch: 3, day: 1, pos: [-38, -18.5, -550], yaw: Math.PI * 0.765, pitch: -0.42, mode: 'swim', growth: 0.6 }, // [drift] the trench from its rim
  jellyBloom: { ch: 3, day: 1, pos: [-62, -15, -786], yaw: Math.PI, pitch: 0.32, mode: 'swim', growth: 0.8 }, // [drift] a moon jelly bloom against the surface light
  jellyClose: { ch: 3, day: 1, pos: [-60, -9, -800], yaw: Math.PI, pitch: 0.1, mode: 'swim', growth: 0.8 }, // [drift] in the thick of the bloom, for scale
  sargUnder: { ch: 3, day: 1, pos: [-30, -4.5, -470], yaw: Math.PI, pitch: 0.75, mode: 'swim', growth: 0.25 }, // [drift] under a sargassum raft, looking up
  sargSide: { ch: 3, day: 1, pos: [-30, -0.35, -452], yaw: Math.PI, pitch: 0.06, mode: 'swim', growth: 0.25 }, // [drift] a windrow from the side, at the surface
  // [wreck] the ship: `wreck.at` and `wreck.look` are in ship space (+Z bow, +Y up, +X port) and become pos, yaw and pitch in setupSpot
  wreckApproach: { ch: 3, day: 1, wreck: { at: [-17, 8, -24], look: [-2, 8, -12] }, pos: [0, 0, 0], yaw: 0, pitch: 0, mode: 'swim', growth: 0.6 }, // [wreck] coming in from the trench end, onto her starboard quarter
  wreckBow: { ch: 3, day: 1, wreck: { at: [-15, 9, 42], look: [-3, 8, 24] }, pos: [0, 0, 0], yaw: 0, pitch: 0, mode: 'swim', growth: 0.6 }, // [wreck] the bow from the starboard quarter
  wreckOverDeck: { ch: 3, day: 1, wreck: { at: [-2.5, 19, 30], look: [-2, 10, 12] }, pos: [0, 0, 0], yaw: 0, pitch: 0, mode: 'swim', growth: 0.6 }, // [wreck] over the forecastle, looking aft along the deck to the bridge
  wreckBreak: { ch: 3, day: 1, wreck: { at: [-11, 7, 0.4], look: [2, 5, -2.5] }, pos: [0, 0, 0], yaw: 0, pitch: 0, mode: 'swim', growth: 0.6 }, // [wreck] the break amidships, from the starboard side
  wreckHold1: { ch: 3, day: 1, wreck: { at: [-1.6, 2.4, 18.2], look: [-6, 2.6, 15.3] }, pos: [0, 0, 0], yaw: 0, pitch: 0, mode: 'swim', growth: 0.3 }, // [wreck] the forward hold under its open hatch
  wreckBoiler: { ch: 3, day: 1, wreck: { at: [-1.8, 2.2, -10.6], look: [0.6, 4.6, -12.0] }, pos: [0, 0, 0], yaw: 0, pitch: 0, mode: 'swim', growth: 0.3 }, // [wreck] the boiler room, up the light well
  wreckEngine: { ch: 3, day: 1, wreck: { at: [2.2, 3.2, -17.5], look: [-3.3, 4.3, -23.2] }, pos: [0, 0, 0], yaw: 0, pitch: 0, mode: 'swim', growth: 0.3 }, // [wreck] the engine room
  wreckCorridor: { ch: 3, day: 1, wreck: { at: [-0.5, 6.4, -7.6], look: [-0.5, 6.7, -13] }, pos: [0, 0, 0], yaw: 0, pitch: 0, mode: 'swim', growth: 0.3 }, // [wreck] the crew corridor, toward the light well
  wreckWheelhouse: { ch: 3, day: 1, wreck: { at: [-0.6, 15.6, -5.0], look: [-2.5, 16.1, -2.7] }, pos: [0, 0, 0], yaw: 0, pitch: 0, mode: 'swim', growth: 0.3 }, // [wreck] the wheelhouse, out through its windows
  wreckAir: { ch: 3, day: 1, wreck: { at: [-2, 5.8, 6.0], look: [-2, 9.0, 9.0] }, pos: [0, 0, 0], yaw: 0, pitch: 0, mode: 'swim', growth: 0.3 }, // [wreck] the air pocket under the hatch cover of the after hold, from below
  seaSchool: { ch: 3, day: 1, sea: 'school', pos: [0, -7, -230], yaw: Math.PI, pitch: 0, mode: 'swim', growth: 0.4 }, // [sealife] a reef school at her eye level (`sea` moves her to the nearest one: see stageSpot)
  seaGrunts: { ch: 3, day: 1, sea: 'grunts', pos: [0, -8, -200], yaw: Math.PI, pitch: 0, mode: 'swim', growth: 0.35 }, // [sealife] grunts hanging at the foot of a ledge
  seaBaitBall: { ch: 3, day: 1, sea: 'baitball', pos: [0, -15, -880], yaw: Math.PI, pitch: 0, mode: 'swim', growth: 0.8 }, // [sealife] a sardine bait ball in open water
  seaTiger: { ch: 3, day: 1, sea: 'tiger', pos: [0, -26, -850], yaw: Math.PI, pitch: 0.04, mode: 'swim', growth: 0.9 }, // [sealife] a tiger shark passing close
  seaBarracuda: { ch: 3, day: 1, sea: 'barracuda', pos: [0, -8, -350], yaw: Math.PI, pitch: 0, mode: 'swim', growth: 0.5 }, // [sealife] the barracuda watching
  seaStingray: { ch: 3, day: 1, sea: 'stingray', pos: [0, -8, -200], yaw: Math.PI, pitch: 0, mode: 'swim', growth: 0.4 }, // [sealife] a stingray on the sand
  seaMoray: { ch: 3, day: 1, sea: 'moray', pos: [0, -8, -200], yaw: Math.PI, pitch: 0, mode: 'swim', growth: 0.35 }, // [sealife] the moray in its hole
  seaDolphins: { ch: 3, day: 1, sea: 'dolphins', pos: [0, -4.5, -300], yaw: Math.PI, pitch: 0.22, mode: 'swim', growth: 0.7 }, // [sealife] the dolphin pod
  seaWhale: { ch: 3, day: 1, sea: 'whale', pos: [0, -18, -860], yaw: Math.PI, pitch: 0, mode: 'swim', growth: 0.95 }, // [sealife] the whale beside her, for scale (not quite full grown: at 1 the chapter ends)
  seaManatee: { ch: 3, day: 1, sea: 'manatee', pos: [20, -3, -60], yaw: Math.PI, pitch: 0, mode: 'swim', growth: 0.4 }, // [sealife] a manatee in the grass
  seaLantern: { ch: 3, day: 1, sea: 'lanternfish', pos: [0, -125, -1200], yaw: Math.PI, pitch: 0, mode: 'swim', growth: 0.9 }, // [sealife] lanternfish in the dark
};

export async function setupSpot(game, name) {
  const S = SPOTS[name];
  const G = game, P = G.player;
  if (S.wreck && G.wreck) G.wreck.spot(S); // [wreck] ship-space spots become world space here
  if (G.chapterIndex !== S.ch) {
    G.goto(S.ch);
    // let the chapter's async enter() finish (fades run on wall time, sleeps on game time)
    for (let i = 0; i < 120 && !(G.chapter && G.chapter.ready); i++) { G.step(0.1); await new Promise((r) => setTimeout(r, 40)); }
  }
  // a spot is lit either by a real moment (preferred) or by the old 0..1 day value
  if (S.time) { G.skyClock.hold = false; G.setTime(MOMENT[S.time] + (S.min || 0) * 60e3); G.skyClock.hold = true; if (S.sky) G.skyfx.setSkyType(S.sky); }
  else G.setDay(S.day);
  if (G.atmos) G.atmos.sunset = S.ch === 6;
  P.growth = S.growth;
  // land spots step aside if a rock or a pile of seaweed happens to sit there
  const at = S.mode === 'land' && G.landmarks ? G.landmarks.freeNear(S.pos[0], S.pos[2], 1.2) : { x: S.pos[0], z: S.pos[2] };
  const y = S.pos[1] === null ? groundHeight(at.x, at.z) + 0.05 : S.pos[1];
  P.placeAt(new THREE.Vector3(at.x, y, at.z), S.yaw, S.mode);
  P.aimPitch = S.pitch;
  P.control = false;
  P.invuln = 999;
  G.rig.override = null;
  G.rig.snap(P);
  for (let i = 0; i < 6; i++) { G.step(0.1); P.aimPitch = S.pitch; if (!S.time) G.setDay(S.day); }
  if (S.sea) stageSpot(G, S.sea); // [sealife] bring her to the animal, or the animal past her
}

let timer = null;
export async function measure(game, frames = 30) {
  const G = game, R = G.renderer, gl = R.getContext();
  if (!timer) timer = new GpuTimer(gl);
  const px = new Uint8Array(4);
  // draw calls and triangles for one frame
  R.info.autoReset = false; R.info.reset();
  G.post.render(1 / 60);
  const calls = R.info.render.calls, tris = R.info.render.triangles;
  R.info.autoReset = true;
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  // GPU time per frame (timer queries), measured on separate frames with a sync between
  const gpu = [];
  for (let i = 0; i < Math.min(frames, 12); i++) {
    G.update(1 / 60); G.input.endFrame();
    timer.begin(); G.post.render(1 / 60); timer.end();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    for (let k = 0; k < 20 && timer.pending.length; k++) { await new Promise((r) => setTimeout(r, 2)); const v = timer.poll(); if (v !== null) gpu.push(v); }
  }
  gpu.sort((a, b) => a - b);
  // wall time per frame: CPU update + submit + GPU, synced at the end
  const t0 = performance.now();
  for (let i = 0; i < frames; i++) { G.update(1 / 60); G.input.endFrame(); G.post.render(1 / 60); }
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const ms = (performance.now() - t0) / frames;
  return { ms: +ms.toFixed(2), gpu: gpu.length ? +gpu[gpu.length >> 1].toFixed(2) : null, calls, mtris: +(tris / 1e6).toFixed(2), px: [R.domElement.width, R.domElement.height] };
}

export async function benchAll(game, names = Object.keys(SPOTS), frames = 30) {
  const out = {};
  for (const n of names) {
    await setupSpot(game, n);
    out[n] = await measure(game, frames);
  }
  return out;
}

// Capture the canvas right after a render (same task, so the drawing buffer is still
// valid) and save it through the dev server's /__shot endpoint into .shots/<name>.jpg.
export async function capture(game, name, width = 800) {
  game.post.render(1 / 60);
  const src = game.renderer.domElement;
  const c = document.createElement('canvas');
  c.width = width; c.height = Math.round(width * src.height / src.width);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.86));
  const res = await fetch('/__shot?name=' + encodeURIComponent(name), { method: 'POST', body: blob });
  return res.text();
}

// Set up a spot and capture it from the gameplay camera with no UI.
export async function shot(game, name, tag = 'shot', width = 800) {
  await setupSpot(game, name);
  for (let i = 0; i < 3; i++) game.step(1 / 60);
  return capture(game, `${tag}-${name}`, width);
}

// Deterministic run: call right after loading /?ch=<spot ch>&nolock. Waits for the
// game and chapter, then measures and captures one spot from a fresh state.
export async function ready(game) {
  for (let i = 0; i < 120 && !(game && game.player && game.post && game.chapter); i++) await new Promise((r) => setTimeout(r, 250));
  for (let i = 0; i < 120 && !game.chapter.ready; i++) { game.step(0.1); await new Promise((r) => setTimeout(r, 30)); }
  return !!game.chapter.ready;
}
export async function spot(game, name, tag, frames = 120) {
  await setupSpot(game, name);
  // warm up: shader compiles, sky cube, ocean history
  const px = new Uint8Array(4), gl = game.renderer.getContext();
  // (long enough for the GPU clocks to ramp up, so runs are comparable)
  for (let i = 0; i < 150; i++) { game.update(1 / 60); game.input.endFrame(); game.post.render(1 / 60); if (i % 30 === 29) { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); await new Promise((r) => setTimeout(r, 1)); } }
  const m = await measure(game, frames);
  const file = tag ? await capture(game, `${tag}-${name}`) : null;
  return { ...m, file, errs: (window.__errs || []).length };
}

// Scripted fast playthrough of all eight chapters (load /?ch=0&nolock first).
// Call play(game) repeatedly; each call works for ~35 s and resumes where it left off.
const real = (ms) => new Promise((r) => setTimeout(r, ms));
const STAGES = [
  async (G, P, I, run, tap, until) => {
    // I hatching: wait for the pip prompt, cut the shell, push out, then climb to the surface
    for (let i = 0; i < 80 && G.chapter.stage !== 'pip'; i++) { await run(0.25); await real(60); }
    for (let i = 0; i < 12 && G.chapter.stage === 'pip'; i++) await tap();
    I.keys.add('Space');
    for (let i = 0; i < 40 && G.chapter.stage === 'push'; i++) await run(0.25);
    I.keys.delete('Space');
    I.keys.add('KeyW');
    for (let i = 0; i < 80 && G.chapterIndex === 0; i++) await run(0.25);
    I.keys.delete('KeyW');
    await until(1);
  },
  // II the run: crawl, then out among the waves (the next part begins out there, not at the waterline)
  async (G, P, I, run, tap, until) => { await run(6); await until(2, () => { if (G.chapterIndex === 1) { G.chapter.goNow = true; P.placeAt(P.pos.clone().set(0, -0.2, -15), Math.PI, 'swim'); } }); },
  // III the surf: out past the breakers to the reef
  async (G, P, I, run, tap, until) => { await run(2); await until(3, () => { if (G.chapterIndex === 2 && P.pos.z > -80) P.pos.set(0, -3, -86); I.pressed.add('KeyE'); }); }, // (E: for two, on without the other one)
  // IV growing up: eat through the zones
  async (G, P, I, run, tap, until) => {
    await run(1);
    for (const [z, g] of [[-150, 0.1], [-500, 0.4], [-850, 0.7], [-1150, 0.9]]) { P.placeAt(P.pos.clone().set(0, z < -1000 ? -120 : -8, z), Math.PI, 'swim'); P.growth = g; await run(3); }
    // (fully grown, five of her kind come for her: she goes to the meeting place herself, and E is for two)
    await until(4, () => { if (G.chapterIndex !== 3) return; P.growth = 1; const M = G.chapter.meet; if (M && M.on && G.chapter.t % 3 < 0.3) P.placeAt(P.pos.clone().set(-90, -13, -926), Math.PI, 'swim'); I.pressed.add('KeyE'); });
  },
  // V the gathering, a look at it, then VI the mate: the golden one, and the dance to its end
  async (G, P, I, run, tap, until) => {
    await run(3); G.goto(5); let asked = -9;
    for (let k = 0; k < 4 && G.chapterIndex !== 6; k++) await until(6, () => { const C = G.chapter; if (G.chapterIndex !== 5 || !C.six || C.t < 5) return; I.pressed.add('KeyE'); if (!C.mine && G.time - asked > 3) { asked = G.time; const m = C.six.find((q) => q.owner < 0 && q.id === (G.net.slot ? 'diver' : 'golden')) || C.six.find((q) => q.owner < 0); if (m) C.say('ask', { id: m.id, s: C.me, at: Math.round(G.net.now()) }); } });
  },
  // VII the journey home
  async (G, P, I, run, tap, until) => { await run(2); await until(7, () => { if (G.chapter.ready) { P.pos.set(0, -5, -21); I.pressed.add('KeyE'); } }); },
  // VIII nesting: crawl up, dig, lay
  async (G, P, I, run) => {
    for (let i = 0; i < 40 && !G.chapter.ready; i++) await run(0.25);
    { const n = G.chapter.sites ? G.chapter.sites[0] : { x: 0, z: 58 }; P.placeAt(P.pos.clone().set(n.x + 0.5, groundHeight(n.x + 0.5, n.z - 1.4) + 0.05, n.z - 1.4), 0, 'land'); } await run(0.6); // (out of the surf, where the chapter begins)
    for (let i = 0; i < 90; i++) { I.keys.add('Space'); await run(1); if (G.chapter.stage === 'done') break; }
    I.keys.delete('Space');
  },
  async (G, P, I, run) => { for (let i = 0; i < 110 && G.state !== 'results'; i++) { await run(3); await real(400); } },
];
export async function play(game, budgetMs = 35000) {
  const G = game, P = G.player, I = G.input;
  const st = (window.__play = window.__play || { stage: 0, log: [] });
  // (what waits for the browser, a cover or the first loading, is waited for as a player would. Caught, she goes on as the nearest one)
  const run = async (sec) => { for (let t = 0; t < sec; t += 0.25) { while (G.frozen) await real(50); G.step(0.25); if (G.caught.on) G.caught.choose('go'); await real(3); } };
  const tap = async () => { I.pressed.add('Space'); G.step(1 / 60); await real(5); await run(0.2); };
  // step until the given chapter is active (fades run on wall time, so give them real time too)
  const until = async (ch, each) => { for (let i = 0; i < 160 && G.chapterIndex !== ch; i++) { if (each) each(); await run(0.25); await real(40); } };
  const t0 = performance.now();
  while (st.stage < STAGES.length && performance.now() - t0 < budgetMs) {
    await STAGES[st.stage](G, P, I, run, tap, until);
    st.log.push(`stage ${st.stage} -> ch${G.chapterIndex} ${G.state} t=${G.time.toFixed(0)}`);
    st.stage++;
  }
  return { stage: st.stage, of: STAGES.length, log: st.log, state: G.state, errs: (window.__errs || []).slice(0, 8) };
}

// Close-up portraits of a species at a growth stage, lit by daylight on dry sand.
// Views are offsets in the turtle's own frame (scaled by her size), looking at her head.
const VIEWS = {
  front: [0.55, 0.32, 1.25, 0.0, 0.05, 0.42],
  side: [1.35, 0.42, 0.25, 0.0, 0.04, 0.1],
  top: [0.5, 1.45, -0.5, 0.0, 0.0, 0.1],
};
export async function portrait(game, spId, growth, tag, views = ['front', 'side', 'top']) {
  const { SPECIES } = await import('../species.js');
  const sp = SPECIES.find((x) => x.id === spId);
  const G = game, P = G.player;
  P.setSpecies(sp);
  G.species = sp;
  await setupSpot(G, 'studio');
  P.growth = growth;
  for (let i = 0; i < 4; i++) G.step(0.1);
  const grp = P.model.group, cam = G.camera, out = [];
  grp.updateMatrixWorld(true);
  for (const v of views) {
    const [ox, oy, oz, lx, ly, lz] = VIEWS[v];
    cam.position.copy(grp.localToWorld(new THREE.Vector3(ox, oy, oz)));
    cam.lookAt(grp.localToWorld(new THREE.Vector3(lx, ly, lz)));
    cam.updateMatrixWorld();
    G.post.dof.target.copy(grp.localToWorld(new THREE.Vector3(0, 0.05, 0.3)));
    out.push(await capture(G, `${tag}-${spId}-${growth}-${v}`, 640));
  }
  return out;
}
