// The cove: still to be built (see docs/design/group2.md)
export class Cove {
  static meta = {
    id: 'cove', name: 'The cove', tab: 'The cove', short: 'Your own place, and what you found', soon: true, place: true,
    line: 'Put it where you like it',
    solo: 'Put it where you like it',
    keys: '<b>E</b> set it down',
  };
  constructor(play) { this.play = play; }
  setup() {}
  update(dt, t) { if (t > 3) this.play.finish({ win: null }); }
  card() { return { title: 'Soon' }; }
}
