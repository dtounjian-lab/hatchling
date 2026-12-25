// What the bottle game shows on the page: the clue in the corner, the frame while its picture is taken, the bet, the letter
// itself, and the panel where a bottle is written (and where the one that waits is offered first).
import { TREASURES } from './treasures.js';
import { HATS } from './hats.js';
import { BottlePost, BETS, clock } from './bottle-post.js';
import { SEA_PLACES, seaPicture } from './bottle-places.js';
import { BOTTLE as T } from './tune.js';

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const el = (cls, html = '', tag = 'div') => { const d = document.createElement(tag); d.className = cls; d.innerHTML = html; return d; };
const svg = (d) => `<svg viewBox="0 0 48 48" aria-hidden="true">${d}</svg>`;
export const PUTS = [
  { id: 'gift', name: 'A gift', say: 'Out of your own chest', art: svg('<path d="M8 20h32v20H8zM6 13h36v7H6zM24 13v27"/><path d="M24 13c-9 0-10-9-5-9 4 0 5 5 5 9zM24 13c9 0 10-9 5-9-4 0-5 5-5 9z"/>') },
  { id: 'ink', name: 'Ink', say: 'All over the lens', art: svg('<path d="M24 5c8 11 12 17 12 24a12 12 0 0 1-24 0c0-7 4-13 12-24z"/><path d="M18 30c0 4 2 6 5 7" opacity=".6"/>') },
  { id: 'hat', name: 'A silly hat', say: 'Stuck on until tomorrow', art: svg('<path d="M10 38h28L25 8z"/><path d="M6 38h36M16 27l15 3M20 18l8 2" /><circle cx="25" cy="6" r="2.500"/>') },
  { id: 'ducks', name: 'A duck', say: 'And all of its friends', art: svg('<path d="M7 27c3 12 24 14 31 3 2-3 2-6 1-9-4 3-8 4-12 3 3-3 4-6 3-10a8 8 0 0 0-15-3c-1 2-1 4 0 6l-7 1c1 3 4 4 8 4-4 1-8 2-9 5z"/><path d="M21 13v.1" stroke-width="3"/>') },
  { id: 'burp', name: 'A burp', say: 'It has been in there a while', art: svg('<circle cx="22" cy="28" r="14"/><path d="M14 25c1-4 4-6 7-6" opacity=".7"/><circle cx="38" cy="12" r="4"/><circle cx="31" cy="6" r="2"/>') },
  { id: 'nest', name: 'More bottles', say: 'One in one in one', art: svg('<path d="M17 4h14M19 4v8c0 3-7 5-7 12v16c0 3 1 4 4 4h16c3 0 4-1 4-4V24c0-7-7-9-7-12V4"/><path d="M21 21h6M22 21v3c0 1-3 2-3 5v7h10v-7c0-3-3-4-3-5v-3" opacity=".75"/>') },
];
export const PUT = Object.fromEntries(PUTS.map((p) => [p.id, p]));
const HAT = Object.fromEntries(HATS.map((h) => [h.id, h])), FIND = Object.fromEntries(TREASURES.map((t) => [t.id, t]));
export const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);
export const art = (s) => (/^(One|A|The)\b/.test(s) ? lower(s) : `${/^[AEIOU]/.test(s) ? 'an' : 'a'} ${lower(s)}`);
const WARM = ['Cold', 'Warm', 'Warmer', 'Hot'];
const IDEAS = ['You always look left first', 'This is where the grouper laughed at us', 'Dinner is on you now', 'I moved a rock so it looks nicer', 'If you can read this, surface and say hello'];

const CSS = `
.bottle-strip { display: flex; align-items: center; gap: 12px; width: 406px; max-width: 100%; margin: 14px 0 -8px; padding: 9px 14px 9px 10px; border-radius: 13px; cursor: pointer; text-align: left; font-family: var(--ui); color: var(--ink); background: linear-gradient(100deg, rgba(60,48,16,0.62), rgba(10,34,40,0.55)); border: 1px solid rgba(244,230,189,0.6); transition: transform 0.15s, border-color 0.15s; }
.bottle-strip:hover { transform: translateY(-1px); border-color: #ffd98a; }
.bottle-strip svg { flex: none; width: 30px; height: 30px; fill: none; stroke: var(--moon); stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; transform-origin: 50% 90%; animation: bottle-rock 3.4s ease-in-out infinite; }
.bottle-strip span { flex: 1; min-width: 0; } .bottle-strip b { display: block; font-family: var(--display); font-weight: 400; font-size: 18px; line-height: 1.15; color: var(--moon); } .bottle-strip small { display: block; margin-top: 2px; font-size: 12.5px; color: var(--ink-dim); }
.bottle-strip em { flex: none; padding: 5px 11px; border-radius: 9px; font-style: normal; font-size: 12.5px; font-weight: 500; color: #2a2008; background: linear-gradient(135deg, #f4e6bd, #ffd98a); }
@keyframes bottle-rock { 0%, 100% { transform: rotate(-9deg); } 50% { transform: rotate(9deg); } }

.bottle-ask { position: fixed; inset: 0; z-index: 25; display: flex; align-items: center; justify-content: center; opacity: 0; pointer-events: none; transition: opacity 0.18s; background: radial-gradient(ellipse at center, rgba(2,14,20,0.72), rgba(2,12,18,0.46)); font-family: var(--ui); color: var(--ink); }
.bottle-ask.show { opacity: 1; pointer-events: auto; }
.bottle-box { width: min(800px, 94vw); max-height: 96vh; overflow: auto; scrollbar-width: none; padding: 24px 32px 20px; text-align: center; border-radius: 22px; background: rgba(5,22,31,0.9); border: 1px solid rgba(190,240,230,0.18); box-shadow: 0 30px 90px rgba(0,0,0,0.5); transform: translateY(8px); transition: transform 0.22s cubic-bezier(0.2,1.3,0.4,1); }
.bottle-ask.show .bottle-box { transform: none; } .bottle-box::-webkit-scrollbar { display: none; }
.bottle-box h2 { margin: 5px 0 0; font-family: var(--display); font-weight: 400; font-size: 38px; line-height: 1.08; color: var(--moon); text-wrap: balance; }
.bottle-box .bk-sub { margin: 7px 0 0; font-size: 15.5px; line-height: 1.4; color: #fff; text-wrap: balance; }
.bk-news { margin: 14px auto 0; padding: 11px 18px; max-width: 620px; border-radius: 13px; background: rgba(244,230,189,0.1); border: 1px solid rgba(244,230,189,0.34); font-size: 15px; line-height: 1.4; color: #fff; text-wrap: balance; } .bk-news b { font-family: var(--display); font-weight: 400; font-size: 19px; color: var(--moon); }
.bk-cards { display: flex; flex-wrap: wrap; justify-content: center; gap: 14px; margin-top: 18px; }
.bk-card { position: relative; flex: 0 1 232px; display: flex; flex-direction: column; align-items: center; padding: 12px 12px 13px; border-radius: 15px; cursor: pointer; background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.13); transition: transform 0.14s, background 0.14s; }
.bk-pic { width: 100%; aspect-ratio: 16 / 10; border-radius: 4px; border: 6px solid #f6efdd; background: #0c2c38 center / cover; box-shadow: 0 8px 20px rgba(0,0,0,0.4); display: flex; align-items: center; justify-content: center; }
.bk-pic svg { width: 64px; height: 64px; fill: none; stroke: #6d5a38; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; } .bk-pic.paper { background: radial-gradient(circle at 40% 30%, #f3e6c6, #dcc797); }
.bk-card b { margin-top: 12px; font-family: var(--display); font-weight: 400; font-size: 20px; line-height: 1.15; color: var(--moon); } .bk-card small { margin-top: 5px; min-height: 35px; font-size: 13px; line-height: 1.35; color: var(--ink-dim); text-wrap: balance; }
.bk-card u { margin-top: 9px; padding: 6px 14px; border-radius: 9px; text-decoration: none; font-size: 13.5px; font-weight: 500; color: #fff; background: rgba(255,255,255,0.1); border: 1px solid rgba(255,255,255,0.18); }
.bk-on, .bk-t.bk-on { background: rgba(244,230,189,0.13); border-color: #ffd98a; box-shadow: 0 0 0 2px rgba(255,217,138,0.75); transform: translateY(-2px); }
.bk-card.bk-on u, .bk-btn.bk-on { color: #2a2008; background: linear-gradient(135deg, #f4e6bd, #ffd98a); border-color: transparent; }
.bk-card.done { opacity: 0.72; }
.bk-write { margin: 18px auto 0; max-width: 640px; padding: 15px 22px 12px; border-radius: 6px; background: radial-gradient(circle at 30% 20%, #f7ecd0, #e3d0a3); box-shadow: 0 10px 26px rgba(0,0,0,0.36), inset 0 0 34px rgba(140,100,40,0.28); }
.bk-write input { width: 100%; border: 0; outline: 0; background: none; text-align: center; font-family: var(--display); font-size: 25px; line-height: 1.25; color: #2d2312; user-select: text; } .bk-write input::placeholder { color: rgba(60,46,22,0.42); }
.bk-write small { display: block; margin-top: 5px; font-size: 12px; color: rgba(60,46,22,0.75); } .bk-write.no { animation: bk-no 0.34s; }
@keyframes bk-no { 20%, 60% { transform: translateX(-9px); } 40%, 80% { transform: translateX(9px); } }
.bk-tiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin-top: 16px; }
.bk-t { display: flex; align-items: center; gap: 11px; padding: 10px 12px; border-radius: 13px; cursor: pointer; text-align: left; background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.13); transition: transform 0.14s, background 0.14s; }
.bk-t i { flex: none; width: 44px; height: 44px; display: flex; align-items: center; justify-content: center; } .bk-t i svg { width: 38px; height: 38px; fill: none; stroke: #8ff0dc; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; } .bk-t i img { width: 46px; height: 46px; object-fit: contain; }
.bk-t b { display: block; font-weight: 500; font-size: 15.5px; color: #fff; } .bk-t small { display: block; margin-top: 2px; font-size: 12.5px; line-height: 1.3; color: var(--ink-dim); }
.bk-pickrow { display: flex; align-items: center; justify-content: center; gap: 12px; height: 38px; margin-top: 12px; font-size: 14.5px; color: #fff; } .bk-pickrow button, .bk-btn { font: 500 14px var(--ui); color: #fff; cursor: pointer; padding: 7px 15px; border-radius: 10px; background: rgba(255,255,255,0.1); border: 1px solid rgba(255,255,255,0.18); }
.bk-btns { display: flex; justify-content: center; gap: 12px; margin-top: 12px; } .bk-btn { padding: 11px 24px; font-size: 15px; }
.bk-foot { display: flex; justify-content: center; flex-wrap: wrap; gap: 6px 18px; margin-top: 16px; font-size: 13px; color: var(--ink-dim); } .bk-foot kbd, .bottle-keys kbd, .bk-k { padding: 1px 8px; margin-right: 5px; border-radius: 6px; font: inherit; color: #fff; background: rgba(255,255,255,0.12); border: 1px solid rgba(255,255,255,0.2); }
.bk-tally { margin-top: 14px; font-size: 14px; color: var(--ink); }

.bottle-clue { --h: #9fb9c4; position: absolute; left: 28px; top: 24px; width: 262px; opacity: 0; transform: rotate(-2deg) translateY(-14px); transform-origin: 0 0; transition: opacity 0.3s, transform 0.28s cubic-bezier(0.3,1.2,0.5,1), left 0.28s, top 0.28s, width 0.28s; }
.bottle-clue.show { opacity: 1; transform: rotate(-2deg); }
.bottle-clue .bc-f { position: relative; padding: 7px 7px 0; background: #f8f1df; border-radius: 3px; box-shadow: 0 0 0 5px var(--h), 0 14px 34px rgba(0,0,0,0.45); transition: box-shadow 0.4s; }
.bottle-clue .bc-p { width: 100%; aspect-ratio: 16 / 10; background: #0c2c38 center / cover; } .bottle-clue .bc-w { display: flex; align-items: center; justify-content: space-between; gap: 8px; height: 33px; padding: 0 3px; font-family: var(--display); font-size: 17px; color: #2e2a22; }
.bc-w span { display: flex; gap: 4px; } .bc-w span i { width: 9px; height: 9px; border-radius: 50%; border: 1.5px solid #6a5f4e; } .bc-w span i.on { background: #c8451f; border-color: #c8451f; }
.bottle-clue[data-k="1"] { --h: #f1c24a; } .bottle-clue[data-k="2"] { --h: #f08a2c; } .bottle-clue[data-k="3"] { --h: #e2401c; }
.bottle-clue[data-k="1"] .bc-f { box-shadow: 0 0 0 6px var(--h), 0 0 26px rgba(241,194,74,0.45), 0 14px 34px rgba(0,0,0,0.45); } .bottle-clue[data-k="2"] .bc-f { box-shadow: 0 0 0 8px var(--h), 0 0 36px rgba(240,138,44,0.6), 0 14px 34px rgba(0,0,0,0.45); }
.bottle-clue[data-k="3"] .bc-f { animation: bc-hot 0.7s ease-in-out infinite; } @keyframes bc-hot { 0%, 100% { box-shadow: 0 0 0 9px var(--h), 0 0 34px rgba(226,64,28,0.6), 0 14px 34px rgba(0,0,0,0.45); } 50% { box-shadow: 0 0 0 13px var(--h), 0 0 60px rgba(255,120,40,0.85), 0 14px 34px rgba(0,0,0,0.45); } }
.bottle-clue .bc-a { margin: 16px 0 0 2px; font-size: 14px; line-height: 1.35; color: #fff; text-shadow: 0 1px 8px rgba(0,0,0,0.8); } .bc-a b { display: inline-block; padding: 0 7px; margin-right: 4px; border-radius: 5px; font-weight: 500; background: rgba(255,255,255,0.16); border: 1px solid rgba(255,255,255,0.24); }
.bottle-clue.big { left: calc(50% - min(34vw, 57vh)); top: 11vh; width: min(68vw, 114vh); transform: rotate(-0.6deg); } .bottle-clue.big .bc-w { height: 46px; font-size: 25px; } .bottle-clue.big .bc-a { text-align: center; font-size: 16px; } .bottle-clue.bump .bc-w b { animation: play-pop 0.34s cubic-bezier(0.2,1.6,0.4,1); }
.bc-w b { font-weight: 400; } .bc-a em { font-style: normal; font-family: var(--display); font-size: 27px; line-height: 1; margin-right: 9px; color: var(--moon); font-variant-numeric: tabular-nums; vertical-align: -2px; } .bottle-clue.mine .bc-w span { display: none; } .playing[data-game="bottle"] .play-bar { display: none; }

.bottle-finder { position: absolute; inset: 0; opacity: 0; transition: opacity 0.2s; pointer-events: none; } .bottle-finder.show { opacity: 1; }
.bf-r { position: absolute; left: 50%; top: 50%; height: 80vh; aspect-ratio: 16 / 10; max-width: 100vw; transform: translate(-50%, -50%); box-shadow: 0 0 0 200vmax rgba(1,10,15,0.5); background: linear-gradient(#fff,#fff) 0 0/34px 2px, linear-gradient(#fff,#fff) 0 0/2px 34px, linear-gradient(#fff,#fff) 100% 0/34px 2px, linear-gradient(#fff,#fff) 100% 0/2px 34px, linear-gradient(#fff,#fff) 0 100%/34px 2px, linear-gradient(#fff,#fff) 0 100%/2px 34px, linear-gradient(#fff,#fff) 100% 100%/34px 2px, linear-gradient(#fff,#fff) 100% 100%/2px 34px; background-repeat: no-repeat; }
.bf-t { position: absolute; left: 0; right: 0; top: calc(10vh - 34px); text-align: center; font-family: var(--display); font-size: 25px; color: var(--moon); text-shadow: 0 2px 12px rgba(0,0,0,0.7); }
.bottle-flash { position: absolute; inset: 0; background: #fffdf2; opacity: 0; pointer-events: none; } .bottle-flash.go { animation: bf-go 0.5s ease-out; } @keyframes bf-go { 0% { opacity: 0.95; } 100% { opacity: 0; } }
.bottle-bet { position: absolute; left: 50%; bottom: 15vh; transform: translate(-50%, 12px); text-align: center; opacity: 0; transition: opacity 0.25s, transform 0.25s; } .bottle-bet.show { opacity: 1; transform: translate(-50%, 0); }
.bottle-bet::before { content: ''; position: absolute; inset: -40px -90px; z-index: -1; background: radial-gradient(closest-side, rgba(3,24,34,0.72), rgba(3,24,34,0.5) 55%, rgba(3,24,34,0)); }
.bottle-bet h3 { margin: 0; font-family: var(--display); font-weight: 400; font-size: 33px; color: var(--moon); } .bottle-bet p { margin: 6px 0 0; font-size: 15px; color: #fff; }
.bb-row { display: flex; justify-content: center; gap: 12px; margin-top: 16px; } .bb-row div { width: 178px; padding: 14px 10px 13px; border-radius: 14px; background: rgba(6,28,38,0.8); border: 1px solid rgba(255,255,255,0.2); font-size: 15.5px; color: #fff; } .bb-row kbd { display: block; width: 30px; margin: 0 auto 8px; padding: 2px 0; border-radius: 7px; font: 500 15px var(--ui); background: rgba(255,255,255,0.14); border: 1px solid rgba(255,255,255,0.24); }

.bottle-paper { position: fixed; z-index: 13; left: 50%; top: 13vh; width: min(560px, 84vw); transform: translateX(-50%) rotate(-1.1deg); pointer-events: none; opacity: 0; transition: opacity 0.35s, transform 0.5s cubic-bezier(0.5,0,0.9,0.4); }
.bottle-paper.show { opacity: 1; } .bottle-paper.away { opacity: 0; transform: translate(-50%, -26vh) rotate(5deg); } .bottle-paper.tiny { width: 190px; top: 30vh; }
.bp-s { position: relative; height: 0; overflow: hidden; margin: 0 9px; transition: height 0.75s cubic-bezier(0.3,1.25,0.5,1); background: radial-gradient(circle at 22% 18%, rgba(255,250,232,0.95), rgba(255,250,232,0) 46%), radial-gradient(circle at 84% 74%, rgba(168,124,58,0.32), rgba(168,124,58,0) 38%), linear-gradient(92deg, #dcc593, #f0e1b9 9%, #f3e6c4 50%, #ecdaae 91%, #d3b982); box-shadow: 0 20px 50px rgba(0,0,0,0.5), inset 0 26px 24px -20px rgba(80,52,16,0.5), inset 0 -26px 24px -20px rgba(80,52,16,0.5); }
.bp-in { padding: 44px 46px 38px; text-align: center; } .bp-l { margin: 0; font-family: var(--display); font-size: 33px; line-height: 1.3; color: #2a2010; overflow-wrap: anywhere; } .bp-l.long { font-size: 28px; }
.bp-l span { display: inline-block; white-space: pre; } .bp-l i, .bp-by i { display: inline-block; font-style: normal; white-space: pre; opacity: 0; transform: translateY(var(--y)) rotate(var(--r)); transition: opacity 0.12s; } .bp-l i.on, .bp-by i.on { opacity: 1; }
.bp-by { margin: 20px 6px 0 0; text-align: right; font-family: var(--display); font-size: 25px; color: #5a3d16; }
.bp-r { display: block; height: 19px; border-radius: 10px; background: linear-gradient(#b99a5d, #f6ebcb 34%, #dcc593 62%, #8f6f38); box-shadow: 0 5px 12px rgba(0,0,0,0.38); }
.bottle-paper.tiny .bp-in { padding: 14px 14px 12px; } .bottle-paper.tiny .bp-l { font-size: 14px; } .bottle-paper.tiny .bp-by { margin-top: 8px; font-size: 12px; }
.bottle-got { position: fixed; z-index: 13; left: 50%; top: 15vh; transform: translate(-50%, 10px); text-align: center; opacity: 0; transition: opacity 0.3s, transform 0.3s; pointer-events: none; text-shadow: 0 2px 20px rgba(0,14,24,0.8); } .bottle-got.show { opacity: 1; transform: translate(-50%, 0); }
.bottle-got small { display: block; font-size: 16px; color: #fff; } .bottle-got b { display: block; margin-top: 3px; font-family: var(--display); font-weight: 400; font-size: 46px; line-height: 1.1; color: var(--moon); }
.bottle-keys { display: none; justify-content: center; gap: 18px; margin-top: 12px; font-size: 14px; color: var(--ink-dim); white-space: nowrap; } .bottle-keys.show { display: flex; }
@media (max-width: 760px) { .bk-tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); } .bottle-clue { width: 190px; } .bb-row div { width: 28vw; } }
@media (max-height: 640px) { .bottle-box { padding: 14px 22px 12px; } .bottle-box h2 { font-size: 28px; } .bk-cards, .bk-write { margin-top: 10px; } .bk-pic { width: 76%; } .bk-t { padding: 6px 10px; } .bottle-clue { width: 200px; left: 18px; top: 16px; } .bottle-clue .bc-w { height: 26px; font-size: 15px; } }
`;
let styled = false;
export const dress = () => { if (styled) return; styled = true; const s = document.createElement('style'); s.dataset.of = 'bottle'; s.textContent = CSS; document.head.append(s); };
export const BOTTLE_SVG = svg('<path d="M20 5h8M21 5v9c0 3-7 5-7 12v14c0 3 1 4 4 4h12c3 0 4-1 4-4V26c0-7-7-9-7-12V5"/><path d="M19 27h10v10H19zM21.500 30h5M21.500 33h4" opacity=".75"/>');

// ---------------------------------------------------------------- while the game is on
export class BottleHud {
  constructor(play) {
    dress(); this.play = play;
    const hud = document.getElementById('hud') || document.body;
    this.clue = el('bottle-clue', '<div class="bc-f"><div class="bc-p"></div><div class="bc-w"><b></b><span><i></i><i></i><i></i></span></div></div><div class="bc-a"></div>');
    this.finder = el('bottle-finder', '<div class="bf-r"></div><div class="bf-t">Their only clue</div>'); this.flash = el('bottle-flash');
    this.bet = el('bottle-bet', `<h3></h3><p>Guess right and the point is yours, guess wrong and it is theirs</p><div class="bb-row">${BETS.map((b, i) => `<div><kbd>${i + 1}</kbd>${b}</div>`).join('')}</div>`);
    this.paper = el('bottle-paper', '<i class="bp-r"></i><div class="bp-s"><div class="bp-in"><p class="bp-l"></p><p class="bp-by"></p></div></div><i class="bp-r"></i>');
    this.got = el('bottle-got', '<small></small><b></b>');
    this.keys = el('bottle-keys');
    hud.append(this.clue, this.finder, this.bet, this.flash); document.body.append(this.paper, this.got);
    const t = play.endCard.querySelector('.pe-text'); (t || play.endCard).append(this.keys);
    this.k = -1; this.big = false;
  }
  picture(url) { this.clue.querySelector('.bc-p').style.backgroundImage = url ? `url("${url}")` : 'none'; }
  showClue(v, area = '', note = '<b>Q</b>hold to look closer') { this.clue.classList.toggle('show', v); if (area) this.clue.querySelector('.bc-a').innerHTML = `<em></em>${esc(area)}<br>${note}`; if (!v) this.look(false); }
  // (the hider sees the same print, without the warmth)
  keepsake() { this.k = -1; this.clue.dataset.k = 0; this.clue.classList.add('mine'); this.clue.querySelector('.bc-w b').textContent = 'Their clue'; }
  time(s) { if (s !== this.sec) { this.sec = s; const e = this.clue.querySelector('.bc-a em'); if (e) e.textContent = s; } }
  // k: 0 cold to 3 hot. Said by a word, by the dots and by how thick the edge is, as well as by its color
  warmth(k) {
    if (k === this.k) return; this.k = k; const c = this.clue; c.classList.remove('mine'); c.dataset.k = k; c.querySelector('.bc-w b').textContent = WARM[k];
    c.querySelectorAll('.bc-w i').forEach((d, i) => d.classList.toggle('on', i < k)); c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump');
  }
  look(v) { if (v !== this.big) { this.big = v; this.clue.classList.toggle('big', v); } }
  shutter() { this.flash.classList.remove('go'); void this.flash.offsetWidth; this.flash.classList.add('go'); }
  askBet(v, who = '') { this.bet.classList.toggle('show', v); if (v) this.bet.querySelector('h3').textContent = who ? `How long will it take ${who}?` : 'How long will it take them?'; }

  // the letter: it unrolls, and then it is written, a letter at a time
  unroll(line, by, tiny = false) {
    const P = this.paper, L = P.querySelector('.bp-l'), B = P.querySelector('.bp-by'), S = P.querySelector('.bp-s'), hand = (ch) => `<i style="--y:${(Math.random() * 2.4 - 1.2).toFixed(1)}px;--r:${(Math.random() * 5 - 2.5).toFixed(1)}deg">${esc(ch)}</i>`;
    P.className = `bottle-paper${tiny ? ' tiny' : ''}`; S.style.transition = 'none'; S.style.height = '0px';
    L.classList.toggle('long', line.length > 46);
    // (words stay whole: a line breaks between them)
    L.innerHTML = line.split(/(\s+)/).map((w) => (/^\s*$/.test(w) ? (w ? '<i class="on"> </i>\u200b' : '') : `<span>${[...w].map(hand).join('')}</span>`)).join('');
    B.innerHTML = [...by].map(hand).join('');
    this.letters = [...L.querySelectorAll('span i'), ...B.querySelectorAll('i')]; this.wrote = 0;
    void P.offsetWidth; S.style.transition = ''; S.style.height = `${S.firstElementChild.offsetHeight}px`; P.classList.add('show');
  }
  grow() { const P = this.paper, S = P.querySelector('.bp-s'); P.classList.remove('tiny'); S.style.height = `${S.firstElementChild.offsetHeight}px`; }
  // returns how many letters are new since the last time
  write(n) { let k = 0; while (this.letters && this.wrote < Math.min(n, this.letters.length)) { this.letters[this.wrote++].classList.add('on'); k++; } return k; }
  get written() { return !this.letters || this.wrote >= this.letters.length; }
  putDown() { this.paper.classList.add('away'); setTimeout(() => { if (this.paper.classList.contains('away')) this.paper.className = 'bottle-paper'; }, 520); }
  gotIt(small, big) { this.got.querySelector('small').textContent = small; this.got.querySelector('b').textContent = big; this.got.classList.toggle('show', !!big); }
  endKeys(html) { this.keys.innerHTML = html; this.keys.classList.toggle('show', !!html); }
  clear() { this.showClue(false); this.finder.classList.remove('show'); this.askBet(false); this.paper.className = 'bottle-paper'; this.gotIt('', ''); this.endKeys(''); this.k = -1; this.sec = ''; this.clue.dataset.k = 0; }
}

// ---------------------------------------------------------------- the panel
export const howItWent = (r, me) => {
  const over = r.over ? `, after swimming over it ${r.over === 1 ? 'once' : r.over === 2 ? 'twice' : `${r.over} times`}` : r.holes > 2 ? `, after ${r.holes - 1} wrong holes` : '';
  return { head: `${r.by} found yours in ${clock(r.sec)}`, tail: over, bet: r.right ? `You said ${lower(BETS[r.bet])}. A point for you` : `You said ${lower(BETS[r.bet])}. The point is theirs` };
};
export class BottlePanel {
  static of(play) { return (play.game.bottlePanel ||= new BottlePanel(play)); }
  constructor(play) {
    dress(); this.play = play; this.game = play.game; this.post = BottlePost.of(play); this.on = false; this.i = 0; this.view = 'home';
    this.root = el('bottle-ask', '<div class="bottle-box"></div>'); this.box = this.root.firstChild; document.body.append(this.root);
    this.root.addEventListener('mousedown', (e) => { if (e.target === this.root) this.close(); });
    this.box.addEventListener('mouseover', (e) => { const c = e.target.closest('[data-i]'); if (c && +c.dataset.i !== this.i) { this.i = +c.dataset.i; this.mark(); } });
    this.box.addEventListener('click', (e) => { const c = e.target.closest('[data-i]'), s = e.target.closest('[data-step]'); if (s) { this.step(+s.dataset.step); return; } if (e.target.closest('[data-go]')) { this.swimOff(); return; } if (c) { this.i = +c.dataset.i; this.mark(); if (this.view !== 'write') this.enter(); } });
    // (first in line, so nothing behind it hears a key while it is open; what goes into the letter is left alone)
    window.addEventListener('keydown', (e) => { if (this.on) this.key(e); }, true);
    this.game.home.on('bottle.', () => { if (this.on && this.view !== 'write') this.draw(); });
  }
  // go(x): off into the sea with it. Always asks first: true
  open(go) {
    const G = this.game;
    this.go = go; this.on = true; this.view = 'home'; this.i = 0; this.pics = {}; this.line = ''; this.put = 0; this.gift = 0; this.hat = Math.floor(Math.random() * HATS.length); this.idea = IDEAS[Math.floor(Math.random() * IDEAS.length)];
    this.news = this.post.news(); if (this.news) this.post.heard(this.news);
    // (at sea the mouse is hers again while she writes; letting go of it must not bring up the pause panel)
    this.atSea = G.state === 'play'; if (this.atSea) { G.hadLock = false; G.input.unlock(); G.input.keys.clear(); G.input.pressed.clear(); }
    this.draw(); this.root.classList.add('show'); if (G.audio.ready) G.audio.pop(0.35);
    return true;
  }
  close(gone = false) {
    if (!this.on) return; const G = this.game;
    this.on = false; this.root.classList.remove('show'); const f = document.activeElement; if (f && this.root.contains(f)) f.blur();
    if (this.atSea && G.state === 'play' && !G.paused && !new URLSearchParams(location.search).has('nolock')) { G.input.lock(); if (!gone) setTimeout(() => { if (!G.input.locked && !G.paused && G.state === 'play') G.ui.capture(true); }, 500); }
  }
  leave(x) { this.close(true); this.go(x); }

  // ---- what stands on it
  cards() {
    const P = this.post, w = P.waiting(), mine = P.out(), room = this.game.home.inRoom, out = [], who = P.other(), day = P.daily(SEA_PLACES.length), S = SEA_PLACES[day], sec = P.seaTime(), theirs = who ? P.seaTime(who) : null;
    if (w) out.push({ id: 'find', title: `From ${w.by}`, sub: w.area, act: 'Go and look', b: w });
    if (mine) out.push({ id: 'mine', title: 'Yours is still out there', sub: `By ${mine.mark}, ${who || 'they'} ${who ? 'has' : 'have'} not found it yet`, act: 'See to it', b: mine });
    else if (room) out.push({ id: 'write', title: who ? `Write to ${who}` : 'Write one', sub: 'A line, and a gift or a prank', act: 'Write' });
    out.push({ id: 'sea', title: "The sea's own", sub: sec != null ? `Found in ${clock(sec)}${theirs != null ? `, ${who} took ${clock(theirs)}` : ''}. Another tomorrow` : `${S.area}${theirs != null ? `. ${who} took ${clock(theirs)}` : ''}`, act: sec != null ? 'Look again' : 'Go and look', url: seaPicture(S.id), done: sec != null });
    return out;
  }
  draw() {
    const P = this.post, who = P.other(), room = this.game.home.inRoom;
    if (this.view === 'home') {
      const C = (this.list = this.cards()), w = C[0].id === 'find'; this.i = Math.min(this.i, C.length - 1);
      const n = this.news && howItWent(this.news), tally = P.tally();
      this.box.innerHTML = `<div class="eyebrow">A bottle for you</div><h2>${w ? `A bottle from ${esc(C[0].b.by)}` : room ? 'Leave something in the sea' : 'Something washed in today'}</h2>
        <p class="bk-sub">${w ? 'It is somewhere in the picture' : room ? (C[0].id === 'mine' ? 'One at a time. It is their turn' : `Whenever ${esc(who || 'the other one')} opens the game, it is waiting`) : 'The sea leaves one a day, and a picture of the spot'}</p>
        ${n ? `<div class="bk-news"><b>${esc(n.head)}</b>${esc(n.tail)}<br>${esc(n.bet)}</div>` : ''}
        <div class="bk-cards">${C.map((c, i) => `<div class="bk-card${c.done ? ' done' : ''}" data-i="${i}"><div class="bk-pic${c.id === 'write' ? ' paper' : ''}">${c.id === 'write' ? BOTTLE_SVG : ''}</div><b>${esc(c.title)}</b><small>${esc(c.sub)}</small><u>${c.act}</u></div>`).join('')}</div>
        ${room ? (tally && (P.points(P.me) || P.points(who)) ? `<div class="bk-tally">Between you two: ${esc(tally)}</div>` : '') : '<div class="bk-tally">With two of you in one sea, you can leave them for each other. Press Play together on the title screen</div>'}
        <div class="bk-foot">${C.length > 1 ? '<span><kbd>&larr;</kbd><kbd>&rarr;</kbd>choose</span>' : ''}<span><kbd>Enter</kbd>${C.length > 1 ? 'that one' : 'go and look'}</span><span><kbd>Esc</kbd>close</span></div>`;
      C.forEach((c, i) => { const box = this.box.querySelector(`[data-i="${i}"] .bk-pic`), put = (u) => { if (u) box.style.backgroundImage = `url("${u}")`; }; if (c.url) put(c.url); else if (c.b) { if (this.pics[c.b.id]) put(this.pics[c.b.id]); else P.picture(c.b, (u) => { this.pics[c.b.id] = u; put(u); }); } });
    } else if (this.view === 'mine') {
      const b = P.out(); if (!b) { this.view = 'home'; this.draw(); return; } this.list = ['copy', 'back']; this.i = Math.min(this.i, 1);
      this.box.innerHTML = `<div class="eyebrow">Yours</div><h2>${esc(b.line)}</h2><p class="bk-sub">By ${esc(b.mark)}, with ${esc(this.inside(b))} in it</p><div class="bk-cards"><div class="bk-pic" style="width:min(340px,70vw)"></div></div>
        <div class="bk-btns"><button class="bk-btn" data-i="0">Copy a line to send</button><button class="bk-btn" data-i="1">Call it back</button></div>
        <div class="bk-foot"><span><kbd>&larr;</kbd><kbd>&rarr;</kbd>choose</span><span><kbd>Enter</kbd>that one</span><span><kbd>Esc</kbd>back</span></div>`;
      P.picture(b, (u) => { const q = this.box.querySelector('.bk-pic'); if (q && u) q.style.backgroundImage = `url("${u}")`; });
    } else {
      this.box.innerHTML = `<div class="eyebrow">${who ? `To ${esc(who)}` : 'To the other one'}</div><h2>Write them a line</h2>
        <div class="bk-write"><input class="bottle-line" maxlength="${T.letters}" autocomplete="off" spellcheck="false" aria-label="Your line" placeholder="${esc(this.idea)}"><small></small></div>
        <div class="bk-tiles">${PUTS.map((p, i) => `<div class="bk-t" data-i="${i}"><i>${p.art}</i><span><b>${p.name}</b><small>${p.say}</small></span></div>`).join('')}</div>
        <div class="bk-pickrow"></div><div class="bk-btns"><button class="bk-btn" data-go="1">Swim off with it</button></div>
        <div class="bk-foot"><span class="bk-f1"><kbd>Enter</kbd>what goes in</span><span class="bk-f2"><kbd>&larr;</kbd><kbd>&rarr;</kbd>choose</span><span class="bk-f2"><kbd>Enter</kbd>swim off</span><span><kbd>Esc</kbd>back</span></div>`;
      const I = (this.input = this.box.querySelector('input')); I.value = this.line; I.oninput = () => { this.line = I.value; this.count(); }; I.onfocus = I.onblur = () => this.mark();
      this.i = this.put; this.count(); setTimeout(() => { if (this.on && this.view === 'write') I.focus(); }, 30);
    }
    this.mark();
  }
  inside(b) { return b.put === 'gift' ? (b.item && FIND[b.item] ? art(FIND[b.item].name) : 'something of the sea') : b.put === 'hat' ? art((HAT[b.item] || HATS[0]).name) : lower(PUT[b.put] ? PUT[b.put].name : 'something'); }
  count() { this.box.querySelector('.bk-write small').textContent = `${T.letters - this.line.length} letters left`; }
  get writing() { return this.view === 'write' && document.activeElement === this.input; }
  chest() { return this.game.treasures.have(); }
  mark() {
    this.box.querySelectorAll('[data-i]').forEach((c) => c.classList.toggle('bk-on', +c.dataset.i === this.i));
    if (this.view !== 'write') return;
    this.put = this.i; const p = PUTS[this.i], row = this.box.querySelector('.bk-pickrow'), C = this.chest(), icon = (k) => this.game.treasures.icon(k), t = this.box.querySelectorAll('.bk-t i');
    this.box.querySelectorAll('.bk-f1').forEach((q) => { q.style.display = this.writing ? '' : 'none'; }); this.box.querySelectorAll('.bk-f2').forEach((q) => { q.style.display = this.writing ? 'none' : ''; });
    const n = p.id === 'gift' ? C.length : p.id === 'hat' ? HATS.length : 0, name = p.id === 'gift' ? (n ? FIND[C[this.gift % n].id].name : 'Your chest is empty, so the sea will put something in') : p.id === 'hat' ? HATS[this.hat].name : '';
    row.innerHTML = n > 1 ? `<button data-step="-1">&#8249;</button><span>${esc(name)}</span><button data-step="1">&#8250;</button><span style="color:var(--ink-dim)"><kbd class="bk-k">Space</kbd> another</span>` : esc(name);
    t.forEach((q, i) => { const id = PUTS[i].id === 'gift' && i === this.i && n ? C[this.gift % n].id : PUTS[i].id === 'hat' && i === this.i ? `hat_${HATS[this.hat].id}` : null; q.innerHTML = id ? `<img src="${icon(id)}" alt="">` : PUTS[i].art; });
  }
  step(d) { const id = PUTS[this.i].id, n = this.chest().length; if (id === 'gift' && n) this.gift = (this.gift + d + n) % n; else if (id === 'hat') this.hat = (this.hat + d + HATS.length) % HATS.length; this.tick(); this.mark(); }
  tick() { const A = this.game.audio; if (A.ready) A.pluck(A.now, 659.25, 0.1); }
  move(d) { const n = this.view === 'write' ? PUTS.length : this.list.length; this.i = (this.i + d + n) % n; this.tick(); this.mark(); }

  key(e) {
    if (e.isComposing) return;
    e.stopImmediatePropagation();
    const c = e.code, w = this.writing, swallow = () => e.preventDefault();
    if (c === 'Escape') { swallow(); if (this.view === 'home') this.close(); else { this.view = 'home'; this.i = 0; this.draw(); } return; }
    if (w) { if (['Enter', 'NumpadEnter', 'ArrowDown', 'Tab'].includes(c)) { swallow(); if (!e.repeat) { if (c.includes('Enter') && !this.line.trim()) { this.shake(); return; } this.input.blur(); this.mark(); } } return; }
    if (e.metaKey || e.altKey) return;
    swallow();
    const cols = this.view === 'write' ? (innerWidth <= 760 ? 2 : 3) : 0;
    if (['ArrowLeft', 'KeyA'].includes(c)) this.move(-1); else if (['ArrowRight', 'KeyD', 'Tab'].includes(c)) this.move(c === 'Tab' && e.shiftKey ? -1 : 1);
    else if (['ArrowUp', 'KeyW'].includes(c)) { if (cols) { if (this.i < cols) this.input.focus(); else this.move(-cols); } else this.move(-1); } else if (['ArrowDown', 'KeyS'].includes(c)) { if (cols) { if (this.i + cols < PUTS.length) this.move(cols); } else this.move(1); }
    else if (c === 'Space') { if (this.view === 'write') this.step(1); else this.enter(); } else if (!e.repeat && ['Enter', 'NumpadEnter', 'KeyE'].includes(c)) this.enter();
  }
  shake() { const q = this.box.querySelector('.bk-write'); q.classList.remove('no'); void q.offsetWidth; q.classList.add('no'); this.input.focus(); if (this.game.audio.ready) this.game.audio.thud(0.4); }
  enter() {
    if (this.view === 'write') { this.swimOff(); return; }
    if (this.view === 'mine') {
      const b = this.post.out(); if (!b) return;
      if (this.list[this.i] === 'copy') this.post.copyLine().then((ok) => { const q = this.box.querySelector('[data-i="0"]'); if (q) q.textContent = ok ? 'Copied, now paste it to them' : 'The browser would not copy it'; });
      else this.post.recall(b, (ok) => { this.game.ui.toast(ok ? 'It came back up, and what was in it too' : 'Too late, it has been found', ok ? 'good' : 'meh', true); if (this.on) { this.view = 'home'; this.i = 0; this.draw(); } });
      return;
    }
    const c = this.list[this.i]; if (!c) return;
    if (c.id === 'find') this.leave({ m: 'find', k: c.b.k }); else if (c.id === 'sea') this.leave({ m: 'sea' }); else { this.view = c.id; this.i = 0; this.draw(); }
  }
  swimOff() {
    const line = this.line.replace(/\s+/g, ' ').trim().slice(0, T.letters); if (!line) { this.shake(); return; }
    const put = PUTS[this.put].id, C = this.chest(); this.leave({ m: 'hide', line, put, item: put === 'gift' ? (C.length ? C[this.gift % C.length].id : null) : put === 'hat' ? HATS[this.hat].id : null });
  }
}
