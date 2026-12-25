"""The five snails: lace murex, banded tulip, horse conch, shark eye, alphabet cone.

One closed curve, the cross-section of the last whorl, sweeps round the axis Z (apex up, at the origin) and shrinks by
W with every turn back. The section begins at the suture, runs over the shoulder and the belly down to the tip of the
canal, up the columella, and back to the suture along the whorl before it. Everything is in units of the shell's
length. Built left handed and mirrored: all five open to the right."""
import math

import numpy as np

from beach_props_lib.noise import fbm, perlin, worley, smoothstep as ss, mix

from .engine import TAU, Patch, catmull, hexc, rot, unit

mix1 = lambda a, b, k: a + (b - a) * k

LIE = np.array([[0, 0, 1], [0, 1, 0], [-1, 0, 0]], dtype=np.float64)  # apex to +X, the side of the opening up


def pose(roll=0.0, tilt=0.0):
    return rot("z", tilt) @ rot("x", roll) @ LIE


class Snail:
    def __init__(self, W, outer, cover, columella, segs, parietal=1.02, orn=None, lift=None):
        """outer: points from after the suture to the canal tip; cover: index of the one the next whorl begins on."""
        outer = [np.asarray(p, dtype=np.float64) for p in outer]
        O = [outer[cover] / W] + outer
        c = cover + 1
        zk = columella[-1][1]
        back = [p / W * parietal for p in O[c + 1:] if p[1] / W > zk + 0.03]
        pts = O + [np.asarray(p, dtype=np.float64) for p in columella] + back[::-1]
        self.sec, kn = catmull(pts, closed=True)
        self.kn, self.vc, self.vo = kn, kn[c], kn[len(O) - 1]
        self.vk = kn[len(O) + len(columella) - 1]
        self.W, self.b, self.segs, self.orn, self.lift = W, math.log(W) / TAU, segs, orn, lift
        self.gmin = W ** (-len(segs))
        th = [0.0]
        for n in segs:
            th += list(th[-1] - TAU / n * np.arange(1, n + 1))
        self.thetas = np.array(th[::-1])
        c0 = self.sec(np.linspace(0, 1, 400, endpoint=False))
        self.cen = c0.mean(axis=0)

    def u(self, th):
        return np.clip((np.exp(self.b * np.asarray(th)) - self.gmin) / (1 - self.gmin), 0, 1)

    def th(self, U):
        g = self.gmin + np.asarray(U, dtype=np.float64) * (1 - self.gmin)
        return np.log(np.maximum(g, 1e-9)) / self.b, g

    def place(self, th, g, rho, z):
        if self.lift is not None:
            z = z + self.lift(g) / np.maximum(g, 1e-6)
        return np.stack([-g * rho * np.cos(th), g * rho * np.sin(th), g * z], axis=-1)

    def pos(self, U, V):
        th, g = self.th(U)
        c = self.sec(V)
        rho, z = c[..., 0], c[..., 1]
        if self.orn is not None:
            rho, z = self.orn(self, th, g, V, rho, z)
        return self.place(th, g, rho, z)

    def outer(self, size, paint, vs, far_segs, far_vs, micro=None, ao=0.35, seam=0.0):
        last = lambda u: self.th(u)[0] > -(TAU + 0.35)
        keep = lambda u, v: np.where(last(u), v < self.vk + 0.02, v < self.vc + seam + 0.02)
        th = [0.0]
        for n in far_segs:
            th += list(th[-1] - TAU / n * np.arange(1, n + 1))
        return Patch("out", size, self.pos, self.u(self.thetas), vs, paint, lambda P, N: P[:, 0] * N[:, 0] + P[:, 1] * N[:, 1],
                     far=(self.u(np.array(th[::-1])), far_vs), micro=micro, keep=keep, ao_dist=ao, ao_grid=(144, 40))

    def inner(self, size, paint, turn=0.45, wall=0.012, nu=9, vs=None, far_vs=None, orn_in=0.0, taper=0.25, micro=None, canal=1.0):
        """What one sees looking in: the same tube a wall's thickness smaller, closing in the dark."""
        t0 = -turn * TAU

        def pos(U, V):
            U, V = np.asarray(U, dtype=np.float64), np.asarray(V, dtype=np.float64)
            th = t0 * (1 - U)
            g = np.exp(self.b * th)
            c, e = self.sec(V), 0.004
            d = self.sec(np.mod(V + e, 1.0)) - self.sec(np.mod(V - e, 1.0))
            n = np.stack([d[..., 1], -d[..., 0]], -1)
            n = n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-9)
            toward = np.sum(n * (self.cen - c), -1)
            n = n * np.where(np.mean(np.sign(toward)) < 0, -1, 1)
            rho, z = c[..., 0], c[..., 1]
            k = ss(0.0, taper, -th)
            if self.orn is not None:
                r2, z2 = self.orn(self, th, g, V, rho, z)
                f = 1 - k * (1 - orn_in)
                rho, z = rho + (r2 - rho) * f, z + (z2 - z) * f
            kw = wall * k * mix1(1.0, canal, ss(self.vo * 0.62, self.vo * 0.8, V) * ss(self.vk + 0.1, self.vk - 0.12, V))
            rho, z = rho + n[..., 0] * kw, z + n[..., 1] * kw
            q = ss(0.0, 0.06, U)
            return self.place(th, g, self.cen[0] + (rho - self.cen[0]) * q, self.cen[1] + (z - self.cen[1]) * q)

        def side(P, N):
            th = np.arctan2(P[:, 1], -P[:, 0])
            th = np.where(th > 0.02, th - TAU, th)
            g = np.exp(self.b * th)
            C = self.place(th, g, self.cen[0], self.cen[1])
            return -np.sum(N * (P - C), -1)

        us = np.concatenate([[0.0, 0.06], np.linspace(0.06, 1, nu)[1:]])
        return Patch("in", size, pos, us, vs, paint, side, far=(np.array([0.0, 0.06, 0.5, 1.0]), far_vs), ao_dist=0.5, ao_grid=(40, 40), micro=micro)


def vgrid(S, n_out, n_col, n_par=4, bias=None):
    """Steps along the section: n_out from the suture to the canal tip, a few up the columella, the hidden rest coarse."""
    a = np.linspace(0, 1, n_out + 1) if bias is None else np.asarray(bias)
    return np.unique(np.concatenate([a * S.vo, S.vo + (S.vk - S.vo) * np.linspace(0, 1, n_col + 1), S.vk + (1 - S.vk) * np.linspace(0, 1, n_par + 1)]))


def growth(th, g, n, seed, V=0.0):
    """Lines of growth: where the lip stood, a little uneven. -1..1"""
    t = th * n / TAU + 0.35 * np.sin(np.asarray(V) * 9 + seed)
    p = np.stack([t, np.asarray(V) * 0.7 + np.zeros_like(t)], -1)
    return fbm(p, 3, seed=seed, gain=0.6).astype(np.float64)


def around(S, U, V, k):
    """Coordinates for clouds of color: along the coil and across it in the same measure, so nothing is stretched."""
    th, g = S.th(U)
    c = S.sec(V)
    return np.stack([g * c[..., 0] * np.cos(th), g * c[..., 0] * np.sin(th), g * c[..., 1]], -1) * k


def inside(S, deep, mid, lip, rough=0.16, streak=0.0, col=None):
    def paint(U, V, P, h):
        n = fbm(P * 9.0, 3, seed=5)
        c = mix(mix(hexc(deep), hexc(mid), ss(0.05, 0.62, U + 0.08 * n)), hexc(lip), ss(0.8, 0.985, U + 0.03 * n))
        if col is not None:  # (the columella, polished by the foot)
            k = ss(S.vo - 0.01, S.vo + 0.03, V) * ss(S.vk + 0.03, S.vk - 0.02, V)
            c = mix(c, hexc(col), k * 0.8)
        g = fbm(np.stack([U * 40, V * 3], -1), 2, seed=8)
        c = c * (1 + streak * g)[..., None]
        return {"color": c * (0.35 + 0.65 * ss(0.0, 0.55, U))[..., None], "rough": rough + 0.12 * ss(0.95, 1.0, U)}
    return paint


# ------------------------------------------------------------------ banded tulip

def tulip():
    S = Snail(1.62, [(0.186, -0.383), (0.226, -0.445), (0.243, -0.52), (0.237, -0.592), (0.203, -0.69), (0.142, -0.785), (0.086, -0.87), (0.058, -0.94), (0.044, -1.0)],
              3, [(0.012, -0.985), (0.004, -0.86), (0.012, -0.70), (0.045, -0.585)], [52, 44, 32, 22, 16, 10, 8],
              orn=lambda S, th, g, V, r, z: (r * (1 + 0.035 * ss(-0.5, 0.0, th) * ss(0.02, 0.2, V) * ss(S.vo, S.vo * 0.7, V)), z))
    lines = np.array([0.265, 0.36, 0.452, 0.548, 0.645, 0.735, 0.80])

    def micro(U, V, P):
        th, g = S.th(U)
        q = V / S.vo
        h = 0.0005 * growth(th, g, 150, 11, V) * g
        return h + 0.0016 * np.sin(q * TAU * 30) * ss(0.78, 0.9, q) * g + 0.0012 * np.cos(th * 34) * ss(0.07, 0.0, q) * g  # (threads on the canal, a crinkle at the suture)

    def paint(U, V, P, h):
        th, g = S.th(U)
        q = V / S.vo
        X = around(S, U, V, 1.0)
        flame = np.stack([th * 1.35 * (0.6 + 0.4 * g), q * 2.6], -1)  # clouds that lean along the lines of growth
        n1, n2, n3 = fbm(flame, 4, seed=21), fbm(X * 9 + 4, 4, seed=22), fbm(X * 24, 3, seed=23)
        c = mix(hexc("#e9ddc8"), hexc("#dcae84"), ss(-0.12, 0.32, n2 + 0.3 * n1))          # cream to peach
        c = mix(c, hexc("#7e8c92"), 0.85 * ss(0.02, 0.24, n1 + 0.25 * n2))                 # the gray blue clouds
        c = mix(c, hexc("#6f6a45"), 0.72 * ss(0.1, 0.34, n1 * 0.6 - n2 * 0.8))             # olive
        c = mix(c, hexc("#b5683a"), 0.55 * ss(0.12, 0.36, -n1 * 0.7 + n3 * 0.5))           # a little orange brown
        c = mix(c, hexc("#f3ead8"), 0.6 * ss(0.12, 0.3, n3 - 0.35 * n1))                   # pale flecks between
        c = mix(c, hexc("#efe4cf"), 0.75 * ss(0.075, 0.02, q))
        c = c * (1 + 0.05 * growth(th, g, 90, 12, V))[..., None]
        w = 0.0052 * (1 + 0.35 * fbm(np.stack([th * 3, q * 40], -1), 2, seed=25))
        d = np.min(np.abs(q[..., None] + 0.0035 * np.sin(th * 2.3)[..., None] - lines), -1)
        line = ss(w * 1.5, w * 0.55, d) * (0.82 + 0.18 * ss(-0.35, -0.1, fbm(np.stack([th * 9, q * 30], -1), 2, seed=26)))
        c = mix(c, hexc("#2e1a18"), 0.93 * line)
        c = mix(c, hexc("#d9a27a"), 0.5 * ss(0.985, 1.0, U))
        return {"color": c, "rough": 0.2 + 0.08 * ss(0, 0.3, n3)}

    vs, fv = vgrid(S, 22, 5), vgrid(S, 9, 2, 1)
    return dict(id="banded_tulip", scale=1, M=pose(0.62, 0.05), patches=[
        S.outer((1000, 420), paint, vs, [20, 16, 10, 8, 6], fv, micro=micro, seam=0.015),
        S.inner((200, 300), inside(S, "#6b4a38", "#d8b79a", "#f0dcc4", col="#efe0cc"), vs=vgrid(S, 14, 4, 6), far_vs=vgrid(S, 6, 1, 2))])


# ------------------------------------------------------------------ horse conch

def horse_conch():
    def orn(S, th, g, V, r, z):
        q = V / S.vo
        a = np.cos(th * 9 + 0.6)
        k = np.maximum(0, 0.5 + 0.5 * a) ** 1.5
        prof = np.exp(-((q - 0.25) / 0.085) ** 2) + 0.45 * np.exp(-((q - 0.36) / 0.11) ** 2)
        amp = 0.05 * ss(0.03, 0.12, g)
        cords = 0.0045 * np.cos((q - 0.02) * TAU * 13.0) * ss(0.02, 0.1, q) * ss(1.0, 0.8, q)
        lip = 0.012 * ss(-0.45, 0.0, th) * ss(0.05, 0.4, q) * ss(0.95, 0.6, q)
        k = k * ss(0.0, -0.5, th)
        return r + amp * k * prof + cords + lip, z + 0.25 * amp * k * prof

    S = Snail(1.60, [(0.172, -0.345), (0.217, -0.395), (0.222, -0.465), (0.206, -0.53), (0.172, -0.63), (0.118, -0.735), (0.076, -0.84), (0.055, -0.93), (0.042, -1.0)],
              3, [(0.012, -0.985), (0.004, -0.84), (0.014, -0.66), (0.045, -0.54)], [63, 54, 36, 27, 18, 9, 9], orn=orn)

    def micro(U, V, P):
        th, g = S.th(U)
        q = V / S.vo
        fine = 0.0013 * np.cos((q - 0.02) * TAU * 39 + 0.6 * np.sin(th * 3)) * ss(0.01, 0.06, q)
        grow = 0.0011 * growth(th, g, 80, 31, V)
        return (fine + grow) * g

    def paint(U, V, P, h):
        th, g = S.th(U)
        q = V / S.vo
        X = around(S, U, V, 1.0)
        n1, n2, n3 = fbm(X * 6, 4, seed=32), fbm(X * 20, 4, seed=33), fbm(X * 55, 3, seed=34)
        k = np.maximum(0, 0.5 + 0.5 * np.cos(th * 9 + 0.6)) ** 1.5 * np.exp(-((q - 0.25) / 0.11) ** 2)
        crest = 0.5 + 0.5 * np.cos((q - 0.02) * TAU * 13.0)
        c = mix(hexc("#d9702f"), hexc("#eaa06a"), ss(-0.2, 0.3, n1))                        # the orange under the skin
        c = mix(c, hexc("#f2d5b4"), 0.75 * ss(0.25, 0.75, k) + 0.18 * crest)                # paler on the knobs and cords
        skin = ss(-0.02, 0.13, n2 * 0.5 + n1 * 0.8 + 0.13 - 0.5 * k - 0.13 * crest + 0.10 * growth(th, g, 26, 35, V))
        brown = mix(hexc("#4a2c16"), hexc("#94602f"), ss(-0.25, 0.3, n3 * 0.7 + n2 * 0.4 + 0.3 * crest))
        c = mix(c, brown, 0.82 * skin)
        c = c * (1 + 0.1 * growth(th, g, 60, 36, V))[..., None] * (0.86 + 0.16 * crest)[..., None]
        c = mix(c, hexc("#e88a48"), 0.7 * ss(0.975, 1.0, U))
        return {"color": c, "rough": mix(0.24, 0.5, skin)}

    vs, fv = vgrid(S, 27, 4), vgrid(S, 10, 2, 1)
    return dict(id="horse_conch", scale=1, M=pose(0.62, 0.04), patches=[
        S.outer((1010, 440), paint, vs, [18, 18, 9, 9, 6], fv, micro=micro, seam=0.02),
        S.inner((220, 320), inside(S, "#a8320c", "#f07a26", "#f7b06c", rough=0.14, col="#f6a05a"), vs=vgrid(S, 16, 4, 6), far_vs=vgrid(S, 6, 1, 2), orn_in=0.2, wall=0.022, taper=0.16, canal=0.35)])


# ------------------------------------------------------------------ shark eye

def shark_eye():
    S = Snail(2.15, [(0.33, -0.152), (0.452, -0.236), (0.548, -0.375), (0.556, -0.50), (0.492, -0.635), (0.355, -0.74), (0.205, -0.775), (0.115, -0.735)],
              1, [(0.085, -0.62), (0.10, -0.50), (0.15, -0.40)], [64, 44, 28, 18, 12], parietal=1.03,
              lift=lambda g: 0.012 * np.exp(-g / 0.1))

    def micro(U, V, P):
        th, g = S.th(U)
        return 0.0007 * growth(th, g, 110, 41, V) * g

    def paint(U, V, P, h):
        th, g = S.th(U)
        q = V / S.vo
        X = around(S, U, V, 1.0)
        n1, n2 = fbm(X * 4, 3, seed=42), fbm(X * 14, 3, seed=43)
        st = growth(th, g, 34, 44, V)
        c = mix(hexc("#7f8da0"), hexc("#b49a86"), ss(0.08, 0.5, q + 0.08 * n1))             # blue gray over the shoulder, fawn on the belly
        c = mix(c, hexc("#d8bd9c"), ss(0.42, 0.72, q + 0.06 * n1))
        c = mix(c, hexc("#f1e6d6"), ss(0.68, 0.92, q))                                      # nearly white underneath
        c = mix(c, hexc("#a56a3e"), 0.62 * ss(0.03, 0.075, q) * ss(0.17, 0.1, q) * ss(0.1, 0.35, g))  # the chestnut thread under the suture
        eye = ss(0.42, 0.13, g + 0.02 * n2)
        c = mix(c, hexc("#54637f"), 0.85 * eye)
        c = mix(c, hexc("#1d2338"), 0.95 * ss(0.2, 0.075, g))                               # and the dark eye
        c = mix(c, hexc("#5d6f9a"), 0.35 * ss(0.05, 0.035, g))
        c = c * (1 + 0.09 * st + 0.05 * n2)[..., None]
        c = mix(c, hexc("#3b2c2c"), 0.35 * ss(0.022, 0.004, q) * ss(0.06, 0.2, g))
        k = ss(S.vo * 0.965, S.vo * 1.02, V)
        c = mix(c, hexc("#6d3516"), 0.95 * k)                                               # the brown callus over the navel
        return {"color": c, "rough": 0.13 + 0.05 * ss(0, 0.4, n2)}

    vs = vgrid(S, 26, 6)
    return dict(id="shark_eye", scale=1, M=rot("x", 0.42) @ rot("y", 0.9) @ np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], dtype=np.float64), patches=[
        S.outer((1000, 420), paint, vs, [20, 14, 10, 8], vgrid(S, 9, 2, 1), micro=micro),
        S.inner((220, 260), inside(S, "#4a2a18", "#b98a63", "#ead9c2", rough=0.12, col="#8a4a22"), vs=vgrid(S, 16, 4, 6), far_vs=vgrid(S, 6, 1, 2), wall=0.014)])


# ------------------------------------------------------------------ alphabet cone

def alphabet_cone():
    S = Snail(1.235, [(0.262, -0.146), (0.281, -0.152), (0.293, -0.172), (0.291, -0.205), (0.262, -0.34), (0.212, -0.53), (0.156, -0.72), (0.100, -0.88), (0.066, -0.96), (0.040, -1.0)],
              3, [(0.018, -0.985), (0.028, -0.88), (0.062, -0.72)], [60, 48, 40, 32, 24, 20, 16, 12, 10, 8], parietal=1.06,
              lift=lambda g: 0.055 * np.exp(-((g - 0.1) / 0.26)) * ss(1.0, 0.7, g), orn=None)
    v0 = S.kn[4]  # just under the shoulder

    def micro(U, V, P):
        th, g = S.th(U)
        q = (V - v0) / (S.vo - v0)
        return (0.0005 * growth(th, g, 100, 51, V) + 0.0022 * np.cos(q * TAU * 26) * ss(0.78, 0.92, q)) * g

    rows = 15

    def paint(U, V, P, h):
        th, g = S.th(U)
        q = np.clip((V - v0) / (S.vo - v0), 0, 1)
        X = around(S, U, V, 1.0)
        n1, n2 = fbm(X * 6, 3, seed=52), fbm(X * 30, 3, seed=53)
        c = mix(hexc("#f7eedc"), hexc("#f1dcc0"), ss(-0.1, 0.35, n1))
        # rows of marks, tall ones and thin ones by turns; each mark a square with its corners eaten, no two alike
        wq = q + 0.006 * fbm(np.stack([th * 5, q * 12], -1), 2, seed=54)
        ink = np.zeros(U.shape)
        for r in range(rows):
            big = r % 2 == 0
            mid, hw = (r + 0.8) / (rows + 0.55), (0.0225 if big else 0.0105)
            cells = 17 if big else 25
            tt = th / TAU * cells * (1 - 0.05 * (r % 3)) + 7.31 * r + 0.55 * fbm(np.stack([th * 2.2, np.full(U.shape, r * 3.1)], -1), 2, seed=55)
            i = np.floor(tt)
            f = tt - i
            hs = lambda k: np.mod(np.sin(i * 127.1 + r * 311.7 + k * 74.7) * 43758.5453, 1.0)
            w = (0.52 + 0.4 * hs(1)) if big else (0.3 + 0.45 * hs(1))
            on = (hs(2) > (0.1 if big else 0.32))
            hh = hw * (0.72 + 0.6 * hs(3))
            m = ss(0.0, 0.1, f - 0.5 * (1 - w)) * ss(0.0, 0.1, 0.5 * (1 + w) - f)
            m = m * ss(hh * 1.18, hh * 0.82, np.abs(wq - mid + 0.006 * (hs(5) - 0.5)))
            # a bite out of some of them: that is what turns a square into a letter
            bx, by = f - 0.5 - 0.22 * (hs(6) - 0.5), (wq - mid) / hw
            bite = ss(0.2, 0.1, np.hypot(bx, (by - 1.1 * (hs(7) - 0.5) * 2) * 0.28)) * (hs(8) > 0.45) * big
            ink = np.maximum(ink, m * on * (1 - 0.92 * bite))
        ink = ink * ss(0.985, 0.95, q) * (q > 0)
        # on the steps of the spire: flames across the ramp
        s = V / v0
        top = ss(0.04, 0.16, perlin(np.stack([th * 2.6, g * 0 + 3.3], -1), 57) + 0.12 * n2) * ss(1.25, 1.0, s) * ss(0.12, 0.3, g)
        ink = np.maximum(ink, top * (V <= v0 * 1.02))
        o = mix(hexc("#d9731f"), hexc("#a8430f"), ss(-0.25, 0.3, n2 + 0.7 * n1))
        c = mix(c, o, np.clip(ink * (0.93 + 0.12 * n2), 0, 1))
        c = mix(c, hexc("#e8c7a0"), 0.35 * ss(0.12, 0.04, g))
        c = c * (1 + 0.045 * growth(th, g, 60, 58, V))[..., None]
        return {"color": c, "rough": 0.17 + 0.05 * ss(0, 0.3, n1)}

    b = np.concatenate([S.kn[:5] / S.vo, np.linspace(S.kn[4] / S.vo, 1, 15)[1:]])
    b = np.unique(np.concatenate([b, 0.5 * (S.kn[:4] + S.kn[1:5]) / S.vo]))
    fb = np.concatenate([S.kn[[0, 2, 4]] / S.vo, [0.5, 0.75, 1.0]])
    return dict(id="alphabet_cone", scale=1, M=pose(-1.35, -0.12), patches=[
        S.outer((1100, 470), paint, vgrid(S, 0, 3, 3, b), [22, 18, 14, 10, 8, 6], vgrid(S, 0, 1, 1, fb), micro=micro, seam=0.0),
        S.inner((120, 300), inside(S, "#8d7a68", "#efe4d4", "#fbf5ea", rough=0.12), vs=vgrid(S, 14, 4, 6), far_vs=vgrid(S, 6, 1, 2), wall=0.008, turn=0.3)])


# ------------------------------------------------------------------ lace murex

VAR = TAU / 3


def lace_murex():
    cords = 6.0

    def orn(S, th, g, V, r, z):
        q = V / S.vo
        t = np.mod(th + VAR / 2, VAR) - VAR / 2          # 0 on a varix, the lip among them; steep on its young side
        k = np.exp(-(np.where(t > 0, t / 0.13, t / 0.24)) ** 2)
        body = ss(0.02, 0.16, q) * (0.35 + 0.65 * ss(1.06, 0.55, q))
        node = np.exp(-((np.mod(th, VAR) - VAR * 0.5) / 0.26) ** 2) * np.exp(-((q - 0.2) / 0.075) ** 2)
        cd = np.maximum(0, np.cos((q - 0.07) * TAU * cords / 0.62)) ** 1.3 * ss(0.04, 0.1, q) * ss(0.98, 0.72, q)
        amp = ss(0.02, 0.1, g)
        return r + amp * (0.042 * k * body + 0.03 * node + 0.011 * cd * (1 + 0.6 * k)), z + amp * 0.01 * node

    S = Snail(1.62, [(0.170, -0.330), (0.214, -0.385), (0.226, -0.450), (0.215, -0.512), (0.170, -0.590), (0.108, -0.665), (0.074, -0.76), (0.066, -0.88), (0.052, -1.0)],
              3, [(0.018, -0.985), (0.012, -0.80), (0.020, -0.66), (0.050, -0.545), (0.085, -0.475)], [60, 48, 36, 24, 12, 9], orn=orn, parietal=1.04)

    def scales(th, q, V):
        # little scales where the lines of growth cross the cords
        a = growth(th, 1, 60, 61, V)
        f = np.cos((q - 0.07) * TAU * cords * 3 / 0.62)
        return a, f

    def micro(U, V, P):
        th, g = S.th(U)
        q = V / S.vo
        a, f = scales(th, q, V)
        X = around(S, U, V, 1.0)
        return (0.0032 * np.maximum(f, -0.4) * (0.7 + 0.8 * np.maximum(a, 0)) + 0.0022 * a + 0.0022 * fbm(X * 45, 3, seed=62)) * g * ss(0.0, 0.03, q)

    def paint(U, V, P, h):
        th, g = S.th(U)
        q = V / S.vo
        X = around(S, U, V, 1.0)
        n1, n2, n3 = fbm(X * 5, 4, seed=63), fbm(X * 22, 4, seed=64), fbm(X * 60, 3, seed=65)
        a, f = scales(th, q, V)
        t = np.mod(th + VAR / 2, VAR) - VAR / 2
        k = np.exp(-(t / 0.16) ** 2)
        cd = np.maximum(0, np.cos((q - 0.07) * TAU * cords / 0.62))
        c = mix(hexc("#ead9bb"), hexc("#d3ac82"), ss(-0.15, 0.3, n1 + 0.3 * n2))
        c = mix(c, hexc("#c98f72"), 0.4 * ss(0.05, 0.35, n2 - 0.3 * n1))
        c = mix(c, hexc("#7a4a2a"), 0.72 * ss(0.35, -0.5, f) * ss(-0.35, 0.25, n2) * ss(0.75, 0.2, cd))   # brown lies between the cords
        c = mix(c, hexc("#6a3f26"), 0.55 * k * ss(-0.15, 0.2, n2))
        c = mix(c, hexc("#f4e8d0"), 0.5 * cd * ss(-0.2, 0.3, n3))
        c = mix(c, hexc("#e8b8a0"), 0.6 * ss(0.16, 0.05, g))                                              # a pink tip
        c = c * (0.94 + 0.1 * a)[..., None]
        return {"color": c, "rough": 0.42 + 0.12 * n3}

    parts = [
        S.outer((900, 420), paint, vgrid(S, 30, 5), [18, 18, 12, 9], vgrid(S, 11, 2, 1), micro=micro, seam=0.02),
        S.inner((200, 280), inside(S, "#6f5470", "#cbb6c8", "#f8efe0", rough=0.13, col="#f3e6e0"), vs=vgrid(S, 16, 5, 6), far_vs=vgrid(S, 6, 1, 2), orn_in=0.1, turn=0.4, wall=0.034, taper=0.13, canal=0.3)]

    # the fronds: a gutter of shell pushed out of the lip, wider and torn at its end, open toward the opening
    def leaf(U, V):
        x, y = np.asarray(U, dtype=np.float64), np.asarray(V, dtype=np.float64) * 2 - 1        # along it, across it
        ay = np.abs(y)
        wide = 0.34 - 0.10 * ss(0.0, 0.32, x) + 0.26 * ss(0.32, 0.78, x) - 0.10 * ss(0.82, 1.0, x)
        frill = ss(0.35, 0.9, x)
        lobe = np.cos(y * math.pi * 2.0)                                                       # three tips, the middle one longest
        out = x * (1 - 0.30 * y * y) + 0.085 * lobe * ss(0.6, 1.0, x)
        side = y * wide * (1 + 0.10 * np.sin(x * 19) * frill * ay)
        cup = 0.85 * wide * ay ** 1.7 * (1 - 0.45 * x) + 0.05 * np.sin(x * 15 + 2) * frill * ay
        curl = 0.34 * x * x
        return np.stack([out, side, cup - curl], -1)   # out from the shell; across; toward the opening

    def lpaint(U, V, P, h):
        x, y = U, np.abs(V * 2 - 1)
        n = fbm(np.stack([U * 5, V * 4], -1), 4, seed=71)
        n2 = fbm(np.stack([U * 14, V * 10], -1), 3, seed=72)
        c = mix(hexc("#ecdab8"), hexc("#d0a678"), ss(-0.2, 0.3, n))
        dark = ss(0.30, 0.85, x + 0.22 * n) * (0.6 + 0.4 * ss(0.1, 0.8, y + 0.4 * n2)) + 0.5 * ss(0.72, 1.0, y) * ss(0.1, 0.45, x)
        c = mix(c, mix(hexc("#5b3218"), hexc("#25130c"), ss(0.55, 1.0, x)), np.clip(dark, 0, 0.95))
        return {"color": c, "rough": 0.42, "ao": 0.62 + 0.38 * ss(0.0, 0.3, x)}

    def lmicro(U, V, P):
        return 0.02 * (np.cos(U * TAU * 7 + 1.2 * np.cos((V * 2 - 1) * 2.5)) * 0.5 + 0.6 * np.cos(V * TAU * 4) * ss(0.1, 0.4, U)) * 0.6

    r = np.random.RandomState(8)
    mats = []
    crest = [0.07 + 0.62 * i / cords for i in range(0, 7)]
    crest = [(q, s) for q, s in zip(crest, [0.7, 1.25, 1.0, 0.94, 0.9, 0.84, 0.8])] + [(0.79, 0.86), (0.87, 0.8), (0.945, 0.62)]
    small = [(0.5 * (crest[i][0] + crest[i + 1][0]), 0.52) for i in range(1, 9)]
    for j in range(0, 8):
        th = -VAR * j
        g = math.exp(S.b * th)
        if g < 0.2:
            break
        for q, s in crest + (small if j < 4 else []):
            v = q * S.vo
            if j >= 3 and v > S.vc * 1.0 + 0.004:        # the next whorl has grown over the rest
                continue
            e = 1e-3
            p = S.pos(S.u(th), v)
            pv = S.pos(S.u(th), v + e) - S.pos(S.u(th), v - e)
            pt = S.pos(S.u(th), v) - S.pos(S.u(th - 0.05), v)
            along, across = unit(pt), unit(pv)
            ax = np.array([p[0], p[1], 0.0])
            nrm = np.cross(across, along)
            nrm = unit(nrm * (1 if np.dot(nrm, ax) > 0 else -1))
            tilt = 0.35 * (q - 0.35) + r.uniform(-0.12, 0.12)
            d = unit(nrm * 0.92 + along * 0.30 + across * tilt * 0.7)
            up = unit(along - d * np.dot(along, d))
            sd = np.cross(up, d)
            L = 0.112 * s * g ** 0.95 * r.uniform(0.86, 1.14)
            M = np.stack([d * L, sd * L * 1.02, up * L], axis=1)
            mats.append((M, p - nrm * 0.008 * g - d * L * 0.10, s, j))
    big = [m for m in mats]

    class Fronds(Patch):
        """One leaf of texture, many leaves of shell: the copies are moved as well as turned."""
        def grid(self, us, vs):
            base = Patch.grid(self, us, vs)
            coarse = len(us) < 6
            use = [m for m in big if not coarse or (m[2] > 0.5 and m[3] < 5)]
            V, N, T, uv, k, n = [], [], [], [], 0, len(base["v"])
            for M, o, s, j in use:
                w = base["v"] @ M.T + o
                nn = unit(base["n"] @ np.linalg.inv(M))
                if np.linalg.det(M) < 0:
                    nn = -nn
                for sgn in (1, -1):               # both faces: a frond is thinner than a texel
                    t = base["t"] if (sgn > 0) == (np.linalg.det(M) > 0) else base["t"][:, [0, 2, 1]]
                    V.append(w)
                    N.append(nn * sgn)
                    T.append(t + k)
                    uv.append(base["uv"])
                    k += n
            return dict(base, v=np.concatenate(V), n=np.concatenate(N), t=np.concatenate(T), uv=np.concatenate(uv))

    f = Fronds("frond", (150, 150), leaf, np.array([0, 0.3, 0.52, 0.76, 1.0]), np.array([0, 0.14, 0.3, 0.5, 0.7, 0.86, 1.0]), lpaint, lambda P, N: N[:, 2],
               far=(np.array([0.0, 0.55, 1.0]), np.array([0.0, 0.5, 1.0])), micro=lmicro, ao_grid=(8, 8), weld=False)
    f.flat_ao = True
    parts.append(f)
    return dict(id="lace_murex", scale=1, M=pose(0.75, 0.0), patches=parts)
