"""Group B: sargassum fronds, a 2 m raft tile and three tiny residents. Alpha tested cards on stem geometry."""
import math

import numpy as np

from . import core
from .core import TAU, Item, tube, ribbon, card, merge, surf, loft, ellipsoid, rgba
from .noise import fbm, gnoise, worley, sstep, mix, hexc, ramp, hash01
from .sprites import Canvas

MAT = "reef_sargassum"
GOLD = "#c08e26"
LEAF_BASES = ["#b07a1c", "#bf8a22", "#a36e1a", "#cc982a", "#96661a"]
LEAF_TIPS = ["#e2b636", "#eec846", "#d6a830", "#f2d458", "#c6982a"]
STEM = "#6e4718"
BERRY = "#c79e30"


def C(r=0.0, g=0.0, b=0.0, a=1.0):
    arrs = np.broadcast_arrays(*[np.asarray(x, dtype=np.float64) for x in (r, g, b, a)])
    return np.stack(arrs, axis=-1)


# --------------------------------------------------------------------------- 2D sprites

def draw_sprig(cv, x, y, ang, length, rng, leaf_len=0.034, leaf_w=0.0075, berries=0.5, stem_w=0.0022, branch=0.35, depth=0):
    """A stem with alternate serrated leaves and stalked air bladders, drawn on a canvas."""
    n = max(4, int(length / 0.012))
    s = np.linspace(0, 1, n)
    bow = rng.uniform(-0.6, 0.6)
    a = ang + bow * (s - 0.3)
    pts = np.zeros((n, 2))
    pts[0] = (x, y)
    step = length / (n - 1)
    for i in range(1, n):
        pts[i] = pts[i - 1] + step * np.array([math.cos(a[i]), math.sin(a[i])])
    cv.line(pts, stem_w * (1.0 - 0.55 * s), STEM, 0.0009)
    side = 1 if rng.rand() < 0.5 else -1
    for i in range(1, n):
        side = -side
        if depth < 1 and rng.rand() < branch * (1 - s[i]) and i > 1:
            draw_sprig(cv, pts[i][0], pts[i][1], a[i] + side * rng.uniform(0.7, 1.2), length * rng.uniform(0.3, 0.55), rng,
                       leaf_len * 0.9, leaf_w, berries, stem_w * 0.7, 0.0, depth + 1)
        la = a[i] + side * rng.uniform(0.6, 1.25)
        k = rng.randint(len(LEAF_BASES))
        ll = leaf_len * rng.uniform(0.7, 1.15) * (1 - 0.3 * s[i])
        cv.leaf(pts[i][0], pts[i][1], la, ll, leaf_w * rng.uniform(0.8, 1.2), LEAF_BASES[k], LEAF_TIPS[rng.randint(len(LEAF_TIPS))],
                serr=0.3, nserr=rng.randint(6, 10), bend=rng.uniform(-0.12, 0.12), seed=rng.randint(999), spots=0.04)
        if rng.rand() < berries:
            ba = a[i] - side * rng.uniform(0.5, 1.3)
            st = rng.uniform(0.004, 0.008)
            bx, by = pts[i][0] + st * math.cos(ba), pts[i][1] + st * math.sin(ba)
            cv.line([pts[i], (bx, by)], 0.0009, STEM, 0.0005)
            cv.blob(bx, by, rng.uniform(0.0022, 0.0031), BERRY, hi="#f3e6a0")
    # terminal leaves
    for da in (-0.35, 0.3):
        cv.leaf(pts[-1][0], pts[-1][1], a[-1] + da, leaf_len * 0.8, leaf_w, LEAF_BASES[1], LEAF_TIPS[1], serr=0.3, seed=rng.randint(999))


def p_leaf(seed, serr=0.3, wide=1.0):
    def paint(c):
        cv = Canvas(c, GOLD)
        k = seed % len(LEAF_BASES)
        w, h = c.region.size
        cv.leaf(w / 2, h * 0.01, math.pi / 2, h * 0.98, w * 0.92 * wide, LEAF_BASES[k], LEAF_TIPS[k], serr=serr, nserr=7 + seed % 3,
                bend=0.03 * (seed % 3 - 1), seed=seed, spots=0.05, thick=0.0008)
        return cv.out(0.45)
    return paint


def p_berry(c):
    cv = Canvas(c, GOLD)
    w, h = c.region.size
    cv.line([(w / 2, 0.0), (w / 2, h * 0.45)], w * 0.16, STEM)
    cv.blob(w / 2, h * 0.62, w * 0.42, BERRY, hi="#f6ecb0", height=0.002)
    cv.line([(w / 2, h * 0.9), (w / 2, h * 0.99)], w * 0.08, "#8a6a22")
    return cv.out(0.3)


def p_stem(c):
    n = fbm(c.U * 3, c.V * 30, 3, 5, px=3)
    col = mix(hexc(STEM), hexc("#9a7430"), sstep(-0.2, 0.5, n))
    return {"color": col, "alpha": 1.0, "height": 0.0003 * n, "rough": 0.55}


def p_sprig(seed, n=1):
    def paint(c):
        cv = Canvas(c, GOLD)
        rng = np.random.RandomState(seed)
        w, h = c.region.size
        for i in range(n):
            x = w * (0.5 + (i - (n - 1) / 2) * 0.22)
            draw_sprig(cv, x, h * 0.03, math.pi / 2 + rng.uniform(-0.15, 0.15), h * 0.82, rng, leaf_len=min(0.036, w * 0.32),
                       berries=0.55, branch=0.5)
        return cv.out(0.45)
    return paint


def p_tangle(count, seed):
    def paint(c):
        cv = Canvas(c, "#a8801f", periodic=True)
        rng = np.random.RandomState(seed)
        w, h = c.region.size
        for i in range(count):
            draw_sprig(cv, rng.uniform(0, w), rng.uniform(0, h), rng.uniform(0, TAU), rng.uniform(0.09, 0.2), rng,
                       leaf_len=0.034, leaf_w=0.0078, berries=0.5, branch=0.5, stem_w=0.0026)
        return cv.out(0.45)
    return paint


def p_clump(count, seed, fill=0.5):
    """An irregular raft clump on a clear ground: sprigs start inside a lobed blob and are never cut by the edge."""
    def paint(c):
        cv = Canvas(c, "#a8801f")
        rng = np.random.RandomState(seed)
        w, h = c.region.size
        k = tries = 0
        while k < count and tries < count * 60:
            tries += 1
            x, y = rng.uniform(0.06 * w, 0.94 * w), rng.uniform(0.06 * h, 0.94 * h)
            dx, dy = (x - w / 2) / (w / 2), (y - h / 2) / (h / 2)
            th = math.atan2(dy, dx)
            rmax = fill * (1 + 0.3 * math.sin(3 * th + seed) + 0.18 * math.sin(5 * th + 2 * seed))
            if math.hypot(dx, dy) > rmax:
                continue
            L = rng.uniform(0.07, 0.15)
            ang = rng.uniform(0, TAU)
            ex, ey = x + 1.15 * L * math.cos(ang), y + 1.15 * L * math.sin(ang)
            if not (0.07 * w < ex < 0.93 * w and 0.07 * h < ey < 0.93 * h):
                continue
            draw_sprig(cv, x, y, ang, L, rng, leaf_len=0.034, leaf_w=0.0078, berries=0.5, branch=0.5, stem_w=0.0026)
            k += 1
        return cv.out(0.45)
    return paint


def p_tuft(seed):
    def paint(c):
        cv = Canvas(c, GOLD)
        rng = np.random.RandomState(seed)
        w, h = c.region.size
        draw_sprig(cv, w * 0.5, h * 0.02, math.pi / 2 + rng.uniform(-0.1, 0.1), h * 0.78, rng, leaf_len=0.03, leaf_w=0.008,
                   berries=0.7, branch=0.6, stem_w=0.002)
        return cv.out(0.45)
    return paint


def p_fish_body(c):
    U, V = c.U, c.V   # U around (0 = right side, 0.25 = back, 0.5 = left, 0.75 = belly), V nose to tail
    n = fbm(U * 6, V * 5, 4, 81, px=6)
    f1, f2, sid = worley(U * 10, V * 7, 82, px=10)
    col = ramp(n * 0.9 + 0.5, [(0.0, "#6b4516"), (0.35, "#a8782a"), (0.6, "#d6ad4a"), (1.0, "#f0d67e")])
    blot = sstep(0.42, 0.3, f1) * (sid > 0.45)
    col = mix(col, hexc("#4a2c10"), blot * 0.75)
    edge = sstep(0.05, 0.0, np.abs(f1 - 0.42)) * (sid > 0.45)
    col = mix(col, hexc("#fff4d0"), edge * 0.8)
    belly = sstep(0.62, 0.75, U) * sstep(0.88, 0.75, U)
    col = mix(col, hexc("#e9d9a8"), belly * 0.5)
    for u0 in (0.07, 0.43):   # eyes, high on each side
        d = np.hypot((U - u0) * 3.0, (V - 0.2) * 1.6)
        col = mix(col, hexc("#f4e3a0"), sstep(0.085, 0.06, d))
        col = mix(col, hexc("#1a1208"), sstep(0.05, 0.035, d))
        col = mix(col, hexc("#ffffff"), sstep(0.016, 0.006, np.hypot((U - u0 - 0.006) * 3.0, (V - 0.19) * 1.6)))
    mouth = sstep(0.02, 0.008, np.abs(V - 0.045 - 0.03 * np.abs(np.sin(U * TAU)))) * (np.cos(U * TAU - 0.3) ** 2 > 0.2)
    col = mix(col, hexc("#2a1608"), mouth * 0.8)
    h = 0.0006 * (0.4 - f1) + 0.0004 * n
    return {"color": col, "alpha": 1.0, "height": h, "rough": 0.55}


def p_fish_fin(c):
    U, V = c.U, c.V   # fan: base at U = 0, rays spread toward U = 1
    ang = (V - 0.5) * 1.9
    r = np.hypot(U, (V - 0.5) * 0.9)
    rays = 0.5 + 0.5 * np.cos(np.arctan2((V - 0.5), U + 0.15) * 26)
    edge = 0.86 + 0.1 * rays + 0.05 * gnoise(V * 20, 0.2, 83)
    a = sstep(edge, edge - 0.05, r + 0.12 * np.abs(ang) ** 2)
    col = ramp(U + 0.15 * rays, [(0.0, "#8a5c1e"), (0.5, "#cfa243"), (1.0, "#f0dc8c")])
    sp = worley(U * 6, V * 6, 84)[0]
    col = mix(col, hexc("#4a2c10"), sstep(0.3, 0.15, sp) * 0.7)
    return {"color": col, "alpha": a, "height": 0.0004 * rays, "rough": 0.5}


def p_crab_body(c):
    U, V = c.U, c.V
    n = fbm(U * 5, V * 5, 4, 85)
    col = ramp(n * 0.8 + 0.5, [(0.0, "#7a3d14"), (0.4, "#b2622a"), (0.7, "#cf8a3c"), (1.0, "#e6b566")])
    f1, _, sid = worley(U * 9, V * 9, 86)
    col = mix(col, hexc("#fff3d6"), sstep(0.22, 0.12, f1) * (sid > 0.6) * 0.9)
    return {"color": col, "alpha": 1.0, "height": 0.0004 * n, "rough": 0.4}


def p_crab_leg(c):
    U, V = c.U, c.V   # V along the leg from the body to the tip
    w = 0.42 * (1 - 0.75 * V) * (0.85 + 0.15 * np.cos(V * TAU * 3))
    a = sstep(w, w - 0.12, np.abs(U - 0.5))
    band = 0.5 + 0.5 * np.cos(V * TAU * 3.5)
    col = mix(hexc("#b8682c"), hexc("#f0cf8c"), band * 0.6)
    return {"color": col, "alpha": a, "rough": 0.4}


def p_shrimp_body(c):
    U, V = c.U, c.V
    seg = 0.5 + 0.5 * np.cos(V * TAU * 6)
    n = fbm(U * 4, V * 8, 3, 87, px=4)
    col = ramp(n + 0.5 + 0.2 * seg, [(0.0, "#6e5222"), (0.5, "#b8983e"), (1.0, "#e6d58a")])
    f1, _, sid = worley(U * 8, V * 14, 88, px=8)
    col = mix(col, hexc("#fff6d8"), sstep(0.2, 0.1, f1) * (sid > 0.6) * 0.8)
    col = mix(col, hexc("#3c2a10"), sstep(0.06, 0.03, np.hypot((np.abs(U - 0.25) - 0.18) * 2.0, (V - 0.13) * 3.0)))
    return {"color": col, "alpha": 1.0, "height": 0.0003 * seg, "rough": 0.3}


def p_shrimp_parts(c):
    """Left half: a comb of legs (base at the top). Right half: tail fan (base at the bottom)."""
    cv = Canvas(c, "#b8983e")
    w, h = c.region.size
    for i in range(6):
        x0 = w * (0.04 + 0.075 * i)
        cv.line([(x0, h * 0.98), (x0 + w * 0.02, h * 0.55), (x0 - w * 0.01, h * 0.08)], [w * 0.022, w * 0.016, w * 0.006], "#c9ad55")
    for k, a in enumerate((-0.6, -0.22, 0.22, 0.6)):
        cv.leaf(w * 0.75, h * 0.04, math.pi / 2 + a, h * 0.9, w * 0.2, "#b8983e", "#e9dc9a", serr=0, seed=k, blunt=0.6)
    return cv.out(0.35)


def define(atl):
    A = atl["sarg"]
    for i in range(3):
        A.add("leaf%d" % i, 34, 150, p_leaf(i + 1, 0.3, (1.0, 0.75, 1.15)[i]), size=(0.0085, 0.038), ss=2)
    A.add("berry", 36, 54, p_berry, size=(0.006, 0.009), ss=2)
    A.add("stem", 16, 96, p_stem, size=(0.006, 0.05), wrap_u=True)
    A.add("sprig_a", 220, 280, p_sprig(11, 1), size=(0.12, 0.15))
    A.add("sprig_b", 220, 280, p_sprig(23, 2), size=(0.12, 0.15))
    A.add("strand", 150, 440, p_sprig(31, 1), size=(0.10, 0.30))
    A.add("clump_a", 380, 380, p_clump(40, 42, 0.52), size=(0.5, 0.5))
    A.add("clump_b", 380, 380, p_clump(30, 44, 0.46), size=(0.5, 0.5))
    A.add("clump_c", 250, 250, p_clump(12, 47, 0.42), size=(0.5, 0.5))
    A.add("tuft_a", 130, 150, p_tuft(51), size=(0.07, 0.08))
    A.add("tuft_b", 130, 150, p_tuft(57), size=(0.07, 0.08))
    A.add("fish_body", 180, 120, p_fish_body, size=(0.09, 0.08), wrap_u=True)
    A.add("fish_fin", 80, 80, p_fish_fin, size=(0.03, 0.03))
    A.add("crab_body", 100, 80, p_crab_body, size=(0.05, 0.04))
    A.add("crab_leg", 28, 90, p_crab_leg, size=(0.006, 0.03))
    A.add("shrimp_body", 110, 60, p_shrimp_body, size=(0.02, 0.04), wrap_u=True)
    A.add("shrimp_parts", 110, 70, p_shrimp_parts, size=(0.03, 0.012))
    R = lambda n: A[n]

    def leaf3d(base, d, nrm, length, width, k, rng, r0, curl=0.25, segs=2):
        """Leaf card: base point, direction d, face normal hint nrm."""
        s = np.linspace(0, 1, segs + 1)
        d = core._unit(d)
        nrm = core._unit(nrm - d * (nrm @ d))
        pts = base[None] + d[None] * (length * s[:, None]) - nrm[None] * (curl * length * s[:, None] ** 2)
        col = C(r0 + (1 - r0) * s ** 1.2, 0, 0, 1)
        return ribbon(pts, width, nrm, R("leaf%d" % k), col=col, across=1)

    def berry3d(pos, d, size, sway):
        d = core._unit(d)
        a = core._unit(np.cross(d, [0.3, 0.5, 0.8]))
        b = np.cross(d, a)
        c0 = pos + d * size * 0.75
        col = C(sway, 0, 0, 1)
        return merge([card(c0, a * size * 0.5, d * size * 0.75, R("berry"), col=col),
                      card(c0, b * size * 0.5, d * size * 0.75, R("berry"), col=col)])

    def frond(seed, length=0.30, n_branch=5, leaf_step=0.019, berry_rate=0.5, leaf_len=0.036, leaf_w=0.0095, droop=0.03,
              branch_len=(0.05, 0.09)):
        rng = np.random.RandomState(seed)
        parts = []
        n = 11
        s = np.linspace(0, 1, n)
        axis = np.stack([(s - 0.5) * length, 0.02 * np.sin(s * 4.0 + rng.uniform(0, 6)), -droop * (2 * s - 1) ** 2 + 0.01 * np.sin(s * 7)], 1)
        stems = [(axis, 0.0016, 0.15, 0.3)]
        gold = 2.399963
        for b in range(n_branch):
            sb = 0.12 + 0.76 * (b + rng.uniform(0.1, 0.9)) / n_branch
            i0 = sb * (n - 1)
            p0 = np.array([np.interp(i0, np.arange(n), axis[:, k]) for k in range(3)])
            az = b * gold + rng.uniform(-0.4, 0.4)
            out = np.array([0.35 * (1 if rng.rand() < 0.6 else -1), math.cos(az), math.sin(az) - 0.25])
            out = core._unit(out)
            L = rng.uniform(*branch_len)
            m = 6
            t = np.linspace(0, 1, m)
            bend = core._unit(np.cross(out, rng.normal(size=3)))
            bp = p0[None] + out[None] * (L * t[:, None]) + bend[None] * (0.25 * L * t[:, None] ** 2) + np.array([0, 0, -0.012])[None] * t[:, None] ** 2
            stems.append((bp, 0.0011, 0.3, 0.55))
        for si, (pts, rad, r_a, r_b) in enumerate(stems):
            m = len(pts)
            t = np.linspace(0, 1, m)
            rr = rad * (1 - 0.5 * t) if si else rad * (1 - 0.35 * np.abs(2 * t - 1) ** 2)
            sway = r_a + (r_b - r_a) * (t if si else np.abs(2 * t - 1))
            parts.append(tube(pts, rr, 3, R("stem"), col=C(sway, 0, 0, 1), caps=(False, True)))
            T, Nn, B = core.frames(pts)
            sl, total = core.arclen(pts)
            # tuft cards: a small twig of leaves and bladders on one quad, set at all angles round the stem
            ntuft = max(2, int(total / 0.022))
            az_t = rng.uniform(0, TAU)
            for j in range(ntuft):
                u = (j + 0.6) / ntuft
                idx = u * (m - 1)
                i = int(min(idx, m - 2))
                f = idx - i
                p = pts[i] * (1 - f) + pts[i + 1] * f
                tt = core._unit(T[i] * (1 - f) + T[i + 1] * f)
                az_t += gold
                radial = math.cos(az_t) * Nn[i] + math.sin(az_t) * B[i]
                d = core._unit(tt * rng.uniform(-0.3, 0.6) + radial)
                sd = core._unit(np.cross(d, tt + 0.3 * rng.normal(size=3)))
                hgt = rng.uniform(0.05, 0.075)
                r0 = float(np.interp(u, t, sway))
                cols = [C(r0, 0, 0, 1), C(r0, 0, 0, 1), C(min(1.0, r0 + 0.6), 0, 0, 1), C(min(1.0, r0 + 0.6), 0, 0, 1)]
                parts.append(card(p + d * hgt * 0.5, sd * hgt * 0.44, d * hgt * 0.5, R("tuft_a" if rng.rand() < 0.5 else "tuft_b"), cols4=cols))
            nleaf = max(3, int(total / leaf_step))
            az = rng.uniform(0, TAU)
            for j in range(nleaf):
                u = (j + 0.5) / nleaf
                idx = u * (m - 1)
                i = int(min(idx, m - 2))
                f = idx - i
                p = pts[i] * (1 - f) + pts[i + 1] * f
                tt = core._unit(T[i] * (1 - f) + T[i + 1] * f)
                az += gold
                radial = math.cos(az) * Nn[i] + math.sin(az) * B[i]
                tilt = rng.uniform(0.6, 1.2)
                d = tt * math.cos(tilt) * (1 if (si or u > 0.5) else -1) + radial * math.sin(tilt)
                if not si and abs(u - 0.5) < 0.1:
                    d = radial
                r0 = np.interp(u, t, sway)
                ll = leaf_len * rng.uniform(0.7, 1.15)
                parts.append(leaf3d(p, d, np.cross(d, tt) + 0.4 * rng.normal(size=3), ll, leaf_w * rng.uniform(0.85, 1.15),
                                    rng.randint(3), rng, r0, curl=rng.uniform(0.05, 0.4)))
                if rng.rand() < berry_rate:
                    bd = core._unit(radial * rng.uniform(0.5, 1.0) + tt * rng.uniform(-0.5, 0.5) + rng.normal(size=3) * 0.4)
                    parts.append(berry3d(p, bd, rng.uniform(0.0075, 0.0105), min(1.0, r0 + 0.25)))
        return merge(parts)

    def sargassum_frond_a():
        return Item("sargassum_frond_a", core.centered(frond(3)), MAT, "B", "main stem 30 cm, 35 cm with leaves",
                    "Even frond with five side branches. Leaves and bladders are alpha cards on 3 sided stems.", "cutout", "center")

    def sargassum_frond_b():
        p = frond(8, length=0.27, n_branch=7, leaf_step=0.022, berry_rate=0.7, leaf_len=0.032, branch_len=(0.06, 0.11))
        return Item("sargassum_frond_b", core.centered(p), MAT, "B", "main stem 27 cm, 29 cm with leaves, bushy",
                    "Bushy, with many air bladders.", "cutout", "center")

    def sargassum_frond_c():
        p = frond(15, length=0.32, n_branch=3, leaf_step=0.017, berry_rate=0.3, leaf_len=0.046, leaf_w=0.0085, droop=0.05,
                  branch_len=(0.05, 0.08))
        return Item("sargassum_frond_c", core.centered(p), MAT, "B", "main stem 32 cm, 38 cm with leaves, sparse",
                    "Young sparse tip with long narrow leaves.", "cutout", "center")

    def sargassum_mat():
        rng = np.random.RandomState(77)
        parts = []
        S = 2.0

        def wob(x, y, ph):
            return 0.012 * np.sin(TAU * x / S + ph) * np.cos(TAU * y / S + 1.3 * ph) + 0.006 * np.sin(TAU * 2 * y / S + ph)

        def dens(x, y):
            """Raft density, periodic over the tile: clumps and open lanes."""
            return fbm((np.asarray(x) / S + 0.5) * 4, (np.asarray(y) / S + 0.5) * 4, 3, 5, px=4, py=4)

        def scatter(zlo, zhi, bias=0.15):
            for _ in range(40):
                x, y = rng.uniform(-S / 2, S / 2), rng.uniform(-S / 2, S / 2)
                if float(dens(x, y)) + bias > rng.uniform(-0.25, 0.35):
                    break
            return np.array([x, y, rng.uniform(zlo, zhi)])

        # the raft body: overlapping clump cards at three depths. Cards overhang the 2 m tile by up to 35 cm, so
        # neighbouring tiles interlock and no straight seam shows.
        for i in range(58):
            c0 = scatter(0, 0, 0.12)
            layer = i % 3
            z0 = (-0.004, -0.045, -0.09)[layer] + rng.uniform(-0.008, 0.008)
            size = rng.uniform(0.5, 0.72)
            ang = rng.uniform(0, TAU)
            reg = R(("clump_a", "clump_b", "clump_a", "clump_c")[rng.randint(4)])
            ax = np.array([math.cos(ang), math.sin(ang)]) * size / 2
            ay = np.array([-math.sin(ang), math.cos(ang)]) * size / 2
            g = np.linspace(-1, 1, 3)
            Ga, Gb = np.meshgrid(g, g, indexing="ij")
            sw = (0.12, 0.2, 0.3)[layer]
            X = c0[0] + Ga * ax[0] + Gb * ay[0]
            Y = c0[1] + Ga * ax[1] + Gb * ay[1]
            P = np.stack([X, Y, z0 + wob(X, Y, layer * 2.1 + i)], -1)
            parts.append(surf(P, reg, tu=(g + 1) / 2, tv=(g + 1) / 2, col=C(sw, 0, 0, 1)))

        # sprig clumps at all angles
        for i in range(150):
            c0 = scatter(-0.15, -0.005)
            up = core._unit(rng.normal(size=3) * np.array([1, 1, 0.9]) + np.array([0, 0, -0.5]))
            a = core._unit(np.cross(up, rng.normal(size=3)))
            b = np.cross(up, a)
            sz = rng.uniform(0.07, 0.11)
            reg = R("sprig_a" if rng.rand() < 0.5 else "sprig_b")
            sway0 = 0.2 + 0.4 * min(1.0, -c0[2] / 0.15)
            cols = [C(sway0, 0, 0, 1), C(sway0, 0, 0, 1), C(min(1, sway0 + 0.4), 0, 0, 1), C(min(1, sway0 + 0.4), 0, 0, 1)]
            parts.append(card(c0 + up * sz * 0.6, a * sz * 0.5, up * sz * 0.62, reg, cols4=cols))
            parts.append(card(c0 + up * sz * 0.6, b * sz * 0.5, up * sz * 0.62, reg, cols4=cols))
        # hanging strands
        for i in range(64):
            x, y, _z = scatter(0, 0, 0.05)
            L = rng.uniform(0.16, 0.5) * (1.0 if rng.rand() < 0.75 else 1.5)
            n = 4
            s = np.linspace(0, 1, n)
            dr = rng.normal(size=2) * 0.08
            pts = np.stack([x + dr[0] * s ** 2, y + dr[1] * s ** 2, -0.05 - L * s], 1)
            col = C(0.2 + 0.8 * s, 0, 0, 1)
            az = rng.uniform(0, math.pi)
            wd = min(0.11, L * 0.36)
            for k in range(2):
                nrm = (math.cos(az + k * math.pi / 2), math.sin(az + k * math.pi / 2), 0)
                parts.append(ribbon(pts, wd, nrm, R("strand"), col=col, tv=s))
        # loose leaves and bladders on the underside for crisp close detail
        for i in range(260):
            p = scatter(-0.16, -0.02)
            d = core._unit(rng.normal(size=3) + np.array([0, 0, -0.6]))
            parts.append(leaf3d(p, d, rng.normal(size=3), rng.uniform(0.028, 0.045), 0.0085, rng.randint(3), rng, 0.4, curl=rng.uniform(0, 0.4), segs=1))
        for i in range(90):
            p = scatter(-0.15, -0.02)
            parts.append(berry3d(p, core._unit(rng.normal(size=3)), rng.uniform(0.008, 0.011), 0.5))
        # some real stems tying it together
        for i in range(22):
            p0 = scatter(-0.12, -0.02)
            d = core._unit(rng.normal(size=3) * np.array([1, 1, 0.35]))
            b = core._unit(np.cross(d, rng.normal(size=3)))
            t = np.linspace(0, 1, 5)
            L = rng.uniform(0.15, 0.3)
            pts = p0[None] + d[None] * (L * (t[:, None] - 0.5)) + b[None] * (0.2 * L * np.sin(t[:, None] * math.pi))
            parts.append(tube(pts, 0.0018, 3, R("stem"), col=C(0.3, 0, 0, 1), caps=(False, False)))
        p = merge(parts)
        return Item("sargassum_mat", p, MAT, "B", "2 m x 2 m tile (geometry overhangs to about 2.9 m), 15 cm thick, strands hang to 80 cm",
                    "Instance on a 2 m pitch: the clump cards overhang the tile so neighbours interlock without a seam. Origin at the tile center on the waterline: put y = 0 on the sea surface.",
                    "cutout", "surface")

    def sargassum_fish():
        # frogfish: faces -Y
        y = np.array([-0.040, -0.036, -0.026, -0.012, 0.004, 0.018, 0.027, 0.031])
        rx = np.array([0.0, 0.007, 0.011, 0.0135, 0.012, 0.008, 0.004, 0.0])
        ru = np.array([0.0, 0.008, 0.015, 0.019, 0.016, 0.010, 0.006, 0.0])
        rd = np.array([0.0, 0.007, 0.014, 0.020, 0.018, 0.010, 0.005, 0.0])
        cz = np.array([0.004, 0.004, 0.002, 0.0, 0.0, 0.002, 0.004, 0.005])
        cen = np.stack([np.zeros(8), y, cz], 1)
        sway = np.clip((y + 0.01) / 0.045, 0, 1) * 0.5
        body = loft(cen, rx, ru, rd, 8, R("fish_body"), col=C(sway, 0, 0, 1), tv=(y - y[0]) / (y[-1] - y[0]))
        parts = [body]
        F_ = R("fish_fin")

        def fin(base, out, span, size, sw):
            out = core._unit(np.asarray(out, dtype=float))
            span = core._unit(np.asarray(span, dtype=float))
            cols = [C(sw[0], 0, 0, 1), C(sw[1], 0, 0, 1), C(sw[1], 0, 0, 1), C(sw[0], 0, 0, 1)]
            return card(np.asarray(base) + out * size * 0.5, out * size * 0.5, span * size * 0.55, F_, cols4=cols)

        parts.append(fin((0, 0.029, 0.005), (0, 1, 0.05), (0, 0, 1), 0.026, (0.5, 1.0)))            # tail
        parts.append(fin((0, -0.004, 0.015), (0, 0.45, 1), (0, 1, -0.3), 0.024, (0.2, 0.7)))        # dorsal
        parts.append(fin((0, -0.024, 0.014), (0, -0.2, 1), (0, 1, 0), 0.011, (0.1, 0.5)))           # front dorsal spine
        parts.append(fin((0, 0.010, -0.014), (0, 0.5, -1), (0, 1, 0.3), 0.016, (0.2, 0.7)))         # anal
        for sx in (-1, 1):
            parts.append(fin((sx * 0.011, -0.006, -0.008), (sx * 0.9, 0.35, -0.45), (0, 1, 0.5), 0.02, (0.2, 0.8)))   # pectoral arms
            parts.append(fin((sx * 0.006, -0.022, -0.012), (sx * 0.5, -0.2, -1), (0, 1, 0), 0.012, (0.1, 0.5)))       # pelvic
        p = merge(parts)
        return Item("sargassum_fish", core.centered(p), MAT, "B", "8 cm frogfish",
                    "Histrio. Lumpy body with fan fins as alpha cards. R wiggles the tail and fin edges.", "cutout", "center")

    def sargassum_crab():
        parts = []

        def shell(TH, PH):
            return 1.0 + 0.28 * np.abs(np.cos(TH)) ** 6

        body = ellipsoid((0, 0, 0), (0.019, 0.0125, 0.0055), 10, 4, R("crab_body"), disp=shell)
        parts.append(body)
        L = R("crab_leg")
        for sx in (-1, 1):
            for k in range(4):
                a = (-0.5 + k * 0.42)
                base = np.array([sx * 0.014, 0.004 + 0.002 * k - 0.004, -0.001])
                d = np.array([sx * math.cos(a), math.sin(a), 0.0])
                ln = 0.026 - 0.002 * abs(k - 1)
                pts = np.stack([base, base + d * ln * 0.5 + np.array([0, 0, 0.004]), base + d * ln + np.array([0, 0, -0.008])])
                if k == 3:
                    pts[2] = base + d * ln * 0.9 + np.array([0, 0, 0.002])
                parts.append(ribbon(pts, 0.0055 if k < 3 else 0.008, (0, 0, 1), L, col=C([0.1, 0.5, 1.0], 0, 0, 1)))
            # claw: two short tubes
            b0 = np.array([sx * 0.011, -0.010, 0.0])
            el = b0 + np.array([sx * 0.012, -0.008, 0.002])
            tip = el + np.array([-sx * 0.006, -0.014, 0.0])
            parts.append(tube(np.stack([b0, el]), [0.0028, 0.0032], 4, R("crab_body"), col=C(0.1, 0, 0, 1), rect=(0, 0, 1, 0.3)))
            parts.append(tube(np.stack([el, (el + tip) / 2, tip]), [0.0034, 0.004, 0.0008], 4, R("crab_body"), col=C([0.15, 0.25, 0.4], 0, 0, 1), rect=(0, 0.6, 1, 1), squash=0.7))
            parts.append(ellipsoid((sx * 0.0065, -0.012, 0.0045), (0.0014, 0.0014, 0.0018), 4, 2, R("crab_body"), rect=(0.4, 0.4, 0.5, 0.5)))
        p = merge(parts)
        return Item("sargassum_crab", core.centered(p), MAT, "B", "4.5 cm across the shell, 8 cm with legs",
                    "Sargassum swimming crab. Legs are alpha cards with R from the body to the tips.", "cutout", "center")

    def sargassum_shrimp():
        n = 9
        t = np.linspace(0, 1, n)
        y = -0.016 + 0.034 * t
        z = 0.004 * np.sin(t * math.pi) - 0.006 * t ** 2.5
        rx = 0.0026 * np.interp(t, [0, 0.1, 0.35, 0.7, 1.0], [0.3, 0.9, 1.0, 0.65, 0.25])
        ru = 0.0036 * np.interp(t, [0, 0.1, 0.35, 0.7, 1.0], [0.3, 0.9, 1.0, 0.7, 0.2])
        cen = np.stack([np.zeros(n), y, z], 1)
        parts = [loft(cen, rx, ru, ru * 0.8, 6, R("shrimp_body"), col=C(0.6 * t ** 2, 0, 0, 1), tv=t)]
        SP = R("shrimp_parts")
        legs = (0.0, 0.0, 0.5, 1.0)
        fan = (0.5, 0.0, 1.0, 1.0)
        for sx in (-1, 1):
            cols = [C(0.8, 0, 0, 1), C(0.8, 0, 0, 1), C(0.1, 0, 0, 1), C(0.1, 0, 0, 1)]
            parts.append(card((sx * 0.002, -0.004, -0.0055), (0, 0.011, 0), (sx * 0.0012, 0, 0.0045), SP, rect=legs, cols4=cols))
            # antennae
            a0 = np.array([sx * 0.001, -0.016, 0.003])
            pts = np.stack([a0, a0 + np.array([sx * 0.006, -0.012, 0.004]), a0 + np.array([sx * 0.016, -0.02, 0.0])])
            parts.append(ribbon(pts, 0.0006, (0, 0, 1), R("stem"), col=C([0.2, 0.6, 1.0], 0, 0, 1)))
        tail = cen[-1]
        parts.append(card(tail + np.array([0, 0.005, -0.001]), (0.005, 0, 0), (0, 0.006, -0.002), SP, rect=fan, col=C(0.9, 0, 0, 1)))
        parts.append(card(cen[0] + np.array([0, -0.004, 0.002]), (0.0006, 0, 0), (0, -0.005, 0.0005), R("stem"), col=C(0.1, 0, 0, 1)))
        p = merge(parts)
        return Item("sargassum_shrimp", core.centered(p), MAT, "B", "3.5 cm body, 6 cm with antennae",
                    "Sargassum shrimp. Legs and tail fan are alpha cards.", "cutout", "center")

    return [("sargassum_frond_a", sargassum_frond_a), ("sargassum_frond_b", sargassum_frond_b), ("sargassum_frond_c", sargassum_frond_c),
            ("sargassum_mat", sargassum_mat), ("sargassum_fish", sargassum_fish), ("sargassum_crab", sargassum_crab),
            ("sargassum_shrimp", sargassum_shrimp)]
