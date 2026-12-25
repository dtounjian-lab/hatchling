"""The five bivalves: sunray venus, angel wing, kitten's paw, lion's paw, rose petal tellin.

A valve grows by adding to its edge, and every older edge is a smaller copy of the one now, turned a little round the
hinge: P(s) = s * turn(k ln 1/s) * edge. That one line gives the dome, the beak that curls over and lines of growth
in the right places. A valve like that unrolls flat without stretching, so its texture is simply its outline seen
from above. Built with the beak at the origin, the hinge along X, the edge toward -Y and the dome toward +Z."""
import math

import numpy as np

from beach_props_lib.noise import fbm, smoothstep as ss, mix

from .engine import TAU, Patch, catmull, hexc, rot, unit

UP = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], dtype=np.float64)  # the dome up, the edge toward the viewer


class Valve:
    def __init__(self, psi, R, k, orn=None, closed=True, s0=0.02):
        """psi, R: the edge seen from the beak (angles rising); k: how much it turns while it grows (its depth)."""
        self.psi, self.R, self.k, self.orn, self.closed, self.s0 = np.asarray(psi), np.asarray(R), k, orn, closed, s0
        xy = np.stack([self.R * np.cos(self.psi), self.R * np.sin(self.psi)], -1)
        d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(xy, axis=0), axis=1))])
        self.m = d / d[-1]
        self.lo, self.hi = np.minimum(xy.min(axis=0), 0) - 0.012, np.maximum(xy.max(axis=0), 0) + 0.012

    @staticmethod
    def oval(points, k, **kw):
        """An edge given as a ring of points round the beak."""
        f, _ = catmull(points, closed=True)
        p = f(np.linspace(0, 1, 4000, endpoint=False))
        a = np.arctan2(p[:, 1], p[:, 0])
        a = np.mod(a - math.pi / 2, TAU)  # (from straight up, round by the front end, back to straight up)
        o = np.argsort(a)
        a, r = a[o], np.linalg.norm(p, axis=1)[o]
        t = np.linspace(0, TAU, 1400)
        return Valve(t + math.pi / 2, np.interp(t, a, r, period=TAU), k, **kw)

    def at(self, U):
        return np.interp(U, self.m, self.psi), np.interp(U, self.m, self.R)

    # the flat plan
    def uv(self, U, V):
        p, r = self.at(U)
        s = self.s0 + (1 - self.s0) * V
        return (s * r * np.cos(p) - self.lo[0]) / (self.hi[0] - self.lo[0]), (s * r * np.sin(p) - self.lo[1]) / (self.hi[1] - self.lo[1])

    def inverse(self, x, y):
        X, Y = self.lo[0] + x * (self.hi[0] - self.lo[0]), self.lo[1] + y * (self.hi[1] - self.lo[1])
        p = self.psi[0] + np.mod(np.arctan2(Y, X) - self.psi[0], TAU)
        if not self.closed:
            mid = 0.5 * (self.psi[0] + self.psi[-1])
            p = np.where(p > self.psi[-1], np.where(np.mod(p - mid, TAU) > math.pi, self.psi[0], self.psi[-1]), p)
        U = np.interp(p, self.psi, self.m)
        s = np.hypot(X, Y) / np.interp(p, self.psi, self.R)
        return U, (np.minimum(s, 1.03) - self.s0) / (1 - self.s0)

    def base(self, U, V):
        p, r = self.at(U)
        s = np.maximum(self.s0 + (1 - self.s0) * np.asarray(V, dtype=np.float64), 1e-3)
        a = self.k * np.log(1 / s)
        x, y = s * r * np.cos(p), s * r * np.sin(p)
        return np.stack([x, y * np.cos(a), -y * np.sin(a)], -1), s

    def normal(self, U, V, e=2e-3):
        U, V = np.asarray(U, dtype=np.float64), np.asarray(V, dtype=np.float64)
        wrap = (lambda u: np.mod(u, 1.0)) if self.closed else (lambda u: np.clip(u, 0, 1))
        du = self.base(wrap(U + e), V)[0] - self.base(wrap(U - e), V)[0]
        dv = self.base(U, V + e)[0] - self.base(U, V - e)[0]
        n = unit(np.cross(dv, du))
        return n * np.where(np.sum(n * [0, -0.15, 1.0], -1, keepdims=True) < 0, -1, 1)

    def out(self, U, V):
        P, s = self.base(U, V)
        return P if self.orn is None else P + self.normal(U, V) * self.orn(np.asarray(U, dtype=np.float64), s)[..., None]

    def inn(self, thick, ribs=0.25):
        def f(U, V):
            U, V = np.asarray(U, dtype=np.float64), np.asarray(V, dtype=np.float64)
            P, s = self.base(U, V)
            edge = ss(1.0, 0.86, s)
            if not self.closed:
                edge = edge * ss(0.0, 0.05, U) * ss(1.0, 0.95, U)
            h = -thick * edge * ss(0.0, 0.25, s)
            if self.orn is not None:
                h = h + self.orn(U, s) * (1 - (1 - ribs) * edge)
            return P + self.normal(U, V) * h[..., None]
        return f

    def patches(self, size, us, vs, fus, fvs, paint_out, paint_in, thick, size_in=None, micro=None, micro_in=None, copies=None, ribs=0.25, ao=0.4):
        s_in = np.unique(np.clip(np.concatenate([[0.05], vs[vs > 0.08]]), 0, 1))
        return [
            Patch("out", size, self.out, us, vs, paint_out, lambda P, N: N[:, 2] - 0.15 * N[:, 1], far=(fus, fvs), micro=micro, plan=self, copies=copies, ao_dist=ao, ao_grid=(72, 24)),
            Patch("in", size_in or (int(size[0] * 0.47), int(size[1] * 0.47)), self.inn(thick, ribs), us, s_in, paint_in, lambda P, N: -(N[:, 2] - 0.15 * N[:, 1]),
                  far=(fus, np.array([0.05, 0.55, 1.0])), micro=micro_in, plan=self, copies=copies, ao_dist=ao, ao_grid=(48, 16))]


def rings(s, n, seed, U=0.0):
    """Lines of growth: they crowd toward the edge. -1..1"""
    t = n * np.power(s, 1.25) + 0.25 * np.sin(np.asarray(U) * 7 + seed)
    return fbm(np.stack([t, np.asarray(U) * 3.0 + np.zeros_like(t)], -1), 3, seed=seed, gain=0.6).astype(np.float64)


def wings(open_deg):
    """Two valves still joined, lying open like a butterfly."""
    a = rot("x", math.radians(open_deg))
    return [a, np.diag([1.0, -1.0, 1.0]) @ a]


# ------------------------------------------------------------------ sunray venus

def sunray_venus():
    v = Valve.oval([(0.0, 0.030), (-0.07, 0.012), (-0.15, -0.045), (-0.235, -0.135), (-0.255, -0.215), (-0.205, -0.315), (-0.06, -0.415), (0.14, -0.462), (0.36, -0.445), (0.56, -0.365),
                    (0.70, -0.255), (0.745, -0.185), (0.70, -0.125), (0.54, -0.052), (0.36, 0.002), (0.18, 0.034), (0.07, 0.040)], 0.50)

    def micro(U, V, P):
        s = v.s0 + (1 - v.s0) * V
        return 0.0011 * rings(s, 26, 101, U) * ss(0.02, 0.2, s) + 0.0010 * ss(0.4, 0.0, rings(s, 9, 102, U)) * 0

    # which way a ray runs is settled by where on the edge it ends
    def paint(U, V, P, h):
        s = v.s0 + (1 - v.s0) * V
        p, _ = v.at(U)
        n1, n2 = fbm(P * 5, 3, seed=103), fbm(P * 26, 3, seed=104)
        r1, r2 = rings(s, 15, 105, U), rings(s, 60, 106, U)
        c = mix(hexc("#e2ccb2"), hexc("#cfae93"), ss(-0.2, 0.25, n1 + 0.4 * r1))
        c = mix(c, hexc("#f0e4d3"), 0.75 * ss(0.05, 0.32, r1 - 0.3 * n1))                    # pale zones where it stood still
        # broad rays in twos and threes, thin ones between
        a = U * 23.0
        i = np.floor(a)
        hs = lambda k: np.mod(np.sin(i * 91.7 + k * 47.3) * 43758.5453, 1.0)
        f = a - i
        wide = 0.16 + 0.34 * hs(1)
        ray = ss(wide, wide * 0.55, np.abs(f - 0.5 + 0.18 * (hs(2) - 0.5))) * (0.45 + 0.55 * hs(3))
        a2 = U * 61.0
        fine = ss(0.22, 0.05, np.abs(a2 - np.floor(a2) - 0.5)) * (np.mod(np.sin(np.floor(a2) * 37.1) * 9543.1, 1.0) > 0.45)
        broken = 0.35 + 0.65 * ss(-0.2, 0.08, r1 + 0.35 * r2 + 0.25 * n2)                   # every pause in growth breaks them
        ray = np.maximum(ray, 0.55 * fine) * broken * ss(0.05, 0.22, s)
        ink = mix(hexc("#7a6480"), hexc("#75493f"), ss(-0.1, 0.35, n1 + 0.4 * r1))           # gray violet into warm brown
        c = mix(c, ink, np.clip(ray * 0.95, 0, 0.92))
        c = mix(c, hexc("#a47888"), 0.26 * ss(0.0, 0.3, r2) * ss(0.15, 0.4, s))
        c = mix(c, hexc("#efe2d2"), 0.75 * ss(0.16, 0.04, s))
        c = mix(c, hexc("#f0e0cc"), 0.35 * ss(0.985, 1.0, s))
        c = c * (1 + 0.06 * r2)[..., None]
        return {"color": c, "rough": 0.12 + 0.05 * ss(0, 0.3, n2)}

    def inside(U, V, P, h):
        s = v.s0 + (1 - v.s0) * V
        n = fbm(P * 6, 3, seed=108)
        c = mix(hexc("#fbf5ea"), hexc("#f6cfae"), ss(0.75, 0.2, s + 0.12 * n) * 0.8)
        p, _ = v.at(U)
        scar = np.maximum(ss(0.085, 0.075, np.hypot(P[..., 0] - 0.52, (P[..., 1] + 0.17) * 1.1)), ss(0.06, 0.052, np.hypot(P[..., 0] + 0.16, P[..., 1] + 0.16)))
        c = c * (1 - 0.06 * scar - 0.05 * ss(0.012, 0.004, np.abs(s - 0.86)))[..., None]
        return {"color": c, "rough": 0.2 - 0.06 * scar}

    us = np.linspace(0, 1, 73)
    vs = np.array([0, 0.05, 0.11, 0.18, 0.27, 0.38, 0.5, 0.62, 0.74, 0.85, 0.94, 1.0])
    return dict(id="sunray_venus", scale=1, M=UP, patches=v.patches((860, 452), us, vs, us[::4], np.array([0, 0.1, 0.3, 0.62, 1.0]), paint, inside, 0.020, micro=micro))


# ------------------------------------------------------------------ rose petal tellin

def rose_petal_tellin():
    v = Valve.oval([(0.0, 0.022), (-0.10, 0.002), (-0.27, -0.070), (-0.44, -0.175), (-0.515, -0.285), (-0.475, -0.40), (-0.34, -0.50), (-0.13, -0.555), (0.09, -0.545), (0.27, -0.47),
                    (0.385, -0.365), (0.425, -0.285), (0.385, -0.225), (0.27, -0.135), (0.12, -0.022)], 0.30)

    def micro(U, V, P):
        s = v.s0 + (1 - v.s0) * V
        return 0.0007 * rings(s, 48, 121, U) * ss(0.05, 0.3, s)

    def paint(U, V, P, h):
        s = v.s0 + (1 - v.s0) * V
        n = fbm(P * 5, 3, seed=123)
        r1, r2 = rings(s, 11, 124, U * 0.4), rings(s, 42, 125, U)
        c = mix(hexc("#d9527f"), hexc("#ea86a4"), ss(0.05, 0.45, s + 0.05 * n))             # a rose, darkest at the beak
        c = mix(c, hexc("#f3a9bf"), ss(0.45, 0.98, s + 0.06 * r1 + 0.04 * n))
        c = mix(c, hexc("#fad3dd"), 0.8 * ss(0.10, 0.34, r1) * ss(0.2, 0.5, s))            # paler rings
        c = mix(c, hexc("#d8597f"), 0.5 * ss(0.10, 0.34, -r1) * ss(0.2, 0.5, s))
        p, _ = v.at(U)
        ray = np.exp(-((U - 0.74) / 0.02) ** 2) + np.exp(-((U - 0.22) / 0.018) ** 2)
        c = mix(c, hexc("#feeeed"), 0.5 * np.clip(ray, 0, 1) * ss(0.1, 0.4, s))
        c = c * (1 + 0.05 * r2)[..., None]
        return {"color": c, "rough": 0.09}

    def inside(U, V, P, h):
        s = v.s0 + (1 - v.s0) * V
        n = fbm(P * 5, 3, seed=126)
        c = mix(hexc("#cd3b6b"), hexc("#ef89a6"), ss(0.1, 0.8, s + 0.1 * n))
        c = mix(c, hexc("#f9ced5"), ss(0.82, 1.0, s))
        return {"color": c, "rough": 0.1}

    us = np.linspace(0, 1, 57)
    vs = np.array([0, 0.06, 0.14, 0.24, 0.37, 0.52, 0.67, 0.81, 0.92, 1.0])
    return dict(id="rose_petal_tellin", scale=1, M=UP, patches=v.patches((560, 356), us, vs, us[::4], np.array([0, 0.14, 0.52, 1.0]), paint, inside, 0.010, micro=micro, copies=wings(17)))


# ------------------------------------------------------------------ angel wing

def angel_wing():
    N = 27

    def rib(U):
        # they crowd toward the long end, as the feathers of a wing do
        x = (np.power(np.clip((U - 0.045) / 0.80, 0, 1), 0.86)) * N
        env = ss(0.02, 0.10, U) * ss(0.90, 0.72, U)
        return x, env * (1.25 - 0.75 * ss(0.12, 0.62, U))

    def orn(U, s):
        x, env = rib(U)
        return 0.0125 * env * np.cos(x * TAU) * np.power(np.clip(s, 0, 1), 0.9) * ss(0.02, 0.12, s)

    v = Valve.oval([(0.0, 0.032), (-0.09, 0.020), (-0.19, -0.018), (-0.268, -0.085), (-0.285, -0.15), (-0.245, -0.235), (-0.13, -0.312), (0.04, -0.350), (0.24, -0.350), (0.44, -0.318),
                    (0.60, -0.262), (0.695, -0.195), (0.715, -0.14), (0.67, -0.088), (0.54, -0.040), (0.36, -0.002), (0.18, 0.026), (0.08, 0.036)], 0.62, orn=orn)

    def saw(s):
        t = 17 * np.power(np.clip(s, 0, 1.1), 1.2)
        return t - np.floor(t)

    def micro(U, V, P):
        s = v.s0 + (1 - v.s0) * V
        x, env = rib(U)
        crest = np.maximum(0, np.cos(x * TAU)) ** 1.5
        # each stop in growth stands up as a row of little scales, one on every rib: that is the feather
        sc = np.power(saw(s), 1.8) * ss(1.0, 0.9, saw(s))
        return (0.0095 * sc * crest * env + 0.0022 * sc * env + 0.0012 * rings(s, 60, 131, U)) * ss(0.03, 0.25, s) * np.power(np.clip(s, 0, 1), 0.5)

    def paint(U, V, P, h):
        s = v.s0 + (1 - v.s0) * V
        x, env = rib(U)
        n1, n2 = fbm(P * 7, 4, seed=133), fbm(P * 40, 3, seed=134)
        crest = 0.5 + 0.5 * np.cos(x * TAU)
        low = (1 - crest) * env
        c = mix(hexc("#fbf7ee"), hexc("#efe6d6"), ss(-0.1, 0.35, n1))
        c = mix(c, hexc("#cdbfae"), 0.55 * low * ss(0.0, 0.3, s))
        c = mix(c, hexc("#d9c8ae"), 0.35 * ss(0.1, 0.4, n1 + 0.4 * n2))
        c = mix(c, hexc("#bfae9b"), 0.5 * ss(0.14, 0.0, saw(s)) * env * (0.4 + 0.6 * crest))
        c = c * (1 + 0.04 * n2)[..., None]
        return {"color": c, "rough": 0.42 + 0.1 * n1, "ao": 1 - 0.32 * low * ss(0.05, 0.3, s)}

    def inside(U, V, P, h):
        s = v.s0 + (1 - v.s0) * V
        n = fbm(P * 6, 3, seed=136)
        x, env = rib(U)
        c = mix(hexc("#fdfaf3"), hexc("#f0e6d8"), ss(-0.1, 0.4, n)) * (1 - 0.05 * env * (0.5 + 0.5 * np.cos(x * TAU)))[..., None]
        return {"color": c, "rough": 0.24}

    # crest and hollow of every rib, and a few steps over the smooth back
    k = np.arange(0, 2 * N + 1) / (2 * N)
    us = np.unique(np.concatenate([[0, 0.02], 0.045 + 0.80 * np.power(k, 1 / 0.86), [0.89, 0.93, 0.965, 1.0]]))
    vs = np.array([0, 0.06, 0.14, 0.24, 0.36, 0.5, 0.64, 0.78, 0.9, 1.0])
    W = wings(14)
    parts = v.patches((960, 470), us, vs, np.linspace(0, 1, 21), np.array([0, 0.14, 0.5, 1.0]), paint, inside, 0.012, micro=micro, copies=W, ribs=0.8, size_in=(400, 200))

    # the hinge plate rolls back over the beak: a little white collar
    def collar(U, V):
        x = -0.15 + 0.31 * U
        k = np.sin(np.clip(U, 0, 1) * math.pi) ** 0.7
        w = 0.040 * k
        a = V * 2.5 - 0.35
        return np.stack([x, 0.020 - 0.55 * (x - 0.01) ** 2 - w * np.sin(a), 0.008 + 0.030 * k + w * (1 - np.cos(a)) * 0.42], -1)

    cp = lambda U, V, P, h: {"color": mix(hexc("#fdf9f0"), hexc("#efe4d2"), ss(-0.1, 0.4, fbm(P * 12, 3, seed=138))), "rough": 0.3}
    parts.append(Patch("collar", (150, 60), collar, np.linspace(0, 1, 11), np.linspace(0, 1, 6), cp, lambda P, N: N[:, 2], far=None, copies=W, ao_grid=(16, 8)))
    return dict(id="angel_wing", scale=1, M=UP, patches=parts)


# ------------------------------------------------------------------ fans: kitten's paw and lion's paw

def fan(half, R, n=1200):
    """An open edge: straight down is the middle, `half` radians to either side. R(t) with t in -1..1."""
    t = np.linspace(-1, 1, n)
    return -math.pi / 2 + t * half, np.maximum(R(t), 0.02)


def kittens_paw():
    H = math.radians(56)
    N = 6.0

    def toe(t):
        t = t + 0.05 * np.sin(t * 5 + 1)
        return t * N / 2 * 1.02

    def orn(U, s):
        p, _ = v.at(U)
        t = (p + math.pi / 2) / H
        w = 0.5 + 0.5 * np.cos(toe(t) * TAU)
        w = np.power(w, 0.72)                                  # round toes, sharp clefts
        return (0.088 * (w - 0.45)) * np.power(np.clip(s, 0, 1), 1.35) * ss(0.12, 0.42, s) * (0.75 + 0.25 * np.cos(t * 2)) + 0.012 * np.sin(s * 17 + t * 2) * ss(0.2, 0.5, s) * w

    ps, R = fan(H, lambda t: (0.985 - 0.36 * np.abs(t) ** 2.2) * (1 + 0.05 * np.cos(toe(t) * TAU)) + 0.03 * np.sin(t * 2.2))
    v = Valve(ps, R, 0.40, orn=orn, closed=False)

    def micro(U, V, P):
        s = v.s0 + (1 - v.s0) * V
        return 0.0042 * rings(s, 20, 141, U) * ss(0.1, 0.4, s) + 0.003 * fbm(P * 22, 4, seed=142)

    def paint(U, V, P, h):
        s = v.s0 + (1 - v.s0) * V
        p, _ = v.at(U)
        t = (p + math.pi / 2) / H
        n1, n2 = fbm(P * 4, 4, seed=143), fbm(P * 17, 4, seed=144)
        w = 0.5 + 0.5 * np.cos(toe(t) * TAU)
        c = mix(hexc("#f3e8d6"), hexc("#e2cdb2"), ss(-0.15, 0.3, n1))
        c = mix(c, hexc("#c3b2a4"), 0.45 * ss(0.5, 0.0, w) * ss(0.2, 0.5, s))
        # pencil lines of rust: they run down the toes, wander, stop and start again
        a = toe(t) * 6.4 + 0.75 * n2 + 0.5 * n1
        i = np.floor(a)
        hs = lambda k: np.mod(np.sin(i * 63.7 + k * 21.9) * 43758.5453, 1.0)
        dash = ss(-0.12, 0.05, fbm(np.stack([s * 6.5 + hs(1) * 9, i * 1.7], -1), 3, seed=145) + 0.10)
        line = ss(0.20, 0.07, np.abs(a - i - 0.5)) * dash * ss(0.2, 0.36, s) * (0.45 + 0.55 * (hs(2) > 0.3))
        c = mix(c, mix(hexc("#a9502a"), hexc("#6d3423"), ss(-0.2, 0.3, n1)), np.clip(0.95 * line, 0, 1))
        c = mix(c, hexc("#c07048"), 0.35 * ss(0.12, 0.4, n1 + 0.2 * w) * ss(0.35, 0.7, s))
        c = mix(c, hexc("#b9a694"), 0.4 * ss(0.3, 0.12, s))
        c = c * (1 + 0.07 * rings(s, 16, 146, U))[..., None]
        return {"color": c, "rough": 0.36 + 0.1 * n2}

    def inside(U, V, P, h):
        s = v.s0 + (1 - v.s0) * V
        n = fbm(P * 6, 3, seed=147)
        c = mix(hexc("#fbf6ec"), hexc("#ead6c2"), ss(-0.1, 0.4, n))
        scar = ss(0.15, 0.135, np.hypot(P[..., 0] - 0.12, P[..., 1] + 0.52))
        c = mix(c, hexc("#d9b8a0"), 0.35 * scar)
        c = mix(c, hexc("#b7673f"), 0.4 * ss(0.93, 1.0, s) * ss(-0.1, 0.2, n))
        return {"color": c, "rough": 0.2}

    tt = np.arange(-24, 25) / 24.0
    us = np.interp(-math.pi / 2 + tt * H, v.psi, v.m)
    vs = np.array([0, 0.07, 0.15, 0.25, 0.36, 0.48, 0.6, 0.72, 0.83, 0.93, 1.0])
    ft = np.arange(-6, 7) / 6.0
    return dict(id="kittens_paw", scale=1, M=UP, patches=v.patches((520, 400), us, vs, np.interp(-math.pi / 2 + ft * H, v.psi, v.m), np.array([0, 0.25, 0.6, 1.0]), paint, inside, 0.05, micro=micro, ribs=0.5))


def lions_paw():
    H, E = math.radians(51), math.radians(91)
    N = 8.0

    def rib(p):
        return (p + math.pi / 2) / H * N / 2

    knobs = np.array([0.36, 0.53, 0.71, 0.885])

    def shape(p, s):
        t = (p + math.pi / 2) / H
        disc = ss(1.03, 0.985, np.abs(t))
        x = rib(p) + 0.5
        w = np.power(0.5 + 0.5 * np.cos(x * TAU), 0.8)
        i = np.round(x)
        hs = lambda a, b: np.mod(np.sin(i * 63.7 + a * 21.9 + b * 7.7) * 43758.5453, 1.0)
        kn = np.zeros(np.broadcast(p, s).shape)
        for j, k in enumerate(knobs):
            big = 0.55 + 0.65 * hs(1, j) if j else 0.5 + 0.2 * hs(1, j)
            kn = np.maximum(kn, big * np.exp(-((s - k - 0.012 * (hs(2, j) - 0.5)) / np.where(s > k, 0.022, 0.05)) ** 2))   # steep on the young side, as a blister is
        return t, disc, w, kn, x

    def orn(U, s):
        p, _ = v.at(U)
        t, disc, w, kn, x = shape(p, s)
        return disc * np.power(np.clip(s, 0, 1), 1.1) * ss(0.05, 0.3, s) * (0.046 * (w - 0.4) + 0.074 * kn * np.power(w, 1.3) * ss(0.25, 0.4, s))

    def R(a):  # a: the angle from straight down, the ears from the edge of the fan up to the hinge
        t = a / H
        fanr = 0.985 - 0.085 * np.abs(t) ** 3 + 0.016 * np.cos((a / H * N / 2 + 0.5) * TAU)
        s = np.sin(np.abs(a))
        ear = np.where(a < 0, 0.375, 0.300) / np.maximum(s, 0.5)
        ear = ear * (1 - 0.10 * np.sin(np.clip((np.abs(a) - H) / (E - H), 0, 1) * math.pi) * (a < 0))
        return fanr * ss(H * 1.012, H * 0.998, np.abs(a)) + ear * ss(H * 0.998, H * 1.012, np.abs(a))

    a = np.unique(np.concatenate([np.linspace(-E, E, 1200), np.linspace(-H * 1.014, -H * 0.996, 24), np.linspace(H * 0.996, H * 1.014, 24)]))
    v = Valve(-math.pi / 2 + a, R(a), 0.36, orn=orn, closed=False)

    def micro(U, V, P):
        s = v.s0 + (1 - v.s0) * V
        p, _ = v.at(U)
        t, disc, w, kn, x = shape(p, s)
        fine = np.cos((x - 0.0) * TAU * 7)
        scale = 0.5 + 0.5 * rings(s, 60, 151, U)
        ear = np.cos(rib(p) * TAU * 1.7) * (1 - disc)
        return (0.0046 * fine * disc * (0.6 + 0.7 * scale) + 0.004 * ear + 0.0022 * rings(s, 24, 152, U)) * ss(0.05, 0.3, s)

    def paint(U, V, P, h):
        s = v.s0 + (1 - v.s0) * V
        p, _ = v.at(U)
        t, disc, w, kn, x = shape(p, s)
        n1, n2 = fbm(P * 4, 4, seed=153), fbm(P * 15, 4, seed=154)
        r = rings(s, 11, 155, U * 0.5)
        c = mix(hexc("#dd6530"), hexc("#b93020"), ss(-0.22, 0.12, n1 + 0.5 * r))              # orange into red
        c = mix(c, hexc("#7a1a1c"), 0.85 * ss(0.0, 0.22, n2 * 0.7 - 0.6 * r + 0.25 * n1))    # deep red in patches and bands
        c = mix(c, hexc("#f2a568"), 0.62 * ss(0.12, 0.36, r * 0.8 - n2 * 0.5) * (0.5 + 0.5 * w))
        c = mix(c, hexc("#f7dcb8"), 0.8 * ss(0.12, 0.32, n2 + 0.1 * r) * w)                   # flecks of cream along the ribs
        c = mix(c, hexc("#8d1f1b"), 0.5 * ss(0.6, 0.1, w) * disc)
        c = mix(c, hexc("#ee8246"), 0.6 * np.clip(kn, 0, 1) * w * ss(-0.1, 0.2, n1))
        c = mix(c, mix(hexc("#e8b48c"), hexc("#a8402c"), ss(-0.15, 0.2, n2 + 0.25 * np.cos(rib(p) * TAU * 1.7))), 0.75 * (1 - disc))
        fine = np.cos(x * TAU * 7)
        c = c * (1 + 0.10 * fine * disc + 0.05 * rings(s, 50, 156, U))[..., None]
        return {"color": c, "rough": 0.3 + 0.08 * n2, "ao": 1 - 0.22 * ss(0.5, 0.0, w) * disc * ss(0.1, 0.4, s)}

    def inside(U, V, P, h):
        s = v.s0 + (1 - v.s0) * V
        p, _ = v.at(U)
        t, disc, w, kn, x = shape(p, s)
        n = fbm(P * 5, 3, seed=157)
        c = mix(hexc("#fbf1e6"), hexc("#e9c4b2"), ss(-0.15, 0.35, n))
        c = mix(c, hexc("#a8564e"), 0.8 * ss(0.62, 0.98, s + 0.07 * n) * disc)
        c = mix(c, hexc("#7c2f38"), 0.55 * ss(0.86, 1.0, s) * disc)
        scar = ss(0.135, 0.125, np.hypot(P[..., 0] - 0.1, P[..., 1] + 0.47))
        c = mix(c, hexc("#fffaf2"), 0.5 * scar)
        c = c * (1 - 0.10 * w * disc * ss(0.4, 0.8, s))[..., None]
        return {"color": c, "rough": 0.13}

    tt = np.concatenate([[-E / H, -1.45, -1.2, -1.012], np.arange(-32, 33) / 32.0 * 0.998, [1.012, 1.2, 1.45, E / H]])
    us = np.interp(-math.pi / 2 + tt * H, v.psi, v.m)
    kv = (knobs - v.s0) / (1 - v.s0)
    vs = np.unique(np.concatenate([[0, 0.07, 0.15, 0.24], kv, kv + 0.03, kv - 0.035, 0.5 * (kv[1:] + kv[:-1]), [1.0]]))
    ft = np.concatenate([[-E / H, -1.012], np.arange(-8, 9) / 8.0 * 0.998, [1.012, E / H]])
    return dict(id="lions_paw", scale=1, M=UP, patches=v.patches((800, 540), us, vs, np.interp(-math.pi / 2 + ft * H, v.psi, v.m), np.array([0, 0.3, 0.52, 0.72, 0.9, 1.0]), paint, inside, 0.03, micro=micro, ribs=0.7))
