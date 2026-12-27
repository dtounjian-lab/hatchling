import * as THREE from 'three';
import { GLSL_NOISE } from '../core/shared.js';
import { clamp, lerp, smoothstep, mulberry32, TAU } from '../core/util.js';

const METEOR_SLOTS = 3;
const METEOR_SEGS = 12;

// Pre-allocated scratch vectors for zero per-frame heap allocations.
const _vStart = new THREE.Vector3();
const _vTan = new THREE.Vector3();
const _vSide = new THREE.Vector3();
const _vPt = new THREE.Vector3();
const _vPrev = new THREE.Vector3();
const _vNext = new THREE.Vector3();
const _vVel = new THREE.Vector3();
const _vCross = new THREE.Vector3();

// Realistic stellar blackbody palette (O/B blue-white, A white, F/G cream, K gold, M warm orange)
const STAR_COLORS = [
  [0.68, 0.80, 1.00], // B blue-white
  [0.84, 0.90, 1.00], // A white-blue
  [0.97, 0.97, 0.99], // A/F white
  [1.00, 0.95, 0.86], // G warm white
  [1.00, 0.84, 0.64], // K amber-gold
  [1.00, 0.70, 0.50], // M soft orange-red
];

function hashU32(x) {
  let h = (x | 0) ^ 0x9e3779b9;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

function hash01(seed, index) {
  return hashU32(((seed | 0) * 374761393) ^ ((index | 0) * 668265263)) / 4294967296;
}

export class NightSky {
  constructor(scene, opts = {}) {
    this.scene = scene || null;
    this.scale = opts.scale ?? 1.0;
    this.seed = (opts.seed ?? 2026) | 0;
    this.object = new THREE.Group();
    this.object.name = 'NightSky';
    if (this.scene) this.scene.add(this.object);

    this._loaded = false;
    this._tier = 'high';
    this._disposables = [];

    this._moonDir = new THREE.Vector3(-0.35, 0.42, -0.84).normalize();
    this._moonPhase = 0.85;
    this._fade = 1.0;

    this._uTime = { value: 0 };
    this._uFade = { value: 1.0 };
    this._uMoonDir = { value: this._moonDir.clone() };
    this._uMoonPhase = { value: this._moonPhase };
    this._uPixelRatio = { value: 1.0 };

    this._mwMesh = null;
    this._starPoints = null;
    this._meteorGeo = null;
    this._meteorMesh = null;
  }

  async load(tier = 'high') {
    const tId = typeof tier === 'string' ? tier : (tier && tier.id) || 'high';
    this._tier = tId === 'low' ? 'low' : 'high';
    const high = this._tier === 'high';

    this._clearMeshes();

    // 1. Soft Milky Way sky dome (centered on cameraPosition in vertex shader, never mutates camera)
    const mwGeo = new THREE.SphereGeometry(1.0, high ? 40 : 24, high ? 28 : 16);
    const mwMat = new THREE.ShaderMaterial({
      uniforms: {
        uFade: this._uFade,
        uMoonDir: this._uMoonDir,
        uMoonPhase: this._uMoonPhase,
        uHigh: { value: high ? 1.0 : 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec3 wPos = cameraPosition + vDir * 850.0;
          gl_Position = projectionMatrix * viewMatrix * vec4(wPos, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uFade;
        uniform vec3 uMoonDir;
        uniform float uMoonPhase;
        uniform float uHigh;
        varying vec3 vDir;
        ${GLSL_NOISE}

        float fbm3(vec3 p) {
          float s = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            s += a * vnoise(p.xy + vec2(p.z * 1.7, -p.z * 1.3));
            p = p * 2.08 + vec3(13.1, 7.7, 5.3);
            a *= 0.5;
          }
          return s;
        }

        void main() {
          if (uFade <= 0.002) discard;
          vec3 d = normalize(vDir);
          // Horizon atmospheric extinction
          float horiz = smoothstep(-0.02, 0.24, d.y);
          if (horiz <= 0.001) discard;

          // Rotate into tilted galactic plane arcing gracefully across the upper coastal sky
          // Galactic pole near (-0.62, 0.56, -0.55) puts the bright band diagonally across -Z / +Y
          float cA = 0.72, sA = 0.69;
          vec3 g = vec3(d.x * cA + d.y * sA, -d.x * sA + d.y * cA, d.z);
          float cB = 0.90, sB = 0.43;
          g = vec3(g.x, g.y * cB - g.z * sB, g.y * sB + g.z * cB);

          float galLat = abs(g.y);
          // Broad diffuse galactic glow + narrower bright core band
          float bandWide = exp(-galLat * galLat * 10.0);
          float bandCore = exp(-galLat * galLat * 34.0);

          // Galactic center bulge in upper forward-right sky
          float bulge = pow(max(0.0, dot(normalize(g), normalize(vec3(0.28, 0.04, -0.96)))), 2.6);

          float n1 = fbm3(g * 4.2);
          float n2 = uHigh > 0.5 ? fbm3(g * 10.8 + vec3(3.2, -1.4, 2.1)) : n1;

          // Dark Great Rift dust lane running through the galactic core
          float riftMask = exp(-pow((g.y + (n1 - 0.5) * 0.14) * 14.0, 2.0));
          float dust = smoothstep(0.36, 0.70, n2) * riftMask * 0.66;

          float density = (bandWide * (0.34 + 0.52 * n1) + bandCore * (0.52 + 0.62 * n2) * (0.78 + 0.92 * bulge));
          density = max(0.0, density * (1.0 - dust));

          // Natural astrophotography Milky Way palette: warm dusty cream core, cool blue-slate outer arms
          vec3 coreCol = vec3(0.76, 0.70, 0.62);
          vec3 armCol = vec3(0.36, 0.50, 0.74);
          vec3 col = mix(armCol, coreCol, clamp(bandCore * 0.62 + bulge * 0.52, 0.0, 1.0));

          // Realistic moonlight washout: full moon dims faint Milky Way overall and strongly near lunar halo
          float mDot = max(0.0, dot(d, normalize(uMoonDir)));
          float moonHalo = pow(mDot, 5.0) * 0.65 + pow(mDot, 1.5) * 0.25;
          float moonWash = 1.0 - uMoonPhase * clamp(0.62 + moonHalo * 0.55, 0.0, 0.95);

          vec3 finalCol = col * density * horiz * moonWash * uFade * 0.88;
          gl_FragColor = vec4(finalCol, 1.0);
        }
      `,
      side: THREE.BackSide,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
    });
    this._disposables.push(mwGeo, mwMat);
    this._mwMesh = new THREE.Mesh(mwGeo, mwMat);
    this._mwMesh.frustumCulled = false;
    this._mwMesh.renderOrder = -12;
    this.object.add(this._mwMesh);

    // 2. Varied starfield with realistic magnitude distribution, blackbody colors, and elevation twinkle
    const starCount = high ? 6500 : 2400;
    const starGeo = this._buildStarGeometry(starCount, this.seed);
    const starMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: this._uTime,
        uFade: this._uFade,
        uMoonDir: this._uMoonDir,
        uMoonPhase: this._uMoonPhase,
        uPixelRatio: this._uPixelRatio,
      },
      vertexShader: /* glsl */ `
        attribute float aSize;
        attribute float aBright;
        attribute float aPhase;
        attribute vec3 aColor;
        uniform float uTime;
        uniform float uFade;
        uniform vec3 uMoonDir;
        uniform float uMoonPhase;
        uniform float uPixelRatio;
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          vec3 dir = normalize(position);
          vec3 wPos = cameraPosition + dir * 820.0;
          vec4 mvPos = viewMatrix * vec4(wPos, 1.0);
          gl_Position = projectionMatrix * mvPos;

          // Atmospheric extinction near horizon
          float horiz = smoothstep(-0.01, 0.16, dir.y);

          // Elevation-dependent scintillation (twinkle stronger near horizon, calmer at zenith)
          float lowSky = 1.0 - smoothstep(0.05, 0.65, dir.y);
          float tw1 = sin(uTime * (2.4 + fract(aPhase) * 3.6) + aPhase * 6.2831);
          float tw2 = sin(uTime * (5.1 + fract(aPhase * 3.7) * 4.2) + aPhase * 19.3);
          float twinkle = 1.0 + (tw1 * 0.65 + tw2 * 0.35) * (0.08 + 0.28 * lowSky);

          // Realistic lunar washout: faint stars dim near the moon & under full moon, bright stars remain visible
          float mDot = max(0.0, dot(dir, normalize(uMoonDir)));
          float halo = pow(mDot, 8.0) * 0.85 + pow(mDot, 2.0) * 0.25;
          float faintness = 1.0 - smoothstep(0.28, 0.88, aBright);
          float moonKeep = 1.0 - uMoonPhase * clamp(faintness * 0.58 + halo * (0.35 + 0.60 * faintness), 0.0, 0.96);

          // Subtle chromatic scintillation tint on bright low-horizon stars
          vec3 chrom = vec3(1.0 + tw2 * 0.08 * lowSky, 1.0, 1.0 - tw2 * 0.08 * lowSky);
          vColor = aColor * chrom;
          vAlpha = clamp(aBright * twinkle * horiz * moonKeep * uFade, 0.0, 1.5);

          float ptSize = aSize * uPixelRatio * (0.85 + 0.15 * twinkle);
          gl_PointSize = clamp(ptSize, 1.0, 7.5);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          if (vAlpha <= 0.01) discard;
          vec2 p = gl_PointCoord - 0.5;
          float d2 = dot(p, p);
          if (d2 > 0.25) discard;
          // Crisp star core + soft optical Airy halo
          float core = exp(-d2 * 26.0);
          float halo = exp(-d2 * 7.5) * 0.32;
          float lum = (core + halo) * vAlpha;
          gl_FragColor = vec4(vColor * lum, 1.0);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
    });
    this._disposables.push(starGeo, starMat);
    this._starPoints = new THREE.Points(starGeo, starMat);
    this._starPoints.frustumCulled = false;
    this._starPoints.renderOrder = -11;
    this.object.add(this._starPoints);

    // 3. Deterministic shooting stars with fading ionized trails (3 concurrent ribbon slots, 1 draw call)
    const vertsPerMeteor = (METEOR_SEGS + 1) * 2;
    const totalVerts = METEOR_SLOTS * vertsPerMeteor;
    const idxPerMeteor = METEOR_SEGS * 6;
    const positions = new Float32Array(totalVerts * 3);
    const alphas = new Float32Array(totalVerts);
    const colors = new Float32Array(totalVerts * 3);
    const indices = new Uint16Array(METEOR_SLOTS * idxPerMeteor);

    let ptr = 0;
    for (let m = 0; m < METEOR_SLOTS; m++) {
      const vBase = m * vertsPerMeteor;
      for (let s = 0; s < METEOR_SEGS; s++) {
        const a = vBase + s * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices[ptr++] = a;
        indices[ptr++] = c;
        indices[ptr++] = b;
        indices[ptr++] = b;
        indices[ptr++] = c;
        indices[ptr++] = d;
      }
    }

    this._meteorGeo = new THREE.BufferGeometry();
    const mPosAttr = new THREE.BufferAttribute(positions, 3);
    mPosAttr.setUsage(THREE.DynamicDrawUsage);
    const mAlphaAttr = new THREE.BufferAttribute(alphas, 1);
    mAlphaAttr.setUsage(THREE.DynamicDrawUsage);
    const mColAttr = new THREE.BufferAttribute(colors, 3);
    mColAttr.setUsage(THREE.DynamicDrawUsage);
    this._meteorGeo.setAttribute('position', mPosAttr);
    this._meteorGeo.setAttribute('aAlpha', mAlphaAttr);
    this._meteorGeo.setAttribute('aColor', mColAttr);
    this._meteorGeo.setIndex(new THREE.BufferAttribute(indices, 1));

    const meteorMat = new THREE.ShaderMaterial({
      uniforms: {
        uFade: this._uFade,
      },
      vertexShader: /* glsl */ `
        attribute float aAlpha;
        attribute vec3 aColor;
        uniform float uFade;
        varying float vAlpha;
        varying vec3 vColor;
        void main() {
          vAlpha = aAlpha * uFade;
          vColor = aColor;
          vec3 wPos = cameraPosition + position * 800.0;
          gl_Position = projectionMatrix * viewMatrix * vec4(wPos, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        varying vec3 vColor;
        void main() {
          if (vAlpha <= 0.005) discard;
          gl_FragColor = vec4(vColor * vAlpha, 1.0);
        }
      `,
      side: THREE.DoubleSide,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
    });
    this._disposables.push(this._meteorGeo, meteorMat);
    this._meteorMesh = new THREE.Mesh(this._meteorGeo, meteorMat);
    this._meteorMesh.frustumCulled = false;
    this._meteorMesh.renderOrder = -10;
    this.object.add(this._meteorMesh);

    this._loaded = true;
    this.update(0, 0, null);
  }

  _buildStarGeometry(count, seed) {
    const rng = mulberry32((seed | 0) ^ 0x62b4f1);
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const brights = new Float32Array(count);
    const phases = new Float32Array(count);
    const colors = new Float32Array(count * 3);

    // Inverse galactic rotation matching Milky Way dome shader
    const cA = 0.72, sA = 0.69;
    const cB = 0.90, sB = 0.43;

    for (let i = 0; i < count; i++) {
      let x, y, z;
      const inBand = i >= Math.floor(count * 0.55);
      if (inBand) {
        // Galactic plane concentrated star
        const lon = rng() * TAU;
        const lat = (rng() + rng() + rng() - 1.5) * 0.24;
        const cl = Math.cos(lat);
        const gx = Math.cos(lon) * cl;
        const gy = Math.sin(lat);
        const gz = Math.sin(lon) * cl;
        // Inverse B then inverse A
        const ty = gy * cB + gz * sB;
        const tz = -gy * sB + gz * cB;
        x = gx * cA - ty * sA;
        y = gx * sA + ty * cA;
        z = tz;
      } else {
        // Uniform upper-hemisphere + slight below-horizon skirt
        const u = rng();
        const v = rng();
        const theta = u * TAU;
        const sinPhi = lerp(-0.04, 1.0, v);
        const cosPhi = Math.sqrt(Math.max(0, 1.0 - sinPhi * sinPhi));
        x = Math.cos(theta) * cosPhi;
        y = sinPhi;
        z = Math.sin(theta) * cosPhi;
      }

      // Ensure stars sit in the visible sky dome
      if (y < -0.02) y = Math.abs(y);

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      // Realistic power-law stellar magnitude distribution (few bright 1st-mag stars, many crisp faint stars)
      const rMag = rng();
      const bright = inBand
        ? 0.14 + Math.pow(rMag, 2.8) * 0.48
        : 0.18 + Math.pow(rMag, 3.6) * 1.05;
      brights[i] = bright;
      sizes[i] = 1.3 + Math.pow(bright, 0.75) * 3.8;
      phases[i] = rng() * 100.0;

      // Blackbody spectral class selection
      const sp = rng();
      const cIdx = sp < 0.14 ? 0 : sp < 0.34 ? 1 : sp < 0.58 ? 2 : sp < 0.78 ? 3 : sp < 0.92 ? 4 : 5;
      const sc = STAR_COLORS[cIdx];
      colors[i * 3] = sc[0];
      colors[i * 3 + 1] = sc[1];
      colors[i * 3 + 2] = sc[2];
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aBright', new THREE.BufferAttribute(brights, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    return geo;
  }

  setMoon(dir, phase = 1.0) {
    if (dir) {
      this._moonDir.set(dir.x ?? 0, dir.y ?? 0.5, dir.z ?? -1);
      if (this._moonDir.lengthSq() > 1e-6) this._moonDir.normalize();
      else this._moonDir.set(0, 0.5, -0.866);
      this._uMoonDir.value.copy(this._moonDir);
    }
    this._moonPhase = clamp(Number(phase) || 0, 0, 1);
    this._uMoonPhase.value = this._moonPhase;
  }

  setFade(f) {
    this._fade = clamp(Number(f) || 0, 0, 1);
    this._uFade.value = this._fade;
    this.object.visible = this._fade > 0.002;
  }

  setSeed(n) {
    const nextSeed = (Number(n) || 0) | 0;
    if (nextSeed === this.seed) return;
    this.seed = nextSeed;
    if (this._loaded && this._starPoints) {
      const starCount = this._tier === 'high' ? 6500 : 2400;
      const oldGeo = this._starPoints.geometry;
      const newGeo = this._buildStarGeometry(starCount, this.seed);
      this._starPoints.geometry = newGeo;
      const idx = this._disposables.indexOf(oldGeo);
      if (idx >= 0) this._disposables[idx] = newGeo;
      else this._disposables.push(newGeo);
      if (oldGeo) oldGeo.dispose();
    }
  }

  update(dt, time, camera) {
    if (!this._loaded) return;
    const t = Number(time) || 0;
    this._uTime.value = t;

    if (typeof window !== 'undefined' && window.devicePixelRatio) {
      this._uPixelRatio.value = Math.min(window.devicePixelRatio, 2.0);
    }

    // Update deterministic closed-form shooting star trails (never touches camera!)
    const posArr = this._meteorGeo.attributes.position.array;
    const alphaArr = this._meteorGeo.attributes.aAlpha.array;
    const colArr = this._meteorGeo.attributes.aColor.array;
    const vertsPerMeteor = (METEOR_SEGS + 1) * 2;
    const moonDim = 1.0 - this._moonPhase * 0.25;

    for (let m = 0; m < METEOR_SLOTS; m++) {
      // Staggered deterministic windows per slot (period ~9..13 s)
      const period = 9.5 + m * 2.7;
      const phaseShift = m * 3.1;
      const shiftedT = t + phaseShift;
      const cycle = Math.floor(shiftedT / period);
      const localT = shiftedT - cycle * period;

      const sKey = this.seed ^ (m * 7919) ^ (cycle * 104729);
      const startOff = 0.6 + hash01(sKey, 1) * (period - 2.2);
      const dur = 0.65 + hash01(sKey, 2) * 0.55;
      const age = localT - startOff;
      const vBase = m * vertsPerMeteor;

      if (age < 0 || age > dur || this._fade <= 0.01) {
        for (let i = 0; i < vertsPerMeteor; i++) {
          const vi = vBase + i;
          posArr[vi * 3] = 0;
          posArr[vi * 3 + 1] = -2;
          posArr[vi * 3 + 2] = 0;
          alphaArr[vi] = 0;
        }
        continue;
      }

      const u = age / dur; // 0..1
      // Deterministic start direction in upper hemisphere
      const az = hash01(sKey, 3) * TAU;
      const el = 0.24 + hash01(sKey, 4) * 0.56;
      const cosEl = Math.cos(el);
      _vStart.set(Math.cos(az) * cosEl, Math.sin(el), Math.sin(az) * cosEl).normalize();

      // Tangent streak direction sloping gently across sky
      const dirAng = (hash01(sKey, 5) - 0.5) * 1.4;
      _vSide.set(-Math.sin(az), 0, Math.cos(az));
      _vTan.crossVectors(_vSide, _vStart).normalize();
      _vVel.copy(_vSide).multiplyScalar(Math.cos(dirAng)).addScaledVector(_vTan, -0.45 - Math.abs(Math.sin(dirAng)) * 0.55).normalize();

      const arcLen = 0.26 + hash01(sKey, 6) * 0.26; // angular travel in radians
      const tailFrac = 0.42 + hash01(sKey, 7) * 0.18;
      const headS = u * arcLen;
      const tailS = Math.max(0, (u - tailFrac) * arcLen);
      const env = smoothstep(0.0, 0.14, u) * (1.0 - smoothstep(0.68, 1.0, u));
      const mag = (1.15 + hash01(sKey, 8) * 0.85) * env * moonDim;

      // Subtle warm-gold vs cyan-white ionized meteor color
      const warm = hash01(sKey, 9) > 0.55;
      const hr = warm ? 1.0 : 0.90;
      const hg = warm ? 0.97 : 0.98;
      const hb = warm ? 0.86 : 1.0;

      for (let s = 0; s <= METEOR_SEGS; s++) {
        const f = s / METEOR_SEGS; // 0 at tail, 1 at bright head
        const dist = lerp(tailS, headS, f);
        _vPt.copy(_vStart).addScaledVector(_vVel, dist).normalize();

        // Width perpendicular to streak on unit sphere
        _vCross.crossVectors(_vPt, _vVel).normalize();
        const halfW = (0.0011 + 0.0034 * Math.pow(f, 1.5)) * (0.85 + 0.35 * mag);
        const segAlpha = Math.pow(f, 1.8) * mag;

        // Tail glows slightly warmer amber/orange as ionized gas cools
        const cr = lerp(1.0, hr, f);
        const cg = lerp(0.72, hg, f);
        const cb = lerp(0.48, hb, f);

        const vi0 = vBase + s * 2;
        const vi1 = vi0 + 1;

        posArr[vi0 * 3] = _vPt.x + _vCross.x * halfW;
        posArr[vi0 * 3 + 1] = _vPt.y + _vCross.y * halfW;
        posArr[vi0 * 3 + 2] = _vPt.z + _vCross.z * halfW;
        alphaArr[vi0] = segAlpha;
        colArr[vi0 * 3] = cr;
        colArr[vi0 * 3 + 1] = cg;
        colArr[vi0 * 3 + 2] = cb;

        posArr[vi1 * 3] = _vPt.x - _vCross.x * halfW;
        posArr[vi1 * 3 + 1] = _vPt.y - _vCross.y * halfW;
        posArr[vi1 * 3 + 2] = _vPt.z - _vCross.z * halfW;
        alphaArr[vi1] = segAlpha;
        colArr[vi1 * 3] = cr;
        colArr[vi1 * 3 + 1] = cg;
        colArr[vi1 * 3 + 2] = cb;
      }
    }

    this._meteorGeo.attributes.position.needsUpdate = true;
    this._meteorGeo.attributes.aAlpha.needsUpdate = true;
    this._meteorGeo.attributes.aColor.needsUpdate = true;
  }

  _clearMeshes() {
    while (this.object.children.length > 0) {
      this.object.remove(this.object.children[0]);
    }
    for (let i = 0; i < this._disposables.length; i++) {
      const d = this._disposables[i];
      if (d && typeof d.dispose === 'function') d.dispose();
    }
    this._disposables.length = 0;
    this._mwMesh = null;
    this._starPoints = null;
    this._meteorGeo = null;
    this._meteorMesh = null;
  }

  dispose() {
    this._clearMeshes();
    if (this.scene && this.object.parent === this.scene) {
      this.scene.remove(this.object);
    }
    this._loaded = false;
  }
}

export default NightSky;
