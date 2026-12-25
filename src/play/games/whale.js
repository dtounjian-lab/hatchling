// A little to the left: still to be built (see docs/design/group2.md)
export class OldWhale {
  static meta = {
    id: 'whale', name: 'A little to the left', tab: 'Whale', short: 'Scratch an old whale\'s back', soon: true,
    line: 'Find the itch and hit it. Then hold on',
    solo: 'Find the itch and hit it. Then hold on',
    keys: '<b>Shift</b> hit the itch',
  };
  constructor(play) { this.play = play; }
  setup() {}
  update(dt, t) { if (t > 3) this.play.finish({ win: null }); }
  card() { return { title: 'Soon' }; }
}
