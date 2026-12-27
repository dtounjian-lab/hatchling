// What every part of the game that hangs on from outside is made of: see parts.js for what it may have
export class Part {
  constructor(game) { this.game = game; }
  say(k, data = {}) { const G = this.game; if (G.coop && G.coop.on) G.net.event('part', { ...data, p: this.constructor.id, k }); if (this.hear) this.hear(k, data, null); }
}
