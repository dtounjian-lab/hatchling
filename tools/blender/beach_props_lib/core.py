"""Core of the beach prop kit: texture regions, atlas packing, parametric mesh parts, Blender objects.

Conventions used everywhere in this package:
  - Geometry is authored in Blender space (Z up, meters). The glTF exporter converts to +Y up.
  - Image arrays are stored bottom-up (row 0 is v = 0), like Blender's UV space.
  - Colors are authored as sRGB display values in 0..1 and written to the base color PNG unchanged.
  - Heights are in meters and are turned into OpenGL (+Y) tangent-space normal maps.
"""
import math
import os
import struct
import zlib

import numpy as np

from .noise import F

try:
    import bpy
except ImportError:  # allows importing the numeric parts outside Blender
    bpy = None


# --------------------------------------------------------------------------- images

def write_png(path, arr):
    """arr: (H, W, C) float 0..1 or uint8, row 0 = bottom. Writes 8-bit PNG (row 0 = top)."""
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


def _ddx(a, wrap):
    if wrap:
        return (np.roll(a, -1, axis=1) - np.roll(a, 1, axis=1)) * 0.5
    return np.gradient(a, axis=1)


def _ddy(a, wrap):
    if wrap:
        return (np.roll(a, -1, axis=0) - np.roll(a, 1, axis=0)) * 0.5
    return np.gradient(a, axis=0)


def height_to_normal(hm, P=None, size=None, wrap_u=False, wrap_v=False, strength=1.0, max_slope=3.0):
    """Tangent-space normal map (H, W, 3) in 0..1 from a height map in meters."""
    H, W = hm.shape
    hx = _ddx(hm, wrap_u)
    hy = _ddy(hm, wrap_v)
    if P is not None:
        sx = np.linalg.norm(_ddx(P, wrap_u), axis=-1)
        sy = np.linalg.norm(_ddy(P, wrap_v), axis=-1)
    else:
        sx = np.full(hm.shape, size[0] / W, dtype=F)
        sy = np.full(hm.shape, size[1] / H, dtype=F)
    # fade where the parametrisation collapses (poles)
    ref = max(float(np.median(sx)), 1e-9), max(float(np.median(sy)), 1e-9)
    fx = np.clip(sx / (0.05 * ref[0]), 0, 1)
    fy = np.clip(sy / (0.05 * ref[1]), 0, 1)
    nx = -hx / np.maximum(sx, 1e-9) * strength * fx
    ny = -hy / np.maximum(sy, 1e-9) * strength * fy
    nx = np.clip(nx, -max_slope, max_slope)
    ny = np.clip(ny, -max_slope, max_slope)
    nz = np.ones_like(nx)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    n = np.stack([nx * inv, ny * inv, nz * inv], axis=-1)
    return (n * 0.5 + 0.5).astype(F)


def box_down(a, s):
    if s == 1:
        return a
    h, w = a.shape[:2]
    return a.reshape(h // s, s, w // s, s, *a.shape[2:]).mean(axis=(1, 3))


# --------------------------------------------------------------------------- regions

class PaintCtx:
    def __init__(self, region, U, V, P):
        self.region = region
        self.U = U
        self.V = V
        self.P = P
        self.h, self.w = U.shape


class Region:
    """A rectangle of atlas texels painted by `paint(ctx)`.

    func(U, V) gives the base surface position (for 3D noise and for the normal map metric);
    without func, `size` = (width_m, height_m) of a flat sprite.
    paint returns a dict with any of: color (H,W,3), alpha, height (m), disp (m, used to displace mesh
    vertices), rough, ao, metal.
    """

    def __init__(self, name, w, h, paint, func=None, size=None, wrap_u=False, wrap_v=False, ss=1,
                 nstrength=1.0):
        self.name = name
        self.w0, self.h0 = int(w), int(h)
        self.w, self.h = int(w), int(h)
        self.paint = paint
        self.func = func
        self.size = size
        self.wrap_u, self.wrap_v = wrap_u, wrap_v
        self.ss = ss
        self.nstrength = nstrength
        self.x = self.y = 0
        self.atlas_size = 1
        self.maps = None

    def render(self):
        ss = self.ss
        w, h = self.w * ss, self.h * ss
        u = (np.arange(w, dtype=F) + 0.5) / w
        v = (np.arange(h, dtype=F) + 0.5) / h
        U, V = np.meshgrid(u, v)
        P = None
        if self.func is not None:
            P = np.asarray(self.func(U, V), dtype=F)
        out = self.paint(PaintCtx(self, U, V, P))
        m = {}
        color = np.asarray(out.get("color", np.full((h, w, 3), 0.5)), dtype=F)
        if color.ndim == 1:
            color = np.broadcast_to(color, (h, w, 3))
        m["color"] = np.clip(color, 0, 1)
        for key, default in (("alpha", 1.0), ("rough", 0.8), ("ao", 1.0), ("metal", 0.0)):
            a = np.asarray(out.get(key, default), dtype=F)
            m[key] = np.clip(np.broadcast_to(a, (h, w)), 0, 1)
        height = np.broadcast_to(np.asarray(out.get("height", 0.0), dtype=F), (h, w))
        m["normal"] = height_to_normal(height, P, self.size, self.wrap_u, self.wrap_v, self.nstrength)
        if "disp" in out:
            m["disp"] = np.broadcast_to(np.asarray(out["disp"], dtype=F), (h, w)).copy()
        if ss > 1:
            for k in list(m.keys()):
                m[k] = box_down(m[k], ss)
            n = m["normal"] * 2 - 1
            n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6)
            m["normal"] = n * 0.5 + 0.5
        self.maps = m
        return m

    def uv(self, u, v):
        s = float(self.atlas_size)
        return (self.x + np.asarray(u) * self.w) / s, (self.y + np.asarray(v) * self.h) / s

    def sample(self, key, u, v):
        a = self.maps[key]
        h, w = a.shape[:2]
        x = np.asarray(u, dtype=np.float64) * w - 0.5
        y = np.asarray(v, dtype=np.float64) * h - 0.5
        x0 = np.floor(x).astype(int)
        y0 = np.floor(y).astype(int)
        fx = x - x0
        fy = y - y0

        def ix(i):
            return np.mod(i, w) if self.wrap_u else np.clip(i, 0, w - 1)

        def iy(j):
            return np.mod(j, h) if self.wrap_v else np.clip(j, 0, h - 1)

        a00 = a[iy(y0), ix(x0)]
        a10 = a[iy(y0), ix(x0 + 1)]
        a01 = a[iy(y0 + 1), ix(x0)]
        a11 = a[iy(y0 + 1), ix(x0 + 1)]
        if a.ndim == 3:
            fx = fx[..., None]
            fy = fy[..., None]
        return (a00 * (1 - fx) + a10 * fx) * (1 - fy) + (a01 * (1 - fx) + a11 * fx) * fy


class Atlas:
    def __init__(self, name, size, pad=6, alpha=False, bg=(0.5, 0.5, 0.5), max_scale=1.0):
        self.max_scale = max_scale
        self.name = name
        self.size = size
        self.pad = pad
        self.alpha = alpha
        self.bg = bg
        self.regions = []
        self._by_name = {}

    def add(self, region):
        if region.name in self._by_name:
            raise ValueError("duplicate region " + region.name)
        self.regions.append(region)
        self._by_name[region.name] = region
        return region

    def __getitem__(self, name):
        return self._by_name[name]

    def _try_pack(self, scale):
        """First-fit decreasing-height shelves: a region goes into the first shelf with room for it."""
        S, pad = self.size, self.pad
        order = sorted(self.regions, key=lambda r: (-r.h0, -r.w0))
        shelves = []  # [y, height, x cursor]
        y_next = 0
        placed = []
        for r in order:
            w = max(8, int(round(r.w0 * scale)))
            h = max(8, int(round(r.h0 * scale)))
            if r.ss > 1:
                w -= w % 2
                h -= h % 2
            bw, bh = w + 2 * pad, h + 2 * pad
            if bw > S:
                return None
            for sh in shelves:
                if bh <= sh[1] and sh[2] + bw <= S:
                    placed.append((r, sh[2] + pad, sh[0] + pad, w, h))
                    sh[2] += bw
                    break
            else:
                if y_next + bh > S:
                    return None
                shelves.append([y_next, bh, bw])
                placed.append((r, pad, y_next + pad, w, h))
                y_next += bh
        return placed

    def pack(self):
        scale = self.max_scale
        while True:
            placed = self._try_pack(scale)
            if placed is not None:
                break
            scale *= 0.97
            if scale < 0.2:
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
        color[..., 3] = 1.0 if not self.alpha else 0.0
        normal = np.empty((S, S, 3), dtype=F)
        normal[...] = (0.5, 0.5, 1.0)
        orm = np.empty((S, S, 3), dtype=F)
        orm[...] = (1.0, 0.8, 0.0)
        for r in self.regions:
            t0 = time.time()
            m = r.render()

            def padded(a):
                pw = ((pad, pad), (pad, pad)) + (((0, 0),) if a.ndim == 3 else ())
                if r.wrap_u and not r.wrap_v:
                    a = np.pad(a, ((0, 0), (pad, pad)) + (((0, 0),) if a.ndim == 3 else ()), mode="wrap")
                    return np.pad(a, ((pad, pad), (0, 0)) + (((0, 0),) if a.ndim == 3 else ()), mode="edge")
                return np.pad(a, pw, mode="edge")

            ys, xs = slice(r.y - pad, r.y + r.h + pad), slice(r.x - pad, r.x + r.w + pad)
            color[ys, xs, :3] = padded(m["color"])
            color[ys, xs, 3] = padded(m["alpha"])
            normal[ys, xs] = padded(m["normal"])
            orm[ys, xs, 0] = padded(m["ao"])
            orm[ys, xs, 1] = padded(m["rough"])
            orm[ys, xs, 2] = padded(m["metal"])
            dt = time.time() - t0
            if dt > 2.0:
                print("   region %s %dx%d painted in %.1fs" % (r.name, r.w, r.h, dt))
        self.color, self.normal, self.orm = color, normal, orm

    def save(self, folder):
        os.makedirs(folder, exist_ok=True)
        self.paths = {
            "color": os.path.join(folder, "props_%s_color.png" % self.name),
            "normal": os.path.join(folder, "props_%s_normal.png" % self.name),
            "orm": os.path.join(folder, "props_%s_orm.png" % self.name),
        }
        write_png(self.paths["color"], self.color if self.alpha else self.color[..., :3])
        write_png(self.paths["normal"], self.normal)
        write_png(self.paths["orm"], self.orm)
        return self.paths


# --------------------------------------------------------------------------- geometry parts

class Part:
    """A chunk of triangles: verts (N,3), normals (N,3), uvs (N,2) in atlas space, tris (M,3), vcol (N,) or None."""

    def __init__(self, verts, normals, uvs, tris, vcol=None):
        self.verts = np.asarray(verts, dtype=np.float64).reshape(-1, 3)
        self.normals = np.asarray(normals, dtype=np.float64).reshape(-1, 3)
        self.uvs = np.asarray(uvs, dtype=np.float64).reshape(-1, 2)
        self.tris = np.asarray(tris, dtype=np.int64).reshape(-1, 3)
        self.vcol = None if vcol is None else np.asarray(vcol, dtype=np.float64).reshape(-1)

    @property
    def ntris(self):
        return len(self.tris)

    def transformed(self, M=None, t=None):
        v, n = self.verts, self.normals
        if M is not None:
            M = np.asarray(M, dtype=np.float64)
            v = v @ M.T
            n = n @ np.linalg.inv(M)  # inverse transpose applied to row vectors
            n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
            tris = self.tris if np.linalg.det(M) > 0 else self.tris[:, ::-1]
        else:
            tris = self.tris
        if t is not None:
            v = v + np.asarray(t, dtype=np.float64)
        return Part(v, n, self.uvs, tris, self.vcol)


def clean_part(part, area_eps=1e-14):
    """Drop degenerate triangles and unused vertices."""
    v, t = part.verts, part.tris
    a = np.linalg.norm(np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]), axis=1)
    ok = (a > area_eps) & (t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])
    t = t[ok]
    used = np.zeros(len(v), dtype=bool)
    used[t.ravel()] = True
    remap = np.cumsum(used) - 1
    return Part(v[used], part.normals[used], part.uvs[used], remap[t],
                None if part.vcol is None else part.vcol[used])


def merge_parts(parts):
    vs, ns, us, ts, cs = [], [], [], [], []
    off = 0
    any_col = any(p.vcol is not None for p in parts)
    for p in parts:
        vs.append(p.verts)
        ns.append(p.normals)
        us.append(p.uvs)
        ts.append(p.tris + off)
        if any_col:
            cs.append(p.vcol if p.vcol is not None else np.zeros(len(p.verts)))
        off += len(p.verts)
    return Part(np.concatenate(vs), np.concatenate(ns), np.concatenate(us), np.concatenate(ts),
                np.concatenate(cs) if any_col else None)


def fd_normals(func, U, V, eps=1e-3):
    Uc = np.clip(U, eps, 1 - eps)
    Vc = np.clip(V, eps, 1 - eps)
    du = np.asarray(func(Uc + eps, Vc), dtype=np.float64) - np.asarray(func(Uc - eps, Vc), dtype=np.float64)
    dv = np.asarray(func(Uc, Vc + eps), dtype=np.float64) - np.asarray(func(Uc, Vc - eps), dtype=np.float64)
    n = np.cross(du, dv)
    ln = np.linalg.norm(n, axis=-1, keepdims=True)
    return n / np.maximum(ln, 1e-20)


def grid_part(region, func, us, vs, flip=False, disp=True, offset=None, keep=None, vcol=None,
              uvmap=None, eps=1e-3, normal_func=None, disp_scale=1.0):
    """Sample func on the grid us x vs and build triangles.

    flip: the shading normal is the opposite of dP/du x dP/dv (and the winding is reversed).
    offset(U, V): extra shift along the shading normal (meters), e.g. wall thickness for inner faces.
    keep(i, j) mask array of shape (nu-1, nv-1), True to keep the quad.
    uvmap(U, V) -> (u, v) region parameters if they differ from the grid parameters.
    """
    us = np.asarray(us, dtype=np.float64)
    vs = np.asarray(vs, dtype=np.float64)
    U, V = np.meshgrid(us, vs, indexing="ij")
    P = np.asarray(func(U, V), dtype=np.float64)
    nf = normal_func if normal_func is not None else func
    N = fd_normals(nf, U, V, eps)
    if flip:
        N = -N
    ru, rv = (U, V) if uvmap is None else uvmap(U, V)
    d = np.zeros(U.shape)
    if disp and region is not None and region.maps is not None and "disp" in region.maps:
        d = d + region.sample("disp", ru, rv) * disp_scale
    if offset is not None:
        d = d + offset(U, V)
    P = P + N * d[..., None]
    nu, nv = len(us), len(vs)
    idx = np.arange(nu * nv).reshape(nu, nv)
    a = idx[:-1, :-1]
    b = idx[1:, :-1]
    c = idx[1:, 1:]
    dd = idx[:-1, 1:]
    if keep is not None:
        k = np.asarray(keep, dtype=bool)
        a, b, c, dd = a[k], b[k], c[k], dd[k]
    a, b, c, dd = a.ravel(), b.ravel(), c.ravel(), dd.ravel()
    if flip:
        tris = np.concatenate([np.stack([a, c, b], 1), np.stack([a, dd, c], 1)])
    else:
        tris = np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, dd], 1)])
    if region is not None:
        au, av = region.uv(ru, rv)
    else:
        au, av = ru, rv
    uv = np.stack([au, av], axis=-1).reshape(-1, 2)
    col = None
    if vcol is not None:
        col = np.broadcast_to(np.asarray(vcol(U, V), dtype=np.float64), U.shape).reshape(-1)
    return clean_part(Part(P.reshape(-1, 3), N.reshape(-1, 3), uv, tris, col))


def strip_part(region, A, B, nA, nB, uA, uB, flip=False, closed=False, vcol=None):
    """Quad strip between polylines A and B (n,3) with normals and region params uA/uB (n,2)."""
    A = np.asarray(A, dtype=np.float64)
    B = np.asarray(B, dtype=np.float64)
    n = len(A)
    verts = np.concatenate([A, B])
    normals = np.concatenate([nA, nB])
    ruv = np.concatenate([uA, uB])
    au, av = region.uv(ruv[:, 0], ruv[:, 1])
    i = np.arange(n - 1)
    a, b, c, d = i, i + 1, i + 1 + n, i + n
    if closed:
        a = np.append(a, n - 1)
        b = np.append(b, 0)
        c = np.append(c, n)
        d = np.append(d, 2 * n - 1)
    if flip:
        tris = np.concatenate([np.stack([a, c, b], 1), np.stack([a, d, c], 1)])
    else:
        tris = np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, d], 1)])
    col = None
    if vcol is not None:
        col = np.broadcast_to(np.asarray(vcol, dtype=np.float64), (2 * n,))
    return clean_part(Part(verts, normals, np.stack([au, av], 1), tris, col))


def mesh_part(region, verts, normals, ruv, tris, vcol=None):
    ruv = np.asarray(ruv, dtype=np.float64)
    au, av = region.uv(ruv[:, 0], ruv[:, 1])
    return clean_part(Part(verts, normals, np.stack([au, av], 1), tris, vcol))


# --------------------------------------------------------------------------- transforms / posing

def rot_x(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]], dtype=np.float64)


def rot_y(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]], dtype=np.float64)


def rot_z(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]], dtype=np.float64)


def settle(part, M0=None, search=1.0, steps=41, sink=0.0):
    """Find a nearby resting pose (lowest centroid over small pitch and roll changes), then put the lowest
    point at z = -sink and the bounding-box centre at the origin in x and y. Returns a new Part."""
    M0 = np.eye(3) if M0 is None else np.asarray(M0, dtype=np.float64)
    v = part.verts @ M0.T
    c = v.mean(axis=0)
    best = (1e9, np.eye(3))
    if search > 0:
        angs = np.linspace(-search, search, steps)
        for ax in angs:
            Rx = rot_x(ax)
            for ay in angs:
                R = rot_y(ay) @ Rx
                z = v @ R[2]
                hgt = float(c @ R[2] - z.min())
                # tiny bias toward the starting pose so flat minima stay put
                hgt += 1e-5 * (ax * ax + ay * ay)
                if hgt < best[0]:
                    best = (hgt, R)
    M = best[1] @ M0
    out = part.transformed(M)
    lo, hi = out.verts.min(axis=0), out.verts.max(axis=0)
    t = np.array([-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2] - sink])
    return out.transformed(None, t)


def ground(part, sink=0.0):
    lo, hi = part.verts.min(axis=0), part.verts.max(axis=0)
    t = np.array([-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2] - sink])
    return part.transformed(None, t)


# --------------------------------------------------------------------------- curves

def catmull(points, closed=False):
    """Interpolating Catmull-Rom spline through points (n, d). Returns f(t) for t in 0..1 (chord-length
    parametrised) and the knot parameters."""
    pts = np.asarray(points, dtype=np.float64)
    n = len(pts)
    if closed:
        seg = np.linalg.norm(np.roll(pts, -1, axis=0) - pts, axis=1)
        knots = np.concatenate([[0], np.cumsum(seg)])
        knots /= knots[-1]
        nseg = n
    else:
        seg = np.linalg.norm(pts[1:] - pts[:-1], axis=1)
        knots = np.concatenate([[0], np.cumsum(seg)])
        knots /= knots[-1]
        nseg = n - 1

    def f(t):
        t = np.asarray(t, dtype=np.float64)
        tt = np.mod(t, 1.0) if closed else np.clip(t, 0.0, 1.0)
        k = np.clip(np.searchsorted(knots, tt, side="right") - 1, 0, nseg - 1)
        lt = (tt - knots[k]) / np.maximum(knots[k + 1] - knots[k], 1e-12)
        if closed:
            i0, i1, i2, i3 = (k - 1) % n, k % n, (k + 1) % n, (k + 2) % n
        else:
            i0, i1 = np.clip(k - 1, 0, n - 1), k
            i2, i3 = np.clip(k + 1, 0, n - 1), np.clip(k + 2, 0, n - 1)
        p0, p1, p2, p3 = pts[i0], pts[i1], pts[i2], pts[i3]
        lt = lt[..., None]
        return 0.5 * ((2 * p1) + (-p0 + p2) * lt + (2 * p0 - 5 * p1 + 4 * p2 - p3) * lt ** 2
                      + (-p0 + 3 * p1 - 3 * p2 + p3) * lt ** 3)

    return f, knots


def polyline_frames(pts, up=(0, 0, 1)):
    """Tangent, normal, binormal along a polyline using parallel transport."""
    pts = np.asarray(pts, dtype=np.float64)
    n = len(pts)
    T = np.zeros_like(pts)
    T[1:-1] = pts[2:] - pts[:-2]
    T[0] = pts[1] - pts[0]
    T[-1] = pts[-1] - pts[-2]
    T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-12)
    N = np.zeros_like(pts)
    up = np.asarray(up, dtype=np.float64)
    n0 = up - T[0] * (up @ T[0])
    if np.linalg.norm(n0) < 1e-6:
        n0 = np.array([1.0, 0, 0]) - T[0] * T[0][0]
    N[0] = n0 / np.linalg.norm(n0)
    for i in range(1, n):
        v = N[i - 1] - T[i] * (N[i - 1] @ T[i])
        ln = np.linalg.norm(v)
        N[i] = v / ln if ln > 1e-9 else N[i - 1]
    B = np.cross(T, N)
    return T, N, B


def tube_part(region, pts, radius, sides=4, u0=0.0, u1=1.0, v0=0.0, v1=1.0, vcol=None, up=(0, 0, 1),
              cap_end=False, twist=0.0, vrepeat=None):
    """Tube along a polyline. Region u runs along the tube (u0..u1), v around (v0..v1)."""
    pts = np.asarray(pts, dtype=np.float64)
    n = len(pts)
    rad = np.broadcast_to(np.asarray(radius, dtype=np.float64), (n,))
    T, N, B = polyline_frames(pts, up)
    seg = np.linalg.norm(pts[1:] - pts[:-1], axis=1)
    s = np.concatenate([[0], np.cumsum(seg)])
    s = s / max(s[-1], 1e-12)
    ang = np.linspace(0, 2 * math.pi, sides + 1)
    verts = np.zeros((n, sides + 1, 3))
    norms = np.zeros((n, sides + 1, 3))
    for j, a in enumerate(ang):
        aa = a + twist * s
        d = N * np.cos(aa)[:, None] + B * np.sin(aa)[:, None]
        verts[:, j] = pts + d * rad[:, None]
        norms[:, j] = d
    ru = u0 + (u1 - u0) * s
    if vrepeat is not None:
        ru = u0 + np.mod(s * vrepeat, 1.0) * (u1 - u0)
    RU = np.repeat(ru[:, None], sides + 1, axis=1)
    RV = np.repeat((v0 + (v1 - v0) * np.linspace(0, 1, sides + 1))[None, :], n, axis=0)
    au, av = region.uv(RU, RV)
    idx = np.arange(n * (sides + 1)).reshape(n, sides + 1)
    a = idx[:-1, :-1].ravel()
    b = idx[1:, :-1].ravel()
    c = idx[1:, 1:].ravel()
    d = idx[:-1, 1:].ravel()
    tris = [np.stack([a, b, c], 1), np.stack([a, c, d], 1)]
    V = verts.reshape(-1, 3)
    Nn = norms.reshape(-1, 3)
    UV = np.stack([au.ravel(), av.ravel()], 1)
    col = None
    if vcol is not None:
        col = np.repeat(np.broadcast_to(np.asarray(vcol, dtype=np.float64), (n,))[:, None], sides + 1, axis=1).ravel()
    part = Part(V, Nn, UV, np.concatenate(tris), col)
    if cap_end:
        # fan caps at both ends
        extra_v, extra_n, extra_uv, extra_t, extra_c = [], [], [], [], []
        base = len(V)
        for end, sign in ((0, -1.0), (n - 1, 1.0)):
            ring = verts[end, :sides]
            cidx = base + len(extra_v)
            extra_v.append(pts[end])
            extra_n.append(T[end] * sign)
            cu, cv = region.uv(ru[end], (v0 + v1) / 2)
            extra_uv.append([cu, cv])
            if col is not None:
                extra_c.append(col[end * (sides + 1)])
            for j in range(sides):
                extra_v.append(ring[j])
                extra_n.append(T[end] * sign)
                extra_uv.append([au[end, j], av[end, j]])
                if col is not None:
                    extra_c.append(col[end * (sides + 1)])
            for j in range(sides):
                i0 = cidx + 1 + j
                i1 = cidx + 1 + (j + 1) % sides
                extra_t.append([cidx, i0, i1] if sign < 0 else [cidx, i1, i0])
        part = Part(np.concatenate([V, np.array(extra_v)]), np.concatenate([Nn, np.array(extra_n)]),
                    np.concatenate([UV, np.array(extra_uv)]), np.concatenate([part.tris, np.array(extra_t)]),
                    None if col is None else np.concatenate([col, np.array(extra_c)]))
    # tube_part triangles are wound for outward normals when (N, B, T) is right handed
    return clean_part(fix_winding(part))


def fix_winding(part):
    """Flip triangles whose geometric normal disagrees with the vertex normals."""
    v, t = part.verts, part.tris
    gn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    vn = part.normals[t].sum(axis=1)
    bad = (gn * vn).sum(axis=1) < 0
    t = t.copy()
    t[bad] = t[bad][:, ::-1]
    return Part(v, part.normals, part.uvs, t, part.vcol)


def ribbon_part(region, pts, width, normal, u0=0.0, u1=1.0, v0=0.0, v1=1.0, across=1, fold=0.0, vcol=None,
                twist=None, double=False, swap=False):
    """Flat or V-folded ribbon along a polyline. `normal` (n,3) or (3,) is the face normal direction.
    Region u runs along (u0..u1), v across (v0..v1). fold lifts the two edges along the normal (meters)."""
    pts = np.asarray(pts, dtype=np.float64)
    n = len(pts)
    wid = np.broadcast_to(np.asarray(width, dtype=np.float64), (n,))
    T = np.zeros_like(pts)
    T[1:-1] = pts[2:] - pts[:-2]
    T[0] = pts[1] - pts[0]
    T[-1] = pts[-1] - pts[-2]
    T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-12)
    Nn = np.broadcast_to(np.asarray(normal, dtype=np.float64), pts.shape).copy()
    Nn -= T * (Nn * T).sum(axis=1, keepdims=True)
    Nn /= np.maximum(np.linalg.norm(Nn, axis=1, keepdims=True), 1e-12)
    S = np.cross(T, Nn)
    if twist is not None:
        tw = np.broadcast_to(np.asarray(twist, dtype=np.float64), (n,))
        c, s_ = np.cos(tw)[:, None], np.sin(tw)[:, None]
        S, Nn = S * c + Nn * s_, Nn * c - S * s_
    seg = np.linalg.norm(pts[1:] - pts[:-1], axis=1)
    s = np.concatenate([[0], np.cumsum(seg)])
    s = s / max(s[-1], 1e-12)
    m = across + 1
    xs = np.linspace(-0.5, 0.5, m)
    foldv = np.broadcast_to(np.asarray(fold, dtype=np.float64), (n,))
    verts = np.zeros((n, m, 3))
    norms = np.zeros((n, m, 3))
    for j, x in enumerate(xs):
        lift = foldv * (abs(x) * 2.0)
        verts[:, j] = pts + S * (x * wid)[:, None] + Nn * lift[:, None]
        slope = np.where(wid > 1e-9, foldv * 2.0 / np.maximum(wid, 1e-9), 0.0) * np.sign(x)
        nn = Nn - S * slope[:, None]
        norms[:, j] = nn / np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-12)
    RU = np.repeat((u0 + (u1 - u0) * s)[:, None], m, axis=1)
    RV = np.repeat((v0 + (v1 - v0) * np.linspace(0, 1, m))[None, :], n, axis=0)
    au, av = region.uv(RV, RU) if swap else region.uv(RU, RV)  # swap: the sprite's V axis runs along the ribbon
    idx = np.arange(n * m).reshape(n, m)
    a = idx[:-1, :-1].ravel()
    b = idx[1:, :-1].ravel()
    c = idx[1:, 1:].ravel()
    d = idx[:-1, 1:].ravel()
    tris = np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, d], 1)])
    col = None
    if vcol is not None:
        col = np.repeat(np.broadcast_to(np.asarray(vcol, dtype=np.float64), (n,))[:, None], m, axis=1).ravel()
    part = fix_winding(Part(verts.reshape(-1, 3), norms.reshape(-1, 3), np.stack([au.ravel(), av.ravel()], 1), tris, col))
    if double:
        back = Part(part.verts, -part.normals, part.uvs, part.tris[:, ::-1], part.vcol)
        part = merge_parts([part, back])
    return clean_part(part)


# --------------------------------------------------------------------------- Blender side

class Prop:
    def __init__(self, name, part, atlas, size_note="", alpha=False, double_sided=False, notes=""):
        self.name = name
        self.part = part
        self.atlas = atlas
        self.size_note = size_note
        self.alpha = alpha
        self.double_sided = double_sided
        self.notes = notes
        self.obj = None

    @property
    def ntris(self):
        return self.part.ntris

    @property
    def dims(self):
        lo, hi = self.part.verts.min(axis=0), self.part.verts.max(axis=0)
        return hi - lo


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
        im = bpy.data.images.load(path, check_existing=False)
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
    # occlusion: the glTF exporter looks for this group node
    gname = "glTF Material Output"
    grp = bpy.data.node_groups.get(gname)
    if grp is None:
        grp = bpy.data.node_groups.new(gname, "ShaderNodeTree")
        grp.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
        grp.nodes.new("NodeGroupInput")
    gn = nt.nodes.new("ShaderNodeGroup")
    gn.node_tree = grp
    nt.links.new(sep.outputs["Red"], gn.inputs["Occlusion"])
    mat.use_backface_culling = not double_sided
    return mat


def build_object(prop, material, collection):
    part = prop.part
    me = bpy.data.meshes.new(prop.name)
    me.from_pydata(part.verts.tolist(), [], part.tris.tolist())
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    uvl = me.uv_layers.new(name="UVMap")
    loops = part.tris.ravel()
    uvl.data.foreach_set("uv", part.uvs[loops].ravel())
    if part.vcol is not None:
        ca = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
        rgba = np.ones((len(part.verts), 4))
        rgba[:, 0] = np.clip(part.vcol, 0, 1)
        rgba[:, 1] = 0.0
        rgba[:, 2] = 0.0
        ca.data.foreach_set("color", rgba.ravel())
    me.update()
    me.normals_split_custom_set_from_vertices(part.normals.tolist())
    me.materials.append(material)
    obj = bpy.data.objects.new(prop.name, me)
    collection.objects.link(obj)
    prop.obj = obj
    return obj
