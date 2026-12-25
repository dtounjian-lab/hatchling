// Keyboard + mouse (pointer lock) input.

// Only on a Mac may Control be a game key. On Windows and Linux Control with W (dive while swimming) closes the tab, and with S, D or R
// it opens the browser's own windows: there C alone dives, and that is the key the words on the screen name.
export const MAC = /mac|iphone|ipad/i.test((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || navigator.userAgent || '');

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set(); // pressed this frame
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.locked = false;
    this.sensitivity = 1;
    this.invertY = false;
    this.onLockChange = null;

    window.addEventListener('keydown', (e) => {
      if (e.target && e.target.tagName === 'INPUT') return;
      const k = e.code;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ControlLeft', 'ControlRight', 'Tab'].includes(k)) e.preventDefault();
      if (!this.keys.has(k) && !e.repeat) this.pressed.add(k);
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      // (Windows never says that a key was let go while its own key is down, and macOS while Command is: nothing is held then)
      if (/^(Meta|OS)/.test(e.code)) this.keys.clear();
    });
    // a key let go while the page is not listening is never heard of: whatever takes the page away lets go of everything
    const letGo = () => this.keys.clear();
    window.addEventListener('blur', letGo);
    window.addEventListener('pagehide', letGo);
    document.addEventListener('visibilitychange', letGo);
    this.lastMove = 0;
    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      const x = e.movementX || 0, y = e.movementY || 0, d = Math.abs(x) + Math.abs(y);
      // (Chrome on Windows now and then reports one leap of half a screen as it puts the hidden pointer back in the middle:
      // a single jump out of nowhere is not a hand)
      const leap = d > 260 && d > this.lastMove * 6 + 60;
      this.lastMove = leap ? 0 : d;
      if (leap) return;
      this.mouseDX += x;
      this.mouseDY += y;
    });
    document.addEventListener('mousedown', (e) => {
      if (this.locked && e.button === 0) this.pressed.add('Mouse0');
      if (this.locked && e.button === 2) this.pressed.add('Mouse2');
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (this.onLockChange) this.onLockChange(this.locked);
    });
  }

  lock() {
    try {
      const p = this.canvas.requestPointerLock({ unadjustedMovement: false });
      if (p && p.catch) p.catch(() => {});
    } catch (e) { /* ignored */ }
  }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }

  down(...codes) { for (const c of codes) if (this.keys.has(c)) return true; return false; }
  tap(...codes) { for (const c of codes) if (this.pressed.has(c)) return true; return false; }

  get forward() { return this.down('KeyW', 'ArrowUp'); }
  get back() { return this.down('KeyS', 'ArrowDown'); }
  get left() { return this.down('KeyA', 'ArrowLeft'); }
  get right() { return this.down('KeyD', 'ArrowRight'); }
  get rise() { return this.down('Space'); }
  // the arrow keys turn her, on the sand as in the water. (On the sand A and D step sideways: somebody without a mouse could not look about)
  get turnLeft() { return this.down('ArrowLeft'); }
  get turnRight() { return this.down('ArrowRight'); }
  get dive() { return this.down('KeyC') || (MAC && this.down('ControlLeft', 'ControlRight')); }
  // (Windows answers five taps of Shift with a window of its own about sticky keys: X and the right button do the same)
  get dash() { return this.tap('ShiftLeft', 'ShiftRight', 'KeyX', 'Mouse2'); }
  get sprint() { return this.down('ShiftLeft', 'ShiftRight', 'KeyX'); }
  get action() { return this.tap('Space', 'KeyE', 'Mouse0'); }
  get actionHeld() { return this.down('Space', 'KeyE'); }

  consumeMouse() {
    const s = 0.0022 * this.sensitivity;
    const dx = this.mouseDX * s;
    const dy = this.mouseDY * s * (this.invertY ? -1 : 1);
    this.mouseDX = 0;
    this.mouseDY = 0;
    return [dx, dy];
  }

  endFrame() { this.pressed.clear(); }
}
