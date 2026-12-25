"""Procedural sea-life builder: lofted bodies, strip fins, ray wings, eyes, vertex-colour weights, atlas tiles.

Fish space (all species data is written in it): x = 0 at the snout tip to 1 at the tail tip (fractions of total
length), y = up, z = lateral (+z is the animal's left). Converted to Blender (nose toward -Y, Z up) on build.

Vertex colour (linear): R = body-wave weight, G = fin flutter weight, B = eye mask (0.5 = photophore).
"""
import math
import numpy as np

PI = math.pi


# ----------------------------------------------------------------------------------------------- curves
def pchip(keys):
    """Monotone cubic through (x, y) keys. Returns a vectorised callable (clamped outside the range)."""
    xs = np.array([k[0] for k in keys], dtype=float)
    ys = np.array([k[1] for k in keys], dtype=float)
    n = len(xs)
    if n == 1:
        return lambda x: np.zeros_like(np.asarray(x, dtype=float)) + ys[0]
    h = np.diff(xs)
    d = np.diff(ys) / h
    m = np.zeros(n)
    if n == 2:
        m[:] = d[0]
    else:
        for i in range(1, n - 1):
            if d[i - 1] * d[i] > 0:
                w1 = 2 * h[i] + h[i - 1]
                w2 = h[i] + 2 * h[i - 1]
                m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])

        def end(h0, h1, d0, d1):
            e = ((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1)
            if e * d0 <= 0:
                return 0.0
            if d0 * d1 <= 0 and abs(e) > 3 * abs(d0):
                return 3 * d0
            return e
        m[0] = end(h[0], h[1], d[0], d[1])
        m[-1] = end(h[-1], h[-2], d[-1], d[-2])

    def f(x):
        x = np.asarray(x, dtype=float)
        xc = np.clip(x, xs[0], xs[-1])
        i = np.clip(np.searchsorted(xs, xc, side='right') - 1, 0, n - 2)
        t = (xc - xs[i]) / h[i]
        t2, t3 = t * t, t * t * t
        return ((2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h[i] * m[i]
                + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h[i] * m[i + 1])
    return f


def curve(v):
    if callable(v):
        return v
    if isinstance(v, (int, float)):
        return lambda x: np.zeros_like(np.asarray(x, dtype=float)) + float(v)
    return pchip(v)


def polyline(pts, s):
    """Sample a polyline (list of 2D/3D points) at s in [0,1] (uniform per segment). s may be an array."""
    P = np.asarray(pts, dtype=float)
    n = len(P)
    s = np.clip(np.asarray(s, dtype=float), 0, 1) * (n - 1)
    i = np.clip(np.floor(s).astype(int), 0, n - 2)
    f = (s - i)[..., None]
    return P[i] * (1 - f) + P[i + 1] * f


def smooth_poly(pts, n):
    """Resample a control polyline to n points through a Catmull-Rom spline (keeps the end points)."""
    P = np.asarray(pts, dtype=float)
    m = len(P)
    if m < 3:
        return polyline(P, np.linspace(0, 1, n))
    out = []
    for s in np.linspace(0, 1, n):
        x = s * (m - 1)
        i = min(int(math.floor(x)), m - 2)
        f = x - i
        p0, p1, p2, p3 = P[max(i - 1, 0)], P[i], P[i + 1], P[min(i + 2, m - 1)]
        out.append(0.5 * ((2 * p1) + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f
                          + (-p0 + 3 * p1 - 3 * p2 + p3) * f ** 3))
    return np.array(out)


def densify(A, B, k, corner=62.0, corners=None):
    """k points for every segment of a fin outline: the free edge B becomes a smooth curve except at its corners
    (where it turns by more than `corner` degrees, or the given indices), the base A stays a polyline."""
    A, B = np.asarray(A, float), np.asarray(B, float)
    n = len(B)
    if k <= 1 or n < 3:
        return A, B
    cs = set() if corners is None else {i % n for i in corners}
    if corners is None:
        for i in range(1, n - 1):
            a, b = B[i] - B[i - 1], B[i + 1] - B[i]
            la, lb = np.linalg.norm(a), np.linalg.norm(b)
            if la > 1e-9 and lb > 1e-9 and math.degrees(math.acos(max(-1.0, min(1.0, float(np.dot(a, b)) / (la * lb))))) > corner:
                cs.add(i)
    oa, ob = [], []
    for i in range(n - 1):
        p1, p2 = B[i], B[i + 1]
        p0 = B[i - 1] if i > 0 and i not in cs else p1 * 2 - p2
        p3 = B[i + 2] if i + 2 < n and (i + 1) not in cs else p2 * 2 - p1
        # tangents no longer than the segment itself, so that a short one next to a long one does not loop
        L = np.linalg.norm(p2 - p1)
        m1, m2 = 0.5 * (p2 - p0), 0.5 * (p3 - p1)
        for m in (m1, m2):
            lm = np.linalg.norm(m)
            if lm > L:
                m *= L / lm
        for j in range(k):
            f = j / k
            f2, f3 = f * f, f * f * f
            ob.append((2 * f3 - 3 * f2 + 1) * p1 + (f3 - 2 * f2 + f) * m1 + (-2 * f3 + 3 * f2) * p2 + (f3 - f2) * m2)
            oa.append(A[i] * (1 - f) + A[i + 1] * f)
    oa.append(A[-1])
    ob.append(B[-1])
    return np.array(oa), np.array(ob)


# ----------------------------------------------------------------------------------------------- tiles
class Tile:
    """A pixel rectangle in the group atlas (top-left origin). UVs are inset by `pad` px so edge texels pad it."""

    def __init__(self, x, y, w, h, S, pad=3):
        self.x, self.y, self.w, self.h, self.S, self.pad = int(x), int(y), int(w), int(h), S, pad

    def uv(self, a, b):
        px = self.x + self.pad + a * (self.w - 2 * self.pad)
        py = self.y + self.pad + b * (self.h - 2 * self.pad)
        return (px / self.S, 1.0 - py / self.S)

    def grid(self):
        """Parameter arrays (A, B), shape (h, w), clipped to [0,1]: A along width, B down the height."""
        a = (np.arange(self.w) + 0.5 - self.pad) / max(self.w - 2 * self.pad, 1)
        b = (np.arange(self.h) + 0.5 - self.pad) / max(self.h - 2 * self.pad, 1)
        A, B = np.meshgrid(np.clip(a, 0, 1), np.clip(b, 0, 1))
        return A, B


# ----------------------------------------------------------------------------------------------- body
class Body:
    """Lofted body. Profiles are keys in fish space: top/bot (x, y) and wid (x, half-width).
    ymid: height of the widest point as a fraction from bottom to top. etop/ebot: superellipse exponents
    (2 = ellipse, higher = boxier). shear: x offset per unit of normalised height (positive = lower jaw forward)."""

    def __init__(self, top, bot, wid, ymid=0.5, etop=2.0, ebot=2.0, shear=0.0, warp=1.0, disp=None):
        self.top, self.bot, self.wid = pchip(top), pchip(bot), pchip(wid)
        self.x0 = top[0][0]
        self.x_end = top[-1][0]
        self.ymid, self.et, self.eb, self.shear = curve(ymid), curve(etop), curve(ebot), curve(shear)
        self.warp = warp      # texture along the body: below 1 the head gets more of the tile than its length
        self.disp = disp      # disp(x, th, y, lat): distance to push the skin out (mouth, brow, keel), in body lengths

    def u_of(self, x):
        return np.clip((np.asarray(x, dtype=float) - self.x0) / (self.x_end - self.x0), 0, 1) ** self.warp

    def x_of(self, u):
        return self.x0 + (self.x_end - self.x0) * np.asarray(u, dtype=float) ** (1.0 / self.warp)

    def section(self, x, th):
        """Points of the right half ring at station x for angle th (0 = dorsal midline, pi = ventral)."""
        x = np.asarray(x, dtype=float)
        th = np.asarray(th, dtype=float)
        yt, yb, w = self.top(x), self.bot(x), np.maximum(self.wid(x), 0.0)
        ym = yb + (yt - yb) * self.ymid(x)
        et, eb = self.et(x), self.eb(x)
        up = th <= PI / 2
        a = np.where(up, th, th - PI / 2)
        ca, sa = np.clip(np.cos(a), 0, 1), np.clip(np.sin(a), 0, 1)
        lat = np.where(up, w * sa ** (2 / et), w * ca ** (2 / eb))
        y = np.where(up, ym + (yt - ym) * ca ** (2 / et), ym - (ym - yb) * sa ** (2 / eb))
        hn = np.where(up, ca ** (2 / et), -(sa ** (2 / eb)))
        xx = x + self.shear(x) * hn
        if self.disp is not None:
            d = self.disp(x, th, y, lat)
            nl, ny = lat / np.maximum(w, 1e-6) ** 2, (y - ym) / np.maximum(np.where(up, yt - ym, ym - yb), 1e-6) ** 2
            ln = np.maximum(np.hypot(nl, ny), 1e-9)
            y = y + d * ny / ln
            lat = np.maximum(lat + d * nl / ln, 0.0)
        return xx, y, lat

    def arc(self, x, K=64):
        """Arc-length table of the half ring at station(s) x. Returns th (K,), arc fraction (K, n), half girth (n,)."""
        x = np.atleast_1d(np.asarray(x, dtype=float))
        th = np.linspace(0, PI, K)
        _, Y, L = self.section(x[None, :], th[:, None])
        seg = np.hypot(np.diff(Y, axis=0), np.diff(L, axis=0))
        arc = np.concatenate([np.zeros((1, len(x))), np.cumsum(seg, axis=0)], axis=0)
        hg = arc[-1]
        return th, arc / np.maximum(hg, 1e-12), hg

    def surf(self, x, y):
        """Surface point on the +z side at side-view position (x, y), with its outward unit normal."""
        def P(xq, thq):
            xx, yy, ll = self.section(xq, thq)
            return np.array([float(xx), float(yy), float(ll)])
        th = np.linspace(0.02, PI - 0.02, 400)
        _, Y, _ = self.section(x, th)
        t0 = float(th[int(np.argmin(np.abs(Y - y)))])
        p = P(x, t0)
        e = 1e-3
        dx = P(x + e, t0) - P(x - e, t0)
        dt = P(x, t0 + e) - P(x, t0 - e)
        n = np.cross(dt, dx)
        ln = np.linalg.norm(n)
        n = n / ln if ln > 1e-12 else np.array([0, 0, 1.0])
        if n[2] < 0:
            n = -n
        return p, n


# ----------------------------------------------------------------------------------------------- mesh buffer
class MB:
    def __init__(self):
        self.v, self.c, self.f, self.uv = [], [], [], []

    def vert(self, p, col):
        self.v.append((float(p[0]), float(p[1]), float(p[2])))
        self.c.append((float(col[0]), float(col[1]), float(col[2])))
        return len(self.v) - 1

    def face(self, idx, uvs):
        idx = list(idx)
        # drop repeated corners (degenerate quads become triangles)
        keep = [k for k in range(len(idx)) if idx[k] != idx[k - 1]]
        if len(keep) < 3:
            return
        self.f.append([idx[k] for k in keep])
        self.uv.append([uvs[k] for k in keep])

    def tris(self):
        return sum(len(f) - 2 for f in self.f)


def wave_weight(x):
    """R channel: 0 at the snout, 1 at the tail tip, linear along the spine."""
    return float(min(max(x, 0.0), 1.0))


# ----------------------------------------------------------------------------------------------- parts
FAR = False         # True while the cheap shape of a schooling fish is built: same skin, same tiles, a third of the triangles


class Animal:
    """Collects parts, lays their tiles out in the atlas cell, then builds geometry and paints the tiles."""

    def __init__(self, name, length, cell, S, main_frac=0.66, notes=None):
        self.name, self.L, self.cell, self.S = name, float(length), cell, S
        self.main_frac = main_frac
        self.parts = []
        self.mb = MB()
        self.body_ref = None
        self.ycenter = None
        self.zcenter = 0.5
        self.post = None           # optional callable(P[n,3] fish space) -> P, e.g. the moray's S pose
        self.wave = wave_weight    # per-animal override possible
        self.notes = notes or {}

    # -- part registration ------------------------------------------------------------------------
    def body(self, body, paint, rings=14, around=8, x1=0.012, pw=1.2, xs=None, main=True, weight=1.0, name='body',
             cap=True, g=0.0, mirror=True):
        """mirror=True: left and right flanks share the texture (v = 0 dorsal .. 1 ventral). mirror=False: the tile
        wraps the whole girth (right flank in the top half, left flank in the bottom half), for blotchy skins that
        must not look symmetric from above."""
        if FAR:
            rings, around = max(8, round(rings * 0.54)), max(6, 2 * round(around * 0.26))
        self.parts.append(dict(kind='body', name=name, body=body, paint=paint, rings=rings, around=around, x1=x1,
                               pw=pw, xs=xs, main=main, weight=weight, cap=cap, g=g, mirror=mirror))
        if self.body_ref is None:
            self.body_ref = body
        return body

    fine = 1        # points per segment of every fin outline (see densify)
    root = 0.0      # how much thicker a thick fin is where it grows out of the body

    def median(self, name, A, B, paint, rows=1, thick=0.0, g_tip=1.0, weight=1.0, sink=0.0, zoff=0.0, ease=1.0, fine=None, corners=None):
        """Fin in the sagittal plane. A (base) and B (free edge) are equal-length lists of (x, y) in fish space."""
        A, B = densify(A, B, 1 if FAR else self.fine if fine is None else fine, corners=corners)
        rows = 1 if FAR else rows
        self.parts.append(dict(kind='median', name=name, A=np.asarray(A, float), B=np.asarray(B, float), paint=paint,
                               rows=rows, thick=thick, g_tip=g_tip, weight=weight, main=False, zoff=zoff, ease=ease))

    def paired(self, name, root, A, B, paint, sweep=60.0, droop=20.0, hint='y', rows=1, thick=0.0, g_tip=1.0,
               weight=1.0, root3=None, sink=0.0, curl=0.0, under=None, ease=1.0, fine=None, corners=None):
        """Mirrored pair of fins. root = (x, y) on the body side view (surface point is looked up), or root3 = (x, y, z).
        A/B are (c, s) points: c along the base chord, s out along the span. sweep: degrees back from straight out,
        droop: degrees down from horizontal. hint: 'y' base runs vertically, 'x' base runs along the body."""
        A, B = densify(A, B, 1 if FAR else self.fine if fine is None else fine, corners=corners)
        rows = 1 if FAR else rows
        part = dict(kind='paired', name=name, ease=ease, root=root, root3=root3, A=np.asarray(A, float),
                    B=np.asarray(B, float), paint=paint, sweep=sweep, droop=droop, hint=hint, rows=rows,
                    thick=thick, g_tip=g_tip, weight=weight, main=False, sink=sink, curl=curl, under_part=None)
        self.parts.append(part)
        if under is not None:
            # separate texture tile for the underside of a horizontal fin (pale belly side of shark pectorals)
            up = dict(kind='tileonly', name=name + '_under', A=part['A'], B=part['B'], paint=under, weight=weight,
                      main=False)
            self.parts.append(up)
            part['under_part'] = up

    def eye(self, pos, r, paint, k=10, bulge=0.45, center=True, weight=0.6, pos3=None, normal=None, b=1.0, name='eye',
            sink=0.12, tilt=0.0):
        k = 5 if FAR else k
        self.parts.append(dict(kind='eye', name=name, pos=pos, r=r, paint=paint, k=k, bulge=bulge, center=center,
                               weight=weight, main=False, pos3=pos3, normal=normal, b=b, sink=sink))

    def teeth(self, rows, paint, weight=0.35):
        """rows: list of (points, tips): each tooth is a flat blade between two neighbouring base points and its tip, all in
        fish space on the +z side; mirrored to the other side."""
        self.parts.append(dict(kind='teeth', name='teeth', rows=rows, paint=paint, weight=weight, main=False))

    def _build_teeth(self, p):
        tile = p['tile']
        for sg in (1.0, -1.0):
            for a, b, t in p['rows']:
                q = [self.mb.vert((v[0], v[1], v[2] * sg), self._col(v[0])) for v in (a, b, t)]
                self.mb.face(q, [tile.uv(0.1, 0.05), tile.uv(0.9, 0.05), tile.uv(0.5, 0.95)])

    def wing(self, name, spec, paint_top, paint_bot, ns=10, nc=8, weight=1.0):
        self.parts.append(dict(kind='wing', name=name, spec=spec, paint=paint_top, paint_bot=paint_bot, ns=ns, nc=nc,
                               main=True, weight=weight))

    def dots(self, name, pts, r, paint, b=0.5, weight=0.3):
        """Small raised diamonds on the body surface at side-view points (photophores)."""
        self.parts.append(dict(kind='dots', name=name, pts=pts, r=r, paint=paint, b=b, weight=weight, main=False))

    # -- layout ---------------------------------------------------------------------------------------
    def layout(self):
        """Main tiles (body, wing halves) fill the top of the cell (or its left part when side_frac is set); every
        other part gets a tile in the remaining strip (or block of `fin_rows` rows), shared by equal names."""
        cx, cy, cw, ch = self.cell
        mains = [p for p in self.parts if p['main']]
        others = [p for p in self.parts if not p['main']]
        side = getattr(self, 'side_frac', None)
        if side:
            mw, mh = int(round(cw * side)), ch
        else:
            mw, mh = cw, (int(round(ch * self.main_frac)) if others else ch)
        tot = sum(p['weight'] * (2 if p['kind'] == 'wing' else 1) for p in mains)
        x = cx
        for p in mains:
            w = mw * p['weight'] / tot
            p['tile'] = Tile(x, cy, w, mh, self.S)
            x += w
            if p['kind'] == 'wing':
                p['tile2'] = Tile(x, cy, w, mh, self.S)
                x += w
        seen = {}
        uniq = []
        for p in others:
            if p['name'] not in seen:
                seen[p['name']] = p
                uniq.append(p)
        if side:
            R = getattr(self, 'fin_rows', 2)
            per = int(math.ceil(len(uniq) / R))
            rows = [uniq[i:i + per] for i in range(0, len(uniq), per)]
            bx, bw, rh = cx + mw, cw - mw, ch / max(len(rows), 1)
            for r, row in enumerate(rows):
                tot = sum(p['weight'] for p in row) or 1
                x = bx
                for p in row:
                    w = bw * p['weight'] / tot
                    p['tile'] = Tile(x, cy + r * rh, w, rh, self.S)
                    x += w
        else:
            tot = sum(p['weight'] for p in uniq) or 1
            x = cx
            for p in uniq:
                w = cw * p['weight'] / tot
                p['tile'] = Tile(x, cy + mh, w, ch - mh, self.S)
                x += w
        for p in others:
            p['tile'] = seen[p['name']]['tile']

    # -- geometry -------------------------------------------------------------------------------------
    def build(self):
        self.layout()
        for p in self.parts:
            getattr(self, '_build_' + p['kind'])(p)
        return self

    def _col(self, x, g=0.0, b=0.0):
        return (self.wave(x), g, b)

    def _build_body(self, p):
        body, mb, tile = p['body'], self.mb, p['tile']
        x0, xe = body.x0, body.x_end
        if p['xs'] is not None:
            xs = list(p['xs'])
        else:
            u = np.linspace(0, 1, p['rings'] - 1)
            xs = [x0] + list(x0 + p['x1'] + (xe - x0 - p['x1']) * u ** p['pw'])
        half = p['around'] // 2
        around = half * 2
        ths = np.linspace(0, PI, half + 1)
        thK, arcK, _ = body.arc(np.array(xs))
        full = not p.get('mirror', True)

        def vmap(k, vh):
            if not full:
                return vh
            return 0.5 * vh if k <= half else 1.0 - 0.5 * vh
        vwrap = 1.0 if full else 0.0
        rings = []
        for i, x in enumerate(xs):
            xx, y, lat = body.section(x, ths)
            vv = np.interp(ths, thK, arcK[:, i])
            u = float(body.u_of(x))
            if (y.max() - y.min()) < 1e-6 and lat.max() < 1e-6:
                vid = mb.vert((float(xx[0]), float(y[0]), 0.0), self._col(x, p['g']))
                rings.append(dict(point=True, ids=[vid] * around, v=[vmap(k, k / half if k <= half else (around - k) / half) for k in range(around)], u=u))
                continue
            ids = [None] * around
            vs = [0.0] * around
            for k in range(half + 1):
                zz = 0.0 if k in (0, half) else float(lat[k])
                ids[k] = mb.vert((float(xx[k]), float(y[k]), zz), self._col(float(xx[k]), p['g']))
                vs[k] = vmap(k, float(vv[k]))
            for k in range(1, half):
                ids[around - k] = mb.vert((float(xx[k]), float(y[k]), -float(lat[k])), self._col(float(xx[k]), p['g']))
                vs[around - k] = vmap(around - k, float(vv[k]))
            rings.append(dict(point=False, ids=ids, v=vs, u=u))
        for i in range(len(rings) - 1):
            r0, r1 = rings[i], rings[i + 1]
            for k in range(around):
                k1 = (k + 1) % around
                # v at the wrap: index `around` is the dorsal midline again (v = 0)
                v0a, v0b = r0['v'][k], (r0['v'][k1] if k1 else vwrap)
                v1a, v1b = r1['v'][k], (r1['v'][k1] if k1 else vwrap)
                if r0['point']:
                    v0a = v0b = 0.5 * (v1a + v1b)
                if r1['point']:
                    v1a = v1b = 0.5 * (v0a + v0b)
                mb.face([r0['ids'][k], r0['ids'][k1], r1['ids'][k1], r1['ids'][k]],
                        [tile.uv(r0['u'], v0a), tile.uv(r0['u'], v0b), tile.uv(r1['u'], v1b), tile.uv(r1['u'], v1a)])
        for end, uu in (((rings[-1], 1.0), (rings[0], 0.0)) if p['cap'] else ()):
            if not end['point']:
                # a shallow dome over the open end: every sector keeps its own part of the skin (a flat fan would smear it)
                ids = end['ids']
                P = np.array([mb.v[q] for q in ids])
                mid, r = P.mean(axis=0), float(np.ptp(P[:, 1]) + np.ptp(P[:, 2])) * 0.25
                mid[0] += (-0.32 if uu == 0.0 else 0.10) * r
                hub = mb.vert(mid, self._col(float(mid[0]), p['g']))
                for k in range(around):
                    k1 = (k + 1) % around
                    va, vb = end['v'][k], (end['v'][k1] if k1 else vwrap)
                    mb.face([hub, ids[k], ids[k1]], [tile.uv(uu, 0.5 * (va + vb)), tile.uv(uu, va), tile.uv(uu, vb)])
        p['xs_used'] = xs

    def _strip(self, p, frame, mirror=False):
        """Quad strip between polylines A (base) and B (edge), optional lens thickness along the frame normal."""
        mb, tile = self.mb, p['tile']
        A, B = p['A'], p['B']
        n, rows, thick, g_tip = len(A), p['rows'], p['thick'], p['g_tip']
        ease = p.get('ease', 1.0)
        sides = (1.0, -1.0) if thick > 0 else (0.0,)
        grids = []
        for sd in sides:
            ids = [[None] * n for _ in range(rows + 1)]
            for i in range(rows + 1):
                t = (i / rows) ** ease
                for j in range(n):
                    u = j / (n - 1)
                    q = A[j] * (1 - t) + B[j] * t
                    th = thick * ((1 - t) ** 0.75 + self.root * math.exp(-t / 0.07)) * (4 * (u ** 0.8) * (1 - u ** 0.8)) ** 0.8 if thick > 0 else 0.0
                    edge = thick > 0 and (th < 1e-7)
                    if edge and sd < 0:
                        ids[i][j] = grids[0][i][j]
                        continue
                    pos = frame(q, sd * th)
                    if mirror:
                        pos = (pos[0], pos[1], -pos[2])
                    ids[i][j] = mb.vert(pos, self._col(pos[0], g_tip * t))
            grids.append(ids)
        for gi, ids in enumerate(grids):
            if gi == 0 and thick > 0 and p.get('under_part'):
                tile = p['under_part']['tile']       # +normal side of a horizontal paired fin faces down
            else:
                tile = p['tile']
            for i in range(rows):
                for j in range(n - 1):
                    mb.face([ids[i][j], ids[i][j + 1], ids[i + 1][j + 1], ids[i + 1][j]],
                            [tile.uv(j / (n - 1), i / rows), tile.uv((j + 1) / (n - 1), i / rows),
                             tile.uv((j + 1) / (n - 1), (i + 1) / rows), tile.uv(j / (n - 1), (i + 1) / rows)])

    def _build_tileonly(self, p):
        pass

    def _build_median(self, p):
        zo = p.get('zoff', 0.0)
        self._strip(p, lambda q, th: (q[0], q[1], th + zo))

    def _build_paired(self, p):
        if p['root3'] is not None:
            root = np.array(p['root3'], float)
        else:
            root, nrm = self.body_ref.surf(p['root'][0], p['root'][1])
            root = root - nrm * p['sink']
        sw, dr = math.radians(p['sweep']), math.radians(p['droop'])
        es = np.array([math.sin(sw), -math.sin(dr) * math.cos(sw), math.cos(dr) * math.cos(sw)])
        hint = {'x': np.array([1.0, 0, 0]), 'y': np.array([0, -1.0, 0]), 'z': np.array([0, 0, 1.0])}[p['hint']] \
            if isinstance(p['hint'], str) else np.array(p['hint'], float)
        ec = hint - es * float(np.dot(hint, es))
        ec = ec / np.linalg.norm(ec)
        en = np.cross(ec, es)
        curl = p['curl']
        smax = max(float(np.max(p['B'][:, 1])), 1e-9)

        def frame(q, th):
            # curl bends the fin out of its plane toward the tip
            off = curl * (q[1] / smax) ** 2 * smax
            return tuple(root + ec * q[0] + es * q[1] + en * (th + off))
        self._strip(p, frame, mirror=False)
        self._strip(p, frame, mirror=True)

    def _disc(self, p, c, n, r, col):
        mb, tile = self.mb, p['tile']
        n = n / np.linalg.norm(n)
        # tile u runs toward the tail, tile v runs downward (image bottom = belly side) on both flanks
        a = np.array([1.0, 0, 0]) - n * n[0]
        if np.linalg.norm(a) < 1e-3:
            a = np.array([0, 0, 1.0]) - n * n[2]
        a = a / np.linalg.norm(a)
        if abs(n[1]) < 0.9:
            b = np.array([0, -1.0, 0]) + n * n[1]
            b = b - a * float(np.dot(a, b))
            b = b / np.linalg.norm(b)
        else:
            b = np.cross(n, a)
        k = p['k']
        ring = []
        for i in range(k):
            ang = 2 * PI * (i + 0.5) / k
            pos = c + (a * math.cos(ang) + b * math.sin(ang)) * r - n * r * p.get('sink', 0.12)
            ring.append(mb.vert(pos, col(pos[0])))
        uvr = [tile.uv(0.5 + 0.5 * math.cos(2 * PI * (i + 0.5) / k), 0.5 + 0.5 * math.sin(2 * PI * (i + 0.5) / k)) for i in range(k)]
        if p.get('center', True):
            ctr = mb.vert(c + n * r * p['bulge'], col(c[0]))
            for i in range(k):
                j = (i + 1) % k
                mb.face([ctr, ring[i], ring[j]], [tile.uv(0.5, 0.5), uvr[i], uvr[j]])
        else:
            mb.face(ring, uvr)

    def _build_eye(self, p):
        if p['pos3'] is not None:
            c, n = np.array(p['pos3'], float), np.array(p['normal'], float)
        else:
            c, n = self.body_ref.surf(p['pos'][0], p['pos'][1])
        b = p['b']
        col = lambda x: self._col(x, 0.0, b)
        self._disc(p, c, n, p['r'], col)
        self._disc(p, c * np.array([1, 1, -1.0]), n * np.array([1, 1, -1.0]), p['r'], col)

    def _build_dots(self, p):
        q = dict(p, k=6, bulge=0.45, center=True, sink=0.05)
        col = lambda x: self._col(x, 0.0, p['b'])
        for (x, y) in p['pts']:
            c, n = self.body_ref.surf(x, y)
            self._disc(q, c, n, p['r'], col)
            self._disc(q, c * np.array([1, 1, -1.0]), n * np.array([1, 1, -1.0]), p['r'], col)

    def _build_wing(self, p):
        """Ray disc. spec: lead/trail keys z(l) for l in [0, half], thickness callables, see rays in species files."""
        sp, mb = p['spec'], self.mb
        half = sp['half']
        lead, trail = pchip(sp['lead']), pchip(sp['trail'])
        ns, nc = p['ns'], p['nc']
        ls = half * (np.linspace(0, 1, ns + 1) ** sp.get('span_pw', 0.85))
        ts = np.linspace(0, 1, nc + 1)
        ts = 0.5 - 0.5 * np.cos(ts * PI) * 0.6 + (ts - 0.5) * 0.4   # a little denser at both edges
        ts = (ts - ts[0]) / (ts[-1] - ts[0])
        lift = sp.get('lift', lambda l: 0.0)

        def point(l, t, side):
            z0, z1 = float(lead(l)), float(trail(l))
            zz = z0 + (z1 - z0) * t
            yt, yb = sp['thick'](l, t, zz)
            y = (yt if side > 0 else -yb) + lift(l)
            return zz, y
        tiles = {1: p['tile'], -1: p['tile2']}
        ids = {}
        for sgn in (1, -1):               # left / right half
            for side in (1, -1):          # top / bottom
                for i, l in enumerate(ls):
                    for j, t in enumerate(ts):
                        tip = (i == ns)
                        rim = (j == 0 or j == nc or tip)
                        key = ('c' if i == 0 else sgn, 'r' if rim else side, i, 0 if tip else j)
                        if key in ids:
                            continue
                        zz, y = point(l, t, side)
                        if rim:
                            zt, y1 = point(l, t, 1)
                            _, y2 = point(l, t, -1)
                            y = 0.5 * (y1 + y2)
                        l0 = sp.get('r_l0', 0.0)
                        r = min(max((l - l0) / (half - l0), 0.0), 1.0) ** sp.get('r_pw', 1.0)
                        ids[key] = mb.vert((zz, y, sgn * l), (r, 0.0, 0.0))

        def vid(sgn, side, i, j):
            tip = (i == ns)
            rim = (j == 0 or j == nc or tip)
            return ids[('c' if i == 0 else sgn, 'r' if rim else side, i, 0 if tip else j)]
        for sgn in (1, -1):
            for side in (1, -1):
                tile = tiles[side]
                for i in range(ns):
                    for j in range(nc):
                        mb.face([vid(sgn, side, i, j), vid(sgn, side, i, j + 1), vid(sgn, side, i + 1, j + 1), vid(sgn, side, i + 1, j)],
                                [tile.uv(i / ns, ts[j]), tile.uv(i / ns, ts[j + 1]), tile.uv((i + 1) / ns, ts[j + 1]), tile.uv((i + 1) / ns, ts[j])])
        p['ls'], p['ts'] = ls, ts

    # -- output ---------------------------------------------------------------------------------------
    def arrays(self):
        """Blender-space vertex array (meters), colours, faces, per-corner UVs."""
        P = np.array(self.mb.v, dtype=float)
        if self.post is not None:
            P = self.post(P)
        if self.ycenter is None:
            b = self.body_ref
            xs = np.linspace(b.x0, b.x_end, 60)
            k = int(np.argmax(b.top(xs) - b.bot(xs)))
            self.ycenter = float(0.5 * (b.top(xs[k]) + b.bot(xs[k])))
        out = np.empty_like(P)
        out[:, 0] = P[:, 2] * self.L
        out[:, 1] = (P[:, 0] - self.zcenter) * self.L
        out[:, 2] = (P[:, 1] - self.ycenter) * self.L
        return out, np.array(self.mb.c, dtype=float), self.mb.f, self.mb.uv
