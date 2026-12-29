// Co-op, the first slice: two turtles in one private room. Each player is the authority
// over her own turtle; the room keeps what they share (which chapter they are in), and a
// handful of events carry the rest: a rescue, a chirp, a spin, a heart of bubbles.
//
//   share a link      "Play together" on the title makes a room and puts its code in the URL
//   same chapter      whoever goes on to the next CHAPTER takes the other along, and inside one nobody is pulled: the egg, the beach and the
//                     first swim are one, and each goes through them at her own pace. A late joiner starts where her partner is
//   rescue            when one is grabbed or netted, the other can swim to her and tap to free her
//   hold flippers     both hold F while close in the water: they swim faster together
//   talk              1 chirp, 2 spin, 3 a heart of bubbles
//   one world         the same clock, sky, siblings and hunters in both windows (world.js)
//   today             either may start the day's outing and both go; its missions, the reef garden the room keeps
//                     and the hatchlings that tag along are shared (src/today/)
//
// With no room, none of this runs and the game is the solo game.
import { edgePlace } from '../ui/edge.js';
import { TUNE } from '../tuning.js';
import * as THREE from 'three';
import { Net } from './net.js';
import { World } from './world.js';
import { Home } from './home.js';
import { TAU } from '../core/util.js';
import { SPECIES } from '../species.js';
import { code, decode, prepareArt, NATURAL } from '../paint/shellArt.js';
import { TODAY } from '../today/day.js';
import { actOf } from '../chapters/acts.js';

const _v = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3();
const HOLD = 20000; // ms a turtle is kept in her place while a line is down
const ICON = { chirp: '\u266A', spin: '\u21BB', heart: '\u2665', rescue: '\u2665' };

export class Coop {
  constructor(game) {
    this.game = game;
    this.net = game.net;
    this.following = false;
    this.rescue = false; // a rescue has arrived and has not been used yet
    this.linkK = 0; // 0..1 how firmly flippers are held
    this.pops = [];
    this.askT = 0;
    this.partnerCaught = false;
    // everything that is not a turtle of one's own, kept the same in both windows
    this.world = game.world = new World(game);
    this.home = new Home(game); // [home] what they keep
    this.bind();
  }

  get partner() { return this.game.players.find((p) => p.remote) || null; }
  get on() { return this.net.active; }

  bind() {
    const N = this.net, G = this.game;
    N.on.world = (d) => this.world.onWorld(d);
    N.on.ev = (kind, data, from) => {
      const who = this.partner;
      if (typeof kind === 'string' && kind.startsWith('w:')) this.world.onEvent(kind.slice(2), data, from);
      else if (kind === 'emote' && who) { this.show(data && data.k, who); const T = this.game.today; if (T && T.mate && T.inOuting) { T.mate.call(); if (who.pos.distanceTo(this.game.player.pos) >= 60) this.game.audio.chirp(); } }
      else if (kind === 'rescue') {
        this.rescue = true;
        G.ui.toast(`${who ? who.name : 'Your partner'} pulled you free`, 'good');
        if (who) this.show('rescue', G.player);
      } else if (kind === 'hunt' || kind === 'note' || kind === 'jnote') {
        if (G.hunt) G.hunt.onEvent(kind, data);
      } else if (kind === 'td') {
        // today's outing: she started it, she is out there, she came back
        if (G.today) G.today.onEvent(data, from);
      } else if (kind === 'pl') {
        if (G.play) G.play.onEvent(data, from); // [play] the games for two
      } else if (kind === 'deep') {
        if (G.deep) G.deep.onEvent(data); // [deep] what comes next down there, and when
      } else if (kind === 'guide') {
        // one field guide for the two of them: what she has met is added to this book too
        if (G.album) { try { G.album.merge(data); } catch (e) { /* a note that does not fit is left out */ } }
      } else if (kind === 'meal') {
        // what one of them eats feeds both (Growing Up)
        if (data && G.state === 'play' && G.chapterIndex === 3 && data.g > 0 && data.g < 0.2) {
          G.grow(data.g, [0.3, 0.3, 0.55, 1, 1][data.z] ?? 0.3); G.stats.fed = (G.stats.fed || 0) + 1; // (half a meal of her own: play/clutch.js)
          if (!this.toldMeal) { this.toldMeal = true; G.ui.toast('What one of you eats feeds you both', 'good'); }
        }
      } else if (kind === 'pass') { G.passage.onEvent(data); // she has set out for the next part of their life, and both go at the same moment
      } else if (kind === 'gate') { G.passage.onGate(data); // she waits where both must go on together
      } else if (kind === 'caught') { G.caught.hear(data, from); // something took her, she asks for a sister, or she is back
      } else if (kind === 'wash') {
        if (G.state === 'play' && G.chapterIndex === 1 && this.partner) G.ui.toast(`${this.partner.name} is at the water, waiting for you`, 'good');
      } else if (kind === 'bitten') {
        if (G.state === 'play' && this.partner) G.ui.toast(`A shark has bitten ${this.partner.name}`, 'bad');
      } else if (kind === 'part') { if (this.game.parts) this.game.parts.hear(data, from);
      } else if (kind === 'life') {
        // a word of the chapter both of them are in (chapters/base.js, say): it does there what it did here
        const C = this.game.chapter; if (data && data.c === this.game.chapterIndex && C && C.hear) C.hear(data.k, data, from);
      } else if (kind === 'ring') {
        if (G.sixpack) G.sixpack.hear(data, from); // the six pack ring round one of their heads
      } else if (kind === 'wear') {
        // what rides on her partner's shell
        this.partnerWear = (data && typeof data.id === 'string' && data.id) || null; this.partnerShell = data ? decode(data.shell) : null;
        this.dressPartner();
      } else if (kind === 'done') {
        // her life is told: the two of them see the ending together
        this.partnerDone = true;
        // (not while her own telling of the last wave of hatchlings is under way: that ends by itself)
        // (nor while she is in the middle of something of her own)
        // (nor while she plays a game or is out in today's sea)
        if (G.state === 'play' && G.chapterIndex < TODAY && !this.world.inFinale && !(G.chapter && G.chapter.stays())) G.later(1.5, () => { if (G.state === 'play' && G.chapterIndex < TODAY) G.finish(); });
      }
    };
    N.on.shared = (patch) => {
      if (patch.ch !== undefined) this.follow(patch.ch); if (G.hunt) G.hunt.onShared(patch); if (G.today) G.today.onShared(patch); if (G.play) G.play.onShared(patch); };
    // the reef garden the room keeps: as it stands on joining, and after every change
    N.on.home = (m) => this.home.onMessage(m);
    N.on.garden = (g, ev) => { if (G.garden) G.garden.onRoom(g, ev); };
    N.on.welcome = (m) => {
      if (G.garden) G.garden.onRoom(m.garden || null, null);
      if (G.today) G.today.onWelcome(m);
      if (G.play) G.play.onWelcome();
      // (a room she can come back to: its garden is kept under its code)
      try { localStorage.setItem('hatchling.room', N.code); } catch (e) { /* storage unavailable */ }
      this.refreshPanel();
      // (after a drop: what the room settled meanwhile. The outing and the games ask for theirs themselves)
      if (N.back) { if (G.hunt) G.hunt.onShared(N.shared); if (G.today && G.today.magic && G.today.inOuting) G.today.magic.onShared(N.shared); }
      // a late joiner (or a rejoin) goes to the chapter the room is in
      // (only if somebody is there: a chapter left over from another evening must not carry her off)
      const ch = N.shared.ch;
      // (and only if she is out in a life, not on her title screen: pressing Begin says hello again, the room answered with the chapter of the
      // life before, and a new life began in the middle of the old one)
      const out = m.peers.some((q) => { try { return !!(q.last && JSON.parse(q.last)[16] & 1024); } catch (e) { return false; } });
      if (ch !== undefined && G.state === 'play') { if (out) this.follow(ch); else if (G.chapterIndex < TODAY && ch !== G.chapterIndex && !(N.back && this.partner && ch > G.chapterIndex)) N.setShared({ ch: G.chapterIndex }); }
    };
    const st = N.on.status;
    N.on.status = (s) => { if (st) st(s); if (G.garden) G.garden.onStatus(); this.home.onStatus(); this.refreshPanel(); };
    N.on.tick = () => this.lineWord();
    const jn = N.on.join, lv = N.on.leave;
    N.on.join = (slot, info) => {
      if (jn) jn(slot, info);
      const p = G.players.find((q) => q.slot === slot);
      if (p && info.name) p.name = info.name;
      // (she may have chosen another species on her title screen since she opened the room)
      if (p && info.species && p.species.id !== info.species) { const sp = SPECIES.find((x) => x.id === info.species); if (sp) p.setSpecies(sp); }
      if (G.today) G.today.onPeers();
      // (and she is told what this turtle carries and has in her book, a moment after she is in)
      this.albumSaid = null; this.wearSaid = undefined; this.albumT = 1.5;
      if (G.state === 'play' || G.state === 'results') G.passage.sayWhere(true); // (and where this one is: also with the pause panel open)
      this.dressPartner();
      this.refreshPanel();
    };
    N.on.leave = (slot, lost) => { this.world.onLeave(slot); if (lv) lv(slot, lost); this.linkK = 0; if (G.today) G.today.onPeers(); this.refreshPanel(); this.lineWord(); };
  }

  // ---------------------------------------------------------------- a line that drops
  // Is the other one there, right now? (Her turtle may still hang in her place while a line is down)
  get here() { const p = this.partner; return this.on && !!p && !p.away; }
  // Or is her line only down for a moment? As long as her turtle hangs in her place she still counts, for everything the two of them wait for each
  // other with. (A stumble of a seventh of a second opened the gates, began the dance and took a nest from the one who was digging it)
  get kept() { const p = this.partner; return this.here || (!!p && !!p.away && performance.now() - p.away < HOLD); }
  // On the title screen: the other one has set out. (It said so only if the room's chapter happened to change just then: whoever began a second
  // life left the other sitting there without a word)
  titleWord() {
    const far = this.game.begins.begun, b = document.getElementById('beginBtn'); if (far === (this.farSaid || '')) return;
    this.farSaid = far; b.textContent = far ? `Join ${far}` : 'Begin her life'; this.refreshPanel(); if (far) this.game.audio.chirp();
  }
  // One quiet line at the edge of the picture while a line is down, hers or this one: what is the matter, and that nobody has to do
  // anything. Not for a stumble of a second. Asked once a second (net.js), also on the title screen and while the game is paused.
  lineWord() {
    if (this.game.state === 'title') this.titleWord();
    { // (her life is told, and she has begun the next one while this one still reads what became of her own)
      const p = this.partner, out = !!(p && p.out); if (this.partnerDone) this.told = true; if (out && this.wasOut === false && this.told) { this.anew = p.name; this.told = this.next = false; } this.wasOut = out;
      if (this.game.state === 'results') this.game.ui.friend(this.anew && out ? `${this.anew} has begun her next life. You can join her` : this.next && p ? `${p.name} is getting ready for her next life` : '');
    }
    { // (the other one is further on: this one is brought after her as soon as the rule says so, see Chapter.stays. Also when both lines were down at once and nobody was told)
      const G = this.game, N = this.net, ch = N.shared && N.shared.ch;
      if (G.state === 'play' && !G.frozen && G.travelTo === null && G.chapterIndex < TODAY && this.here && this.partner.out && ch < TODAY && !this.alone(ch)) { if ((this.behind = (this.behind || 0) + 1) > 2) { this.behind = 0; this.follow(ch); } } else this.behind = 0;
    }
    const G = this.game, N = this.net, p = this.partner, down = N.down, gone = p && p.away ? (performance.now() - p.away) / 1000 : 0;
    if (gone * 1000 > HOLD) {
      // (long enough: the sea is hers alone until the other one is back)
      G.drop(p); if (G.today) G.today.onPeers(); if (G.play) G.play.onPeers(); this.partnerCaught = false; this.refreshPanel();
      if (N.active) G.ui.toast(`${p.name} is away. Swim on, a place is kept`, 'meh', true);
    }
    let say = '', kind = '';
    if (N.joined && N.status !== 'open' && down > 1.5) say = down < 12 ? 'The line dropped. Reconnecting' : 'Still reconnecting. Swim on, everything is kept';
    else if (N.active && this.partner && gone > 1) say = `${p.name} lost the line. One moment`;
    if (say) this.wasDown = true;
    else if (this.wasDown && N.active) { this.wasDown = false; if (this.here) { this.backT = performance.now(); G.audio.chirp(); } }
    if (!say && this.backT && performance.now() - this.backT < 2600) { say = 'Together again'; kind = 'ok'; }
    if (say === this.lineSaid) return;
    this.lineSaid = say;
    if (!this.lineEl) { if (!say) return; const e = (this.lineEl = document.createElement('div')); e.className = 'net-line'; e.setAttribute('role', 'status'); e.innerHTML = '<i></i><span></span>'; document.body.appendChild(e); void e.offsetWidth; }
    if (say) { this.lineEl.lastChild.textContent = say; this.lineEl.classList.toggle('ok', kind === 'ok'); }
    this.lineEl.classList.toggle('on', !!say); document.body.classList.toggle('line-down', !!say);
  }

  // ---------------------------------------------------------------- the title panel
  bindUI() {
    const $ = (id) => document.getElementById(id);
    this.el = { btn: $('togetherBtn'), panel: $('coopPanel'), link: $('coopLink'), copy: $('coopCopy'), status: $('coopStatus') };
    if (!this.el.btn) return;
    const params = new URLSearchParams(location.search), room = params.get('room');
    this.el.btn.onclick = () => this.host();
    // the last room she was in keeps their garden: one more button beside the first takes her back to it
    let last = '';
    try { last = localStorage.getItem('hatchling.room') || ''; } catch (e) { /* storage unavailable */ }
    // (the leave button on the panel: the room is kept, and one press goes back to it)
    const apart = document.createElement('button');
    apart.className = 'coop-apart'; apart.textContent = 'Swim apart';
    apart.title = 'Your own sea, on your own. The room is kept';
    apart.onclick = () => this.apart();
    this.el.panel.appendChild(apart);
    if (/^[a-z0-9]{6,16}$/.test(last) && !room) {
      const row = document.createElement('div'), reef = document.createElement('button');
      row.className = 'together-row';
      reef.className = 'together'; reef.id = 'reefBtn'; reef.textContent = 'Back to our reef';
      reef.title = 'The room you last played in, with the garden the two of you planted';
      this.el.btn.before(row);
      row.append(this.el.btn, reef);
      reef.onclick = () => this.host(last);
      this.el.row = row;
      // once they have a room the game opens in it, alone or not: that is where the garden and everything else they made
      // is kept, and where a bottle would be waiting (unless she chose to swim apart, or a test wants the plain game)
      let own = false;
      try { own = localStorage.getItem('hatchling.apart') === '1'; } catch (e) { /* storage unavailable */ }
      if (!own && !params.has('ch') && !params.has('apart')) this.host(last);
    }
    this.el.copy.onclick = async () => {
      try { await navigator.clipboard.writeText(this.el.link.value); this.el.copy.textContent = 'Copied'; } catch (e) { this.el.link.select(); }
      setTimeout(() => { this.el.copy.textContent = 'Copy link'; }, 1600);
    };
    if (room) { this.join(room.toLowerCase()); }
  }

  hello() {
    const G = this.game, el = document.getElementById('turtleName');
    return { name: (G.turtleName || (el && el.value) || 'Nokomis').trim().slice(0, 16), species: G.species.id };
  }

  // make a room and put its code in the address bar: that address is the invitation
  // (with a code: go back to that room, where the garden is)
  host(back) {
    const code = back || Net.newCode(8);
    try { localStorage.removeItem('hatchling.apart'); } catch (e) { /* storage unavailable */ }
    const u = new URL(location.href);
    u.searchParams.set('room', code);
    try { history.replaceState(null, '', u.toString()); } catch (e) { /* file: or sandboxed */ }
    this.join(code);
  }

  // out of the room, to her own sea (from the title screen)
  apart() {
    try { localStorage.setItem('hatchling.apart', '1'); } catch (e) { /* storage unavailable */ }
    window.onbeforeunload = null;
    // (hung up first: a page that only goes away can leave the room believing she is still in it)
    this.net.close();
    setTimeout(() => { location.href = location.pathname; }, 120);
  }

  join(code) {
    if (this.net.status === 'off') this.net.connect(code, this.hello());
    this.refreshPanel();
  }

  // name or species changed on the title screen: tell the room
  // (kept for the next time the line drops too: a rejoin used to bring back the name the title screen had first suggested)
  rename() { this.net.hello = this.hello(); if (this.net.ws && this.net.status === 'open') this.net.sendJSON({ t: 'hello', ...this.hello() }); }

  refreshPanel() {
    const E = this.el;
    if (!E || !E.btn) return;
    const N = this.net, inRoom = N.status !== 'off' || !!N.code;
    E.btn.classList.toggle('hidden', inRoom);
    if (E.row) E.row.classList.toggle('hidden', inRoom);
    E.panel.classList.toggle('hidden', !inRoom);
    if (!inRoom) return;
    E.link.value = N.link();
    const who = this.partner;
    const ch = N.shared && N.shared.ch;
    E.status.textContent = N.status === 'open'
      ? (who ? (this.game.today && this.game.today.partnerIn ? `${who.name} is out on today's sea` : `${who.name} is here${ch !== undefined && who.out && this.game.state === 'title' ? ' and has begun. Begin to join her' : ''}`) : 'Room open. Send the link, then begin whenever you like')
      : N.status === 'full' ? 'That room already has two turtles' : N.joined ? 'The line dropped. Reconnecting' : 'Opening the room';
    E.status.classList.toggle('ok', N.status === 'open' && !!who);
  }

  // ---------------------------------------------------------------- chapters together
  // the other one, if the two of them are growing up side by side (and not if she is a grown turtle on her way home: whoever came after her was grown
  // herself in seconds, and had nothing left to do there)
  get mate3() { const p = this.here && this.game.chapterIndex === 3 && this.game.passage.mateCh === 3 && this.partner; return p && p.visible ? p : null; }
  // the chapter the game should start in: the one her partner is in, if she is already out there. (She has said which: the room only knows the farthest
  // that one of them has been, and that may have been this one, in the life she has just ended)
  startChapter(ch) {
    const N = this.net, room = N.shared && N.shared.ch, out = this.on && this.partner && this.partner.out, at = this.game.passage.mateAt, s = at < TODAY ? at : room; // (today's sea is no part of a life)
    const to = out && !this.partnerDone && s !== undefined && s > ch ? s : ch; // (not a chapter left over from another evening)
    if (out && room > to) N.setShared({ ch: to }); // (or its welcome sends her on to there after all)
    return to;
  }

  // called by the game whenever a chapter begins here
  onGoto(i, soft = false) {
    if (!this.on) return;
    const P = this.game.player;
    // side by side, not inside each other (a game has its own places: a push here gave one of them a head start)
    const game = this.game.play && this.game.play.on;
    const side = (this.net.slot ? 1 : -1) * Math.max(0.35, P.size * 0.9);
    // (nothing hides the moment two turn from the school toward her: there they swim side by side already, and a push with a new lens was a hop in the picture)
    const seen = i === 5 && this.game.passage.on && this.partner && this.partner.pos.distanceTo(P.pos) > P.size * 1.2;
    if (!soft && !game && !seen && (P.mode === 'land' || P.mode === 'swim')) { P.pos.x += side; this.game.rig.snap(P); }
    // (today's outing is not a chapter of a life: the room's chapter stays where their lives left it)
    if (i >= TODAY) return;
    // (the room keeps the part the first of them has reached: whoever comes after inside the same chapter does not take it back)
    const at = this.net.shared.ch, ahead = at > i && actOf(at) === actOf(i) && this.here && this.partner.out;
    if (!this.following && at !== i && !ahead) this.net.setShared({ ch: i });
    // a new life in the same room: the freighter hides her things somewhere new
    if (i === 0 && !this.following) {
      const sh = this.net.shared;
      if ((sh.huntFound && sh.huntFound.length) || sh.huntDone || sh.huntDoor) this.net.setShared({ huntFound: [], huntDoor: 0, huntDone: 0, huntN: (sh.huntN || 0) + 1 });
    }
  }

  // The other one is in part ch. from: where she set out from, if this one has just heard her say so
  follow(ch, from) {
    const G = this.game;
    if (G.state !== 'play' || ch === G.chapterIndex || ch === G.travelTo || typeof ch !== 'number') { this.refreshPanel(); return; }
    // (out on today's sea she is not pulled into a life, nor a life into the outing: the outing has its own way in)
    if (G.chapterIndex === TODAY || ch >= TODAY) { this.refreshPanel(); return; }
    // never backward: a rejoin must not drag the room back
    if (actOf(ch) < actOf(G.chapterIndex)) { this.net.setShared({ ch: G.chapterIndex }); return; }
    // and inside one chapter not at all: the first one out of the nest used to pull the other out of her egg, and the first one in the water
    // took her off the sand. Each comes when she is there
    // (that is the first chapter. In the later ones both go on together: whoever had the pause panel open when the dance began stayed behind for good)
    if (this.alone(ch)) { this.refreshPanel(); return; }
    // She is on her way somewhere herself: she is asked again when she is there (lineWord). Only one who has just pressed Begin, with nothing behind
    // her, still turns round for the one who is out there. (A life carried on in the middle of the gathering was sent on by the room's welcome)
    if (G.travelTo !== null && (G.chapterIndex !== undefined || G.carried || (G.passage.on && G.passage.to >= ch))) return;
    if (G.chapter && G.chapter.stays(from)) { this.refreshPanel(); return; } // (is this hers, or does she come along? The rule: Chapter.stays)
    const who = this.partner;
    this.rescue = false;
    G.goto(ch, { follow: true, put: () => { if (who) G.player.growth = Math.max(G.player.growth, who.growth || 0); }, then: () => {
      // out at sea she is brought to her partner's side: the two of them go on together from where the leader is
      // (a part that begins at a place of its own puts both of them there. As long as the other one is still on her way to it, her turtle is where the
      // last part ended: beside that, the one who was brought along was left 780 m behind)
      const own = ch === 4 || ch >= 6;
      if (ch >= 2 && who && who.visible && G.chapterIndex === ch && (!own || G.passage.mateIs(ch))) {
        const P = G.player, side = (this.net.slot ? 1 : -1) * Math.max(0.5, P.size * 1.1);
        P.placeAt(who.pos.clone().add(new THREE.Vector3(side, 0, 0)), who.yaw, who.mode === 'land' ? 'land' : 'swim');
        P.vel.set(0, 0, 0);
        G.rig.snap(P);
      }
      G.ui.toast(who ? `${who.name} leads the way` : 'Catching up with the room', 'good');
    } });
  }

  // Is there nothing to follow to? Behind her, or a part of the first chapter, where each goes at her own pace
  alone(ch) { const at = this.game.chapterIndex; return ch <= at || (actOf(ch) === 0 && actOf(at) === 0); }

  // One life for the two of them: its shells, its teeth, the deep and what lies there, the ring. Each may have drawn her own, in the same
  // moment or before the line was open: the host's counts, whatever part of it they are in. (As a number that gives the host's own again)
  agree() {
    const G = this.game, N = this.net;
    if (N.seed === null || G.chapterIndex >= TODAY) return;
    if (N.isHost) {
      if (this.ss === undefined) this.ss = ((G.skySeed ?? G.worldSeed) ^ N.seed) >>> 0;
      if (N.shared.ss !== this.ss) N.setShared({ ss: this.ss });
    } else if (N.shared.ss !== undefined) this.ss = N.shared.ss; else return;
    G.skySeed = (N.seed ^ this.ss) >>> 0;
  }

  onFinish() {
    const N = this.net, c = this.game.passage.mateAt; if (!N.joined) return; N.event('done', {});
    // (from now on the room is where the other one still plays: nobody is brought to a place where there is no one)
    if (this.partner && this.partner.out && c < N.shared.ch) N.setShared({ ch: c });
  }

  // ---------------------------------------------------------------- rescue
  // one use per rescue: the chapter's own escape code asks, and frees her if it is true
  takeRescue() { const r = this.rescue; this.rescue = false; return r; }
  // how long a grab lasts before it is fatal: longer with a partner on the way
  get patience() { return this.here ? 2.4 : 1; }

  // ---------------------------------------------------------------- talking
  emote(k) {
    const G = this.game, P = G.player;
    if (this.emoteT > 0) return;
    this.emoteT = 0.7;
    this.show(k, P);
    if (this.on) this.net.event('emote', { k });
  }

  show(k, who) {
    const G = this.game;
    if (!who) return;
    const near = who.pos.distanceTo(G.player.pos) < 60;
    if (k === 'chirp') { if (near) G.audio.chirp(); }
    else if (k === 'spin' || k === 'pop') { who.spinT = 0.9; if (k === 'pop') who.hopT = 0.55; if (near) G.audio.chirp(); }
    else if (k === 'heart' || k === 'rescue') this.heart(who);
    this.pops.push({ who, k, t: 0, el: this.popEl(ICON[k] || '') });
  }

  // a heart drawn in bubbles above her, facing the lens
  heart(who) {
    const G = this.game, cam = G.camera;
    _r.setFromMatrixColumn(cam.matrixWorld, 0); _u.setFromMatrixColumn(cam.matrixWorld, 1);
    const s = Math.max(0.05, who.size * 0.045), c = _v.copy(who.pos).addScaledVector(_u, who.size * 0.9);
    const B = G.particles.bubbles;
    for (let i = 0; i < 22; i++) {
      const t = (i / 22) * TAU;
      const hx = 16 * Math.pow(Math.sin(t), 3), hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      const x = c.x + (_r.x * hx + _u.x * hy) * s, y = c.y + (_r.y * hx + _u.y * hy) * s, z = c.z + (_r.z * hx + _u.z * hy) * s;
      if (B.spawn) B.spawn(x, y, z, 0, 0.25 + who.size * 0.2, 0, 1.6, Math.max(0.03, who.size * 0.07));
    }
    if (who.pos.distanceTo(G.player.pos) < 60) G.audio.chime && G.audio.chirp();
  }

  popEl(text) {
    const d = document.createElement('div');
    d.className = 'coop-pop';
    d.textContent = text;
    document.body.appendChild(d);
    return d;
  }

  // ---------------------------------------------------------------- every frame
  // her partner's turtle carries the hitchhiker her partner chose
  dressPartner() {
    const p = this.partner;
    if (!p || !p.model || !p.model.setAccessory) return;
    const id = this.partnerWear || null;
    const d = this.partnerShell; if (d && code(p.model.design || NATURAL) !== code(d)) prepareArt(d.p).then(() => { if (this.partner === p && this.partnerShell === d) p.model.setDesign(d); });
    if ((p.model.accessoryId || null) !== id) { try { p.model.setAccessory(id); } catch (e) { /* a rider this build does not know */ } }
  }

  // the book is shared: say what this turtle carries when it changes, and her field notes when they have grown
  shareAlbum(dt) {
    const G = this.game, N = this.net, A = G.album;
    if (!A || !N.active || !N.peers.size) return;
    this.albumT = (this.albumT ?? 1.5) - dt;
    if (this.albumT > 0) return;
    this.albumT = 4;
    const wear = A.currentAccessory() || null, shell = G.shellshop ? code(G.shellshop.design) : '';
    if (wear + shell !== this.wearSaid) { this.wearSaid = wear + shell; N.event('wear', { id: wear, shell }); }
    let st = null;
    try { st = A.exportState(); } catch (e) { return; }
    const size = st ? Object.keys(st.c || {}).length * 1e6 + Object.keys(st.s || {}).length * 1e3 + Object.keys(st.t || {}).length + Object.values(st.t || {}).reduce((a, r) => a + ((r && r.n) || 0), 0) * 1e-3 : 0;
    if (st && size !== this.albumSaid) { this.albumSaid = size; N.event('guide', st); }
    this.dressPartner();
  }

  // where the other one is: a small mark over her, or at the edge of the picture, once she is out of easy sight
  pointer(dt) {
    const G = this.game, P = G.player, who = this.partner, ring = G.sixpack && G.sixpack.st && G.sixpack.st !== 'off';
    const d = who && who.visible ? P.pos.distanceTo(who.pos) : 0, far = G.chapterIndex && P.mode === 'land' && P.size < 1 ? TUNE.pair.sand : TUNE.pair.mark + P.size * 4;
    const may = this.here && who.visible && G.state === 'play' && !G.paused && !(G.play && G.play.on) && !ring && !(G.photo && G.photo.on) && !G.rig.noClip, away = may && (this.partnerCaught ? d > 5 : d > (this.markOn ? far * 0.75 : far));
    // (near her, and not in the picture: behind her, or just beside it. Then the arrow and her name, a little quieter, and no meters. It took fifteen meters before anything said where she was)
    const at = may ? edgePlace(G.camera, who.pos, who.size * 0.9, (this.markAt ||= {})) : null; this.hidT = at && !at.inside ? Math.min(0.7, (this.hidT || 0) + dt) : Math.max(0, Math.min(0.25, this.hidT || 0) - dt);
    const close = may && !away && G.chapterIndex !== 0 && (this.markNear ? this.hidT > 0 : this.hidT > 0.6), on = away || close; this.markOn = !!away; this.markNear = !!close;
    if (!this.mark) { if (!on) return; const e = (this.mark = document.createElement('div')); e.className = 'mate-tag'; e.innerHTML = '<i></i><b></b><span></span>'; document.body.appendChild(e); }
    const E = this.mark; E.classList.toggle('on', !!on); if (!on) return;
    E.classList.toggle('help', this.partnerCaught); E.classList.toggle('near', !!close); this.beside(at);
    E.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) translate(-50%, -100%)`;
    E.classList.toggle('off', !at.inside); E.firstChild.style.transform = at.inside ? '' : `rotate(${(at.angle * 57.2958 + 90).toFixed(1)}deg)`;
    const m = close ? '' : `${Math.round(d * 0.9)} m`; if (this.markSays !== who.name + m) { this.markSays = who.name + m; E.children[1].textContent = who.name; E.children[2].textContent = m; }
  }

  // Her mark keeps clear of what else has a mark: the fin of the shark, and the names of the nest places. (They lay on each other, and neither could be read)
  beside(at) {
    const G = this.game, F = G.finTag && G.finTag.classList.contains('on') ? G.finAt : null, low = innerHeight - 132;
    if (F && Math.abs(F.x - at.x) < 64 && Math.abs(F.y - at.y) < 66) { this.markUp ||= at.y < F.y ? -1 : 1; let y = F.y + this.markUp * 66; if (y > low || y < 90) y = F.y - this.markUp * 66; at.y = y; } else this.markUp = 0;
    const T = G.chapter && G.chapter.tags; if (T && T.length) for (const t of T) { if (!(+t.style.opacity > 0)) continue; const r = t.getBoundingClientRect(); if (Math.abs((r.left + r.right) / 2 - at.x) < r.width / 2 + 36 && at.y > r.top - 6 && at.y - 52 < r.bottom + 4) at.y = Math.max(60, r.top - 8); }
  }

  // on the sand as well: after a rescue the two of them sat half inside each other's shells
  asunder(P, who) {
    if (!P.control || P.lockAnim || P.grabbed || who.grabbed) return; const r = (P.size + who.size) * 0.42, x = P.pos.x - who.pos.x, z = P.pos.z - who.pos.z, l = Math.hypot(x, z), v = 3 * (r - l);
    if (v > 0) { P.landDrift.x += (l > 1e-3 ? x / l : this.net.slot ? 1 : -1) * v; if (l > 1e-3) P.landDrift.z += (z / l) * v; }
  }

  update(dt) {
    const G = this.game, P = G.player, I = G.input, who = this.partner;
    this.shareAlbum(dt); this.pointer(dt);
    this.emoteT = Math.max(0, this.emoteT - dt);
    // floating marks above whoever spoke
    for (let i = this.pops.length - 1; i >= 0; i--) {
      const p = this.pops[i];
      p.t += dt;
      _v.copy(p.who.pos); _v.y += p.who.size * (0.8 + p.t * 0.5);
      _v.project(G.camera);
      const vis = _v.z < 1 && p.t < 1.4;
      p.el.style.opacity = vis ? String(Math.min(1, (1.4 - p.t) * 2.5)) : '0';
      p.el.style.transform = `translate(${((_v.x + 1) / 2) * innerWidth}px, ${((1 - _v.y) / 2) * innerHeight}px) translate(-50%, -100%)`;
      if (p.t >= 1.4) { p.el.remove(); this.pops.splice(i, 1); }
    }
    if (G.state !== 'play') return;
    if (this.on) this.agree();
    this.world.update(dt);
    // anyone can chirp, spin and blow a heart, alone too
    if (!(G.play && (G.play.picking || (G.play.cur && G.play.cur.ownKeys))) && !G.caught.on) {
      if (I.tap('Digit1')) this.emote('chirp');
      if (I.tap('Digit2')) this.emote('spin');
      if (I.tap('Digit3')) this.emote('heart');
    }
    P.reach = this.on && I.down('KeyF');
    if (!this.here || !who.visible) { this.linkK = Math.max(0, this.linkK - dt * 3); P.linkBoost = 1 + 0.32 * this.linkK; this.partnerCaught = false; return; }
    // (generous, and sticky once held: each sees the other a tenth of a second in the past)
    const d = P.pos.distanceTo(who.pos), reachD = ((P.size + who.size) * 1.5 + 1.6) * (this.linkK > 0.5 ? 1.6 : 1);
    // ---- hold flippers: both reaching, close, in the water
    // (two bodies are two bodies: they slide apart instead of into one. Each window moves its own. The games judge a touch themselves, except where
    // a game says so: `bodies`)
    const room = (P.size + who.size) * 0.34, L = G.play;
    if (d < room && (!L || !L.on || (L.cur && L.cur.bodies)) && P.control && P.mode === 'swim' && who.mode === 'swim' && !P.lockAnim) { _v.copy(P.pos).sub(who.pos); if (_v.lengthSq() < 1e-3) _v.set(this.net.slot ? 1 : -1, 0, 0.2); _v.normalize(); _v.y *= 0.5; P.ext.addScaledVector(_v, (1 - d / room) * 12); }
    if (P.mode === 'land' && who.mode === 'land') this.asunder(P, who);
    const linked = P.reach && who.reach && d < reachD && P.mode === 'swim' && who.mode === 'swim';
    const was = this.linkK > 0.5;
    this.linkK = Math.max(0, Math.min(1, this.linkK + (linked ? dt * 2.5 : -dt * 3)));
    P.linkBoost = 1 + 0.32 * this.linkK;
    if (!was && this.linkK > 0.5) { G.ui.toast('Flipper in flipper: faster together', 'good'); this.heart(P); }
    if (linked && Math.random() < dt * 5) G.particles.bubbles.burst(_v.copy(P.pos).lerp(who.pos, 0.5), 1, 0.4, 0.9, 0.04);
    // ---- she is caught: go to her
    const caught = !!(who.grabbed || who.entangled);
    if (caught && !this.partnerCaught) { G.ui.toast(`${who.name} is caught. Get to her and tap Space`, 'bad'); G.audio.hurt && G.audio.chirp(); }
    // (the one who helped hears of it too)
    this.helpT = Math.max(0, (this.helpT || 0) - dt); if (!caught && this.partnerCaught && this.helpT > 0) { this.helpT = 0; G.ui.toast(`You set ${who.name} free`, 'good'); }
    this.partnerCaught = caught;
    // (nobody is left behind: the smaller one makes up what is missing)
    if (this.mate3 && who.growth > P.growth + 0.004) P.growth = Math.min(who.growth, P.growth + dt * TUNE.pair.catchUp);
    if (caught) {
      const close = d < (P.size + who.size) * 1.2 + 1.6;
      this.askT -= dt;
      if (close && this.askT <= 0) { G.ui.prompt(`Tap Space to free ${who.name}`); this.asked = true; }
      else if (!close && this.asked) { this.asked = false; G.ui.prompt(''); }
      if (close && I.action && this.askT <= 0) {
        this.askT = 1.2; this.helpT = 4;
        this.net.event('rescue', {});
        this.heart(who);
        G.ui.prompt('');
        G.stats.rescues = (G.stats.rescues || 0) + 1;
      }
    } else if (this.asked) { this.asked = false; G.ui.prompt(''); }
  }
}
