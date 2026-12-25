// Big sweep: still to be built (see docs/design/group2.md)
export class BigSweep {
  static meta = {
    id: 'sweep', name: 'Big sweep', tab: 'Sweep', short: 'Rubbish on a string', soon: true,
    line: 'Touch rubbish and it follows you. Through the net to bank it. Dash through a tail to cut it',
    solo: 'Touch rubbish and it follows you. Through the net to bank it. Mind the triggerfish',
    keys: '<b>Shift</b> dash',
  };
  constructor(play) { this.play = play; }
  setup() {}
  update(dt, t) { if (t > 3) this.play.finish({ win: null }); }
  card() { return { title: 'Soon' }; }
}
