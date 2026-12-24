"""Core of the reef kit: atlas regions painted with numpy, parametric mesh parts, Blender objects.

Conventions:
  - Geometry is authored in Blender space (Z up, meters, animals face -Y). The glTF exporter turns that into +Y up, facing +Z.
  - Image arrays are stored bottom-up (row 0 is v = 0), like UV space.
  - Colors are sRGB display values 0..1 and go to the base color PNG unchanged.
  - Vertex color (linear, RGBA): R sway, G pulse, B glow mask, A thickness (1 = opaque, the default).
"""
import math
import os
import struct
import zlib

import numpy as np

from .noise import F

try:
    import bpy
except ImportError:  # numeric parts can be imported outside Blender
    bpy = None

TAU = 2.0 * math.pi


# --------------------------------------------------------------------------- images

def write_png(path, arr):
    """arr: (H, W, C) float 0..1 or uint8, row 0 = bottom. Writes an 8-bit PNG."""
    a = np.asarray(arr)
    if a.dtype != np.uint8:
        a = (np.clip(a, 0, 1) * 255.0 + 0.5).astype(np.uint8)
    if a.ndim == 2:
        a = a[..., None]
    a = a[::-1]
    h, w, c = a.shape
    ct = {1: 0, 3: 2, 4: 6}[c]
    raw = np.concatenate([np.zeros((h, 1), np.uint8), a.reshape(h, w * c)], axis=1).tobytes()

    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)

    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n")
        f.write(chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, ct, 0, 0, 0)))
        f.write(chunk(b"IDAT", zlib.compress(raw, 6)))
        f.write(chunk(b"IEND", b""))


def height_to_normal(hm, size, wrap_u=False, wrap_v=False, max_slope=4.0):
    """OpenGL (+Y) tangent normal map 0..1 from a height map in meters. size = (meters along u, along v)."""
    H, W = hm.shape
    if wrap_u:
        hx = (np.roll(hm, -1, axis=1) - np.roll(hm, 1, axis=1)) * 0.5
    else:
        hx = np.gradient(hm, axis=1)
    if wrap_v:
        hy = (np.roll(hm, -1, axis=0) - np.roll(hm, 1, axis=0)) * 0.5
    else:
        hy = np.gradient(hm, axis=0)
    nx = np.clip(-hx / (size[0] / W), -max_slope, max_slope)
    ny = np.clip(-hy / (size[1] / H), -max_slope, max_slope)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + 1.0)
    return (np.stack([nx * inv, ny * inv, inv], axis=-1) * 0.5 + 0.5).astype(F)


class Ctx:
    """What a painter gets: U, V in 0..1 (pixel centers), X, Y in meters, pixel size."""

    def __init__(self, region, w, h):
        self.region = region
        self.w, self.h = w, h
        u = (np.arange(w, dtype=F) + 0.5) / w
        v = (np.arange(h, dtype=F) + 0.5) / h
        self.U, self.V = np.meshgrid(u, v)
        self.X = self.U * F(region.size[0])
        self.Y = self.V * F(region.size[1])
        self.px = region.size[0] / w  # meters per pixel along u


class Region:
    """A rectangle of atlas texels painted by paint(ctx) -> dict with any of
    color (H,W,3), alpha, height (meters), rough, ao, metal. size: physical (meters along u, along v)."""

    def __init__(self, name, w, h, paint, size=(0.1, 0.1), wrap_u=False, wrap_v=False, ss=1):
        self.name = name
        self.w0, self.h0 = int(w), int(h)
        self.w, self.h = int(w), int(h)
        self.paint = paint
        self.size = size
        self.wrap_u, self.wrap_v = wrap_u, wrap_v
        self.ss = ss
        self.x = self.y = 0
        self.atlas_size = 1
        self.maps = None

    def render(self):
        ss = self.ss
        w, h = self.w * ss, self.h * ss
        out = self.paint(Ctx(self, w, h))
        m = {}
        color = np.asarray(out.get("color", (0.5, 0.5, 0.5)), dtype=F)
        m["color"] = np.clip(np.broadcast_to(color, (h, w, 3)), 0, 1)
        for key, default in (("alpha", 1.0), ("rough", 0.7), ("ao", 1.0), ("metal", 0.0)):
            m[key] = np.clip(np.broadcast_to(np.asarray(out.get(key, default), dtype=F), (h, w)), 0, 1)
        height = np.broadcast_to(np.asarray(out.get("height", 0.0), dtype=F), (h, w))
        m["normal"] = height_to_normal(height, self.size, self.wrap_u, self.wrap_v)
        if ss > 1:
            for k in list(m.keys()):
                a = m[k]
                m[k] = a.reshape(h // ss, ss, w // ss, ss, *a.shape[2:]).mean(axis=(1, 3))
            n = m["normal"] * 2 - 1
            n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6)
            m["normal"] = n * 0.5 + 0.5
        self.maps = m
        return m

    def uv(self, u, v, rect=None):
        """Region parameters (0..1) to atlas UV. rect = (u0, v0, u1, v1) sub-rectangle of the region."""
        u = np.asarray(u, dtype=np.float64)
        v = np.asarray(v, dtype=np.float64)
        if rect is not None:
            u = rect[0] + (rect[2] - rect[0]) * u
            v = rect[1] + (rect[3] - rect[1]) * v
        s = float(self.atlas_size)
        return (self.x + u * self.w) / s, (self.y + v * self.h) / s


class Atlas:
    def __init__(self, name, size, pad=4, alpha=False, bg=(0.5, 0.5, 0.5), max_scale=1.0):
        self.name = name
        self.size = size
        self.pad = pad
        self.alpha = alpha
        self.bg = bg
        self.max_scale = max_scale
        self.regions = []
        self._by = {}
        self.paths = None

    def add(self, name, w, h, paint, **kw):
        if name in self._by:
            raise ValueError("duplicate region " + name)
        r = Region(name, w, h, paint, **kw)
        self.regions.append(r)
        self._by[name] = r
        return r

    def __getitem__(self, name):
        return self._by[name]

    def _try(self, scale):
        S, pad = self.size, self.pad
        order = sorted(self.regions, key=lambda r: (-r.h0, -r.w0))
        x = y = shelf = 0
        placed = []
        for r in order:
            w = max(8, int(round(r.w0 * scale)))
            h = max(8, int(round(r.h0 * scale)))
            bw, bh = w + 2 * pad, h + 2 * pad
            if bw > S:
                return None
            if x + bw > S:
                x = 0
                y += shelf
                shelf = 0
            if y + bh > S:
                return None
            placed.append((r, x + pad, y + pad, w, h))
            x += bw
            shelf = max(shelf, bh)
        return placed

    def pack(self):
        scale = self.max_scale
        while True:
            placed = self._try(scale)
            if placed is not None:
                break
            scale *= 0.97
            if scale < 0.15:
                raise RuntimeError("atlas %s cannot be packed" % self.name)
        for r, x, y, w, h in placed:
            r.x, r.y, r.w, r.h = x, y, w, h
            r.atlas_size = self.size
        used = sum(r.w * r.h for r in self.regions) / float(self.size ** 2)
        print("[atlas %s] %d regions, scale %.2f, fill %.0f%%" % (self.name, len(self.regions), scale, used * 100))
        return scale

    def paint(self):
        import time
        S, pad = self.size, self.pad
        color = np.empty((S, S, 4), dtype=F)
        color[..., :3] = np.asarray(self.bg, dtype=F)
        color[..., 3] = 0.0 if self.alpha else 1.0
        normal = np.empty((S, S, 3), dtype=F)
        normal[...] = (0.5, 0.5, 1.0)
        orm = np.empty((S, S, 3), dtype=F)
        orm[...] = (1.0, 0.7, 0.0)
        for r in self.regions:
            t0 = time.time()
            m = r.render()

            def padded(a, wrap_ok=True):
                tail = ((0, 0),) if a.ndim == 3 else ()
                a = np.pad(a, ((0, 0), (pad, pad)) + tail, mode="wrap" if r.wrap_u else "edge")
                return np.pad(a, ((pad, pad), (0, 0)) + tail, mode="wrap" if r.wrap_v else "edge")

            ys, xs = slice(r.y - pad, r.y + r.h + pad), slice(r.x - pad, r.x + r.w + pad)
            color[ys, xs, :3] = padded(m["color"])
            color[ys, xs, 3] = padded(m["alpha"])
            normal[ys, xs] = padded(m["normal"])
            orm[ys, xs, 0] = padded(m["ao"])
            orm[ys, xs, 1] = padded(m["rough"])
            orm[ys, xs, 2] = padded(m["metal"])
            dt = time.time() - t0
            if dt > 3.0:
                print("   region %s %dx%d painted in %.1fs" % (r.name, r.w, r.h, dt))
        self.color, self.normal, self.orm = color, normal, orm

    def save(self, folder):
        os.makedirs(folder, exist_ok=True)
        self.paths = {k: os.path.join(folder, "reef_%s_%s.png" % (self.name, k)) for k in ("color", "normal", "orm")}
        write_png(self.paths["color"], self.color if self.alpha else self.color[..., :3])
        write_png(self.paths["normal"], self.normal)
        write_png(self.paths["orm"], self.orm)
        return self.paths


# --------------------------------------------------------------------------- parts

def rgba(r=0.0, g=0.0, b=0.0, a=1.0):
    return np.array([r, g, b, a], dtype=np.float64)


def _unit(v, axis=-1):
    return v / np.maximum(np.linalg.norm(v, axis=axis, keepdims=True), 1e-20)


class Part:
    """Triangles: v (N,3), n (N,3), uv (N,2) atlas space, t (M,3), c (N,4) vertex color."""

    def __init__(self, v, t, uv=None, c=None, n=None):
        self.v = np.asarray(v, dtype=np.float64).reshape(-1, 3)
        self.t = np.asarray(t, dtype=np.int64).reshape(-1, 3)
        N = len(self.v)
        self.uv = np.zeros((N, 2)) if uv is None else np.asarray(uv, dtype=np.float64).reshape(-1, 2)
        if c is None:
            c = np.tile(rgba(), (N, 1))
        c = np.asarray(c, dtype=np.float64)
        if c.ndim == 1:
            c = np.tile(c, (N, 1))
        self.c = c.reshape(-1, 4).copy()
        self.n = None if n is None else np.asarray(n, dtype=np.float64).reshape(-1, 3)
        if self.n is None:
            self.calc_normals()

    @property
    def ntris(self):
        return len(self.t)

    def copy(self):
        return Part(self.v.copy(), self.t.copy(), self.uv.copy(), self.c.copy(), self.n.copy())

    def calc_normals(self, weld=True):
        v, t = self.v, self.t
        fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
        if weld and len(v):
            key = np.round(v / 2e-6).astype(np.int64)
            _, inv = np.unique(key, axis=0, return_inverse=True)
            inv = inv.reshape(-1)
            acc = np.zeros((inv.max() + 1, 3))
            for k in range(3):
                np.add.at(acc, inv[t[:, k]], fn)
            n = acc[inv]
        else:
            n = np.zeros_like(v)
            for k in range(3):
                np.add.at(n, t[:, k], fn)
        ln = np.linalg.norm(n, axis=1, keepdims=True)
        n = np.where(ln > 1e-20, n / np.maximum(ln, 1e-20), np.array([0.0, 0.0, 1.0]))
        self.n = n
        return self

    def xf(self, M=None, t=None, s=None):
        """New part: scaled by s, then matrix M (3x3), then translated by t."""
        v, n, tris = self.v, self.n, self.t
        if s is not None:
            sv = np.broadcast_to(np.asarray(s, dtype=np.float64), (3,))
            M2 = np.diag(sv)
            M = M2 if M is None else np.asarray(M) @ M2
        if M is not None:
            M = np.asarray(M, dtype=np.float64)
            v = v @ M.T
            n = _unit(n @ np.linalg.inv(M))
            if np.linalg.det(M) < 0:
                tris = tris[:, ::-1]
        if t is not None:
            v = v + np.asarray(t, dtype=np.float64)
        return Part(v, tris, self.uv, self.c, n)

    def flipped(self):
        return Part(self.v, self.t[:, ::-1], self.uv, self.c, -self.n)

    def doubled(self):
        """Add a back face copy (for thin sheets in single sided materials)."""
        return merge([self, self.flipped()])

    def col(self, r=None, g=None, b=None, a=None):
        """Set vertex color channels (scalar or (N,) array). Returns self."""
        for k, val in enumerate((r, g, b, a)):
            if val is not None:
                self.c[:, k] = np.clip(val, 0, 1)
        return self

    def orient(self, center=None, outward=True):
        """Flip all triangles if the surface faces toward `center` (default: centroid)."""
        v, t = self.v, self.t
        if center is None:
            center = v.mean(axis=0)
        fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
        fc = v[t].mean(axis=1) - np.asarray(center)
        if ((fn * fc).sum() > 0) != outward:
            self.t = t[:, ::-1].copy()
            self.n = -self.n
        return self

    def bounds(self):
        return self.v.min(axis=0), self.v.max(axis=0)


def merge(parts):
    parts = [p for p in parts if p is not None and len(p.t)]
    vs, ns, us, ts, cs = [], [], [], [], []
    off = 0
    for p in parts:
        vs.append(p.v)
        ns.append(p.n)
        us.append(p.uv)
        ts.append(p.t + off)
        cs.append(p.c)
        off += len(p.v)
    return Part(np.concatenate(vs), np.concatenate(ts), np.concatenate(us), np.concatenate(cs), np.concatenate(ns))


def clean(part, area_eps=1e-16):
    """Drop degenerate triangles and unused vertices."""
    v, t = part.v, part.t
    a = np.linalg.norm(np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]), axis=1)
    ok = (a > area_eps) & (t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])
    t = t[ok]
    used = np.zeros(len(v), dtype=bool)
    used[t.ravel()] = True
    remap = np.cumsum(used) - 1
    return Part(v[used], remap[t], part.uv[used], part.c[used], part.n[used])


def _colgrid(col, nu, nv):
    if col is None:
        return np.tile(rgba(), (nu * nv, 1))
    c = np.asarray(col, dtype=np.float64)
    return np.broadcast_to(c, (nu, nv, 4)).reshape(-1, 4)


def surf(P, region=None, tu=None, tv=None, col=None, flip=False, rect=None, keep=None, weld=True):
    """Triangulated grid. P (nu, nv, 3). tu, tv: region parameters (nu, nv) or 1D; default 0..1 by index.
    col: (nu, nv, 4) or broadcastable. keep: (nu-1, nv-1) bool mask of quads."""
    P = np.asarray(P, dtype=np.float64)
    nu, nv = P.shape[:2]
    if tu is None:
        tu = np.linspace(0, 1, nu)
    if tv is None:
        tv = np.linspace(0, 1, nv)
    tu = np.asarray(tu, dtype=np.float64)
    tv = np.asarray(tv, dtype=np.float64)
    if tu.ndim == 1:
        tu = np.repeat(tu[:, None], nv, axis=1)
    if tv.ndim == 1:
        tv = np.repeat(tv[None, :], nu, axis=0)
    if region is not None:
        au, av = region.uv(tu, tv, rect)
    else:
        au, av = tu, tv
    idx = np.arange(nu * nv).reshape(nu, nv)
    a, b, c, d = idx[:-1, :-1], idx[1:, :-1], idx[1:, 1:], idx[:-1, 1:]
    if keep is not None:
        k = np.asarray(keep, dtype=bool)
        a, b, c, d = a[k], b[k], c[k], d[k]
    a, b, c, d = a.ravel(), b.ravel(), c.ravel(), d.ravel()
    if flip:
        tris = np.concatenate([np.stack([a, c, b], 1), np.stack([a, d, c], 1)])
    else:
        tris = np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, d], 1)])
    part = Part(P.reshape(-1, 3), tris, np.stack([au.ravel(), av.ravel()], 1), _colgrid(col, nu, nv), n=np.zeros((nu * nv, 3)))
    part = clean(part)
    part.calc_normals(weld)
    return part


def lathe(r, z, nth, region=None, rmod=None, zmod=None, col=None, th0=0.0, th1=TAU, rect=None, flip=False,
          tv=None, tu_rep=1.0, center=(0, 0), disc=None, reps=1):
    """Surface of revolution about Z. r, z: profile arrays (nv,). rmod(TH, T) multiplies the radius,
    zmod(TH, T) is added to z (T = 0..1 along the profile). col: (nv,4) per profile point, or (nu,nv,4), or callable(TH, T)."""
    if reps > 1:
        # the texture repeats `reps` times around: build one patch per repeat so UVs stay inside the region
        m = max(1, nth // reps)
        parts = [lathe(r, z, m, region, rmod, zmod, col, th0 + (th1 - th0) * k / reps, th0 + (th1 - th0) * (k + 1) / reps,
                       rect, flip, tv, tu_rep, center, disc, 1) for k in range(reps)]
        out = merge(parts)
        out.calc_normals()
        return out
    r = np.asarray(r, dtype=np.float64)
    z = np.asarray(z, dtype=np.float64)
    nv = len(r)
    th = np.linspace(th0, th1, nth + 1)
    seg = np.hypot(np.diff(r), np.diff(z))
    s = np.concatenate([[0], np.cumsum(seg)])
    T1 = s / max(s[-1], 1e-12)
    TH, T = np.meshgrid(th, T1, indexing="ij")
    R = np.repeat(r[None, :], nth + 1, axis=0)
    Z = np.repeat(z[None, :], nth + 1, axis=0)
    if rmod is not None:
        R = R * rmod(TH, T)
    if zmod is not None:
        Z = Z + zmod(TH, T)
    P = np.stack([center[0] + R * np.cos(TH), center[1] + R * np.sin(TH), Z], axis=-1)
    if callable(col):
        col = col(TH, T)
    elif col is not None:
        col = np.asarray(col, dtype=np.float64)
        if col.ndim == 2 and col.shape[0] == nv:
            col = np.repeat(col[None], nth + 1, axis=0)
    if disc is not None:
        # polar mapping: the profile start sits at the region center
        Td = T if tv is None else np.repeat(np.asarray(tv, dtype=np.float64)[None, :], nth + 1, axis=0)
        return surf(P, region, 0.5 + 0.5 * disc * Td * np.cos(TH), 0.5 + 0.5 * disc * Td * np.sin(TH), col, flip=flip, rect=rect)
    tu = (th - th0) / (th1 - th0) * tu_rep
    return surf(P, region, tu, T1 if tv is None else tv, col, flip=flip, rect=rect)


def frames(pts, up=None):
    """Parallel transport frames along a polyline: tangents T, normals N, binormals B (n,3)."""
    pts = np.asarray(pts, dtype=np.float64)
    n = len(pts)
    T = np.zeros_like(pts)
    T[1:-1] = pts[2:] - pts[:-2]
    T[0] = pts[1] - pts[0]
    T[-1] = pts[-1] - pts[-2]
    T = _unit(T)
    if up is None:
        up = np.array([0.0, 0.0, 1.0])
        if abs(T[0] @ up) > 0.9:
            up = np.array([1.0, 0.0, 0.0])
    up = np.asarray(up, dtype=np.float64)
    N = np.zeros_like(pts)
    n0 = up - T[0] * (up @ T[0])
    N[0] = n0 / max(np.linalg.norm(n0), 1e-12)
    for i in range(1, n):
        v = N[i - 1] - T[i] * (N[i - 1] @ T[i])
        ln = np.linalg.norm(v)
        N[i] = v / ln if ln > 1e-9 else N[i - 1]
    B = np.cross(T, N)
    return T, N, B


def arclen(pts):
    pts = np.asarray(pts, dtype=np.float64)
    seg = np.linalg.norm(pts[1:] - pts[:-1], axis=1)
    s = np.concatenate([[0], np.cumsum(seg)])
    return s / max(s[-1], 1e-12), s[-1]


def tube(pts, rad, sides=6, region=None, rect=None, col=None, up=None, squash=1.0, twist=0.0, caps=(True, True),
         tv=None, tu_rep=1.0, flip=False):
    """Swept tube. rad: scalar or (n,). squash: radius ratio along the binormal (flat sections).
    Region u runs around, v along. col: (n,4) along the path or a single RGBA. caps: close the ends with a point."""
    pts = np.asarray(pts, dtype=np.float64)
    n = len(pts)
    rad = np.broadcast_to(np.asarray(rad, dtype=np.float64), (n,))
    sq = np.broadcast_to(np.asarray(squash, dtype=np.float64), (n,))
    T, N, B = frames(pts, up)
    s, _ = arclen(pts)
    ang = np.linspace(0, TAU, sides + 1)
    A = ang[None, :] + (twist * s)[:, None]
    P = pts[:, None, :] + (N[:, None, :] * np.cos(A)[..., None] + B[:, None, :] * (np.sin(A) * sq[:, None])[..., None]) * rad[:, None, None]
    if col is not None:
        col = np.asarray(col, dtype=np.float64)
        if col.ndim == 1:
            col = np.tile(col, (n, 1))
        if col.ndim == 2:
            col = np.repeat(col[:, None, :], sides + 1, axis=1)
    tvv = s if tv is None else np.asarray(tv)
    # put "along" on the first grid axis so the winding faces outward for a right handed frame
    part = surf(P, region, tu=np.repeat((ang / TAU * tu_rep)[None, :], n, axis=0), tv=np.repeat(tvv[:, None], sides + 1, axis=1),
                col=col, rect=rect, flip=not flip)
    extra = []
    for end, on in ((0, caps[0]), (n - 1, caps[1])):
        if not on or rad[end] < 1e-9:
            continue
        ring = P[end, :sides]
        cu, cv = (0.5, tvv[end])
        if region is not None:
            ru, rv = region.uv(np.append(ang[:sides] / TAU * tu_rep, 0.5), np.full(sides + 1, tvv[end]), rect)
        else:
            ru, rv = np.append(ang[:sides] / TAU, cu), np.full(sides + 1, cv)
        tip = pts[end] + T[end] * rad[end] * (0.6 if end else -0.6)
        vv = np.concatenate([ring, tip[None]])
        j = np.arange(sides)
        k = (j + 1) % sides
        tr = np.stack([np.full(sides, sides), k, j], 1) if end == 0 else np.stack([np.full(sides, sides), j, k], 1)
        if flip:
            tr = tr[:, ::-1]
        cc = None if col is None else np.concatenate([col[end, :sides], col[end, :1]])
        extra.append(Part(vv, tr, np.stack([ru, rv], 1), cc))
    if extra:
        part = merge([part] + extra)
        part.calc_normals()
    return part


def ribbon(pts, width, normal=(0, 1, 0), region=None, rect=None, col=None, across=1, cup=0.0, twist=None,
           tv=None, double=False, edge_col=None, ruffle=None):
    """Card strip along a polyline. Region u across (0..1), v along. width: scalar or (n,).
    normal: face normal hint (3,) or (n,3). cup: lift of the edges along the normal (meters, scalar or (n,)).
    twist: (n,) radians about the tangent. col: (n,4) along. edge_col: optional (n,4) for the two edges."""
    pts = np.asarray(pts, dtype=np.float64)
    n = len(pts)
    wid = np.broadcast_to(np.asarray(width, dtype=np.float64), (n,))
    T = np.zeros_like(pts)
    T[1:-1] = pts[2:] - pts[:-2]
    T[0] = pts[1] - pts[0]
    T[-1] = pts[-1] - pts[-2]
    T = _unit(T)
    Nn = np.broadcast_to(np.asarray(normal, dtype=np.float64), pts.shape).copy()
    Nn -= T * (Nn * T).sum(axis=1, keepdims=True)
    bad = np.linalg.norm(Nn, axis=1) < 1e-6
    if bad.any():
        alt = np.cross(T[bad], np.array([0.0, 0.0, 1.0]))
        alt[np.linalg.norm(alt, axis=1) < 1e-6] = (1.0, 0.0, 0.0)
        Nn[bad] = alt
    Nn = _unit(Nn)
    S = np.cross(T, Nn)
    if twist is not None:
        tw = np.broadcast_to(np.asarray(twist, dtype=np.float64), (n,))
        c, s_ = np.cos(tw)[:, None], np.sin(tw)[:, None]
        S, Nn = S * c + Nn * s_, Nn * c - S * s_
    m = across + 1
    xs = np.linspace(-0.5, 0.5, m)
    cupv = np.broadcast_to(np.asarray(cup, dtype=np.float64), (n,))
    P = np.zeros((m, n, 3))
    s, _ = arclen(pts)
    for j, x in enumerate(xs):
        lift = cupv * (2 * x) ** 2
        if ruffle is not None:
            # ruffle = (amplitude m, waves along the length, phase): frilly edges
            lift = lift + ruffle[0] * np.sin(TAU * ruffle[1] * s + ruffle[2] + x * 3.0) * abs(2 * x) * np.minimum(1.0, wid / max(wid.max(), 1e-9) * 1.5)
        P[j] = pts + S * (x * wid)[:, None] + Nn * lift[:, None]
    cg = None
    if col is not None:
        col = np.asarray(col, dtype=np.float64)
        cg = np.broadcast_to(col if col.ndim == 1 else col[None, :, :], (m, n, 4)).copy()
        if edge_col is not None:
            ec = np.asarray(edge_col, dtype=np.float64)
            w = np.abs(xs * 2)[:, None, None]
            cg = cg * (1 - w) + np.broadcast_to(ec if ec.ndim == 1 else ec[None], (m, n, 4)) * w
    part = surf(P, region, tu=np.linspace(0, 1, m), tv=s if tv is None else tv, col=cg, rect=rect)
    return part.doubled() if double else part


def card(center, right, up, region=None, rect=None, col=None, double=False, cols4=None):
    """One quad. right/up are half-extent vectors. cols4: colors for (bottom-left, bottom-right, top-right, top-left)."""
    c = np.asarray(center, dtype=np.float64)
    r = np.asarray(right, dtype=np.float64)
    u = np.asarray(up, dtype=np.float64)
    P = np.array([[c - r - u, c - r + u], [c + r - u, c + r + u]])
    cg = None
    if cols4 is not None:
        k = np.asarray(cols4, dtype=np.float64)
        cg = np.array([[k[0], k[3]], [k[1], k[2]]])
    elif col is not None:
        cg = np.asarray(col, dtype=np.float64)
    part = surf(P, region, col=cg, rect=rect)
    return part.doubled() if double else part


def ellipsoid(center, radii, nu=10, nv=6, region=None, rect=None, col=None, disp=None, v0=0.0, v1=1.0):
    """UV sphere scaled to radii. Region u around, v from the bottom pole (0) to the top (1).
    disp(TH, PHI) multiplies the radius. v0..v1 limit the latitude range (0 = bottom, 1 = top)."""
    th = np.linspace(0, TAU, nu + 1)
    ph = np.linspace(-math.pi / 2 + math.pi * v0, -math.pi / 2 + math.pi * v1, nv + 1)
    TH, PH = np.meshgrid(th, ph, indexing="ij")
    k = 1.0 if disp is None else disp(TH, PH)
    rr = np.broadcast_to(np.asarray(radii, dtype=np.float64), (3,))
    P = np.stack([np.cos(PH) * np.cos(TH) * rr[0] * k, np.cos(PH) * np.sin(TH) * rr[1] * k, np.sin(PH) * rr[2] * k], axis=-1)
    P = P + np.asarray(center, dtype=np.float64)
    if callable(col):
        col = col(TH, PH)
    return surf(P, region, col=col, rect=rect)


def loft(centers, rx, rz_up, rz_dn=None, sides=8, region=None, rect=None, col=None, expo=1.0, up=(0, 0, 1),
         tv=None, tu_rep=1.0, a0=0.0):
    """Body lofted along a path of centers (n,3). Cross-section: half-width rx along the side axis (tangent x up),
    half-heights rz_up above and rz_dn below. Angle 0 is the +side, a quarter turn is the top. Region u around, v along.
    Radii going to zero close the ends. col: (n,4) along, (n,sides+1,4) or callable(A, S)."""
    c = np.asarray(centers, dtype=np.float64)
    n = len(c)
    rx = np.broadcast_to(np.asarray(rx, dtype=np.float64), (n,))
    ru = np.broadcast_to(np.asarray(rz_up, dtype=np.float64), (n,))
    rd = ru if rz_dn is None else np.broadcast_to(np.asarray(rz_dn, dtype=np.float64), (n,))
    T = np.zeros_like(c)
    T[1:-1] = c[2:] - c[:-2]
    T[0] = c[1] - c[0]
    T[-1] = c[-1] - c[-2]
    T = _unit(T)
    upv = np.broadcast_to(np.asarray(up, dtype=np.float64), c.shape)
    S = _unit(np.cross(T, upv))
    U = np.cross(S, T)
    ang = np.linspace(0, TAU, sides + 1) + a0
    ca, sa = np.cos(ang), np.sin(ang)
    ca = np.sign(ca) * np.abs(ca) ** expo
    sa = np.sign(sa) * np.abs(sa) ** expo
    rz = np.where(sa[None, :] >= 0, ru[:, None], rd[:, None])
    P = c[:, None, :] + S[:, None, :] * (rx[:, None] * ca[None, :])[..., None] + U[:, None, :] * (rz * sa[None, :])[..., None]
    s, _ = arclen(c)
    A = np.repeat(ang[None, :], n, 0)
    Sg = np.repeat(s[:, None], sides + 1, 1)
    if callable(col):
        col = col(A, Sg)
    elif col is not None:
        col = np.asarray(col, dtype=np.float64)
        if col.ndim == 2:
            col = np.repeat(col[:, None, :], sides + 1, axis=1)
    tvv = s if tv is None else np.asarray(tv, dtype=np.float64)
    return surf(P, region, tu=np.repeat((np.linspace(0, 1, sides + 1) * tu_rep)[None, :], n, 0),
                tv=np.repeat(tvv[:, None], sides + 1, 1), col=col, rect=rect)


def rot_x(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]], dtype=np.float64)


def rot_y(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]], dtype=np.float64)


def rot_z(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]], dtype=np.float64)


def rot_axis(axis, a):
    axis = _unit(np.asarray(axis, dtype=np.float64))
    x, y, z = axis
    c, s = math.cos(a), math.sin(a)
    C = 1 - c
    return np.array([[c + x * x * C, x * y * C - z * s, x * z * C + y * s],
                     [y * x * C + z * s, c + y * y * C, y * z * C - x * s],
                     [z * x * C - y * s, z * y * C + x * s, c + z * z * C]])


def basis_from(z_axis, x_hint=(1, 0, 0)):
    """3x3 matrix whose columns are an orthonormal basis with the third column along z_axis."""
    z = _unit(np.asarray(z_axis, dtype=np.float64))
    x = np.asarray(x_hint, dtype=np.float64)
    x = x - z * (x @ z)
    if np.linalg.norm(x) < 1e-6:
        x = np.array([0.0, 1.0, 0.0]) - z * z[1]
    x = _unit(x)
    y = np.cross(z, x)
    return np.stack([x, y, z], axis=1)


def spline(points, n, closed=False):
    """Catmull-Rom through points, resampled to n points evenly in parameter."""
    p = np.asarray(points, dtype=np.float64)
    m = len(p)
    if closed:
        ext = np.concatenate([p[-1:], p, p[:2]])
        segs = m
    else:
        ext = np.concatenate([2 * p[:1] - p[1:2], p, 2 * p[-1:] - p[-2:-1]])
        segs = m - 1
    t = np.linspace(0, segs, n, endpoint=not closed)
    k = np.clip(np.floor(t).astype(int), 0, segs - 1)
    f = (t - k)[:, None]
    p0, p1, p2, p3 = ext[k], ext[k + 1], ext[k + 2], ext[k + 3]
    return 0.5 * ((2 * p1) + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (-p0 + 3 * p1 - 3 * p2 + p3) * f ** 3)


def lerp(a, b, t):
    return a + (b - a) * t


def interp(x, xs, ys):
    return np.interp(x, xs, ys)


# --------------------------------------------------------------------------- Blender side

class Item:
    """One shipped mesh."""

    def __init__(self, name, part, material, group, size_note="", notes="", treat="opaque", origin="base"):
        self.name = name
        self.part = clean(part)
        self.material = material      # material key
        self.group = group
        self.size_note = size_note
        self.notes = notes
        self.treat = treat            # opaque | cutout | translucent
        self.origin = origin          # base | center | surface
        self.obj = None

    @property
    def ntris(self):
        return self.part.ntris

    @property
    def dims(self):
        lo, hi = self.part.bounds()
        return hi - lo


def ground(part, sink=0.0, center_xy=True):
    lo, hi = part.bounds()
    t = np.array([-(lo[0] + hi[0]) / 2 if center_xy else 0.0, -(lo[1] + hi[1]) / 2 if center_xy else 0.0, -lo[2] - sink])
    return part.xf(t=t)


def centered(part):
    lo, hi = part.bounds()
    return part.xf(t=-(lo + hi) / 2)


_GLTF_GROUP = "glTF Material Output"


def make_material(name, paths, mode="OPAQUE", double_sided=False, use_orm=True, use_normal=True, rough=0.6):
    """glTF friendly material. mode: OPAQUE | MASK | BLEND."""
    mat = bpy.data.materials.get(name)
    if mat is not None:
        bpy.data.materials.remove(mat)
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    def img(path, cs):
        im = None
        for i in bpy.data.images:
            if i.filepath == path:
                im = i
                break
        if im is None:
            im = bpy.data.images.load(path, check_existing=False)
        im.colorspace_settings.name = cs
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = im
        node.interpolation = "Linear"
        return node

    c = img(paths["color"], "sRGB")
    c.name = "base"
    nt.links.new(c.outputs["Color"], bsdf.inputs["Base Color"])
    if mode == "MASK":
        cut = nt.nodes.new("ShaderNodeMath")
        cut.operation = "GREATER_THAN"
        cut.inputs[1].default_value = 0.5
        nt.links.new(c.outputs["Alpha"], cut.inputs[0])
        nt.links.new(cut.outputs[0], bsdf.inputs["Alpha"])
    elif mode == "BLEND":
        nt.links.new(c.outputs["Alpha"], bsdf.inputs["Alpha"])
    try:
        mat.surface_render_method = "DITHERED"
    except Exception:
        pass
    bsdf.inputs["Roughness"].default_value = rough
    if use_orm:
        o = img(paths["orm"], "Non-Color")
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(o.outputs["Color"], sep.inputs["Color"])
        nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
        nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
        grp = bpy.data.node_groups.get(_GLTF_GROUP)
        if grp is None:
            grp = bpy.data.node_groups.new(_GLTF_GROUP, "ShaderNodeTree")
            grp.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
            grp.nodes.new("NodeGroupInput")
        gn = nt.nodes.new("ShaderNodeGroup")
        gn.node_tree = grp
        nt.links.new(sep.outputs["Red"], gn.inputs["Occlusion"])
    if use_normal:
        nm = img(paths["normal"], "Non-Color")
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(nm.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    mat.use_backface_culling = not double_sided
    return mat


def build_object(item, material, collection):
    part = item.part
    me = bpy.data.meshes.new(item.name)
    me.from_pydata(part.v.tolist(), [], part.t.tolist())
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    uvl = me.uv_layers.new(name="UVMap")
    loops = part.t.ravel()
    uvl.data.foreach_set("uv", part.uv[loops].ravel())
    ca = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    ca.data.foreach_set("color", np.clip(part.c, 0, 1).ravel())
    me.color_attributes.active_color = ca
    try:
        me.color_attributes.render_color_index = 0
    except Exception:
        pass
    me.update()
    me.normals_split_custom_set_from_vertices(part.n.tolist())
    me.materials.append(material)
    obj = bpy.data.objects.new(item.name, me)
    collection.objects.link(obj)
    item.obj = obj
    return obj
