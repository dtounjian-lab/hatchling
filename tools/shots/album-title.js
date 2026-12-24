// The album on the title screen ([album], tools/notes/album.md): the hitchhiker row, the way into the book, the
// book as a new player first sees it, and that the keys are the book's while it is open.
//   node tools/shot.mjs --url "/?mute&fresh" --run tools/shots/album-title.js --out .shots/album
for (let i = 0; i < 600 && game.state !== 'title'; i++) await H.sleep(100);
await H.sleep(1200);
const A = game.album, R = {};
const key = (code) => window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
R.rowStart = document.getElementById('hitchName').textContent;
document.getElementById('hitchNext').click();
R.rowAfterNext = document.getElementById('hitchName').textContent;
R.wearing = A.currentAccessory();
R.options = A.wear.options();
await H.sleep(1500);
await H.page('album-20-title-with-sprig');
document.getElementById('guideBtn').click();
R.opened = A.isOpen;
for (let i = 0; i < 80 && (A.queue.length || i < 10); i++) await H.sleep(100);
await H.sleep(400);
await H.page('album-21-title-book-new-player');
const sp0 = game.speciesIdx;
key('ArrowRight'); key('Enter');
R.keysSwallowed = game.state === 'title' && game.speciesIdx === sp0;
A.show('hitch');
for (let i = 0; i < 80 && (A.queue.length || i < 10); i++) await H.sleep(100);
await H.sleep(400);
await H.page('album-22-title-book-hitchhikers-new-player');
A.show('scrapbook'); await H.sleep(500);
await H.page('album-23-title-book-scrapbook-empty');
A.show('finds');
for (let i = 0; i < 80 && (A.queue.length || i < 10); i++) await H.sleep(100);
await H.sleep(400);
await H.page('album-24-title-book-finds-new-player');
key('Escape');
R.closed = !A.isOpen; R.state = game.state;
key('KeyG'); R.gOpens = A.isOpen; key('KeyG'); R.gCloses = !A.isOpen;
document.getElementById('hitchNext').click();
R.rowWraps = document.getElementById('hitchName').textContent;
R.errs = window.__errs;
return R;
