"""Group D: wrack line and dune plants. Alpha-tested cards on real stem geometry, one 2048 atlas with alpha.

Sprites are painted in numpy: U runs along a leaf from base to tip, V across it."""
import math

import numpy as np

from .core import (Region, Prop, Part, merge_parts, ground, fix_winding, clean_part, tube_part, ribbon_part, rot_x,
                   rot_y, rot_z)
from .noise import F, fbm, fbm1, perlin, ridged, worley, smoothstep, mix

TAU = 2 * math.pi


def _n(v):
    v = np.asarray(v, dtype=np.float64)
    return v / max(np.linalg.norm(v), 1e-12)


def seg_dist(x, y, ax, ay, bx, by):
    px, py = x - ax, y - ay
    dx, dy = bx - ax, by - ay
    t = np.clip((px * dx + py * dy) / (dx * dx + dy * dy + 1e-20), 0, 1)
    return np.hypot(px - t * dx, py - t * dy), t


def P2(U, V, sx=1.0, sy=1.0, z=0.0):
    return np.stack([U * sx, V * sy, np.full_like(U, z)], axis=-1)


# --------------------------------------------------------------------------- sprites: sargassum

def sarg_leaf_paint(seed, dried=0.0, teeth=10, width=0.9):
    def paint(ctx):
        U, V = ctx.U, ctx.V
        x = U
        y = (V - 0.5) * 2
        prof = np.clip(x, 0, 1) ** 0.55 * np.clip(1 - x, 0, 1) ** 0.55 * 2.05
        prof = prof * (1 + 0.10 * fbm1(x * 3.0 + seed, 2, seed=seed))
        side = np.sign(y)
        ph = x * teeth + 0.5 * (side > 0) + 0.15 * fbm1(x * 5.0 + side * 3.0, 2, seed=seed + 1)
        tooth = np.mod(ph, 1.0) ** 1.6
        w = width * prof * (0.70 + 0.34 * tooth)
        w = np.maximum(w, 0.10 * (x < 0.14) * (x > 0.0))  # short stalk
        wav = 0.05 * np.sin(x * 9.0 + seed)  # the blade wanders a little
        d = w - np.abs(y - wav * prof)
        alpha = smoothstep(-0.02, 0.02, d)
        gold = np.array([0.78, 0.58, 0.17], dtype=F)
        amber = np.array([0.62, 0.40, 0.10], dtype=F)
        brown = np.array([0.30, 0.19, 0.08], dtype=F)
        n = fbm(P2(U, V, 9.0, 3.0, seed), 4, seed=seed + 2)
        color = mix(gold, amber, smoothstep(-0.3, 0.5, n))
        color = mix(color, brown, np.clip(dried + 0.35 * smoothstep(0.1, 0.6, fbm(P2(U, V, 5.0, 2.0, seed + 9), 3, seed=seed + 3)) * (0.3 + dried), 0, 0.92))
        mid = np.exp(-((y - wav * prof) / 0.10) ** 2)
        color = mix(color, color * 0.62, 0.7 * mid)
        # paler toothed margin and tiny dark dots (cryptostomata)
        marg = smoothstep(0.30, 0.0, d)
        color = mix(color, np.array([0.88, 0.74, 0.34], dtype=F), 0.35 * marg * (1 - dried))
        f1, f2, did = worley(P2(U, V, 46.0, 9.0), seed=seed + 4)
        dots = smoothstep(0.22, 0.10, f1) * (did < 0.5)
        color = color * (1 - 0.45 * dots[..., None])
        crink = fbm(P2(U, V, 14.0, 4.0, seed + 5), 3, seed=seed + 5)
        height = (0.00035 * mid + 0.00030 * crink - 0.00008 * dots).astype(F)
        rough = 0.42 + 0.25 * dried + 0.1 * n
        return {"color": color, "alpha": alpha, "height": height, "rough": rough}

    return paint


def sarg_stem_paint(ctx):
    U, V = ctx.U, ctx.V
    n = fbm(P2(U, V, 40.0, 3.0), 3, seed=401)
    bead = np.sin(U * 160.0) * 0.5 + 0.5
    color = mix(np.array([0.44, 0.29, 0.10], dtype=F), np.array([0.62, 0.44, 0.16], dtype=F), smoothstep(-0.3, 0.5, n))
    color = color * (0.85 + 0.2 * bead[..., None])
    return {"color": color, "height": 0.00015 * bead + 0.0001 * n, "rough": 0.6}


def sarg_bladder_paint(ctx):
    U, V = ctx.U, ctx.V
    n = fbm(P2(U, V, 5.0, 5.0), 3, seed=402)
    pale = np.array([0.86, 0.76, 0.40], dtype=F)
    olive = np.array([0.70, 0.56, 0.20], dtype=F)
    color = mix(pale, olive, smoothstep(-0.2, 0.6, n) * 0.6)
    color = mix(color, np.array([0.50, 0.34, 0.12], dtype=F), 0.7 * smoothstep(0.22, 0.02, V) + 0.5 * smoothstep(0.93, 1.0, V))
    return {"color": color, "height": 0.00004 * n, "rough": 0.30 + 0.1 * n}


# --------------------------------------------------------------------------- sprites: seagrass, sea oats

def seagrass_paint(seed):
    def paint(ctx):
        U, V = ctx.U, ctx.V
        y = (V - 0.5) * 2
        edge = 0.88 + 0.06 * fbm1(U * 18.0 + seed, 3, seed=seed)
        # frayed, torn ends
        tip = smoothstep(1.0, 0.93, U + 0.05 * fbm1(V * 9.0 + seed, 2, seed=seed + 1))
        base = smoothstep(0.0, 0.03, U - 0.02 * np.abs(fbm1(V * 7.0, 2, seed=seed + 2)))
        split = smoothstep(0.03, 0.06, np.abs(y - 0.2 * np.sin(seed)) + (1 - smoothstep(0.80, 0.97, U)) * 0.5)
        alpha = smoothstep(-0.03, 0.03, edge - np.abs(y)) * tip * base * split
        n = fbm(P2(U, V, 10.0, 2.0, seed), 4, seed=seed + 3)
        dark = np.array([0.085, 0.070, 0.050], dtype=F)
        brown = np.array([0.26, 0.20, 0.12], dtype=F)
        tan = np.array([0.52, 0.47, 0.34], dtype=F)
        color = mix(dark, brown, smoothstep(-0.3, 0.5, n))
        dry = smoothstep(0.15, 0.6, fbm(P2(U, V, 4.0, 1.5, seed + 4), 3, seed=seed + 4))
        color = mix(color, tan, 0.6 * dry)
        veins = np.sin(y * 34.0)
        color = color * (0.9 + 0.12 * veins[..., None])
        # white calcareous crust of dried epiphytes
        f1, f2, cid = worley(P2(U, V, 70.0, 7.0), seed=seed + 5)
        crust = smoothstep(0.30, 0.12, f1) * (cid < 0.22)
        color = mix(color, np.array([0.80, 0.79, 0.74], dtype=F), 0.8 * crust)
        height = (0.00012 * veins + 0.00025 * n + 0.0002 * crust).astype(F)
        return {"color": color, "alpha": alpha, "height": height, "rough": 0.62 + 0.25 * dry}

    return paint


def oat_blade_paint(seed, dead=0.0):
    def paint(ctx):
        U, V = ctx.U, ctx.V
        y = (V - 0.5) * 2
        w = (1 - np.clip(U, 0, 1) ** 2.2) ** 0.9 * (0.55 + 0.45 * (1 - U)) * 0.92
        w = w * (1 + 0.04 * fbm1(U * 30.0 + seed, 2, seed=seed))
        alpha = smoothstep(-0.05, 0.05, w - np.abs(y))
        green = np.array([0.40, 0.47, 0.22], dtype=F)
        pale = np.array([0.56, 0.60, 0.33], dtype=F)
        straw = np.array([0.78, 0.69, 0.44], dtype=F)
        grey = np.array([0.60, 0.54, 0.42], dtype=F)
        n = fbm(P2(U, V, 20.0, 1.5, seed), 4, seed=seed + 1)
        color = mix(green, pale, smoothstep(-0.3, 0.5, n))
        dry = np.clip(dead + smoothstep(0.55, 0.95, U + 0.15 * n) * (1 - dead), 0, 1)
        color = mix(color, mix(straw, grey, smoothstep(0.0, 0.6, fbm(P2(U, V, 7.0, 1.0, seed + 7), 3, seed=seed + 2))), dry)
        veins = np.sin(y / np.maximum(w, 0.05) * 14.0)
        mid = np.exp(-(y / 0.10) ** 2)
        color = color * (0.92 + 0.08 * veins[..., None])
        color = mix(color, color * 1.18, 0.5 * mid)
        spots = smoothstep(0.5, 0.8, fbm(P2(U, V, 60.0, 4.0, seed + 3), 3, seed=seed + 3)) * dry
        color = mix(color, np.array([0.40, 0.30, 0.20], dtype=F), 0.4 * spots)
        height = (0.00008 * veins - 0.0002 * mid).astype(F)
        return {"color": color, "alpha": alpha, "height": height, "rough": 0.55 + 0.25 * dry}

    return paint


def oat_stalk_paint(ctx):
    U, V = ctx.U, ctx.V
    n = fbm(P2(U, V, 30.0, 2.0), 3, seed=411)
    straw = np.array([0.80, 0.72, 0.46], dtype=F)
    green = np.array([0.52, 0.56, 0.30], dtype=F)
    color = mix(green, straw, smoothstep(0.15, 0.6, U + 0.1 * n))
    node = np.exp(-((np.mod(U * 6.0, 1.0) - 0.5) / 0.03) ** 2)
    color = mix(color, np.array([0.50, 0.38, 0.22], dtype=F), 0.7 * node)
    return {"color": color, "height": 0.0003 * node + 0.00005 * np.sin(V * 40.0), "rough": 0.5}


def oat_spray_paint(seed):
    """A drooping branch of flat, herringbone-scaled spikelets. Top centre attaches to the stalk."""
    def paint(ctx):
        U, V = ctx.U, ctx.V
        x = (U - 0.5) * 0.10
        y = (V - 1.0) * 0.15  # 0 at the top, -0.15 at the bottom
        rng = np.random.default_rng(seed)
        alpha = np.zeros(U.shape, dtype=F)
        color = np.empty(U.shape + (3,), dtype=F)
        color[...] = (0.80, 0.68, 0.38)
        height = np.zeros(U.shape, dtype=F)
        # the branchlet: a wavy line down the middle
        cx = 0.006 * np.sin(-y * 55.0 + seed) + 0.004 * np.sin(-y * 120.0)
        stem = smoothstep(0.0010, 0.0005, np.abs(x - cx)) * (y > -0.118)
        alpha = np.maximum(alpha, stem)
        color = mix(color, np.array([0.62, 0.52, 0.28], dtype=F), stem)
        nsp = 9
        for i in range(nsp):
            sy = -0.008 - 0.108 * (i + 0.3 * rng.random()) / nsp
            sx0 = 0.006 * math.sin(-sy * 55.0 + seed) + 0.004 * math.sin(-sy * 120.0)
            sgn = 1 if i % 2 == 0 else -1
            ang = math.radians(-90 + sgn * rng.uniform(18, 52))
            ped = rng.uniform(0.004, 0.010)
            ln = rng.uniform(0.020, 0.030)
            wd = rng.uniform(0.0085, 0.0115)
            ca, sa = math.cos(ang), math.sin(ang)
            bx, by = sx0 + ca * ped, sy + sa * ped
            pd, _ = seg_dist(x, y, sx0, sy, bx, by)
            pedm = smoothstep(0.0007, 0.0003, pd)
            alpha = np.maximum(alpha, pedm)
            a = (x - bx) * ca + (y - by) * sa
            b = -(x - bx) * sa + (y - by) * ca
            s = a / ln
            sc = np.clip(s, 0, 1)
            w = wd / 2 * np.clip(np.sin(math.pi * sc ** 0.75), 0, 1) ** 0.6
            m = (s > 0) & (s < 1)
            d = (w - np.abs(b)) * m
            inside = smoothstep(-0.0002, 0.0003, d) * m
            # herringbone lemmas: chevrons pointing at the tip, a keel down the middle
            chev = np.sin((a + np.abs(b) * 1.15) / 0.0030 * TAU)
            tone = rng.uniform(0.9, 1.1)
            c0 = np.array([0.90, 0.80, 0.50], dtype=F) * tone
            c1 = np.array([0.70, 0.55, 0.26], dtype=F) * tone
            sc_col = mix(c1, c0, smoothstep(-0.6, 0.6, chev))
            keel = np.exp(-(b / 0.0007) ** 2)
            sc_col = mix(sc_col, c1 * 0.85, 0.5 * keel)
            rim = smoothstep(0.0012, 0.0, d)
            sc_col = mix(sc_col, c1 * 0.8, 0.5 * rim)
            color = np.where((inside > 0.5)[..., None], sc_col, color)
            height = np.where(inside > 0.5, 0.0002 * smoothstep(-0.6, 0.6, chev) + 0.0006 * np.sqrt(np.clip(d / (wd / 2), 0, 1)), height)
            alpha = np.maximum(alpha, inside)
        return {"color": color, "alpha": alpha, "height": height, "rough": 0.6}

    return paint


# --------------------------------------------------------------------------- sprites: railroad vine, sea grape

def mg_leaf_paint(ctx):
    U, V = ctx.U, ctx.V
    x = (U - 0.5) * 2
    y = (V - 0.5) * 2   # petiole at y = -1 (bottom), notched apex at the top
    r = np.hypot(x, y * 0.96)
    th = np.arctan2(x, y)  # 0 at the apex
    rad = 0.93 * (1 - 0.20 * np.exp(-(th / 0.34) ** 2)) * (1 - 0.08 * np.exp(-((np.abs(th) - math.pi) / 0.4) ** 2))
    rad = rad * (1 + 0.012 * np.sin(th * 9.0))
    alpha = smoothstep(-0.02, 0.02, rad - r)
    green = np.array([0.20, 0.36, 0.13], dtype=F)
    lite = np.array([0.32, 0.48, 0.18], dtype=F)
    n = fbm(P2(U, V, 6.0, 6.0), 4, seed=421)
    color = mix(green, lite, smoothstep(-0.3, 0.5, n))
    mid = np.exp(-(x / 0.035) ** 2) * (y > -1.0) * (y < 0.72)
    veins = np.zeros(U.shape, dtype=F)
    for i in range(8):
        y0 = -0.78 + 0.185 * i
        for sgn in (-1, 1):
            d, t = seg_dist(x, y, 0.0, y0, sgn * 0.95, y0 + 0.50 + 0.03 * i)
            veins = np.maximum(veins, smoothstep(0.022, 0.006, d) * (1 - 0.5 * t))
    vein_col = np.array([0.56, 0.66, 0.34], dtype=F)
    color = mix(color, vein_col, 0.75 * np.maximum(mid, veins * 0.7))
    marg = smoothstep(0.12, 0.0, rad - r)
    color = mix(color, np.array([0.50, 0.54, 0.22], dtype=F), 0.35 * marg)
    spots = smoothstep(0.55, 0.8, fbm(P2(U, V, 22.0, 22.0), 3, seed=422))
    color = mix(color, np.array([0.50, 0.40, 0.18], dtype=F), 0.35 * spots)
    height = (-0.0003 * np.maximum(mid, veins * 0.6) + 0.0002 * n).astype(F)
    return {"color": color, "alpha": alpha, "height": height, "rough": 0.32 + 0.2 * spots}


def mg_flower_paint(ctx):
    U, V = ctx.U, ctx.V
    x = (U - 0.5) * 2
    y = (V - 0.5) * 2
    r = np.hypot(x, y)
    th = np.arctan2(y, x)
    rad = 0.94 * (1 + 0.035 * np.cos(5 * th) + 0.012 * np.sin(17 * th))
    alpha = smoothstep(-0.02, 0.02, rad - r)
    pink = np.array([0.86, 0.52, 0.76], dtype=F)
    pale = np.array([0.95, 0.76, 0.90], dtype=F)
    deep = np.array([0.52, 0.10, 0.40], dtype=F)
    color = mix(pink, pale, smoothstep(0.45, 0.95, r))
    star = np.abs(np.cos(2.5 * th)) ** 6
    color = mix(color, np.array([0.70, 0.26, 0.60], dtype=F), 0.55 * star * smoothstep(0.95, 0.2, r))
    color = mix(color, deep, smoothstep(0.42, 0.10, r))
    crepe = np.sin(th * 40.0 + 3 * r)
    height = (0.00008 * crepe * smoothstep(0.2, 0.8, r)).astype(F)
    return {"color": color * (0.96 + 0.04 * crepe[..., None]), "alpha": alpha, "height": height, "rough": 0.55}


def mg_stem_paint(ctx):
    U, V = ctx.U, ctx.V
    n = fbm(P2(U, V, 30.0, 2.0), 3, seed=431)
    color = mix(np.array([0.36, 0.40, 0.18], dtype=F), np.array([0.50, 0.26, 0.20], dtype=F), smoothstep(-0.2, 0.5, n))
    return {"color": color, "height": 0.0001 * n, "rough": 0.45}


def grape_leaf_paint(seed, fresh=0.0):
    def paint(ctx):
        U, V = ctx.U, ctx.V
        x = (U - 0.5) * 2
        y = (V - 0.5) * 2   # petiole at the bottom
        r = np.hypot(x * 0.94, y)
        th = np.arctan2(x, -y)  # 0 at the petiole
        rad = 0.94 * (1 - 0.17 * np.exp(-(th / 0.30) ** 2)) * (1 + 0.02 * np.sin(th * 7.0 + seed) + 0.03 * fbm1(th * 2.0 + seed, 2, seed=seed))
        # a few bites out of the edge and a hole or two
        bites = np.zeros(U.shape, dtype=F)
        rng = np.random.default_rng(seed)
        for i in range(4):
            a = rng.uniform(0.6, 5.6)
            rr = rng.uniform(0.07, 0.16)
            cx, cy = math.sin(a) * 0.95, -math.cos(a) * 0.95
            if i == 3:
                cx, cy, rr = rng.uniform(-0.4, 0.4), rng.uniform(-0.3, 0.5), 0.05
            dd = np.hypot(x - cx, y - cy) / rr + 0.25 * fbm(P2(U, V, 14.0, 14.0, i), 2, seed=seed + i)
            bites = np.maximum(bites, smoothstep(1.0, 0.9, dd))
        alpha = smoothstep(-0.015, 0.015, rad - r) * (1 - bites)
        rust = np.array([0.50, 0.24, 0.12], dtype=F)
        tan = np.array([0.66, 0.46, 0.25], dtype=F)
        dark = np.array([0.26, 0.13, 0.08], dtype=F)
        gold = np.array([0.80, 0.58, 0.22], dtype=F)
        n = fbm(P2(U, V, 5.0, 5.0, seed), 4, seed=seed + 1)
        n2 = fbm(P2(U, V, 16.0, 16.0, seed), 4, seed=seed + 2)
        color = mix(rust, tan, smoothstep(-0.3, 0.5, n))
        color = mix(color, gold, fresh * smoothstep(-0.2, 0.4, n2))
        color = mix(color, dark, 0.6 * smoothstep(0.2, 0.7, n2) * (1 - 0.5 * fresh))
        # midrib and side veins fanning from the base, with finer branches
        veins = np.zeros(U.shape, dtype=F)
        d, t = seg_dist(x, y, 0.0, -0.80, 0.0, 0.92)
        veins = np.maximum(veins, smoothstep(0.030, 0.008, d) * (1 - 0.6 * t))
        for i in range(6):
            y0 = -0.74 + 0.20 * i
            for sgn in (-1, 1):
                ang = math.radians(28 + 9 * i)
                ex, ey = sgn * math.sin(ang) * (1.05 - 0.07 * i), y0 + math.cos(ang) * (0.85 - 0.08 * i)
                d, t = seg_dist(x, y, 0.0, y0, ex, ey)
                veins = np.maximum(veins, smoothstep(0.022, 0.006, d) * (1 - 0.6 * t))
        net = smoothstep(0.10, 0.02, worley(P2(U, V, 17.0, 17.0, seed), seed=seed + 3)[1] - worley(P2(U, V, 17.0, 17.0, seed), seed=seed + 3)[0])
        vein_col = mix(np.array([0.78, 0.56, 0.34], dtype=F), np.array([0.80, 0.26, 0.16], dtype=F), 0.3 + 0.5 * fresh)
        color = mix(color, vein_col, 0.8 * veins)
        color = color * (1 - 0.10 * net[..., None] * (1 - veins[..., None]))
        edge = smoothstep(0.10, 0.0, rad - r)
        color = mix(color, dark, 0.4 * edge)
        height = (0.0007 * veins + 0.00012 * net + 0.0003 * n2).astype(F)
        rough = 0.52 + 0.2 * smoothstep(0.0, 0.6, n2) - 0.1 * fresh
        return {"color": color, "alpha": alpha, "height": height, "rough": rough}

    return paint


# --------------------------------------------------------------------------- geometry helpers

def arc_path(p0, d, n, length, bend, steps, power=1.4):
    """Polyline starting at p0 along d, curling toward n by `bend` radians in total. Returns points and the
    rotated n at each point."""
    d, n = _n(d), _n(n)
    pts = [np.asarray(p0, dtype=np.float64)]
    ns = []
    for i in range(steps + 1):
        s = i / steps
        a = bend * s ** power
        t = d * math.cos(a) + n * math.sin(a)
        nn = n * math.cos(a) - d * math.sin(a)
        ns.append(nn)
        if i < steps:
            sm = (i + 0.5) / steps
            am = bend * sm ** power
            tm = d * math.cos(am) + n * math.sin(am)
            pts.append(pts[-1] + tm * (length / steps))
    return np.array(pts), np.array(ns)


def sphere_part(region, c, r, nseg=5, nring=3, axis=(0, 0, 1), squash=1.0):
    axis = _n(axis)
    ref = _n(np.cross(axis, [0.3, 0.8, 0.5]))
    ref2 = np.cross(axis, ref)
    verts, norms, ruv = [], [], []
    for j in range(nring + 1):
        v = j / nring
        lat = (v - 0.5) * math.pi
        for i in range(nseg + 1):
            u = i / nseg
            a = u * TAU
            dvec = (ref * math.cos(a) + ref2 * math.sin(a)) * math.cos(lat) + axis * math.sin(lat) * squash
            verts.append(np.asarray(c) + dvec * r)
            norms.append(_n(dvec))
            ruv.append((u, v))
    idx = np.arange((nring + 1) * (nseg + 1)).reshape(nring + 1, nseg + 1)
    a, b, cc, d = idx[:-1, :-1].ravel(), idx[:-1, 1:].ravel(), idx[1:, 1:].ravel(), idx[1:, :-1].ravel()
    tris = np.concatenate([np.stack([a, b, cc], 1), np.stack([a, cc, d], 1)])
    ruv = np.array(ruv)
    au, av = region.uv(ruv[:, 0], ruv[:, 1])
    return clean_part(fix_winding(Part(np.array(verts), np.array(norms), np.stack([au, av], 1), tris)))


def auto_normals(verts, tris):
    v = np.asarray(verts, dtype=np.float64)
    fn = np.cross(v[tris[:, 1]] - v[tris[:, 0]], v[tris[:, 2]] - v[tris[:, 0]])
    n = np.zeros_like(v)
    for k in range(3):
        np.add.at(n, tris[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def sprite_grid(region, origin, ex, ey, ez, size, nx, ny, zfunc, sub=(0, 0, 1, 1)):
    """A sprite square bent into 3D: local (a, b) in -1..1, height zfunc(a, b). ex, ey, ez are unit axes."""
    aa = np.linspace(-1, 1, nx + 1)
    bb = np.linspace(-1, 1, ny + 1)
    A, B = np.meshgrid(aa, bb, indexing="ij")
    Z = zfunc(A, B)
    Pp = (np.asarray(origin)[None, None, :] + ex[None, None, :] * (A * size / 2)[..., None]
          + ey[None, None, :] * (B * size / 2)[..., None] + ez[None, None, :] * Z[..., None])
    idx = np.arange((nx + 1) * (ny + 1)).reshape(nx + 1, ny + 1)
    a, b, c, d = idx[:-1, :-1].ravel(), idx[1:, :-1].ravel(), idx[1:, 1:].ravel(), idx[:-1, 1:].ravel()
    tris = np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, d], 1)])
    verts = Pp.reshape(-1, 3)
    norms = auto_normals(verts, tris)
    ru = sub[0] + (sub[2] - sub[0]) * (A * 0.5 + 0.5)
    rv = sub[1] + (sub[3] - sub[1]) * (B * 0.5 + 0.5)
    au, av = region.uv(ru.ravel(), rv.ravel())
    return clean_part(Part(verts, norms, np.stack([au, av], 1), tris))


# --------------------------------------------------------------------------- sargassum

def build_sargassum(R, rng, axes, leaf_step=0.012, pile=0.02, bladder_p=0.6, branch_p=0.25, flat=True, leaf_seg=3,
                    bl_seg=5, stem_sides=3):
    """axes: list of (start xy, heading, length). Returns a list of Parts."""
    parts = []
    up = np.array([0.0, 0.0, 1.0])

    def leaf(p, d, scale=1.0, seg=leaf_seg):
        ln = rng.uniform(0.034, 0.056) * scale
        wd = rng.uniform(0.0100, 0.0140) * scale
        roll = rng.uniform(-1.1, 1.1) if flat else rng.uniform(-math.pi, math.pi)
        side = _n(np.cross(d, up) if abs(d[2]) < 0.95 else np.array([1.0, 0, 0]))
        nrm = _n(np.cross(side, d))
        nrm = _n(nrm * math.cos(roll) + side * math.sin(roll))
        bend = rng.uniform(-0.9, 0.5)
        pts, ns = arc_path(p, d, nrm, ln, bend, seg, power=1.2)
        tw = rng.uniform(-1.0, 1.0) * np.linspace(0, 1, seg + 1)
        reg = R["sarg_leaf"][rng.integers(0, len(R["sarg_leaf"]))]
        parts.append(ribbon_part(reg, pts, wd, ns, across=1, twist=tw))

    def bladder(p, d):
        sl = rng.uniform(0.004, 0.008)
        rad = rng.uniform(0.0021, 0.0031)
        c = p + d * (sl + rad)
        st = np.array([p, p + d * sl])
        parts.append(tube_part(R["sarg_stem"], st, 0.00045, sides=3, u0=0.0, u1=0.1))
        parts.append(sphere_part(R["sarg_bladder"], c, rad, nseg=bl_seg, nring=3, axis=d, squash=1.12))

    for (start, heading, length, lift) in axes:
        n = max(4, int(length / leaf_step))
        pts = [np.array([start[0], start[1], 0.002])]
        h = heading
        for i in range(n):
            h += rng.normal(0, 0.30)
            step = length / n
            s = (i + 1) / n
            z = 0.002 + lift * math.sin(math.pi * s) ** 0.7 * (0.6 + 0.4 * rng.random()) if flat else pts[-1][2] + rng.normal(0, 0.002)
            pts.append(np.array([pts[-1][0] + math.cos(h) * step, pts[-1][1] + math.sin(h) * step, z]))
        pts = np.array(pts)
        rad = np.linspace(0.0013, 0.0006, len(pts))
        parts.append(tube_part(R["sarg_stem"], pts, rad, sides=stem_sides, u0=0.0, u1=1.0, vrepeat=max(1, int(length / 0.05))))
        for i in range(1, len(pts)):
            p = pts[i]
            t = _n(pts[i] - pts[i - 1])
            sgn = 1 if i % 2 == 0 else -1
            side = _n(np.cross(t, up))
            if flat:
                a = rng.uniform(0.6, 1.3) * sgn
                pitch = rng.uniform(-0.15, 0.55)
                d = _n(t * math.cos(a) + side * math.sin(a) + up * math.tan(pitch) * 0.6)
            else:
                az = rng.uniform(0, TAU)
                rdir = side * math.cos(az) + np.cross(t, side) * math.sin(az)
                d = _n(t * 0.55 + rdir)
            leaf(p, d)
            if rng.random() < bladder_p:
                if flat:
                    bd = _n(np.array([rng.normal(0, 0.6), rng.normal(0, 0.6), rng.uniform(0.3, 1.0)]))
                else:
                    az = rng.uniform(0, TAU)
                    bd = _n(t * 0.3 + side * math.cos(az) + np.cross(t, side) * math.sin(az))
                bladder(p, bd)
            if rng.random() < branch_p:
                a = rng.uniform(0.7, 1.4) * -sgn
                bdir = _n(t * math.cos(a) + side * math.sin(a) + up * rng.uniform(0.0, 0.5))
                bl = rng.uniform(0.02, 0.04)
                bp = np.array([p, p + bdir * bl * 0.5 + up * 0.002, p + bdir * bl])
                parts.append(tube_part(R["sarg_stem"], bp, 0.0007, sides=3, u0=0.2, u1=0.6))
                for q in (bp[1], bp[2]):
                    a2 = rng.uniform(-1.0, 1.0)
                    s2 = _n(np.cross(bdir, up))
                    leaf(q, _n(bdir * math.cos(a2) + s2 * math.sin(a2) + up * rng.uniform(0, 0.5)), scale=0.8, seg=2)
                if rng.random() < 0.8:
                    bladder(bp[2], _n(np.array([rng.normal(0, 0.5), rng.normal(0, 0.5), 1.0])))
    return parts


# --------------------------------------------------------------------------- group

def define(atlas):
    R = {}
    lw, lh = 0.055, 0.0125
    R["sarg_leaf"] = [atlas.add(Region("sarg_leaf_%d" % i, 288, 64, sarg_leaf_paint(440 + i * 5, dried=dr, teeth=tt, width=wd),
                                       size=(lw, lh), ss=2))
                      for i, (dr, tt, wd) in enumerate([(0.0, 10, 0.9), (0.08, 12, 0.8), (0.45, 9, 0.95), (0.0, 11, 0.7)])]
    R["sarg_stem"] = atlas.add(Region("sarg_stem", 192, 16, sarg_stem_paint, size=(0.05, 0.005)))
    R["sarg_bladder"] = atlas.add(Region("sarg_bladder", 56, 56, sarg_bladder_paint, size=(0.016, 0.008), wrap_u=True))
    R["seagrass"] = [atlas.add(Region("seagrass_%d" % i, 448, 36, seagrass_paint(460 + i * 9), size=(0.22, 0.009), ss=2)) for i in range(2)]
    R["oat_blade"] = [atlas.add(Region("oat_blade_%d" % i, 768, 36, oat_blade_paint(470 + i * 9, dead=dd), size=(0.9, 0.011), ss=2))
                      for i, dd in enumerate([0.0, 0.85])]
    R["oat_stalk"] = atlas.add(Region("oat_stalk", 384, 16, oat_stalk_paint, size=(1.5, 0.012)))
    R["oat_spray"] = [atlas.add(Region("oat_spray_%d" % i, 224, 320, oat_spray_paint(480 + i), size=(0.10, 0.15), ss=2)) for i in range(2)]
    R["mg_leaf"] = atlas.add(Region("mg_leaf", 224, 224, mg_leaf_paint, size=(0.085, 0.085), ss=2))
    R["mg_flower"] = atlas.add(Region("mg_flower", 192, 192, mg_flower_paint, size=(0.07, 0.07), ss=2))
    R["mg_stem"] = atlas.add(Region("mg_stem", 192, 16, mg_stem_paint, size=(0.2, 0.012)))
    R["grape"] = [atlas.add(Region("grape_leaf_%d" % i, 320, 320, grape_leaf_paint(490 + i * 3, fresh=fr), size=(0.17, 0.17), ss=2))
                  for i, fr in enumerate([0.0, 0.7])]
    builders = []
    up = np.array([0.0, 0.0, 1.0])

    def sarg_a():
        rng = np.random.default_rng(501)
        axes = []
        for i in range(8):
            a = rng.uniform(0, TAU)
            r = rng.uniform(0.0, 0.045)
            hd = rng.uniform(0, TAU)
            ln = rng.uniform(0.10, 0.18)
            sx, sy = r * math.cos(a) - math.cos(hd) * ln / 2, r * math.sin(a) - math.sin(hd) * ln / 2
            axes.append(((sx, sy), hd, ln, rng.uniform(0.004, 0.030)))
        parts = build_sargassum(R, rng, axes, leaf_step=0.0105, bladder_p=0.5, branch_p=0.16)
        return Prop("sargassum_clump_a", ground(merge_parts(parts)), "plants", size_note="about 24 cm tangle, most of it under 4 cm high",
                    alpha=True, double_sided=True)

    def sarg_b():
        rng = np.random.default_rng(511)
        axes = []
        for i in range(6):
            hd = rng.normal(0.0, 0.22) + (math.pi if rng.random() < 0.4 else 0.0)
            ln = rng.uniform(0.13, 0.20)
            cx, cy = rng.uniform(-0.05, 0.05), rng.normal(0, 0.012)
            axes.append(((cx - math.cos(hd) * ln / 2, cy - math.sin(hd) * ln / 2), hd, ln, rng.uniform(0.004, 0.022)))
        parts = build_sargassum(R, rng, axes, leaf_step=0.013, bladder_p=0.6, branch_p=0.2)
        return Prop("sargassum_clump_b", ground(merge_parts(parts)), "plants", size_note="about 28 cm rope along X, most of it under 4 cm high",
                    alpha=True, double_sided=True)

    def sarg_sprig():
        rng = np.random.default_rng(521)
        axes = [((-0.06, 0.0), 0.05, 0.12, 0.0)]
        parts = build_sargassum(R, rng, axes, leaf_step=0.0105, bladder_p=0.7, branch_p=0.0, flat=False, leaf_seg=2, bl_seg=4)
        part = merge_parts(parts)
        return Prop("sargassum_sprig", ground(part), "plants", size_note="12 cm floating sprig, bushy all round",
                    alpha=True, double_sided=True, notes="made for instancing at sea")

    def seagrass():
        rng = np.random.default_rng(531)
        parts = []
        for i in range(58):
            hd = rng.normal(0.0, 0.55) + (math.pi if rng.random() < 0.5 else 0)
            ln = rng.uniform(0.10, 0.24)
            cx, cy = rng.normal(0, 0.065), rng.normal(0, 0.035)
            p = np.array([cx - math.cos(hd) * ln / 2, cy - math.sin(hd) * ln / 2, 0.0])
            base_z = rng.uniform(0.0008, 0.011) * math.exp(-(cx / 0.11) ** 2 - (cy / 0.06) ** 2) + 0.0006
            n = 6
            pts = []
            kink = rng.integers(1, n)
            for k in range(n + 1):
                s = k / n
                z = base_z * (0.25 + 0.75 * math.sin(math.pi * s)) + rng.uniform(0, 0.0015)
                pts.append(np.array([p[0], p[1], z]))
                hd += rng.normal(0, 0.28) + (rng.normal(0, 0.9) if k == kink else 0.0)
                p = p + np.array([math.cos(hd), math.sin(hd), 0.0]) * (ln / n)
            pts = np.array(pts)
            tw = rng.normal(0, 0.5) * np.linspace(0, 1, n + 1) + (math.pi * (np.linspace(0, 1, n + 1) > rng.uniform(0.3, 1.4)))
            wd = rng.uniform(0.006, 0.0095)
            reg = R["seagrass"][i % 2]
            parts.append(ribbon_part(reg, pts, wd, up, across=1, twist=tw))
        return Prop("seagrass_wrack", ground(merge_parts(parts)), "plants", size_note="about 40 x 25 cm flat tangle, 1 cm deep",
                    alpha=True, double_sided=True)

    def sea_oats(name, seed, n_blade, n_stalk, spread):
        def build():
            rng = np.random.default_rng(seed)
            parts = []
            LMAX = 1.05
            n_short = int(n_blade * 0.45)
            for i in range(n_blade + n_short):
                short = i >= n_blade
                dead = rng.random() < (0.30 if not short else 0.45)
                az = rng.uniform(0, TAU)
                rb = spread * math.sqrt(rng.random()) * (1.25 if short else 1.0)
                p0 = np.array([rb * math.cos(az + 1.0), rb * math.sin(az + 1.0), -0.02])
                az2 = az + rng.normal(0, 0.5)
                tilt = rng.uniform(0.10, 0.65) if not dead else rng.uniform(0.5, 1.1)
                ln = rng.uniform(0.45, LMAX) if not dead else rng.uniform(0.30, 0.75)
                if short:
                    ln = rng.uniform(0.18, 0.42)
                    tilt = rng.uniform(0.25, 0.9)
                d = np.array([math.cos(az2) * math.sin(tilt), math.sin(az2) * math.sin(tilt), math.cos(tilt)])
                nd = np.array([math.cos(az2) * math.cos(tilt), math.sin(az2) * math.cos(tilt), -math.sin(tilt)])
                droop = rng.uniform(0.5, 1.7) * (ln / LMAX) ** 0.6 if not dead else rng.uniform(1.6, 2.9)
                seg = 4 if short else 6
                pts, ns = arc_path(p0, d, nd, ln, droop, seg, power=1.9 if not dead else 1.2)
                # dead blades that reach the sand lie on it
                pts[:, 2] = np.maximum(pts[:, 2], 0.003 + 0.004 * rng.random()) if dead else pts[:, 2]
                pts[0, 2] = -0.02
                s = np.linspace(0, 1, seg + 1)
                sway = np.clip(s ** 1.5 * (ln / LMAX) ** 0.5 * (0.55 if dead else 1.0), 0, 1)
                wd = rng.uniform(0.009, 0.0125)
                fold = 0.0028 * (1 - s) ** 0.5
                tw = rng.normal(0, 0.35) * s + (rng.normal(0, 1.2) * s ** 2 if dead else 0.0)
                reg = R["oat_blade"][1 if dead else 0]
                parts.append(ribbon_part(reg, pts, wd, -ns, across=1 if short else 2, fold=0.0 if short else fold, vcol=sway, twist=tw))
            for i in range(n_stalk):
                az = rng.uniform(0, TAU)
                rb = spread * 0.6 * math.sqrt(rng.random())
                p0 = np.array([rb * math.cos(az), rb * math.sin(az), -0.02])
                tilt = rng.uniform(0.04, 0.20)
                az2 = az + rng.normal(0, 0.8)
                hgt = rng.uniform(1.25, 1.55)
                d = np.array([math.cos(az2) * math.sin(tilt), math.sin(az2) * math.sin(tilt), math.cos(tilt)])
                nd = np.array([math.cos(az2) * math.cos(tilt), math.sin(az2) * math.cos(tilt), -math.sin(tilt)])
                seg = 9
                nod = rng.uniform(1.3, 2.0)
                pts, ns = arc_path(p0, d, nd, hgt + 0.30, nod, seg, power=4.0)
                s = np.linspace(0, 1, seg + 1)
                sway = np.clip(s ** 1.6, 0, 1)
                rad = np.linspace(0.0026, 0.0009, seg + 1)
                parts.append(tube_part(R["oat_stalk"], pts, rad, sides=3, vcol=sway))
                # the seed head: branches hanging from the nodding top
                head = pts[-4:]
                hs = sway[-4:]
                for k in range(8):
                    f = k / 7.0
                    idx = min(int(f * 3), 2)
                    lf = f * 3 - idx
                    base = head[idx] * (1 - lf) + head[idx + 1] * lf
                    a = rng.uniform(0, TAU)
                    outd = np.array([math.cos(a), math.sin(a), 0.0])
                    dd = _n(outd * rng.uniform(0.15, 0.6) + np.array([0, 0, -1.0]))
                    ln2 = rng.uniform(0.11, 0.155)
                    cn = _n(np.cross(dd, np.array([math.cos(a + 1.3), math.sin(a + 1.3), 0.2])))
                    cp, cns = arc_path(base, dd, np.array([0, 0, -1.0]) - dd * dd[2] * -1.0, ln2, rng.uniform(0.1, 0.5), 2, power=1.0)
                    sw = np.clip(hs[idx] * (1 - lf) + hs[idx + 1] * lf, 0, 1)
                    reg = R["oat_spray"][k % 2]
                    parts.append(ribbon_part(reg, cp, ln2 * 0.66, cn, u0=1.0, u1=0.0, across=1, swap=True, vcol=np.full(3, sw),
                                             twist=rng.normal(0, 0.3) * np.linspace(0, 1, 3)))
            part = merge_parts(parts)
            lo, hi = part.verts.min(axis=0), part.verts.max(axis=0)
            return Prop(name, part, "plants", size_note="clump of blades to 1 m, seed stalks to %.1f m" % hi[2],
                        alpha=True, double_sided=True, notes="COLOR_0.r = sway weight; roots run 2 cm below y = 0")

        return build

    def morning_glory():
        rng = np.random.default_rng(551)
        parts = []
        leaves = 0
        for ri, hd0 in enumerate([0.2, 2.5, 4.3]):
            ln = [0.17, 0.14, 0.12][ri]
            n = 10
            p = np.array([0.0, 0.0, 0.004])
            hd = hd0
            pts = [p.copy()]
            for k in range(n):
                hd += rng.normal(0, 0.22)
                p = p + np.array([math.cos(hd), math.sin(hd), 0.0]) * (ln / n)
                p[2] = 0.003 + 0.004 * rng.random()
                pts.append(p.copy())
            pts = np.array(pts)
            parts.append(tube_part(R["mg_stem"], pts, np.linspace(0.0024, 0.0014, n + 1), sides=4, vrepeat=3))
            for k in range(1, n + 1, 2):
                t = _n(pts[k] - pts[k - 1])
                side = _n(np.cross(t, up)) * (1 if (k // 2) % 2 == 0 else -1)
                pl = rng.uniform(0.025, 0.05)
                pd = _n(side * rng.uniform(0.3, 0.9) + up * 1.0 + t * rng.normal(0, 0.3))
                pp, pn = arc_path(pts[k], pd, side, pl, rng.uniform(0.2, 0.7), 2)
                parts.append(tube_part(R["mg_stem"], pp, 0.0011, sides=3, u0=0.5, u1=0.9))
                # blade: held up and folded along the midrib
                size = rng.uniform(0.060, 0.085)
                ey = _n(pp[-1] - pp[-2]) * 0.55 + _n(side) * 0.6 + up * 0.25
                ey = _n(ey)
                ex = _n(np.cross(ey, up))
                ez = _n(np.cross(ex, ey))
                fold = rng.uniform(0.25, 0.6)
                cup = rng.uniform(-0.1, 0.2)
                org = pp[-1] + ey * size * 0.47

                def zf(A, B, fold=fold, cup=cup, size=size):
                    return (np.abs(A) * fold + cup * (B * B - 0.3)) * size / 2

                parts.append(sprite_grid(R["mg_leaf"], org, ex, ey, ez, size, 4, 3, zf))
                leaves += 1
        # one open flower and a bud on short stalks
        fc = np.array([0.035, -0.03, 0.0])
        stalk = np.array([fc + np.array([0, 0, 0.003]), fc + np.array([0.004, -0.004, 0.022]), fc + np.array([0.010, -0.012, 0.040])])
        parts.append(tube_part(R["mg_stem"], stalk, 0.0013, sides=3, u0=0.0, u1=0.4))
        axis = _n(np.array([0.25, -0.35, 1.0]))
        ref = _n(np.cross(axis, up))
        ref2 = np.cross(axis, ref)
        prof = [(0.0035, 0.0), (0.009, 0.018), (0.022, 0.030), (0.033, 0.034)]
        nseg = 10
        verts, ruv = [], []
        for j, (r_, h_) in enumerate(prof):
            for i in range(nseg + 1):
                a = TAU * i / nseg
                wob = 1 + 0.05 * math.cos(5 * a)
                verts.append(stalk[-1] + axis * h_ + (ref * math.cos(a) + ref2 * math.sin(a)) * r_ * wob + axis * 0.0015 * math.cos(5 * a) * (j == 3))
                rr = r_ / 0.033 * 0.92
                ruv.append((0.5 + 0.5 * rr * math.cos(a), 0.5 + 0.5 * rr * math.sin(a)))
        idx = np.arange(len(prof) * (nseg + 1)).reshape(len(prof), nseg + 1)
        a_, b_, c_, d_ = idx[:-1, :-1].ravel(), idx[:-1, 1:].ravel(), idx[1:, 1:].ravel(), idx[1:, :-1].ravel()
        tris = np.concatenate([np.stack([a_, b_, c_], 1), np.stack([a_, c_, d_], 1)])
        verts = np.array(verts)
        ruv = np.array(ruv)
        au, av = R["mg_flower"].uv(ruv[:, 0], ruv[:, 1])
        parts.append(clean_part(Part(verts, auto_normals(verts, tris), np.stack([au, av], 1), tris)))
        part = merge_parts(parts)
        lo, hi = part.verts.min(axis=0), part.verts.max(axis=0)
        part = part.transformed(None, [-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2]])
        return Prop("beach_morning_glory", part, "plants", size_note="30 cm patch of railroad vine, %d leaves, one flower" % leaves,
                    alpha=True, double_sided=True)

    def grape_litter():
        rng = np.random.default_rng(561)
        parts = []
        spots = [(-0.07, 0.02), (0.06, 0.05), (0.02, -0.07), (-0.10, -0.09), (0.13, -0.04), (-0.02, 0.12)]
        for i, (cx, cy) in enumerate(spots):
            size = rng.uniform(0.13, 0.18)
            yaw = rng.uniform(0, TAU)
            tilt = rng.uniform(0.05, 0.32)
            ta = rng.uniform(0, TAU)
            ez = _n(np.array([math.sin(tilt) * math.cos(ta), math.sin(tilt) * math.sin(ta), math.cos(tilt)]))
            ex = _n(np.cross(np.array([math.cos(yaw), math.sin(yaw), 0.0]), ez))
            ey = np.cross(ez, ex)
            cup = rng.uniform(0.10, 0.32) * (1 if rng.random() < 0.7 else -1)
            wav = rng.uniform(0.03, 0.10)
            ph = rng.uniform(0, TAU)

            def zf(A, B, cup=cup, wav=wav, ph=ph, size=size):
                r2 = A * A + B * B
                th = np.arctan2(B, A)
                return (cup * r2 + wav * r2 * np.cos(2 * th + ph) + 0.05 * r2 * np.cos(5 * th + ph) + 0.10 * np.abs(A) * (cup > 0)) * size / 2

            z0 = 0.004 + 0.007 * i + size / 2 * math.sin(tilt)
            org = np.array([cx, cy, z0])
            parts.append(sprite_grid(R["grape"][i % 2], org, ex, ey, ez, size, 5, 5, zf))
        part = merge_parts(parts)
        return Prop("sea_grape_leaf_litter", ground(part), "plants", size_note="six dry leaves, 13 to 18 cm, in a 40 cm cluster",
                    alpha=True, double_sided=True,
                    notes="the box includes transparent card corners, the visible leaves stay under about 8 cm")

    builders += [sarg_a, sarg_b, sarg_sprig, seagrass, sea_oats("sea_oats_a", 541, 50, 5, 0.07),
                 sea_oats("sea_oats_b", 545, 66, 7, 0.10), morning_glory, grape_litter]
    return builders
