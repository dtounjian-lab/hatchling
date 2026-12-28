// Per-zone fog, light and color grading. Water color shifts with depth and zone:
// turquoise shallows, sapphire open ocean, emerald kelp, indigo to black in the deep.
import * as THREE from 'three';
import { GLSL_NOISE, U, FOG_UNIFORMS, GLSL_WATERFOG, GLSL_WATERRAYS } from '../core/shared.js';
import { smoothstep, lerp, clamp } from '../core/util.js';
import { MOON_DIR, SUN_DIR, SUNSET_DIR, sunTransmittance } from './sky.js';
import { skylineLit } from './skyfx.js';
import { inDeep } from './terrain.js';

const C = (h) => new THREE.Color(h);
export const ZONE = [
  // shore, reef, kelp, open, deep
  // day: the haze a diver sees looking level; dens: how fast things fade (per unit, for green light);
  // ext: how much faster red and blue fade than green (coastal water is green, the open Gulf blue)
  { day: C('#52c0b2'), night: C('#05202a'), dens: 0.03, ext: [2.0, 1, 1.2], grade: { sat: 1.09, con: 1.04, gain: [1.0, 1.02, 1.0], lift: [0, 0.006, 0.01] } },
  { day: C('#2aa2b3'), night: C('#052433'), dens: 0.017, ext: [2.0, 1, 1.15], grade: { sat: 1.1, con: 1.06, gain: [1.04, 1.01, 0.97], lift: [0.0, 0.006, 0.012] } },
  { day: C('#23919a'), night: C('#041d1f'), dens: 0.019, ext: [2.1, 1, 1.08], grade: { sat: 1.1, con: 1.05, gain: [1.03, 1.02, 0.96], lift: [0.004, 0.008, 0.006] } },
  { day: C('#1a5fb8'), night: C('#031236'), dens: 0.0115, ext: [3.4, 1.18, 1], grade: { sat: 1.06, con: 1.04, gain: [0.94, 1.0, 1.08], lift: [0.0, 0.004, 0.014] } },
  { day: C('#0b1447'), night: C('#050a2a'), dens: 0.02, ext: [3.4, 1.2, 1], grade: { sat: 1.2, con: 1.12, gain: [0.88, 0.95, 1.12], lift: [0.0, 0.0, 0.016] } },
];
// stock squared fog at density d and the water column at extinction c fade a thing equally at about this ratio
// (and then thinned: clear Gulf water, in which a reef can be seen before she is on top of it)
const EXT_K = 1.15;
const BEACH_NIGHT = { sat: 0.86, con: 1.06, gain: [0.9, 0.97, 1.12], lift: [0.0, 0.008, 0.03] };
const ABOVE_DAY = { sat: 1.08, con: 1.03, gain: [1.03, 1.0, 0.97], lift: [0, 0, 0] };
const DAWN_SEA = new THREE.Color(1.0, 0.76, 0.6), MOON_SEA = new THREE.Color(0.5, 0.74, 1.1), DAWN_FROM = new THREE.Vector3(-0.42, 0.85, -0.34).normalize();
const DAWN_RIM = new THREE.Color(1.0, 0.55, 0.55), DAY_RIM = new THREE.Color(1.25, 0.6, 0.38), _rim = new THREE.Color(); // (rose, then gold as the sun comes)
const NEAR_BLACK = C('#020309');
const SUNSET = { sat: 1.25, con: 1.06, gain: [1.12, 0.98, 0.84], lift: [0.02, 0.008, 0.0] };

// Sun height (radians) through the day: astronomical night at 0, sunset around 0.33,
// golden light from there to ~0.5, and the full noon height of SUN_DIR at 1.
const EL_KEYS = [[0, -18], [0.2, -6.5], [0.33, 0], [0.42, 4.5], [0.6, 17], [1, 59.1]];
function sunElevation(day) {
  const d = clamp(day, 0, 1);
  for (let i = 0; i < EL_KEYS.length - 1; i++) {
    const [d0, e0] = EL_KEYS[i], [d1, e1] = EL_KEYS[i + 1];
    if (d <= d1) { const t = (d - d0) / (d1 - d0); return ((e0 + (e1 - e0) * (t * t * (3 - 2 * t) * 0.5 + t * 0.5)) * Math.PI) / 180; }
  }
  return Math.asin(SUN_DIR.y);
}

// (the last border is a wide one: the lens swings ten meters round her, and at the edge of the deep that was day on one side of her and
// night on the other. The surface seen from above has the same one: bodyColor in water.js)
const EDGE = [-80, -420, -720, -1050], SOFT = [20, 20, 20, 60];
function zoneWeights(z) {
  const s = EDGE.map((e, i) => smoothstep(-SOFT[i], SOFT[i], z - e)), w = [];
  for (let i = 0; i < 5; i++) w.push((i < 4 ? s[i] : 1) * (i ? 1 - s[i - 1] : 1));
  return w;
}

export class Atmosphere {
  constructor(scene, renderer) {
    this.scene = scene;
    this.fog = new THREE.FogExp2(0x05202a, 0.02);
    scene.fog = this.fog;
    this.hemi = new THREE.HemisphereLight(0x88aacc, 0x223344, 0.6);
    this.sun = new THREE.DirectionalLight(0xffffff, 1.0);
    this.sun.position.copy(MOON_DIR).multiplyScalar(100);
    this.fill = new THREE.PointLight(0x9fd8ff, 0, 30, 1.5);
    scene.add(this.hemi, this.sun, this.sun.target, this.fill);
    this.grade = { sat: 1, con: 1, gain: new THREE.Vector3(1, 1, 1), lift: new THREE.Vector3(), wobble: 0, exp: 1 };
    this.zone = 0;
    this.depth = 0;
    this.underwater = false;
    this.fogBoost = 0; // chapters can thicken fog
    this.tmp = new THREE.Color();
    this.tmp2 = new THREE.Color();
    this.lightDir = new THREE.Vector3();
    this.tmpSun = new THREE.Vector3();
    this.sunTrans = new THREE.Color();
    this.moonCol = new THREE.Color(0.55, 0.65, 0.95);
    this.duskCol = new THREE.Color(0.62, 0.5, 0.66);
    this.moonDir = MOON_DIR.clone();
    this.moonLit = 1;
    this.nightK = 1;
    this.tmpNight = new THREE.Vector3();
    this.tmp3 = new THREE.Color();
    this.sunset = false;
    this.sunW = 0;
    this.moonVis = 1;
    this.star = { air: 0.6, lift: 0.02 };
    this.nightSea = false; // a swim by night in the day at sea (florida.js): eyes used to the dark, and starlight when there is no moon
    this.moonAir = 0.3; this.moonExp = 0.75; // (moonlit sand: how much light the shade gets, and how bright the camera makes it)
    this.firstSwim = false; this.dawnSea = 0; this.moonSea = 0; // (chapter 3 says so; how much of its light is the sky's alone; and how much of that the moon's)
    this.gloom = 0; // 0..1: how deep in the trench the camera is (the light there is nearly gone)
    // the water column behind everything: the same haze the fog fades things into, so nothing has a hard edge
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(900, 24, 16),
      new THREE.ShaderMaterial({
        uniforms: { uRays: U.uRays, uTime: U.uTime, uMid: { value: this.fog.color }, ...Object.fromEntries(FOG_UNIFORMS.map((k) => [k, U[k]])) },
        vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * 0.9999; }',
        fragmentShader: `uniform vec3 uMid; uniform float uTime; varying vec3 vDir; ${GLSL_NOISE} ${GLSL_WATERFOG} ${GLSL_WATERRAYS}
          void main(){
            vec3 d = normalize(vDir), c = waterFogColor(uMid, d);
            c += waterRays(d, uTime);
            gl_FragColor = vec4(c, 1.0);
          }`,
        side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: false,
      })
    );
    this.dome.renderOrder = -1e5; this.dome.frustumCulled = false; this.dome.visible = false;
    scene.add(this.dome);
    this.extW = new THREE.Vector3();
  }

  update(dt, cam, surfaceY, day, playerSize = 1, sky = null, fx = null) {
    // the real sky (SkyFX) supplies the sun, the moon and their light in one consistent set of units
    const real = (this.real = !!(sky && fx && fx.ready));
    const under = cam.position.y < surfaceY;
    if (under !== this.underwater && this.grade) {
      this.grade.cut = 2;
      // (coming up, water runs off the lens for a moment: the picture swims and then steadies, instead of a clean
      // cut from one world to the other)
      if (!under) this.sheetT = 1;
    }
    this.sheetT = Math.max(0, (this.sheetT || 0) - dt / 0.55);
    this.underwater = under;
    U.uCamUnder.value = under ? 1 : 0;
    this.grade.moon = 0;
    const z = cam.position.z;
    const depth = Math.max(0, -cam.position.y);
    this.depth = depth;
    const w = zoneWeights(z);
    let zi = 0; for (let i = 1; i < 5; i++) if (w[i] > w[zi]) zi = i;
    if (zi === 3 && inDeep(z, cam.position.y)) zi = 4;
    this.zone = zi;
    this.deepK = w[4] + w[3] * smoothstep(85, 105, depth); // how far the lens is into the deep, 0..1: for all that must not change at one stroke

    // the sun and moon: from the real sky clock (ephemeris.js), or in debug spots from the old
    // 0..1 day value (the sun's height follows the day; it rises over the land and sets over the Gulf)
    const sun = this.tmpSun;
    if (sky) {
      sun.copy(sky.sun);
      this.moonDir.copy(sky.moon);
      this.moonLit = sky.illum;
    } else {
      const el = sunElevation(day);
      const azA = Math.atan2(SUN_DIR.x, SUN_DIR.z), azB = Math.atan2(SUNSET_DIR.x, SUNSET_DIR.z);
      let az = azA;
      if (this.sunset) { let dA = azB - azA; dA = Math.atan2(Math.sin(dA), Math.cos(dA)); az = azA + dA * smoothstep(0.95, 0.45, day); }
      sun.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
      this.moonDir.copy(MOON_DIR);
      this.moonLit = 1;
    }
    U.uSkySun.value.copy(sun);
    // moonlight takes over once the sun is down, if the moon is up; between sunset and
    // moonrise the only light is the glow where the sun went
    const moonUp = smoothstep(-0.03, 0.05, this.moonDir.y) * this.moonLit;
    this.sunW = smoothstep(-0.07, 0.05, sun.y);
    this.moonVis = smoothstep(0.06, -0.12, sun.y) * moonUp;
    const glow = smoothstep(-0.26, -0.03, sun.y); // twilight: 1 at sunset, gone by 15 degrees below
    const night = this.tmpNight;
    if (moonUp > 0.05) night.set(this.moonDir.x, Math.max(this.moonDir.y, 0.12), this.moonDir.z).normalize();
    else night.set(sun.x, 0, sun.z).normalize().multiplyScalar(0.96).setY(0.26).normalize();
    this.nightK = Math.max(moonUp, glow * 0.55, 0.12); // how much key light the night has
    // (no moon worth the name: the light of the whole sky, from nearly overhead. Black water is true, and nobody can swim in it)
    const star = this.nightSea && moonUp < 0.35 ? 1 - moonUp / 0.35 : 0;
    if (star > 0) { night.lerp(this.tmpStar || (this.tmpStar = new THREE.Vector3(-0.3, 0.92, -0.25).normalize()), star).normalize(); this.nightK = Math.max(this.nightK, 0.5 * star); }
    if (fx) { fx.star = star; if (star > 0) { fx.wb.x += (1 - fx.wb.x) * star; fx.wb.y += (1 - fx.wb.y) * star; fx.wb.z += (1 - fx.wb.z) * star; } } // (nothing to balance for: with no light at all it took every bit of blue out, and the stars were yellow)
    this.lightDir.copy(night).lerp(sun, this.sunW).normalize();
    U.uSunDir.value.copy(this.lightDir);
    {
      // how much of the key light enters the sea, from how high it stands (degrees): none on the horizon, most of it
      // by twenty degrees up
      const elKey = fx && fx.ready && fx.info && sky ? (fx.info.useMoon ? fx.info.moonEl : fx.info.sunEl) : Math.asin(clamp(this.lightDir.y, -1, 1)) * 57.3;
      U.uSunEnter.value = Math.max(Math.pow(smoothstep(0.3, 28, elKey), 0.6), 0.75 * star);
    }
    const warm = smoothstep(-0.07, 0.04, sun.y) * (1 - smoothstep(0.2, 0.5, sun.y)) * (this.warmScale ?? 1);
    U.uWarm.value = warm;
    // sunlight colored by the air it crossed (white at noon, gold then red near the horizon)
    sunTransmittance(sun, this.sunTrans).multiplyScalar(1.06);
    // the night's key light: cool moonlight, or the rose-blue of the afterglow
    const nightCol = this.tmp3.copy(this.moonCol).lerp(this.duskCol, moonUp > 0.05 ? 0 : 1).multiplyScalar(this.nightK);
    const sunCol = this.tmp2.copy(nightCol).lerp(this.sunTrans, this.sunW);
    U.uSunColor.value.copy(sunCol);
    this.sunE = lerp(0.9, 2.8, day);
    this.night = 0; U.uMoonK.value = 0;
    if (real) {
      // key light: the sun, or the moon once the sun is well down; nothing at all in the gap between
      const kI = fx.keyIrr, mag = Math.max(kI.r, kI.g, kI.b);
      this.sunE = mag;
      if (mag > 1e-5 && star < 0.5) { U.uSunColor.value.copy(kI).multiplyScalar(1 / mag); this.lightDir.set(fx.keyW.x, Math.max(fx.keyW.y, 0.07), fx.keyW.z).normalize(); }
      U.uSunDir.value.copy(this.lightDir);
      this.sunTrans.copy(fx.sunIrr);
      this.moonVis = fx.info.useMoon ? 1 : this.moonVis;
      this.night = fx.info.night;
      U.uMoonK.value = under ? 0 : fx.info.useMoon ? fx.info.moonK : 0;
    }

    // The first swim (chapter 3) comes at daybreak, when no sun and no moon gets under the water: it was one flat green dusk. There the brightening
    // sky is the lamp: soft light from high up and a little ahead of her, rose and silver, in clear water. It fades out as a real light takes over
    this.dawnSea = 0;
    if (under && real && this.firstSwim) {
      const got = clamp(this.sunE * U.uSunEnter.value * 0.55, 0, 1), k = (this.dawnSea = 1 - smoothstep(0.1, 0.75, got));
      if (k > 0) {
        // (a life that begins in the deep of the night swims out under the moon: the same light, blue and dimmer. So does one that leaves the beach while
        // the moon is still the light up there: she dived out of the night into broad day. And in the blue hour, most of it: seen from over the water
        // the bed is slate, and it must not turn to noon sand as she puts her head under. It is the sky alone that says so, wherever she is: it used to turn
        // to morning on the way out to the reef as well, and there she came up out of turquoise water into the night)
        this.moonSea = Math.max(smoothstep(-6.5, -10.5, fx.info.sunEl), fx.info.useMoon ? 1 : smoothstep(1.8, -2.4, fx.info.sunEl));
        const dc = _rim.copy(DAWN_SEA).lerp(MOON_SEA, this.moonSea); U.uSunColor.value.lerp(dc, k); sunCol.lerp(dc, k);
        this.lightDir.lerp(DAWN_FROM, k).normalize(); U.uSunDir.value.copy(this.lightDir);
        U.uSunEnter.value = Math.max(U.uSunEnter.value, 0.85 * k);
        this.sunE = Math.max(this.sunE, 0.85 * k);
      }
    }

    // underwater color for this spot
    const uc = this.tmp.setRGB(0, 0, 0);
    let dens = 0;
    const gr = { sat: 0, con: 0, gain: [0, 0, 0], lift: [0, 0, 0] };
    const ex = this.extW.set(0, 0, 0);
    for (let i = 0; i < 5; i++) {
      if (w[i] <= 0) continue;
      const Z = ZONE[i];
      ex.x += Z.ext[0] * w[i]; ex.y += Z.ext[1] * w[i]; ex.z += Z.ext[2] * w[i];
      const zc = Z.night.clone().lerp(Z.day, day);
      uc.r += zc.r * w[i]; uc.g += zc.g * w[i]; uc.b += zc.b * w[i];
      dens += Z.dens * w[i];
      gr.sat += Z.grade.sat * w[i]; gr.con += Z.grade.con * w[i];
      for (let k = 0; k < 3; k++) { gr.gain[k] += Z.grade.gain[k] * w[i]; gr.lift[k] += Z.grade.lift[k] * w[i]; }
    }
    // Deep water darkens toward indigo, then near black.
    const dk = Math.exp(-Math.max(0, depth - 8) * 0.011);
    uc.multiplyScalar(lerp(0.25, 1, dk));
    uc.lerp(NEAR_BLACK, smoothstep(90, 175, depth) * 0.85);
    uc.lerp(C('#2f8f95'), warm * 0.18);
    // in the trench the daylight is all but gone: what is left is deep blue, and the jellyfish
    const gloom = (this.gloom += (clamp(this.gloomTarget || 0, 0, 1) - this.gloom) * Math.min(1, dt * 1.6));
    if (gloom > 0.001) uc.lerp(this.tmp3.setRGB(0.005, 0.016, 0.075), gloom * 0.95);
    // (and where no shafts of moonlight are drawn the water itself holds a little of it)
    if (this.noShafts && this.dawnSea * this.moonSea > 0) { const ms = this.dawnSea * this.moonSea; uc.r += 0.008 * ms; uc.g += 0.07 * ms; uc.b += 0.11 * ms; }
    U.uUnderColor.value.copy(uc);
    this.dome.visible = under;
    U.uFogExt.value.w = under ? 1 : 0;

    if (under) {
      this.fog.color.copy(uc);
      this.fog.density = dens * (1 + (1 - day) * 0.25) * (1 + this.fogBoost) * (1 - 0.42 * this.dawnSea);
      {
        // the water column: per-color fading, and haze that is bright above, dim below, glowing toward the sun
        const c = this.fog.density * EXT_K * (1 - 0.35 * gloom);
        U.uFogExt.value.set(c * ex.x, c * ex.y, c * ex.z, 1);
        const shallow = Math.exp(-depth * 0.02);
        U.uFogUp.value.copy(uc).multiplyScalar(lerp(1.25, 1.9, shallow)).lerp(sunCol, 0.1 * shallow * day);
        U.uFogDn.value.setRGB(uc.r * 0.22, uc.g * 0.3, uc.b * 0.4);
        // (the sun as bent into the water: it never appears lower than about 48 degrees from straight up)
        const L = this.lightDir, h = Math.hypot(L.x, L.z) / 1.333, vy = Math.sqrt(Math.max(0, 1 - h * h)), hk = h / Math.max(1e-4, Math.hypot(L.x, L.z));
        U.uFogSun.value.set(L.x * hk, vy, L.z * hk, day * Math.exp(-depth * 0.035) * smoothstep(0.02, 0.25, L.y) * (1 - gloom));
        U.uFogSunCol.value.copy(sunCol).lerp(uc, 0.55).multiplyScalar(1.1);
        // (what the shafts add to the water on the other tiers, as plain light in the haze)
        const lit = this.noShafts ? day * (1 - gloom) * smoothstep(1.5, 9, depth) * Math.exp(-depth * 0.012) : 0;
        if (lit > 0) { const bl = clamp((uc.b - uc.g) / Math.max(uc.b, 1e-4), 0, 1); // (only blue water turns toward cyan; green water has its green)
          U.uFogUp.value.lerp(this.tmp3.setRGB(uc.r + 0.03, uc.g * (1.6 + 0.8 * bl) + 0.04 + 0.05 * bl, uc.b * 1.45 + 0.05), lit * 0.85); this.fog.color.lerp(this.tmp3.setRGB(uc.r + 0.012, uc.g * (1.02 + 0.65 * bl), uc.b * 1.04), lit * 0.75); }
        { const k = lit * smoothstep(0.02, 0.25, L.y) * Math.exp(-depth * 0.02) * 0.78; U.uRays.value.set((uc.r + 0.03) * k, (uc.g + 0.3) * k, (uc.b + 0.28) * k); }
        this.dome.position.copy(cam.position);
      }
      const lightK = Math.exp(-depth * 0.028) * (1 - 0.9 * gloom);
      // red light is absorbed first with depth, then green
      this.sun.color.copy(sunCol).lerp(uc, 0.2);
      this.sun.color.r *= Math.exp(-depth * 0.07); this.sun.color.g *= Math.exp(-depth * 0.022); this.sun.color.b *= Math.exp(-depth * 0.016);
      this.sun.intensity = Math.max(lerp(0.45, 1.9, day), 0.85 * this.dawnSea) * lightK;
      this.hemi.color.copy(uc).multiplyScalar(2.2 - 0.3 * this.dawnSea).lerp(sunCol, 0.15);
      this.hemi.groundColor.copy(uc).multiplyScalar(0.5);
      const abyss = smoothstep(60, 140, depth);
      this.hemi.color.lerp(C('#24346e'), abyss * 0.6);
      this.hemi.groundColor.lerp(C('#141a3a'), abyss * 0.6);
      this.hemi.intensity = (lerp(0.5, 0.95, day) * lerp(0.35, 1, lightK) + 0.15) * (1 - 0.72 * gloom);
      // caustics are focused sunlight: as strong as the light that makes them
      // (and a sun near the horizon barely enters the water at all: at a grazing angle the surface mirrors it. No
      // bright net of light on the seabed at sunrise)
      // (the height of whichever light is the key: a moon still high at dawn must not stand in for the rising sun)
      const enter = real && fx && fx.info ? smoothstep(1.5, 16, fx.info.useMoon ? fx.info.moonEl : fx.info.sunEl) : 1;
      U.uCaustic.value = lerp(0.3, 1.0, day) * (real ? Math.min(1.15, this.sunE / 4.2) : 1) * (this.causticK ?? 1) * enter;
      if (this.dawnSea > 0) U.uCaustic.value = Math.max(U.uCaustic.value, (this.noShafts ? 0.36 : 0.27) * this.dawnSea * (1 - 0.6 * this.moonSea) * (this.causticK ?? 1)); // (no hard net of light under the moon)
      U.uRimColor.value.copy(uc).multiplyScalar(1.4).addScalar(0.05).lerp(C('#1f6f8f'), smoothstep(50, 130, depth) * 0.8);
      this.fillK = lerp(2.0, 5.5, smoothstep(30, 140, depth)) * (1 + (1 - day) * 0.6) * (1 + 0.8 * this.dawnSea);
      if (this.nightSea) this.fillK *= 0.45; // (a lamp at the lens made lanterns of the fish that came near)
      this.fill.color.set(0x9fe0ff).lerp(C('#6fb6ff'), this.deepK);
      Object.assign(this.grade, { sat: gr.sat + warm * 0.12, con: gr.con + warm * 0.04 });
      this.grade.gain.set(gr.gain[0] + warm * 0.05, gr.gain[1] + warm * 0.01, gr.gain[2] - warm * 0.03); this.grade.lift.set(...gr.lift);
      this.grade.wobble = 1; this.grade.grain = 0;
      if (this.dawnSea > 0) { this.grade.con += 0.12 * this.dawnSea; this.grade.sat += 0.1 * this.dawnSea; this.grade.gain.x *= 1 + 0.05 * this.dawnSea; this.grade.gain.y *= 1 - 0.05 * this.dawnSea; this.grade.gain.z *= 1 + 0.05 * this.dawnSea;
        const ms = this.dawnSea * this.moonSea; this.grade.gain.x *= 1 - 0.34 * ms; this.grade.gain.y *= 1 - 0.2 * ms; this.grade.gain.z *= 1 + 0.16 * ms; this.grade.sat *= 1 - 0.12 * ms; }
      // the abyss and night dives stay dark even after the eye adapts
      this.grade.exp = lerp(1, 0.7, smoothstep(40, 130, depth)) * lerp(0.8, 1, day) * (1 - 0.12 * this.dawnSea) * (1 - 0.3 * this.dawnSea * this.moonSea);
      // (and the trench stays dark: the meter would otherwise open up until it looked like any other reef)
      this.grade.exp *= 1 - 0.7 * gloom;
      // (and what light there is down here is blue)
      this.grade.gain.x *= 1 - 0.14 * gloom; this.grade.gain.y *= 1 - 0.06 * gloom; this.grade.gain.z *= 1 + 0.1 * gloom;
    } else {
      const fogCol = this.tmp.setRGB(0.035, 0.07, 0.14).lerp(C('#8cc4e2'), day).lerp(C('#f0a266'), warm * 0.6);
      this.fog.color.copy(fogCol);
      this.fog.density = lerp(0.0045, 0.0016, day) * (1 + this.fogBoost) * (1 - warm * 0.45);
      this.sun.color.copy(sunCol);
      // direct sun carries the scene; the sky only fills (about 5:1 at noon, 1.5:1 at a low sun)
      this.sun.intensity = lerp(0.9, 2.8, day) * lerp(1, 1.9, this.sunW);
      if (real) { this.sun.color.copy(U.uSunColor.value); this.sun.intensity = this.sunE; }
      this.hemi.color.setRGB(0.3, 0.42, 0.7).lerp(C('#bfe2ff'), day);
      this.hemi.groundColor.setRGB(0.12, 0.1, 0.1).lerp(C('#c7b28a'), day);
      this.hemi.intensity = lerp(0.55, 1.3, day) * lerp(1, 0.4, this.sunW);
      // (a swim by night: seen from above, moonlit ripples on the bed were bright green stripes that hid her. And over the shallows by full
      // moon they lay on the sand as big yellow clouds: the light they are made of is the moon's, not the sun's)
      U.uCaustic.value = 0.4 * (this.nightSea ? 0.2 : real && fx && fx.info && fx.info.useMoon ? 0.1 : 1) * (this.causticK ?? 1) * (real && fx && fx.info ? smoothstep(1.5, 16, fx.info.useMoon ? fx.info.moonEl : fx.info.sunEl) : 1);
      U.uRimColor.value.setRGB(0.32, 0.42, 0.68).lerp(C('#fff0d0'), day * 0.6);
      this.fillK = 0; // above water the sky does the filling
      const g0 = day > 0.5 ? ABOVE_DAY : BEACH_NIGHT;
      // (with the real sky the light itself turns gold and red: the grade only nudges)
      const w = Math.min(1, warm * 1.3) * (real ? 0.25 : 1);
      const mixv = (a, b) => a + (b - a) * w;
      this.grade.sat = mixv(g0.sat, SUNSET.sat); this.grade.con = mixv(g0.con, SUNSET.con);
      this.grade.gain.set(mixv(g0.gain[0], SUNSET.gain[0]), mixv(g0.gain[1], SUNSET.gain[1]), mixv(g0.gain[2], SUNSET.gain[2]));
      this.grade.lift.set(mixv(g0.lift[0], SUNSET.lift[0]), mixv(g0.lift[1], SUNSET.lift[1]), mixv(g0.lift[2], SUNSET.lift[2]));
      this.grade.wobble = 2.6 * this.sheetT * this.sheetT; this.grade.grain = 0;
      this.grade.exp = lerp(0.72, 1, smoothstep(0.1, 0.45, day));
      if (real) {
        // haze now comes from aerial perspective, ambient from the sky cube
        this.fog.density = 1e-6;
        // the sky itself comes from the cube; what the hemisphere light carries is the light the sunlit sand
        // throws back up: it fills the undersides and the shaded faces of everything on the beach
        const kEl = Math.max(0, fx.keyW ? fx.keyW.y : 0);
        const onBeach = smoothstep(-30, 2, cam.position.z);
        this.hemi.groundColor.copy(fx.keyIrr).multiplyScalar(kEl).addScalar(fx.skyIrr * 0.8);
        this.hemi.groundColor.r *= 0.5; this.hemi.groundColor.g *= 0.44; this.hemi.groundColor.b *= 0.35;
        // (a little of it reaches upward faces too, off the dunes and everything standing on the beach:
        // shade on pale sand is open and warm, never ink)
        this.hemi.color.copy(this.hemi.groundColor).multiplyScalar(0.3);
        // night: the eye opens up. A cool fill, so the beach under a low moon reads as moonlit sand and not as a
        // black floor with bright things standing on it (a low moon barely grazes level ground)
        if (this.night > 0.01) {
          const kl = (0.2126 * fx.keyIrr.r + 0.7152 * fx.keyIrr.g + 0.0722 * fx.keyIrr.b) * this.moonAir * this.night;
          this.hemi.color.r += 0.5 * kl; this.hemi.color.g += 0.64 * kl; this.hemi.color.b += 1.0 * kl;
          this.hemi.groundColor.r += 0.2 * kl; this.hemi.groundColor.g += 0.26 * kl; this.hemi.groundColor.b += 0.4 * kl;
          // (and a floor under it: between sunset's last light and moonrise there is still starlight and
          // skyglow, and she has work to do on that beach)
          const fl = 0.26 * this.night;
          this.hemi.color.r += 0.45 * fl; this.hemi.color.g += 0.6 * fl; this.hemi.color.b += 1.0 * fl;
        }
        // twilight: the whole sky is the lamp. The baked cube carries too little of it, so the measured sky
        // light is added here: without it the run before sunrise happens on a black beach
        {
          const tw = smoothstep(3, -4, fx.info.sunEl) * 0.34 * fx.skyIrr;
          this.hemi.color.r += 0.6 * tw; this.hemi.color.g += 0.72 * tw; this.hemi.color.b += 1.0 * tw;
          this.hemi.groundColor.r += 0.2 * tw; this.hemi.groundColor.g += 0.24 * tw; this.hemi.groundColor.b += 0.34 * tw;
        }
        // (sand that the key light does not reach throws nothing back: in the long shadow of the dunes and the
        // houses, with the sun or the moon low behind them, things on the beach are lit by the sky alone)
        const groundLit = skylineLit(cam.position, fx.keyW);
        this.hemi.groundColor.multiplyScalar(0.12 + 0.88 * groundLit);
        this.hemi.intensity = under ? 0 : (0.15 + 0.85 * onBeach) / 0.4;
        // nights stay darker than days even after the eye adapts
        this.grade.exp = lerp(1, this.moonExp, this.night);
        // with the sun low a camera exposes for the sky, not the sand: the land goes to rich shadow and
        // silhouette, the horizon keeps its color
        const lowSun = smoothstep(15, 0.5, fx.info.sunEl) * (1 - smoothstep(-2, -9, fx.info.sunEl));
        this.grade.exp *= lerp(1, 0.8, lowSun);
        this.grade.gold = smoothstep(18, 3, fx.info.sunEl) * (1 - smoothstep(-0.8, -3.2, fx.info.sunEl));
        this.grade.sat *= 1 + 0.1 * lowSun;
        this.grade.con *= 1 + 0.1 * lowSun;
        // before dawn and after dusk the land is nearly dark under a sky that still has color
        // the model's twilight runs to purple: pull the blue hour back toward blue
        const el = fx.info.sunEl;
        const blueHour = smoothstep(-1.5, -5, el) * (1 - 0.35 * smoothstep(-9, -14, el));
        this.grade.gain.x *= 1 - 0.27 * blueHour; this.grade.gain.y *= 1 - 0.04 * blueHour; this.grade.gain.z *= 1 + 0.08 * blueHour;
        this.grade.sat *= 1 - 0.04 * blueHour;
        // (deep night under the moon is another matter: there the land must stay readable)
        const twi = blueHour * (1 - smoothstep(-6, -9, el));
        this.grade.exp *= 1 + 0.5 * twi; // (she has a beach to cross: the land must be easy to read)
        // (the camera's meter follows the bright sky closely: land in front of a low sun falls toward silhouette)
        this.grade.meter = Math.max(lowSun * 0.6, twi * 0.4);
        this.grade.discs = Math.max(this.grade.gold, this.night, twi);
        // (the graduated filter, see exposure.js: whole at daybreak, half of it in the evening)
        const am = fx.info.sunAz === undefined ? fx.sunW.z > 0 : fx.info.sunAz < 180, edge = Math.max(lowSun, twi, smoothstep(-9, -5, el) * (1 - smoothstep(-2, 2, el)));
        this.grade.soft = edge * (am ? 1 : 0.5); this.grade.dawn = am ? edge : 0; this.grade.belt = am ? smoothstep(-6, -4, el) * smoothstep(-0.6, -2, el) : 0;
        this.grade.con *= 1 + 0.07 * this.grade.dawn; this.grade.exp *= 1 - 0.04 * this.grade.dawn;
        // moonlight: the eye sees little color in it, and the land goes nearly to grey-blue
        // (the color of the shade is put back in the grade, see post.js)
        this.grade.sat *= 1 - 0.3 * this.night;
        this.grade.moon = Math.max(this.night * Math.min(1, fx.info.moonK * 1.4 + 0.35), 0.7 * smoothstep(-1.2, -4.8, el)); // (and the blue hour is blue on the sand too)
        // (she and everything on the beach stand against a burning sky then: its light lies along their edges)
        { const dr = twi * 0.6 + this.grade.dawn * 0.8; if (dr > 0) U.uRimColor.value.lerp(_rim.copy(DAWN_RIM).lerp(DAY_RIM, am ? smoothstep(-4.5, -1, el) : 0), Math.min(1, dr)).multiplyScalar(1 + 1.5 * Math.min(1, dr)); }
        // deep night: bright moonlight, as a film would light it. The sand, the turtle and everything that hunts her must be
        // easy to make out (it was graded nearly black for a while, to look like low-light footage: nobody could play it)
        const deep = this.night * smoothstep(-8, -14, el);
        this.grade.exp *= 1 + 0.35 * deep;
        // rain takes the color out of the day, and a little of the light
        const wet = U.uRain.value; if (wet > 0) { this.grade.sat *= 1 - 0.36 * wet * (1 - 0.6 * lowSun) * (1 - this.night * 0.7); this.grade.exp *= 1 - 0.08 * wet; }
        // (out at sea there is no pale sand to see by: the water and the sky have to carry it)
        if (this.nightSea) { this.grade.exp *= 1 + 0.9 * deep; this.hemi.color.r += 0.1 * deep; this.hemi.color.g += 0.16 * deep; this.hemi.color.b += 0.3 * deep; }
        // (under stars alone the picture is lit as a film would light it: the water keeps a dark blue of its own, see water.js, and so does the air)
        const Q = this.star, k = fx.star * deep; if (k > 0) { this.hemi.color.r += Q.air * 0.5 * k; this.hemi.color.g += Q.air * 0.8 * k; this.hemi.color.b += Q.air * 1.3 * k; this.grade.lift.x += Q.lift * 0.2 * k; this.grade.lift.y += Q.lift * 0.55 * k; this.grade.lift.z += Q.lift * k; }
      }
    }
    // (photo mode: the photographer's own exposure compensation, in stops)
    if (this.photoEV) this.grade.exp *= Math.pow(2, this.photoEV);
    // image-based light from the sky (or the underwater light field) now carries most of the ambient
    const ibl = this.scene.environment ? 1 : 0;
    this.hemi.intensity *= 1 - 0.6 * ibl;
    // buried in the nest: the sky cannot reach her
    const open = 1 - 0.985 * (this.interior || 0);
    this.sun.intensity *= open; this.hemi.intensity *= open;
    // (the baked sky cube runs dark against the measured sun: lifted so shade on bright sand reads as open shade)
    this.scene.environmentIntensity = (under ? 0.45 : real ? lerp(1.6, 1.0, Math.max(this.night || 0, (this.grade.meter || 0) * 0.7)) : lerp(0.6, 0.34, this.sunW)) * ibl * open;
    if ((this.interior || 0) > 0.5) {
      // underground there is no moonlit blue: warm, dim and close
      this.grade.sat = 0.95; this.grade.con = 1.04; this.grade.gain.set(1.06, 1.0, 0.94); this.grade.lift.set(0.004, 0.003, 0.002); this.grade.exp = 1;
    }
    const camD = playerSize * 3.3 + 1.0;
    this.fill.intensity = this.fillK * Math.pow(camD, 1.5) * 1.6;
    this.fill.distance = camD * 4 + 10;
    this.fill.position.copy(cam.position);
    this.sun.position.copy(cam.position).addScaledVector(this.lightDir, 120);
    this.sun.target.position.copy(cam.position);
    this.scene.background = this.fog.color;
    this.surfaceY = surfaceY;
    return zi;
  }
}
