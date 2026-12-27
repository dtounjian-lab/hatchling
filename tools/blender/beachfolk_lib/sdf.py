"""Soft solids: rounded cones, ellipsoids and boxes that melt into each other, and the mesh of their skin. Lengths in meters, y is up, she looks along +z."""
import numpy as np

F = np.float32


def V(*a):
    return np.array(a, F)


def smin(a, b, k):
    if k <= 0:
        return np.minimum(a, b)
    h = np.maximum(k - np.abs(a - b), 0.0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def smax(a, b, k):
    return -smin(-a, -b, k)


def rot(ax, ay, az):
    """a turn about x, then y, then z (degrees), as a matrix that takes the part's own axes to the world's"""
    a, b, c = np.radians([ax, ay, az])
    X = np.array([[1, 0, 0], [0, np.cos(a), -np.sin(a)], [0, np.sin(a), np.cos(a)]])
    Y = np.array([[np.cos(b), 0, np.sin(b)], [0, 1, 0], [-np.sin(b), 0, np.cos(b)]])
    Z = np.array([[np.cos(c), -np.sin(c), 0], [np.sin(c), np.cos(c), 0], [0, 0, 1]])
    return (Z @ Y @ X).astype(F)


class Cone:  # a rounded cone from a to b
    def __init__(s, a, b, r1, r2, k=0.02, tag=0):
        s.a, s.b, s.r1, s.r2, s.k, s.tag = V(*a), V(*b), r1, r2, k, tag
        s.lo = np.minimum(s.a - r1, s.b - r2)
        s.hi = np.maximum(s.a + r1, s.b + r2)

    def __call__(s, P):
        ba = s.b - s.a
        t = np.clip(((P - s.a) @ ba) / float(ba @ ba), 0, 1)
        return np.linalg.norm(P - s.a - t[..., None] * ba, axis=-1) - (s.r1 + (s.r2 - s.r1) * t)

    def mirror(s):
        m = V(-1, 1, 1)
        return Cone(s.a * m, s.b * m, s.r1, s.r2, s.k, s.tag)


class Egg:  # an ellipsoid, turned
    def __init__(s, c, r, turn=(0, 0, 0), k=0.02, tag=0):
        s.c, s.r, s.turn, s.k, s.tag = V(*c), V(*r), turn, k, tag
        s.R = rot(*turn)
        e = np.abs(s.R) @ s.r
        s.lo, s.hi = s.c - e, s.c + e

    def __call__(s, P):
        q = (P - s.c) @ s.R
        a = np.linalg.norm(q / s.r, axis=-1)
        b = np.linalg.norm(q / (s.r * s.r), axis=-1)
        return np.where(b > 1e-6, a * (a - 1) / np.maximum(b, 1e-6), -float(s.r.min()))

    def mirror(s):
        t = s.turn
        return Egg(s.c * V(-1, 1, 1), s.r, (t[0], -t[1], -t[2]), s.k, s.tag)


class Box:  # a box with round edges, turned; taper: how much narrower (x, z) it is at its top
    def __init__(s, c, h, r=0.01, turn=(0, 0, 0), k=0.02, tag=0, taper=(0, 0)):
        s.c, s.h, s.r, s.turn, s.k, s.tag, s.taper = V(*c), V(*h), r, turn, k, tag, taper
        s.R = rot(*turn)
        e = np.abs(s.R) @ s.h
        s.lo, s.hi = s.c - e, s.c + e

    def __call__(s, P):
        q = (P - s.c) @ s.R
        t = np.clip(q[..., 1] / s.h[1] * 0.5 + 0.5, 0, 1)
        h = np.stack([s.h[0] * (1 - s.taper[0] * t), np.full_like(t, s.h[1]), s.h[2] * (1 - s.taper[1] * t)], -1) - s.r
        d = np.abs(q) - h
        return np.linalg.norm(np.maximum(d, 0), axis=-1) + np.minimum(d.max(-1), 0) - s.r

    def mirror(s):
        t = s.turn
        return Box(s.c * V(-1, 1, 1), s.h, s.r, (t[0], -t[1], -t[2]), s.k, s.tag, s.taper)


class Fn:  # anything else: f(P), and the box it lives in
    def __init__(s, f, lo, hi, k=0.0, tag=0):
        s.f, s.lo, s.hi, s.k, s.tag = f, V(*lo), V(*hi), k, tag

    def __call__(s, P):
        return s.f(P)


def both(parts):
    out = []
    for p in parts:
        out.append(p)
        out.append(p.mirror())
    return out


FAR = 0.08


class Solid:
    """add: parts melted together one after the other; cut: parts taken away (each with its own softness); clip: a function of (P, d) at the very end"""

    def __init__(s, add, cut=(), clip=None):
        s.add, s.cut, s.clip = list(add), list(cut), clip

    def bounds(s, m=0.02):
        return np.min([p.lo for p in s.add], 0) - m, np.max([p.hi for p in s.add], 0) + m

    def __call__(s, P, near=None):
        P = np.asarray(P, F)
        d = np.full(P.shape[:-1], FAR if near else 1e3, F)
        for p in s.add:
            d = s._join(d, p, P, near, lambda a, b, k: smin(a, b, k))
        for p in s.cut:
            d = s._join(d, p, P, near, lambda a, b, k: smax(a, -b, k))
        return s.clip(P, d) if s.clip else d

    @staticmethod
    def _join(d, p, P, near, f):
        if not near:
            return f(d, p(P), p.k)
        # (only the cells of the grid the part can touch)
        lo, h, n = near
        i0 = np.clip(np.floor((p.lo - FAR - p.k - lo) / h).astype(int), 0, n)
        i1 = np.clip(np.ceil((p.hi + FAR + p.k - lo) / h).astype(int) + 1, 0, n)
        if (i1 <= i0).any():
            return d
        s = tuple(slice(a, b) for a, b in zip(i0, i1))
        d[s] = f(d[s], p(P[s]), p.k)
        return d

    def grid(s, h, lo=None, hi=None):
        if lo is None:
            lo, hi = s.bounds()
        n = np.ceil((hi - lo) / h).astype(int) + 1
        ax = [lo[i] + np.arange(n[i], dtype=F) * h for i in range(3)]
        P = np.stack(np.meshgrid(*ax, indexing="ij"), -1)
        return lo, s(P, (lo, h, n))

    def normal(s, P, e=0.0015):
        g = np.stack([s(P + V(*(e if i == j else 0 for j in range(3)))) - s(P - V(*(e if i == j else 0 for j in range(3)))) for i in range(3)], -1)
        return g / np.maximum(np.linalg.norm(g, axis=-1, keepdims=True), 1e-9)

    def shade(s, P, N, reach=0.09, steps=5):
        """how open the skin is to the sky just above it: 1 open, less in the creases"""
        o, w = np.zeros(len(P), F), 0.0
        for i in range(1, steps + 1):
            t = reach * (i / steps) ** 1.5
            o += np.clip(1 - s(P + N * t) / t, 0, 1.4) / i
            w += 1 / i
        return np.clip(1 - o / w * 0.95, 0.12, 1)


def noise(P, f, seed=0):
    """soft bumps, -1 to 1"""
    q = P * f + seed * 7.31
    x, y, z = q[..., 0], q[..., 1], q[..., 2]
    return (np.sin(x * 1.7 + np.sin(y * 1.3 + 1.1) * 1.2) * np.sin(y * 1.9 + np.sin(z * 1.1) * 1.4) + np.sin(z * 2.1 + np.sin(x * 0.9 + 2.0) * 1.3) * np.sin(x * 1.1 - y * 0.8)) * 0.5
