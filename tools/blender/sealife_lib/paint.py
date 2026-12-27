"""Numpy texture painting for the sea-life atlases: noise, scales, colour ramps, per-tile contexts, compositor.
All colour work is in sRGB 0..1. Arrays are image space (row 0 = top)."""
import math
import numpy as np

PI = math.pi


# ----------------------------------------------------------------------------------------------- basics
def hexc(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)])


def sstep(a, b, x):
    t = np.clip((np.asarray(x, dtype=float) - a) / (b - a + 1e-20), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def mix(a, b, t):
    """Blend a -> b by t. Colours (..., 3) and masks (...) broadcast."""
    a, b, t = np.asarray(a, dtype=float), np.asarray(b, dtype=float), np.asarray(t, dtype=float)
    if (a.ndim and a.shape[-1] == 3) or (b.ndim and b.shape[-1] == 3):
        if t.ndim and not (t.shape[-1] == 3 and t.ndim == max(a.ndim, b.ndim)):
            t = t[..., None]
    return a * (1 - t) + b * t


def ramp(t, stops):
    """Piecewise-linear colour (or value) ramp: stops = [(t, colour), ...]."""
    t = np.asarray(t, dtype=float)
    ts = np.array([s[0] for s in stops], dtype=float)
    cs = np.array([np.atleast_1d(np.asarray(s[1], dtype=float)) for s in stops])
    out = np.stack([np.interp(t, ts, cs[:, k]) for k in range(cs.shape[1])], axis=-1)
    return out[..., 0] if cs.shape[1] == 1 else out


def _hash(ix, iy, seed):
    with np.errstate(over='ignore'):
        h = (ix.astype(np.int64) * 374761393 + iy.astype(np.int64) * 668265263 + int(seed) * 982451653) & 0xFFFFFFFF
        h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
        h = h ^ (h >> 16)
    return h.astype(np.float64) / 4294967296.0


def vnoise(x, y, seed=0):
    x, y = np.asarray(x, dtype=float), np.asarray(y, dtype=float)
    ix, iy = np.floor(x), np.floor(y)
    fx, fy = x - ix, y - iy
    fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    ix, iy = ix.astype(np.int64), iy.astype(np.int64)
    a, b = _hash(ix, iy, seed), _hash(ix + 1, iy, seed)
    c, d = _hash(ix, iy + 1, seed), _hash(ix + 1, iy + 1, seed)
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def fbm(x, y, octaves=4, seed=0, gain=0.5, lac=2.03):
    out, amp, tot = 0.0, 1.0, 0.0
    for o in range(octaves):
        out = out + amp * vnoise(x, y, seed + o * 17)
        tot += amp
        amp *= gain
        x, y = x * lac + 11.3, y * lac + 7.7
    return out / tot


def cells(x, y, seed=0, jitter=0.85):
    """Worley: distance to the nearest jittered lattice point (lattice units) and that point's random id."""
    x, y = np.asarray(x, dtype=float), np.asarray(y, dtype=float)
    ix, iy = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64)
    best = np.full(x.shape, 9.0)
    rid = np.zeros(x.shape)
    for dj in (-1, 0, 1):
        for di in (-1, 0, 1):
            cx, cy = ix + di, iy + dj
            px = cx + 0.5 + (_hash(cx, cy, seed) - 0.5) * jitter
            py = cy + 0.5 + (_hash(cx, cy, seed + 31) - 0.5) * jitter
            d = np.hypot(x - px, y - py)
            m = d < best
            best = np.where(m, d, best)
            rid = np.where(m, _hash(cx, cy, seed + 77), rid)
    return best, rid


def scales(a, b, seed=0, r=0.62, rows=0.5):
    """Imbricated fish scales. a runs toward the tail, b across, both in scale pitches.
    Returns (height 0..1 rising to each free rear edge with gentle transverse dome, rim mask at the exposed edge, per-scale random)."""
    a, b = np.asarray(a, dtype=float), np.asarray(b, dtype=float)
    j0 = np.floor(b / rows).astype(np.int64)
    best_a = np.full(a.shape, 1e9)
    hh = np.zeros(a.shape)
    rim = np.zeros(a.shape)
    rnd = np.zeros(a.shape)
    for dj in (-2, -1, 0, 1, 2):
        j = j0 + dj
        off = 0.5 * (j & 1)
        i0 = np.floor(a - off).astype(np.int64)
        for di in (-1, 0, 1):
            i = i0 + di
            ca, cb = i + off + 0.5, (j + 0.5) * rows
            da, db = a - ca, b - cb
            d = np.hypot(da, db * 0.96)
            m = (d < r) & (ca < best_a)        # the most anterior covering scale is on top
            best_a = np.where(m, ca, best_a)
            dome = np.clip(1.0 - 0.34 * (db / max(rows * 0.85, 1e-4)) ** 2, 0.0, 1.0)
            ramp_a = 0.42 + 0.58 * np.clip(da / r, -1.0, 1.0)
            hh = np.where(m, ramp_a * (0.72 + 0.28 * dome), hh)
            rim = np.where(m, sstep(0.68 * r, 0.98 * r, d) * sstep(-0.04 * r, 0.26 * r, da), rim)
            rnd = np.where(m, _hash(i, j, seed), rnd)
    return hh, rim, rnd


def blur(img, sigma):
    """Gaussian blur (FFT, reflect padded). img (h, w) or (h, w, c)."""
    if sigma <= 0:
        return img
    pad = int(3 * sigma) + 1
    im = np.asarray(img, dtype=float)
    pw = ((pad, pad), (pad, pad)) + (((0, 0),) if im.ndim == 3 else ())
    p = np.pad(im, pw, mode='edge')
    h, w = p.shape[:2]
    fy = np.fft.fftfreq(h)[:, None]
    fx = np.fft.rfftfreq(w)[None, :]
    g = np.exp(-2 * (PI * sigma) ** 2 * (fx * fx + fy * fy))
    if im.ndim == 3:
        g = g[..., None]
        out = np.fft.irfft2(np.fft.rfft2(p, axes=(0, 1)) * g, s=(h, w), axes=(0, 1))
    else:
        out = np.fft.irfft2(np.fft.rfft2(p) * g, s=(h, w))
    return out[pad:-pad, pad:-pad]


def seg_dist(X, Y, p0, p1):
    """Distance from points to the segment p0-p1 and the parameter along it."""
    dx, dy = p1[0] - p0[0], p1[1] - p0[1]
    L2 = dx * dx + dy * dy + 1e-20
    t = np.clip(((X - p0[0]) * dx + (Y - p0[1]) * dy) / L2, 0, 1)
    return np.hypot(X - (p0[0] + t * dx), Y - (p0[1] + t * dy)), t


def path_dist(X, Y, pts):
    """Distance to a polyline and the normalised position along it."""
    best = np.full(np.shape(X), 1e9)
    pos = np.zeros(np.shape(X))
    n = len(pts) - 1
    for k in range(n):
        d, t = seg_dist(X, Y, pts[k], pts[k + 1])
        m = d < best
        best = np.where(m, d, best)
        pos = np.where(m, (k + t) / n, pos)
    return best, pos


def height_to_normal(H, strength=3.0):
    gy, gx = np.gradient(np.asarray(H, dtype=float))
    nx, ny = -gx * strength, gy * strength
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + 1.0)
    return np.stack([nx * inv * 0.5 + 0.5, ny * inv * 0.5 + 0.5, inv * 0.5 + 0.5], axis=-1)


# ----------------------------------------------------------------------------------------------- contexts
class Ctx:
    pass


def body_ctx(body, tile, L, K=72, mirror=True):
    """Per-texel geometry of a lofted body tile.
    X: station (fish space), V: 0 dorsal .. 1 ventral (arc fraction), Y: side-view height, LAT: lateral distance,
    NU: up component of the surface normal (-1..1), S: signed arc distance from mid flank, HG: half girth."""
    c = Ctx()
    A, B = tile.grid()
    h, w = A.shape
    xs = body.x_of(A[0])
    th = np.linspace(0, PI, K)
    _, Yk, Lk = body.section(xs[None, :], th[:, None])
    seg = np.hypot(np.diff(Yk, axis=0), np.diff(Lk, axis=0))
    arc = np.concatenate([np.zeros((1, w)), np.cumsum(seg, axis=0)], axis=0)
    hg = np.maximum(arc[-1], 1e-9)
    arcn = arc / hg
    vfull = B[:, 0]
    if mirror:
        v, side = vfull, np.ones(h)
    else:                                   # top half of the tile = right flank, bottom half = left flank
        v, side = 1.0 - np.abs(2.0 * vfull - 1.0), np.where(vfull <= 0.5, 1.0, -1.0)
    Y = np.empty((h, w))
    LAT = np.empty((h, w))
    TH = np.empty((h, w))
    for j in range(w):
        Y[:, j] = np.interp(v, arcn[:, j], Yk[:, j])
        LAT[:, j] = np.interp(v, arcn[:, j], Lk[:, j])
        TH[:, j] = np.interp(v, arcn[:, j], th)
    c.TH = TH                                  # section angle: 0 dorsal midline .. pi ventral midline
    dv = np.gradient(v)[:, None] * hg[None, :]
    dv = np.where(np.abs(dv) < 1e-9, 1e-9, dv)
    NU = np.clip(np.gradient(LAT, axis=0) / dv, -1, 1)
    # the first/last rows sit at clipped parameters: copy the neighbours
    c.X = np.broadcast_to(xs[None, :], (h, w)).copy()
    c.V = np.broadcast_to(v[:, None], (h, w)).copy()
    c.Y, c.LAT, c.NU = Y, LAT, NU
    c.NU[v <= 0.004] = 1.0
    c.NU[v >= 0.996] = -1.0
    c.HG = np.broadcast_to(hg[None, :], (h, w)).copy()
    if mirror:
        c.S = (c.V - 0.5) * c.HG
    else:
        c.S = side[:, None] * c.V * c.HG       # arc distance around the body from the dorsal midline, signed by flank
    c.LATS = c.LAT * side[:, None]
    c.TOP = np.broadcast_to(body.top(xs)[None, :], (h, w))
    c.BOT = np.broadcast_to(body.bot(xs)[None, :], (h, w))
    c.L, c.h, c.w, c.body = L, h, w, body
    c.px = (body.x_end - body.x0) / w          # fish-space length of one texel along the body
    return c


def strip_ctx(part, tile, L):
    """Sg: 0..1 along the fin base, Tg: 0 at the base .. 1 at the free edge, X/Y: position in the fin's 2D frame."""
    c = Ctx()
    A, B = tile.grid()
    c.Sg, c.Tg = A, B
    pa, pb = None, None
    from .core import polyline
    pa = polyline(part['A'], A)
    pb = polyline(part['B'], A)
    P = pa * (1 - B[..., None]) + pb * B[..., None]
    c.X, c.Y = P[..., 0], P[..., 1]
    c.L, c.h, c.w = L, A.shape[0], A.shape[1]
    return c


def disc_ctx(tile, L):
    c = Ctx()
    A, B = tile.grid()
    c.P, c.Q = A * 2 - 1, B * 2 - 1
    c.R = np.hypot(c.P, c.Q)
    c.L, c.h, c.w = L, A.shape[0], A.shape[1]
    return c


def wing_ctx(part, tile, L, top):
    """Ls: 0 centreline .. 1 wing tip, T: 0 leading .. 1 trailing edge, Z: fish-space length position, LAT: lateral."""
    from .core import pchip
    c = Ctx()
    A, B = tile.grid()
    sp = part['spec']
    ls = part['ls']
    lat = np.interp(A, np.linspace(0, 1, len(ls)), ls)
    lead, trail = pchip(sp['lead']), pchip(sp['trail'])
    z0, z1 = lead(lat), trail(lat)
    c.Ls, c.T, c.LAT = lat / sp['half'], B, lat
    c.Z = z0 + (z1 - z0) * B
    c.ZL, c.ZT = z0, z1
    c.top = top
    c.L, c.h, c.w = L, A.shape[0], A.shape[1]
    return c


# ----------------------------------------------------------------------------------------------- compositor
class Atlas:
    def __init__(self, S):
        self.S = S
        self.base = np.zeros((S, S, 3)) + 0.35
        self.nrm = np.zeros((S, S, 3)) + np.array([0.5, 0.5, 1.0])
        self.orm = np.zeros((S, S, 3)) + np.array([1.0, 0.6, 0.0])

    def put(self, tile, out):
        x, y, w, h = tile.x, tile.y, tile.w, tile.h
        col = np.broadcast_to(np.asarray(out['col'], dtype=float), (h, w, 3))
        self.base[y:y + h, x:x + w] = np.clip(col, 0, 1)
        if out.get('h') is not None:
            self.nrm[y:y + h, x:x + w] = height_to_normal(np.broadcast_to(out['h'], (h, w)), out.get('nstr', 3.0))
        for k, key, dflt in ((0, 'ao', 1.0), (1, 'rough', 0.55), (2, 'metal', 0.0)):
            self.orm[y:y + h, x:x + w, k] = np.clip(np.broadcast_to(np.asarray(out.get(key, dflt), dtype=float), (h, w)), 0, 1)

    def paint_animal(self, an):
        done = set()
        for p in an.parts:
            t = p['tile']
            key = (t.x, t.y)
            if key in done:
                continue
            done.add(key)
            k = p['kind']
            if k == 'body':
                self.put(t, p['paint'](body_ctx(p['body'], t, an.L, mirror=p.get('mirror', True))))
            elif k in ('median', 'paired', 'tileonly'):
                self.put(t, p['paint'](strip_ctx(p, t, an.L)))
            elif k in ('eye', 'dots', 'teeth'):
                self.put(t, p['paint'](disc_ctx(t, an.L)))
            elif k == 'wing':
                self.put(t, p['paint'](wing_ctx(p, t, an.L, True)))
                self.put(p['tile2'], p['paint_bot'](wing_ctx(p, p['tile2'], an.L, False)))


# ----------------------------------------------------------------------------------------------- shared painters
def fin_paint(base, edge=None, rays=0.22, nrays=12, rough=0.38, metal=0.0, tip=None, tipw=0.3, fn=None, fleshy=False,
              base_col=None, basew=0.35, tip_s=None):
    """Generic fin: colour from base to free edge, fin rays as fine branching ridges over a wet membrane."""
    base = np.asarray(base, dtype=float)
    edge = base * 0.78 + 0.22 if edge is None else np.asarray(edge, dtype=float)

    def paint(c):
        s, t = c.Sg, c.Tg
        col = mix(base, edge, sstep(0.12, 0.96, t))
        if base_col is not None:
            col = mix(np.asarray(base_col, dtype=float), col, sstep(0.0, basew, t))
        hmap = None
        rmap = rough
        if not fleshy:
            # primary lepidotrichia rays splitting dichotomously into finer secondary raylets toward the margin
            fk = sstep(0.26, 0.70, t)
            fk2 = sstep(0.58, 0.90, t)
            r1 = np.abs(np.cos(PI * s * nrays)) ** 3.6
            r2 = np.abs(np.cos(2 * PI * s * nrays)) ** 4.0
            r3 = np.abs(np.cos(4 * PI * s * nrays)) ** 4.2
            ray = mix(r1, mix(r2, r3, 0.45 * fk2), 0.72 * fk)
            web = (1.0 - ray) * sstep(0.06, 0.84, t)
            seg = 0.5 + 0.5 * np.cos(2 * PI * t * 34)
            # structural rays catch pale specular light; inter-radial membrane is clearer, wetter, and slightly recessed
            col = col * (1.0 - rays * 0.82 * web * (0.38 + 0.62 * t))[..., None]
            col = col + (rays * 0.40 * ray * (0.48 + 0.52 * (1.0 - 0.35 * seg)))[..., None] * (0.52 + 0.48 * col)
            col = col * (1.0 + 0.08 * fbm(s * 44, t * 8, 3, seed=5)[..., None] - 0.04)
            col = col * (1.0 - 0.18 * web * sstep(0.82, 1.0, t))[..., None]
            hmap = ray * (0.85 - 0.22 * t) - 0.22 * web
            rmap = np.clip(rough - 0.07 * ray - 0.06 * web, 0.13, 0.85)
        if tip is not None:
            tm = sstep(1 - tipw, 1 - tipw * 0.3, t)
            if tip_s is not None:
                tm = sstep(1 - tipw * 1.6, 1 - tipw * 0.5, t) * np.exp(-((s - tip_s[0]) / tip_s[1]) ** 2)
            col = mix(col, np.asarray(tip, dtype=float), tm)
        out = dict(col=col, h=hmap, nstr=2.3 if not fleshy else 2.0, rough=rmap, metal=metal)
        if fn is not None:
            res = fn(c, out)
            if res is not None:
                out = res
        return out
    return paint


def eye_paint(iris, pupil=0.56, ring=None, rim='#101010', lid=None, slit=False, glow=None, dark_top=0.0):
    """Eye disc: dark rim, iris with radial fibres, round or slit pupil, optional pale lower lid (shark nictitating
    membrane showing). Low roughness; the shader adds the wet highlight via the vertex-colour B mask."""
    iris, rimc = np.asarray(iris, dtype=float), hexc(rim)

    def paint(c):
        r = c.R
        ang = np.arctan2(c.Q, c.P)
        fib = fbm(ang * 7.5, r * 3.5, 3, seed=3)
        col = np.broadcast_to(iris * 0.88, (c.h, c.w, 3)) * (0.68 + 0.54 * fib[..., None])
        col = col * (0.68 + 0.32 * sstep(-0.75, 0.35, c.Q))[..., None]      # brow shadow on the upper iris
        if dark_top > 0.0:
            col = col * (1.0 - dark_top * sstep(0.25, -0.65, c.Q))[..., None]
        col = mix(col, iris * 0.45, sstep(0.66, 0.94, r))
        if ring is not None:
            col = mix(col, np.asarray(ring, dtype=float), sstep(pupil + 0.14, pupil + 0.015, r))
        pr = np.hypot(c.P * (2.6 if slit else 1.0), c.Q) if slit else r
        col = mix(col, np.array([0.008, 0.010, 0.014]), sstep(pupil + 0.028, pupil - 0.028, pr))
        if glow is not None:
            col = mix(col, np.asarray(glow, dtype=float), 0.5 * sstep(pupil, 0.0, pr))
        if lid is not None:
            col = mix(col, np.asarray(lid, dtype=float), sstep(0.5, 0.72, c.Q + 0.25 * c.P * c.P))
        col = mix(col, rimc, 0.88 * sstep(0.88, 0.99, r))
        return dict(col=col, h=None, rough=0.06, metal=0.0)
    return paint
