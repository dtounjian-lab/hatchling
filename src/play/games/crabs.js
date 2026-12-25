// Are we there?: still to be built (see docs/design/group2.md)
export class CrabRun {
  static meta = {
    id: 'crabs', name: 'Are we there?', tab: 'Crab run', short: 'A nervous passenger', soon: true,
    line: 'Two nervous brothers, one front door. First one home wins',
    solo: 'Take him home. He falls off if you hurry',
    keys: '<b>E</b> scoop him up',
  };
  constructor(play) { this.play = play; }
  setup() {}
  update(dt, t) { if (t > 3) this.play.finish({ win: null }); }
  card() { return { title: 'Soon' }; }
}
