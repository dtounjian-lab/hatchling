"""Group A: loggerhead eggs and hatched eggshells (leathery, parchment-like, about 4 cm)."""
import math

import numpy as np

from . import core
from .core import Region, Prop, grid_part, merge_parts, settle, ground, rot_x, rot_y, rot_z
from .noise import F, fbm, fbm1, perlin, ridged, worley, smoothstep, mix, col

R_EGG = 0.0205
TAU = 2 * math.pi

SHELL_WHITE = np.array([0.955, 0.945, 0.915], dtype=F)
SHELL_STAIN = np.array([0.900, 0.855, 0.760], dtype=F)
SHELL_GREY = np.array([0.870, 0.865, 0.845], dtype=F)
INNER_IVORY = np.array([0.965, 0.950, 0.905], dtype=F)
INNER_FILM = np.array([0.935, 0.875, 0.700], dtype=F)
RESIDUE = np.array([0.780, 0.690, 0.500], dtype=F)


def sphere_dir(U, V):
    phi = TAU * np.asarray(U, dtype=np.float64)
    th = math.pi * np.asarray(V, dtype=np.float64)
    st = np.sin(th)
    return np.stack([st * np.cos(phi), st * np.sin(phi), -np.cos(th)], axis=-1)


def _unit(a):
    a = np.asarray(a, dtype=np.float64)
    return a / np.linalg.norm(a)


def apply_dents(P, dents, R, center):
    """Soft pushed-in dents: mirror the part of the surface above a plane, with a rounded rim."""
    for axis, half_angle, depth, soft in dents:
        a = _unit(axis)
        x = (P - center) @ a - R * math.cos(half_angle)
        e = soft * R
        sm = 0.5 * (x + np.sqrt(x * x + e * e))
        P = P - (2.0 * depth * sm)[..., None] * a
    return P


def make_egg_func(R, dents, seed, cut=None):
    center = np.array([0.0, 0.0, R])

    def f(U, V):
        if cut is not None:
            V = cut[0] + (cut[1] - cut[0]) * np.asarray(V, dtype=np.float64)
        d = sphere_dir(U, V)
        r = R * (1.0 + 0.014 * fbm(d * 1.4 + seed, 2, seed=seed).astype(np.float64))
        P = d * r[..., None] + center
        return apply_dents(P, dents, R, center)

    return f


# --------------------------------------------------------------------------- paint helpers

def sand_grains(P, density, seed=3, cell=0.00080):
    """Sand grains stuck to a surface. Returns (mask 0..1, dome height m, id)."""
    f1, f2, gid = worley(P / cell, seed=seed, jitter=0.9)
    rad = 0.26 + 0.18 * ((gid * 7.31) % 1.0)
    present = ((gid * 3.17) % 1.0) < density
    m = smoothstep(rad, rad * 0.55, f1) * present
    dome = np.sqrt(np.clip(1 - (f1 / rad) ** 2, 0, 1)) * present
    return m.astype(F), (dome * cell * rad * 1.1).astype(F), gid


def grain_color(gid):
    k = (gid * 11.7) % 1.0
    c = np.empty(gid.shape + (3,), dtype=F)
    c[...] = (0.80, 0.75, 0.66)
    c = np.where((k > 0.35)[..., None], np.array([0.72, 0.65, 0.54], dtype=F), c)
    c = np.where((k > 0.60)[..., None], np.array([0.88, 0.86, 0.81], dtype=F), c)
    c = np.where((k > 0.80)[..., None], np.array([0.56, 0.49, 0.41], dtype=F), c)
    c = np.where((k > 0.90)[..., None], np.array([0.24, 0.22, 0.21], dtype=F), c)
    c = np.where((k > 0.97)[..., None], np.array([0.62, 0.40, 0.26], dtype=F), c)
    return c


def paint_outer_shell(P, seed, sand_density, stain=0.35):
    """Chalky, faintly pitted, leathery outer surface. P in meters. Returns color, height, rough."""
    lo = fbm(P * 55.0 + seed, 4, seed=seed)
    mid = fbm(P * 240.0, 3, seed=seed + 5)
    color = np.empty(P.shape, dtype=F)
    color[...] = SHELL_WHITE
    st = smoothstep(-0.15, 0.55, lo + 0.35 * mid) * stain
    color = mix(color, SHELL_STAIN, st)
    gz = smoothstep(0.1, 0.6, fbm(P * 90.0 + 9.0, 3, seed=seed + 11)) * 0.35
    color = mix(color, SHELL_GREY, gz)
    # parchment cells and pits
    f1, f2, _ = worley(P / 0.0011, seed=seed + 1)
    crack = smoothstep(0.10, 0.0, f2 - f1)
    f1p, _, pid = worley(P / 0.00060, seed=seed + 2)
    pit = smoothstep(0.34, 0.08, f1p) * (pid > 0.45)
    chalk = perlin(P / 0.00028, seed=seed + 3)
    height = (-0.000012 * crack - 0.000030 * pit + 0.000006 * chalk + 0.000020 * mid).astype(F)
    color = color * (1.0 - 0.05 * crack[..., None] - 0.10 * pit[..., None]) * (1.0 + 0.02 * chalk[..., None])
    rough = 0.90 + 0.05 * pit - 0.04 * mid
    gm, gh, gid = sand_grains(P, sand_density, seed=seed + 4)
    color = mix(color, grain_color(gid), gm)
    height = height + gh
    rough = mix(rough, 0.52 + 0.3 * ((gid * 5.3) % 1.0), gm)
    return color, height, rough, gm


def egg_paint(R, dents, seed, half_buried=False, cut=None):
    def paint(ctx):
        P = ctx.P
        d = sphere_dir(ctx.U, ctx.V if cut is None else cut[0] + (cut[1] - cut[0]) * ctx.V).astype(F)
        z = P[..., 2]
        # more sand toward the bottom and in a few random patches
        patch = smoothstep(0.15, 0.6, fbm(d * 2.3 + 4.0, 3, seed=seed + 20))
        low = smoothstep(R * 1.1, 0.0, z)
        clump = smoothstep(-0.1, 0.5, fbm(P * 160.0 + 1.5, 3, seed=seed + 21))
        dens = 0.02 + 0.10 * patch + (0.25 + 0.65 * clump) * low * (0.35 + 0.65 * patch)
        if half_buried:
            dens = dens + 0.85 * smoothstep(0.0075, 0.0005, z)
        color, height, rough, gm = paint_outer_shell(P, seed, dens)
        ao = np.ones(z.shape, dtype=F)
        for axis, half_angle, depth, soft in dents:
            a = _unit(axis).astype(F)
            ca = np.clip(d @ a, -1, 1)
            t = np.arccos(ca)
            # reference frame around the dent axis for crease azimuth
            ref = _unit(np.cross(a, [0.3, 0.9, 0.2])).astype(F)
            ref2 = np.cross(a, ref).astype(F)
            az = np.arctan2(d @ ref2, d @ ref)
            band = np.exp(-((t - half_angle) / 0.22) ** 2)
            wob = fbm(d * 3.0 + 7.0, 2, seed=seed + 30)
            n_cr = 9.0
            crease = np.abs(np.sin(az * n_cr * 0.5 + 2.5 * wob))
            crease = smoothstep(0.25, 0.0, crease) * band * depth
            inside = smoothstep(half_angle, half_angle * 0.4, t) * depth
            height = height - 0.00016 * crease + 0.00006 * band * np.cos(az * 5 + 3 * wob) * depth
            color = color * (1.0 - 0.07 * crease[..., None])
            ao = ao * (1.0 - 0.30 * inside - 0.12 * crease)
        if half_buried:
            ao = ao * (0.6 + 0.4 * smoothstep(0.0, 0.006, z))
        return {"color": color, "height": height, "rough": rough, "ao": ao}

    return paint


# --------------------------------------------------------------------------- hatched shells

def _du(u, c):
    return np.mod(u - c + 0.5, 1.0) - 0.5


def make_open_shell(prm):
    """Returns (func, vcol) for a torn-open, partly collapsed eggshell cup.

    The wall follows a sphere from the bottom pole up to s_curl(u), then rolls back (or in) with its own
    curvature until the torn edge at s_max(u). Flaps and tears are irregular on purpose."""
    R = prm["R"]
    seed = prm["seed"]
    center = np.array([0.0, 0.0, R])

    def edge(U):
        U = np.asarray(U, dtype=np.float64)
        s = np.full(U.shape, prm["s_base"])
        cl = np.full(U.shape, prm.get("curl_len", 0.003))
        kap = np.full(U.shape, prm.get("curl_kappa", 60.0))
        for (c, w, extra, clen, kappa) in prm["flaps"]:
            x = np.clip(np.abs(_du(U, c)) / w, 0, 1)
            b = np.cos(x * math.pi / 2) ** 1.3
            s = s + extra * b
            cl = cl + (clen - prm.get("curl_len", 0.003)) * b
            kap = kap + (kappa - prm.get("curl_kappa", 60.0)) * b
        for (c, w, depth) in prm["tears"]:
            x = np.clip(np.abs(_du(U, c)) / w, 0, 1)
            s = s - depth * (1 - x) ** 0.75
            # the lips of a tear gape and roll away from each other
            lip = (1 - np.clip(np.abs(_du(U, c)) / (1.8 * w), 0, 1)) ** 1.5
            cl = cl + prm.get("lip_len", 0.0045) * lip
            kap = kap + prm.get("lip_kappa", 150.0) * lip * np.where(kap < 0, -1.0, 1.0)
        s = s + R * (0.07 * fbm1(U * 4.0 + seed, 3, seed=seed, period=4).astype(np.float64)
                     + 0.03 * fbm1(U * 19.0, 2, seed=seed + 1, period=19).astype(np.float64))
        s = np.clip(s, 0.35 * R, 3.0 * R)
        s_curl = np.clip(s - cl, 0.25 * R, None)
        s_curl = np.minimum(s_curl, 0.97 * math.pi * R)
        return s, s_curl, kap

    def f(U, V):
        U = np.asarray(U, dtype=np.float64)
        V = np.asarray(V, dtype=np.float64)
        s_max, s_curl, kap = edge(U)
        s = V * s_max
        # tear lines wander sideways instead of running straight up the meridians
        wander = prm.get("wander", 0.035)
        Uw = U + wander * V * V * np.sin(TAU * (2.0 * U + 0.15 * seed) + 5.0 * V)
        ss = np.minimum(s, s_curl)
        phi = ss / R
        rho = R * np.sin(phi)
        z = R * (1 - np.cos(phi))
        dl = np.maximum(s - s_curl, 0.0)
        a0 = s_curl / R
        k = np.where(np.abs(kap) < 1.0, 1.0, kap)
        rho = rho + (np.sin(a0) - np.sin(a0 - k * dl)) / k
        z = z + (np.cos(a0 - k * dl) - np.cos(a0)) / k
        # loose flaps are never flat: they ruffle along the torn edge and warp across their width
        flapz = smoothstep(0.0, 0.007, dl)
        ruff = prm.get("ruffle", 0.0011) * np.sin(TAU * (9.0 * U + 0.3 * seed) + 2.0 * np.sin(TAU * 3.0 * U)) * smoothstep(0.55, 1.0, V) ** 2
        warp = prm.get("flap_warp", 0.0030) * np.sin(TAU * (4.0 * U + 0.21 * seed) + 260.0 * dl) * flapz
        rho = rho + ruff + warp
        z = z + 0.6 * prm.get("flap_warp", 0.0030) * np.cos(TAU * (2.5 * U + 0.13 * seed) + 170.0 * dl) * flapz
        ang = TAU * Uw
        P = np.stack([rho * np.cos(ang), rho * np.sin(ang), z], axis=-1)
        P = apply_dents(P, prm.get("dents", []), R, center)
        # soft sag of the upper wall
        sq = prm.get("squash", 0.0)
        zz = P[..., 2]
        P = P * np.array([1.0, 1.0, 0.0]) + np.stack([np.zeros_like(zz)] * 2 + [zz * (1 - sq * smoothstep(0.2 * R, 2.0 * R, zz))], axis=-1)
        # buckling
        amp = prm.get("buckle", 0.0012)
        q = (P * prm.get("buckle_freq", 55.0)).astype(F)
        wob = np.stack([fbm(q + 3.1, 2, seed=seed + 40), fbm(q + 7.7, 2, seed=seed + 41), fbm(q + 11.3, 2, seed=seed + 42)], axis=-1)
        fade = smoothstep(0.0, 0.6 * R, P[..., 2])[..., None] * (1.0 + 1.6 * flapz[..., None])
        P = P + amp * wob.astype(np.float64) * fade
        sh = prm.get("shear", (0.0, 0.0))
        P = P + np.stack([sh[0] * P[..., 2], sh[1] * P[..., 2], np.zeros_like(zz)], axis=-1)
        M = prm.get("M")
        if M is not None:
            P = (P - center) @ np.asarray(M).T + center
        return P

    return f, edge


def open_outer_paint(prm, edge):
    R, seed = prm["R"], prm["seed"]

    def paint(ctx):
        P = ctx.P
        U, V = ctx.U, ctx.V
        patch = smoothstep(0.1, 0.6, fbm(P * 60.0 + 2.0, 3, seed=seed + 20))
        dens = 0.05 + 0.22 * patch + 0.35 * smoothstep(0.5, 0.0, V)
        color, height, rough, gm = paint_outer_shell(P, seed, dens, stain=0.5)
        s_max, s_curl, kap = edge(U)
        curlz = smoothstep(-0.002, 0.004, V * s_max - s_curl).astype(F)
        # long soft creases running up into the flaps, and wrinkles across the roll
        wr = np.sin(U * TAU * 23 + 4 * fbm(P * 80.0, 2, seed=seed + 21))
        height = height + 0.00007 * wr * curlz * smoothstep(0.2, 1.0, V)
        cr = ridged(P * 130.0 + 5.0, 3, seed=seed + 22)
        height = height - 0.00009 * smoothstep(0.55, 0.9, cr)
        color = color * (1.0 - 0.06 * smoothstep(0.6, 0.95, cr)[..., None])
        # torn edge: slightly frayed, thinner, a touch more yellow
        e = smoothstep(0.93, 1.0, V).astype(F)
        fray = perlin(np.stack([U * 300.0, V * 30.0, np.zeros_like(U)], axis=-1), seed=seed + 23)
        color = mix(color, np.array([0.90, 0.85, 0.72], dtype=F), 0.55 * e)
        height = height + 0.00004 * fray * e
        ao = 1.0 - 0.10 * smoothstep(0.6, 0.95, cr)
        return {"color": color, "height": height, "rough": rough, "ao": ao}

    return paint


def open_inner_paint(prm, edge):
    R, seed = prm["R"], prm["seed"]

    def paint(ctx):
        P = ctx.P
        U, V = ctx.U, ctx.V
        color = np.empty(P.shape, dtype=F)
        color[...] = INNER_IVORY
        film = smoothstep(-0.2, 0.5, fbm(P * 70.0 + 13.0, 3, seed=seed + 50))
        color = mix(color, INNER_FILM, 0.55 * film)
        # dried residue pooling toward the bottom of the cup
        pool = smoothstep(0.55, 0.05, V) * smoothstep(-0.3, 0.4, fbm(P * 110.0, 3, seed=seed + 51))
        color = mix(color, RESIDUE, 0.55 * pool)
        # membrane wrinkles: fine, mostly parallel, wandering
        w1 = np.sin(V * 170.0 + 6.0 * fbm(P * 45.0, 2, seed=seed + 52) + U * TAU * 3)
        w2 = ridged(P * 210.0, 2, seed=seed + 53)
        height = (0.000018 * w1 * film + 0.000035 * smoothstep(0.6, 0.95, w2) * film).astype(F)
        # the membrane lifts and peels near the torn edge
        e = smoothstep(0.86, 1.0, V).astype(F)
        peel = smoothstep(0.1, 0.5, fbm(np.stack([U * 40.0, V * 6.0, np.zeros_like(U)], -1), 2, seed=seed + 54)) * e
        color = mix(color, np.array([0.88, 0.76, 0.48], dtype=F), 0.75 * peel)
        color = mix(color, np.array([0.90, 0.80, 0.56], dtype=F), 0.45 * smoothstep(0.80, 1.0, V).astype(F))
        height = height + 0.00006 * peel
        rough = 0.46 - 0.12 * film + 0.25 * pool + 0.15 * peel
        gm, gh, gid = sand_grains(P, 0.05 + 0.4 * smoothstep(0.35, 0.0, V), seed=seed + 55)
        color = mix(color, grain_color(gid), gm)
        height = height + gh
        rough = mix(rough, 0.6, gm)
        ao = 0.50 + 0.50 * smoothstep(0.05, 0.85, V)
        color = color * (0.90 + 0.10 * smoothstep(0.0, 0.7, V))[..., None]
        return {"color": color, "height": height, "rough": rough, "ao": ao}

    return paint


def open_shell_prop(atlas, name, prm, nu=38, pose=None):
    f, edge = make_open_shell(prm)
    r_out = atlas.add(Region(name + "_out", 448, 224, open_outer_paint(prm, edge), func=f, wrap_u=True))
    r_in = atlas.add(Region(name + "_in", 384, 192, open_inner_paint(prm, edge), func=f, wrap_u=True))

    def build():
        us = list(np.linspace(0, 1, nu + 1))
        for (c, w, depth) in prm["tears"]:
            us += [c % 1.0, (c - 0.3 * w) % 1.0, (c + 0.3 * w) % 1.0]
        us = np.array(sorted(us))
        keepu = [us[0]]
        for u in us[1:]:
            if u - keepu[-1] > 0.006:
                keepu.append(u)
        keepu[-1] = 1.0
        us = np.array(keepu)
        vs = np.concatenate([np.linspace(0, 0.45, 5), np.linspace(0.45, 1.0, 13)[1:]])
        thick = 0.00042

        def vc(U, V):
            return smoothstep(0.2, 0.95, V)

        def off(U, V):
            return thick * (1.0 - smoothstep(0.90, 1.0, V))

        outer = grid_part(r_out, f, us, vs, vcol=vc)
        inner = grid_part(r_in, f, us, vs, flip=True, offset=off, vcol=vc)
        part = merge_parts([outer, inner])
        M = np.eye(3) if pose is None else pose
        return Prop(name, settle(part, M, search=0.5, steps=31), "eggs",
                    size_note=prm.get("note", "hatched egg, torn open"), notes="thin two sided wall, COLOR_0.r = thinness")

    return build


def make_piece(prm):
    L, Wd, seed = prm["L"], prm["W"], prm["seed"]
    kappa, twist, cup = prm.get("kappa", 100.0), prm.get("twist", 0.0), prm.get("cup", 20.0)

    def f(U, V):
        U = np.asarray(U, dtype=np.float64)
        V = np.asarray(V, dtype=np.float64)
        x = (U - 0.5) * L
        prof = (1 - np.abs(2 * U - 1) ** prm.get("p", 2.5)) ** prm.get("q", 0.6)
        prof = prof * (1 + 0.30 * fbm1(U * 3.0 + seed, 3, seed=seed).astype(np.float64))
        wv = Wd * np.clip(prof, 0.02, None)
        y = (V - 0.5) * wv + 0.15 * Wd * fbm1(U * 2.3 + 5.0, 2, seed=seed + 1).astype(np.float64)
        y = y + 0.05 * Wd * fbm1(U * 11.0 + V * 3.0, 2, seed=seed + 2).astype(np.float64) * (2 * V - 1)
        z0 = cup * y * y
        tw = twist * (U - 0.5)
        yy = y * np.cos(tw) - z0 * np.sin(tw)
        zz = y * np.sin(tw) + z0 * np.cos(tw)
        k = kappa * (1.0 + prm.get("kgrow", 0.0) * (U - 0.5))
        th = k * x
        ks = np.where(np.abs(k) < 1e-3, 1e-3, k)
        cx = np.sin(th) / ks
        cz = (1 - np.cos(th)) / ks
        nx, nz = -np.sin(th), np.cos(th)
        return np.stack([cx + nx * zz, yy, cz + nz * zz], axis=-1)

    return f


def piece_prop(atlas, name, prm):
    f = make_piece(prm)
    seed = prm["seed"]

    def p_out(ctx):
        color, height, rough, gm = paint_outer_shell(ctx.P, seed, 0.10, stain=0.55)
        e = smoothstep(0.80, 1.0, np.maximum(np.abs(2 * ctx.V - 1), np.abs(2 * ctx.U - 1) ** 3)).astype(F)
        color = mix(color, np.array([0.90, 0.85, 0.72], dtype=F), 0.5 * e)
        return {"color": color, "height": height, "rough": rough}

    def p_in(ctx):
        P = ctx.P
        color = np.empty(P.shape, dtype=F)
        color[...] = INNER_IVORY
        film = smoothstep(-0.2, 0.5, fbm(P * 90.0 + 3.0, 3, seed=seed + 50))
        color = mix(color, INNER_FILM, 0.6 * film)
        w1 = np.sin(ctx.U * 60.0 + 5.0 * fbm(P * 60.0, 2, seed=seed + 52))
        height = (0.00002 * w1 * film).astype(F)
        return {"color": color, "height": height, "rough": 0.44 - 0.1 * film}

    r_out = atlas.add(Region(name + "_out", 176, 72, p_out, func=f))
    r_in = atlas.add(Region(name + "_in", 144, 60, p_in, func=f))

    def build():
        us = np.linspace(0, 1, prm.get("nu", 15))
        vs = np.linspace(0, 1, prm.get("nv", 5))
        thick = 0.0004

        def off(U, V):
            e = np.maximum(np.abs(2 * V - 1), np.abs(2 * U - 1))
            return thick * (1.0 - smoothstep(0.8, 1.0, e))

        def vc(U, V):
            return np.full(np.shape(U), 0.9)

        outer = grid_part(r_out, f, us, vs, vcol=vc)
        inner = grid_part(r_in, f, us, vs, flip=True, offset=off, vcol=vc)
        part = merge_parts([outer, inner])
        return Prop(name, settle(part, prm.get("M", np.eye(3)), search=0.6, steps=31), "eggs",
                    size_note="%.1f cm curled strip" % (prm["L"] * 100), notes="thin two sided, COLOR_0.r = thinness")

    return build


# --------------------------------------------------------------------------- group

def define(atlas):
    """Register regions on the atlas. Returns a list of build() callables producing Props."""
    builders = []
    R = R_EGG

    def whole(name, dents, seed, note, tex=(512, 256), nu=32, nv=17):
        f = make_egg_func(R, dents, seed)
        reg = atlas.add(Region(name, tex[0], tex[1], egg_paint(R, dents, seed), func=f, wrap_u=True))

        def build():
            us = np.linspace(0, 1, nu + 1)
            vs = np.linspace(0, 1, nv)
            part = grid_part(reg, f, us, vs, vcol=lambda U, V: np.full(np.shape(U), 0.12))
            return Prop(name, ground(part), "eggs", size_note=note, notes="COLOR_0.r = thinness")

        return build

    builders.append(whole("egg_whole", [((0.55, -0.25, 0.80), math.radians(27), 0.55, 0.16)], 11, "4.1 cm egg, one shallow dimple"))
    builders.append(whole("egg_dented", [((0.30, -0.55, 0.78), math.radians(56), 0.80, 0.20),
                                         ((-0.7, 0.5, 0.2), math.radians(20), 0.4, 0.15)], 23, "4.1 cm egg with a big soft dent"))

    # half buried: the top 58 percent of the egg, cut 1.5 mm under the ground plane
    def half():
        name = "egg_half_buried"
        dents = [((-0.4, 0.3, 0.86), math.radians(24), 0.45, 0.18)]
        cut = (0.44, 1.0)
        f_full = make_egg_func(R, dents, 37)
        zcut = float(f_full(np.array([0.0]), np.array([cut[0]]))[0, 2]) + 0.0015

        def f(U, V):
            P = make_egg_func(R, dents, 37, cut=cut)(U, V)
            return P - np.array([0.0, 0.0, zcut])

        reg = atlas.add(Region(name, 448, 176, egg_paint(R, dents, 37, half_buried=True, cut=cut), func=f, wrap_u=True))

        def build():
            us = np.linspace(0, 1, 29)
            vs = np.linspace(0, 1, 10)
            part = grid_part(reg, f, us, vs, vcol=lambda U, V: np.full(np.shape(U), 0.12))
            lo, hi = part.verts.min(axis=0), part.verts.max(axis=0)
            part = part.transformed(None, [-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, 0.0])
            return Prop(name, part, "eggs", size_note="4.1 cm egg, top 2.4 cm above ground",
                        notes="open underneath, extends 1.5 mm below y = 0")

        return build

    builders.append(half())

    # A: still mostly a ball. One long slit and two short tears around a hole near the top, the cap pieces
    # peeled back and rolled, one side caved in.
    open_a = dict(
        R=0.0198, seed=5, s_base=0.0198 * math.radians(128),
        flaps=[(0.20, 0.20, 0.0125, 0.0150, 260.0),
               (0.56, 0.16, 0.0080, 0.0070, -190.0),
               (0.83, 0.12, 0.0105, 0.0120, 340.0)],
        tears=[(0.385, 0.060, 0.0230), (0.715, 0.030, 0.0090), (0.985, 0.045, 0.0150)],
        dents=[((0.95, 0.25, 0.15), math.radians(46), 0.80, 0.24), ((-0.45, -0.85, 0.55), math.radians(26), 0.5, 0.2)],
        squash=0.10, buckle=0.0014, buckle_freq=60.0, shear=(0.06, -0.04), curl_len=0.0025, curl_kappa=70.0,
        wander=0.045, note="hatched egg, still mostly a ball, torn open near the top, flaps rolled back",
    )
    builders.append(open_shell_prop(atlas, "eggshell_open_a", open_a, pose=rot_y(math.radians(38)) @ rot_x(math.radians(-22))))

    # B: emptied and deflated, lying on its side: a deep tear almost to the base, the wall sagging flat,
    # the lips of the tear rolling inward as it dries.
    open_b = dict(
        R=0.0195, seed=9, s_base=0.0195 * math.radians(112),
        flaps=[(0.25, 0.26, 0.0210, 0.0180, 210.0),
               (0.63, 0.14, 0.0060, 0.0110, -230.0),
               (0.86, 0.10, 0.0130, 0.0100, -160.0)],
        tears=[(0.48, 0.075, 0.0310), (0.745, 0.030, 0.0110), (0.985, 0.050, 0.0190)],
        dents=[((0.15, 0.10, 1.0), math.radians(66), 0.85, 0.26), ((0.9, -0.3, 0.1), math.radians(38), 0.65, 0.2)],
        squash=0.36, buckle=0.0024, buckle_freq=48.0, shear=(-0.10, 0.16), curl_len=0.004, curl_kappa=110.0,
        wander=0.06, note="hatched egg, deflated and lying on its side, one deep tear",
    )
    builders.append(open_shell_prop(atlas, "eggshell_open_b", open_b, pose=rot_x(math.radians(78)) @ rot_z(math.radians(35))))

    builders.append(piece_prop(atlas, "eggshell_piece_a", dict(L=0.034, W=0.010, seed=31, kappa=210.0, twist=1.1, cup=30.0, kgrow=0.9, nu=19,
                                                             M=rot_x(math.radians(80)))))
    builders.append(piece_prop(atlas, "eggshell_piece_b", dict(L=0.021, W=0.015, seed=41, kappa=120.0, twist=-0.7, cup=55.0, p=3.0, q=0.5, kgrow=1.2,
                                                             nu=11, nv=6, M=rot_x(math.radians(180)))))
    builders.append(piece_prop(atlas, "eggshell_piece_c", dict(L=0.030, W=0.0075, seed=53, kappa=95.0, twist=4.2, cup=60.0, kgrow=-1.4, nu=19,
                                                             M=rot_x(math.radians(20)))))
    return builders
