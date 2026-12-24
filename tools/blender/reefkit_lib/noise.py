"""Small numpy noise and color helpers for the reef kit (2D, optionally periodic)."""
import numpy as np

F = np.float32


def _h(ix, iy, seed):
    with np.errstate(over="ignore"):
        h = ix.astype(np.int64).astype(np.uint32) * np.uint32(0x8DA6B343)
        h ^= iy.astype(np.int64).astype(np.uint32) * np.uint32(0xD8163841)
        h ^= np.uint32((int(seed) * 0x9E3779B1 + 0x7F4A7C15) & 0xFFFFFFFF)
        h ^= h >> np.uint32(16)
        h *= np.uint32(0x7FEB352D)
        h ^= h >> np.uint32(15)
        h *= np.uint32(0x846CA68B)
        h ^= h >> np.uint32(16)
    return h


def hash01(ix, iy=0, seed=0):
    ix, iy = np.broadcast_arrays(np.asarray(ix), np.asarray(iy))
    return _h(ix, iy, seed).astype(F) * F(1.0 / 4294967296.0)


def gnoise(x, y, seed=0, px=0, py=0):
    """Gradient noise, about -1..1. px, py: lattice period (0 = none)."""
    x = np.asarray(x, dtype=F)
    y = np.asarray(y, dtype=F)
    x, y = np.broadcast_arrays(x, y)
    ix = np.floor(x).astype(np.int64)
    iy = np.floor(y).astype(np.int64)
    fx = x - ix
    fy = y - iy
    ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10)
    uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
    res = np.zeros(x.shape, dtype=F)
    for dx in (0, 1):
        for dy in (0, 1):
            cx, cy = ix + dx, iy + dy
            if px:
                cx = np.mod(cx, px)
            if py:
                cy = np.mod(cy, py)
            h = _h(cx, cy, seed)
            a = h.astype(F) * F(6.2831853 / 4294967296.0)
            d = np.cos(a) * (fx - dx) + np.sin(a) * (fy - dy)
            w = (ux if dx else 1 - ux) * (uy if dy else 1 - uy)
            res += (w * d).astype(F)
    return res * F(1.6)


def fbm(x, y, octaves=4, seed=0, px=0, py=0, gain=0.5, lac=2.0):
    x = np.asarray(x, dtype=F)
    y = np.asarray(y, dtype=F)
    s = 0.0
    a, f, tot = 1.0, 1.0, 0.0
    for o in range(octaves):
        s = s + F(a) * gnoise(x * F(f), y * F(f), seed + o * 131, int(round(px * f)), int(round(py * f)))
        tot += a
        a *= gain
        f *= lac
    return s / F(tot)


def worley(x, y, seed=0, px=0, py=0, jitter=1.0):
    """Cellular noise: returns F1, F2, id01 of the nearest feature point."""
    x = np.asarray(x, dtype=F)
    y = np.asarray(y, dtype=F)
    x, y = np.broadcast_arrays(x, y)
    ix = np.floor(x).astype(np.int64)
    iy = np.floor(y).astype(np.int64)
    fx = x - ix
    fy = y - iy
    d1 = np.full(x.shape, 9.0, dtype=F)
    d2 = np.full(x.shape, 9.0, dtype=F)
    id1 = np.zeros(x.shape, dtype=F)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            cx, cy = ix + dx, iy + dy
            if px:
                cx = np.mod(cx, px)
            if py:
                cy = np.mod(cy, py)
            h = _h(cx, cy, seed)
            ox = (h & np.uint32(0xFFFF)).astype(F) * F(1 / 65535.0)
            oy = ((h >> np.uint32(16)) & np.uint32(0xFFFF)).astype(F) * F(1 / 65535.0)
            vx = dx + 0.5 + (ox - 0.5) * jitter - fx
            vy = dy + 0.5 + (oy - 0.5) * jitter - fy
            d = np.sqrt(vx * vx + vy * vy).astype(F)
            closer = d < d1
            d2 = np.where(closer, d1, np.minimum(d2, d))
            hid = _h(h, h >> np.uint32(7), 7).astype(F) * F(1.0 / 4294967296.0)
            id1 = np.where(closer, hid, id1)
            d1 = np.where(closer, d, d1)
    return d1, d2, id1


def sstep(e0, e1, x):
    t = np.clip((np.asarray(x, dtype=F) - e0) / (e1 - e0 + 1e-20), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    """Blend; a scalar field t is applied to colors (last axis 3) without needing [..., None]."""
    a = np.asarray(a, dtype=F)
    b = np.asarray(b, dtype=F)
    t = np.asarray(t, dtype=F)
    col = (a.ndim >= 1 and a.shape[-1] == 3) or (b.ndim >= 1 and b.shape[-1] == 3)
    if col and (t.ndim == 0 or t.shape[-1] != 3 or t.ndim < max(a.ndim, b.ndim)):
        if t.ndim >= 1:
            t = t[..., None]
    return a * (1 - t) + b * t


def hexc(s):
    s = s.lstrip("#")
    return np.array([int(s[i:i + 2], 16) / 255.0 for i in (0, 2, 4)], dtype=F)


def ramp(t, stops):
    """Piecewise linear color ramp. stops: [(pos, '#hex' or rgb), ...]."""
    t = np.asarray(t, dtype=F)
    pos = [s[0] for s in stops]
    cols = [hexc(s[1]) if isinstance(s[1], str) else np.asarray(s[1], dtype=F) for s in stops]
    out = np.empty(t.shape + (3,), dtype=F)
    out[...] = cols[0]
    for i in range(len(stops) - 1):
        k = np.clip((t - pos[i]) / max(pos[i + 1] - pos[i], 1e-9), 0, 1)[..., None]
        seg = cols[i] * (1 - k) + cols[i + 1] * k
        out = np.where((t >= pos[i])[..., None], seg, out)
    return out


def seg_dist(X, Y, ax, ay, bx, by):
    """Distance from points to segment a-b and the parameter along it."""
    dx, dy = bx - ax, by - ay
    L2 = dx * dx + dy * dy + 1e-20
    t = np.clip(((X - ax) * dx + (Y - ay) * dy) / L2, 0, 1)
    return np.hypot(X - (ax + t * dx), Y - (ay + t * dy)), t
