// Four distinct Florida skimboarders running, dropping, hydroplaning, carving,
// occasionally wiping out, and walking back along the wet swash zone.
// Pure closed-form function of (seed, startOpts, swerves, time) with zero allocations in update().
import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { beachY, groundHeight } from '../world/terrain.js';
import { drawnSurface, swashFront } from '../world/water.js';
import { U, patchMaterial, GLSL_NOISE, fogUniforms, injectClip } from '../core/shared.js';
import { Assets } from '../core/assets.js';
import { mulberry32, clamp, lerp, smoothstep, wrapAngle, TAU } from '../core/util.js';

const MAX_RIDERS = 4;
const MAX_SWERVES = 16;
const SWERVE_DUR = 2.35;
const EPS_DT = 0.016;

const BONE_NAMES = [
  'pelvis', 'spine', 'chest', 'neck', 'head', 'hair_a', 'hair_b',
  'clavicle_L', 'upper_arm_L', 'forearm_L', 'hand_L', 'fingers_L',
  'clavicle_R', 'upper_arm_R', 'forearm_R', 'hand_R', 'fingers_R',
  'thigh_L', 'hem_L', 'shin_L', 'foot_L', 'toes_L',
  'thigh_R', 'hem_R', 'shin_R', 'foot_R', 'toes_R',
];

// Rider heights matching tools/blender/skimboarders.py (meters)
const RIDER_HEIGHTS = [1.83, 1.64, 1.78, 1.70];
const BOARD_LENGTHS = [1.36, 1.28, 1.34, 1.31];

// Module-scope scratch math objects (zero heap allocations in update!)
const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q0 = new THREE.Quaternion();
const _q1 = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e0 = new THREE.Euler(0, 0, 0, 'YXZ');
const _m0 = new THREE.Matrix4();
const _up = new THREE.Vector3(0, 1, 0);

const _kin0 = { x: 0, z: 0, bx: 0, bz: 0, phase: 'run', p: 0, cyc: 0, wipeout: false, boardOnWater: 0 };
const _kinM = { x: 0, z: 0, bx: 0, bz: 0, phase: 'run', p: 0, cyc: 0, wipeout: false, boardOnWater: 0 };
const _kinP = { x: 0, z: 0, bx: 0, bz: 0, phase: 'run', p: 0, cyc: 0, wipeout: false, boardOnWater: 0 };
const _kinP2 = { x: 0, z: 0, bx: 0, bz: 0, phase: 'run', p: 0, cyc: 0, wipeout: false, boardOnWater: 0 };
const _kinSp = { x: 0, z: 0, bx: 0, bz: 0, phase: 'run', p: 0, cyc: 0, wipeout: false, boardOnWater: 0 };

function fract(x) {
  return x - Math.floor(x);
}

function hash01(a, b, c) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function surfaceAt(x, z, t, scale) {
  const by = beachY(x, z);
  const wy = drawnSurface(x, z, t);
  // Clamp max planing depth so riders stay on shallow water film even if swash surges
  return wy > by ? Math.min(wy, by + 0.11 * scale) : by;
}

function buildWakeGeometry(isLow) {
  // Curved V-wake fan behind & under a hydroplaning skimboard (in real meters, scaled by this.scale)
  const segU = isLow ? 8 : 16;
  const segV = isLow ? 6 : 12;
  const g = new THREE.PlaneGeometry(1, 1, segU, segV);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i); // 0..1 left-to-right across wake width
    const v = uv.getY(i); // 0..1 from trailing wake (-Z) up to board nose (+Z)
    const back = 1.0 - v; // 0 at nose (+0.52m), 1 at wake tail (-1.65m)
    const z = 0.52 - back * 2.15;
    const halfSpread = 0.18 + back * 0.68;
    const x = (u - 0.5) * 2.0 * halfSpread;
    const edgeLift = Math.pow(Math.abs(u - 0.5) * 2.0, 2.0) * (0.014 + 0.018 * back);
    pos.setXYZ(i, x, 0.006 + edgeLift, z);
  }
  g.computeVertexNormals();
  return g;
}

function buildSprayGeometry(isLow) {
  // Velocity-aligned (+Y) directional water-spray plume; High uses 2 crossed curved sheets for full 3D volume
  const sheets = isLow ? [0.0] : [-0.58, 0.58];
  const segX = isLow ? 1 : 2;
  const segY = isLow ? 2 : 3;
  const posArr = [];
  const nrmArr = [];
  const uvArr = [];
  const idxArr = [];
  let vBase = 0;

  for (let s = 0; s < sheets.length; s++) {
    const yaw = sheets[s];
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    for (let iy = 0; iy <= segY; iy++) {
      const v = iy / segY; // 0 = rail jet origin, 1 = atomized mist tip
      const y = v * 0.34;
      const halfW = 0.032 + 0.095 * Math.pow(v, 0.72);
      const arcZ = -0.028 * v * v;
      for (let ix = 0; ix <= segX; ix++) {
        const u = ix / segX;
        const lx = (u - 0.5) * 2.0 * halfW;
        const lz = arcZ - 0.016 * Math.pow((u - 0.5) * 2.0, 2.0);
        const rx = lx * cy + lz * sy;
        const rz = -lx * sy + lz * cy;
        posArr.push(rx, y, rz);
        nrmArr.push(sy, 0.15, cy);
        uvArr.push(u, v);
      }
    }
    const row = segX + 1;
    for (let iy = 0; iy < segY; iy++) {
      for (let ix = 0; ix < segX; ix++) {
        const a = vBase + iy * row + ix;
        const b = a + 1;
        const c = a + row;
        const d = c + 1;
        idxArr.push(a, b, d, a, d, c);
      }
    }
    vBase += (segY + 1) * (segX + 1);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrmArr, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
  g.setIndex(idxArr);
  return g;
}

function makeWakeMaterial() {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: U.uTime,
      uDay: U.uDay,
      uWarm: U.uWarm,
      uMoonK: U.uMoonK,
      uSunColor: U.uSunColor,
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vFade;
      #include <fog_pars_vertex>
      void main() {
        vUv = uv;
        // Scale-independent wake intensity encoded in Y/X column ratio
        float refX = max(1e-4, length(vec3(instanceMatrix[0][0], instanceMatrix[0][1], instanceMatrix[0][2])));
        float lenY = length(vec3(instanceMatrix[1][0], instanceMatrix[1][1], instanceMatrix[1][2]));
        vFade = clamp(lenY / (refX * 0.10), 0.0, 1.0);
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uDay;
      uniform float uWarm;
      uniform float uMoonK;
      uniform vec3 uSunColor;
      varying vec2 vUv;
      varying float vFade;
      ${GLSL_NOISE}
      #include <fog_pars_fragment>
      void main() {
        float back = 1.0 - vUv.y;
        float lat = abs(vUv.x - 0.5) * 2.0;
        // Crisp Kelvin V-wake rail arms + bow pressure crescent + aerated wash streaks
        float armCenter = 0.22 + 0.64 * pow(back, 0.76);
        float vArm = exp(-pow((lat - armCenter) / (0.075 + 0.085 * back), 2.0));
        float streak = vnoise(vec2(vUv.x * 18.0, back * 15.0 - uTime * 10.5)) * 0.58
                     + vnoise(vec2(vUv.x * 38.0, back * 28.0 - uTime * 15.5)) * 0.42;
        float inner = step(lat, armCenter) * smoothstep(0.28, 0.76, streak) * 0.56 * (1.0 - 0.50 * back);
        float bow = exp(-pow((back - 0.04) / 0.11, 2.0)) * exp(-pow(lat / 0.40, 2.0)) * 0.85;
        float foam = (vArm * (0.62 + 0.68 * streak) + inner + bow)
                   * smoothstep(0.0, 0.045, back)
                   * (1.0 - smoothstep(0.58, 1.0, back));
        if (foam < 0.015) discard;
        vec3 dayFoam = mix(vec3(0.88, 0.94, 0.98), vec3(1.0, 0.86, 0.70), uWarm * 0.58);
        vec3 nightFoam = mix(vec3(0.18, 0.25, 0.35), vec3(0.58, 0.67, 0.80), uMoonK);
        vec3 col = mix(nightFoam, dayFoam, smoothstep(0.0, 0.62, uDay)) + uSunColor * 0.16 * uDay;
        gl_FragColor = vec4(col, clamp(foam * 0.88 * vFade, 0.0, 0.92));
        #include <fog_fragment>
      }
    `,
  });
  mat.onBeforeCompile = (sh) => {
    fogUniforms(sh);
    injectClip(sh);
  };
  return mat;
}

function makeSprayMaterial() {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: U.uTime,
      uDay: U.uDay,
      uWarm: U.uWarm,
      uMoonK: U.uMoonK,
      uSunColor: U.uSunColor,
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      #include <fog_pars_vertex>
      void main() {
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uDay;
      uniform float uWarm;
      uniform float uMoonK;
      uniform vec3 uSunColor;
      varying vec2 vUv;
      ${GLSL_NOISE}
      #include <fog_pars_fragment>
      void main() {
        float lat = abs(vUv.x - 0.5) * 2.0;
        float along = vUv.y;
        // Directional streaky sea-spray sheet fanning from dense water-jet root into atomized droplets
        float jet = vnoise(vec2(vUv.x * 11.0, along * 6.5 - uTime * 4.5)) * 0.58
                  + vnoise(vec2(vUv.x * 26.0, along * 15.0 - uTime * 7.5)) * 0.42;
        float edgeMask = smoothstep(1.0, 0.14 + 0.25 * along, lat);
        float tipMask = smoothstep(0.0, 0.10, along) * (1.0 - smoothstep(0.58, 1.0, along));
        float breakUp = smoothstep(0.16 + 0.24 * along, 0.68, jet + 0.28 * (1.0 - along));
        float a = edgeMask * tipMask * breakUp;
        if (a < 0.02) discard;
        vec3 dayC = mix(vec3(0.90, 0.96, 1.0), vec3(1.0, 0.85, 0.68), uWarm * 0.62);
        vec3 nightC = mix(vec3(0.20, 0.27, 0.38), vec3(0.62, 0.71, 0.84), uMoonK);
        vec3 col = mix(nightC, dayC, smoothstep(0.0, 0.58, uDay)) + uSunColor * 0.20 * uDay;
        gl_FragColor = vec4(col, clamp(a * 0.82, 0.0, 0.88));
        #include <fog_fragment>
      }
    `,
  });
  mat.onBeforeCompile = (sh) => {
    fogUniforms(sh);
    injectClip(sh);
  };
  return mat;
}

function makeContactDecalMaterial() {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uDay: U.uDay,
      uMoonK: U.uMoonK,
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uDay;
      uniform float uMoonK;
      varying vec2 vUv;
      void main() {
        float d = length((vUv - 0.5) * 2.0);
        float a = smoothstep(1.0, 0.12, d);
        if (a < 0.01) discard;
        float strength = mix(0.11 + 0.08 * uMoonK, 0.17, uDay);
        gl_FragColor = vec4(vec3(0.02, 0.03, 0.05), a * strength);
      }
    `,
  });
  mat.userData.decal = true;
  return mat;
}

function dressSkimMaterial(srcMat, isLow) {
  const mat = srcMat.clone();
  mat.vertexColors = false; // COLOR_0 stores (clothFlutter, hairFlutter, wetness, eyeCatch)
  patchMaterial(mat, {
    key: isLow ? 'skimboarders_lo' : 'skimboarders_hi',
    caustics: 0.08,
    rim: 0.14,
    vertexHead: /* glsl */ `
      attribute vec4 color;
      varying vec4 vMask;
    `,
    vertexTransform: isLow
      ? 'vMask = color;'
      : /* glsl */ `
        vMask = color;
        if (color.r > 0.02) {
          float cf = sin(uTime * 11.5 + position.y * 24.0 + position.x * 19.0)
                   * cos(uTime * 7.3 - position.z * 21.0);
          transformed += objectNormal * (cf * 0.0045 * color.r);
        }
        if (color.g > 0.02) {
          float hf = sin(uTime * 9.2 + position.y * 28.0 + position.x * 14.0);
          transformed.x += hf * 0.006 * color.g;
          transformed.z -= abs(hf) * 0.004 * color.g;
        }
      `,
    fragHead: /* glsl */ `
      varying vec4 vMask;
    `,
    fragDiffuse: /* glsl */ `
      // Subtle damp sheen darkening on wet lower calves, ankles, feet, and boardshorts cuff
      diffuseColor.rgb *= 1.0 - 0.11 * smoothstep(0.35, 0.95, vMask.b) * (1.0 - step(0.5, vMask.a));
    `,
    fragRoughness: /* glsl */ `
      roughnessFactor = mix(roughnessFactor, 0.14, smoothstep(0.35, 0.95, vMask.b) * 0.82);
      roughnessFactor = mix(roughnessFactor, 0.06, step(0.5, vMask.a));
    `,
    fragEmissive: /* glsl */ `
      if (vMask.a > 0.5) {
        vec3 nE = normalize(vWNrm);
        vec3 vE = normalize(cameraPosition - vWPos);
        vec3 rE = reflect(-vE, nE);
        vec3 keyDir = normalize(uSunDir + vec3(0.0, 0.45, 0.0));
        float spark = smoothstep(0.94, 0.99, max(dot(rE, keyDir), 0.0))
                    + 0.35 * smoothstep(0.92, 0.985, max(dot(rE, normalize(vec3(0.25, 0.85, 0.35))), 0.0));
        totalEmissiveRadiance += (uSunColor * 0.35 + vec3(0.34, 0.38, 0.44)) * spark * (0.35 + 0.65 * max(uDay, uMoonK));
      }
    `,
  });
  return mat;
}

export class Skimboarders {
  constructor(scene, opts = {}) {
    this.scene = scene || null;
    this.scale = opts.scale ?? 6.8;
    this.object = new THREE.Group();
    this.object.name = 'skimboarders';
    this.object.visible = false;
    if (this.scene) this.scene.add(this.object);

    this.state = Array.from({ length: MAX_RIDERS }, () => ({
      active: false,
      phase: 'run',
      pos: new THREE.Vector3(),
      dir: new THREE.Vector3(1, 0, 0),
      speed: 0,
      hitRadius: 0,
    }));

    this._loaded = false;
    this._tierLow = null;
    this._started = false;
    this._lastTime = 0;
    this._count = 0;
    this._seed = 1;
    this._t0 = 0;
    this._originX = 0;
    this._originZ = 4;
    this._alongX = 1;
    this._alongZ = 0;
    this._seaX = 0;
    this._seaZ = -1;

    this._actors = [];
    this._ownedGeos = [];
    this._ownedMats = [];
    this._wakeMesh = null;
    this._sprayMesh = null;
    this._decalMesh = null;
    this._sprayPerRider = 0;

    this._slots = Array.from({ length: MAX_RIDERS }, (_, i) => ({
      index: i,
      modelIdx: i,
      stance: i % 2 === 0 ? 1 : -1,
      carrySide: i % 2 === 0 ? -1 : 1, // -1 = right arm (.R), +1 = left arm (.L)
      cycleDur: 18.0,
      timeOffset: 0,
      homeAlongM: 0,
      homeSeaM: 0,
      runSpeedM: 4.55,
      glideDistM: 8.4,
      carveRadM: 2.35,
      seedMix: i,
      swerves: Array.from({ length: MAX_SWERVES }, () => ({ used: false, t: 0, side: 1, amount: 1 })),
      swervePtr: 0,
    }));
  }

  async load(tier = 'high') {
    const tid = typeof tier === 'string' ? tier : (tier?.id || 'high');
    const isLow = tid === 'low';
    if (this._loaded && this._tierLow === isLow) return this;

    this._clearVisuals();
    const gltf = await Assets.model('skimboarders');

    let srcMat = null;
    gltf.scene.traverse((o) => {
      if (!srcMat && o.isMesh && o.material) srcMat = o.material;
    });
    const sharedMat = dressSkimMaterial(srcMat || new THREE.MeshStandardMaterial({ color: 0xcccccc }), isLow);
    this._ownedMats.push(sharedMat);

    const lodSuffix = isLow ? 'lo' : 'hi';
    const dropSuffix = isLow ? 'hi' : 'lo';

    for (let i = 0; i < MAX_RIDERS; i++) {
      const rigSrc = gltf.scene.getObjectByName(`rig_${i}`);
      const boardSrc = gltf.scene.getObjectByName(`board_${i}_${lodSuffix}`);
      if (!rigSrc || !boardSrc) {
        throw new Error(`skimboarders.glb missing rig_${i} or board_${i}_${lodSuffix}`);
      }

      const rig = SkeletonUtils.clone(rigSrc);
      const dropMesh = rig.getObjectByName(`rider_${i}_${dropSuffix}`);
      if (dropMesh && dropMesh.parent) dropMesh.parent.remove(dropMesh);

      rig.position.set(0, 0, 0);
      rig.rotation.set(0, 0, 0);
      rig.scale.setScalar(1);
      rig.updateMatrixWorld(true);

      const rigInvW = _m0.copy(rig.matrixWorld).invert();
      const rigInvQ = _q0.setFromRotationMatrix(rigInvW).clone();

      rig.traverse((o) => {
        if (o.isMesh) {
          o.material = sharedMat;
          o.frustumCulled = false;
          o.castShadow = !isLow;
          o.receiveShadow = true;
          o.userData.shadowDone = true;
        }
      });

      const boneMap = {};
      rig.traverse((o) => {
        if (o.isBone) {
          const base = o.name.replace(/_[1-9]\d*$/, '');
          boneMap[base] = o;
          boneMap[o.name] = o;
        }
      });

      const bones = {};
      for (const bn of BONE_NAMES) {
        const b = boneMap[bn] || boneMap[`${bn}_${i}`];
        if (!b) continue;
        const wq = new THREE.Quaternion();
        b.getWorldQuaternion(wq);
        const modelRest = rigInvQ.clone().multiply(wq).normalize();
        let invParentRest = new THREE.Quaternion();
        if (b.parent && b.parent.isBone) {
          const pwq = new THREE.Quaternion();
          b.parent.getWorldQuaternion(pwq);
          invParentRest = rigInvQ.clone().multiply(pwq).normalize().invert();
        }
        bones[bn] = {
          bone: b,
          restPos: b.position.clone(),
          restQuat: b.quaternion.clone(),
          modelRest,
          invParentRest,
          invModelRest: modelRest.clone().invert(),
        };
      }

      const board = boardSrc.clone();
      board.material = sharedMat;
      board.frustumCulled = false;
      board.castShadow = !isLow;
      board.receiveShadow = true;
      board.userData.shadowDone = true;

      rig.visible = false;
      board.visible = false;
      this.object.add(rig, board);
      this._actors.push({ rig, board, bones, heightM: RIDER_HEIGHTS[i], boardLenM: BOARD_LENGTHS[i] });
    }

    // Instanced hydroplaning V-wake ribbons (1 per rider)
    const wakeGeo = buildWakeGeometry(isLow);
    const wakeMat = makeWakeMaterial();
    this._wakeMesh = new THREE.InstancedMesh(wakeGeo, wakeMat, MAX_RIDERS);
    this._wakeMesh.frustumCulled = false;
    this._wakeMesh.renderOrder = 6;
    this.object.add(this._wakeMesh);
    this._ownedGeos.push(wakeGeo);
    this._ownedMats.push(wakeMat);

    // Instanced closed-form ballistic rail spray, carve rooster-tail & fall splash sheets
    this._sprayPerRider = isLow ? 8 : 24;
    const totalSpray = MAX_RIDERS * this._sprayPerRider;
    const sprayGeo = buildSprayGeometry(isLow);
    const sprayMat = makeSprayMaterial();
    this._sprayMesh = new THREE.InstancedMesh(sprayGeo, sprayMat, totalSpray);
    this._sprayMesh.frustumCulled = false;
    this._sprayMesh.renderOrder = 7;
    this.object.add(this._sprayMesh);
    this._ownedGeos.push(sprayGeo);
    this._ownedMats.push(sprayMat);

    // Soft ground contact decals (4 riders + 4 boards = 8)
    const decalGeo = new THREE.PlaneGeometry(1, 1);
    decalGeo.rotateX(-Math.PI / 2);
    const decalMat = makeContactDecalMaterial();
    this._decalMesh = new THREE.InstancedMesh(decalGeo, decalMat, MAX_RIDERS * 2);
    this._decalMesh.frustumCulled = false;
    this._decalMesh.renderOrder = 4;
    this.object.add(this._decalMesh);
    this._ownedGeos.push(decalGeo);
    this._ownedMats.push(decalMat);

    // Zero all instance matrices initially
    _m0.makeScale(0, 0, 0);
    for (let i = 0; i < MAX_RIDERS; i++) this._wakeMesh.setMatrixAt(i, _m0);
    for (let i = 0; i < totalSpray; i++) this._sprayMesh.setMatrixAt(i, _m0);
    for (let i = 0; i < MAX_RIDERS * 2; i++) this._decalMesh.setMatrixAt(i, _m0);
    this._wakeMesh.instanceMatrix.needsUpdate = true;
    this._sprayMesh.instanceMatrix.needsUpdate = true;
    this._decalMesh.instanceMatrix.needsUpdate = true;

    this._loaded = true;
    this._tierLow = isLow;

    if (this._started) {
      this.object.visible = true;
      this.update(0, this._lastTime, null);
    }
    return this;
  }

  start({ seed = 1, t0 = 0, x = 0, z = 4, dir = 1, count = 4 } = {}) {
    this._seed = seed | 0;
    this._t0 = Number(t0) || 0;
    this._lastTime = this._t0;
    this._originX = Number(x) || 0;
    this._originZ = Number(z) || 0;
    this._count = clamp(Math.round(count ?? 4), 1, MAX_RIDERS);

    // Parse dir: +1 / -1 along beach X, radian yaw angle (Three.js +Z=0, +X=pi/2), or {x, z} vector
    let dx = 1;
    let dz = 0;
    if (dir && typeof dir === 'object') {
      dx = Number(dir.x) || 0;
      dz = Number(dir.z) || 0;
      const len = Math.hypot(dx, dz);
      if (len > 1e-6) {
        dx /= len;
        dz /= len;
      } else {
        dx = 1;
        dz = 0;
      }
    } else if (dir === 1 || dir === -1) {
      dx = dir;
      dz = 0;
    } else if (typeof dir === 'number' && Number.isFinite(dir)) {
      dx = Math.sin(dir);
      dz = Math.cos(dir);
    }
    this._alongX = dx;
    this._alongZ = dz;

    // Perpendicular vector pointing seaward (-Z on the beach)
    let sx = dz;
    let sz = -dx;
    if (sz > 0) {
      sx = -sx;
      sz = -sz;
    }
    this._seaX = sx;
    this._seaZ = sz;

    const rnd = mulberry32(this._seed ^ 0x5f3759df);
    // Deterministic permutation of the 4 distinct individuals
    const perm = [0, 1, 2, 3];
    for (let i = 3; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const tmp = perm[i];
      perm[i] = perm[j];
      perm[j] = tmp;
    }

    // Stagger riders symmetrically around (x, z) so all 4 share the break on-screen without crowding
    const spanM = 5.8;
    for (let i = 0; i < MAX_RIDERS; i++) {
      const slot = this._slots[i];
      for (let k = 0; k < MAX_SWERVES; k++) slot.swerves[k].used = false;
      slot.swervePtr = 0;

      const mIdx = perm[i];
      slot.modelIdx = mIdx;
      slot.stance = mIdx % 2 === 0 ? 1 : -1;
      slot.carrySide = mIdx % 2 === 0 ? -1 : 1;
      slot.cycleDur = 12.8 + rnd() * 1.4;
      slot.timeOffset = ((i / this._count) + (rnd() - 0.5) * 0.05 + 1.0) * slot.cycleDur;
      const centered = this._count > 1 ? (i / (this._count - 1) - 0.5) : 0;
      slot.homeAlongM = centered * spanM - 4.7 + (rnd() - 0.5) * 0.35;
      slot.homeSeaM = -0.44 + (rnd() - 0.5) * 0.14;
      slot.runSpeedM = 4.15 + rnd() * 0.32;
      slot.glideDistM = 3.85 + rnd() * 0.55;
      slot.carveRadM = 0.56 + rnd() * 0.12;
      slot.seedMix = ((this._seed * 13 + i * 7 + mIdx * 3) & 0xffff);

      const st = this.state[i];
      st.active = i < this._count;
      st.phase = 'run';
      st.speed = 0;
      st.hitRadius = 0.44 * this.scale;
    }

    this._started = true;
    this.object.visible = true;
    if (this._loaded) {
      this.update(0, this._t0, null);
    }
    return this;
  }

  swerve(i, { t, side = 1, amount = 1 } = {}) {
    const idx = i | 0;
    if (idx < 0 || idx >= MAX_RIDERS) return;
    const slot = this._slots[idx];
    const ts = Number.isFinite(t) ? t : this._lastTime;
    const sgn = side < 0 ? -1 : 1;
    const amt = clamp(Number(amount) || 0, 0, 3);
    if (amt <= 0) return;

    // Idempotent overwrite if an identical timestamp already arrived over co-op network
    for (let k = 0; k < MAX_SWERVES; k++) {
      const sw = slot.swerves[k];
      if (sw.used && Math.abs(sw.t - ts) < 1e-4) {
        sw.side = sgn;
        sw.amount = amt;
        return;
      }
    }
    const dst = slot.swerves[slot.swervePtr];
    dst.used = true;
    dst.t = ts;
    dst.side = sgn;
    dst.amount = amt;
    slot.swervePtr = (slot.swervePtr + 1) % MAX_SWERVES;
  }

  stop() {
    this._started = false;
    this.object.visible = false;
    for (let i = 0; i < MAX_RIDERS; i++) {
      this.state[i].active = false;
      this.state[i].speed = 0;
    }
  }

  // Closed-form per-cycle shoreline waterline Z timed to the live swashFront at each rider's board-drop moment
  _cycleWaterlineZ(slot, cyc) {
    const S = this.scale;
    const jit = (hash01(this._seed, slot.index, cyc) - 0.5) * 0.55;
    const uDropApprox = slot.homeAlongM + jit + slot.runSpeedM * 1.48 * 0.70 + slot.runSpeedM * 0.24;
    const wxDrop = this._originX + this._alongX * (uDropApprox * S);
    const tDrop = this._t0 - slot.timeOffset + cyc * slot.cycleDur + 1.72;
    const swF = swashFront(wxDrop, tDrop).f;
    return clamp(lerp(this._originZ, swF, 0.74), 0.1, 4.4);
  }

  // Closed-form evaluation of rider slot's world XZ position, phase, progress, and board XZ at exact clock `t`
  _evalKinematics(slot, t, out) {
    const S = this.scale;
    const tau = (t - this._t0) + slot.timeOffset;
    const T = slot.cycleDur;
    const cyc = Math.floor(tau / T);
    const tc = tau - cyc * T;

    // Deterministic ~27.3% wipeout schedule (3/11 of cycles, evenly distributed across riders & cycles)
    const hMod = (((cyc * 4 + slot.index + slot.seedMix) % 11) + 11) % 11;
    const wipeout = hMod < 3;

    // Per-cycle subtle seeded variation (pure function of cyc)
    const jitterAlong = (hash01(this._seed, slot.index, cyc) - 0.5) * 0.55;
    const vRun = slot.runSpeedM * (0.96 + 0.08 * hash01(this._seed + 19, slot.index, cyc));

    // Phase durations (seconds)
    const dRun = 1.48;
    const dDrop = 0.48;
    const dGlide = wipeout ? 1.65 : 1.92;
    const dCarve = wipeout ? 0.88 : 1.68;
    const dFall = wipeout ? 2.90 : 0.0;
    const tDrop0 = dRun;
    const tGlide0 = tDrop0 + dDrop;
    const tCarve0 = tGlide0 + dGlide;
    const tAfterCarve = tCarve0 + dCarve;
    const tWalk0 = tAfterCarve + dFall;
    const dWalk = Math.max(4.0, T - tWalk0);

    // Distances in real meters along corridor (`uM`) and seaward (`wM`, + into water sheet, - up damp sand)
    const u0 = slot.homeAlongM + jitterAlong;
    const wHome = slot.homeSeaM;   // ~ -0.44 m (damp firm upper swash sand)
    const wDrop0 = 0.12;           // +0.12 m (thin mirror water edge)
    const wDrop1 = 0.34;           // +0.34 m (planing film)
    const wGlideEnd = 1.06;        // +1.06 m (glassy ankle-deep turquoise shallows!)
    const alpha0 = 0.15;           // entry seaward angle into wrap carve (C1 tangent match with glide!)

    const distRun = vRun * dRun * 0.70;
    const distDrop = vRun * 1.01 * dDrop;
    const distGlide = slot.glideDistM;
    const uDropStart = u0 + distRun;
    const uGlideStart = uDropStart + distDrop;
    const uCarveStart = uGlideStart + distGlide;
    const R = slot.carveRadM;

    let uM = u0;
    let wM = wHome;
    let buM = u0;
    let bwM = wHome;
    let phase = 'run';
    let p = 0;
    let boardOnWater = 0;

    // Shorebreak wrap carve: glides seaward to wGlideEnd (+1.06m) then hooks shoreward back to waterline (~0.0m)!
    const maxTurnAngle = wipeout ? 1.16 : 2.64;
    const endAng = maxTurnAngle - alpha0;
    const endCarveU = uCarveStart + R * (Math.sin(alpha0) + Math.sin(endAng));
    const endCarveW = wGlideEnd - R * (Math.cos(alpha0) - Math.cos(endAng));

    // Wipeout slide stays in shallow ankle-deep surf wash (w ~ +0.20..+0.55 m), never up on dry sand!
    const tanEndU = Math.cos(endAng);
    const tanEndW = -Math.sin(endAng);
    const fallSlideU = 0.58 * tanEndU;
    const fallSlideW = 0.42 * tanEndW;
    const boardSlipU = 1.05 * tanEndU;
    const boardSlipW = 0.62 * tanEndW;

    const walkStartU = wipeout ? (endCarveU + boardSlipU) : endCarveU;
    const walkStartW = wipeout ? (endCarveW + boardSlipW) : endCarveW;

    const zLineCur = this._cycleWaterlineZ(slot, cyc);
    let swAnchorZ = zLineCur;

    if (tc < tDrop0) {
      phase = 'run';
      p = tc / dRun;
      const sAcc = 0.30 * p + 0.70 * (p * p * (2.0 - 0.57 * p)) / 1.43;
      uM = u0 + distRun * clamp(sAcc, 0, 1);
      wM = lerp(wHome, wDrop0, smoothstep(0.05, 0.98, p));
      buM = uM;
      bwM = wM;
      boardOnWater = 0;
    } else if (tc < tGlide0) {
      phase = 'drop';
      p = (tc - tDrop0) / dDrop;
      uM = uDropStart + distDrop * p;
      wM = lerp(wDrop0, wDrop1, p);
      // Board tossed flat ahead onto water film during first half, rider mounts on 1-2 step
      const leadM = Math.sin(p * Math.PI) * 0.36;
      buM = uM + leadM;
      bwM = wM + leadM * 0.12;
      boardOnWater = smoothstep(0.16, 0.46, p);
    } else if (tc < tCarve0) {
      phase = 'glide';
      p = (tc - tGlide0) / dGlide;
      const sGlide = p * (1.12 - 0.12 * p);
      uM = uGlideStart + distGlide * sGlide;
      wM = lerp(wDrop1, wGlideEnd, p * (1.08 - 0.08 * p));
      buM = uM;
      bwM = wM;
      boardOnWater = 1;
    } else if (tc < tAfterCarve) {
      phase = 'carve';
      p = (tc - tCarve0) / dCarve;
      const sTurn = wipeout ? p : (p * (1.26 - 0.26 * p));
      const ang = maxTurnAngle * clamp(sTurn, 0, 1);
      uM = uCarveStart + R * (Math.sin(alpha0) + Math.sin(ang - alpha0));
      wM = wGlideEnd - R * (Math.cos(alpha0) - Math.cos(ang - alpha0));
      buM = uM;
      bwM = wM;
      boardOnWater = wipeout ? 1 : (1.0 - smoothstep(0.86, 0.99, p));
    } else if (wipeout && tc < tWalk0) {
      phase = 'fall';
      p = (tc - tAfterCarve) / dFall;
      const slideK = 1.0 - Math.pow(1.0 - clamp(p / 0.42, 0, 1), 2.3);
      const bSlideK = 1.0 - Math.pow(1.0 - clamp(p / 0.50, 0, 1), 2.5);
      const fallU = endCarveU + fallSlideU * slideK;
      const fallW = endCarveW + fallSlideW * slideK;
      buM = endCarveU + boardSlipU * bSlideK;
      bwM = endCarveW + boardSlipW * bSlideK;
      const retrieveK = smoothstep(0.74, 0.96, p);
      uM = lerp(fallU, buM, retrieveK);
      wM = lerp(fallW, bwM, retrieveK);
      boardOnWater = 1.0 - smoothstep(0.85, 0.97, p);
    } else {
      phase = 'walk';
      p = clamp((tc - tWalk0) / dWalk, 0, 1);
      const nextJitter = (hash01(this._seed, slot.index, cyc + 1) - 0.5) * 0.55;
      const nextU0 = slot.homeAlongM + nextJitter;
      const zLineNext = this._cycleWaterlineZ(slot, cyc + 1);
      swAnchorZ = lerp(zLineCur, zLineNext, smoothstep(0.08, 0.92, p));

      const walkEase = smoothstep(0.0, 0.05, p) * lerp(p, smoothstep(0.0, 1.0, p), 0.20);
      const turnHook = Math.sin(smoothstep(0.88, 1.0, p) * Math.PI) * 0.26;
      uM = lerp(walkStartU, nextU0, walkEase) - turnHook;
      const midDryBow = Math.sin(p * Math.PI) * 0.36;
      wM = lerp(walkStartW, wHome, smoothstep(0.0, 0.92, p)) - midDryBow;
      buM = uM;
      bwM = wM;
      boardOnWater = 0;
    }

    // Add deterministic closed-form swerve deflections (zero permanent drift!)
    let swerveCrossM = 0;
    for (let k = 0; k < MAX_SWERVES; k++) {
      const sw = slot.swerves[k];
      if (!sw.used) continue;
      const dtSw = t - sw.t;
      if (dtSw > 0 && dtSw < SWERVE_DUR) {
        const uSw = dtSw / SWERVE_DUR;
        const bell = Math.pow(Math.sin(Math.PI * Math.pow(uSw, 0.68)), 2.0);
        swerveCrossM += sw.side * sw.amount * 0.72 * bell;
      }
    }
    wM += swerveCrossM;
    bwM += swerveCrossM;

    const baseWx = this._originX + this._alongX * (uM * S);
    const baseWz = this._originZ + this._alongZ * (uM * S);
    const shoreShift = (swAnchorZ - this._originZ) * Math.abs(this._seaZ);

    out.x = baseWx + this._seaX * (wM * S);
    out.z = baseWz + shoreShift + this._seaZ * (wM * S);
    out.bx = this._originX + this._alongX * (buM * S) + this._seaX * (bwM * S);
    out.bz = this._originZ + this._alongZ * (buM * S) + shoreShift + this._seaZ * (bwM * S);
    out.phase = phase;
    out.p = p;
    out.cyc = cyc;
    out.wipeout = wipeout;
    out.boardOnWater = boardOnWater;
    return out;
  }

  _setBoneDelta(bones, name, rx, ry, rz) {
    const b = bones[name];
    if (!b) return;
    _e0.set(rx, ry, rz, 'YXZ');
    _q1.setFromEuler(_e0);
    b.bone.quaternion.copy(b.invParentRest).multiply(_q1).multiply(b.modelRest);
  }

  _resetBones(bones) {
    for (const bn of BONE_NAMES) {
      const b = bones[bn];
      if (!b) continue;
      b.bone.quaternion.copy(b.restQuat);
      b.bone.position.copy(b.restPos);
    }
  }

  _poseActor(actor, slot, kin, time, yaw, speedM, bankRoll, swerveBank) {
    const S = this.scale;
    const { rig, board, bones } = actor;
    const phase = kin.phase;
    const p = kin.p;
    const st = slot.stance;       // +1 regular, -1 goofy
    const cs = slot.carrySide;    // -1 right arm (.R), +1 left arm (.L)
    const H = actor.heightM;

    this._resetBones(bones);

    const groundY = beachY(kin.x, kin.z);
    const surfY = surfaceAt(kin.x, kin.z, time, S);
    const bSurfY = surfaceAt(kin.bx, kin.bz, time, S);

    // Terrain slope pitch along heading
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    const eSlope = 0.28 * S;
    const hAhead = beachY(kin.x + sinY * eSlope, kin.z + cosY * eSlope);
    const hBehind = beachY(kin.x - sinY * eSlope, kin.z - cosY * eSlope);
    const slopePitch = clamp(Math.atan2(hAhead - hBehind, 2.0 * eSlope), -0.25, 0.25);

    rig.scale.setScalar(S);
    board.scale.setScalar(S);

    let pelvisDropM = 0;
    let pelvisLatM = 0;
    let pelvisFwdM = 0;
    let rigY = groundY;
    let rigYaw = yaw;
    let rigRoll = 0;

    let boardCarried = false;
    let bLocX = 0, bLocY = 0, bLocZ = 0;
    let bRotX = 0, bRotY = 0, bRotZ = 0;

    if (phase === 'run') {
      // Sprinting diagonally into the wet wash carrying board with BOTH hands (back hand on tail, front hand on rail)
      const strideHz = clamp(speedM / 2.24, 1.15, 2.25);
      const cycAng = time * strideHz * TAU + slot.index * 1.7;
      const sn = Math.sin(cycAng);
      const csA = Math.cos(cycAng);
      // Flight apex occurs at |sin(cycAng)| = 1; mid-stance ground contact occurs at sn = 0!
      const bobM = Math.abs(sn) * 0.036 * clamp(speedM / 4.0, 0.35, 1.05);
      rigY = surfY * 0.30 + groundY * 0.70 + bobM * S;
      pelvisDropM = -0.022 * H;

      const fwdLean = 0.24 + 0.08 * clamp(speedM / 4.5, 0, 1);
      this._setBoneDelta(bones, 'pelvis', fwdLean * 0.45, -0.14 * cs + sn * 0.07, swerveBank * 0.35);
      this._setBoneDelta(bones, 'spine', fwdLean * 0.35, -0.08 * cs - sn * 0.08, 0);
      this._setBoneDelta(bones, 'chest', fwdLean * 0.28, -0.06 * cs - sn * 0.10, 0);
      this._setBoneDelta(bones, 'neck', -fwdLean * 0.35, 0.10 * cs, 0);
      this._setBoneDelta(bones, 'head', -fwdLean * 0.48, 0.18 * cs, -swerveBank * 0.2);

      const hairBounce = Math.sin(cycAng * 2.0 - 0.6) * 0.16;
      this._setBoneDelta(bones, 'hair_a', -0.34 + hairBounce, 0, -sn * 0.08);
      this._setBoneDelta(bones, 'hair_b', -0.28 + hairBounce * 1.1, 0, -sn * 0.12);

      const swingL = sn;
      const swingR = -sn;
      const liftL = Math.max(0, csA);
      const liftR = Math.max(0, -csA);
      this._setBoneDelta(bones, 'thigh_L', -0.80 * swingL - 0.20 * liftL, 0, 0.03);
      this._setBoneDelta(bones, 'shin_L', 0.20 + 0.92 * liftL + 0.32 * Math.max(0, -swingL), 0, 0);
      this._setBoneDelta(bones, 'foot_L', 0.24 * swingL - 0.20 * liftL, 0, 0);
      this._setBoneDelta(bones, 'toes_L', -0.34 * Math.max(0, -swingL), 0, 0);
      this._setBoneDelta(bones, 'hem_L', 0.20 * swingL, 0, 0.06 + 0.05 * liftL);

      this._setBoneDelta(bones, 'thigh_R', -0.80 * swingR - 0.20 * liftR, 0, -0.03);
      this._setBoneDelta(bones, 'shin_R', 0.20 + 0.92 * liftR + 0.32 * Math.max(0, -swingR), 0, 0);
      this._setBoneDelta(bones, 'foot_R', 0.24 * swingR - 0.20 * liftR, 0, 0);
      this._setBoneDelta(bones, 'toes_R', -0.34 * Math.max(0, -swingR), 0, 0);
      this._setBoneDelta(bones, 'hem_R', 0.20 * swingR, 0, -0.06 - 0.05 * liftR);

      const backSide = cs < 0 ? 'R' : 'L';
      const frontSide = cs < 0 ? 'L' : 'R';
      const bs = cs < 0 ? -1 : 1;
      const fs = -bs;
      this._setBoneDelta(bones, `clavicle_${backSide}`, 0.06, 0, bs * 0.04);
      this._setBoneDelta(bones, `upper_arm_${backSide}`, 0.30, 0, bs * 0.18);
      this._setBoneDelta(bones, `forearm_${backSide}`, -0.76, -bs * 0.24, -bs * 0.22);
      this._setBoneDelta(bones, `hand_${backSide}`, -0.15, 0, -bs * 0.25);
      this._setBoneDelta(bones, `fingers_${backSide}`, 0, 0, -bs * 0.85);

      this._setBoneDelta(bones, `clavicle_${frontSide}`, -0.14, fs * 0.08, -fs * 0.08);
      this._setBoneDelta(bones, `upper_arm_${frontSide}`, -0.66, fs * 0.30, -fs * 0.42);
      this._setBoneDelta(bones, `forearm_${frontSide}`, -0.62, fs * 0.24, -fs * 0.34);
      this._setBoneDelta(bones, `hand_${frontSide}`, -0.12, 0, -fs * 0.18);
      this._setBoneDelta(bones, `fingers_${frontSide}`, 0, 0, -fs * 0.82);

      boardCarried = true;
      bLocX = cs * 0.22 * H;
      bLocY = 0.48 * H + sn * 0.014;
      bLocZ = 0.15 * H;
      bRotX = -0.16;
      bRotY = -cs * 0.12;
      bRotZ = -cs * 0.98;
    } else if (phase === 'drop') {
      const throwK = smoothstep(0.0, 0.46, p);
      const mountK = smoothstep(0.42, 1.0, p);
      const strideAng = p * Math.PI * 2.0;
      const hop = Math.sin(mountK * Math.PI) * 0.048 * H;
      const deckY = bSurfY + 0.022 * S;
      rigY = lerp(surfY, deckY, mountK) + hop * S;
      pelvisDropM = lerp(-0.022, -0.048, mountK) * H;

      const surfYaw = st * 1.16 * mountK;
      this._setBoneDelta(bones, 'pelvis', lerp(0.24, 0.12, mountK), surfYaw, 0);
      this._setBoneDelta(bones, 'spine', 0.20, -0.14 * st * mountK, 0);
      this._setBoneDelta(bones, 'chest', 0.16, -0.20 * st * mountK, 0);
      this._setBoneDelta(bones, 'head', -0.30, -0.68 * st * mountK, 0);
      this._setBoneDelta(bones, 'hair_a', -0.36, 0, 0.20 * st * mountK);
      this._setBoneDelta(bones, 'hair_b', -0.30, 0, 0.22 * st * mountK);

      const sL = Math.sin(strideAng);
      this._setBoneDelta(bones, 'thigh_L', lerp(-0.60 * sL, -0.62, mountK), 0, lerp(0.04, 0.22, mountK));
      this._setBoneDelta(bones, 'shin_L', lerp(0.62, 0.74, mountK), 0, 0);
      this._setBoneDelta(bones, 'foot_L', lerp(0.10, -0.12, mountK), 0, 0);
      this._setBoneDelta(bones, 'thigh_R', lerp(0.54 * sL, -0.58, mountK), 0, lerp(-0.04, -0.22, mountK));
      this._setBoneDelta(bones, 'shin_R', lerp(0.54, 0.70, mountK), 0, 0);
      this._setBoneDelta(bones, 'foot_R', lerp(0.12, -0.12, mountK), 0, 0);

      const uaLx = lerp(-0.74, -0.36, mountK);
      const uaLz = lerp(-0.14, 0.68, mountK);
      const uaRx = lerp(-0.52, 0.24, mountK);
      const uaRz = lerp(0.14, -0.64, mountK);
      this._setBoneDelta(bones, 'clavicle_L', uaLx * 0.20, 0, Math.max(0, uaLz) * 0.22);
      this._setBoneDelta(bones, 'upper_arm_L', uaLx, 0, uaLz);
      this._setBoneDelta(bones, 'forearm_L', lerp(-0.35, -0.40, mountK), 0, 0.12);
      this._setBoneDelta(bones, 'clavicle_R', uaRx * 0.20, 0, Math.min(0, uaRz) * 0.22);
      this._setBoneDelta(bones, 'upper_arm_R', uaRx, 0, uaRz);
      this._setBoneDelta(bones, 'forearm_R', lerp(-0.42, -0.36, mountK), 0, -0.12);

      const handWorldPos = _v1.set(cs * 0.16 * H, 0.36 * H * (1.0 - throwK), (0.22 + 0.14 * throwK) * H).multiplyScalar(S);
      handWorldPos.applyAxisAngle(_up, yaw);
      const bxW = lerp(kin.x + handWorldPos.x, kin.bx, throwK);
      const bzW = lerp(kin.z + handWorldPos.z, kin.bz, throwK);
      const byW = lerp(rigY + 0.34 * H * S * (1.0 - throwK), bSurfY + 0.004 * S, throwK);
      board.position.set(bxW, byW, bzW);
      _e0.set(lerp(-0.22, slopePitch - 0.015, throwK), yaw, lerp(-cs * 0.85, 0, throwK), 'YXZ');
      board.quaternion.setFromEuler(_e0);
    } else if (phase === 'glide' || phase === 'carve') {
      const isCarve = phase === 'carve';
      const carveK = isCarve ? Math.sin(clamp(p * 1.10, 0, 1) * Math.PI) : 0;
      const dismountK = (isCarve && !kin.wipeout) ? smoothstep(0.84, 1.0, p) : 0;
      const totalBank = clamp(bankRoll * 1.32 + swerveBank * 0.85, -0.52, 0.52) * (1.0 - dismountK);

      const boardY = bSurfY + 0.004 * S;
      const deckOffset = 0.021 * S;
      rigY = lerp(boardY + deckOffset, groundY, dismountK);
      // Pivot body lean from the board deck so bare feet stay centered on stringer & rear EVA traction pad!
      rigRoll = totalBank * 0.46;

      const balanceBob = Math.sin(time * 5.2 + slot.index * 2.1) * 0.020;
      const kneeBendL = lerp(0.74 + 0.16 * carveK + balanceBob, 0.20, dismountK);
      const kneeBendR = lerp(0.70 + 0.15 * carveK - balanceBob, 0.20, dismountK);
      const abAngle = lerp(0.22, 0.04, dismountK);
      const avgShin = 0.5 * (kneeBendL + kneeBendR);
      const avgThigh = avgShin * 0.82 - 0.08;
      // Exact trigonometric leg shortening keeps bare soles planted flush on the skimboard deck!
      const vertLegFrac = (0.244 * Math.cos(avgThigh) + 0.230 * Math.cos(avgShin - avgThigh)) * Math.cos(abAngle) + 0.046;
      pelvisDropM = (vertLegFrac - 0.520) * H;
      pelvisLatM = -totalBank * 0.032 * H;

      const surfYaw = st * (1.16 - 0.06 * carveK) * (1.0 - dismountK);

      this._setBoneDelta(bones, 'pelvis', 0.12 + 0.04 * carveK, surfYaw, totalBank * 0.24);
      this._setBoneDelta(bones, 'spine', 0.16 + 0.05 * carveK, -0.18 * st * (1.0 - dismountK), totalBank * 0.20);
      this._setBoneDelta(bones, 'chest', 0.14 + 0.04 * carveK, -0.24 * st * (1.0 - dismountK), totalBank * 0.14);
      this._setBoneDelta(bones, 'neck', -0.12, -0.22 * st * (1.0 - dismountK), -totalBank * 0.22);
      this._setBoneDelta(bones, 'head', -0.22, -0.52 * st * (1.0 - dismountK), -totalBank * 0.34);

      this._setBoneDelta(bones, 'hair_a', -0.34 - 0.12 * carveK, -0.15 * st, 0.28 * st - totalBank * 0.50);
      this._setBoneDelta(bones, 'hair_b', -0.28 - 0.10 * carveK, 0, 0.24 * st - totalBank * 0.42);

      this._setBoneDelta(bones, 'thigh_L', -kneeBendL * 0.83, 0, abAngle);
      this._setBoneDelta(bones, 'shin_L', kneeBendL, 0, 0);
      this._setBoneDelta(bones, 'foot_L', -kneeBendL * 0.17, 0, 0);
      this._setBoneDelta(bones, 'hem_L', 0.12, 0, 0.10 - totalBank * 0.12);

      this._setBoneDelta(bones, 'thigh_R', -kneeBendR * 0.83, 0, -abAngle);
      this._setBoneDelta(bones, 'shin_R', kneeBendR, 0, 0);
      this._setBoneDelta(bones, 'foot_R', -kneeBendR * 0.17, 0, 0);
      this._setBoneDelta(bones, 'hem_R', 0.12, 0, -0.10 - totalBank * 0.12);

      const armWave = Math.sin(time * 4.6 + slot.index) * 0.06;
      const uaLx = lerp(-0.36 - 0.16 * carveK, 0.08, dismountK);
      const uaLz = lerp(0.70 + 0.16 * carveK + armWave, 0.16, dismountK);
      const uaRx = lerp(0.24 + 0.10 * carveK, -0.06, dismountK);
      const uaRz = lerp(-0.66 - 0.14 * carveK + armWave, -0.22, dismountK);

      this._setBoneDelta(bones, 'clavicle_L', uaLx * 0.20, 0, Math.max(0, uaLz) * 0.23);
      this._setBoneDelta(bones, 'upper_arm_L', uaLx, 0, uaLz);
      this._setBoneDelta(bones, 'forearm_L', -0.38 + 0.08 * armWave, 0, 0.14);
      this._setBoneDelta(bones, 'fingers_L', 0, 0, -0.18);

      this._setBoneDelta(bones, 'clavicle_R', uaRx * 0.20, 0, Math.min(0, uaRz) * 0.23);
      this._setBoneDelta(bones, 'upper_arm_R', uaRx, 0, uaRz);
      this._setBoneDelta(bones, 'forearm_R', lerp(-0.36, -0.22, dismountK), 0, lerp(-0.14, 0.16, dismountK));
      this._setBoneDelta(bones, 'fingers_R', 0, 0, lerp(0.18, 0.85, dismountK));

      if (dismountK > 0.52) {
        const pickK = smoothstep(0.52, 1.0, dismountK);
        boardCarried = false;
        const carryPos = _v1.set(cs * 0.195 * H * S, 0.595 * H * S, 0.03 * H * S).applyAxisAngle(_up, yaw);
        board.position.set(
          lerp(kin.bx, kin.x + carryPos.x, pickK),
          lerp(boardY, rigY + carryPos.y, pickK),
          lerp(kin.bz, kin.z + carryPos.z, pickK)
        );
        _e0.set(lerp(slopePitch - 0.02, 0.18, pickK), yaw, lerp(totalBank * 1.05, -cs * 1.72, pickK), 'YXZ');
        board.quaternion.setFromEuler(_e0);
      } else {
        const noseTrim = -0.022 - 0.016 * carveK;
        board.position.set(kin.bx, boardY + Math.abs(totalBank) * 0.035 * S, kin.bz);
        _e0.set(slopePitch + noseTrim, yaw, totalBank * 1.05, 'YXZ');
        board.quaternion.setFromEuler(_e0);
      }
    } else if (phase === 'fall') {
      const downK = smoothstep(0.0, 0.24, p) * (1.0 - smoothstep(0.52, 0.80, p));
      const sitK = smoothstep(0.22, 0.36, p) * (1.0 - smoothstep(0.56, 0.78, p));
      const pickK = smoothstep(0.78, 0.92, p) * (1.0 - smoothstep(0.92, 1.0, p));
      const tuckK = smoothstep(0.88, 1.0, p);

      rigY = lerp(groundY, surfY, 0.45 * downK);
      pelvisDropM = (-0.38 * downK - 0.15 * pickK) * H;
      pelvisLatM = st * 0.07 * downK * H;

      this._setBoneDelta(bones, 'pelvis', -0.34 * downK + 0.30 * pickK, st * 0.62 * downK, st * 0.48 * downK);
      this._setBoneDelta(bones, 'spine', 0.22 * sitK + 0.36 * pickK, -st * 0.18 * downK, -st * 0.20 * downK);
      this._setBoneDelta(bones, 'chest', 0.18 * sitK + 0.26 * pickK, 0, -st * 0.14 * downK);
      this._setBoneDelta(bones, 'head', -0.15 * sitK - 0.28 * pickK, Math.sin(p * 14.0) * 0.18 * sitK, -st * 0.22 * downK);
      this._setBoneDelta(bones, 'hair_a', -0.25 * downK + 0.34 * pickK, 0, st * 0.32 * downK);

      const wadeK = smoothstep(0.54, 0.70, p) * (1.0 - smoothstep(0.84, 0.96, p));
      const wSn = Math.sin(time * 6.2 + slot.index * 1.9) * wadeK;

      this._setBoneDelta(bones, 'thigh_L', -0.86 * downK - 0.50 * pickK - 0.42 * wSn, 0, 0.22 * downK + 0.03 * wadeK);
      this._setBoneDelta(bones, 'shin_L', 0.90 * downK + 0.62 * pickK + 0.48 * Math.max(0, -wSn) + 0.14 * wadeK, 0, 0);
      this._setBoneDelta(bones, 'thigh_R', -0.56 * downK - 0.46 * pickK + 0.42 * wSn, 0, -0.26 * downK - 0.03 * wadeK);
      this._setBoneDelta(bones, 'shin_R', 0.60 * downK + 0.54 * pickK + 0.48 * Math.max(0, wSn) + 0.14 * wadeK, 0, 0);

      const uaLz = 0.56 * downK + 0.12;
      const uaRz = -0.50 * downK - 0.24 * tuckK;
      this._setBoneDelta(bones, 'clavicle_L', -0.10 * downK, 0, uaLz * 0.22);
      this._setBoneDelta(bones, 'upper_arm_L', -0.44 * downK - 0.62 * pickK + 0.26 * wSn, 0, uaLz);
      this._setBoneDelta(bones, 'forearm_L', -0.34 * downK - 0.38 * pickK - 0.18 * wadeK, 0, 0);
      this._setBoneDelta(bones, 'clavicle_R', 0, 0, uaRz * 0.22);
      this._setBoneDelta(bones, 'upper_arm_R', 0.24 * downK - 0.64 * pickK - 0.04 * tuckK - 0.26 * wSn, 0, uaRz);
      this._setBoneDelta(bones, 'forearm_R', -0.24 * downK - 0.42 * pickK - 0.18 * tuckK - 0.18 * wadeK, 0, 0.16 * tuckK);

      const spinYaw = yaw + st * 1.10 * smoothstep(0.0, 0.48, p);
      const bGroundY = bSurfY + 0.004 * S;
      const carryOffset = _v1.set(cs * 0.195 * H * S, 0.595 * H * S, 0.03 * H * S).applyAxisAngle(_up, yaw);
      board.position.set(
        lerp(kin.bx, kin.x + carryOffset.x, tuckK),
        lerp(bGroundY, rigY + carryOffset.y, tuckK),
        lerp(kin.bz, kin.z + carryOffset.z, tuckK)
      );
      _e0.set(lerp(0.01, 0.18, tuckK), lerp(spinYaw, yaw, tuckK), lerp(st * 0.06, -cs * 1.72, tuckK), 'YXZ');
      board.quaternion.setFromEuler(_e0);
    } else {
      const walkHz = clamp(speedM / 1.50, 0.65, 1.15);
      const cycAng = time * walkHz * TAU + slot.index * 2.3;
      const sn = Math.sin(cycAng);
      const csA = Math.cos(cycAng);
      // Mid-stance ground plant at sn = 0; gentle stride rise at |sn| = 1
      const bobM = Math.abs(sn) * 0.016;
      rigY = groundY + bobM * S;
      pelvisDropM = -0.010 * H;

      this._setBoneDelta(bones, 'pelvis', 0.03, sn * 0.06, sn * 0.03 + swerveBank * 0.2);
      this._setBoneDelta(bones, 'spine', 0.04, -sn * 0.05, -sn * 0.02);
      this._setBoneDelta(bones, 'chest', 0.03, -sn * 0.06, 0);
      this._setBoneDelta(bones, 'head', -0.04, Math.sin(time * 0.7 + slot.index) * 0.14, 0);
      this._setBoneDelta(bones, 'hair_a', -0.08 + Math.sin(cycAng * 2.0) * 0.06, 0, -sn * 0.04);
      this._setBoneDelta(bones, 'hair_b', -0.06 + Math.sin(cycAng * 2.0 - 0.5) * 0.07, 0, -sn * 0.05);

      const liftL = Math.max(0, csA);
      const liftR = Math.max(0, -csA);
      this._setBoneDelta(bones, 'thigh_L', -0.38 * sn - 0.10 * liftL, 0, 0.02);
      this._setBoneDelta(bones, 'shin_L', 0.10 + 0.46 * liftL + 0.14 * Math.max(0, -sn), 0, 0);
      this._setBoneDelta(bones, 'foot_L', 0.16 * sn - 0.14 * liftL, 0, 0);
      this._setBoneDelta(bones, 'toes_L', -0.22 * Math.max(0, -sn), 0, 0);
      this._setBoneDelta(bones, 'hem_L', 0.10 * sn, 0, 0.04);

      this._setBoneDelta(bones, 'thigh_R', 0.38 * sn - 0.10 * liftR, 0, -0.02);
      this._setBoneDelta(bones, 'shin_R', 0.10 + 0.46 * liftR + 0.14 * Math.max(0, sn), 0, 0);
      this._setBoneDelta(bones, 'foot_R', -0.16 * sn - 0.14 * liftR, 0, 0);
      this._setBoneDelta(bones, 'toes_R', -0.22 * Math.max(0, sn), 0, 0);
      this._setBoneDelta(bones, 'hem_R', -0.10 * sn, 0, -0.04);

      const cArm = cs < 0 ? 'R' : 'L';
      const fArm = cs < 0 ? 'L' : 'R';
      const bs = cs < 0 ? -1 : 1;
      const fs = -bs;

      // Underarm ribcage tuck: bottom rail cants inward against hip so outer arm & hand wrap visibly outside!
      this._setBoneDelta(bones, `clavicle_${cArm}`, 0, 0, bs * 0.07);
      this._setBoneDelta(bones, `upper_arm_${cArm}`, -0.04, 0, bs * 0.34);
      this._setBoneDelta(bones, `forearm_${cArm}`, -0.18, 0, -bs * 0.24);
      this._setBoneDelta(bones, `hand_${cArm}`, 0, 0, -bs * 0.58);
      this._setBoneDelta(bones, `fingers_${cArm}`, 0, 0, -bs * 0.94);

      const freeSwing = (cs < 0 ? -sn : sn) * 0.28;
      this._setBoneDelta(bones, `clavicle_${fArm}`, freeSwing * 0.12, 0, fs * 0.02);
      this._setBoneDelta(bones, `upper_arm_${fArm}`, freeSwing, 0, fs * 0.10);
      this._setBoneDelta(bones, `forearm_${fArm}`, -0.18 + Math.min(0, freeSwing) * 0.3, 0, 0);

      boardCarried = true;
      bLocX = cs * 0.185 * H;
      bLocY = 0.585 * H + bobM * 0.35;
      bLocZ = 0.035 * H;
      bRotX = 0.18;
      bRotY = cs * 0.05;
      bRotZ = -cs * 1.72;
    }

    if (bones.pelvis) {
      _v0.set(pelvisLatM, pelvisDropM, pelvisFwdM).applyQuaternion(bones.pelvis.invParentRest);
      bones.pelvis.bone.position.copy(bones.pelvis.restPos).add(_v0);
    }

    rig.position.set(kin.x, rigY, kin.z);
    _e0.set(slopePitch * 0.45, rigYaw, rigRoll, 'YXZ');
    rig.quaternion.setFromEuler(_e0);

    if (boardCarried) {
      _v1.set(bLocX * S, bLocY * S, bLocZ * S).applyQuaternion(rig.quaternion);
      board.position.copy(rig.position).add(_v1);
      _e0.set(bRotX, bRotY, bRotZ, 'YXZ');
      _q2.setFromEuler(_e0);
      board.quaternion.copy(rig.quaternion).multiply(_q2);
    }
  }

  _updateWaterFx(slotIdx, slot, actor, kin, time, yaw, speedM, bankRoll, _camera) {
    const S = this.scale;

    // 1. V-Wake under hydroplaning skimboard during drop/glide/carve
    const wakeActive = (kin.phase === 'glide' || kin.phase === 'carve' || (kin.phase === 'drop' && kin.p > 0.32))
      ? kin.boardOnWater * clamp(speedM / 2.1, 0, 1.15)
      : 0;
    if (wakeActive > 0.02) {
      const wy = surfaceAt(kin.bx, kin.bz, time, S) + 0.005 * S;
      _v0.set(kin.bx, wy, kin.bz);
      _e0.set(0, yaw, 0, 'YXZ');
      _q0.setFromEuler(_e0);
      const wWid = S * (0.92 + 0.34 * Math.abs(bankRoll));
      const wLen = S * clamp(speedM / 3.5, 0.62, 1.32);
      _v1.set(wWid, wakeActive * 0.10 * wWid, wLen);
      _m0.compose(_v0, _q0, _v1);
      this._wakeMesh.setMatrixAt(slotIdx, _m0);
    } else {
      _m0.makeScale(0, 0, 0);
      this._wakeMesh.setMatrixAt(slotIdx, _m0);
    }

    // 2. Contact ground/water decals (rider + board)
    const ry = surfaceAt(kin.x, kin.z, time, S) + 0.004 * S;
    _v0.set(kin.x, ry, kin.z);
    _e0.set(0, yaw, 0, 'YXZ');
    _q0.setFromEuler(_e0);
    const rDec = (kin.boardOnWater > 0.25 ? 0.34 : 0.56) * S;
    _v1.set(rDec, 1, rDec);
    _m0.compose(_v0, _q0, _v1);
    this._decalMesh.setMatrixAt(slotIdx * 2, _m0);

    if (kin.boardOnWater > 0.15) {
      const by = surfaceAt(kin.bx, kin.bz, time, S) + 0.003 * S;
      _v0.set(kin.bx, by, kin.bz);
      _q0.copy(actor.board.quaternion);
      _e0.setFromQuaternion(_q0, 'YXZ');
      _e0.x = 0;
      _e0.z = 0;
      _q0.setFromEuler(_e0);
      _v1.set(0.42 * S, 1, actor.boardLenM * 0.76 * S);
      _m0.compose(_v0, _q0, _v1);
    } else {
      _m0.makeScale(0, 0, 0);
    }
    this._decalMesh.setMatrixAt(slotIdx * 2 + 1, _m0);

    // 3. Closed-form velocity-aligned directional water-spray plumes, carve rooster-tails & wipeout splash fans
    const K = this._sprayPerRider;
    const baseIdx = slotIdx * K;

    for (let k = 0; k < K; k++) {
      const life = 0.28 + (k % 5) * 0.045;
      const age = fract(time / life + k / K + slotIdx * 0.27);
      const dtP = age * life;
      const tBirth = time - dtP;

      this._evalKinematics(slot, tBirth, _kinSp);
      const ph = _kinSp.phase;
      const bp = _kinSp.p;

      let emit = 0;
      let upVelM = 0;
      let outVelM = 0;
      let backVelM = 0;
      let sizeM = 0.9;
      let sideSgn = (k % 2 === 0) ? 1 : -1;

      if (ph === 'glide' || (ph === 'drop' && bp > 0.38)) {
        emit = 0.92;
        upVelM = 0.72 + 0.52 * hash01(k, slotIdx, 1);
        outVelM = 1.25 + 0.65 * hash01(k, slotIdx, 2);
        backVelM = -1.35;
        sizeM = 0.92;
      } else if (ph === 'carve') {
        emit = 1.0 - smoothstep(0.85, 0.99, bp);
        sideSgn = bankRoll >= 0 ? -1 : 1;
        upVelM = 1.55 + 1.20 * hash01(k, slotIdx, 3);
        outVelM = 2.05 + 1.15 * hash01(k, slotIdx, 4);
        backVelM = -1.45;
        sizeM = 1.38;
      } else if (ph === 'fall' && bp < 0.44) {
        emit = 1.0 - smoothstep(0.18, 0.44, bp);
        const splashAz = (k / K) * TAU + slotIdx;
        sideSgn = Math.cos(splashAz);
        upVelM = 1.95 + 1.35 * hash01(k, slotIdx, 5);
        outVelM = 1.75 + 1.05 * hash01(k, slotIdx, 6);
        backVelM = Math.sin(splashAz) * 1.55;
        sizeM = 1.48;
      } else if (ph === 'run' && (k % 3 === 0)) {
        const sw = swashFront(_kinSp.x, tBirth).f;
        if (_kinSp.z < sw + 0.18 * S) {
          emit = 0.68;
          upVelM = 0.95 + 0.50 * hash01(k, slotIdx, 7);
          outVelM = 0.72;
          backVelM = -1.15;
          sizeM = 0.72;
        }
      }

      if (emit < 0.05) {
        _m0.makeScale(0, 0, 0);
        this._sprayMesh.setMatrixAt(baseIdx + k, _m0);
        continue;
      }

      const turnAng = ph === 'carve' ? (bp * 2.3 - 0.15) : 0.0;
      const cT = Math.cos(turnAng);
      const sT = Math.sin(turnAng);
      const fwdX = this._alongX * cT + this._seaX * (-sT);
      const fwdZ = this._alongZ * cT + this._seaZ * (-sT);
      const fl = Math.hypot(fwdX, fwdZ) || 1.0;
      const tx = fwdX / fl;
      const tz = fwdZ / fl;
      const rx = -tz;
      const rz = tx;

      const railOff = sideSgn * 0.21 * S;
      const noseJit = ((k % 7) / 6.0 - 0.5) * 0.72 * S;
      const bx0 = (ph === 'run' ? _kinSp.x : _kinSp.bx) + rx * railOff + tx * noseJit;
      const bz0 = (ph === 'run' ? _kinSp.z : _kinSp.bz) + rz * railOff + tz * noseJit;
      const by0 = surfaceAt(bx0, bz0, tBirth, S) + 0.012 * S;

      const gAccM = 9.2;
      const vxM = rx * sideSgn * outVelM + tx * backVelM;
      const vzM = rz * sideSgn * outVelM + tz * backVelM;
      const vyM = upVelM - gAccM * dtP;

      const px = bx0 + vxM * S * dtP;
      const pz = bz0 + vzM * S * dtP;
      const py = by0 + (upVelM * dtP - 0.5 * gAccM * dtP * dtP) * S;

      const floorY = beachY(px, pz) - 0.015 * S;
      if (py < floorY) {
        _m0.makeScale(0, 0, 0);
        this._sprayMesh.setMatrixAt(baseIdx + k, _m0);
        continue;
      }

      const env = Math.sin(Math.pow(age, 0.50) * Math.PI) * emit;
      _v0.set(px, py, pz);
      _v2.set(vxM, vyM, vzM);
      const vMag = _v2.length();
      if (vMag > 1e-4) _v2.multiplyScalar(1.0 / vMag);
      else _v2.set(0, 1, 0);
      _q0.setFromUnitVectors(_up, _v2);

      const sc = S * sizeM * (0.65 + 0.75 * age) * env;
      const lenSc = sc * (1.35 + 0.55 * clamp(vMag / 2.6, 0, 1.4));
      _v1.set(sc, lenSc, sc);
      _m0.compose(_v0, _q0, _v1);
      this._sprayMesh.setMatrixAt(baseIdx + k, _m0);
    }
  }

  update(dt, time, camera) {
    const t = Number.isFinite(time) ? time : this._lastTime + (Number(dt) || 0);
    this._lastTime = t;
    if (!this._started) return;

    const S = this.scale;
    const inv2Eps = 1.0 / (2.0 * EPS_DT);
    const invEps2 = 1.0 / (EPS_DT * EPS_DT);

    for (let i = 0; i < MAX_RIDERS; i++) {
      const st = this.state[i];
      const slot = this._slots[i];
      const actor = this._loaded ? this._actors[slot.modelIdx] : null;

      if (i >= this._count || !st.active) {
        st.active = false;
        st.speed = 0;
        if (actor) {
          actor.rig.visible = false;
          actor.board.visible = false;
        }
        if (this._loaded) {
          _m0.makeScale(0, 0, 0);
          this._wakeMesh.setMatrixAt(i, _m0);
          this._decalMesh.setMatrixAt(i * 2, _m0);
          this._decalMesh.setMatrixAt(i * 2 + 1, _m0);
          const baseIdx = i * this._sprayPerRider;
          for (let k = 0; k < this._sprayPerRider; k++) this._sprayMesh.setMatrixAt(baseIdx + k, _m0);
        }
        continue;
      }

      // Closed-form finite-difference kinematics at t - eps, t, t + eps, t + 2*eps
      this._evalKinematics(slot, t - EPS_DT, _kinM);
      this._evalKinematics(slot, t, _kin0);
      this._evalKinematics(slot, t + EPS_DT, _kinP);
      this._evalKinematics(slot, t + 2.0 * EPS_DT, _kinP2);

      const vx = (_kinP.x - _kinM.x) * inv2Eps;
      const vz = (_kinP.z - _kinM.z) * inv2Eps;
      const spdWorld = Math.hypot(vx, vz);
      const speedM = spdWorld / Math.max(1e-4, S);

      // Smooth heading even when momentarily slowed during wipeout sit-up
      let dx = vx;
      let dz = vz;
      if (spdWorld < 0.12 * S) {
        dx = _kinP2.x - _kinM.x;
        dz = _kinP2.z - _kinM.z;
      }
      const dLen = Math.hypot(dx, dz);
      if (dLen > 1e-5) {
        dx /= dLen;
        dz /= dLen;
      } else {
        dx = this._alongX;
        dz = this._alongZ;
      }
      const yaw = Math.atan2(dx, dz);

      // Centripetal lateral acceleration -> realistic physical rail & body lean!
      const ax = (_kinP.x - 2.0 * _kin0.x + _kinM.x) * invEps2;
      const az = (_kinP.z - 2.0 * _kin0.z + _kinM.z) * invEps2;
      // Right-hand perpendicular in Three.js (+Y up, facing +Z at yaw=0 -> right is -X, left is +X)
      // Cross product (dir x acc)_y = dz * ax - dx * az (>0 when turning toward left, <0 when turning right)
      const latAcc = spdWorld > 0.2 * S ? (dz * ax - dx * az) : 0;
      const bankRoll = clamp(-Math.atan2(latAcc, 9.81 * S), -0.52, 0.52);

      // Instantaneous swerve bank impulse
      let swerveBank = 0;
      for (let k = 0; k < MAX_SWERVES; k++) {
        const sw = slot.swerves[k];
        if (!sw.used) continue;
        const dtSw = t - sw.t;
        if (dtSw > 0 && dtSw < SWERVE_DUR) {
          const uSw = dtSw / SWERVE_DUR;
          swerveBank += -sw.side * sw.amount * 0.28 * Math.sin(uSw * TAU);
        }
      }

      const groundY = surfaceAt(_kin0.x, _kin0.z, t, S);
      st.active = true;
      st.phase = _kin0.phase;
      st.pos.set(_kin0.x, groundY, _kin0.z);
      st.dir.set(dx, 0, dz);
      st.speed = spdWorld;
      st.hitRadius = (_kin0.boardOnWater > 0.3 ? 0.68 : 0.44) * S;

      if (actor) {
        actor.rig.visible = true;
        actor.board.visible = true;
        this._poseActor(actor, slot, _kin0, t, yaw, speedM, bankRoll, swerveBank);
        this._updateWaterFx(i, slot, actor, _kin0, t, yaw, speedM, bankRoll, camera);
      }
    }

    if (this._loaded) {
      this._wakeMesh.instanceMatrix.needsUpdate = true;
      this._sprayMesh.instanceMatrix.needsUpdate = true;
      this._decalMesh.instanceMatrix.needsUpdate = true;
    }
  }

  _clearVisuals() {
    for (const a of this._actors) {
      this.object.remove(a.rig);
      this.object.remove(a.board);
    }
    this._actors.length = 0;

    if (this._wakeMesh) {
      this.object.remove(this._wakeMesh);
      this._wakeMesh.dispose();
      this._wakeMesh = null;
    }
    if (this._sprayMesh) {
      this.object.remove(this._sprayMesh);
      this._sprayMesh.dispose();
      this._sprayMesh = null;
    }
    if (this._decalMesh) {
      this.object.remove(this._decalMesh);
      this._decalMesh.dispose();
      this._decalMesh = null;
    }
    for (const g of this._ownedGeos) g.dispose();
    for (const m of this._ownedMats) m.dispose();
    this._ownedGeos.length = 0;
    this._ownedMats.length = 0;
    this._loaded = false;
  }

  dispose() {
    this.stop();
    this._clearVisuals();
    if (this.object.parent) {
      this.object.parent.remove(this.object);
    }
  }
}

export default Skimboarders;
