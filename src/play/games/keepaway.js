// Keep-away (a stand-in until the game itself arrives: it proves the frame around it).
import * as THREE from 'three';

export class KeepAway {
  static meta = {
    id: 'keepaway', name: 'Keep-away', short: 'Golden kelp and a wild pod',
    line: 'Get the golden kelp. Hang on to it for 20 seconds',
    solo: 'Get the golden kelp. Keep it from the pod for 20 seconds',
    keys: '',
    icon: '',
  };
  constructor(play) { this.play = play; }
  setup() {
    const { play } = this, P = play.P;
    P.placeAt(new THREE.Vector3(6 + (play.me ? 3 : -3), -6, -128), Math.PI, 'swim');
  }
  start() {}
  update(dt, t) {
    const { play } = this;
    play.score({ v: Math.max(0, t).toFixed(1), k: t / 5 }, play.pair ? { v: Math.max(0, t).toFixed(1), k: t / 5 } : null, '5 s');
    if (t > 5 && play.phase === 'run') { play.finish({ win: play.pair ? 1 : null }); play.snap('Keep-away'); }
  }
  card(res) { return { title: res.win == null ? 'Done' : `${this.play.name(res.win)} wins`, sub: 'A stand-in', cells: [['5.0', 'seconds']] }; }
  stop() {}
}
