// A bottle: still to be built (see docs/design/group2.md)
export class Bottle {
  static meta = {
    id: 'bottle', name: 'A bottle', tab: 'Bottle', short: 'Hide a line and a gift in the sea', soon: true, own: true, place: true,
    line: '',
    solo: 'Hide it well, or find the one that is waiting',
    keys: '<b>E</b> tuck it into the sand',
  };
  constructor(play) { this.play = play; }
  setup() {}
  update(dt, t) { if (t > 3) this.play.finish({ win: null }); }
  card() { return { title: 'Soon' }; }
}
