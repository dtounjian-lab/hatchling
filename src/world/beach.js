// Beach dressing: dune grass, driftwood (solid obstacles), decorative seagrass
// meadows in the shallows, the nest pit decal and the magnetic "home" shimmer.
import * as THREE from 'three';
import { std, U, patchMaterial } from '../core/shared.js';
import { Assets } from '../core/assets.js';
import { setSkyline } from './skyfx.js';
import { groundHeight, WORLD } from './terrain.js';
import { rand, fbm2, mulberry32 } from '../core/util.js';
import { simplified, simplifierReady } from '../core/simplify.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();

function tuftGeo(blades, h, w) {
  const pos = [];
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2 + Math.random();
    const lean = 0.15 + Math.random() * 0.35;
    const hh = h * (0.6 + Math.random() * 0.5);
    const ox = Math.cos(a) * 0.05, oz = Math.sin(a) * 0.05;
    const tx = ox + Math.cos(a) * lean * hh, tz = oz + Math.sin(a) * lean * hh;
    const px = -Math.sin(a) * w, pz = Math.cos(a) * w;
    // two tris: a tapered blade
    pos.push(ox - px, 0, oz - pz, ox + px, 0, oz + pz, tx, hh, tz);
    pos.push(ox + px, 0, oz + pz, ox - px, 0, oz - pz, tx, hh, tz);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

export function createBeach(scene) {
  const group = new THREE.Group();
  scene.add(group);
  const sway = (amt, sp) => /* glsl */ `
    { float hh = max(position.y, 0.0); vec3 ip = vec3(instanceMatrix[3].x, 0.0, instanceMatrix[3].z);
      float ph = uTime * ${sp} + ip.x * 0.3 + ip.z * 0.2;
      transformed.x += sin(ph) * hh * ${amt}; transformed.z += cos(ph * 1.3) * hh * ${amt * 0.5}; }`;

  // Dune grass (sea oats)
  const grassMat = std({ color: 0xffffff, roughness: 0.9, side: THREE.DoubleSide }, { key: 'dunegrass', caustics: 0, vertexTransform: sway(0.12, 1.1) });
  const grass = new THREE.InstancedMesh(tuftGeo(9, 1.6, 0.05), grassMat, 420);
  const c = new THREE.Color();
  let n = 0;
  for (let i = 0; i < 2000 && n < 420; i++) {
    const x = rand(-150, 150), z = rand(84, 150);
    if (fbm2(x * 0.05, z * 0.05) < -0.1) continue;
    _p.set(x, groundHeight(x, z) - 0.05, z);
    _q.setFromEuler(_e.set(0, rand(0, 6.28), 0));
    const sc = rand(0.8, 2.2);
    _m.compose(_p, _q, _s.set(sc, sc * rand(0.8, 1.5), sc));
    grass.setMatrixAt(n, _m);
    grass.setColorAt(n, c.set(['#6f7a4a', '#8a8a55', '#5b6a45'][n % 3]));
    n++;
  }
  grass.count = n;
  grass.computeBoundingSphere();
  group.add(grass);

  // Driftwood: obstacles on the run
  const woodMat = std({ color: 0x8a7a66, roughness: 0.9 }, {
    key: 'wood', caustics: 0,
    fragDiffuse: 'diffuseColor.rgb *= 0.75 + 0.35 * vnoise(vec2(vObj.y * 30.0, atan(vObj.x, vObj.z) * 3.0));',
  });
  const logGeo = new THREE.CylinderGeometry(0.3, 0.34, 1, 12, 12);
  {
    const p = logGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const n = 1 + 0.12 * Math.sin(y * 9 + Math.atan2(z, x) * 3) + 0.08 * Math.sin(y * 23);
      const taper = 1 - Math.pow(Math.abs(y) * 2, 4) * 0.35;
      p.setXYZ(i, x * n * taper + Math.sin(y * 3) * 0.04, y, z * n * taper * 0.85 + Math.cos(y * 2.5) * 0.05);
    }
    logGeo.computeVertexNormals();
  }
  logGeo.rotateZ(Math.PI / 2);
  const logs = [
    [-3.5, 44, 6.5, 0.4], [4.8, 31, 5.0, -0.5], [-6, 20, 7, 0.2], [2.4, 12, 4.2, 1.2], [9, 52, 8, -0.2], [-10, 36, 5.5, 0.9],
  ];
  const obstacles = [];
  // (driftwood is now scanned: see Landmarks in debris.js)

  // Decorative seagrass meadows in the shallows and reef sand
  const sgMat = std({ color: 0xffffff, roughness: 0.7, side: THREE.DoubleSide }, { key: 'seagrassDecor', caustics: 0.9, vertexTransform: sway(0.35, 1.4) });
  const sg = new THREE.InstancedMesh(tuftGeo(7, 0.7, 0.025), sgMat, 1600);
  n = 0;
  for (let i = 0; i < 12000 && n < 1600; i++) {
    const z = rand(-260, -18), x = rand(-120, 120);
    if (fbm2(x * 0.03 + 11, z * 0.03) < 0.12) continue;
    _p.set(x, groundHeight(x, z) - 0.05, z);
    _q.setFromEuler(_e.set(0, rand(0, 6.28), 0));
    const sc = rand(0.8, 2.0);
    _m.compose(_p, _q, _s.set(sc, sc, sc));
    sg.setMatrixAt(n, _m);
    sg.setColorAt(n, c.set(['#4f9a4a', '#6aa84f', '#3f8a55'][n % 3]).offsetHSL(0, 0, rand(-0.05, 0.05)));
    n++;
  }
  sg.count = n;
  sg.computeBoundingSphere();
  group.add(sg);

  // Nest pit decal (used when digging) and the home shimmer column
  const pitMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uA: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform float uA; varying vec2 vUv; void main(){ float d = length(vUv - 0.5) * 2.0; float a = smoothstep(1.0, 0.3, d) * uA; gl_FragColor = vec4(vec3(0.06,0.05,0.04), a * 0.8); }',
  });
  pitMat.userData.decal = true;
  const pit = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), pitMat);
  pit.rotation.x = -Math.PI / 2;
  pit.renderOrder = 3;
  pit.visible = false;
  group.add(pit);

  const shimmerMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: U.uTime, uA: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    // (a low warm glow over the place, and sparks of gold that rise out of it and go out. It was a tall white beam cut into slices)
    fragmentShader: /* glsl */ `uniform float uTime; uniform float uA; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){
        float x = abs(vUv.x - 0.5) * 2.0, y = vUv.y, up = exp(-y * 5.5) * (1.0 - smoothstep(0.55, 0.9, y)), wide = exp(-x * x * (4.0 + 5.0 * y));
        float glow = wide * up * smoothstep(0.0, 0.07, y) * (0.86 + 0.14 * sin(uTime * 0.9 + vUv.x * 5.0 + y * 7.0)) * smoothstep(1.0, 0.75, x);
        vec2 g = vec2(vUv.x * 9.0 + 0.35 * sin(uTime * 0.7 + y * 9.0), y * 30.0); float cl = h(vec2(floor(g.x), 4.0)); g.y = g.y * (0.8 + 0.5 * cl) + cl * 17.0 - uTime * (0.6 + 0.7 * cl);
        vec2 c = floor(g), f = fract(g) - 0.5;
        float r = h(c), spark = step(0.72, r) * smoothstep(0.2, 0.0, length(f + 0.6 * (vec2(h(c + 3.1), h(c + 7.7)) - 0.5))) * (0.5 + 0.5 * sin(uTime * (2.0 + 4.0 * r) + r * 40.0));
        spark *= smoothstep(1.0, 0.4, x) * (1.0 - smoothstep(0.25, 0.72, y)) * smoothstep(0.0, 0.05, y);
        gl_FragColor = vec4((vec3(1.0, 0.56, 0.2) * glow * 0.62 + vec3(1.0, 0.76, 0.4) * spark * 1.5) * uA, 1.0); }`,
  });
  const shimmer = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 9), shimmerMat);
    pl.position.y = 4.5;
    pl.rotation.y = (i / 3) * Math.PI;
    shimmer.add(pl);
  }
  shimmer.position.set(WORLD.nest.x, groundHeight(WORLD.nest.x, WORLD.nest.z), WORLD.nest.z);
  shimmer.visible = false;
  group.add(shimmer);

  // ---------------------------------------------------------------- Casey Key homes on stilts
  const houseParts = [];
  const body = new THREE.BoxGeometry(1, 1, 1, 1, 1, 1);
  body.translate(0, 0.5, 0);
  houseParts.push(body.toNonIndexed());
  for (const [sx, sz] of [[-0.42, -0.42], [0.42, -0.42], [-0.42, 0.42], [0.42, 0.42]]) {
    const st = new THREE.BoxGeometry(0.05, 0.4, 0.05);
    st.translate(sx, -0.2, sz);
    houseParts.push(st.toNonIndexed());
  }
  const houseGeo = mergeGeometries(houseParts.map((g) => { g.deleteAttribute('uv'); return g; }));
  houseGeo.computeVertexNormals();
  const houseMat = std({ color: 0xffffff, roughness: 0.85 }, {
    key: 'house', caustics: 0,
    vertexHead: 'varying vec2 vSeed;',
    vertexTransform: 'vSeed = instanceMatrix[3].xz;',
    fragHead: 'varying vec2 vSeed;',
    fragEmissive: /* glsl */ `
      {
        // windows on the Gulf-facing and side walls, some lit
        vec3 n = normalize(vWNrm);
        float front = step(0.5, abs(n.z)) + step(0.5, abs(n.x));
        vec2 w = abs(n.z) > 0.5 ? vec2(vObj.x, vObj.y) : vec2(vObj.z, vObj.y);
        vec2 cell = floor(w * vec2(5.0, 3.0));
        vec2 f = fract(w * vec2(5.0, 3.0));
        float win = step(0.25, f.x) * step(f.x, 0.75) * step(0.25, f.y) * step(f.y, 0.8) * step(0.08, vObj.y) * step(vObj.y, 0.92);
        float lit = step(0.72, hash12(cell + vSeed * 0.37));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.08, 0.1, 0.14), win * front * (1.0 - lit));
        totalEmissiveRadiance += vec3(1.0, 0.62, 0.28) * win * front * lit * 1.1 * (1.0 - uDay * 0.9);
      }`,
  });
  const roofGeo = new THREE.ConeGeometry(0.78, 0.45, 4, 1);
  roofGeo.rotateY(Math.PI / 4);
  roofGeo.translate(0, 1.22, 0);
  const roofMat = std({ color: 0x5a4a44, roughness: 0.9 }, { key: 'roof', caustics: 0 });
  const homes = [];
  for (let x = -160; x < 170; x += rand(22, 30)) homes.push([x + rand(-4, 4), rand(128, 142)]);
  const houses = new THREE.InstancedMesh(houseGeo, houseMat, homes.length);
  const roofs = new THREE.InstancedMesh(roofGeo, roofMat, homes.length);
  homes.forEach(([x, z], i) => {
    const w = rand(12, 18), h = rand(7, 10), d = rand(10, 13);
    _q.setFromEuler(_e.set(0, rand(-0.08, 0.08), 0));
    _m.compose(_p.set(x, groundHeight(x, z) + 3.2, z), _q, _s.set(w, h, d));
    houses.setMatrixAt(i, _m);
    houses.setColorAt(i, c.set(['#f3efe4', '#f6e7c8', '#cfe8e0', '#f2d2c4', '#dde7f2'][i % 5]));
    roofs.setMatrixAt(i, _m);
  });
  houses.computeBoundingSphere(); roofs.computeBoundingSphere();
  group.add(houses, roofs);

  // porch lights: the artificial glow that pulls hatchlings the wrong way
  const lureSpots = [[-18, 126], [22, 131], [58, 128]];
  const lures = lureSpots.map(([x, z]) => {
    const y = groundHeight(x, z) + 3.4;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 1.15, 0.2) }));
    bulb.position.set(x, y, z - 6.3);
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uA: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); mv.xy += position.xy; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform float uA; varying vec2 vUv; void main(){ float d = length(vUv - 0.5) * 2.0; float a = pow(max(0.0, 1.0 - d), 3.0) * uA; gl_FragColor = vec4(vec3(1.0, 0.5, 0.14) * a * 1.15, a); }',
    }));
    halo.position.copy(bulb.position);
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uA: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float uA; varying vec2 vUv; void main(){ float d = length(vUv - 0.5) * 2.0; float a = pow(max(0.0, 1.0 - d), 2.2) * 0.22 * uA; gl_FragColor = vec4(vec3(1.0, 0.55, 0.2) * a * 1.5, a); }',
    }));
    pool.rotation.x = -Math.PI / 2;
    pool.material.userData.decal = true;
    pool.position.set(x, groundHeight(x, z - 16) + 0.08, z - 16);
    group.add(bulb, halo, pool);
    return { pos: new THREE.Vector3(x, y, z - 6), on: true, bulb, halo, pool };
  });
  const setLure = (l, on) => {
    l.on = on;
    l.bulb.visible = l.halo.visible = l.pool.visible = on;
  };

  // sea grape shrubs along the dunes
  const leaves = [];
  for (let i = 0; i < 26; i++) {
    const leaf = new THREE.CircleGeometry(0.32, 7);
    leaf.rotateX(-Math.PI / 2 + rand(-1.2, 1.2));
    leaf.rotateY(rand(0, 6.28));
    const a = rand(0, 6.28), r = Math.sqrt(Math.random()) * 1.1;
    leaf.translate(Math.cos(a) * r, rand(0.3, 1.5) * (1.2 - r * 0.5), Math.sin(a) * r);
    leaves.push(leaf.toNonIndexed());
  }
  const grapeGeo = mergeGeometries(leaves.map((g) => { g.deleteAttribute('uv'); return g; }));
  grapeGeo.computeVertexNormals();
  const grapeMat = std({ color: 0xffffff, roughness: 0.7, side: THREE.DoubleSide }, { key: 'seagrape', caustics: 0, vertexTransform: sway(0.05, 1.3), fragDiffuse: 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.45, 0.16, 0.12), smoothstep(0.75, 0.9, vnoise(vObj.xz * 3.0)) * 0.6);' });
  const grapes = new THREE.InstancedMesh(grapeGeo, grapeMat, 150);
  n = 0;
  for (let i = 0; i < 2000 && n < 150; i++) {
    const x = rand(-160, 160), z = rand(92, 128);
    if (fbm2(x * 0.04 + 7, z * 0.04) < 0.0) continue;
    _p.set(x, groundHeight(x, z) - 0.1, z);
    _q.setFromEuler(_e.set(0, rand(0, 6.28), 0));
    const sc = rand(1.2, 2.6);
    _m.compose(_p, _q, _s.set(sc, sc * rand(0.8, 1.2), sc));
    grapes.setMatrixAt(n, _m);
    grapes.setColorAt(n, c.set(['#3f6a34', '#4d7a3a', '#35592d'][n % 3]));
    n++;
  }
  grapes.count = n;
  grapes.computeBoundingSphere();
  group.add(grapes);

  // the North Jetty at Venice Inlet, marking the south end of Casey Key
  let jg = new THREE.IcosahedronGeometry(1, 1);
  jg.deleteAttribute('normal'); jg.deleteAttribute('uv');
  const jp = jg.attributes.position;
  for (let i = 0; i < jp.count; i++) jp.setXYZ(i, jp.getX(i) * rand(0.8, 1.2), jp.getY(i) * rand(0.7, 1.0), jp.getZ(i) * rand(0.8, 1.2));
  jg.computeVertexNormals();
  const jettyMat = std({ color: 0x6d6a66, roughness: 0.95 }, { key: 'jetty', caustics: 1.0, fragDiffuse: 'diffuseColor.rgb *= 0.7 + 0.45 * vnoise(vWPos.xz * 0.8 + vWPos.y);' });
  const jetty = new THREE.InstancedMesh(jg, jettyMat, 220);
  n = 0;
  for (let z = 26; z > -78 && n < 216; z -= 1.6) {
    for (let k = 0; k < 2; k++) {
      const x = -122 + rand(-3.5, 3.5);
      const floor = groundHeight(x, z);
      const top = Math.max(floor + 1, 1.4);
      const y = k === 0 ? Math.min(top - 1.2, floor + 1.2) : top - rand(0.2, 0.8);
      _q.setFromEuler(_e.set(rand(0, 3), rand(0, 3), rand(0, 3)));
      const sc = rand(1.6, 2.6);
      _m.compose(_p.set(x, y, z), _q, _s.set(sc, sc * 0.8, sc));
      jetty.setMatrixAt(n++, _m);
    }
  }
  jetty.count = n;
  jetty.computeBoundingSphere();
  group.add(jetty);

  // Nokomis Beach pavilion: angled shade roofs on the dune
  const pav = new THREE.Group();
  const pavMat = std({ color: 0xe8e2d6, roughness: 0.7 }, { key: 'pavilion', caustics: 0 });
  for (let i = 0; i < 3; i++) {
    const roof = new THREE.Mesh(new THREE.BoxGeometry(9, 0.3, 6), pavMat);
    roof.position.set(i * 10 - 10, 6.5 + (i % 2) * 1.2, 0);
    roof.rotation.z = (i % 2 ? -1 : 1) * 0.22;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 6.5, 8), pavMat);
    post.position.set(i * 10 - 10, 3.2, 0);
    pav.add(roof, post);
  }
  pav.position.set(96, groundHeight(96, 110), 110);
  group.add(pav);

  // ---------------------------------------------------------------- the modeled dune line
  // Houses on pilings, sabal palms, sea grape, palmetto and dune grass from the backdrop kit
  // replace the boxes and leaf discs above once they are loaded.
  // The kit's geometry is quantized: each mesh node carries the scale and offset that restore real meters.
  // For instancing, bake that transform into plain float positions.
  function bakeNode(mesh) {
    mesh.updateMatrix();
    const g = mesh.geometry.clone(), src = g.attributes.position, out = new Float32Array(src.count * 3), v = new THREE.Vector3();
    for (let i = 0; i < src.count; i++) { v.fromBufferAttribute(src, i).applyMatrix4(mesh.matrix); out[i * 3] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z; }
    g.setAttribute('position', new THREE.BufferAttribute(out, 3));
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }
  async function loadBackdrop(tier) {
    await simplifierReady;
    if (!(await Assets.exists('models/backdrop_houses.glb')) || !(await Assets.exists('models/backdrop_plants.glb'))) return false;
    const [HG, PG] = await Promise.all([Assets.model('backdrop_houses'), Assets.model('backdrop_plants')]);
    const R = mulberry32(90417);
    const rr = (a, b) => a + (b - a) * R();
    const low = tier && tier.id === 'low', med = tier && tier.id === 'medium';
    // ---- houses (the porch side of each model faces +Z; the Gulf is at -Z)
    HG.scene.traverse((o) => {
      if (!o.isMesh || o.material.userData.dressed) return;
      const m = o.material; m.userData.dressed = true;
      if (/glass/.test(m.name)) {
        // COLOR_0 is data here (G = glass, B = an id per pane), never a tint
        m.vertexColors = false;
        patchMaterial(m, {
          key: 'bd_glass', caustics: 0,
          vertexHead: 'attribute vec3 color; varying float vPane;',
          vertexTransform: 'vPane = fract(color.b * 7.31 + modelMatrix[3].x * 0.137 + modelMatrix[3].z * 0.071);',
          fragHead: 'varying float vPane;',
          // by day a window is a dark mirror of the sky; at night a few are lit from inside
          fragDiffuse: 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.04, 0.055, 0.07), 0.8);',
          // (a mirror by day; by night the room behind it is dark, so the pane is too, unless a lamp is on)
          fragRoughness: 'roughnessFactor = 0.07;',
          fragAO: 'reflectedLight.indirectSpecular *= 0.15 + 0.85 * uDay; reflectedLight.directSpecular *= 0.3 + 0.7 * uDay;',
          fragEmissive: 'totalEmissiveRadiance += vec3(1.0, 0.36, 0.06) * step(0.8 - 0.16 * step(0.05, uMoonK), vPane) * (1.5 - 0.95 * uMoonK) * (1.0 - smoothstep(0.02, 0.3, uDay));',
        });
      } else patchMaterial(m, {
        key: 'bd_house', caustics: 0, fragRoughness: 'roughnessFactor = max(roughnessFactor, 0.55);',
        // (with the sun or the moon low behind them, the walls that face the beach are in their own shade: a pale
        // house lit from the front against a sunrise reads as a cut-out)
        fragAO: '{ float lowK = 1.0 - smoothstep(0.05, 0.38, uSunDir.y); float away = smoothstep(0.15, -0.35, dot(normalize(vWNrm), uSunDir)); reflectedLight.indirectDiffuse *= 1.0 - 0.55 * lowK * away; reflectedLight.indirectSpecular *= 1.0 - 0.7 * lowK * away; reflectedLight.directDiffuse *= 1.0 - 0.5 * uMoonK; }',
      });
      if (!/glass/.test(m.name)) m.metalness = Math.min(m.metalness, 0.15), m.metalnessMap = null;
      m.needsUpdate = true;
    });
    const kinds = ['house_a', 'house_b', 'house_c'].map((n) => HG.scene.getObjectByName(n)).filter(Boolean);
    const placed = [];
    if (kinds.length) {
      houses.visible = false; roofs.visible = false;
      homes.forEach(([x, z0], i) => {
        // (not a row of models on a shelf: some lots are empty and overgrown, the houses stand at different
        // depths behind the dune, each turned its own way)
        if (rr(0, 1) < 0.22) return;
        const z = z0 + rr(-3, 12);
        homes[i][1] = z;
        // (the model keeps its own scale node: place it through a parent)
        const h = new THREE.Group();
        h.add(kinds[Math.floor(rr(0, kinds.length - 0.001))].clone());
        const sc = rr(0.86, 1.14);
        h.position.set(x, groundHeight(x, z) + 0.1, z);
        h.rotation.y = Math.PI + rr(-0.32, 0.32);
        h.scale.setScalar(sc);
        // (the houses and the dune plants shade the beach through the skyline strip, not the shadow map:
        // drawn into it they cost half a million triangles a frame for shadows that fall outside its box)
        h.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; o.userData.shadowDone = true; } });
        group.add(h);
        placed.push([x, z, sc, h.children[0].name]);
      });
      // a dune walkover from one of the houses down to the open beach
      const bw = HG.scene.getObjectByName('boardwalk_section');
      const home = homes.reduce((a, b) => (Math.abs(b[0] - 22) < Math.abs(a[0] - 22) ? b : a));
      if (bw && bw.isMesh) {
        const N = 9, im = new THREE.InstancedMesh(bakeNode(bw), bw.material, N);
        for (let i = 0; i < N; i++) {
          const z = home[1] - 9 - i * 4.0, y0 = groundHeight(home[0], z + 2), y1 = groundHeight(home[0], z - 2);
          _q.setFromEuler(_e.set(Math.atan2(y1 - y0, 4.0), 0, 0));
          _m.compose(_p.set(home[0], (y0 + y1) / 2 - 0.45, z), _q, _s.set(1, 1, 1.02));
          im.setMatrixAt(i, _m);
        }
        im.castShadow = false; im.receiveShadow = true; im.userData.shadowDone = true; im.computeBoundingSphere();
        group.add(im);
      }
    }
    // ---- the skyline these make against a low sun or moon, for the shadow they lay across the beach
    {
      const N = 512, X0 = -200, WID = 400, data = new Uint8Array(N * 4), hs = new Float32Array(N);
      // [half width, height] of each house model, in meters
      const DIM = { house_a: [7.2, 13.5], house_b: [8.4, 12.7], house_c: [8.2, 12.7] };
      for (let i = 0; i < N; i++) {
        const x = X0 + ((i + 0.5) / N) * WID;
        let h = 0;
        for (let z = 96; z <= 150; z += 3) h = Math.max(h, groundHeight(x, z) + 0.6);
        placed.forEach(([hx, hz, sc, name]) => {
          const d = DIM[name] || [7.5, 13], u = Math.abs(x - hx) / (d[0] * sc);
          // (walls to the eaves, then the roof falls away toward the sides)
          if (u < 1) h = Math.max(h, groundHeight(hx, hz) + d[1] * sc * (u < 0.55 ? 1 : 1 - 0.45 * (u - 0.55) / 0.45));
        });
        // (between and in front of the houses stand sea grape and palm: a ragged green wall a few meters high)
        const dune = groundHeight(x, 118);
        h = Math.max(h, dune + 2.2 + 5.5 * Math.max(0, fbm2(x * 0.09 + 3.7, 1.3) + 0.25) + 2.5 * Math.max(0, Math.sin(x * 1.7) * Math.sin(x * 0.63)));
        hs[i] = h;
      }
      // (a wall's corner is not a knife: soften the outline a little so no shadow has a ruled edge)
      for (let i = 0; i < N; i++) {
        let a = 0, w = 0;
        for (let k = -2; k <= 2; k++) { const j = Math.min(N - 1, Math.max(0, i + k)), ww = 3 - Math.abs(k); a += hs[j] * ww; w += ww; }
        data[i * 4] = Math.min(255, Math.round((a / w / 40) * 255)); data[i * 4 + 3] = 255;
      }
      const tex = new THREE.DataTexture(data, N, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
      tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.needsUpdate = true;
      setSkyline(tex, X0, WID, 132);
    }
    // ---- plants: instanced, swaying by the weight painted into COLOR_0.r, glowing when the sun is behind them
    const pm = PG.scene.getObjectByName('palm_sabal_a');
    const plantMat = pm && pm.material;
    if (plantMat) {
      plantMat.vertexColors = false;
      plantMat.alphaTest = 0.4; plantMat.transparent = false; plantMat.side = THREE.DoubleSide; plantMat.alphaToCoverage = false;
      patchMaterial(plantMat, {
        key: 'bd_plants', caustics: 0, translucency: 0.55,
        // (with the moon low behind them the wax on the fronds flashed white, like fireworks)
        fragRoughness: 'roughnessFactor = max(roughnessFactor, 0.55);', fragAO: 'reflectedLight.directSpecular *= 1.0 - 0.8 * uMoonK;',
        vertexHead: 'attribute vec3 color;',
        vertexTransform: /* glsl */ `
          {
            float sw = color.r * (0.35 + 0.1 * position.y);
            float ph = uTime * 1.05 + instanceMatrix[3].x * 0.3 + instanceMatrix[3].z * 0.2 + position.y * 0.3;
            transformed.x += (sin(ph) * 0.2 + sin(ph * 2.7 + 1.3) * 0.06) * sw;
            transformed.z += cos(ph * 1.3) * 0.12 * sw;
            transformed.y -= abs(sin(ph * 0.5)) * 0.05 * sw;
          }`,
      });
      plantMat.needsUpdate = true;
      const free = (x, z, pad) => homes.every(([hx, hz]) => Math.abs(x - hx) > 9 + pad || Math.abs(z - hz) > 8 + pad);
      // [node, count, z range, scale range, keep clear of houses by]
      const PLANTS = [
        // (a barrier island is mostly green from the beach: the houses show through gaps in sea grape and palm)
        ['palm_sabal_a', 26, [104, 152], [0.85, 1.4], 0], ['palm_sabal_b', 30, [100, 150], [0.8, 1.35], 0], ['palm_coconut', 12, [110, 150], [0.9, 1.3], 1],
        ['sea_grape_a', 60, [92, 128], [0.8, 1.7], -2], ['sea_grape_b', 70, [90, 130], [0.8, 1.8], -2],
        ['saw_palmetto', 100, [92, 138], [0.8, 1.5], -2], ['dune_grass_clump', 1100, [79, 150], [1.3, 2.6], -6],
      ];
      for (const [name, count0, zr, sr, pad] of PLANTS) {
        const src = PG.scene.getObjectByName(name);
        if (!src || !src.isMesh) continue;
        const count = Math.round(count0 * (low ? 0.4 : med ? 0.7 : 1));
        // (seen from the beach these are a long way off: under half their triangles hold the shapes)
        const im = new THREE.InstancedMesh(name === 'dune_grass_clump' ? bakeNode(src) : simplified(bakeNode(src), 0.42, 0.05), plantMat, count);
        let k = 0;
        for (let i = 0; i < count * 30 && k < count; i++) {
          const x = rr(-170, 170), z = rr(zr[0], zr[1]);
          if (!free(x, z, pad)) continue;
          // grass thins toward the open beach and gathers on the dune crests
          if (name === 'dune_grass_clump' && fbm2(x * 0.05, z * 0.05) < -0.15 + (z < 88 ? 0.35 : 0)) continue;
          if (name !== 'dune_grass_clump' && fbm2(x * 0.04 + 7, z * 0.04) < -0.25) continue;
          const sc = rr(sr[0], sr[1]);
          _q.setFromEuler(_e.set(rr(-0.04, 0.04), rr(0, 6.28), rr(-0.04, 0.04)));
          _m.compose(_p.set(x, groundHeight(x, z) - 0.06 * sc, z), _q, _s.set(sc, sc * rr(0.9, 1.12), sc));
          im.setMatrixAt(k++, _m);
        }
        im.count = k;
        im.castShadow = false; im.receiveShadow = true; im.userData.shadowDone = true;
        im.frustumCulled = false; im.userData.inland = true; // (from the water, with her back to the shore, not drawn: sight.js)
        group.add(im);
      }
      grapes.visible = false; grass.visible = false;
    }
    return true;
  }

  return { group, obstacles, pit, pitMat, shimmer, shimmerMat, lures, setLure, loadBackdrop, hideOldGrass() { grass.visible = false; }, hideOldSeagrass() { sg.visible = false; } };
}
