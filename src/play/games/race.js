// River race (a stand-in until the game itself arrives: it proves the frame around it).
import * as THREE from 'three';

export class RiverRace {
  static meta = {
    id: 'race', name: 'River race', short: 'Two laps, wakes and ink',
    line: 'Stay in the river. Tuck in behind to be pulled along',
    solo: 'Stay in the river. Beat your own ghost',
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
    if (t > 5 && play.phase === 'run') { play.finish({ win: play.pair ? 1 : null }); play.snap('River race'); }
  }
  card(res) { return { title: res.win == null ? 'Done' : `${this.play.name(res.win)} wins`, sub: 'A stand-in', cells: [['5.0', 'seconds']] }; }
  stop() {}
}
