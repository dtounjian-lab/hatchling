// Coastal beach-patrol utility quad ATV with 4-wheel sand suspension, steering,
// articulated rider + optional passenger, closed-form swerve avoidance, glowing
// halogen/tail lens surfaces (zero THREE.Light instances), and ballistic sand spray.
import * as THREE from 'three';
import { beachY } from '../world/terrain.js';
import { U, patchMaterial, fogUniforms, injectClip } from '../core/shared.js';
import { Assets } from '../core/assets.js';
import { mulberry32, clamp, lerp, smoothstep, TAU } from '../core/util.js';

// Real-world ATV physical dimensions in meters (matching tools/blender/fourwheeler.py)
const HALF_WB = 0.64;        // wheelbase = 1.28 m
const HALF_TRACK = 0.47;     // track width = 0.94 m (outer tire span = 1.18 m)
const TIRE_WIDTH_M = 0.242;  // balloon tire width in meters
const TIRE_R_ROLL = 0.304;   // effective loaded rolling radius on soft beach sand
const MAX_DROOP_M = 0.095;   // maximum suspension rebound droop before tire leaves sand
const MAX_COMP_M = 0.115;    // maximum suspension bump compression
const HIT_RADIUS_M = 1.12;   // bounding collision radius in meters

// Articulated joint pivots in chassis meter space (matching tools/blender/fourwheeler.py)
const STEER_PIVOT = new THREE.Vector3(0, 0.90, 0.35);
const STEER_RAKE = -0.25;    // steering axis tilted back toward rider
const GRIP_NEUTRAL_L = new THREE.Vector3(0.352, 1.138, 0.278);
const GRIP_NEUTRAL_R = new THREE.Vector3(-0.352, 1.138, 0.278);

const TORSO_PIVOT = new THREE.Vector3(0, 0.90, -0.17);
const HEAD_OFFSET = new THREE.Vector3(0, 0.385, 0.085);
const SHOULDER_REL_L = new THREE.Vector3(0.176, 0.312, 0.07);
const SHOULDER_REL_R = new THREE.Vector3(-0.176, 0.312, 0.07);
const L_UPPER_ARM = 0.275;
const L_FORE_ARM = 0.255;

const PASS_TORSO_PIVOT = new THREE.Vector3(0, 0.915, -0.52);
const PASS_HEAD_OFFSET = new THREE.Vector3(0, 0.36, 0.03);

const WHEEL_LOCAL = [
  [HALF_TRACK, HALF_WB],   // 0: FL
  [-HALF_TRACK, HALF_WB],  // 1: FR
  [HALF_TRACK, -HALF_WB],  // 2: RL
  [-HALF_TRACK, -HALF_WB], // 3: RR
];

const SUSP_PIVOTS = [
  [0.155, 0.335, HALF_WB, 1],
  [-0.155, 0.335, HALF_WB, -1],
  [0.155, 0.335, -HALF_WB, 1],
  [-0.155, 0.335, -HALF_WB, -1],
];

// Swerve timing constants (seconds)
const SWERVE_T_OUT = 0.82;
const SWERVE_T_HOLD = 1.26;
const SWERVE_T_END = 2.95;

// Pre-allocated module-level scratch math objects (ZERO allocations in update!)
const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _shL = new THREE.Vector3();
const _shR = new THREE.Vector3();
const _grL = new THREE.Vector3();
const _grR = new THREE.Vector3();
const _elL = new THREE.Vector3();
const _elR = new THREE.Vector3();
const _upHint = new THREE.Vector3();
const _bendHint = new THREE.Vector3();
const _zAxis = new THREE.Vector3();
const _xAxis = new THREE.Vector3();
const _yAxis = new THREE.Vector3();
const _rotMat = new THREE.Matrix4();
const _torsoQuat = new THREE.Quaternion();
const _steerRakeQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), STEER_RAKE);
const _steerRakeInv = _steerRakeQuat.clone().invert();
const _steerYawQuat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _spPos = new THREE.Vector3();
const _spQuat = new THREE.Quaternion();
const _spScale = new THREE.Vector3();
const _spMat = new THREE.Matrix4();

const _pathNow = {
  active: false, x: 0, z: 0, dx: 0, dz: 1, lx: 1, lz: 0,
  yaw: 0, speed: 0, dist: 0, aLeft: 0, swerveSlip: 0, braking: 0,
};
const _pathLag1 = {
  active: false, x: 0, z: 0, dx: 0, dz: 1, lx: 1, lz: 0,
  yaw: 0, speed: 0, dist: 0, aLeft: 0, swerveSlip: 0, braking: 0,
};
const _pathLag2 = {
  active: false, x: 0, z: 0, dx: 0, dz: 1, lx: 1, lz: 0,
  yaw: 0, speed: 0, dist: 0, aLeft: 0, swerveSlip: 0, braking: 0,
};
const _pathEmit = {
  active: false, x: 0, z: 0, dx: 0, dz: 1, lx: 1, lz: 0,
  yaw: 0, speed: 0, dist: 0, aLeft: 0, swerveSlip: 0, braking: 0,
};
const _wheelGround = [0, 0, 0, 0];
const _wheelHm = [0, 0, 0, 0];

function q5(s) {
  return s * s * s * (10 + s * (-15 + 6 * s));
}
function dq5(s) {
  const om = 1 - s;
  return 30 * s * s * om * om;
}
function d2q5(s) {
  return 60 * s * (1 - s) * (1 - 2 * s);
}

// Fast integer hash -> [0, 1) for closed-form particle cycle variation
function hashCycle(a, b, c) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function parseXZ(pt, defX, defZ) {
  if (!pt) return [defX, defZ];
  if (Array.isArray(pt)) return [Number(pt[0]) || 0, Number(pt.length > 2 ? pt[2] : pt[1]) || 0];
  return [Number(pt.x) || 0, Number(pt.z) || 0];
}

function solveTwoBoneIK(shoulder, target, side, outElbow) {
  _v0.subVectors(target, shoulder);
  const rawDist = _v0.length();
  const maxReach = L_UPPER_ARM + L_FORE_ARM - 0.004;
  const dist = clamp(rawDist, 0.08, maxReach);
  if (rawDist > 1e-5) _v0.multiplyScalar(1 / rawDist);
  else _v0.set(0, 0, 1);

  // Natural athletic riding elbow posture: dropped down and angled slightly outward
  _bendHint.set(0.42 * side, -1.0, -0.16).normalize();
  const proj = _bendHint.dot(_v0);
  _v1.copy(_bendHint).addScaledVector(_v0, -proj);
  const bl = _v1.length();
  if (bl > 1e-5) _v1.multiplyScalar(1 / bl);
  else _v1.set(side, -0.5, 0).normalize();

  const cosA = clamp((L_UPPER_ARM * L_UPPER_ARM + dist * dist - L_FORE_ARM * L_FORE_ARM) / (2 * L_UPPER_ARM * dist), -1, 1);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  outElbow.copy(shoulder).addScaledVector(_v0, cosA * L_UPPER_ARM).addScaledVector(_v1, sinA * L_UPPER_ARM);
}

function aimSegmentAlongZ(obj, p0, p1, upVec) {
  _zAxis.subVectors(p1, p0);
  const len = _zAxis.length();
  if (len < 1e-5) return;
  _zAxis.multiplyScalar(1 / len);
  _xAxis.crossVectors(upVec, _zAxis);
  const xl = _xAxis.length();
  if (xl < 1e-5) _xAxis.set(1, 0, 0);
  else _xAxis.multiplyScalar(1 / xl);
  _yAxis.crossVectors(_zAxis, _xAxis).normalize();
  _rotMat.makeBasis(_xAxis, _yAxis, _zAxis);
  obj.position.copy(p0);
  obj.quaternion.setFromRotationMatrix(_rotMat);
}

function buildVolumetricBeamGeo(isLow) {
  // Dual tapered halogen light haze cones starting at (+/-0.285, 0.632, 0.96) angling forward & -7.5 deg down
  const radial = isLow ? 10 : 18;
  const lengthM = isLow ? 3.5 : 4.6;
  const rNear = 0.056;
  const rFar = isLow ? 0.64 : 0.80;
  const dropY = -0.53;
  const pos = [];
  const nrm = [];
  const uvs = [];
  const idx = [];

  for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
    const s = sideIdx === 0 ? 1 : -1;
    const x0 = 0.285 * s;
    const y0 = 0.632;
    const z0 = 0.960;
    const x1 = 0.38 * s;
    const y1 = y0 + dropY;
    const z1 = z0 + lengthM;
    const base = pos.length / 3;

    for (let ring = 0; ring < 2; ring++) {
      const t = ring;
      const cx = lerp(x0, x1, t);
      const cy = lerp(y0, y1, t);
      const cz = lerp(z0, z1, t);
      const r = lerp(rNear, rFar, t);
      for (let j = 0; j <= radial; j++) {
        const a = (j / radial) * TAU;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        pos.push(cx + ca * r * 1.12, cy + sa * r * 0.82, cz);
        const nx = ca * 0.92;
        const ny = sa * 1.1;
        const nz = -0.16;
        const nl = Math.hypot(nx, ny, nz);
        nrm.push(nx / nl, ny / nl, nz / nl);
        uvs.push(t, j / radial);
      }
    }
    const stride = radial + 1;
    for (let j = 0; j < radial; j++) {
      const a = base + j;
      const b = base + j + 1;
      const c = base + stride + j + 1;
      const d = base + stride + j;
      idx.push(a, b, c, a, c, d);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

function buildSandPoolGeo(isLow) {
  // Ground-conforming sand-sheen grid in meter space covering front halogen beam & rear ruby tail reflection
  const nx = isLow ? 10 : 16;
  const nz = isLow ? 14 : 22;
  const xMin = -2.5, xMax = 2.5;
  const zMin = -2.3, zMax = 8.4;
  const cols = nx + 1, rows = nz + 1;
  const pos = new Float32Array(cols * rows * 3);
  const uvs = new Float32Array(cols * rows * 2);
  const baseXZ = new Float32Array(cols * rows * 2);
  const idx = [];

  let p = 0, u = 0;
  for (let iz = 0; iz <= nz; iz++) {
    const vz = iz / nz;
    const z = lerp(zMin, zMax, vz);
    for (let ix = 0; ix <= nx; ix++) {
      const ux = ix / nx;
      const x = lerp(xMin, xMax, ux);
      baseXZ[u] = x;
      baseXZ[u + 1] = z;
      pos[p] = x;
      pos[p + 1] = 0.016;
      pos[p + 2] = z;
      uvs[u] = ux;
      uvs[u + 1] = vz;
      p += 3;
      u += 2;
    }
  }
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const a = iz * cols + ix;
      const b = a + 1;
      const c = a + cols + 1;
      const d = a + cols;
      idx.push(a, d, c, a, c, b);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.userData.baseXZ = baseXZ;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 3), 12);
  return g;
}

export class FourWheeler {
  constructor(scene, opts = {}) {
    this.scene = scene || null;
    this.scale = opts.scale ?? 6.8;
    this.tier = 'high';
    this.isLow = false;
    this.loaded = false;

    this.object = new THREE.Group();
    this.object.name = 'fourwheeler';
    this.object.visible = false;
    if (this.scene) this.scene.add(this.object);

    this.root = new THREE.Group();
    this.root.scale.setScalar(this.scale);
    this.object.add(this.root);

    // Pre-allocated public state contract (updated every frame in world units)
    const w0 = TIRE_WIDTH_M * this.scale;
    this.state = {
      active: false,
      pos: new THREE.Vector3(),
      dir: new THREE.Vector3(0, 0, 1),
      speed: 0,
      hitRadius: HIT_RADIUS_M * this.scale,
      wheels: [
        { x: 0, z: 0, width: w0, onGround: false }, // FL
        { x: 0, z: 0, width: w0, onGround: false }, // FR
        { x: 0, z: 0, width: w0, onGround: false }, // RL
        { x: 0, z: 0, width: w0, onGround: false }, // RR
      ],
    };

    // Deterministic run parameters
    this._started = false;
    this.loop = false;
    this.seed = 1;
    this.t0 = 0;
    this.fromX = -45;
    this.fromZ = 28;
    this.toX = 45;
    this.toZ = 28;
    this.totalDist = 90;
    this.dirBaseX = 1;
    this.dirBaseZ = 0;
    this.rightBaseX = 0;
    this.rightBaseZ = 1;
    this.baseSpeed = 5.2 * this.scale;
    this._speedPerScale = 5.2;
    this._explicitSpeed = false;
    this.duration = 90 / this.baseSpeed;
    this.hasPassenger = false;

    // Seeded path micro-wander coefficients
    this.wandA1 = 0.28;
    this.wandW1 = 0.55;
    this.wandP1 = 0.4;
    this.wandA2 = 0.14;
    this.wandW2 = 1.25;
    this.wandP2 = 1.9;
    this.wandSpeedAmp = 0.18;
    this.wandSpeedFreq = 2.0;

    // Closed-form swerve parameters
    this.swerveActive = false;
    this.swerveT0 = 0;
    this.swerveSide = 1;
    this.swerveAmount = 1;
    this.lastTime = 0;

    // Uniforms owned by this instance
    this._uBrake = { value: 0 };

    // Internal scene graph references & disposable resources
    this._disposables = [];
    this.chassisGroup = null;
    this.coolerMesh = null;
    this.steerPivot = null;
    this.handlebarsMesh = null;
    this.wheelSteerGroups = [null, null, null, null];
    this.wheelSpinMeshes = [null, null, null, null];
    this.knuckleMeshes = [null, null];
    this.suspMeshes = [null, null, null, null];
    this.riderTorso = null;
    this.riderHead = null;
    this.riderUArmL = null;
    this.riderFArmL = null;
    this.riderUArmR = null;
    this.riderFArmR = null;
    this.passengerGroup = null;
    this.passTorso = null;
    this.passHead = null;
    this.beamMesh = null;
    this.poolMesh = null;
    this.sandSpray = null;
    this._spraySlots = null;
  }

  _clearTierVisuals() {
    while (this.root.children.length) {
      this.root.remove(this.root.children[0]);
    }
    if (this.sandSpray) {
      this.object.remove(this.sandSpray);
      this.sandSpray = null;
    }
    for (let i = 0; i < this._disposables.length; i++) {
      this._disposables[i].dispose();
    }
    this._disposables.length = 0;
  }

  async load(tier = 'high') {
    const tierId = typeof tier === 'string' ? tier : (tier?.id || 'high');
    const isLow = tierId === 'low';
    this.tier = tierId;
    this.isLow = isLow;

    const gltf = await Assets.model('fourwheeler');
    this._clearTierVisuals();

    const rawNodes = {};
    gltf.scene.traverse((o) => {
      if (o.isMesh) rawNodes[o.name] = o;
    });

    const pickNode = (baseName) => {
      const target = isLow ? `${baseName}_low` : baseName;
      return rawNodes[target] || rawNodes[baseName] || null;
    };

    // Clone and patch glTF materials cleanly per instance/tier
    let srcMainMat = null;
    let srcLightMat = null;
    const chSrc = pickNode('chassis_body');
    const lnSrc = pickNode('lights_lens');
    if (chSrc && chSrc.material) srcMainMat = chSrc.material;
    if (lnSrc && lnSrc.material) srcLightMat = lnSrc.material;

    const mainMat = srcMainMat ? srcMainMat.clone() : new THREE.MeshStandardMaterial({ color: 0x5c644b, roughness: 0.65 });
    patchMaterial(mainMat, {
      key: isLow ? 'fw_main_low' : 'fw_main_high',
      caustics: 0,
      rim: isLow ? 0.0 : 0.09,
      detail: isLow ? null : { scale: 26.0, strength: 0.065, far: 48.0 },
    });
    this._disposables.push(mainMat);

    const lightsMat = srcLightMat ? srcLightMat.clone() : new THREE.MeshStandardMaterial({ color: 0xfff0d0, roughness: 0.18 });
    patchMaterial(lightsMat, {
      key: isLow ? 'fw_lens_low' : 'fw_lens_high',
      caustics: 0,
      uniforms: { uBrake: this._uBrake },
      fragHead: 'uniform float uBrake;',
      fragEmissive: /* glsl */ `
        {
          float nightK = 1.0 - smoothstep(0.05, 0.88, uDay);
          if (vObj.z > 0.5) {
            // Recessed dual halogen reflector glow (warm filament core + daytime running glint)
            float glow = mix(0.24, 3.8, nightK);
            totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.91, 0.72) * glow;
          } else if (vObj.z < -0.5) {
            // Rear ruby tail-lamp & swerve brake flare
            float tailGlow = mix(0.32, 2.2, nightK) + uBrake * 2.1;
            totalEmissiveRadiance += vec3(1.0, 0.10, 0.05) * tailGlow;
          }
        }
      `,
    });
    this._disposables.push(lightsMat);

    const mkMesh = (baseName, mat = mainMat, castShadow = true) => {
      const src = pickNode(baseName);
      if (!src) return null;
      const m = new THREE.Mesh(src.geometry, mat);
      m.name = src.name;
      m.castShadow = castShadow;
      m.receiveShadow = !isLow;
      return m;
    };

    // 1. Sprung Chassis Hierarchy
    this.chassisGroup = new THREE.Group();
    this.chassisGroup.name = 'chassisGroup';
    this.root.add(this.chassisGroup);

    const chassisMesh = mkMesh('chassis_body', mainMat, true);
    if (chassisMesh) this.chassisGroup.add(chassisMesh);

    const lightsMesh = mkMesh('lights_lens', lightsMat, false);
    if (lightsMesh) this.chassisGroup.add(lightsMesh);

    this.coolerMesh = mkMesh('cooler', mainMat, !isLow);
    if (this.coolerMesh) {
      this.coolerMesh.position.set(0, 0.89, -0.83);
      this.coolerMesh.visible = !this.hasPassenger;
      this.chassisGroup.add(this.coolerMesh);
    }

    // Raked Steering Column & Handlebars
    this.steerPivot = new THREE.Group();
    this.steerPivot.position.copy(STEER_PIVOT);
    this.steerPivot.rotation.x = STEER_RAKE;
    this.chassisGroup.add(this.steerPivot);

    this.handlebarsMesh = mkMesh('handlebars', mainMat, !isLow);
    if (this.handlebarsMesh) {
      // Undo rake in rest pose so rotation around steerPivot's Y turns along true raked stem!
      const hbHolder = new THREE.Group();
      this.handlebarsHolder = hbHolder;
      this.handlebarsMesh.rotation.x = -STEER_RAKE;
      hbHolder.add(this.handlebarsMesh);
      this.steerPivot.add(hbHolder);
    }

    // High-tier Articulated Double A-arms & Coil-Over Shocks
    const suspNames = ['susp_fl', 'susp_fr', 'susp_rl', 'susp_rr'];
    for (let i = 0; i < 4; i++) {
      if (!isLow) {
        const sm = mkMesh(suspNames[i], mainMat, false);
        if (sm) {
          sm.position.set(SUSP_PIVOTS[i][0], SUSP_PIVOTS[i][1], SUSP_PIVOTS[i][2]);
          this.chassisGroup.add(sm);
          this.suspMeshes[i] = sm;
        }
      } else {
        this.suspMeshes[i] = null;
      }
    }

    // 2. Four Unsprung Wheels (steered front FL/FR, spinning FL/FR/RL/RR)
    for (let i = 0; i < 4; i++) {
      const isLeft = (i % 2) === 0;
      const isFront = i < 2;
      const steerGrp = new THREE.Group();
      steerGrp.position.set(WHEEL_LOCAL[i][0], TIRE_R_ROLL, WHEEL_LOCAL[i][1]);
      this.root.add(steerGrp);
      this.wheelSteerGroups[i] = steerGrp;

      const wm = mkMesh(isLeft ? 'wheel_l' : 'wheel_r', mainMat, true);
      if (wm) {
        steerGrp.add(wm);
        this.wheelSpinMeshes[i] = wm;
      }

      if (isFront && !isLow) {
        const km = mkMesh(isLeft ? 'knuckle_l' : 'knuckle_r', mainMat, false);
        if (km) {
          km.position.set(isLeft ? -0.06 : 0.06, 0, 0);
          steerGrp.add(km);
          this.knuckleMeshes[i] = km;
        }
      } else if (isFront) {
        this.knuckleMeshes[i] = null;
      }
    }

    // 3. Articulated Rider
    const riderLower = mkMesh('rider_lower', mainMat, true);
    if (riderLower) this.chassisGroup.add(riderLower);

    this.riderTorso = new THREE.Group();
    this.riderTorso.position.copy(TORSO_PIVOT);
    this.chassisGroup.add(this.riderTorso);
    const riderTorsoMesh = mkMesh('rider_torso', mainMat, true);
    if (riderTorsoMesh) this.riderTorso.add(riderTorsoMesh);

    this.riderHead = new THREE.Group();
    this.riderHead.position.copy(HEAD_OFFSET);
    this.riderTorso.add(this.riderHead);
    const riderHeadMesh = mkMesh('rider_head', mainMat, !isLow);
    if (riderHeadMesh) this.riderHead.add(riderHeadMesh);

    this.riderUArmL = mkMesh('rider_uarm_l', mainMat, !isLow);
    this.riderFArmL = mkMesh('rider_farm_l', mainMat, !isLow);
    this.riderUArmR = mkMesh('rider_uarm_r', mainMat, !isLow);
    this.riderFArmR = mkMesh('rider_farm_r', mainMat, !isLow);
    if (this.riderUArmL) this.chassisGroup.add(this.riderUArmL);
    if (this.riderFArmL) this.chassisGroup.add(this.riderFArmL);
    if (this.riderUArmR) this.chassisGroup.add(this.riderUArmR);
    if (this.riderFArmR) this.chassisGroup.add(this.riderFArmR);

    // 4. Optional Rear Passenger
    this.passengerGroup = new THREE.Group();
    this.passengerGroup.visible = this.hasPassenger;
    this.chassisGroup.add(this.passengerGroup);

    const passLower = mkMesh('pass_lower', mainMat, true);
    if (passLower) this.passengerGroup.add(passLower);

    this.passTorso = new THREE.Group();
    this.passTorso.position.copy(PASS_TORSO_PIVOT);
    this.passengerGroup.add(this.passTorso);
    const passTorsoMesh = mkMesh('pass_torso', mainMat, true);
    if (passTorsoMesh) this.passTorso.add(passTorsoMesh);

    this.passHead = new THREE.Group();
    this.passHead.position.copy(PASS_HEAD_OFFSET);
    this.passTorso.add(this.passHead);
    const passHeadMesh = mkMesh('pass_head', mainMat, !isLow);
    if (passHeadMesh) this.passHead.add(passHeadMesh);

    // 5. Volumetric Halogen Haze Cones & Ground-Conforming Sand-Sheen Card (ZERO THREE.Light!)
    const beamGeo = buildVolumetricBeamGeo(isLow);
    const beamMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uDay: U.uDay,
        uTime: U.uTime,
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vViewN;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vViewN = normalize(normalMatrix * normal);
          vViewDir = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uDay;
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vViewN;
        varying vec3 vViewDir;
        void main() {
          float lowLight = 1.0 - smoothstep(0.06, 0.80, uDay);
          if (lowLight < 0.004) discard;
          float u = vUv.x;
          float edge = pow(abs(dot(normalize(vViewN), normalize(vViewDir))), 1.75);
          float axial = smoothstep(0.0, 0.09, u) * exp(-2.55 * u) * (1.0 - smoothstep(0.75, 1.0, u));
          float mist = 0.92 + 0.08 * sin(u * 14.0 - uTime * 1.6 + vUv.y * 6.28318);
          float alpha = lowLight * edge * axial * mist * 0.28;
          vec3 col = mix(vec3(1.0, 0.93, 0.78), vec3(1.0, 0.82, 0.56), u);
          gl_FragColor = vec4(col * alpha, 1.0);
        }
      `,
    });
    beamMat.onBeforeCompile = (sh) => {
      fogUniforms(sh);
      injectClip(sh);
    };
    this._disposables.push(beamGeo, beamMat);
    this.beamMesh = new THREE.Mesh(beamGeo, beamMat);
    this.beamMesh.renderOrder = 5;
    this.chassisGroup.add(this.beamMesh);

    const poolGeo = buildSandPoolGeo(isLow);
    const poolMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      uniforms: {
        uDay: U.uDay,
        uBrake: this._uBrake,
      },
      vertexShader: /* glsl */ `
        varying vec2 vLocalXZ;
        void main() {
          vLocalXZ = position.xz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uDay;
        uniform float uBrake;
        varying vec2 vLocalXZ;
        float h12(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }
        float smoothNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(h12(i), h12(i + vec2(1.0, 0.0)), u.x),
            mix(h12(i + vec2(0.0, 1.0)), h12(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        void main() {
          float lowLight = 1.0 - smoothstep(0.05, 0.80, uDay);
          if (lowLight < 0.004) discard;
          vec3 glow = vec3(0.0);
          float z = vLocalXZ.y;
          float x = vLocalXZ.x;
          if (z > 0.7) {
            // Dual overlapping halogen ellipses spreading forward onto the beach sand
            float dF = z - 0.85;
            float spread = 0.25 + dF * 0.29;
            float lobeL = exp(-pow((x - 0.285 - dF * 0.045) / spread, 2.0));
            float lobeR = exp(-pow((x + 0.285 + dF * 0.045) / spread, 2.0));
            float reach = smoothstep(0.7, 1.45, z) * exp(-dF * 0.36) * (1.0 - smoothstep(6.2, 8.3, z));
            // Smooth continuous micro-ripple sheen (no blocky floor grid!)
            float ripple = 0.86 + 0.18 * smoothNoise(vLocalXZ * vec2(7.5, 12.0)) + 0.08 * smoothNoise(vLocalXZ * 29.0);
            float inten = (lobeL + lobeR) * reach * ripple * lowLight * 0.40;
            glow += vec3(1.0, 0.86, 0.58) * inten;
          } else if (z < -0.95) {
            // Subtle ruby tail-lamp reflection on sand behind rear tires
            float dB = -0.95 - z;
            float spreadB = 0.32 + dB * 0.35;
            float lobeB = exp(-pow((x - 0.23) / spreadB, 2.0)) + exp(-pow((x + 0.23) / spreadB, 2.0));
            float reachB = smoothstep(-0.95, -1.2, z) * exp(-dB * 1.45) * (1.0 - smoothstep(-1.9, -2.28, z));
            float rInten = lobeB * reachB * (lowLight * 0.17 + uBrake * 0.20);
            glow += vec3(0.95, 0.10, 0.05) * rInten;
          }
          if (dot(glow, glow) < 1e-6) discard;
          gl_FragColor = vec4(glow, 1.0);
        }
      `,
    });
    poolMat.userData.decal = true;
    this._disposables.push(poolGeo, poolMat);
    this.poolMesh = new THREE.Mesh(poolGeo, poolMat);
    this.poolMesh.frustumCulled = false;
    this.poolMesh.renderOrder = 4;
    this.root.add(this.poolMesh);

    // 6. Pre-create Closed-Form Ballistic Sand Spray (THREE.InstancedMesh of fine quartz sand plumes)
    const sprayCount = isLow ? 48 : 168;
    const sprayGeo = isLow ? new THREE.TetrahedronGeometry(0.015, 0) : new THREE.IcosahedronGeometry(0.0135, 0);
    const sprayMat = new THREE.MeshStandardMaterial({
      color: 0xdccfb7,
      roughness: 0.94,
      metalness: 0.0,
    });
    patchMaterial(sprayMat, {
      key: isLow ? 'fw_spray_low' : 'fw_spray_high',
      caustics: 0,
      fragDiffuse: isLow ? '' : 'diffuseColor.rgb *= 0.90 + 0.18 * hash13(floor(vWPos * 22.0));',
    });
    this._disposables.push(sprayGeo, sprayMat);

    this.sandSpray = new THREE.InstancedMesh(sprayGeo, sprayMat, sprayCount);
    this.sandSpray.frustumCulled = false;
    this.sandSpray.castShadow = false;
    this.sandSpray.receiveShadow = false;
    this.object.add(this.sandSpray);

    // Deterministic per-slot spray schedule (pre-allocated Float32Array, 6 floats per slot)
    const slots = new Float32Array(sprayCount * 6);
    const srnd = mulberry32(0x51a7f00d);
    for (let i = 0; i < sprayCount; i++) {
      const o = i * 6;
      slots[o] = i % 4;                     // wheel index 0..3
      slots[o + 1] = 0.28 + 0.30 * srnd();  // cycle period T_i (seconds)
      slots[o + 2] = srnd();                // normalized phase 0..1
      slots[o + 3] = srnd();                // burst threshold (0..0.48 baseline, 0.48..1.0 swerve rooster-tail!)
      slots[o + 4] = 0.55 + 0.95 * srnd();  // fine-to-medium sand clump size
      slots[o + 5] = (srnd() - 0.5) * 2.0;  // lateral spread factor
    }
    this._spraySlots = slots;

    // Initialize zero-scaled matrices cleanly
    _spScale.set(0, 0, 0);
    _spMat.compose(_spPos.set(0, 0, 0), _spQuat.identity(), _spScale);
    for (let i = 0; i < sprayCount; i++) {
      this.sandSpray.setMatrixAt(i, _spMat);
    }
    this.sandSpray.instanceMatrix.needsUpdate = true;

    this.loaded = true;
    return this;
  }

  setScale(nextScale) {
    if (!(nextScale > 0)) return;
    this.scale = nextScale;
    this.root.scale.setScalar(this.scale);
    if (!this._explicitSpeed) {
      this.baseSpeed = this._speedPerScale * this.scale;
      this.duration = this.totalDist / Math.max(this.baseSpeed, 1e-4);
    }
    this.state.hitRadius = HIT_RADIUS_M * this.scale;
    const ww = TIRE_WIDTH_M * this.scale;
    for (let i = 0; i < 4; i++) this.state.wheels[i].width = ww;
  }

  start({ seed = 1, t0 = 0, from, to, speed, passenger, loop = false } = {}) {
    this.seed = seed >>> 0;
    this.t0 = Number(t0) || 0;
    this.loop = Boolean(loop);

    const [fx, fz] = parseXZ(from, -60, 28);
    const [tx, tz] = parseXZ(to, 60, 28);
    this.fromX = fx;
    this.fromZ = fz;
    this.toX = tx;
    this.toZ = tz;

    const dx = tx - fx;
    const dz = tz - fz;
    const dist = Math.hypot(dx, dz);
    this.totalDist = Math.max(dist, 0.01);
    this.dirBaseX = dist > 1e-5 ? dx / dist : 0;
    this.dirBaseZ = dist > 1e-5 ? dz / dist : 1;
    // Rightward perpendicular in XZ (+1 side): dir x Up = (-dz, 0, dx)
    this.rightBaseX = -this.dirBaseZ;
    this.rightBaseZ = this.dirBaseX;

    const rnd = mulberry32(this.seed ^ 0x9e3779b9);
    const passRoll = rnd();
    this.hasPassenger = passenger !== undefined ? Boolean(passenger) : passRoll < 0.4;

    // Subtle human patrol micro-wander (meters, scaled by this.scale in _evalPath)
    this.wandA1 = 0.20 + 0.24 * rnd();
    this.wandW1 = 0.38 + 0.34 * rnd();
    this.wandP1 = rnd() * TAU;
    this.wandA2 = 0.08 + 0.14 * rnd();
    this.wandW2 = 0.95 + 0.65 * rnd();
    this.wandP2 = rnd() * TAU;
    this.wandSpeedAmp = 0.10 + 0.14 * rnd();
    this.wandSpeedFreq = 1.0 + Math.floor(rnd() * 3);

    if (speed !== undefined && speed !== null) {
      this._explicitSpeed = true;
      this.baseSpeed = Math.max(Number(speed) || 0.01, 0.01);
      this._speedPerScale = this.baseSpeed / Math.max(this.scale, 1e-4);
    } else {
      this._explicitSpeed = false;
      this._speedPerScale = 5.05 + 0.30 * rnd();
      this.baseSpeed = this._speedPerScale * this.scale;
    }
    this.duration = this.totalDist / Math.max(this.baseSpeed, 1e-4);

    // Sync passenger vs strapped cooler visibility
    if (this.passengerGroup) this.passengerGroup.visible = this.hasPassenger;
    if (this.coolerMesh) this.coolerMesh.visible = !this.hasPassenger;

    this.swerveActive = false;
    this._started = true;
    this.state.active = true;
    this.state.hitRadius = HIT_RADIUS_M * this.scale;
    const ww = TIRE_WIDTH_M * this.scale;
    for (let i = 0; i < 4; i++) this.state.wheels[i].width = ww;
    this.object.visible = true;
    return this;
  }

  swerve({ t, side = 1, amount = 1 } = {}) {
    this.swerveActive = true;
    this.swerveT0 = t !== undefined ? Number(t) : this.lastTime;
    this.swerveSide = side < 0 ? -1 : 1;
    this.swerveAmount = Math.max(0, Number(amount) ?? 1);
    return this;
  }

  stop() {
    this._started = false;
    this.state.active = false;
    this.state.speed = 0;
    for (let i = 0; i < 4; i++) this.state.wheels[i].onGround = false;
    this.object.visible = false;
    return this;
  }

  _evalPath(time, out) {
    if (!this._started) {
      out.active = false;
      return out;
    }
    const S = this.scale;
    const V = this._explicitSpeed ? this.baseSpeed : this._speedPerScale * S;
    const T = this.totalDist / Math.max(V, 1e-4);
    let elapsed = time - this.t0;

    if (this.loop) {
      elapsed = ((elapsed % T) + T) % T;
    } else if (elapsed < 0 || elapsed > T) {
      out.active = false;
      return out;
    }

    out.active = true;
    const u = clamp(elapsed / T, 0, 1);
    const sinPiU = Math.sin(Math.PI * u);
    const cosPiU = Math.cos(Math.PI * u);

    // Along-track distance & speed with gentle human throttle variation
    const spAng = TAU * this.wandSpeedFreq * u;
    const spAmpW = this.wandSpeedAmp * S;
    const sAlong = u * this.totalDist + spAmpW * Math.sin(spAng) * sinPiU;
    const dsDt = V + (spAmpW / T) * (TAU * this.wandSpeedFreq * Math.cos(spAng) * sinPiU + Math.PI * Math.sin(spAng) * cosPiU);

    // Seeded path micro-wander (tapered smoothly to 0 at endpoints so from/to are exact)
    const ph1 = elapsed * this.wandW1 + this.wandP1;
    const ph2 = elapsed * this.wandW2 + this.wandP2;
    const rawW = (this.wandA1 * Math.sin(ph1) + this.wandA2 * Math.sin(ph2)) * S;
    const dRawW = (this.wandA1 * this.wandW1 * Math.cos(ph1) + this.wandA2 * this.wandW2 * Math.cos(ph2)) * S;
    const d2RawW = (-this.wandA1 * this.wandW1 * this.wandW1 * Math.sin(ph1) - this.wandA2 * this.wandW2 * this.wandW2 * Math.sin(ph2)) * S;

    const dEnv = (Math.PI / T) * cosPiU;
    const d2Env = -(Math.PI * Math.PI / (T * T)) * sinPiU;
    const wLat = rawW * sinPiU;
    const dwLat = dRawW * sinPiU + rawW * dEnv;
    const d2wLat = d2RawW * sinPiU + 2 * dRawW * dEnv + rawW * d2Env;

    // Closed-form C2 quintic S-curve avoidance swerve (+side = right, -side = left)
    let sLat = 0, dsLat = 0, d2sLat = 0, slip = 0, braking = 0;
    if (this.swerveActive) {
      const tau = time - this.swerveT0;
      if (tau > 0 && tau < SWERVE_T_END) {
        const A = 1.85 * this.swerveAmount * S * this.swerveSide;
        if (tau < SWERVE_T_OUT) {
          const s = tau / SWERVE_T_OUT;
          sLat = A * q5(s);
          dsLat = (A / SWERVE_T_OUT) * dq5(s);
          d2sLat = (A / (SWERVE_T_OUT * SWERVE_T_OUT)) * d2q5(s);
          slip = Math.sin(Math.PI * s) * clamp(this.swerveAmount, 0, 1.6);
          braking = smoothstep(0, 0.22, s) * (1 - smoothstep(0.55, 1.0, s)) * clamp(this.swerveAmount, 0, 1.4);
        } else if (tau < SWERVE_T_HOLD) {
          // Subtle loose-sand oversteer settle ripple at peak lateral clearance
          const sh = (tau - SWERVE_T_OUT) / (SWERVE_T_HOLD - SWERVE_T_OUT);
          const settle = 0.045 * A * Math.sin(Math.PI * sh) * Math.sin(Math.PI * sh);
          sLat = A + settle;
          dsLat = (0.045 * A * Math.PI / (SWERVE_T_HOLD - SWERVE_T_OUT)) * Math.sin(2 * Math.PI * sh);
          d2sLat = (0.09 * A * Math.PI * Math.PI / ((SWERVE_T_HOLD - SWERVE_T_OUT) ** 2)) * Math.cos(2 * Math.PI * sh);
          slip = 0.35 * (1 - sh) * clamp(this.swerveAmount, 0, 1.6);
        } else {
          const dur = SWERVE_T_END - SWERVE_T_HOLD;
          const s = (tau - SWERVE_T_HOLD) / dur;
          sLat = A * (1 - q5(s));
          dsLat = -(A / dur) * dq5(s);
          d2sLat = -(A / (dur * dur)) * d2q5(s);
          slip = 0.45 * Math.sin(Math.PI * s) * clamp(this.swerveAmount, 0, 1.6);
        }
      }
    }

    const lat = wLat + sLat;
    const dLat = dwLat + dsLat;
    const d2Lat = d2wLat + d2sLat;

    // Subtle speed scrub when cutting hard into deep sand during swerve
    const speedScrub = 1 - 0.14 * braking;
    const vx = (this.dirBaseX * dsDt + this.rightBaseX * dLat) * speedScrub;
    const vz = (this.dirBaseZ * dsDt + this.rightBaseZ * dLat) * speedScrub;
    const spd = Math.max(Math.hypot(vx, vz), 1e-4);

    out.x = this.fromX + this.dirBaseX * sAlong + this.rightBaseX * lat;
    out.z = this.fromZ + this.dirBaseZ * sAlong + this.rightBaseZ * lat;
    out.dx = vx / spd;
    out.dz = vz / spd;
    // Driver-left unit perpendicular (+X in vehicle space): Up x dir = (dz, -dx)
    out.lx = out.dz;
    out.lz = -out.dx;
    out.yaw = Math.atan2(out.dx, out.dz);
    out.speed = spd;
    out.dist = sAlong;
    // Lateral acceleration toward driver-left (+X)
    const ax = this.rightBaseX * d2Lat;
    const az = this.rightBaseZ * d2Lat;
    out.aLeft = ax * out.lx + az * out.lz;
    out.swerveSlip = slip;
    out.braking = braking;
    return out;
  }

  update(dt, time, camera) {
    this.lastTime = time;
    const S = this.scale;
    this.root.scale.setScalar(S);
    this.state.hitRadius = HIT_RADIUS_M * S;
    const tireW = TIRE_WIDTH_M * S;

    const P = this._evalPath(time, _pathNow);
    if (!P.active) {
      this.state.active = false;
      this.state.speed = 0;
      for (let i = 0; i < 4; i++) {
        this.state.wheels[i].width = tireW;
        this.state.wheels[i].onGround = false;
      }
      this.object.visible = false;
      return;
    }

    this.state.active = true;
    this.object.visible = true;
    this._uBrake.value = P.braking;

    // 1. Sample real sand height independently at all 4 wheel contact patches (FL, FR, RL, RR)
    let gSum = 0;
    for (let i = 0; i < 4; i++) {
      const wxM = WHEEL_LOCAL[i][0];
      const wzM = WHEEL_LOCAL[i][1];
      const wx = P.x + (P.lx * wxM + P.dx * wzM) * S;
      const wz = P.z + (P.lz * wxM + P.dz * wzM) * S;
      const gy = beachY(wx, wz);
      _wheelGround[i] = gy;
      gSum += gy;
      const wState = this.state.wheels[i];
      wState.x = wx;
      wState.z = wz;
      wState.width = tireW;
    }
    const gMean = gSum * 0.25;

    // Closed-form sprung mass impulse response via 2 lookback path samples (pure function of time!)
    const p1 = this._evalPath(Math.max(this.t0, time - 0.11), _pathLag1);
    const p2 = this._evalPath(Math.max(this.t0, time - 0.22), _pathLag2);
    const gC0 = beachY(P.x, P.z);
    const gC1 = p1.active ? beachY(p1.x, p1.z) : gC0;
    const gC2 = p2.active ? beachY(p2.x, p2.z) : gC1;

    // Sprung mass bounce & pitch impulse in meters
    const bounceImpulseM = clamp(((gC1 - gC0) * 0.42 + (gC1 - 0.5 * (gC0 + gC2)) * 0.65) / S, -0.055, 0.055);
    const engineVibM = 0.0018 * Math.sin(time * 47.0 + this.seed) + 0.0022 * Math.sin((P.dist / (0.12 * S)) * TAU);

    this.object.position.set(P.x, gMean, P.z);
    this.object.rotation.set(0, P.yaw, 0);

    this.state.pos.set(P.x, gMean, P.z);
    this.state.dir.set(P.dx, 0, P.dz);
    this.state.speed = P.speed;

    if (!this.loaded) {
      for (let i = 0; i < 4; i++) this.state.wheels[i].onGround = true;
      return;
    }

    // 2. Derive chassis pitch, roll, sprung heave, steering angle, and per-wheel suspension travel
    for (let i = 0; i < 4; i++) {
      _wheelHm[i] = (_wheelGround[i] - gMean) / S;
    }
    const hFront = 0.5 * (_wheelHm[0] + _wheelHm[1]);
    const hRear = 0.5 * (_wheelHm[2] + _wheelHm[3]);
    const hLeft = 0.5 * (_wheelHm[0] + _wheelHm[2]);
    const hRight = 0.5 * (_wheelHm[1] + _wheelHm[3]);

    // Terrain plane pitch & roll + centrifugal roll + braking nose-dive + passenger rear squat
    const terrainPitch = -Math.atan2(hFront - hRear, HALF_WB * 2);
    const terrainRoll = Math.atan2(hLeft - hRight, HALF_TRACK * 2);
    const aLeftM = P.aLeft / S;
    const centrifugalRoll = clamp(aLeftM * 0.0145, -0.145, 0.145);
    const brakeDivePitch = P.braking * 0.052 + clamp((gC1 - gC0) / S, -0.04, 0.04) * 0.55;
    const passengerTrimPitch = this.hasPassenger ? -0.016 : 0.0;
    const passengerSquatM = this.hasPassenger ? -0.014 : 0.0;

    const chassisPitch = terrainPitch + brakeDivePitch + passengerTrimPitch;
    const chassisRoll = terrainRoll + centrifugalRoll;
    const chassisHeaveM = bounceImpulseM + engineVibM + passengerSquatM;

    this.chassisGroup.position.set(0, chassisHeaveM, 0);
    this.chassisGroup.rotation.set(chassisPitch, 0, chassisRoll);

    // Front wheel steering angle: Ackermann curvature + loose-sand slip angle during swerves
    const spdM = P.speed / S;
    const ackermann = Math.atan2(HALF_WB * 2 * aLeftM, Math.max(spdM * spdM, 1.5));
    const sandSlipSteer = aLeftM * 0.016;
    const steerAngle = clamp(ackermann + sandSlipSteer, -0.48, 0.48);

    // Wheel rolling angle (pure closed-form function of distance traveled!)
    const wheelSpin = P.dist / (TIRE_R_ROLL * S);

    for (let i = 0; i < 4; i++) {
      const wxM = WHEEL_LOCAL[i][0];
      const wzM = WHEEL_LOCAL[i][1];
      // Sprung chassis height at corner i relative to neutral ground
      const sprungCornerM = chassisHeaveM - wzM * Math.sin(chassisPitch) + wxM * Math.sin(chassisRoll);
      const groundCornerM = _wheelHm[i];
      const rawTravel = groundCornerM - sprungCornerM;

      // Check whether wheel remains planted on sand or droops off a sharp crest
      const onGround = rawTravel >= -MAX_DROOP_M;
      this.state.wheels[i].onGround = onGround;

      const clampedTravel = clamp(rawTravel, -MAX_DROOP_M, MAX_COMP_M);
      const hubYM = sprungCornerM + clampedTravel + TIRE_R_ROLL;

      const wGrp = this.wheelSteerGroups[i];
      if (wGrp) {
        wGrp.position.y = hubYM;
        if (i < 2) {
          // Slight outer/inner Ackermann differential on front wheels
          const ackFactor = (steerAngle * wxM > 0) ? 1.07 : 0.94;
          wGrp.rotation.y = steerAngle * ackFactor;
        }
      }
      const wMesh = this.wheelSpinMeshes[i];
      if (wMesh) {
        // Extra rear wheel spin slip during high-G sand swerve
        const slipSpin = i >= 2 ? P.swerveSlip * 0.65 * Math.sin(time * 18.0) : 0;
        wMesh.rotation.x = wheelSpin + slipSpin;
      }

      // Articulate double A-arm & coil shock on High tier
      const susp = this.suspMeshes[i];
      if (susp) {
        const sgn = SUSP_PIVOTS[i][3];
        susp.rotation.z = sgn * Math.atan2(clampedTravel, 0.27);
      }
    }

    // 3. Steer Handlebars & Articulate Rider (Torso Lean, Head Look, 2-Bone Arm IK to Grips!)
    if (this.handlebarsHolder) {
      this.handlebarsHolder.rotation.y = steerAngle;
    }

    // Compute exact steered left & right grip centers in chassisGroup meter space
    _steerYawQuat.setFromAxisAngle(_v2.set(0, 1, 0), steerAngle);
    _grL.copy(GRIP_NEUTRAL_L).sub(STEER_PIVOT).applyQuaternion(_steerRakeInv).applyQuaternion(_steerYawQuat).applyQuaternion(_steerRakeQuat).add(STEER_PIVOT);
    _grR.copy(GRIP_NEUTRAL_R).sub(STEER_PIVOT).applyQuaternion(_steerRakeInv).applyQuaternion(_steerYawQuat).applyQuaternion(_steerRakeQuat).add(STEER_PIVOT);

    // Rider leans INTO the turn (opposite centrifugal chassis roll) and braces forward on swerves
    const riderLeanRoll = clamp(-aLeftM * 0.030 - centrifugalRoll * 0.65, -0.26, 0.26);
    const riderLeanPitch = clamp(P.braking * 0.07 - bounceImpulseM * 1.1, -0.10, 0.12);
    const riderTorsoYaw = clamp(steerAngle * 0.22, -0.14, 0.14);

    if (this.riderTorso) {
      this.riderTorso.rotation.set(riderLeanPitch, riderTorsoYaw, riderLeanRoll);
      _euler.set(riderLeanPitch, riderTorsoYaw, riderLeanRoll);
      _torsoQuat.setFromEuler(_euler);
    }
    if (this.riderHead) {
      this.riderHead.rotation.set(
        -riderLeanPitch * 0.45 + 0.03 * Math.sin(time * 2.3 + this.seed),
        clamp(steerAngle * 0.48, -0.28, 0.28),
        -riderLeanRoll * 0.38
      );
    }

    // Transform shoulder sockets by riderTorso rotation and solve closed-form 2-bone IK to grips
    _shL.copy(SHOULDER_REL_L).applyQuaternion(_torsoQuat).add(TORSO_PIVOT);
    _shR.copy(SHOULDER_REL_R).applyQuaternion(_torsoQuat).add(TORSO_PIVOT);
    solveTwoBoneIK(_shL, _grL, 1, _elL);
    solveTwoBoneIK(_shR, _grR, -1, _elR);

    _upHint.set(0, 1, 0);
    if (this.riderUArmL && this.riderFArmL) {
      aimSegmentAlongZ(this.riderUArmL, _shL, _elL, _upHint);
      aimSegmentAlongZ(this.riderFArmL, _elL, _grL, _upHint);
    }
    if (this.riderUArmR && this.riderFArmR) {
      aimSegmentAlongZ(this.riderUArmR, _shR, _elR, _upHint);
      aimSegmentAlongZ(this.riderFArmR, _elR, _grR, _upHint);
    }

    // Optional passenger subtle lean (kept anchored so hands stay planted on side grab rails during swerves)
    if (this.hasPassenger && this.passengerGroup) {
      this.passengerGroup.visible = true;
      if (this.passTorso) {
        this.passTorso.rotation.set(
          riderLeanPitch * 0.22 + 0.015 * Math.sin(time * 3.1 + 1.4),
          riderTorsoYaw * 0.25,
          riderLeanRoll * 0.15
        );
      }
      if (this.passHead) {
        this.passHead.rotation.set(
          -riderLeanPitch * 0.20,
          clamp(steerAngle * 0.38, -0.24, 0.24) + 0.04 * Math.sin(time * 1.1 + this.seed),
          -riderLeanRoll * 0.12
        );
      }
    }

    // 4. Conform Ground Sand-Sheen Headlight/Taillight Pool to Real 3D Beach Contour in Low Light
    const isDark = U.uDay.value < 0.82;
    if (this.beamMesh) this.beamMesh.visible = isDark;
    if (this.poolMesh) {
      this.poolMesh.visible = isDark;
      if (isDark) {
        const posAttr = this.poolMesh.geometry.attributes.position;
        const baseXZ = this.poolMesh.geometry.userData.baseXZ;
        const arr = posAttr.array;
        const nVerts = posAttr.count;
        for (let k = 0; k < nVerts; k++) {
          const lx = baseXZ[k * 2];
          const lz = baseXZ[k * 2 + 1];
          const wx = P.x + (P.lx * lx + P.dx * lz) * S;
          const wz = P.z + (P.lz * lx + P.dz * lz) * S;
          arr[k * 3 + 1] = (beachY(wx, wz) - gMean) / S + 0.018;
        }
        posAttr.needsUpdate = true;
      }
    }

    // 5. Update Deterministic Closed-Form Ballistic Sand Spray (100% pure function of time!)
    if (this.sandSpray && this._spraySlots) {
      const slots = this._spraySlots;
      const count = this.sandSpray.count;
      const grav = 9.81 * S;
      const cosNegYaw = Math.cos(-P.yaw);
      const sinNegYaw = Math.sin(-P.yaw);

      for (let i = 0; i < count; i++) {
        const o = i * 6;
        const wIdx = slots[o] | 0;
        const period = slots[o + 1];
        const phase = slots[o + 2] * period;
        const thresh = slots[o + 3];
        const sizeMul = slots[o + 4];
        const spreadSeed = slots[o + 5];

        const cyc = Math.floor((time - this.t0 + phase) / period);
        const tEmit = cyc * period - phase + this.t0;
        const age = time - tEmit;

        // Evaluate ATV state at exact emission instant tEmit
        const PE = this._evalPath(tEmit, _pathEmit);
        // Baseline spray uses slots with thresh < 0.45; higher slots burst alive during swerve slip!
        const activeLimit = 0.44 + PE.swerveSlip * 0.56;
        if (!PE.active || age < 0 || age >= period || thresh > activeLimit || PE.speed < 0.4 * S) {
          _spScale.set(0, 0, 0);
          _spMat.compose(_spPos.set(0, -10, 0), _spQuat.identity(), _spScale);
          this.sandSpray.setMatrixAt(i, _spMat);
          continue;
        }

        const rA = hashCycle(i, cyc, this.seed);
        const rB = hashCycle(i + 193, cyc, this.seed);

        // Emission origin: rear-bottom contact patch of wheel wIdx at tEmit
        const wxM = WHEEL_LOCAL[wIdx][0] + spreadSeed * 0.085;
        const wzM = WHEEL_LOCAL[wIdx][1] - 0.17;
        const emitX = PE.x + (PE.lx * wxM + PE.dx * wzM) * S;
        const emitZ = PE.z + (PE.lz * wxM + PE.dz * wzM) * S;
        const emitY = beachY(emitX, emitZ) + 0.03 * S;

        // Tangential backward + upward lug fling + outward centrifugal rooster-tail on swerve!
        const backSpeed = PE.speed * (0.28 + 0.44 * rA) + PE.swerveSlip * 1.4 * S;
        const upSpeed = (1.35 + 2.05 * rB + PE.swerveSlip * 1.65) * S * (wIdx >= 2 ? 1.12 : 0.88);
        const latFling = (spreadSeed * 0.65 - clamp(PE.aLeft / S, -6, 6) * 0.24) * S;

        const vxW = -PE.dx * backSpeed + PE.lx * latFling;
        const vzW = -PE.dz * backSpeed + PE.lz * latFling;

        // Analytic air-drag integral (1 - exp(-k*age))/k
        const drag = (1 - Math.exp(-2.4 * age)) / 2.4;
        const wx = emitX + vxW * drag;
        const wz = emitZ + vzW * drag;
        let wy = emitY + upSpeed * drag - 0.5 * grav * age * age;

        const life = age / period;
        const floorY = beachY(wx, wz);
        if (wy < floorY - 0.02 * S) {
          _spScale.set(0, 0, 0);
          _spMat.compose(_spPos.set(0, -10, 0), _spQuat.identity(), _spScale);
          this.sandSpray.setMatrixAt(i, _spMat);
          continue;
        }

        // Convert world (wx, wy, wz) into this.object local coordinates (unscaled world units)
        const dxObj = wx - P.x;
        const dyObj = wy - gMean;
        const dzObj = wz - P.z;
        const locX = dxObj * cosNegYaw + dzObj * sinNegYaw;
        const locZ = -dxObj * sinNegYaw + dzObj * cosNegYaw;

        const env = smoothstep(0.0, 0.14, life) * (1 - smoothstep(0.45, 1.0, life));
        const sc = S * sizeMul * env * (0.85 + 0.55 * PE.swerveSlip);
        _spPos.set(locX, dyObj, locZ);
        _euler.set(age * 7.0 + rA * 6.0, age * 5.0 + rB * 6.0, rA * 3.0);
        _spQuat.setFromEuler(_euler);
        _spScale.set(sc * 1.15, sc * 0.85, sc * 1.35);
        _spMat.compose(_spPos, _spQuat, _spScale);
        this.sandSpray.setMatrixAt(i, _spMat);
      }
      this.sandSpray.instanceMatrix.needsUpdate = true;
    }
  }

  dispose() {
    this.stop();
    this._clearTierVisuals();
    if (this.object.parent) {
      this.object.parent.remove(this.object);
    }
  }
}

export default FourWheeler;
