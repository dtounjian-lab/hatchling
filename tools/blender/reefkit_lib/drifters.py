"""Group A: jellyfish and drifters. Thin single wall geometry, pigment in the texture (alpha = pigment opacity),
wall thickness in vertex alpha, pulse weight in G, sway in R, rim or glow mask in B."""
import math

import numpy as np

from . import core
from .core import TAU, Item, lathe, tube, ribbon, ellipsoid, merge, surf
from .noise import fbm, gnoise, worley, sstep, mix, hexc, ramp, hash01

MAT = "reef_jelly"


def C(r=0.0, g=0.0, b=0.0, a=1.0):
    arrs = np.broadcast_arrays(*[np.asarray(x, dtype=np.float64) for x in (r, g, b, a)])
    return np.stack(arrs, axis=-1)


def polar(c, k=0.96):
    x = (c.U * 2 - 1) / k
    y = (c.V * 2 - 1) / k
    return x, y, np.hypot(x, y), np.arctan2(y, x)


def radial_lines(th, r, n, width, wig=0.0, seed=0):
    """Soft lines along radii: 1 on the line. width in radius units."""
    a = th * n / TAU + (wig * gnoise(r * 6.0, th * 0 + seed, seed) if wig else 0.0)
    d = np.abs(a - np.round(a)) / n * TAU * np.maximum(r, 1e-3)
    return sstep(width, width * 0.25, d)


# --------------------------------------------------------------------------- painters

def p_moon_bell(c):
    x, y, r, th = polar(c)
    col = np.broadcast_to(hexc("#dfe9f6"), c.U.shape + (3,)).copy()
    alpha = 0.09 + 0.05 * fbm(c.U * 7, c.V * 7, 3, 3)
    lines = np.zeros_like(r)
    for n, r0, w in ((16, 0.34, 0.012), (32, 0.56, 0.008), (64, 0.76, 0.006)):
        lines = np.maximum(lines, radial_lines(th, r, n, w, 0.25, n) * sstep(r0, r0 + 0.06, r))
    alpha = alpha + lines * 0.22
    col = mix(col, hexc("#f4f7fb"), lines * 0.6)
    gon = np.zeros_like(r)
    for k in range(4):
        a0 = math.pi / 4 + k * math.pi / 2
        dx, dy = x - 0.33 * math.cos(a0), y - 0.33 * math.sin(a0)
        d = np.hypot(dx, dy)
        ang = np.arctan2(dy, dx) - (a0 + math.pi)
        ang = np.abs(np.arctan2(np.sin(ang), np.cos(ang)))
        ring = sstep(0.055, 0.02, np.abs(d - 0.165 + 0.012 * gnoise(th * 9, r * 9, 5 + k)))
        gon = np.maximum(gon, ring * sstep(0.45, 0.75, ang))
        gon = np.maximum(gon, 0.35 * sstep(0.17, 0.05, d))
    frill = 0.75 + 0.25 * gnoise(c.U * 60, c.V * 60, 9)
    col = mix(col, hexc("#e9b9dc"), gon * 0.9)
    col = mix(col, hexc("#fbeef6"), sstep(0.75, 1.0, gon) * 0.5 * frill)
    alpha = np.maximum(alpha, gon * 0.82 * frill)
    stomach = sstep(0.16, 0.02, r)
    alpha = alpha + stomach * 0.12
    margin = sstep(0.86, 0.985, r)
    alpha = alpha + margin * 0.3
    col = mix(col, hexc("#eef2fa"), margin * 0.5)
    rho = radial_lines(th + TAU / 16, r, 8, 0.02) * sstep(0.9, 0.97, r)
    alpha = np.maximum(alpha, rho * 0.7)
    col = mix(col, hexc("#c9a7c0"), rho * 0.6)
    alpha = alpha * sstep(1.03, 1.0, r) + 0.0
    height = 0.0006 * lines + 0.0015 * gon + 0.0008 * margin * np.cos(th * 64)
    return {"color": col, "alpha": alpha, "height": height, "rough": 0.25}


def p_fringe(c, n=22, tint="#eef1fa", seed=3):
    xc = c.U * n
    i = np.floor(xc)
    f = xc - i
    cen = 0.5 + (hash01(i, 0, seed) - 0.5) * 0.5
    ln = 0.45 + 0.55 * hash01(i, 1, seed)
    wav = 0.12 * np.sin(c.V * 9 + hash01(i, 2, seed) * 6.3) * (1 - c.V)
    d = np.abs(f - cen - wav)
    a = sstep(0.2, 0.06, d) * sstep(1.0 - ln, 1.0 - ln + 0.12, c.V)
    a = np.maximum(a, sstep(0.9, 1.0, c.V) * 0.8)
    col = np.broadcast_to(hexc(tint), c.U.shape + (3,))
    return {"color": col, "alpha": a * 0.75, "rough": 0.3}


def p_frill_arm(base, edge, core_a=0.5, edge_a=0.8, seed=1):
    def paint(c):
        e = np.abs(c.U * 2 - 1)
        n = fbm(c.U * 5, c.V * 22, 4, seed)
        lace = worley(c.U * 7, c.V * 40, seed + 2)[0]
        rag = sstep(0.62 + 0.3 * n, 0.98 + 0.3 * n, e)       # ragged outer edge
        taper = sstep(1.0, 0.86, c.V)
        col = mix(hexc(base), hexc(edge), sstep(0.25, 0.95, e + 0.25 * n))
        col = mix(col, hexc("#ffffff"), sstep(0.25, 0.05, lace) * 0.25)
        a = mix(core_a, edge_a, sstep(0.2, 0.8, e)) * (0.75 + 0.25 * sstep(0.5, 0.1, lace))
        a = a * (1 - rag) * taper
        h = 0.0012 * (lace - 0.4) * sstep(0.1, 0.7, e)
        return {"color": col, "alpha": a, "height": h, "rough": 0.3}
    return paint


def p_gonad(c):
    n = worley(c.U * 10, c.V * 5, 4)[0]
    col = mix(hexc("#e7aed6"), hexc("#fdf0f8"), sstep(0.5, 0.1, n))
    return {"color": col, "alpha": 0.9, "height": 0.001 * (0.5 - n), "rough": 0.35}


def p_cannon_bell(c):
    U, V = c.U, c.V
    n1 = fbm(U * 8, V * 4, 4, 11, px=8)
    n2 = fbm(U * 40, V * 14, 3, 12, px=40)
    streak = fbm(U * 60, V * 2.0, 3, 13, px=60)
    milk = mix(hexc("#e7e3cf"), hexc("#d7dfe2"), sstep(-0.3, 0.4, n1))
    edge = V + 0.06 * streak + 0.03 * n1
    brown = sstep(0.50, 0.90, edge)
    deep = sstep(0.80, 0.99, edge)
    col = mix(milk, hexc("#a8693c"), brown * 0.9)
    col = mix(col, hexc("#5a2d1a"), deep * 0.9)
    # pale speckles in the pigmented band
    f1, f2, sid = worley(U * 84, V * 30, 21, px=84)
    spk = sstep(0.16 + 0.22 * sid, 0.08 + 0.12 * sid, f1) * (sid > 0.5) * sstep(0.42, 0.7, V)
    col = mix(col, hexc("#f2e6cf"), spk * 0.85)
    # lappet grooves at the margin
    lap = np.cos(U * TAU * 48)
    groove = sstep(0.88, 0.97, V) * sstep(0.6, 1.0, -lap)
    col = mix(col, hexc("#3c1c10"), groove * 0.7)
    alpha = mix(0.50, 0.93, sstep(0.35, 0.85, edge)) + 0.06 * n2
    alpha = np.maximum(alpha, spk * 0.9)
    height = 0.0005 * n2 + 0.0012 * sstep(0.84, 0.98, V) * lap + 0.0006 * spk
    return {"color": col, "alpha": alpha, "height": height, "rough": mix(0.22, 0.4, brown)}


def p_cannon_under(c):
    U, V = c.U, c.V
    lines = 0.5 + 0.5 * np.cos(U * TAU * 32 + 2.0 * gnoise(V * 5, U * 8, 3, py=8))
    col = mix(hexc("#e9e2cc"), hexc("#c9b592"), lines * 0.35 + 0.3 * sstep(0.7, 1.0, V))
    col = mix(col, hexc("#7b4a2b"), sstep(0.86, 1.0, V) * 0.7)
    return {"color": col, "alpha": 0.62 + 0.2 * sstep(0.7, 1.0, V), "height": 0.0008 * lines, "rough": 0.35}


def p_cannon_arms(c):
    U, V = c.U, c.V
    n = fbm(U * 12, V * 6, 4, 32, px=12)
    # ruffles: wavy folds running down the arms, with a finer frill on top
    fold = np.abs(np.sin((U * 28 + 1.6 * fbm(U * 6, V * 5, 3, 33, px=6) + 0.8 * V) * math.pi))
    frill = np.abs(np.sin((U * 90 + 2.5 * fbm(U * 20, V * 12, 2, 34, px=20) + 3.0 * V) * math.pi))
    relief = 0.65 * fold ** 0.7 + 0.35 * frill ** 0.8
    col = mix(hexc("#d9d6c4"), hexc("#fbf8ee"), sstep(0.15, 0.8, relief))
    col = mix(col, hexc("#c9d3d8"), sstep(0.3, 0.0, relief) * 0.35)
    tips = sstep(0.55, 0.95, V + 0.1 * n)
    col = mix(col, hexc("#c08a52"), tips * sstep(0.75, 1.0, fold) * 0.55)
    col = mix(col, hexc("#b47a4a"), sstep(0.2, 0.34, V) * sstep(0.46, 0.36, V) * sstep(0.7, 1.0, fold) * 0.5)
    height = 0.003 * fold ** 0.7 + 0.0012 * frill + 0.0006 * n
    return {"color": col, "alpha": 0.93, "height": height, "rough": 0.42, "ao": 0.55 + 0.45 * sstep(0.0, 0.6, relief)}


def p_nettle_bell(c):
    x, y, r, th = polar(c)
    n = fbm(c.U * 9, c.V * 9, 3, 41)
    col = np.broadcast_to(hexc("#efe9e4"), c.U.shape + (3,)).copy()
    alpha = 0.24 + 0.08 * n + 0.1 * sstep(0.3, 0.0, r)
    # 16 radial stripes that widen toward the margin, with a paler core
    a = th * 16 / TAU
    d = np.abs(a - np.round(a))
    wid = 0.10 + 0.20 * sstep(0.15, 0.95, r)
    stripe = sstep(wid, wid * 0.55, d + 0.05 * gnoise(r * 30, th * 3, 42)) * sstep(0.13, 0.3, r) * sstep(1.0, 0.9, r)
    core_ = sstep(wid * 0.35, wid * 0.1, d) * sstep(0.5, 0.9, r)
    col = mix(col, hexc("#a2452e"), stripe * 0.85)
    col = mix(col, hexc("#d98a66"), core_ * stripe * 0.6)
    alpha = np.maximum(alpha, stripe * 0.78)
    f1, _, sid = worley(c.U * 55, c.V * 55, 43)
    dots = sstep(0.25, 0.1, f1) * (sid > 0.55) * sstep(0.75, 0.2, r)
    col = mix(col, hexc("#b4573c"), dots * 0.8)
    alpha = np.maximum(alpha, dots * 0.7)
    margin = sstep(0.88, 0.99, r)
    lap = 0.5 + 0.5 * np.cos(th * 48)
    col = mix(col, hexc("#8a3a26"), margin * lap * 0.7)
    alpha = alpha + margin * 0.3
    alpha = alpha * sstep(1.03, 1.0, r)
    return {"color": col, "alpha": alpha, "height": 0.0006 * stripe + 0.001 * margin * lap, "rough": 0.25}


def p_tentacle(base, bead, seed=1, a=0.85):
    def paint(c):
        e = np.abs(c.U * 2 - 1)
        beads = 0.5 + 0.5 * np.sin(c.V * 190 + 3 * gnoise(c.V * 30, 0.5, seed))
        w = 0.45 + 0.4 * beads
        al = sstep(w, w * 0.45, e)
        col = mix(hexc(base), hexc(bead), beads)
        return {"color": col, "alpha": al * a, "height": 0.0006 * beads * (1 - e), "rough": 0.35}
    return paint


def p_comb_body(c):
    U, V = c.U, c.V
    n = fbm(U * 6, V * 6, 3, 51, px=6)
    col = np.broadcast_to(hexc("#eaf3f4"), U.shape + (3,)).copy()
    alpha = 0.06 + 0.04 * n
    a = U * 8 - 0.5
    k = np.round(a)
    d = np.abs(a - k)
    long_row = (np.mod(k, 2) == 0)
    v_end = np.where(long_row, 0.86, 0.62)
    on = sstep(0.07, 0.12, V) * sstep(v_end, v_end - 0.05, V)
    plates = 0.5 + 0.5 * np.cos(V * TAU * 70)
    row = sstep(0.085, 0.05, d) * on
    col = mix(col, hexc("#ffffff"), row * (0.5 + 0.5 * plates))
    alpha = np.maximum(alpha, row * (0.4 + 0.5 * plates))
    canal = sstep(0.03, 0.012, d) * on
    alpha = np.maximum(alpha, canal * 0.5)
    # warty lobes
    f1, _, sid = worley(U * 20, V * 20, 52, px=20)
    wart = sstep(0.2, 0.08, f1) * (sid > 0.5) * sstep(0.45, 0.7, V)
    alpha = np.maximum(alpha, wart * 0.28)
    col = mix(col, hexc("#f6efe2"), wart * 0.6)
    alpha = alpha + 0.10 * sstep(0.8, 1.0, V)
    return {"color": col, "alpha": alpha, "height": 0.0004 * plates * row + 0.0005 * wart, "rough": 0.15}


def p_comb_gut(c):
    col = mix(hexc("#f2e0c8"), hexc("#e9b98f"), sstep(0.2, 0.8, c.V) * 0.6 + 0.2 * gnoise(c.U * 4, c.V * 9, 55))
    return {"color": col, "alpha": 0.55, "rough": 0.3}


def p_salp_body(c):
    U, V = c.U, c.V
    bands = sstep(0.36, 0.48, 0.5 + 0.5 * np.cos(V * TAU * 6.5 + 0.6 * np.sin(U * TAU)))
    col = np.broadcast_to(hexc("#eef6f8"), U.shape + (3,)).copy()
    alpha = 0.10 + bands * 0.3
    endo = sstep(0.04, 0.015, np.abs(U - 0.25)) * sstep(0.1, 0.3, V) * sstep(0.9, 0.7, V)
    alpha = np.maximum(alpha, endo * 0.4)
    col = mix(col, hexc("#cfe6f2"), endo)
    ends = sstep(0.12, 0.0, V) + sstep(0.88, 1.0, V)
    alpha = alpha + 0.18 * ends
    return {"color": col, "alpha": alpha, "height": 0.0004 * bands, "rough": 0.15}


def p_salp_nucleus(c):
    n = fbm(c.U * 5, c.V * 5, 3, 61)
    col = mix(hexc("#c8642a"), hexc("#6b2f1a"), sstep(-0.2, 0.5, n))
    return {"color": col, "alpha": 1.0, "rough": 0.45}


def p_mow_float(c):
    U, V = c.U, c.V           # U around (0.25 = top ridge), V along
    top = 0.5 + 0.5 * np.cos((U - 0.25) * TAU)   # 1 on the ridge, 0 on the keel
    n = fbm(U * 5, V * 5, 4, 71, px=5)
    col = ramp(top + 0.12 * n, [(0.0, "#2f55c9"), (0.35, "#4b86de"), (0.6, "#8f9fe6"), (0.82, "#c98fd8"), (1.0, "#f08fbe")])
    veins = sstep(0.06, 0.0, np.abs(worley(U * 9, V * 9, 72, px=9)[1] - worley(U * 9, V * 9, 72, px=9)[0])) * 0.5
    col = mix(col, hexc("#eef2ff"), veins * 0.35)
    alpha = 0.26 + 0.25 * sstep(0.35, 0.0, top) + 0.18 * sstep(0.8, 1.0, top) + 0.08 * veins + 0.05 * n
    return {"color": col, "alpha": alpha, "height": 0.0005 * veins + 0.0004 * n, "rough": 0.12}


def p_mow_crest(c):
    U, V = c.U, c.V          # U across: 0 at the float, 1 at the free edge; V along
    pleat = 0.5 + 0.5 * np.cos(V * TAU * 22 + 1.5 * U)
    col = ramp(U + 0.1 * pleat, [(0.0, "#9aa4ea"), (0.5, "#cf8fd6"), (0.85, "#f27fb4"), (1.0, "#ff6fa8")])
    alpha = 0.34 + 0.25 * U + 0.14 * pleat
    rag = sstep(0.93 + 0.05 * gnoise(V * 30, 0.3, 73), 1.0, U)
    return {"color": col, "alpha": alpha * (1 - rag), "height": 0.0012 * pleat, "rough": 0.15}


def p_mow_polyp(c):
    U, V = c.U, c.V
    n = fbm(U * 6, V * 6, 3, 74, px=6)
    col = ramp(V + 0.2 * n, [(0.0, "#1c2f9c"), (0.5, "#2c63c8"), (0.8, "#39a9c9"), (1.0, "#7cd3d6")])
    f1 = worley(U * 8, V * 8, 75, px=8)[0]
    col = mix(col, hexc("#14206e"), sstep(0.3, 0.1, f1) * 0.5)
    return {"color": col, "alpha": 0.95, "height": 0.001 * (f1 - 0.3), "rough": 0.3}


def define(atl):
    A = atl["jelly"]
    A.add("moon_bell", 330, 330, p_moon_bell, size=(0.27, 0.27))
    A.add("moon_fringe", 96, 40, p_fringe, size=(0.03, 0.02))
    A.add("moon_arm", 64, 200, p_frill_arm("#f3ecf5", "#e8cbe6", 0.42, 0.7, 2), size=(0.03, 0.10))
    A.add("moon_gonad", 64, 24, p_gonad, size=(0.08, 0.02), wrap_u=True)
    A.add("cannon_bell", 480, 250, p_cannon_bell, size=(0.63, 0.19), wrap_u=True)
    A.add("cannon_under", 200, 64, p_cannon_under, size=(0.6, 0.07), wrap_u=True)
    A.add("cannon_arms", 400, 200, p_cannon_arms, size=(0.34, 0.12), wrap_u=True)
    A.add("nettle_bell", 330, 330, p_nettle_bell, size=(0.2, 0.2))
    A.add("nettle_fringe", 96, 40, lambda c: p_fringe(c, 18, "#f1e2dc", 5), size=(0.03, 0.02))
    A.add("nettle_arm", 96, 420, p_frill_arm("#f6efe9", "#e9c4b7", 0.5, 0.85, 6), size=(0.06, 0.6))
    A.add("nettle_tent", 24, 250, p_tentacle("#b5604a", "#e9c9b7", 7), size=(0.004, 0.9))
    A.add("comb_body", 256, 230, p_comb_body, size=(0.12, 0.08), wrap_u=True)
    A.add("comb_gut", 24, 64, p_comb_gut, size=(0.01, 0.04))
    A.add("salp_body", 100, 100, p_salp_body, size=(0.07, 0.035), wrap_u=True)
    A.add("salp_nucleus", 24, 24, p_salp_nucleus, size=(0.01, 0.01))
    A.add("mow_float", 256, 200, p_mow_float, size=(0.28, 0.22), wrap_u=True)
    A.add("mow_crest", 64, 256, p_mow_crest, size=(0.035, 0.2))
    A.add("mow_polyp", 64, 64, p_mow_polyp, size=(0.04, 0.04), wrap_u=True)
    A.add("mow_tent", 24, 250, p_tentacle("#1f3fb5", "#5fb7e0", 9, 0.95), size=(0.005, 1.0))
    R = lambda n: A[n]

    # ------------------------------------------------------------------ builders

    def bell(Rm, H, nth, nv, region, a_max=1.66, lobes=8, lobe_amp=0.004, g_pow=1.3, a_top=0.0, a_rim=0.25, disc=0.96):
        a = np.linspace(0, a_max, nv + 1)
        r = Rm * np.sin(a)
        z = H * np.cos(a)

        def col(TH, T):
            return C(0.0, T ** g_pow, sstep(0.72, 1.0, T), a_top + (a_rim - a_top) * sstep(0.55, 1.0, T))

        def zmod(TH, T):
            return -lobe_amp * (0.5 - 0.5 * np.cos(TH * lobes)) * T ** 6

        p = lathe(r, z, nth, region, zmod=zmod, col=col, disc=disc, flip=True)
        return p, (r[-1], z[-1])

    def fringe(rm, zm, drop, nseg, region, reps, sway=0.5, inward=0.004):
        col = np.array([C(0.0, 1.0, 1.0, 0.6), C(sway, 1.0, 0.5, 0.4)])
        # region v = 1 at the attached edge
        return lathe([rm, rm - inward], [zm, zm - drop], nseg, region, col=col, reps=reps, tv=[1.0, 0.0], flip=True)

    def moon(nth=40, nv=10, arms_seg=8, gonads=True, fr_seg=40, fr_reps=20, arm_across=2):
        Rm, H = 0.125, 0.058
        parts = []
        b, (rm, zm) = bell(Rm, H, nth, nv, R("moon_bell"))
        parts.append(b)
        parts.append(fringe(rm, zm, 0.02, fr_seg, R("moon_fringe"), fr_reps))
        if gonads:
            for k in range(4):
                a0 = math.pi / 4 + k * math.pi / 2
                cx, cy = 0.33 * Rm * math.cos(a0), 0.33 * Rm * math.sin(a0)
                ang = np.linspace(a0 + math.pi + 0.55, a0 + math.pi + TAU - 0.55, 11)
                px = cx + 0.165 * Rm * np.cos(ang)
                py = cy + 0.165 * Rm * np.sin(ang)
                rr = np.hypot(px, py)
                pz = H * np.sqrt(np.maximum(1 - (rr / Rm) ** 2, 0)) - 0.011
                rad = 0.0052 * (0.55 + 0.45 * np.sin(np.linspace(0, math.pi, 11)))
                g = tube(np.stack([px, py, pz], 1), rad, 5, R("moon_gonad"), col=C(0.0, 0.12, 0.6, 1.0), squash=0.7, tu_rep=1.0)
                parts.append(g)
        for k in range(4):
            a0 = k * math.pi / 2
            d = np.array([math.cos(a0), math.sin(a0), 0.0])
            s = np.linspace(0, 1, arms_seg + 1)
            pts = d[None] * (0.006 + 0.075 * s[:, None] ** 0.9) + np.array([0, 0, 1.0])[None] * (H - 0.016 - 0.012 * s[:, None] - 0.05 * s[:, None] ** 1.6)
            pts += np.cross(d, [0, 0, 1])[None] * (0.008 * np.sin(s[:, None] * 5 + k))
            wid = 0.030 * (1 - 0.72 * s ** 1.5)
            col = C(s ** 0.9, 0.25 * (1 - s), 0.2, 0.9)
            parts.append(ribbon(pts, wid, (0, 0, 1), R("moon_arm"), col=col, across=arm_across, cup=0.006 * (1 - s),
                                ruffle=(0.006, 3.0, k * 1.7) if arm_across > 1 else None))
        return merge(parts)

    def jelly_moon():
        p = moon()
        return Item("jelly_moon", p, MAT, "A", "bell 25 cm across, 8 cm tall with the oral arms",
                    "Aurelia. Four horseshoe gonads are tubes under the bell plus paint on the bell.", "translucent", "center")

    def jelly_moon_small():
        p = moon(nth=12, nv=4, arms_seg=2, gonads=False, fr_seg=12, fr_reps=6, arm_across=1)
        return Item("jelly_moon_small", p, MAT, "A", "same size as jelly_moon (25 cm): scale down for swarms",
                    "Cheap swarm version: gonads are paint only.", "translucent", "center")

    def jelly_cannonball():
        Rm, H = 0.10, 0.118
        parts = []
        nv = 12
        a = np.linspace(0, 1.78, nv + 1)
        r = Rm * np.sin(a) ** 0.92
        z = H * np.cos(a) * np.where(a > math.pi / 2, 0.55, 1.0)
        nth = 48

        def col(TH, T):
            return C(0.0, T ** 1.4, sstep(0.78, 1.0, T), 0.55 + 0.35 * sstep(0.5, 0.95, T))

        def zmod(TH, T):
            return -0.005 * (0.5 - 0.5 * np.cos(TH * 16)) * T ** 8

        parts.append(lathe(r, z, nth, R("cannon_bell"), zmod=zmod, col=col, flip=True))
        rm, zm = r[-1], z[-1]
        # subumbrella: from the margin up and in to the stalk
        ru = np.array([rm, rm * 0.86, 0.062, 0.046])
        zu = np.array([zm - 0.002, zm + 0.012, 0.012, 0.018])
        cu = np.array([C(0, 1.0, 0.6, 0.8), C(0, 0.8, 0.2, 0.6), C(0, 0.45, 0.0, 0.7), C(0, 0.3, 0.0, 0.9)])
        parts.append(lathe(ru, zu, nth, R("cannon_under"), col=cu, tv=[1.0, 0.75, 0.3, 0.0],
                           zmod=lambda TH, T: -0.005 * (0.5 - 0.5 * np.cos(TH * 16)) * (1 - T) ** 4))
        # oral arm cluster: stalk, 16 scapulets, 8 forked arms
        t = np.linspace(0, 1, 12)
        rp = np.interp(t, [0, 0.12, 0.3, 0.5, 0.72, 0.9, 1.0], [0.046, 0.05, 0.066, 0.058, 0.064, 0.046, 0.004])
        zp = np.interp(t, [0, 0.12, 0.3, 0.5, 0.72, 0.9, 1.0], [0.018, 0.004, -0.014, -0.034, -0.058, -0.080, -0.088])

        def rmod(TH, T):
            scap = 0.20 * np.cos(TH * 16) * sstep(0.12, 0.3, T) * sstep(0.5, 0.32, T)
            arms = 0.24 * np.cos(TH * 8) * sstep(0.45, 0.75, T)
            fork = 0.09 * np.cos(TH * 16 + 0.8) * sstep(0.7, 0.95, T)
            ruff = 0.05 * np.cos(TH * 24 + 9.0 * T) * sstep(0.1, 0.3, T)
            return 1.0 + scap + arms + fork + ruff

        def zmod2(TH, T):
            return 0.006 * np.cos(TH * 8) * sstep(0.6, 1.0, T) + 0.004 * np.cos(TH * 16) * sstep(0.1, 0.3, T) * sstep(0.5, 0.3, T)

        def col2(TH, T):
            return C(0.45 * T, 0.3 * (1 - T), 0.15, 1.0)

        parts.append(lathe(rp, zp, 48, R("cannon_arms"), rmod=rmod, zmod=zmod2, col=col2, flip=True))
        p = merge(parts)
        return Item("jelly_cannonball", p, MAT, "A", "bell 20 cm across, 21 cm tall with the arm cluster",
                    "Stomolophus, the Gulf cabbagehead. Firm milky dome, brown speckled rim, no tentacles.", "translucent", "center")

    def hang_path(start, length, n, seed, drift=(0.0, 1.0), wig=0.03, drift_amt=0.18, curl=0.0):
        s = np.linspace(0, 1, n)
        rng = np.random.RandomState(seed)
        ph = rng.uniform(0, TAU, 4)
        f = rng.uniform(1.0, 2.2, 2)
        x = wig * s * np.sin(s * TAU * f[0] + ph[0]) + drift[0] * drift_amt * length * s ** 1.8
        y = wig * s * np.sin(s * TAU * f[1] + ph[1]) + drift[1] * drift_amt * length * s ** 1.8
        z = -length * s * (1 - 0.06 * drift_amt)
        if curl:
            cs = sstep(0.0, 0.5, s) * curl
            x += cs * np.cos(s * TAU * 9 + ph[2])
            y += cs * np.sin(s * TAU * 9 + ph[2])
        return np.asarray(start)[None] + np.stack([x, y, z], 1)

    def jelly_sea_nettle():
        Rm, H = 0.085, 0.068
        parts = []
        b, (rm, zm) = bell(Rm, H, 36, 9, R("nettle_bell"), a_max=1.7, lobes=24, lobe_amp=0.004, a_top=0.1, a_rim=0.4)
        parts.append(b)
        parts.append(fringe(rm, zm, 0.012, 36, R("nettle_fringe"), 18, sway=0.3))
        rng = np.random.RandomState(7)
        for k in range(24):
            a0 = (k + 0.5) * TAU / 24 + rng.uniform(-0.05, 0.05)
            start = np.array([rm * math.cos(a0), rm * math.sin(a0), zm])
            L = rng.uniform(0.55, 1.08)
            n = 9
            pts = hang_path(start, L, n, 100 + k, wig=0.035, drift_amt=0.16)
            pts[:, 0] += 0.25 * rm * math.cos(a0) * np.linspace(0, 1, n) ** 0.5 * 0.4
            pts[:, 1] += 0.25 * rm * math.sin(a0) * np.linspace(0, 1, n) ** 0.5 * 0.4
            s = np.linspace(0, 1, n)
            col = C(s ** 0.8, 1.0, 0.25, 1.0)
            parts.append(ribbon(pts, 0.0038 * (1 - 0.5 * s), (math.cos(a0), math.sin(a0), 0), R("nettle_tent"), col=col,
                                twist=s * rng.uniform(4, 9)))
        for k in range(4):
            a0 = k * math.pi / 2 + 0.4
            start = np.array([0.012 * math.cos(a0), 0.012 * math.sin(a0), H - 0.02])
            n = 15
            L = rng.uniform(0.5, 0.68)
            pts = hang_path(start, L, n, 300 + k, wig=0.03, drift_amt=0.16, curl=0.012)
            s = np.linspace(0, 1, n)
            wid = 0.055 * (0.45 + 0.55 * np.sin(np.clip(s * 1.15, 0, 1) * math.pi) ** 0.6) * (1 - 0.5 * s)
            col = C(s ** 0.8, 0.5 * (1 - s) + 0.5, 0.2, 0.85)
            parts.append(ribbon(pts, wid, (math.cos(a0), math.sin(a0), 0), R("nettle_arm"), col=col, across=4,
                                twist=s * (5.0 + k), ruffle=(0.012, 7.0, k * 2.1), cup=0.006))
        p = merge(parts)
        return Item("jelly_sea_nettle", p, MAT, "A", "bell 17 cm across, trails 1.15 m",
                    "Chrysaora. 24 twisted ribbon tentacles and 4 frilly oral arms. Origin at the bell center.",
                    "translucent", "center")

    def jelly_comb():
        L = 0.04
        nv = 12
        t = np.linspace(0, 1, nv + 1)
        # a rounded walnut: an ellipse at the aboral (top) end, fuller and longer where the two oral lobes hang
        a_ = t * math.pi
        rp = 0.0205 * np.sin(a_) ** 0.75 * (1.0 + 0.16 * sstep(0.5, 0.85, t))
        zp = L * np.cos(a_) * np.where(t > 0.5, 1.12, 0.92)
        ths = []
        for k in range(8):
            c0 = (k + 0.5) * TAU / 8
            ths += [c0 - TAU / 16, c0 - 0.075, c0, c0 + 0.075]
        ths = np.array(ths + [ths[0] + TAU])
        TH, T = np.meshgrid(ths, t, indexing="ij")
        # two oral lobes along +-X, pinched along +-Y on the oral half, laterally compressed
        pinch = 1.0 - 0.62 * sstep(0.5, 0.9, T) * (0.5 - 0.5 * np.cos(2 * TH)) ** 0.8
        Rr = np.repeat(rp[None, :], len(ths), 0) * pinch
        zz = np.repeat(zp[None, :], len(ths), 0) + 0.012 * sstep(0.6, 1.0, T) * (0.5 - 0.5 * np.cos(2 * TH))
        P = np.stack([Rr * np.cos(TH) * 1.15, Rr * np.sin(TH) * 0.82, zz], -1)
        k = np.arange(len(ths)) % 4 == 2
        long_row = ((np.arange(len(ths)) // 4) % 2) == 0
        vend = np.where(long_row, 0.86, 0.62)
        B = k[:, None] * sstep(0.06, 0.12, T) * sstep(vend[:, None], vend[:, None] - 0.06, T)
        col = C(0.0, sstep(0.45, 1.0, T) ** 1.5, B, 0.05 + 0.25 * sstep(0.6, 1.0, T))
        body = surf(P, R("comb_body"), tu=np.repeat(((ths - ths[0]) / TAU + (ths[0] / TAU))[:, None] % 1.0001, nv + 1, 1), tv=t, col=col, flip=True)
        body.orient()
        gp = np.stack([np.zeros(6), np.zeros(6), np.linspace(0.026, -0.012, 6)], 1)
        gut = tube(gp, 0.0035 * np.array([0.3, 0.8, 1.0, 1.0, 0.8, 0.3]), 5, R("comb_gut"), col=C(0, 0, 0.3, 1.0), squash=0.45)
        p = merge([body, gut])
        return Item("jelly_comb", p, MAT, "A", "9 cm long, 5 cm wide",
                    "Mnemiopsis. B = 1 runs down the eight comb rows (4 long, 4 short). Mouth and the two lobes point down.",
                    "translucent", "center")

    def salp_chain():
        parts = []
        n = 14
        rng = np.random.RandomState(5)
        s = np.linspace(-1, 1, n)
        axis = np.stack([0.17 * s, 0.035 * np.sin(s * 2.2) + 0.01 * s ** 2, 0.03 * np.sin(s * 1.6 + 0.7)], 1)
        T, Nn, B = core.frames(axis)
        for i in range(n):
            side = 1 if i % 2 == 0 else -1
            cpos = axis[i] + B[i] * side * 0.0085 + Nn[i] * 0.003 * math.sin(i)
            zax = core._unit(T[i] * 0.45 + B[i] * side * 0.25 + Nn[i] * 0.85)
            M = core.basis_from(zax, T[i])
            sway = abs(s[i]) ** 1.2

            def colb(TH, PH, sway=sway):
                mid = np.cos(PH) ** 2
                return C(sway, mid, 0.3, 0.15 + 0.0 * mid)

            b = ellipsoid((0, 0, 0), (0.0105, 0.0095, 0.0185), 8, 5, R("salp_body"), col=colb).xf(M, cpos)
            nuc = ellipsoid((0, 0, -0.011), (0.0036, 0.0036, 0.0042), 6, 3, R("salp_nucleus"), col=C(sway, 0.2, 1.0, 1.0)).xf(M, cpos)
            parts += [b, nuc]
        p = merge(parts)
        return Item("salp_chain", p, MAT, "A", "chain 36 cm long, each zooid 3.7 cm",
                    "14 barrel zooids in two rows, each with an orange gut nucleus (B = 1). R grows from the middle of the chain to both ends.",
                    "translucent", "center")

    def portuguese_man_o_war():
        parts = []
        # float: around = u, along = v; pointed at +X, fat at -X, lifted so the waterline is z = 0
        nu, nv = 16, 10
        th = np.linspace(0, TAU, nu + 1)
        t = np.linspace(0, 1, nv + 1)
        TH, T = np.meshgrid(th, t, indexing="ij")
        prof = np.interp(T, [0, 0.08, 0.3, 0.6, 0.85, 1.0], [0.0, 0.55, 0.98, 0.9, 0.5, 0.0])
        x = -0.105 + 0.22 * T
        ry, rz = 0.036 * prof, 0.043 * prof
        ridge = 0.5 + 0.5 * np.sin(TH)      # 1 at the top
        yy = ry * np.cos(TH) + 0.012 * np.sin(T * math.pi) * np.sin(T * 5.0)
        zz = rz * np.sin(TH) * (1.0 + 0.18 * ridge) + 0.016 + 0.012 * np.sin(T * math.pi)
        P = np.stack([x, yy, zz], -1)
        col = C(0.0, 0.0, 0.25 + 0.5 * ridge ** 3, 0.18 + 0.1 * ridge)
        fl = surf(P, R("mow_float"), tu=th / TAU, tv=t, col=col)
        fl.orient()
        parts.append(fl)
        # crest along the ridge
        n = 25
        s = np.linspace(0.07, 0.93, n)
        prof1 = np.interp(s, [0, 0.08, 0.3, 0.6, 0.85, 1.0], [0.0, 0.55, 0.98, 0.9, 0.5, 0.0])
        base = np.stack([-0.105 + 0.22 * s, 0.012 * np.sin(s * math.pi) * np.sin(s * 5.0),
                         0.043 * prof1 * 1.18 + 0.016 + 0.012 * np.sin(s * math.pi) - 0.002], 1)
        hgt = 0.034 * np.maximum(np.sin((s - 0.07) / 0.86 * math.pi), 0.0) ** 0.6
        top = base + np.stack([np.zeros(n), 0.007 * np.sin(s * TAU * 11), hgt], 1)
        Pc = np.stack([base, (base + top) / 2 + np.stack([np.zeros(n), 0.003 * np.sin(s * TAU * 11 + 1.0), np.zeros(n)], 1), top], 0)
        cc = np.stack([np.tile(C(0, 0, 0.6, 0.35), (n, 1)), np.tile(C(0.1, 0, 0.8, 0.4), (n, 1)), np.tile(C(0.25, 0, 1.0, 0.5), (n, 1))], 0)
        parts.append(surf(Pc, R("mow_crest"), tu=[0.0, 0.5, 1.0], tv=np.linspace(0, 1, n), col=cc))
        # polyp cluster under the float
        rng = np.random.RandomState(11)
        for i in range(15):
            px = rng.uniform(-0.07, 0.06)
            py = rng.uniform(-0.016, 0.016)
            ln = rng.uniform(0.022, 0.05)
            d = core._unit(np.array([rng.uniform(-0.35, 0.35), rng.uniform(-0.35, 0.35), -1.0]))
            M = core.basis_from(-d)
            top_z = 0.016 - 0.03 * (1 - ((px + 0.01) / 0.09) ** 2) ** 0.5

            def colp(TH, PH, ln=ln):
                h = (np.sin(PH) + 1) / 2
                return C(0.3 * (1 - h), 0.0, 0.1, 1.0)

            e = ellipsoid((0, 0, -ln * 0.5), (rng.uniform(0.006, 0.011), rng.uniform(0.006, 0.011), ln * 0.55), 6, 3, R("mow_polyp"), col=colp)
            parts.append(e.xf(M, (px, py, top_z)))
        # tentacles
        specs = [(1.35, 0.0), (1.1, 0.03), (0.9, -0.04), (0.62, 0.05), (0.5, -0.02), (0.42, 0.06), (0.36, -0.06), (0.3, 0.01), (0.26, -0.03)]
        for i, (L, px) in enumerate(specs):
            n = 26 if L > 0.8 else 14
            start = np.array([px + rng.uniform(-0.01, 0.01), rng.uniform(-0.012, 0.012), -0.012])
            pts = hang_path(start, L, n, 500 + i, drift=(-0.8, 0.5), wig=0.03, drift_amt=0.22, curl=0.0)
            s = np.linspace(0, 1, n)
            col = C(s ** 0.75, 0.0, 0.15, 1.0)
            parts.append(ribbon(pts, 0.0045 * (1 - 0.4 * s), (0, 1, 0), R("mow_tent"), col=col, twist=s * rng.uniform(6, 14)))
        p = merge(parts)
        return Item("portuguese_man_o_war", p, MAT, "A", "float 22 cm long, 9 cm above the water, tentacles to 1.35 m",
                    "Physalia. A danger, not food. Origin on the waterline under the float: put y = 0 on the sea surface.",
                    "translucent", "surface")

    return [("jelly_moon", jelly_moon), ("jelly_cannonball", jelly_cannonball), ("jelly_sea_nettle", jelly_sea_nettle),
            ("jelly_comb", jelly_comb), ("jelly_moon_small", jelly_moon_small), ("salp_chain", salp_chain),
            ("portuguese_man_o_war", portuguese_man_o_war)]
