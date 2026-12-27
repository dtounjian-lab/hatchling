// names used but never declared or imported, file by file (what a bundler does not tell)
import fs from 'node:fs'; import { parseAst } from 'vite';
const KNOWN = new Set([...Object.getOwnPropertyNames(globalThis), ...'window document localStorage sessionStorage location navigator requestAnimationFrame cancelAnimationFrame innerWidth innerHeight devicePixelRatio AudioContext webkitAudioContext OfflineAudioContext HTMLElement HTMLCanvasElement Image ImageData Path2D CanvasRenderingContext2D getComputedStyle matchMedia addEventListener removeEventListener KeyboardEvent MouseEvent PointerEvent Element Node createImageBitmap FileReader history screen arguments undefined ResizeObserver OffscreenCanvas ClipboardItem DOMParser XMLSerializer alert confirm self top parent CSS Audio MutationObserver IntersectionObserver visualViewport game bench WebGL2RenderingContext caches ImageBitmap DOMMatrix FontFace dispatchEvent Worker indexedDB'.split(' ')]);
let bad = 0;
for (const f of process.argv.slice(2)) {
  const ast = parseAst(fs.readFileSync(f, 'utf8')), decl = new Set(), used = new Map();
  const pat = (n) => { if (!n) return; if (n.type === 'Identifier') decl.add(n.name); else if (n.type === 'ObjectPattern') n.properties.forEach((p) => pat(p.value || p.argument)); else if (n.type === 'ArrayPattern') n.elements.forEach(pat); else if (n.type === 'AssignmentPattern') pat(n.left); else if (n.type === 'RestElement') pat(n.argument); };
  const go = (n, par, key) => { if (!n || typeof n !== 'object') return; if (Array.isArray(n)) { n.forEach((x) => go(x, par, key)); return; } if (!n.type) return;
    if (n.type === 'VariableDeclarator') pat(n.id); if (/Function/.test(n.type)) { if (n.id) decl.add(n.id.name); n.params.forEach(pat); } if (/^Class/.test(n.type) && n.id) decl.add(n.id.name); if (/^Import.*Specifier$/.test(n.type)) { decl.add(n.local.name); return; } if (n.type === 'CatchClause') pat(n.param); if (/^Export/.test(n.type) && n.source) return;
    if (n.type === 'Identifier') { const skip = (par.type === 'MemberExpression' && key === 'property' && !par.computed) || (par.type === 'Property' && key === 'key' && !par.computed) || ((par.type === 'MethodDefinition' || par.type === 'PropertyDefinition') && key === 'key' && !par.computed) || /Label|Break|Continue|ExportSpec/.test(par.type) || par.type === 'MetaProperty'; if (!skip) used.set(n.name, n.start); return; }
    for (const k in n) if (k !== 'type' && k !== 'start' && k !== 'end') go(n[k], n, k); };
  go(ast, {}, ''); for (const [u] of used) if (!decl.has(u) && !KNOWN.has(u)) { bad++; console.log(f, u); }
}
console.log(bad ? `${bad} unknown names` : 'no unknown names'); process.exit(bad ? 1 : 0);
