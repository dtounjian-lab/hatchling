"""Coiled shells built from a logarithmic spiral: lightning whelk (left handed), fighting conch,
lettered olive, auger.

Model: the apex is the origin, the coiling axis is Z (apex up). The last whorl's cross-section C(v) is a
closed curve in the (rho, zeta) half plane; every earlier whorl is the same curve scaled toward the apex
by g = W^(theta / 2 pi), so the suture of each whorl lands exactly on the whorl before it.
With theta increasing counter-clockwise (seen from the apex) the coil is sinistral, which is what a
lightning whelk is. Dextral species are the mirror image."""
import math

import numpy as np

from .core import (Region, Prop, Part, grid_part, merge_parts, settle, fd_normals, fix_winding, clean_part,
                   catmull, rot_x, rot_y, rot_z)
from .noise import F, fbm, fbm1, perlin, ridged, worley, smoothstep, mix

TAU = 2 * math.pi


def _pd(v, c):
    return np.mod(v - c + 0.5, 1.0) - 0.5


class Gastropod:
    def __init__(self, name, L, W, pts, cover, segs, visible, sinistral=False, knobs=None, flare=None,
                 th0=0.0, wall=0.012, inner_turn=0.42, full_extra=2.0, lip_taper=0.3):
        self.name, self.L, self.W = name, L, W
        pts = [np.asarray(p, dtype=np.float64) for p in pts]
        p0 = pts[cover] / W
        self.pts = np.array([p0] + pts)
        self.cover = cover + 1
        self.C, self.knots = catmull(self.pts, closed=True)
        self.b = math.log(W) / TAU
        self.segs = list(segs)
        self.turns = len(self.segs)
        self.gmin = W ** (-self.turns)
        self.visible = visible
        self.sinistral = sinistral
        self.knobs = knobs
        self.flare = flare
        self.th0 = th0
        self.wall = wall
        self.inner_turn = inner_turn
        self.full_extra = full_extra
        self.lip_taper = lip_taper
        th = [0.0]
        for n in self.segs:
            for _ in range(n):
                th.append(th[-1] - TAU / n)
        self.thetas = np.array(th[::-1])
        self.us = np.clip(self.u_of(self.thetas), 0.0, 1.0)
        self.us[0], self.us[-1] = 0.0, 1.0
        self.vs = self.knots.copy()

    def u_of(self, th):
        return (np.exp(self.b * np.asarray(th, dtype=np.float64)) - self.gmin) / (1 - self.gmin)

    def theta_of(self, U):
        g = self.gmin + np.asarray(U, dtype=np.float64) * (1 - self.gmin)
        return np.log(np.maximum(g, 1e-9)) / self.b, g

    def surf(self, U, V):
        th, g = self.theta_of(U)
        V = np.asarray(V, dtype=np.float64)
        c = self.C(V) * self.L
        rho, zeta = c[..., 0], c[..., 1]
        if self.knobs is not None:
            k = self.knobs
            wave = (0.5 + 0.5 * np.cos(k["n"] * th)) ** k.get("p", 2.0)
            prof = np.exp(-(_pd(V, self.knots[k["knot"]]) / k["vw"]) ** 2)
            fade = smoothstep(k["g0"], k["g1"], g)
            d = k["amp"] * self.L * wave * prof * fade
            rho = rho + d
            zeta = zeta + k.get("up", 0.25) * d
        if self.flare is not None:
            fl = self.flare
            t = smoothstep(-fl["th"], 0.0, th) ** 2
            va, vb = self.knots[fl["k0"]], self.knots[fl["k1"]]
            wgt = smoothstep(va - 0.03, va + 0.03, V) * (1 - smoothstep(vb - 0.03, vb + 0.03, V))
            rho = rho + fl["amp"] * self.L * t * wgt
        ang = th + self.th0
        x, y, z = g * rho * np.cos(ang), g * rho * np.sin(ang), g * zeta
        if not self.sinistral:
            x = -x
        return np.stack([x, y, z], axis=-1)

    # ------------------------------------------------------------------ mesh

    def build_parts(self, reg_out, reg_in):
        us, vs = self.us, self.vs
        thm = 0.5 * (self.thetas[1:] + self.thetas[:-1])
        full = thm > -(TAU + self.full_extra)
        keep = np.zeros((len(us) - 1, len(vs) - 1), dtype=bool)
        keep[full, :] = True
        keep[:, :self.visible] = True
        outer_flip = self.sinistral
        outer = grid_part(reg_out, self.surf, us, vs, flip=outer_flip, keep=keep)
        # aperture interior: the last part of the tube, offset inward, ending in a dark cap
        th_in = -self.inner_turn * TAU
        rows = self.thetas[self.thetas > th_in + 1e-6]
        ths = np.concatenate([[th_in], rows])
        u2 = (ths - th_in) / (-th_in)

        def f_in(U2, V):
            return self.surf(self.u_of(th_in + np.asarray(U2, dtype=np.float64) * (-th_in)), V)

        self.f_in = f_in
        wall = self.wall * self.L

        def off(U2, V):
            th = th_in + U2 * (-th_in)
            return wall * smoothstep(0.0, self.lip_taper, -th)

        inner = grid_part(reg_in, f_in, u2, vs, flip=not outer_flip, offset=off)
        # cap
        U0, V0 = np.meshgrid(np.array([0.0]), vs[:-1], indexing="ij")
        N = fd_normals(f_in, U0, V0)
        if outer_flip:
            N = N  # inner shading normal is dP/du x dP/dv for the sinistral case
        else:
            N = -N
        ring = (f_in(U0, V0) + N * off(U0, V0)[..., None]).reshape(-1, 3)
        cen = ring.mean(axis=0)
        ahead = f_in(np.array([[0.05]]), np.array([[0.3]])).reshape(3) - f_in(np.array([[0.0]]), np.array([[0.3]])).reshape(3)
        ahead /= np.linalg.norm(ahead)
        n = len(ring)
        verts = np.concatenate([[cen], ring])
        tris = np.array([[0, 1 + i, 1 + (i + 1) % n] for i in range(n)])
        ru = np.zeros(n + 1)
        rv = np.concatenate([[0.5], vs[:-1]])
        au, av = reg_in.uv(ru + 0.002, rv)
        cap = fix_winding(Part(verts, np.tile(ahead, (n + 1, 1)), np.stack([au, av], 1), tris))
        return [outer, inner, clean_part(cap)]


# --------------------------------------------------------------------------- shared paint pieces

def growth_lines(shell, U, V, n=320, seed=1):
    """Fine axial growth lines (lines of constant theta), a little irregular. Returns -1..1."""
    wob = 0.004 * np.sin(V * TAU * 3.0 + seed)
    a = fbm1((U + wob) * n, 3, seed=seed, gain=0.6)
    b = fbm1((U + wob) * n * 0.23, 2, seed=seed + 9)
    return (0.7 * a + 0.5 * b).astype(F)


def worn(P, scale, seed):
    return smoothstep(0.05, 0.55, fbm(P * scale + seed * 1.7, 4, seed=seed)).astype(F)


def bore_pits(P, cell, seed, density=0.12):
    f1, f2, pid = worley(P / cell, seed=seed)
    return (smoothstep(0.30, 0.12, f1) * (pid < density)).astype(F)


def interior_paint(shell, base, deep, lip_col, rough=0.28, lip_w=0.06):
    def paint(ctx):
        U, V, P = ctx.U, ctx.V, ctx.P
        color = np.empty(P.shape, dtype=F)
        color[...] = base
        n = fbm(P * 60.0, 3, seed=7)
        color = mix(color, np.asarray(deep, dtype=F), smoothstep(0.75, 0.15, U) * 0.85 + 0.1 * n)
        lip = smoothstep(1.0 - lip_w, 1.0, U).astype(F)
        color = mix(color, np.asarray(lip_col, dtype=F), 0.75 * lip)
        gl = fbm1(U * 90.0, 2, seed=3)
        height = (0.00002 * gl).astype(F)
        ao = 0.10 + 0.90 * smoothstep(0.05, 0.9, U)
        r = rough + 0.08 * n + 0.25 * lip
        return {"color": color * (0.55 + 0.45 * smoothstep(0.0, 0.7, U))[..., None], "height": height, "rough": r, "ao": ao}

    return paint


def gastropod_prop(atlas, shell, paint_out, paint_in, tex_out, tex_in, pose, size_note, search=0.35, sink=0.0, notes=""):
    reg_out = atlas.add(Region(shell.name + "_out", tex_out[0], tex_out[1], paint_out, func=shell.surf, ss=1))
    # the inner region needs f_in, which is defined from the same surface
    th_in = -shell.inner_turn * TAU

    def f_in(U2, V):
        return shell.surf(shell.u_of(th_in + np.asarray(U2, dtype=np.float64) * (-th_in)), V)

    reg_in = atlas.add(Region(shell.name + "_in", tex_in[0], tex_in[1], paint_in, func=f_in))

    def build():
        parts = shell.build_parts(reg_out, reg_in)
        part = settle(merge_parts(parts), pose, search=search, steps=29, sink=sink)
        return Prop(shell.name, part, "shells", size_note=size_note, notes=notes)

    return build


# --------------------------------------------------------------------------- lightning whelk

def make_whelk_shell(name="shell_whelk"):
    return Gastropod(
        name, L=0.085, W=1.75,
        pts=[(0.205, -0.178), (0.255, -0.215), (0.262, -0.270), (0.238, -0.36), (0.175, -0.50), (0.110, -0.65),
             (0.070, -0.80), (0.048, -0.93), (0.034, -1.00), (0.010, -0.985), (0.006, -0.80), (0.008, -0.60),
             (0.022, -0.42), (0.060, -0.29), (0.105, -0.20)],
        cover=2, segs=[27, 27, 18, 12, 9, 6, 6], visible=4, sinistral=True,
        knobs=dict(n=9, amp=0.034, knot=2, vw=0.022, g0=0.10, g1=0.40, up=0.30, p=2.2),
        flare=dict(amp=0.018, th=0.7, k0=2, k1=8), wall=0.013, inner_turn=0.42, lip_taper=0.35)


def whelk(atlas):
    sh = make_whelk_shell()
    k = sh.knots
    v_sh, v_tip = k[2], k[9]

    def paint_out(ctx):
        U, V, P = ctx.U, ctx.V, ctx.P
        th, g = sh.theta_of(U)
        th = th.astype(F)
        outer = (smoothstep(-0.01, 0.01, V) * (1 - smoothstep(v_tip, v_tip + 0.03, V))).astype(F)
        cream = np.array([0.925, 0.855, 0.730], dtype=F)
        peach = np.array([0.900, 0.740, 0.560], dtype=F)
        chalk = np.array([0.930, 0.915, 0.880], dtype=F)
        n1 = fbm(P * 45.0, 4, seed=3)
        color = mix(cream, peach, smoothstep(-0.3, 0.5, n1)[..., None] * 0.55)
        gl = growth_lines(sh, U, V, 300, seed=4)
        # lightning: dark axial streaks, about eleven a whorl, zigzagging down the body
        zig = 0.10 * (np.abs(np.mod(V * 9.0, 1.0) - 0.5) - 0.25) + 0.06 * fbm1(V * 7.0, 2, seed=5)
        ph = th / TAU * 11.0 + 0.35 * fbm1(th * 1.3, 2, seed=6) + zig * (1.0 + 2.0 * smoothstep(v_sh, v_tip, V))
        st = np.abs(np.mod(ph, 1.0) - 0.5) * 2.0
        present = (fbm1(np.floor(ph) * 3.7 + 0.5, 1, seed=8) > -0.35).astype(F)
        core = smoothstep(0.90, 0.985, st) * present
        halo = smoothstep(0.55, 0.95, st) * present
        fadeg = smoothstep(0.03, 0.18, g).astype(F)
        streak_col = np.array([0.36, 0.17, 0.11], dtype=F)
        halo_col = np.array([0.80, 0.52, 0.30], dtype=F)
        color = mix(color, halo_col, 0.45 * halo * outer * fadeg)
        color = mix(color, streak_col, 0.92 * core * outer * fadeg)
        # sun bleaching and wear: chalky patches, mostly on the spire and the high points
        w = worn(P, 38.0, 11)
        spire = smoothstep(0.30, 0.05, g).astype(F)
        bleach = np.clip(0.45 * w + 0.65 * spire, 0, 0.9)
        color = mix(color, chalk, bleach)
        # the columella side and the canal interior are porcelain
        inner_side = smoothstep(v_tip + 0.01, v_tip + 0.05, V).astype(F)
        color = mix(color, np.array([0.94, 0.90, 0.82], dtype=F), inner_side)
        pits = bore_pits(P, 0.0016, 13, 0.10) * (0.3 + 0.7 * w)
        cords = np.sin(V * TAU * 46.0) * smoothstep(v_sh + 0.02, v_sh + 0.2, V)
        height = (0.00005 * gl + 0.000022 * cords - 0.00011 * pits).astype(F) * (1 - 0.7 * inner_side)
        color = color * (1.0 + 0.045 * gl[..., None] * (1 - bleach[..., None])) * (1 - 0.45 * pits[..., None])
        rough = 0.52 + 0.28 * bleach + 0.1 * pits - 0.25 * inner_side
        ao = 1.0 - 0.25 * pits
        return {"color": color, "height": height, "rough": rough, "ao": ao}

    paint_in = interior_paint(sh, base=(0.93, 0.80, 0.60), deep=(0.82, 0.52, 0.30), lip_col=(0.50, 0.27, 0.16))
    # lying on its back, spire toward +X, aperture up and a little to the side
    pose = rot_x(math.radians(62)) @ rot_y(math.radians(90))
    return gastropod_prop(atlas, sh, paint_out, paint_in, (1100, 420), (300, 260), pose, "8.5 cm long, left handed",
                          notes="sinistral (opening on the left with the spire up)")


# --------------------------------------------------------------------------- fighting conch

def conch(atlas):
    sh = Gastropod(
        "shell_conch", L=0.078, W=1.42,
        pts=[(0.225, -0.285), (0.268, -0.335), (0.275, -0.375), (0.262, -0.47), (0.225, -0.60), (0.165, -0.75),
             (0.100, -0.88), (0.055, -0.965), (0.035, -1.00), (0.012, -0.98), (0.008, -0.80), (0.012, -0.60),
             (0.035, -0.45), (0.09, -0.36), (0.15, -0.30)],
        cover=2, segs=[30, 20, 20, 14, 10, 8, 8, 6, 6], visible=4, sinistral=False,
        knobs=dict(n=10, amp=0.024, knot=2, vw=0.016, g0=0.28, g1=0.62, up=0.5, p=2.5),
        flare=dict(amp=0.050, th=0.55, k0=2, k1=8), wall=0.022, inner_turn=0.40, lip_taper=0.10)
    k = sh.knots
    v_sh, v_tip = k[2], k[9]

    def paint_out(ctx):
        U, V, P = ctx.U, ctx.V, ctx.P
        th, g = sh.theta_of(U)
        th = th.astype(F)
        n1 = fbm(P * 40.0, 4, seed=21)
        n2 = fbm(P * 150.0, 3, seed=22)
        tan = np.array([0.78, 0.62, 0.43], dtype=F)
        brown = np.array([0.50, 0.32, 0.19], dtype=F)
        pale = np.array([0.90, 0.80, 0.66], dtype=F)
        chalk = np.array([0.92, 0.90, 0.86], dtype=F)
        color = mix(tan, brown, smoothstep(-0.25, 0.45, n1 + 0.3 * n2)[..., None])
        # zigzag axial flames and a pale spiral band at mid body
        ph = th / TAU * 14.0 + 0.5 * np.abs(np.mod(V * 14.0, 1.0) - 0.5) + 0.3 * fbm1(th * 2.0, 2, seed=23)
        fl = smoothstep(0.55, 0.9, np.abs(np.mod(ph, 1.0) - 0.5) * 2.0)
        color = mix(color, np.array([0.45, 0.24, 0.14], dtype=F), 0.40 * fl * smoothstep(0.2, 0.5, n1 + 0.5))
        band = np.exp(-((V - k[4]) / 0.035) ** 2).astype(F)
        color = mix(color, pale, 0.55 * band)
        gl = growth_lines(sh, U, V, 380, seed=24)
        # fine axial riblets on the spire whorls
        rib = np.cos(th * 22.0) * smoothstep(0.55, 0.3, g) * smoothstep(0.05, 0.15, g) * np.exp(-(_pd(V, v_sh) / 0.05) ** 2)
        cords = np.sin(V * TAU * 60.0) * smoothstep(k[5], k[8], V) * (1 - smoothstep(v_tip, v_tip + 0.02, V))
        w = worn(P, 34.0, 25)
        spire = smoothstep(0.35, 0.08, g).astype(F)
        bleach = np.clip(0.60 * w + 0.6 * spire, 0, 0.92)
        color = mix(color, chalk, bleach)
        inner_side = smoothstep(v_tip + 0.01, v_tip + 0.05, V).astype(F)
        color = mix(color, np.array([0.88, 0.70, 0.52], dtype=F), inner_side)
        pits = bore_pits(P, 0.0015, 27, 0.14) * (0.3 + 0.7 * w)
        height = (0.00004 * gl + 0.00012 * rib + 0.00003 * cords - 0.00011 * pits).astype(F) * (1 - 0.7 * inner_side)
        color = color * (1.0 + 0.05 * gl[..., None] * (1 - bleach[..., None])) * (1 - 0.45 * pits[..., None])
        rough = 0.50 + 0.30 * bleach + 0.1 * pits - 0.28 * inner_side
        return {"color": color, "height": height, "rough": rough, "ao": 1.0 - 0.25 * pits}

    paint_in = interior_paint(sh, base=(0.80, 0.42, 0.24), deep=(0.42, 0.14, 0.10), lip_col=(0.93, 0.74, 0.56), rough=0.22, lip_w=0.10)
    pose = rot_x(math.radians(118)) @ rot_y(math.radians(-90))
    return gastropod_prop(atlas, sh, paint_out, paint_in, (900, 380), (300, 240), pose, "7.8 cm long",
                          notes="thick flared lip, glossy dark orange interior")


# --------------------------------------------------------------------------- lettered olive

def olive(atlas):
    sh = Gastropod(
        "shell_olive", L=0.056, W=1.6,
        pts=[(0.165, -0.112), (0.205, -0.175), (0.228, -0.30), (0.230, -0.48), (0.205, -0.68), (0.155, -0.85),
             (0.095, -0.955), (0.050, -1.0), (0.015, -0.98), (0.006, -0.75), (0.010, -0.50), (0.04, -0.30),
             (0.085, -0.17)],
        cover=1, segs=[24, 16, 12, 8, 6, 6], visible=3, sinistral=False,
        wall=0.016, inner_turn=0.36, lip_taper=0.12, full_extra=2.0)
    k = sh.knots
    v_tip = k[8]

    def paint_out(ctx):
        U, V, P = ctx.U, ctx.V, ctx.P
        th, g = sh.theta_of(U)
        th = th.astype(F)
        base = np.array([0.86, 0.82, 0.74], dtype=F)
        grey = np.array([0.76, 0.74, 0.70], dtype=F)
        mark = np.array([0.52, 0.36, 0.24], dtype=F)
        n1 = fbm(P * 55.0, 3, seed=31)
        color = mix(base, grey, smoothstep(-0.3, 0.4, n1)[..., None] * 0.6)
        # "letters": tent-like zigzags, strongest in two spiral bands
        vv = V * 26.0
        tri = np.abs(np.mod(vv + 0.6 * fbm1(th * 3.0, 2, seed=32), 1.0) - 0.5)
        ph = th / TAU * 30.0 + 2.2 * tri + 0.4 * fbm1(V * 9.0, 2, seed=33)
        line = smoothstep(0.80, 0.97, np.abs(np.mod(ph, 1.0) - 0.5) * 2.0)
        bands = np.exp(-((V - k[3]) / 0.045) ** 2) + np.exp(-((V - k[5]) / 0.05) ** 2)
        strength = np.clip(0.30 + 0.75 * bands, 0, 1) * smoothstep(-0.5, 0.2, fbm1(th * 5.0 + V * 30.0, 2, seed=34))
        body = (smoothstep(k[1], k[2], V) * (1 - smoothstep(v_tip - 0.02, v_tip + 0.01, V))).astype(F)
        color = mix(color, mark, 0.80 * line * strength * body)
        color = mix(color, np.array([0.70, 0.56, 0.40], dtype=F), 0.25 * (bands * body))
        w = worn(P, 60.0, 35)
        color = mix(color, np.array([0.90, 0.89, 0.86], dtype=F), 0.45 * w * smoothstep(0.3, 0.6, fbm(P * 20.0, 2, seed=36)))
        inner_side = smoothstep(v_tip + 0.005, v_tip + 0.04, V).astype(F)
        color = mix(color, np.array([0.92, 0.88, 0.80], dtype=F), inner_side)
        gl = growth_lines(sh, U, V, 260, seed=37)
        height = (0.000012 * gl).astype(F)
        rough = 0.17 + 0.20 * w + 0.05 * n1
        return {"color": color, "height": height, "rough": rough}

    paint_in = interior_paint(sh, base=(0.90, 0.84, 0.74), deep=(0.62, 0.50, 0.44), lip_col=(0.88, 0.84, 0.76), rough=0.2)
    pose = rot_x(math.radians(100)) @ rot_y(math.radians(-90))
    return gastropod_prop(atlas, sh, paint_out, paint_in, (640, 300), (200, 200), pose, "5.6 cm long", notes="glossy")


# --------------------------------------------------------------------------- auger

def auger(atlas):
    sh = Gastropod(
        "shell_auger", L=0.046, W=1.17,
        pts=[(0.1065, -0.800), (0.104, -0.816), (0.113, -0.862), (0.1185, -0.900), (0.117, -0.915), (0.092, -0.950),
             (0.055, -0.982), (0.032, -1.0), (0.010, -0.985), (0.006, -0.90), (0.03, -0.83), (0.07, -0.795)],
        cover=4, segs=[12, 12, 10, 10, 8, 8, 8, 8, 6, 6, 6, 6, 5, 5, 5, 5, 4, 4, 4, 4], visible=6, sinistral=False,
        wall=0.010, inner_turn=0.40, lip_taper=0.25, full_extra=1.6)
    k = sh.knots
    v_cov, v_tip = k[5], k[8]

    def paint_out(ctx):
        U, V, P = ctx.U, ctx.V, ctx.P
        th, g = sh.theta_of(U)
        th = th.astype(F)
        base = np.array([0.80, 0.74, 0.66], dtype=F)
        tan = np.array([0.70, 0.56, 0.42], dtype=F)
        n1 = fbm(P * 70.0, 3, seed=41)
        color = mix(base, tan, smoothstep(-0.3, 0.5, n1)[..., None] * 0.6)
        side = (smoothstep(-0.005, 0.01, V) * (1 - smoothstep(v_cov, v_cov + 0.02, V))).astype(F)
        rib = np.cos(th * 24.0 + 1.5 * (V - k[2]) * 20.0)
        ribh = smoothstep(-0.2, 0.9, rib) * side
        band = np.exp(-((V - k[1]) / 0.012) ** 2).astype(F)
        color = mix(color, np.array([0.60, 0.44, 0.32], dtype=F), 0.45 * band)
        color = color * (0.90 + 0.14 * ribh[..., None])
        w = worn(P, 70.0, 43)
        bleach = np.clip(0.55 * w + 0.5 * smoothstep(0.35, 0.1, g), 0, 0.9)
        color = mix(color, np.array([0.90, 0.88, 0.84], dtype=F), bleach)
        height = (0.00011 * ribh * (0.4 + 0.6 * g / np.maximum(g.max(), 1e-6))).astype(F)
        rough = 0.45 + 0.3 * bleach
        return {"color": color, "height": height, "rough": rough}

    paint_in = interior_paint(sh, base=(0.82, 0.72, 0.60), deep=(0.50, 0.36, 0.28), lip_col=(0.80, 0.74, 0.66))
    pose = rot_x(math.radians(110)) @ rot_y(math.radians(-90))
    return gastropod_prop(atlas, sh, paint_out, paint_in, (640, 150), (96, 96), pose, "4.6 cm long", notes="")
