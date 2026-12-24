"""Core of the backdrop kit (dune vegetation, beach houses, boats): noise, atlas regions, mesh builder, Blender glue.

Conventions used in this package:
  - Geometry is authored in Blender space (Z up, meters). Objects face -Y, which the glTF exporter turns into +Z.
  - Image arrays are bottom-up (row 0 is v = 0), like UV space.
  - Colors are sRGB display values 0..1, written to the base color PNG unchanged.
  - Heights are meters; they become OpenGL (+Y) tangent-space normals.
  - Vertex color: R = wind sway weight (plants), G = glass mask (houses), B = per-window random id (houses).
"""
import math
import os
import struct
import zlib

import numpy as np

try:
    import bpy
except ImportError:  # numeric parts can be imported outside Blender
    bpy = None

F = np.float32


# --------------------------------------------------------------------------- math / noise

def smoothstep(a, b, x):
    t = np.clip((np.asarray(x, dtype=F) - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def lerp(a, b, t):
    return a + (b - a) * t


def mixc(c0, c1, t):
    """Blend two colors (3,) or (...,3) by t (...)."""
    t = np.asarray(t, dtype=F)[..., None]
    return np.asarray(c0, dtype=F) * (1 - t) + np.asarray(c1, dtype=F) * t


def _hash(ix, iy, seed):
    with np.errstate(over="ignore"):
        h = (ix.astype(np.uint32) * np.uint32(374761393) + iy.astype(np.uint32) * np.uint32(668265263)
             + np.uint32((seed * 2246822519 + 3266489917) & 0xFFFFFFFF))
        h = (h ^ (h >> np.uint32(13))) * np.uint32(1274126177)
        h = h ^ (h >> np.uint32(16))
    return h.astype(F) / F(4294967296.0)


def hash1(i, seed=0):
    i = np.asarray(i)
    return _hash(i.astype(np.int64), np.zeros_like(i, dtype=np.int64) + 7, seed)


def vnoise(x, y, seed=0, px=0, py=0):
    """Value noise in 0..1. px, py: lattice period (0 = none) for tileable results."""
    x = np.asarray(x, dtype=F)
    y = np.asarray(y, dtype=F)
    ix = np.floor(x).astype(np.int64)
    iy = np.floor(y).astype(np.int64)
    fx = x - ix
    fy = y - iy
    ux = fx * fx * (3 - 2 * fx)
    uy = fy * fy * (3 - 2 * fy)

    def h(dx, dy):
        a = ix + dx
        b = iy + dy
        if px:
            a = np.mod(a, px)
        if py:
            b = np.mod(b, py)
        return _hash(a, b, seed)

    return (h(0, 0) * (1 - ux) + h(1, 0) * ux) * (1 - uy) + (h(0, 1) * (1 - ux) + h(1, 1) * ux) * uy


def fbm(x, y, octaves=4, seed=0, px=0, py=0, gain=0.5):
    """Fractal value noise in 0..1."""
    x = np.asarray(x, dtype=F)
    y = np.asarray(y, dtype=F)
    out = 0.0
    amp = 1.0
    tot = 0.0
    for o in range(octaves):
        out = out + amp * vnoise(x, y, seed + o * 17, px, py)
        tot += amp
        amp *= gain
        x = x * 2
        y = y * 2
        px *= 2
        py *= 2
    return out / tot


def rng(seed):
    return np.random.RandomState(seed)


def rot_x(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]], dtype=np.float64)


def rot_y(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]], dtype=np.float64)


def rot_z(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]], dtype=np.float64)


def vnorm(v):
    v = np.asarray(v, dtype=np.float64)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def frame_from(z_axis, up=(0, 0, 1)):
    """3x3 matrix with columns (x, y, z); z along z_axis, x roughly perpendicular to up."""
    z = vnorm(z_axis)
    up = np.asarray(up, dtype=np.float64)
    x = np.cross(up, z)
    if np.linalg.norm(x) < 1e-6:
        x = np.cross((1.0, 0, 0), z)
    x = vnorm(x)
    y = np.cross(z, x)
    return np.stack([x, y, z], axis=1)


def catmull(points, n):
    """Open Catmull-Rom through points (k,3) sampled at n points, plus tangents."""
    P = np.asarray(points, dtype=np.float64)
    P = np.concatenate([2 * P[:1] - P[1:2], P, 2 * P[-1:] - P[-2:-1]], axis=0)
    k = len(P) - 3
    t = np.linspace(0, k, n)
    i = np.minimum(np.floor(t).astype(int), k - 1)
    f = (t - i)[:, None]
    p0, p1, p2, p3 = P[i], P[i + 1], P[i + 2], P[i + 3]
    out = 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f
                 + (-p0 + 3 * p1 - 3 * p2 + p3) * f * f * f)
    return out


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


def height_to_normal(hm, size_m, wrap_u=False, wrap_v=False, strength=1.0, max_slope=4.0):
    H, W = hm.shape
    if wrap_u:
        hx = (np.roll(hm, -1, axis=1) - np.roll(hm, 1, axis=1)) * 0.5
    else:
        hx = np.gradient(hm, axis=1)
    if wrap_v:
        hy = (np.roll(hm, -1, axis=0) - np.roll(hm, 1, axis=0)) * 0.5
    else:
        hy = np.gradient(hm, axis=0)
    nx = np.clip(-hx / (size_m[0] / W) * strength, -max_slope, max_slope)
    ny = np.clip(-hy / (size_m[1] / H) * strength, -max_slope, max_slope)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + 1.0)
    return np.stack([nx * inv, ny * inv, inv], axis=-1).astype(F) * 0.5 + 0.5


def box_down(a, s):
    if s == 1:
        return a
    h, w = a.shape[:2]
    return a.reshape(h // s, s, w // s, s, *a.shape[2:]).mean(axis=(1, 3))


def bleed(color, alpha, iters=10):
    """Push opaque colors into transparent texels so mipmaps and alpha test edges do not darken."""
    col = color.copy()
    known = alpha > 0.35
    if not known.any():
        return col
    mean = col[known].mean(axis=0)
    w = known.astype(F)
    acc = col * w[..., None]
    for _ in range(iters):
        s = np.zeros_like(acc)
        sw = np.zeros_like(w)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            s += np.roll(acc, (dy, dx), axis=(0, 1))
            sw += np.roll(w, (dy, dx), axis=(0, 1))
        new = (w == 0) & (sw > 0)
        acc[new] = s[new] / sw[new][:, None]
        w[new] = 1.0
    out = np.where((w > 0)[..., None], acc, mean)
    out[known] = col[known]
    return out


# --------------------------------------------------------------------------- atlas

class Region:
    """Rectangle of atlas texels painted by paint(U, V, region) -> dict(color, alpha, height, rough, metal, ao).

    size_m is the real size (width, height) the region represents, used for the normal map slope.
    """

    def __init__(self, name, w, h, paint, size_m=(1.0, 1.0), ss=1, wrap_u=False, wrap_v=False, nstrength=1.0):
        self.name = name
        self.w, self.h = int(w), int(h)
        self.paint = paint
        self.size_m = size_m
        self.ss = ss
        self.wrap_u, self.wrap_v = wrap_u, wrap_v
        self.nstrength = nstrength
        self.x = self.y = 0
        self.S = 1

    def render(self):
        ss = self.ss
        w, h = self.w * ss, self.h * ss
        u = (np.arange(w, dtype=F) + 0.5) / w
        v = (np.arange(h, dtype=F) + 0.5) / h
        U, V = np.meshgrid(u, v)
        out = self.paint(U, V, self)
        m = {}
        col = np.asarray(out.get("color", (0.5, 0.5, 0.5)), dtype=F)
        m["color"] = np.clip(np.broadcast_to(col, (h, w, 3)), 0, 1)
        for key, default in (("alpha", 1.0), ("rough", 0.8), ("ao", 1.0), ("metal", 0.0)):
            m[key] = np.clip(np.broadcast_to(np.asarray(out.get(key, default), dtype=F), (h, w)), 0, 1)
        hm = np.broadcast_to(np.asarray(out.get("height", 0.0), dtype=F), (h, w))
        m["normal"] = height_to_normal(hm, self.size_m, self.wrap_u, self.wrap_v, self.nstrength)
        if ss > 1:
            a = m["alpha"]
            if a.min() < 0.99:
                # premultiplied downsample keeps edge colors clean
                ca = box_down(m["color"] * a[..., None], ss)
                ad = box_down(a, ss)
                m["color"] = np.where(ad[..., None] > 1e-3, ca / np.maximum(ad[..., None], 1e-3), box_down(m["color"], ss))
                m["alpha"] = ad
            else:
                m["color"] = box_down(m["color"], ss)
                m["alpha"] = box_down(a, ss)
            for k in ("rough", "ao", "metal"):
                m[k] = box_down(m[k], ss)
            n = box_down(m["normal"], ss) * 2 - 1
            n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6)
            m["normal"] = n * 0.5 + 0.5
        if m["alpha"].min() < 0.99:
            m["color"] = bleed(m["color"], m["alpha"])
        return m

    def uv(self, u, v):
        """Local (0..1) to atlas UV, inset by half a texel."""
        u = np.clip(np.asarray(u, dtype=np.float64), 0.0, 1.0)
        v = np.clip(np.asarray(v, dtype=np.float64), 0.0, 1.0)
        s = float(self.S)
        return ((self.x + 0.5 + u * (self.w - 1.0)) / s, (self.y + 0.5 + v * (self.h - 1.0)) / s)

    def uvs(self, uv):
        uv = np.asarray(uv, dtype=np.float64)
        a, b = self.uv(uv[..., 0], uv[..., 1])
        return np.stack([a, b], axis=-1)


class Atlas:
    def __init__(self, name, size=2048, alpha=False, pad=4, bg=(0.5, 0.5, 0.5)):
        self.name = name
        self.size = size
        self.alpha = alpha
        self.pad = pad
        self.bg = bg
        self.regions = []
        self.by = {}

    def add(self, name, w, h, paint, **kw):
        if name in self.by:
            raise ValueError("duplicate region " + name)
        r = Region(name, w, h, paint, **kw)
        self.regions.append(r)
        self.by[name] = r
        return r

    def __getitem__(self, name):
        return self.by[name]

    def pack(self):
        """Skyline bottom-left packing, tallest regions first."""
        S, pad = self.size, self.pad
        order = sorted(self.regions, key=lambda r: (-r.h, -r.w, r.name))
        sky = np.zeros(S, dtype=np.int64)
        top = 0
        for r in order:
            bw, bh = r.w + 2 * pad, r.h + 2 * pad
            if bw > S:
                raise RuntimeError("region %s wider than the atlas" % r.name)
            best = None
            for x in range(0, S - bw + 1, 8):
                y = int(sky[x:x + bw].max())
                if best is None or y < best[0]:
                    best = (y, x)
            y, x = best
            if y + bh > S:
                raise RuntimeError("atlas %s overflow at region %s (y=%d)" % (self.name, r.name, y))
            sky[x:x + bw] = y + bh
            top = max(top, y + bh)
            r.x, r.y, r.S = x + pad, y + pad, S
        used = sum(r.w * r.h for r in self.regions) / float(S * S)
        print("[atlas %s] %d regions, fill %.0f%%, top row %d" % (self.name, len(self.regions), used * 100, top))

    def paint(self):
        import time
        S, pad = self.size, self.pad
        color = np.empty((S, S, 4), dtype=F)
        color[..., :3] = np.asarray(self.bg, dtype=F)
        color[..., 3] = 0.0 if self.alpha else 1.0
        normal = np.empty((S, S, 3), dtype=F)
        normal[...] = (0.5, 0.5, 1.0)
        orm = np.empty((S, S, 3), dtype=F)
        orm[...] = (1.0, 0.8, 0.0)
        for r in self.regions:
            t0 = time.time()
            m = r.render()

            def padded(a, edge_alpha=False):
                extra = ((0, 0),) if a.ndim == 3 else ()
                mode_u = "wrap" if r.wrap_u else "edge"
                mode_v = "wrap" if r.wrap_v else "edge"
                a = np.pad(a, ((0, 0), (pad, pad)) + extra, mode=mode_u)
                return np.pad(a, ((pad, pad), (0, 0)) + extra, mode=mode_v)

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
        self.paths = {k: os.path.join(folder, "backdrop_%s_%s.png" % (self.name, k)) for k in ("color", "normal", "orm")}
        write_png(self.paths["color"], self.color if self.alpha else self.color[..., :3])
        write_png(self.paths["normal"], self.normal)
        write_png(self.paths["orm"], self.orm)
        return self.paths


# --------------------------------------------------------------------------- mesh builder

class Mesh:
    """Accumulates triangles. Vertices added in one call share smooth normals; separate calls give hard edges."""

    def __init__(self, name=""):
        self.name = name
        self.v, self.n, self.uv, self.c, self.t, self.m = [], [], [], [], [], []
        self.count = 0
        self.info = {}

    # -- low level
    def add(self, verts, tris, uvs, color=(0.0, 0.0, 0.0), normals=None, mat=0, two_sided=False):
        v = np.asarray(verts, dtype=np.float64).reshape(-1, 3)
        t = np.asarray(tris, dtype=np.int64).reshape(-1, 3)
        uv = np.asarray(uvs, dtype=np.float64).reshape(-1, 2)
        if len(t) == 0:
            return
        if normals is None:
            normals = smooth_normals(v, t)
        else:
            normals = vnorm(np.asarray(normals, dtype=np.float64).reshape(-1, 3))
            # keep the winding on the same side as the given normals (matters for back-face flips on two sided cards)
            fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
            wrong = (fn * (normals[t[:, 0]] + normals[t[:, 1]] + normals[t[:, 2]])).sum(1) < 0
            if wrong.any():
                t = t.copy()
                t[wrong] = t[wrong][:, ::-1]
        c = np.broadcast_to(np.asarray(color, dtype=np.float64), (len(v), 3))
        self.v.append(v)
        self.n.append(normals)
        self.uv.append(uv)
        self.c.append(c)
        self.t.append(t + self.count)
        self.m.append(np.full(len(t), mat, dtype=np.int64))
        self.count += len(v)
        if two_sided:
            self.v.append(v)
            self.n.append(-normals)
            self.uv.append(uv)
            self.c.append(c)
            self.t.append(t[:, ::-1] + self.count)
            self.m.append(np.full(len(t), mat, dtype=np.int64))
            self.count += len(v)

    def merge(self, other, M=None, t=None):
        if other.count == 0:
            return
        v, n, uv, c, tr, m = other.arrays()
        if M is not None:
            M = np.asarray(M, dtype=np.float64)
            v = v @ M.T
            n = vnorm(n @ np.linalg.inv(M))
            if np.linalg.det(M) < 0:
                tr = tr[:, ::-1]
        if t is not None:
            v = v + np.asarray(t, dtype=np.float64)
        self.v.append(v)
        self.n.append(n)
        self.uv.append(uv)
        self.c.append(c)
        self.t.append(tr + self.count)
        self.m.append(m)
        self.count += len(v)

    def arrays(self):
        if not self.v:
            z = np.zeros((0, 3))
            return z, z, np.zeros((0, 2)), z, np.zeros((0, 3), dtype=np.int64), np.zeros(0, dtype=np.int64)
        return (np.concatenate(self.v), np.concatenate(self.n), np.concatenate(self.uv), np.concatenate(self.c),
                np.concatenate(self.t), np.concatenate(self.m))

    @property
    def ntris(self):
        return int(sum(len(t) for t in self.t))

    def bounds(self):
        v = np.concatenate(self.v)
        return v.min(axis=0), v.max(axis=0)

    # -- primitives
    def quad(self, P, R, uvr=(0, 0, 1, 1), **kw):
        """P: 4 points counter-clockwise seen from the front: bl, br, tr, tl."""
        u0, v0, u1, v1 = uvr
        self.add(P, [[0, 1, 2], [0, 2, 3]], R.uvs([[u0, v0], [u1, v0], [u1, v1], [u0, v1]]), **kw)

    def poly(self, P, R, uvl, **kw):
        """Convex polygon fan. P (k,3) counter-clockwise, uvl (k,2) local uv."""
        k = len(P)
        tris = [[0, i, i + 1] for i in range(1, k - 1)]
        self.add(P, tris, R.uvs(uvl), **kw)

    def grid(self, P, UVl, R, color=(0.0, 0.0, 0.0), flip=False, normals=None, **kw):
        """P (n,m,3) surface grid, UVl (n,m,2) local uvs, color const or (n,m,3)."""
        P = np.asarray(P, dtype=np.float64)
        n, m = P.shape[:2]
        idx = np.arange(n * m).reshape(n, m)
        a, b, c, d = idx[:-1, :-1].ravel(), idx[1:, :-1].ravel(), idx[1:, 1:].ravel(), idx[:-1, 1:].ravel()
        tris = np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, d], 1)])
        if flip:
            tris = tris[:, ::-1]
        col = np.asarray(color, dtype=np.float64)
        if col.ndim == 3:
            col = col.reshape(-1, 3)
        nn = None if normals is None else np.asarray(normals).reshape(-1, 3)
        self.add(P.reshape(-1, 3), tris, R.uvs(np.asarray(UVl).reshape(-1, 2)), color=col, normals=nn, **kw)

    def tube(self, pts, radii, sides, R, uvr=(0, 0, 1, 1), caps=(False, False), color=(0.0, 0.0, 0.0), vs=None,
             up=(0, 0, 1), squash=1.0, phase=0.0, **kw):
        """Smooth tube along a polyline. U wraps around, V runs along (by length unless vs given)."""
        pts = np.asarray(pts, dtype=np.float64)
        k = len(pts)
        radii = np.broadcast_to(np.asarray(radii, dtype=np.float64), (k,))
        tan = np.gradient(pts, axis=0)
        tan = vnorm(tan)
        # parallel transport frame
        x = np.cross(up, tan[0])
        if np.linalg.norm(x) < 1e-5:
            x = np.cross((1.0, 0.0, 0.0), tan[0])
        x = vnorm(x)
        xs = [x]
        for i in range(1, k):
            x = x - tan[i] * np.dot(x, tan[i])
            x = vnorm(x)
            xs.append(x)
        xs = np.array(xs)
        ys = np.cross(tan, xs)
        if vs is None:
            seg = np.linalg.norm(np.diff(pts, axis=0), axis=1)
            cum = np.concatenate([[0], np.cumsum(seg)])
            vs = cum / max(cum[-1], 1e-9)
        ang = np.linspace(0, 2 * math.pi, sides + 1) + phase
        ca, sa = np.cos(ang), np.sin(ang)
        P = (pts[:, None, :] + radii[:, None, None] * (xs[:, None, :] * ca[None, :, None]
                                                         + ys[:, None, :] * (sa[None, :, None] * squash)))
        u0, v0, u1, v1 = uvr
        UV = np.empty((k, sides + 1, 2))
        UV[..., 0] = np.linspace(u0, u1, sides + 1)[None, :]
        UV[..., 1] = (v0 + (v1 - v0) * np.asarray(vs))[:, None]
        Nrm = vnorm(xs[:, None, :] * ca[None, :, None] + ys[:, None, :] * sa[None, :, None])
        # slope correction for varying radius is ignored (fine for trunks and poles)
        col = np.asarray(color, dtype=np.float64)
        if col.ndim == 2:  # per ring
            col = np.broadcast_to(col[:, None, :], (k, sides + 1, 3))
        self.grid(P, UV, R, color=col, normals=Nrm, flip=True, **kw)
        for end, on in ((0, caps[0]), (k - 1, caps[1])):
            if on:
                ring = P[end, :sides]
                ctr = pts[end]
                nrm = -tan[end] if end == 0 else tan[end]
                verts = np.concatenate([ctr[None], ring])
                tr = [[0, 1 + (j + 1) % sides, 1 + j] if end == 0 else [0, 1 + j, 1 + (j + 1) % sides] for j in range(sides)]
                uvc = np.concatenate([[[0.5, 0.5]], 0.5 + 0.45 * np.stack([ca[:sides], sa[:sides]], 1)])
                uvc = np.stack([u0 + (u1 - u0) * uvc[:, 0], v0 + (v1 - v0) * uvc[:, 1]], 1)
                cc = col[end, 0] if col.ndim == 3 else col
                self.add(verts, tr, R.uvs(uvc), color=cc, normals=np.broadcast_to(nrm, verts.shape), **kw)

    def rod(self, a, b, r, R, sides=4, uvr=(0, 0, 1, 1), caps=(False, False), **kw):
        self.tube(np.array([a, b], dtype=np.float64), r, sides, R, uvr=uvr, caps=caps, **kw)

    def beam(self, a, b, w, h, R, uvr=(0, 0, 1, 1), up=(0, 0, 1), caps=True, **kw):
        """Rectangular bar from a to b, w across (horizontal), h along the up-ish axis. Hard edges."""
        a = np.asarray(a, dtype=np.float64)
        b = np.asarray(b, dtype=np.float64)
        Fm = frame_from(b - a, up)
        x, y = Fm[:, 0] * (w / 2.0), Fm[:, 1] * (h / 2.0)
        ring = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        u0, v0, u1, v1 = uvr
        for i in range(4):
            s0, s1 = ring[i], ring[(i + 1) % 4]
            p0, p1 = a + x * s0[0] + y * s0[1], a + x * s1[0] + y * s1[1]
            q0, q1 = b + x * s0[0] + y * s0[1], b + x * s1[0] + y * s1[1]
            self.add([p0, p1, q1, q0], [[0, 1, 2], [0, 2, 3]], R.uvs([[u0, v0], [u1, v0], [u1, v1], [u0, v1]]), **kw)
        if caps:
            pa = [a + x * s[0] + y * s[1] for s in ring]
            pb = [b + x * s[0] + y * s[1] for s in ring]
            cu = R.uvs([[u0, v0], [u1, v0], [u1, v0 + (v1 - v0) * 0.1], [u0, v0 + (v1 - v0) * 0.1]])
            self.add(pa[::-1], [[0, 1, 2], [0, 2, 3]], cu, **kw)
            self.add(pb, [[0, 1, 2], [0, 2, 3]], cu, **kw)

    def box(self, lo, hi, R, uvr=(0, 0, 1, 1), faces="xXyYzZ", uvmap=None, **kw):
        """Axis-aligned box. faces: x/X = -x/+x etc. uvmap(face, pts(4,3)) -> local uv (4,2) overrides uvr."""
        x0, y0, z0 = lo
        x1, y1, z1 = hi
        defs = {
            "x": [(x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1)],
            "X": [(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)],
            "y": [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)],
            "Y": [(x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1)],
            "z": [(x0, y1, z0), (x1, y1, z0), (x1, y0, z0), (x0, y0, z0)],
            "Z": [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)],
        }
        u0, v0, u1, v1 = uvr
        for f in faces:
            P = np.array(defs[f], dtype=np.float64)
            if uvmap is not None:
                uvl = uvmap(f, P)
            else:
                uvl = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]
            self.add(P, [[0, 1, 2], [0, 2, 3]], R.uvs(uvl), **kw)

    def lathe(self, prof, sides, R, uvr=(0, 0, 1, 1), origin=(0, 0, 0), axis_frame=None, color=(0.0, 0.0, 0.0), **kw):
        """Revolve profile [(r, z)] around Z. V runs along the profile, U around."""
        prof = np.asarray(prof, dtype=np.float64)
        k = len(prof)
        ang = np.linspace(0, 2 * math.pi, sides + 1)
        ca, sa = np.cos(ang), np.sin(ang)
        P = np.stack([prof[:, 0][:, None] * ca[None], prof[:, 0][:, None] * sa[None],
                      np.broadcast_to(prof[:, 1][:, None], (k, sides + 1))], axis=-1)
        seg = np.linalg.norm(np.diff(prof, axis=0), axis=1)
        cum = np.concatenate([[0], np.cumsum(seg)]) / max(seg.sum(), 1e-9)
        u0, v0, u1, v1 = uvr
        UV = np.empty((k, sides + 1, 2))
        UV[..., 0] = np.linspace(u0, u1, sides + 1)[None]
        UV[..., 1] = (v0 + (v1 - v0) * cum)[:, None]
        # normals from profile tangent
        tan = np.gradient(prof, axis=0)
        nr, nz = tan[:, 1], -tan[:, 0]
        Nrm = vnorm(np.stack([nr[:, None] * ca[None], nr[:, None] * sa[None],
                              np.broadcast_to(nz[:, None], (k, sides + 1))], axis=-1))
        if axis_frame is not None:
            M = np.asarray(axis_frame, dtype=np.float64)
            P = P @ M.T
            Nrm = Nrm @ M.T
        P = P + np.asarray(origin, dtype=np.float64)
        col = np.asarray(color, dtype=np.float64)
        if col.ndim == 2:
            col = np.broadcast_to(col[:, None, :], (k, sides + 1, 3))
        self.grid(P, UV, R, color=col, normals=Nrm, flip=True, **kw)


def smooth_normals(v, t):
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    n = np.zeros_like(v)
    for k in range(3):
        np.add.at(n, t[:, k], fn)
    return vnorm(n)


# --------------------------------------------------------------------------- Blender glue

def make_material(name, paths, alpha=False, double_sided=False):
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
        im = bpy.data.images.load(path, check_existing=True)
        im.colorspace_settings.name = cs
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = im
        node.interpolation = "Linear"
        return node

    c = img(paths["color"], "sRGB")
    nt.links.new(c.outputs["Color"], bsdf.inputs["Base Color"])
    if alpha:
        rnd = nt.nodes.new("ShaderNodeMath")
        rnd.operation = "ROUND"
        nt.links.new(c.outputs["Alpha"], rnd.inputs[0])
        nt.links.new(rnd.outputs[0], bsdf.inputs["Alpha"])
        try:
            mat.surface_render_method = "DITHERED"
        except Exception:
            pass
    o = img(paths["orm"], "Non-Color")
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(o.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
    nm = img(paths["normal"], "Non-Color")
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nt.links.new(nm.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    gname = "glTF Material Output"  # the glTF exporter reads occlusion from this group
    grp = bpy.data.node_groups.get(gname)
    if grp is None:
        grp = bpy.data.node_groups.new(gname, "ShaderNodeTree")
        grp.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
        grp.nodes.new("NodeGroupInput")
    gn = nt.nodes.new("ShaderNodeGroup")
    gn.node_tree = grp
    nt.links.new(sep.outputs["Red"], gn.inputs["Occlusion"])
    mat.use_backface_culling = not double_sided
    if not double_sided and os.environ.get("BACKDROP_CULL"):
        # debug: hide back faces in Cycles the way the game will, to catch inverted windings
        geo = nt.nodes.new("ShaderNodeNewGeometry")
        inv = nt.nodes.new("ShaderNodeMath")
        inv.operation = "SUBTRACT"
        inv.inputs[0].default_value = 1.0
        nt.links.new(geo.outputs["Backfacing"], inv.inputs[1])
        nt.links.new(inv.outputs[0], bsdf.inputs["Alpha"])
    return mat


def build_object(mesh, materials, collection, with_color=True):
    v, n, uv, c, t, m = mesh.arrays()
    # drop zero-area triangles (collapsed bow stations, fan centers)
    area = np.linalg.norm(np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]), axis=1)
    keep = area > 1e-9
    if not keep.all():
        t, m = t[keep], m[keep]
        mesh.dropped = int((~keep).sum())
    me = bpy.data.meshes.new(mesh.name)
    me.from_pydata(v.tolist(), [], t.tolist())
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    uvl = me.uv_layers.new(name="UVMap")
    loops = t.ravel()
    uvl.data.foreach_set("uv", uv[loops].ravel())
    if with_color:
        ca = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
        rgba = np.ones((len(v), 4))
        rgba[:, :3] = np.clip(c, 0, 1)
        ca.data.foreach_set("color", rgba.ravel())
        try:
            me.color_attributes.active_color = ca
            me.color_attributes.render_color_index = 0
        except Exception:
            pass
    for mat in materials:
        me.materials.append(mat)
    if len(materials) > 1:
        me.polygons.foreach_set("material_index", m.tolist())
    me.update()
    me.normals_split_custom_set_from_vertices(n.tolist())
    obj = bpy.data.objects.new(mesh.name, me)
    collection.objects.link(obj)
    mesh.obj = obj
    return obj
