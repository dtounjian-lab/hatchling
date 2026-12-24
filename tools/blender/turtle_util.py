# Shared helpers for turtle_parts.py: math, splines, noise, Voronoi, UV rasterizer, PNG writer.
# Pure numpy so it runs inside Blender's bundled Python.
import math
import os
import struct
import subprocess
import zlib

import numpy as np

F = np.float32


def smoothstep(a, b, x):
    t = np.clip((np.asarray(x, dtype=np.float64) - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def lerp(a, b, t):
    return a + (b - a) * t


def gauss(x, w):
    return np.exp(-(np.asarray(x) / w) ** 2)


def normalize(v, axis=-1):
    n = np.sqrt((v * v).sum(axis=axis, keepdims=True))
    return v / np.maximum(n, 1e-20)


def pchip(xk, yk, x):
    """Monotone cubic interpolation through (xk, yk), clamped outside."""
    xk = np.asarray(xk, dtype=np.float64)
    yk = np.asarray(yk, dtype=np.float64)
    x = np.asarray(x, dtype=np.float64)
    h = np.diff(xk)
    d = np.diff(yk) / h
    m = np.zeros_like(xk)
    for k in range(1, len(xk) - 1):
        if d[k - 1] * d[k] > 0:
            w1 = 2 * h[k] + h[k - 1]
            w2 = h[k] + 2 * h[k - 1]
            m[k] = (w1 + w2) / (w1 / d[k - 1] + w2 / d[k])
    m[0] = d[0]
    m[-1] = d[-1]
    xc = np.clip(x, xk[0], xk[-1])
    i = np.clip(np.searchsorted(xk, xc, side='right') - 1, 0, len(xk) - 2)
    t = (xc - xk[i]) / h[i]
    t2, t3 = t * t, t * t * t
    return ((2 * t3 - 3 * t2 + 1) * yk[i] + (t3 - 2 * t2 + t) * h[i] * m[i]
            + (-2 * t3 + 3 * t2) * yk[i + 1] + (t3 - t2) * h[i] * m[i + 1])


def pchip_periodic_half(sk, yk, s):
    """Even, period-1 function given on s in [0, 0.5] (mirror symmetric about 0 and 0.5)."""
    s = np.mod(np.asarray(s, dtype=np.float64), 1.0)
    s = np.where(s > 0.5, 1.0 - s, s)
    return pchip(sk, yk, s)


def catmull_closed(pts, per_seg=40):
    """Closed centripetal-ish Catmull-Rom through pts (N,2). Returns dense polyline (N*per_seg, 2)."""
    P = np.asarray(pts, dtype=np.float64)
    n = len(P)
    t = np.linspace(0, 1, per_seg, endpoint=False)[:, None]
    out = []
    for i in range(n):
        p0, p1, p2, p3 = P[(i - 1) % n], P[i], P[(i + 1) % n], P[(i + 2) % n]
        a = 2 * p1
        b = p2 - p0
        c = 2 * p0 - 5 * p1 + 4 * p2 - p3
        d = -p0 + 3 * p1 - 3 * p2 + p3
        out.append(0.5 * (a + b * t + c * t * t + d * t * t * t))
    return np.concatenate(out, axis=0)


def catmull_open(pts, per_seg=24):
    P = np.asarray(pts, dtype=np.float64)
    P = np.concatenate([2 * P[:1] - P[1:2], P, 2 * P[-1:] - P[-2:-1]], axis=0)
    t = np.linspace(0, 1, per_seg, endpoint=False)[:, None]
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        out.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                          + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t))
    out.append(P[-2:-1])
    return np.concatenate(out, axis=0)


class ClosedCurve:
    """Closed 2D curve parametrized by arc-length fraction s in [0,1)."""

    def __init__(self, dense):
        self.p = np.asarray(dense, dtype=np.float64)
        seg = np.roll(self.p, -1, axis=0) - self.p
        ln = np.sqrt((seg * seg).sum(1))
        self.cum = np.concatenate([[0.0], np.cumsum(ln)])
        self.length = self.cum[-1]

    def at(self, s):
        s = np.mod(np.asarray(s, dtype=np.float64), 1.0) * self.length
        i = np.clip(np.searchsorted(self.cum, s, side='right') - 1, 0, len(self.p) - 1)
        t = (s - self.cum[i]) / np.maximum(self.cum[i + 1] - self.cum[i], 1e-12)
        a = self.p[i]
        b = self.p[(i + 1) % len(self.p)]
        return a + (b - a) * t[..., None]

    def tangent(self, s, eps=2e-3):
        return normalize(self.at(np.asarray(s) + eps) - self.at(np.asarray(s) - eps))


# ---------------------------------------------------------------- noise
def _hash(ix, iy, iz, seed):
    with np.errstate(over='ignore'):
        ix, iy, iz = (np.atleast_1d(np.asarray(v)).astype(np.int64).astype(np.uint32) for v in (ix, iy, iz))
        h = (ix * np.uint32(374761393) + iy * np.uint32(668265263)
             + iz * np.uint32(2246822519) + np.uint32((seed * 3266489917) & 0xFFFFFFFF))
        h = (h ^ (h >> np.uint32(13))) * np.uint32(1274126177)
        h = h ^ (h >> np.uint32(16))
    return h.astype(np.float64) / 4294967296.0


def hash1(i, seed=0):
    i = np.asarray(i)
    out = _hash(i, np.zeros_like(i), np.zeros_like(i), seed)
    return out.reshape(i.shape) if i.ndim else out[0]


def vnoise(P, freq=1.0, seed=0):
    """Value noise in [0,1]. P (...,3) or (...,2)."""
    P = np.asarray(P, dtype=np.float64) * freq
    if P.shape[-1] == 2:
        P = np.concatenate([P, np.zeros(P.shape[:-1] + (1,))], axis=-1)
    with np.errstate(over='ignore'):
        i = np.floor(P).astype(np.int64)
        f = P - i
        u = f * f * (3 - 2 * f)
        ix, iy, iz = i[..., 0], i[..., 1], i[..., 2]
        out = 0.0
        for dx in (0, 1):
            wx = u[..., 0] if dx else 1 - u[..., 0]
            for dy in (0, 1):
                wy = u[..., 1] if dy else 1 - u[..., 1]
                for dz in (0, 1):
                    wz = u[..., 2] if dz else 1 - u[..., 2]
                    out = out + wx * wy * wz * _hash(ix + dx, iy + dy, iz + dz, seed)
    return out


def fbm(P, freq=1.0, octaves=4, seed=0, gain=0.5, lac=2.03):
    a, s, n = 1.0, 0.0, 0.0
    for o in range(octaves):
        s = s + a * vnoise(P, freq * lac ** o, seed + 17 * o)
        n += a
        a *= gain
    return s / n


# ---------------------------------------------------------------- Voronoi over an explicit seed set
def voronoi(P, seeds, reach, weight=None, chunk=150000):
    """Two best seeds for every point under the power distance d^2 - weight (weight 0 = plain Voronoi).
    P (N,3), seeds (M,3), reach (M,) or scalar: radius inside which a seed can matter.
    Returns id1, s1, id2, s2 (id -1 / score inf where nothing is in reach)."""
    P = np.asarray(P, dtype=np.float32)
    S = np.asarray(seeds, dtype=np.float32)
    M = len(S)
    reach = np.broadcast_to(np.asarray(reach, dtype=np.float32), (M,))
    Wt = np.zeros(M, np.float32) if weight is None else np.asarray(weight, dtype=np.float32)
    cs = float(max(np.median(reach) * 0.7, 1e-4))
    lo = np.minimum(P.min(0), S.min(0)) - cs
    hi = np.maximum(P.max(0), S.max(0)) + cs
    dims = np.maximum(np.ceil((hi - lo) / cs).astype(np.int64), 1)
    while dims.prod() > 4_000_000:
        cs *= 1.3
        dims = np.maximum(np.ceil((hi - lo) / cs).astype(np.int64), 1)
    pc = np.clip(np.floor((P - lo) / cs).astype(np.int64), 0, dims - 1)
    key = (pc[:, 0] * dims[1] + pc[:, 1]) * dims[2] + pc[:, 2]
    used = set(np.unique(key).tolist())
    cells = {}
    for i in range(M):
        a = np.clip(np.floor((S[i] - reach[i] - lo) / cs).astype(np.int64), 0, dims - 1)
        b = np.clip(np.floor((S[i] + reach[i] - lo) / cs).astype(np.int64), 0, dims - 1)
        for x in range(a[0], b[0] + 1):
            for y in range(a[1], b[1] + 1):
                kxy = (x * dims[1] + y) * dims[2]
                for z in range(a[2], b[2] + 1):
                    if (kxy + z) in used:
                        cells.setdefault(kxy + z, []).append(i)
    N = len(P)
    id1 = np.full(N, -1, np.int32)
    id2 = np.full(N, -1, np.int32)
    s1 = np.full(N, np.inf, np.float32)
    s2 = np.full(N, np.inf, np.float32)
    order = np.argsort(key, kind='stable')
    ks = key[order]
    bounds = np.flatnonzero(np.diff(ks)) + 1
    starts = np.concatenate([[0], bounds])
    ends = np.concatenate([bounds, [N]])
    groups = {}
    for a, b in zip(starts, ends):
        c = cells.get(int(ks[a]))
        if c:
            groups.setdefault(len(c), []).append((a, b, c))
    for k, lst in groups.items():
        idx = np.concatenate([order[a:b] for a, b, _ in lst])
        cand = np.concatenate([np.broadcast_to(np.asarray(c, np.int32), (b - a, k)) for a, b, c in lst], axis=0)
        step = max(1, chunk // max(k, 1) * 8)
        for c0 in range(0, len(idx), step):
            ii = idx[c0:c0 + step]
            cc = cand[c0:c0 + step]
            d = ((P[ii][:, None, :] - S[cc]) ** 2).sum(-1) - Wt[cc]
            r = np.arange(len(ii))
            if k == 1:
                id1[ii] = cc[:, 0]
                s1[ii] = d[:, 0]
                continue
            part = np.argpartition(d, 1, axis=1)[:, :2]
            da = np.take_along_axis(d, part, 1)
            sw = da[:, 0] > da[:, 1]
            p0 = np.where(sw, part[:, 1], part[:, 0])
            p1 = np.where(sw, part[:, 0], part[:, 1])
            id1[ii] = cc[r, p0]
            s1[ii] = d[r, p0]
            id2[ii] = cc[r, p1]
            s2[ii] = d[r, p1]
    return id1, s1, id2, s2


def voronoi_edge(seeds, id1, s1, id2, s2):
    """Distance from each point to the (power) bisector between its two best seeds."""
    S = np.asarray(seeds, dtype=np.float32)
    ok = (id1 >= 0) & (id2 >= 0)
    e = np.full(len(s1), 1e3, np.float32)
    sep = np.sqrt(((S[id1[ok]] - S[id2[ok]]) ** 2).sum(-1))
    e[ok] = (s2[ok] - s1[ok]) / (2 * np.maximum(sep, 1e-6))
    return e


# ---------------------------------------------------------------- polygons (2D)
def poly_sdf(pts, poly, seam=None):
    """pts (N,2), poly (K,2) closed. Returns (inside bool, distance to the nearest edge flagged in seam)."""
    poly = np.asarray(poly, dtype=np.float64)
    K = len(poly)
    x, y = pts[:, 0], pts[:, 1]
    inside = np.zeros(len(pts), bool)
    dmin = np.full(len(pts), 1e9)
    for i in range(K):
        a = poly[i]
        b = poly[(i + 1) % K]
        cond = (a[1] > y) != (b[1] > y)
        with np.errstate(divide='ignore', invalid='ignore'):
            xi = a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1])
        inside ^= cond & (x < xi)
        if seam is None or seam[i]:
            e = b - a
            l2 = max(float(e @ e), 1e-18)
            t = np.clip(((x - a[0]) * e[0] + (y - a[1]) * e[1]) / l2, 0, 1)
            d = np.hypot(x - (a[0] + t * e[0]), y - (a[1] + t * e[1]))
            dmin = np.minimum(dmin, d)
    return inside, dmin


def poly_gauge(pts, poly, center):
    """Minkowski gauge of a (roughly star-shaped) polygon about center: 0 at center, 1 on the boundary."""
    poly = np.asarray(poly, dtype=np.float64)
    c = np.asarray(center, dtype=np.float64)
    K = len(poly)
    g = np.zeros(len(pts))
    px, py = pts[:, 0] - c[0], pts[:, 1] - c[1]
    for i in range(K):
        a = poly[i] - c
        b = poly[(i + 1) % K] - c
        e = b - a
        n = np.array([e[1], -e[0]])
        den = n @ a
        if abs(den) < 1e-12:
            continue
        g = np.maximum(g, (px * n[0] + py * n[1]) / den)
    return g


# ---------------------------------------------------------------- blur (normalized, box x3 ~ gaussian)
def _box1(a, r, axis):
    if r < 1:
        return a
    a = np.moveaxis(a, axis, 0)
    n = a.shape[0]
    pad = np.concatenate([np.repeat(a[:1], r + 1, 0), a, np.repeat(a[-1:], r, 0)], axis=0)
    c = np.cumsum(pad, axis=0, dtype=np.float64)
    out = (c[2 * r + 1:2 * r + 1 + n] - c[:n]) / (2 * r + 1)
    return np.moveaxis(out, 0, axis)


def blur(img, sigma, mask=None):
    r = max(int(round(sigma * 0.94)), 1)
    a = img.astype(np.float64)
    if mask is not None:
        m = mask.astype(np.float64)
        a = a * m
        for _ in range(3):
            a = _box1(_box1(a, r, 0), r, 1)
            m = _box1(_box1(m, r, 0), r, 1)
        return a / np.maximum(m, 1e-6)
    for _ in range(3):
        a = _box1(_box1(a, r, 0), r, 1)
    return a


# ---------------------------------------------------------------- UV rasterizer
def rasterize(uv, res, margin):
    """uv (T,3,2) in 0..1 (v up). Returns tri (res,res) int32 (-1 = empty), bary (res,res,3) float32,
    dist (res,res) float32: 0 inside a triangle, else distance in texels (up to margin)."""
    tri_img = np.full((res, res), -1, np.int32)
    bary = np.zeros((res, res, 3), np.float32)
    dbuf = np.full((res, res), float(margin), np.float32)
    px = uv.astype(np.float64) * res
    for t in range(len(px)):
        a, b, c = px[t]
        area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(area) < 1e-9:
            continue
        x0 = max(int(math.floor(min(a[0], b[0], c[0]) - margin - 0.5)), 0)
        x1 = min(int(math.ceil(max(a[0], b[0], c[0]) + margin + 0.5)), res)
        y0 = max(int(math.floor(min(a[1], b[1], c[1]) - margin - 0.5)), 0)
        y1 = min(int(math.ceil(max(a[1], b[1], c[1]) + margin + 0.5)), res)
        if x1 <= x0 or y1 <= y0:
            continue
        xs = np.arange(x0, x1) + 0.5
        ys = np.arange(y0, y1) + 0.5
        X, Y = np.meshgrid(xs, ys)
        w0 = ((b[0] - X) * (c[1] - Y) - (b[1] - Y) * (c[0] - X)) / area
        w1 = ((c[0] - X) * (a[1] - Y) - (c[1] - Y) * (a[0] - X)) / area
        w2 = 1.0 - w0 - w1
        # signed distance (texels) to each edge line; positive inside
        aa = abs(area)
        d0 = w0 * aa / max(math.hypot(c[0] - b[0], c[1] - b[1]), 1e-9)
        d1 = w1 * aa / max(math.hypot(a[0] - c[0], a[1] - c[1]), 1e-9)
        d2 = w2 * aa / max(math.hypot(b[0] - a[0], b[1] - a[1]), 1e-9)
        d = np.maximum(-np.minimum(np.minimum(d0, d1), d2), 0.0)
        cur = dbuf[y0:y1, x0:x1]
        m = (d < cur) | ((d <= 0) & (cur > 0))
        if not m.any():
            continue
        cur[m] = d[m]
        tri_img[y0:y1, x0:x1][m] = t
        bw = bary[y0:y1, x0:x1]
        bw[..., 0][m] = w0[m]
        bw[..., 1][m] = w1[m]
        bw[..., 2][m] = w2[m]
    return tri_img, bary, dbuf


# ---------------------------------------------------------------- image io
def write_png(path, arr):
    """arr uint8 (H,W,C) with row 0 at the TOP."""
    arr = np.ascontiguousarray(arr)
    h, w, c = arr.shape
    ct = {1: 0, 3: 2, 4: 6}[c]
    raw = np.concatenate([np.zeros((h, 1), np.uint8), arr.reshape(h, w * c)], axis=1).tobytes()

    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xFFFFFFFF)

    with open(path, 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, ct, 0, 0, 0))
                + chunk(b'IDAT', zlib.compress(raw, 2)) + chunk(b'IEND', b''))


def read_png(path):
    """Minimal 8-bit PNG reader (non-interlaced, RGB/RGBA/gray). Returns (H,W,C) uint8, row 0 at the top."""
    with open(path, 'rb') as f:
        data = f.read()
    pos = 8
    idat = b''
    w = h = ct = 0
    while pos < len(data):
        ln, typ = struct.unpack('>I4s', data[pos:pos + 8])
        body = data[pos + 8:pos + 8 + ln]
        if typ == b'IHDR':
            w, h, bd, ct, _, _, il = struct.unpack('>IIBBBBB', body)
            assert bd == 8 and il == 0, 'unsupported png'
        elif typ == b'IDAT':
            idat += body
        pos += 12 + ln
    c = {0: 1, 2: 3, 6: 4, 4: 2}[ct]
    raw = np.frombuffer(zlib.decompress(idat), np.uint8).reshape(h, 1 + w * c)
    out = np.zeros((h, w * c), np.uint8)
    prev = np.zeros(w * c, np.int32)
    for y in range(h):
        ft = raw[y, 0]
        line = raw[y, 1:].astype(np.int32)
        if ft == 0:
            cur = line
        elif ft == 1:
            cur = line.reshape(w, c).cumsum(0).reshape(-1) & 255
        elif ft == 2:
            cur = (line + prev) & 255
        else:
            cur = np.zeros(w * c, np.int32)
            for i in range(w * c):
                a = cur[i - c] if i >= c else 0
                b = prev[i]
                cc = prev[i - c] if i >= c else 0
                if ft == 3:
                    cur[i] = (line[i] + ((a + b) >> 1)) & 255
                else:
                    p = a + b - cc
                    pa, pb, pc = abs(p - a), abs(p - b), abs(p - cc)
                    pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else cc)
                    cur[i] = (line[i] + pr) & 255
        out[y] = cur
        prev = cur
    return out.reshape(h, w, c)


def cwebp(png, webp, mode):
    """mode 'normal': near-lossless. mode 'mask': lossy color, lossless alpha, RGB kept under alpha 0."""
    if mode == 'normal':
        args = ['cwebp', '-quiet', '-near_lossless', '60', '-q', '100', '-m', '6', png, '-o', webp]
    else:
        args = ['cwebp', '-quiet', '-q', '92', '-m', '6', '-alpha_q', '100', '-exact', '-sharp_yuv', png, '-o', webp]
    subprocess.run(args, check=True)
    return os.path.getsize(webp)


def dwebp_to_array(webp, tmp):
    """Decode a WebP through dwebp's PAM output. Returns (H,W,4) uint8, row 0 at the top."""
    subprocess.run(['dwebp', '-quiet', '-pam', webp, '-o', tmp], check=True)
    with open(tmp, 'rb') as f:
        data = f.read()
    end = data.index(b'ENDHDR\n') + 7
    hdr = dict(l.split(b' ', 1) for l in data[:end].split(b'\n') if b' ' in l)
    w, h, d = int(hdr[b'WIDTH']), int(hdr[b'HEIGHT']), int(hdr[b'DEPTH'])
    return np.frombuffer(data, np.uint8, w * h * d, end).reshape(h, w, d)


def worley(Pw, cell, seed=0, jitter=0.7):
    """Close-packed small scales from a jittered lattice. Returns (edge distance, per-cell hash 0..1, f1)."""
    Pw = np.asarray(Pw, dtype=np.float64)
    n = len(Pw)
    g = np.floor(Pw / cell).astype(np.int64)
    f1 = np.full(n, 9.0)
    f2 = np.full(n, 9.0)
    hid = np.zeros(n)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                cx, cy, cz = g[:, 0] + dx, g[:, 1] + dy, g[:, 2] + dz
                jx = (_hash(cx, cy, cz, seed + 1) - 0.5) * jitter
                jy = (_hash(cx, cy, cz, seed + 2) - 0.5) * jitter
                jz = (_hash(cx, cy, cz, seed + 3) - 0.5) * jitter
                d = np.sqrt((Pw[:, 0] - (cx + 0.5 + jx) * cell) ** 2 + (Pw[:, 1] - (cy + 0.5 + jy) * cell) ** 2
                            + (Pw[:, 2] - (cz + 0.5 + jz) * cell) ** 2)
                closer = d < f1
                f2 = np.where(closer, f1, np.minimum(f2, d))
                hid = np.where(closer, _hash(cx, cy, cz, seed + 4), hid)
                f1 = np.where(closer, d, f1)
    return (f2 - f1) * 0.5, hid, f1
