"""Small numpy noise library (hash based, no dependencies besides numpy)."""
import itertools
import numpy as np

F = np.float32


def _u32(a):
    return np.asarray(a).astype(np.int64).astype(np.uint32)


def hash_u32(ix, iy, iz, seed=0):
    with np.errstate(over="ignore"):
        h = _u32(ix) * np.uint32(0x8DA6B343)
        h = h ^ (_u32(iy) * np.uint32(0xD8163841))
        h = h ^ (_u32(iz) * np.uint32(0xCB1AB31F))
        h = h ^ np.uint32((int(seed) * 0x9E3779B1 + 0x7F4A7C15) & 0xFFFFFFFF)
        h = h ^ (h >> np.uint32(16))
        h = h * np.uint32(0x7FEB352D)
        h = h ^ (h >> np.uint32(15))
        h = h * np.uint32(0x846CA68B)
        h = h ^ (h >> np.uint32(16))
    return h


def hash01(ix, iy=0, iz=0, seed=0):
    ix, iy, iz = np.broadcast_arrays(np.asarray(ix), np.asarray(iy), np.asarray(iz))
    return hash_u32(ix, iy, iz, seed).astype(F) * F(1.0 / 4294967296.0)


def _split(p):
    p = np.asarray(p, dtype=F)
    if p.shape[-1] == 2:
        return p[..., 0], p[..., 1], np.zeros_like(p[..., 0])
    return p[..., 0], p[..., 1], p[..., 2]


def perlin(p, seed=0, period=None):
    """Gradient noise, roughly -1..1. p has shape (..., 2 or 3). period: optional (px, py, pz) lattice period."""
    x, y, z = _split(p)
    ix = np.floor(x).astype(np.int64)
    iy = np.floor(y).astype(np.int64)
    iz = np.floor(z).astype(np.int64)
    fx = x - ix
    fy = y - iy
    fz = z - iz
    ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10)
    uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
    uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10)
    res = np.zeros_like(x, dtype=F)
    for dx, dy, dz in itertools.product((0, 1), repeat=3):
        cx, cy, cz = ix + dx, iy + dy, iz + dz
        if period is not None:
            if period[0]:
                cx = np.mod(cx, period[0])
            if period[1]:
                cy = np.mod(cy, period[1])
            if len(period) > 2 and period[2]:
                cz = np.mod(cz, period[2])
        h = hash_u32(cx, cy, cz, seed)
        gx = (h & np.uint32(1023)).astype(F) * F(1 / 511.5) - 1
        gy = ((h >> np.uint32(10)) & np.uint32(1023)).astype(F) * F(1 / 511.5) - 1
        gz = ((h >> np.uint32(20)) & np.uint32(1023)).astype(F) * F(1 / 511.5) - 1
        d = gx * (fx - dx) + gy * (fy - dy) + gz * (fz - dz)
        w = (ux if dx else 1 - ux) * (uy if dy else 1 - uy) * (uz if dz else 1 - uz)
        res += (w * d).astype(F)
    return res * F(1.25)


def fbm(p, octaves=4, lac=2.0, gain=0.5, seed=0, period=None):
    p = np.asarray(p, dtype=F)
    s = np.zeros(p.shape[:-1], dtype=F)
    a, f, tot = 1.0, 1.0, 0.0
    for o in range(octaves):
        per = None if period is None else tuple(int(round(q * f)) for q in period)
        s += F(a) * perlin(p * F(f), seed + o * 131, per)
        tot += a
        a *= gain
        f *= lac
    return s / F(tot)


def ridged(p, octaves=4, lac=2.0, gain=0.5, seed=0):
    p = np.asarray(p, dtype=F)
    s = np.zeros(p.shape[:-1], dtype=F)
    a, f, tot = 1.0, 1.0, 0.0
    for o in range(octaves):
        n = 1 - np.abs(perlin(p * F(f), seed + o * 131))
        s += F(a) * n * n
        tot += a
        a *= gain
        f *= lac
    return s / F(tot)


def worley(p, seed=0, jitter=1.0):
    """Cellular noise. Returns (F1, F2, id01, cell offset vector to nearest point)."""
    x, y, z = _split(p)
    two_d = np.asarray(p).shape[-1] == 2
    ix = np.floor(x).astype(np.int64)
    iy = np.floor(y).astype(np.int64)
    iz = np.floor(z).astype(np.int64)
    fx = x - ix
    fy = y - iy
    fz = z - iz
    d1 = np.full(x.shape, 9.0, dtype=F)
    d2 = np.full(x.shape, 9.0, dtype=F)
    id1 = np.zeros(x.shape, dtype=F)
    zr = (0,) if two_d else (-1, 0, 1)
    for dx, dy, dz in itertools.product((-1, 0, 1), (-1, 0, 1), zr):
        h = hash_u32(ix + dx, iy + dy, iz + dz, seed)
        ox = (h & np.uint32(1023)).astype(F) * F(1 / 1023.0)
        oy = ((h >> np.uint32(10)) & np.uint32(1023)).astype(F) * F(1 / 1023.0)
        oz = ((h >> np.uint32(20)) & np.uint32(1023)).astype(F) * F(1 / 1023.0)
        vx = dx + 0.5 + (ox - 0.5) * jitter - fx
        vy = dy + 0.5 + (oy - 0.5) * jitter - fy
        vz = 0.0 if two_d else dz + 0.5 + (oz - 0.5) * jitter - fz
        d = np.sqrt(vx * vx + vy * vy + vz * vz).astype(F)
        closer = d < d1
        d2 = np.where(closer, d1, np.minimum(d2, d))
        hid = (hash_u32(h, 0, 0, 7).astype(F)) * F(1.0 / 4294967296.0)
        id1 = np.where(closer, hid, id1)
        d1 = np.where(closer, d, d1)
    return d1, d2, id1


def noise1(t, seed=0, period=None):
    """1D gradient noise on array t."""
    t = np.asarray(t, dtype=F)
    p = np.stack([t, np.full_like(t, 0.37), np.full_like(t, 0.71)], axis=-1)
    per = None if period is None else (period, 0, 0)
    return perlin(p, seed, per)


def fbm1(t, octaves=4, seed=0, period=None, gain=0.5):
    t = np.asarray(t, dtype=F)
    s = np.zeros_like(t)
    a, f, tot = 1.0, 1.0, 0.0
    for o in range(octaves):
        per = None if period is None else int(round(period * f))
        s += F(a) * noise1(t * F(f), seed + o * 53, per)
        tot += a
        a *= gain
        f *= 2.0
    return s / F(tot)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0 + 1e-20), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    """Linear blend. A scalar field t is applied to colors (last axis 3) without needing [..., None]."""
    a = np.asarray(a)
    b = np.asarray(b)
    t = np.asarray(t)
    is_col = (a.ndim >= 1 and a.shape[-1] == 3) or (b.ndim >= 1 and b.shape[-1] == 3)
    if is_col and t.ndim >= 1 and not (t.shape[-1] in (1, 3) and t.ndim >= max(a.ndim, b.ndim, 2)):
        t = t[..., None]
    return a * (1 - t) + b * t


def col(hexstr):
    hexstr = hexstr.lstrip("#")
    return np.array([int(hexstr[i:i + 2], 16) / 255.0 for i in (0, 2, 4)], dtype=F)


def ramp(t, stops):
    """Piecewise linear color ramp. stops: list of (pos, rgb)."""
    t = np.asarray(t, dtype=F)
    out = np.zeros(t.shape + (3,), dtype=F)
    pos = [s[0] for s in stops]
    cols = [np.asarray(s[1], dtype=F) for s in stops]
    out[...] = cols[0]
    for i in range(len(stops) - 1):
        k = np.clip((t - pos[i]) / max(pos[i + 1] - pos[i], 1e-9), 0, 1)[..., None]
        seg = cols[i] * (1 - k) + cols[i + 1] * k
        out = np.where((t >= pos[i])[..., None], seg, out)
    return out
