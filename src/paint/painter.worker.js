// Paints a pattern away from the game: when the other player joins in the middle of a swim, her shell must not cost a frame.
import { paintMask } from './brush.js';
self.onmessage = (e) => { const c = paintMask(e.data.id, e.data.size), b = c.transferToImageBitmap(); self.postMessage({ id: e.data.id, b }, [b]); };
