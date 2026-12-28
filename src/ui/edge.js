// Where a thing in the world stands on the screen, for a small mark that points at it: over the thing itself while it is in the
// picture, at the edge of the picture while it is not. It keeps clear of the words and meters in the corners.
import * as THREE from 'three';

const _v = new THREE.Vector3();
const TOP = 168, SIDE = 56, LOW = 132, BEHIND = 0.5;

export function edgePlace(cam, pos, lift = 0, out = {}) {
  const W = innerWidth, H = innerHeight;
  _v.copy(pos); _v.y += lift; _v.applyMatrix4(cam.matrixWorldInverse);
  const back = _v.z > -0.1, side = Math.abs(Math.atan2(_v.x, _v.z)); // (side: how far round from right behind the lens)
  _v.applyMatrix4(cam.projectionMatrix);
  let x = _v.x, y = _v.y;
  if (back) { x = -x; y = -y; if (Math.abs(x) + Math.abs(y) < 1e-4) y = -1; }
  const inside = !back && Math.abs(x) < 1 && Math.abs(y) < 1;
  // (whatever is behind the lens stands at one side, never at the top: a shark at her back a little higher than she is had his fin up there, as if he came from ahead)
  if (back) y = -Math.abs(y);
  if (!inside) {
    const m = Math.max(Math.abs(x), Math.abs(y)) || 1; x /= m; y /= m;
    // (somebody behind her: at the foot of the picture the mark lay on her own shell, like a name of her own. So it goes to the side she is nearer to. And
    // it stays at that side until she is well round on the other one: right at her back it jumped from edge to edge with every stroke)
    if (back) { if (!out.way || side > BEHIND) out.way = x < 0 ? -1 : 1; } else if (y < -0.98) { if (!out.way || Math.abs(x) > 0.2) out.way = x < 0 ? -1 : 1; } else out.way = 0;
  } else out.way = 0;
  if (back) x = out.way * Math.abs(x);
  let px = ((x + 1) / 2) * W, py = ((1 - y) / 2) * H;
  out.angle = Math.atan2(py - H / 2, px - W / 2);
  if (!inside && out.way) { px = out.way < 0 ? 0 : W; py = back ? Math.min(py, H * 0.62) : H * 0.62; }
  px = Math.min(W - SIDE, Math.max(SIDE, px)); py = Math.min(H - LOW, Math.max(Math.min(TOP, H * 0.3), py));
  // (what she eats stands at the lower left, how large she is at the lower right)
  if (py > H - 270 && px < 330) { if (inside) px = 330; else py = H - 270; }
  if (py > H - 170 && px > W - 170) { if (inside) px = W - 170; else py = H - 170; }
  // (what is to be done stands at the upper left, on two lines and with what she has found under it; what the keys do at the lower right)
  if (py < 236 && px < 470 && H > 560) { if (inside && px > 300) px = 470; else py = 236; }
  if (!inside && py > H - 236 && px > W - 330) py = H - 236;
  out.x = px; out.y = py; out.inside = inside;
  return out;
}
