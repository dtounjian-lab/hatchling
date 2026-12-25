// That is not a hat: still to be built (see docs/design/group2.md)
export class OctopusHat {
  static meta = {
    id: 'octopus', name: 'That is not a hat', tab: 'Octopus', short: 'A grumpy octopus wants a hat', soon: true,
    line: 'He wants one particular hat. First to bring the right one wins',
    solo: 'He wants one particular hat. Watch his skin: red is warm',
    keys: '<b>E</b> pick up, offer',
  };
  constructor(play) { this.play = play; }
  setup() {}
  update(dt, t) { if (t > 3) this.play.finish({ win: null }); }
  card() { return { title: 'Soon' }; }
}
