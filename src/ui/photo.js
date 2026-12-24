// Photo mode: the world holds still and the camera comes off its rig.
//   P            in and out
//   mouse        look            W A S D  move      Q E  down, up     Shift  faster
//   scroll       zoom (focal length)                [ ]  exposure     , .    time of day (alone only)
//   H            hide the bar    Enter    save a PNG, and keep a print in the scrapbook (G)
// The picture is the frame as rendered, without the interface.
import * as THREE from 'three';
import { clamp } from '../core/util.js';
import { groundHeight } from '../world/terrain.js';

const _e = new THREE.Euler(0, 0, 0, 'YXZ'), _f = new THREE.Vector3(), _r = new THREE.Vector3();

export class PhotoMode {
  constructor(game) {
    this.game = game;
    this.on = false;
    const d = (this.bar = document.createElement('div'));
    d.className = 'photo-bar hidden';
    d.innerHTML = '<em>Photo</em><span><b>Mouse</b> look</span><span><b>W A S D</b> move</span><span><b>Q E</b> down · up</span><span><b>Scroll</b> zoom</span><span><b>[ ]</b> exposure</span><span id="photoTime"><b>, .</b> time of day</span><span><b>H</b> hide</span><span><b>Enter</b> save</span><span><b>P</b> back</span>';
    document.body.appendChild(d);
    window.addEventListener('wheel', (e) => { if (this.on) this.fov = clamp(this.fov + e.deltaY * 0.02, 10, 85); }, { passive: true });
  }

  toggle() { if (this.on) this.exit(); else this.enter(); }

  enter() {
    const G = this.game, cam = G.camera;
    if (G.state !== 'play' || G.paused) return;
    this.on = true;
    this.pos = cam.position.clone();
    _e.setFromQuaternion(cam.quaternion, 'YXZ');
    this.yaw = _e.y; this.pitch = _e.x;
    this.fov0 = cam.fov; this.fov = cam.fov;
    this.home = G.player.pos.clone();
    this.reach = 45 * Math.max(1, G.player.size);
    this.ms0 = G.skyClock.ms; this.hold0 = G.skyClock.hold;
    this.canTime = G.skyClock.on && !G.net.active;
    G.skyClock.hold = true;
    G.atmos.photoEV = 0;
    G.ui.showHUD(false);
    G.ui.prompt('');
    this.bar.classList.remove('hidden');
    this.bar.querySelector('#photoTime').style.display = this.canTime ? '' : 'none';
    G.input.consumeMouse();
  }

  exit() {
    const G = this.game, cam = G.camera;
    if (!this.on) return;
    this.on = false;
    cam.fov = this.fov0; cam.updateProjectionMatrix();
    G.atmos.photoEV = 0;
    // (the day goes back to where the story left it)
    if (this.canTime && G.skyClock.ms !== this.ms0) G.setTime(this.ms0);
    G.skyClock.hold = this.hold0;
    G.ui.showHUD(true);
    this.bar.classList.add('hidden');
  }

  update(dt) {
    const G = this.game, I = G.input, cam = G.camera;
    const [mx, my] = I.consumeMouse();
    this.yaw -= mx; this.pitch = clamp(this.pitch - my, -1.5, 1.5);
    cam.quaternion.setFromEuler(_e.set(this.pitch, this.yaw, 0, 'YXZ'));
    _f.set(0, 0, -1).applyQuaternion(cam.quaternion); _r.set(1, 0, 0).applyQuaternion(cam.quaternion);
    const sp = Math.max(0.5, G.player.size * 1.8) * (I.down('ShiftLeft', 'ShiftRight') ? 4 : 1) * dt;
    if (I.down('KeyW', 'ArrowUp')) this.pos.addScaledVector(_f, sp);
    if (I.down('KeyS', 'ArrowDown')) this.pos.addScaledVector(_f, -sp);
    if (I.down('KeyD', 'ArrowRight')) this.pos.addScaledVector(_r, sp);
    if (I.down('KeyA', 'ArrowLeft')) this.pos.addScaledVector(_r, -sp);
    if (I.down('KeyE')) this.pos.y += sp;
    if (I.down('KeyQ')) this.pos.y -= sp;
    // not through the ground, and not out of sight of her
    const d = this.pos.distanceTo(this.home);
    if (d > this.reach) this.pos.lerp(this.home, 1 - this.reach / d);
    this.pos.y = Math.max(this.pos.y, groundHeight(this.pos.x, this.pos.z) + 0.05);
    cam.position.copy(this.pos);
    if (cam.fov !== this.fov) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
    if (I.tap('BracketLeft')) G.atmos.photoEV = clamp((G.atmos.photoEV || 0) - 0.25, -2, 2);
    if (I.tap('BracketRight')) G.atmos.photoEV = clamp((G.atmos.photoEV || 0) + 0.25, -2, 2);
    if (this.canTime) {
      const step = (I.down('Period') ? 1 : 0) - (I.down('Comma') ? 1 : 0);
      if (step) G.setTime(G.skyClock.ms + step * dt * 9 * 60e3);
    }
    if (I.tap('KeyH')) this.bar.classList.toggle('hidden');
    // the world does not move, but it still has to be drawn from wherever the lens now is
    G.updateWorld(1e-4);
    if (I.tap('Enter', 'NumpadEnter')) this.save();
  }

  save() {
    const G = this.game, canvas = G.renderer.domElement;
    G.post.render(0);
    // [album] the same frame goes into the scrapbook as a small print with a caption (src/album/scrapbook.js)
    if (G.album) { try { G.album.keep(canvas); } catch (e) { console.warn('the scrapbook did not take the picture', e); } }
    // [/album]
    if (G.today) { try { G.today.onPhoto(G.camera); } catch (e) { /* the picture is kept either way */ } } // [today] a portrait for the day's card
    canvas.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement('a'), t = new Date(), p = (n) => String(n).padStart(2, '0');
      a.href = URL.createObjectURL(blob);
      a.download = `hatchling-${t.getFullYear()}${p(t.getMonth() + 1)}${p(t.getDate())}-${p(t.getHours())}${p(t.getMinutes())}${p(t.getSeconds())}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      this.saved = (this.saved || 0) + 1;
      G.ui.toast('Saved', 'good');
      G.audio.pickup && G.audio.pickup();
    }, 'image/png');
  }
}
