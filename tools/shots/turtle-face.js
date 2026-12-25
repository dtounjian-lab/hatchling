// Her face, close: grown and small, in the water and on the sand. For work on the eye, the beak and the skin of the head.
const G = game, P = G.player, V = P.pos.constructor, cam = G.camera, out = [];
const face = async (name, dist = 1.1, up = 0.1, a = 0.75) => {
  const f = new V(Math.sin(P.yaw), 0, Math.cos(P.yaw)), r = new V(f.z, 0, -f.x), s = P.size, fov = cam.fov;
  const at = P.pos.clone().addScaledVector(f, s * 0.42);
  cam.fov = 34; cam.updateProjectionMatrix();
  cam.position.copy(at).addScaledVector(f, s * dist * Math.cos(a)).addScaledVector(r, s * dist * Math.sin(a)); cam.position.y += s * up;
  cam.lookAt(at); cam.updateMatrixWorld(); await H.shot(name, 1100); cam.fov = fov; cam.updateProjectionMatrix(); out.push(name);
};
for (const [n, g] of [['face-grown', 0.95], ['face-young', 0.3]]) {
  P.growth = g; P.visible = true; P.placeAt(new V(0, -6, -240), Math.PI * 0.8, 'swim'); G.rig.snap(P); P.invuln = 0; for (let i = 0; i < 20; i++) G.step(0.05);
  await face(n); await face(n + '-side', 1.2, 0.05, 1.35);
}
return out;
