// Is any of a whole place in the picture? For groups of many small draws that stand a way off, mostly beside her or behind, or
// farther than anyone sees through this water (the same reach the big stones of the reef go by: reef.js).
import * as THREE from 'three';
const _f = new THREE.Frustum(), _m = new THREE.Matrix4(), _s = new THREE.Sphere();
const view = (lens) => _f.setFromProjectionMatrix(_m.multiplyMatrices(lens.projectionMatrix, lens.matrixWorldInverse));
// round: a Sphere, pad: so much more all round (the lens is where it was a frame ago, and a quick turn must not show the edge)
// core: how far from its middle there is anything to speak of
export function inSight(game, round, pad = 8, core = round.radius) {
  const lens = game.camera, fog = game.scene.fog, reach = fog && fog.density ? Math.max(50, 1.75 / fog.density) : 1e9;
  if (lens.position.distanceTo(round.center) > reach + core) return false;
  _s.center.copy(round.center); _s.radius = round.radius + pad;
  return view(lens).intersectsSphere(_s);
}

// The beach, seen from the water: a hundred draws and two million triangles of shells, wrack, driftwood, houses and palms, all
// of it landward of the waterline. On her way out it is behind her: then it is not drawn, and is there again as she looks round.
const LAND = new THREE.Box3(new THREE.Vector3(-180, -5, 1), new THREE.Vector3(180, 26, 160));
export function beachInSight(game, always = false) {
  const G = game, cam = G.camera, on = always || cam.position.z > -3 || view(cam).intersectsBox(LAND);
  for (const g of [G.debris && G.debris.group, G.landmarks && G.landmarks.group]) if (g) g.visible = on && G.smallShown !== false;
  // (its own group holds the old jetty too, which stands out in the sea: above the water that is to be seen. The palms and the dune
  // grass behind the houses are not, and they alone were half a million triangles on High; nor are the shells of the tide line)
  if (G.beach && G.beach.group) { G.beach.group.visible = (on || cam.position.y > -0.6) && G.landShown !== false; for (const o of G.beach.group.children) if (o.userData.inland) o.visible = on; }
  G.shoreSeen = on;
}
