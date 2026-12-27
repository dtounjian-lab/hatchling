// The page side of tools/sound.mjs: every sound of the game, called through the game's own code on an AudioEngine that
// has been given a context which renders to memory. Nothing in here can be heard.
import * as THREE from 'three';
import { AudioEngine } from '/src/audio/audio.js';
import { DeepSound } from '/src/creatures/deepSound.js';
import { Seashells, SHORE } from '/src/world/shells.js';
import { Whale as MagicWhale } from '/src/today/magic-whale.js';
import { OldWhale } from '/src/play/games/whale.js';
import { BreachContest } from '/src/play/games/breach.js';
import { CrabRun } from '/src/play/games/crabs.js';
import { HideSeek } from '/src/play/games/hide.js';
import { KeepAway } from '/src/play/games/keepaway.js';
import { OctopusHat } from '/src/play/games/octopus.js';
import { OctopusActor } from '/src/play/octopus-actor.js';
import { TrustMe } from '/src/play/games/slab.js';
import { BigSweep } from '/src/play/games/sweep.js';
import { Bottle } from '/src/play/games/bottle.js';
import { Cove } from '/src/play/games/cove.js';
import { RiverRace } from '/src/play/games/race.js';
import { Play } from '/src/play/play.js';

export { AudioEngine };
export const RATE = 48000, FPS = 60, FROM = 1; // seconds of quiet before a sound starts, so every filter has settled
const seeded = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const nothing = new Proxy(function () {}, { get: (o, k) => (k === Symbol.toPrimitive ? () => 0 : nothing), apply: () => nothing, set: () => true });
const QUIET = { under: 0, surf: 0, wind: 0, depth: 6, engine: 0, enginePitch: 0, rush: 0, bank: 0, mood: 'reef', intensity: 0.4 };

// a game that has ears and nothing else
function world(A, sim) {
  const v = () => new THREE.Vector3();
  const G = { audio: A, player: { pos: v(), vel: v(), aimYaw: 0, size: 1 }, camera: { position: v() }, rig: { shake() {} }, particles: nothing, later: (s, f) => sim.at(sim.t + s, f), ui: nothing, atmos: { underwater: true }, state: 'play' };
  const play = { game: G, me: 0, P: G.player, turtle: () => ({ pos: v(), forward: (o) => (o || v()).set(0, 0, 1) }), other: null, name: () => '', say() {}, pair: true, res: { win: 0 }, keyHint() {} };
  const as = (C, more = {}) => { const o = Object.create(C.prototype); for (const [k, value] of Object.entries({ game: G, play, n: { rolls: [0, 0] }, at: v(), loud: () => 1, far: () => 1, ...more })) Object.defineProperty(o, k, { value, writable: true }); return o; };
  return {
    G, play, deep: new DeepSound(G), shells: as(Seashells), magic: as(MagicWhale, { off: 0, dir: 1 }), whale: as(OldWhale), breach: as(BreachContest), crabs: as(CrabRun), hide: as(HideSeek), keep: as(KeepAway), octo: as(OctopusHat), oct: as(OctopusActor),
    slab: as(TrustMe), sweep: as(BigSweep, { skiff: { mid: v() } }), bottle: as(Bottle), cove: as(Cove.World, { stepN: 0, T: { def: (id) => ({ kind: id === 'glass' ? 'glass' : 'thing' }) } }), race: as(RiverRace), playing: as(Play, { game: G }),
  };
}

// (said twice below: once alone, once in the storms)
const THUNDER = "const v = 1 / S.far ** 0.5; A.noiseHit(A.now, 2.8, 'lowpass', 420, 70, 0.6 * v, 0.7); A.noiseHit(A.now + 0.5, 3.8, 'lowpass', 240, 55, 0.7 * v, 0.7); A.noiseHit(A.now + 1.3, 3.2, 'lowpass', 180, 50, 0.6 * v, 0.7);", thunder = new Function('A', `const S = { far: 1 }; ${THUNDER}`);
// name, group, seconds, under water or not, what to do. `src` (file, exact text): said inside the game's own flow, so the tool
// checks that this very text still stands in that file and runs it
const S = [], add = (group, under, list) => list.forEach(([name, sec, run, o]) => S.push({ name, group, under, sec, run, ...o }));
add('old', 1, [
  ['stroke', 1, (A) => A.stroke(1)], ['chomp good', 1.2, (A) => A.chomp(1)], ['chomp fair', 1.2, (A) => A.chomp(0.5)], ['chomp plastic', 1, (A) => A.chomp(0)], ['pickup', 3, (A) => A.pickup()], ['hurt', 1.2, (A) => A.hurt()],
  ['bubble', 0.6, (A) => A.bubble()], ['chirp', 0.8, (A) => A.chirp()], ['chime', 3.4, (A) => A.chime()], ['swell', 4.2, (A) => A.swell()], ['dolphin', 2, (A) => A.dolphin(0.7), { clicks: true }], ['whale', 7, (A) => A.whale()], ['heartbeat', 1, (A) => A.heartbeat()], ['note', 3, (A) => A.note(2, 0.2)], ['dash', 1.4, (A) => A.dash()],
]);
add('old', 0, [
  ['thud', 1, (A) => A.thud(0.8)], ['gull', 1.4, (A) => A.gull(0.6)], ['crab', 0.9, (A) => A.crab()], ['splash', 1.8, (A) => A.splash(0.8)], ['wave', 3, (A) => A.wave(0.8)], ['dig', 0.8, (A) => A.dig()], ['egg', 2.6, (A) => A.egg()], ['crack', 0.5, (A) => A.crack()],
]);
add('beach', 0, [
  ['squawk', 1.8, (A) => A.squawk(0.7)], ['whistle', 1.4, (A) => A.whistle(0.8, 0.8)], ['flump', 1.2, (A) => A.flump(1)], ['pop', 2.6, (A) => A.pop(1)], ['wriggle', 0.6, (A) => A.wriggle(0.6)], ['topple', 2.4, (A) => A.topple(1)],
  ['wheels coming', 5, (A) => A.quad(0.46, 1.11, 0.5, 0), { loop: true }], ['wheels here', 5, (A) => A.quad(0.97, 1.05, 0.4, 0.8), { loop: true }], ['board', 4, (A) => A.hiss(0.9), { loop: true }], ['bare feet', 2, (A) => A.slap(0.8)],
]);
add('swim', 1, [
  ['kick', 1, (A) => A.stroke(1.7)], ['bump', 1.2, (A) => A.flump(0.3)], ['dash ready', 0.5, (A) => A.ready_()],
  ['rush full speed', 5, () => {}, { state: { rush: 1 }, loop: true }], ['rush dash', 5, () => {}, { state: { rush: 1.8 }, loop: true }], ['bank', 5, () => {}, { state: { rush: 1, bank: 1 }, loop: true }],
]);
add('deep', 1, ['low', 'pass', 'dark', 'bubbles', 'fish', 'lid', 'flush', 'snap', 'click', 'gulp', 'wave', 'invite', 'find'].map((k) => ['deep ' + k, { low: 11.5, pass: 10, dark: 7, bubbles: 8, fish: 4, lid: 5.5, flush: 7, snap: 2.4, click: 0.6, gulp: 2.4, wave: 4, invite: 9, find: 4 }[k], (A, W) => W.deep[k](0)]));
add('deep', 1, ['gulper', 'goblin', 'squid', 'siphon', 'legend'].map((k) => ['deep come ' + k, 14, (A, W) => W.deep.come(k)]));
add('shells', 0, [['shell met', 0.8, (A, W) => W.shells.sound(SHORE[0], 0.6)], ['shell common', 3, (A, W) => W.shells.sound(SHORE.find((s) => s.shore === 'common'), 1)], ['shell uncommon', 3, (A, W) => W.shells.sound(SHORE.find((s) => s.shore === 'uncommon'), 1)], ['shell rare', 3.4, (A, W) => W.shells.sound(SHORE.find((s) => s.shore === 'rare'), 1)], ['shell tick', 0.5, (A, W) => W.shells.tickSound()]]);
add('today', 1, [
  ['far whale', 6, (A, W) => W.magic.call({ a: 0 }, 1)],
  ['manta', 3.4, null, { src: ['src/today/magic-manta.js', "G.audio.noiseHit(G.audio.now, 2.6, 'lowpass', 380, 130, 0.3, 0.6)"] }],
]);
add('today', 0, [
  ['thunder', 6, null, { src: ['src/today/florida.js', THUNDER], with: { S: { far: 1 } } }],
  ['star falls in', 4, null, { src: ['src/today/magic-stars.js', "A.noiseHit(A.now + d, 2.8, 'lowpass', 160, 40, 0.5 * v, 0.7); A.noiseHit(A.now + d + 0.12, 2.4, 'bandpass', 1300, 380, 0.13 * v, 0.6);"], with: { d: 0.1, v: 0.9 } }],
]);
add('ring', 1, [
  ['ring pull', 0.8, null, { src: ['src/play/sixpack.js', "this.tone('triangle', 150 + s * 420, 210 + s * 760, 0.2, own ? 0.2 : 0.12);"], with: { s: 0.5, own: true } }],
  ['ring both', 0.9, null, { src: ['src/play/sixpack.js', "this.tone('sawtooth', 90 + d.v * 160, 130 + d.v * 330, 0.34, 0.09);"], with: { d: { v: 0.6 } } }],
  ['ring beat', 0.6, null, { src: ['src/play/sixpack.js', "this.tone('sine', 128, 74, 0.13, 0.34); this.tone('sine', 660, 660, 0.05, 0.05);"] }],
  ['ring on', 0.8, null, { src: ['src/play/sixpack.js', "this.tone('sine', 220, 900, 0.09, 0.4); this.tone('sine', 900, 300, 0.16, 0.25, 0.1);"] }],
  ['ring snaps', 1.6, null, { src: ['src/play/sixpack.js', "this.tone('square', 1500, 180, 0.07, 0.16); this.tone('sine', 190, 1500, 0.1, 0.4); this.tone('sine', 1300, 240, 0.75, 0.16, 0.06); if (G.audio.ready) { G.audio.crack(); G.audio.noiseHit(G.audio.now, 0.5, 'bandpass', 1800, 300, 0.4); }"] }],
  ['ring slips', 0.7, null, { src: ['src/play/sixpack.js', "this.tone('sine', 500, 240, 0.14, 0.25);"] }],
]);
add('games', 1, [
  ['count 3 2 1', 3, null, { src: ['src/play/play.js', "A.pluck(t, 523.25, 0.3)"] }],
  ['count go', 3, null, { src: ['src/play/play.js', "[523.25, 783.99, 1046.5].forEach((f, i) => A.pluck(t + i * 0.05, f, 0.26))"] }],
  ['result won', 3.4, null, { src: ['src/play/play.js', "(up ? [60, 64, 67, 72, 76] : [67, 64, 60]).forEach((k, i) => A.pluck(t + i * (up ? 0.09 : 0.16), 440 * 2 ** ((k - 69) / 12), 0.24))"], with: { up: 1 } }],
  ['result lost', 3.4, null, { src: ['src/play/play.js', "(up ? [60, 64, 67, 72, 76] : [67, 64, 60]).forEach((k, i) => A.pluck(t + i * (up ? 0.09 : 0.16), 440 * 2 ** ((k - 69) / 12), 0.24))"], with: { up: 0 } }],
  ['treasure rare', 3.4, null, { src: ['src/play/treasures.js', "(t.rare ? [72, 76, 79, 84, 88] : [72, 76, 79]).forEach((k, i) => A.pluck(A.now + i * 0.08, 440 * 2 ** ((k - 69) / 12), 0.2))"], with: { t: { rare: 1 } } }],
]);
add('race', 1, [
  ['race current', 1.8, null, { src: ['src/play/games/race.js', "A.noiseHit(A.now, 1.1, 'bandpass', 240, 1700, 0.4, 0.8);"] }],
  ['race alongside', 0.8, null, { src: ['src/play/games/race.js', "A.noiseHit(A.now, 0.3, 'bandpass', 500, 1500, 0.28, 1.4);"] }],
  ['race leaves', 1, null, { src: ['src/play/games/race.js', "A.noiseHit(A.now, 0.5, 'lowpass', 900, 200, 0.22, 0.6);"] }],
  ['race back in', 1, null, { src: ['src/play/games/race.js', "A.noiseHit(A.now, 0.5, 'bandpass', 300, 1500, 0.3, 0.9);"] }],
  ['race sling', 1.6, null, { src: ['src/play/games/race.js', "A.noiseHit(A.now, 0.9, 'bandpass', 300, 3200, 0.6, 1.0); A.tone(A.now, 'sine', 180, 620, 0.45, 0.16);"] }],
  ['race ink', 1, null, { src: ['src/play/games/race.js', "A.noiseHit(A.now, 0.45, 'lowpass', 1400, 160, 0.6 * d, 0.8); A.tone(A.now, 'sine', 210, 70, 0.28, 0.35 * d);"], with: { d: 1 } }],
  ['race inked', 1.4, null, { src: ['src/play/games/race.js', "A.noiseHit(A.now, 0.5, 'lowpass', 2200, 220, 0.7, 0.7); A.squawk(0.25);"] }],
  ['race lap', 3, null, { src: ['src/play/games/race.js', "[523.25, 659.25, 783.99].forEach((f, i) => A.pluck(A.now + i * 0.08, f, 0.26));"] }],
  ['race finish', 3.2, null, { src: ['src/play/games/race.js', "[523.25, 659.25, 783.99, 1046.5].forEach((f, i) => A.pluck(A.now + i * 0.07, f, 0.28)); A.noiseHit(A.now, 1.2, 'highpass', 1500, 3200, 0.16, 0.6);"] }],
  ['race thump', 1.2, (A, W) => W.race.thump(new THREE.Vector3(), 1)],
  ['race river', 2, null, { src: ['src/play/games/race.js', "A.noiseHit(A.now, 0.95, 'bandpass', 260 + v * 260, 220 + v * 300, 0.05 * v * q.grip, 0.6);"], with: { v: 1.3, q: { grip: 1 } } }],
  ['race shoved', 1.4, null, { src: ['src/play/games/race.js', "A.noiseHit(A.now, 0.8, 'bandpass', 2400, 400, 0.4, 1.0);"] }],
]);
add('keepaway', 1, [
  ['keep roll', 0.9, (A, W) => W.keep.rolled(1, W.play.turtle(1))], ['keep dash', 1, (A, W) => W.keep.dashed(1)], ['keep tug', 0.6, (A, W) => W.keep.pull(1)], ['keep snatch', 2.8, (A, W) => W.keep.snatch(1)], ['keep robbed', 1.4, (A, W) => W.keep.robbed()], ['keep missed', 2, (A, W) => W.keep.whee(1)], ['keep laugh', 0.9, (A, W) => W.keep.laugh(1)],
  ['keep pod clicks', 2.4, null, { src: ['src/play/games/keepaway.js', "let q = A.now, gap = 0.15; for (let i = 0; i < 32; i++) { A.noiseHit(q, 0.012, 'highpass', 3200 + i * 130, 3000 + i * 120, 0.32); A.tone(q, 'sine', 900 + i * 70, 900 + i * 60, 0.02, 0.09); q += gap; gap = Math.max(0.026, gap * 0.89); }"] }],
  ['keep double', 3, null, { src: ['src/play/games/keepaway.js', "[659.3, 880, 1318.5].forEach((f, i) => A.pluck(A.now + i * 0.09, f, 0.16));"] }],
]);
add('breach', 0, [['ring', 3], ['now', 2.6], ['again', 2.8], ['up', 2.6, 12], ['flip', 2.8, 2], ['plip', 2.8], ['splash', 1.8, 0.8], ['slap', 1.8], ['soak', 1.8], ['call', 2.8], ['vote', 2.8, 5], ['board', 2.8, 8], ['total', 2.8, 24], ['cheer', 2], ['boo', 2], ['laugh', 1.4], ['snore', 2.8], ['mullet', 1.8], ['smack', 0.9], ['bonk', 1.2], ['gulp', 0.9], ['snap', 0.6]].map(([k, sec, v]) => ['breach ' + k, sec, (A, W) => W.breach.sound(k, v || 0)]));
add('whale', 0, [['touch', 1.2, 0.7], ['hum', 2.2, 1], ['bliss', 4.4, 1], ['no', 1.4], ['build', 4.5], ['blow', 4], ['fall', 4], ['flip', 2.8, 2], ['splash', 1.8], ['slap', 1.8], ['bonk', 2.8], ['good', 2.8], ['thanks', 2.6], ['song', 4, 1]].map(([k, sec, v]) => ['whale ' + k, sec, (A, W) => W.whale.sound(k, v || 0)]));
add('hide', 1, ['step', 'scuttle', 'settle', 'become', 'giggle', 'cramp', 'pop', 'peek', 'dare', 'heart', 'tap', 'puffer', 'found', 'bank', 'tick', 'go'].map((k) => ['hide ' + k, { dare: 2.6, pop: 2.6, found: 2.8, bank: 2.8, tick: 2.6, go: 2.8 }[k] || 1.4, (A, W) => W.hide.sound(k, 1)]));
add('crabs', 0, ['talk', 'eek', 'aaah', 'up', 'on', 'thud', 'bonk', 'shark', 'click', 'slam', 'home'].map((k) => ['crabs ' + k, k === 'home' ? 2.8 : 1.4, (A, W) => W.crabs.voice(k, 1, 18)]));
add('octopus', 1, ['take', 'offer', 'steal', 'yes', 'not', 'land'].map((k) => ['octopus ' + k, k === 'not' || k === 'land' ? 0.8 : 2.8, (A, W) => W.octo.sound(k, 1, 1)]));
add('octopus', 1, ['hm', 'no', 'huff', 'closer', 'oh', 'sigh', 'eek', 'slap', 'whip', 'skin', 'pop'].map((k) => ['octopus says ' + k, k === 'sigh' ? 2.2 : 1.2, (A, W) => W.oct.voice(k, 1)]));
add('slab', 1, ['clang', 'groan', 'lift', 'slip', 'coin', 'bank', 'lost', 'all', 'turn', 'out'].map((k) => ['slab ' + k, 2.8, (A, W) => W.slab.sound(k, 1, 2)]));
add('sweep', 1, [['sweep clink', 0.6, (A, W) => W.sweep.clink(0.4, 1)], ['sweep snap', 1.2, (A, W) => W.sweep.snap(new THREE.Vector3(), 1)], ['sweep boing', 1.2, (A, W) => W.sweep.boing(new THREE.Vector3())], ['sweep clack', 1, (A, W) => W.sweep.clack(new THREE.Vector3())], ['sweep plink', 2.8, (A, W) => W.sweep.plink({ note: 4 })],
  ['sweep motor', 1.2, null, { src: ['src/play/games/sweep.js', "A.tone(A.now, 'sawtooth', 74, 66, 0.1, 0.05 + 0.1 * this.far(this.skiff.mid));"], every: 0.085 }],
]);
add('bottle', 1, [['bottle squeak', 0.5, (A, W) => W.bottle.squeak(1, 1)], ['bottle belch', 2, (A, W) => W.bottle.belch()],
  ['bottle cork', 1.2, null, { src: ['src/play/games/bottle.js', "A.tone(t, 'sine', 260 * k, 1150 * k, 0.085, 0.45 * s); A.noiseHit(t, 0.05, 'highpass', 1800, 1200, 0.4 * s); for (let j = 0; j < 5; j++) A.bubble(t + 0.09 + j * 0.06, 0.16);"], with: { k: 1, s: 1 } }]]);
add('cove', 1, ['up', 'next', 'open', 'tip', 'patter', 'eek', 'in', 'tick', 'caught', 'gone'].map((k) => ['cove ' + k, 2.8, (A, W) => W.cove.sound(k, 1)]));
add('cove', 1, ['glass', 'bell', 'duck'].map((k) => ['cove set ' + k, 3.4, (A, W) => W.cove.landSound(k, 1)]));
add('teeth', 1, [
  ['teeth push', 3, null, { src: ['src/play/games/teeth.js', "A.flump(0.6); A.pop(0.55); const n = A.now + 0.16; (dv > 0 ? [64, 67, 72] : [60, 57, 51]).forEach((k, i) => A.pluck(n + i * 0.09, 440 * 2 ** ((k - 69) / 12), 0.26)); if (dv <= 0) A.squawk(0.3);"], with: { dv: -1 } }],
  ['teeth seen', 0.9, null, { src: ['src/play/games/teeth.js', "A.tone(A.now, 'sine', 620, 930, 0.14, 0.2); A.tone(A.now + 0.17, 'sine', 930, 620, 0.16, 0.2);"] }],
  ['teeth lands', 3, null, { src: ['src/play/games/teeth.js', "A.tone(A.now, 'triangle', 900 - 480 * Math.min(1, r), 300, 0.07, 0.3); A.thud(0.2 + r * 0.45);"], with: { r: 1 } }],
]);
// the loops and the beds under everything
add('bed', 0, [['surf at the water', 6, () => {}, { state: { surf: 1, wind: 0.5 }, loop: true }], ['surf far off', 6, () => {}, { state: { surf: 0.35, wind: 0.8 }, loop: true }], ['rain above', 6, (A) => A.rain(1), { loop: true }]]);
add('bed', 1, [['under shallow', 6, () => {}, { state: { depth: 3 }, loop: true }], ['under deep', 6, () => {}, { state: { depth: 100 }, loop: true }], ['engine', 6, () => {}, { state: { engine: 1, enginePitch: 1 }, loop: true }]]);
for (const mood of ['night', 'reef', 'kelp', 'open', 'deep', 'gathering', 'journey', 'nest']) S.push({ name: 'music ' + mood, group: 'music', under: 1, sec: 32, music: true, loop: true, state: { mood, intensity: mood === 'gathering' ? 0.9 : mood === 'journey' ? 0.6 : 0.4 }, run() {} });

// ---- what really happens at once
const every = (sim, from, to, gap, f) => { for (let t = from, i = 0; t < to; t += gap, i++) { const k = i; sim.at(t, () => f(k)); } };
const mix = (name, sec, state, run) => S.push({ name: 'mix ' + name, group: 'mix', sec, music: true, loop: true, state, run });
mix('dash in a storm', 30, { under: 1, surf: 0.4, depth: 3, mood: 'open', rush: 1, intensity: 0.4 }, (A, W, sim) => {
  A.rain(0.3); every(sim, 1, 29, 0.62, () => A.stroke(1)); every(sim, 2, 28, 2.3, (i) => { A.dash(); sim.state.rush = 1.8; sim.at(sim.t + 0.7, () => { sim.state.rush = 1.1; sim.state.bank = i % 2; }); sim.at(sim.t + 2.2, () => A.ready_()); });
  every(sim, 5, 28, 8, () => thunder(A)); every(sim, 4, 28, 3.1, () => A.chomp(1)); every(sim, 9, 28, 9, () => A.flump(0.3));
});
mix('storm at the surface', 30, { under: 0, surf: 0.8, wind: 1, mood: 'open', intensity: 0.4 }, (A, W, sim) => {
  A.rain(1); every(sim, 3, 28, 4.5, () => A.splash(1)); every(sim, 5, 28, 8, () => thunder(A)); every(sim, 6, 28, 7, () => A.wave(1));
});
mix('beach', 40, { under: 0, surf: 0.8, wind: 0.5, mood: 'night', intensity: 0.4 }, (A, W, sim) => {
  A.rain(0.6); every(sim, 1, 39, 5.7, () => A.gull(0.7)); every(sim, 2.2, 39, 6.1, () => A.gull(0.45)); every(sim, 3, 39, 4.3, () => A.crab()); every(sim, 4, 39, 7, () => { A.whistle(0.8, 0.8); sim.at(sim.t + 0.8, () => { A.flump(0.9); A.squawk(0.6); A.gull(0.5); }); }); every(sim, 5, 39, 1.1, () => A.dig()); every(sim, 12, 39, 13, () => A.topple(1));
  sim.at(20, () => { A.wriggle(0.3); A.wriggle(0.6); A.pop(1); }); sim.at(30, () => { A.wave(1); A.splash(0.6); });
});
mix('race heart', 40, { under: 1, surf: 0.1, depth: 8, mood: 'open', rush: 1.4, intensity: 0.4 }, (A, W, sim) => {
  every(sim, 1, 39, 0.5, () => A.stroke(1)); every(sim, 1.2, 39, 0.42, () => A.noiseHit(A.now, 0.95, 'bandpass', 598, 610, 0.065, 0.6)); every(sim, 2, 39, 2.3, (i) => { A.dash(); sim.state.rush = 1.9; sim.state.bank = i % 2; sim.at(sim.t + 0.8, () => { sim.state.rush = 1.3; }); });
  every(sim, 5, 39, 9, () => { A.swell(); A.noiseHit(A.now, 1.1, 'bandpass', 240, 1700, 0.4, 0.8); A.noiseHit(A.now + 1.2, 0.9, 'bandpass', 300, 3200, 0.6, 1); A.tone(A.now + 1.2, 'sine', 180, 620, 0.45, 0.16); });
  every(sim, 8, 39, 11, () => { A.noiseHit(A.now, 0.5, 'lowpass', 2200, 220, 0.7, 0.7); A.squawk(0.25); W.race.thump(new THREE.Vector3(), 1); });
  sim.at(37, () => { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => A.pluck(A.now + i * 0.07, f, 0.28)); A.noiseHit(A.now, 1.2, 'highpass', 1500, 3200, 0.16, 0.6); });
});
mix('end of a game', 14, { under: 1, surf: 0.1, depth: 8, mood: 'open', rush: 1.3, intensity: 0.4 }, (A, W, sim) => {
  every(sim, 1, 6, 1, (i) => { A.pluck(A.now, 523.25, 0.3); A.heartbeat(); }); every(sim, 1, 6, 0.5, () => A.stroke(1)); sim.at(5, () => A.dash());
  sim.at(6, () => { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => A.pluck(A.now + i * 0.07, f, 0.28)); A.noiseHit(A.now, 1.2, 'highpass', 1500, 3200, 0.16, 0.6); [60, 64, 67, 72, 76].forEach((k, i) => A.pluck(A.now + i * 0.09, 440 * 2 ** ((k - 69) / 12), 0.24)); [72, 76, 79, 84, 88].forEach((k, i) => A.pluck(A.now + i * 0.08, 440 * 2 ** ((k - 69) / 12), 0.2)); A.pickup(); A.splash(1); });
});
mix('old whale blows', 16, { under: 0, surf: 0.2, wind: 0.6, mood: 'open', intensity: 0.4 }, (A, W, sim) => { sim.at(1, () => W.whale.sound('bliss', 1)); sim.at(3, () => W.whale.sound('build')); sim.at(6, () => W.whale.sound('blow')); sim.at(8, () => W.whale.sound('flip', 1)); sim.at(8.6, () => W.whale.sound('flip', 2)); sim.at(9, () => W.whale.sound('fall')); sim.at(11.8, () => { W.whale.sound('slap'); W.whale.sound('good'); }); sim.at(12.2, () => { W.whale.sound('splash'); W.whale.sound('bonk'); }); });
mix('the deep', 60, { under: 1, surf: 0, depth: 110, mood: 'deep', intensity: 0.4 }, (A, W, sim) => {
  const D = W.deep, hush = (at, v) => sim.at(at, () => { sim.hush = v; });
  sim.at(2, () => D.low(0)); hush(4, 0.35); sim.at(9, () => D.pass()); hush(16, 0.96); sim.at(22, () => D.come('squid')); hush(22, 0.55); sim.at(27, () => D.gulp()); sim.at(29, () => D.bubbles()); hush(34, 0); sim.at(37, () => D.flush()); sim.at(40, () => D.snap()); sim.at(41, () => D.fish()); sim.at(43, () => D.find()); sim.at(47, () => D.come('legend')); hush(47, 0.55); sim.at(48, () => D.wave()); every(sim, 1, 59, 0.9, () => A.stroke(0.4));
});
mix('many finds at once', 12, { under: 1, surf: 0.1, depth: 5, mood: 'reef', rush: 0.8, intensity: 0.4 }, (A, W, sim) => { every(sim, 2, 3, 0.1, () => A.pickup()); every(sim, 2.05, 3, 0.2, (i) => W.shells.sound(SHORE[i % SHORE.length], 1)); every(sim, 5, 6, 0.09, () => A.chomp(1)); every(sim, 8, 8.02, 0.005, () => A.pickup()); every(sim, 10, 10.01, 0.002, () => A.splash(1)); });
mix('two turtles', 20, { under: 1, surf: 0.1, depth: 6, mood: 'reef', rush: 1, intensity: 0.4 }, (A, W, sim) => { every(sim, 1, 19, 0.6, () => { A.stroke(1); A.stroke(0.8); }); every(sim, 2, 19, 2.3, () => { A.dash(); W.keep.dashed(1); }); every(sim, 3, 19, 4, () => { A.chomp(1); A.chomp(0.5); }); every(sim, 4, 19, 5, () => { A.chirp(); sim.at(sim.t + 0.3, () => A.chirp()); A.dolphin(1); }); sim.at(10, () => { W.keep.snatch(1); W.keep.whee(1); }); });
mix('mood changes', 24, { under: 1, surf: 0.1, depth: 10, mood: 'reef', intensity: 0.4 }, (A, W, sim) => { every(sim, 2, 20, 1.5, (i) => { sim.state.mood = ['kelp', 'open', 'deep', 'reef'][i % 4]; }); });
mix('after a long stall', 16, { under: 1, surf: 0.1, depth: 6, mood: 'gathering', intensity: 0.8 }, (A, W, sim) => { sim.stall = [2, 13.4]; });
S.push({ name: 'long session', group: 'long', sec: 1200, music: true, loop: true, state: { under: 1, surf: 0.1, depth: 6, mood: 'reef', rush: 1, intensity: 0.5 }, run: (A, W, sim) => { every(sim, 1, sim.end, 0.6, () => A.stroke(1)); every(sim, 2, sim.end, 2.3, () => { A.dash(); }); every(sim, 3, sim.end, 4, () => A.chomp(1)); every(sim, 5, sim.end, 7, () => A.pickup()); every(sim, 9, sim.end, 31, () => W.deep.come('squid')); every(sim, 11, sim.end, 37, () => { A.whale(); A.splash(1); A.wave(1); }); } });

export const list = () => S.map(({ name, group, sec, under, loop, music, src, clicks }) => ({ clicks, name, group, sec, under: !!under, loop: !!loop, music: !!music, src }));

// what the graph costs: every node made, and which of them play
const made = { all: 0, sources: 0 };
for (const k of Object.getOwnPropertyNames(BaseAudioContext.prototype)) {
  if (!/^create/.test(k) || k === 'createBuffer' || k === 'createPeriodicWave') continue;
  const was = BaseAudioContext.prototype[k]; BaseAudioContext.prototype[k] = function (...a) { made.all++; if (/Oscillator|BufferSource/.test(k)) made.sources++; return was.apply(this, a); };
}

// every voice from its first moment to its last: how many at once, and noise that runs out before its own end (cut off in the middle)
let voices = null;
for (const C of [OscillatorNode, AudioBufferSourceNode]) {
  const P = C.prototype, on = P.start, off = P.stop;
  P.start = function (t = 0, o = 0, ...r) { if (voices) { this._v = { rough: this.type === 'sawtooth' || this.type === 'square', from: t, to: Infinity, end: this.buffer && !this.loop ? t + (this.buffer.duration - o) / this.playbackRate.value : Infinity }; voices.push(this._v); } return this.buffer ? on.call(this, t, o, ...r) : on.call(this, t); };
  P.stop = function (t = 0) { if (this._v) this._v.to = t; return off.call(this, t); };
}
function crowd(v, sec) { const e = []; for (const a of v) { e.push([a.from, 1], [Math.min(a.to, a.end, sec), -1]); } e.sort((a, b) => a[0] - b[0] || a[1] - b[1]); let n = 0, m = 0; for (const [, d] of e) { n += d; if (n > m) m = n; } return { most: m, rough: v.some((a) => a.rough && a.from > 0), dry: v.filter((a) => a.to < Infinity && a.end < a.to - 0.06).map((a) => +(a.to - 0.05 - a.end).toFixed(2)) }; }
// what the stops for every frame cost by themselves, so it can be taken off
let idle = 0; const idleCost = async () => { if (idle) return idle; const sec = 10, ctx = new OfflineAudioContext(4, sec * RATE, RATE), k = ctx.createConstantSource(); k.connect(ctx.destination); k.start(); let i = 1; const N = sec * FPS - 1, go = () => ctx.suspend(i / FPS).then(async () => { if (++i < N) go(); ctx.resume(); }); go(); const t = performance.now(); await ctx.startRendering(); return (idle = (performance.now() - t) / sec); };

// late: the machine is slow and the sound thread has gone on by so many seconds between looking at the clock and the notes arriving
export async function render(name, { late = 0, keep = null, minutes = 0 } = {}) {
  const E = S.find((e) => e.name === name), long = E.group === 'long', start = E.loop ? 0 : FROM, sec = (minutes * 60 || E.sec) + start;
  await idleCost(); const real = Math.random; Math.random = seeded(7); voices = []; let js = 0;
  try {
    const ctx = new OfflineAudioContext(long ? 1 : 4, Math.round(sec * RATE), RATE), A = new AudioEngine(); A.muted = false; A.init(ctx);
    if (!long) { // channels 1 and 2: what comes out of the speaker. 3 and 4: the same before the compressor
      A.out.disconnect(); const two = () => { const s = ctx.createChannelSplitter(2), g = ctx.createGain(); g.channelCount = 2; g.channelCountMode = 'explicit'; g.connect(s); return [g, s]; }, M = ctx.createChannelMerger(4); ctx.destination.channelInterpretation = 'discrete';
      const [a, as] = two(), [b, bs] = two(); A.out.connect(a); A.master.connect(b); as.connect(M, 0, 0); as.connect(M, 1, 1); bs.connect(M, 0, 2); bs.connect(M, 1, 3); M.connect(ctx.destination);
    }
    const sim = { t: 0, q: [], at(t, f) { this.q.push([t, f]); }, state: { ...QUIET, under: E.under ? 1 : 0, ...(E.state || {}) }, hush: 0, stall: null, end: sec - 5 };
    const W = world(A, sim);
    if (late) Object.defineProperty(A, 'now', { get: () => Math.max(0, ctx.currentTime + (A.ahead || 0) - late) });
    // a sound by itself: no music under it, and no water unless it is the water that is measured
    A.mood = sim.state.mood; if (!E.music) { A.nextChord = Infinity; if (E.group !== 'bed') A.ambBus.gain.value = 0; A.musicBus.gain.value = 0.44; A.intensity = 0.4; }
    let run = E.run;
    if (E.src) { const keys = Object.keys(E.with || {}), f = new Function('A', 'G', 't', ...keys, E.src[1]); const self = { game: W.G, tone: (type, a, b, d, v, l = 0) => A.tone(A.now + l, type, a, b, d, v), skiff: { mid: 0 }, far: () => 1 }, go = () => f.call(self, A, W.G, A.now, ...keys.map((k) => E.with[k])); run = go; if (E.every) run = () => { for (let t = 0; t < E.sec - 0.3; t += E.every) sim.at(sim.t + t, go); }; }
    sim.at(start, () => run(A, W, sim));
    const m0 = { ...made }, step = 1 / FPS, N = Math.floor(sec * FPS) - 1, marks = []; let most = 0;
    const tick = async (k) => {
      sim.t = k * step;
      if (!(sim.stall && sim.t > sim.stall[0] && sim.t < sim.stall[1])) {
        A.hush = sim.hush; A.update(step, sim.state);
        sim.q.sort((a, b) => a[0] - b[0]); while (sim.q.length && sim.q[0][0] <= sim.t + 1e-6) sim.q.shift()[1]();
      }
      if (keep && k % (FPS * 60) === 0) marks.push(await keep(k / FPS));
    };
    const chain = (k) => ctx.suspend(Math.max(k * step, 128 / RATE * (k ? 1 : 0))).then(async () => { const j = performance.now(); try { await tick(k); } catch (e) { fail = e; } js += performance.now() - j; if (k < N) chain(k + 1); ctx.resume(); });
    let fail = null; chain(0);
    const t0 = performance.now(), buf = await ctx.startRendering(), took = performance.now() - t0; if (fail) throw fail;
    const out = { name, sec, took, cpu: Math.max(0, took - js - idle * sec) / sec / 10, js: js / sec / 10, ...crowd(voices, sec), nodes: made.all - m0.all, sources: made.sources - m0.sources, marks };
    if (!long) { const n = buf.length, all = new Float32Array(n * 4); for (let c = 0; c < 4; c++) all.set(buf.getChannelData(c), c * n); out.data = await b64(all); }
    return out;
  } finally { Math.random = real; voices = null; }
}
const b64 = (f) => new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.readAsDataURL(new Blob([f.buffer])); });
// the noise that loops: what the seam does
export function loops() {
  const real = Math.random; Math.random = seeded(7);
  try { const ctx = new OfflineAudioContext(1, 128, RATE), A = new AudioEngine(); A.muted = false; A.init(ctx); return Object.fromEntries(['white', 'brown'].map((k) => { const d = A[k].getChannelData(0), n = d.length; let s = 0, c = 0; for (let i = 1; i < n; i++) s += (d[i] - d[i - 1]) ** 2; for (let i = 2; i < n; i++) c += (d[i] - 2 * d[i - 1] + d[i - 2]) ** 2; s = Math.sqrt(s / n); c = Math.sqrt(c / n); return [k, { sec: n / RATE, step: (d[0] - d[n - 1]) / s, bend: (d[1] - 2 * d[0] + d[n - 1]) / c, dc: d.reduce((a, b) => a + b, 0) / n }]; })); } finally { Math.random = real; }
}
