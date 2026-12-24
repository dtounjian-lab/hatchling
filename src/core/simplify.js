// Fewer triangles for things that are only ever seen from far away (dune grass, the shells nobody is near).
import * as THREE from 'three';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';

export const simplifierReady = MeshoptSimplifier.ready;

// ratio: the share of triangles to keep. error: how far a surface may move, as a share of the mesh size.
export function simplified(geo, ratio, error = 0.06) {
  if (!MeshoptSimplifier.supported || !geo.index || ratio >= 1) return geo;
  const pos = geo.attributes.position, n = pos.count;
  const p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { p[i * 3] = pos.getX(i); p[i * 3 + 1] = pos.getY(i); p[i * 3 + 2] = pos.getZ(i); }
  const src = geo.index.array instanceof Uint32Array ? geo.index.array : new Uint32Array(geo.index.array);
  const target = Math.max(3, Math.floor((src.length * ratio) / 3) * 3);
  let out;
  try { out = MeshoptSimplifier.simplify(src, p, 3, target, error)[0]; } catch (e) { return geo; }
  if (!out || out.length < 3) return geo;
  const g = geo.clone();
  g.setIndex(new THREE.BufferAttribute(out, 1));
  return g;
}
