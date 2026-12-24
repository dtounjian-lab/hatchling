"""Group D: soft reef builders. Sea fan, whips, plume, sponges, tunicates, anemone, tube worms.
Sway weight in R (0 at the holdfast), polyp or tentacle pulse in G, glow mask in B."""
import math

import numpy as np

from . import core
from .core import TAU, Item, tube, ribbon, card, merge, surf, lathe, ellipsoid
from .noise import fbm, gnoise, worley, sstep, mix, hexc, ramp, hash01
from .sprites import Canvas

SOLID = "reef_soft"
CUT = "reef_soft_cutout"
GLASS = "reef_soft_glass"


def C(r=0.0, g=0.0, b=0.0, a=1.0):
    arrs = np.broadcast_arrays(*[np.asarray(x, dtype=np.float64) for x in (r, g, b, a)])
    return np.stack(arrs, axis=-1)


# --------------------------------------------------------------------------- sea fan layout (shared by paint and mesh)

FAN_SIZE = 0.62
FAN_BASE = (0.5, 0.10)


def fan_rmax(th):
    a, b = 0.485, 0.72
    r = 1.0 / np.sqrt((np.abs(np.cos(th)) / a) ** 2.4 + (np.abs(np.maximum(np.sin(th), -0.2)) / b) ** 2.4) ** (1 / 1.2)
    r = r * (1 + 0.035 * np.cos(th * 5 + 1.0) + 0.025 * np.cos(th * 11 + 2.0))
    return r * np.where(np.sin(th) < 0, np.clip(1 + 3.5 * np.sin(th), 0, 1), 1.0)


def _fan_veins(seed=5):
    rng = np.random.RandomState(seed)
    out = []

    def grow(p, ang, ln, w, level):
        n = 6
        pts = [np.array(p)]
        a = ang
        for i in range(n):
            a += rng.uniform(-0.09, 0.09)
            pts.append(pts[-1] + ln / n * np.array([math.cos(a), math.sin(a)]))
        pts = np.array(pts)
        # stop at the fan outline
        d = pts - np.array(FAN_BASE)
        rr = np.hypot(d[:, 0], d[:, 1])
        inside = rr < fan_rmax(np.arctan2(d[:, 1], d[:, 0])) * 0.97
        if not inside[1]:
            return
        k = int(np.argmin(inside)) if not inside.all() else len(pts)
        pts = pts[:max(k, 2)]
        out.append((pts, w, w * 0.62, level))
        if level < 4:
            for f, side in ((0.45, 1), (0.75, -1), (1.0, 1), (1.0, -1)):
                if rng.rand() < (0.92 if level < 2 else 0.7):
                    i = min(len(pts) - 1, int(round(f * (len(pts) - 1))))
                    aa = math.atan2(*(pts[i] - pts[max(i - 1, 0)])[::-1]) if i else ang
                    grow(pts[i], aa + side * rng.uniform(0.3, 0.62), ln * rng.uniform(0.66, 0.85), w * 0.62, level + 1)

    for a0, ln in ((math.pi / 2, 0.26), (math.pi / 2 + 0.6, 0.24), (math.pi / 2 - 0.6, 0.24), (math.pi / 2 + 1.2, 0.22), (math.pi / 2 - 1.2, 0.22),
                   (math.pi / 2 + 1.75, 0.16), (math.pi / 2 - 1.75, 0.16)):
        grow(FAN_BASE, a0 + rng.uniform(-0.08, 0.08), ln, 0.011, 0)
    return out


FAN_VEINS = _fan_veins()


def fan_y(u, v):
    """Depth of the fan surface (meters): a shallow bowl with a slow wave."""
    x = (u - 0.5) * 2
    return 0.05 * x * x * (0.3 + v) + 0.022 * np.sin(u * 7.0 + 1.0) * v + 0.014 * np.sin(v * 5.0 + u * 2.0)


# --------------------------------------------------------------------------- painters

def p_fan(c):
    U, V = c.U, c.V
    dx, dy = U - FAN_BASE[0], V - FAN_BASE[1]
    r = np.hypot(dx, dy)
    th = np.arctan2(dy, dx)
    rm = fan_rmax(th)
    rag = 0.03 * gnoise(th * 9, 0.4, 3) + 0.012 * gnoise(th * 40, 0.9, 4)
    inside = sstep(rm * (1 + rag) + 0.004, rm * (1 + rag) - 0.004, r)
    # anastomosing mesh: cell edges of a jittered lattice, about 3.3 mm cells, slightly stretched along the branches
    s = FAN_SIZE / 0.0030
    wx = fbm(U * 6, V * 6, 2, 5) * 0.012
    wy = fbm(U * 6, V * 6, 2, 6) * 0.012
    f1, f2, sid = worley((U + wx) * s, (V + wy) * s * 0.72, 7, jitter=0.85)
    edge = f2 - f1
    wid = 0.26 + 0.05 * fbm(U * 20, V * 20, 2, 8)
    net = sstep(wid + 0.06, wid - 0.06, edge)
    # lesions and torn bits
    hole = sstep(0.42, 0.5, fbm(U * 5, V * 5, 3, 9) + 0.25 * sstep(0.8, 1.0, r / rm))
    net = net * (1 - hole)
    col = ramp(r / np.maximum(rm, 1e-3) + 0.1 * fbm(U * 4, V * 4, 3, 10),
               [(0.0, "#a07cd0"), (0.4, "#b494de"), (0.8, "#c6aee8"), (1.0, "#dfd0f0")])
    col = col * (0.88 + 0.2 * fbm(U * 30, V * 30, 2, 11)[..., None])
    foul = sstep(0.25, 0.5, fbm(U * 3.5 + 4, V * 3.5, 3, 12)) * sstep(0.2, 0.6, r / rm)
    col = mix(col, hexc("#a8a084"), foul * 0.3)
    cv = Canvas(c, "#8b76b8")
    cv.col[...] = col
    cv.a[...] = net * inside
    cv.hgt[...] = 0.0006 * net
    S = FAN_SIZE
    for pts, w0, w1, level in sorted(FAN_VEINS, key=lambda v: -v[3]):
        shade = ["#7448b4", "#8a62c6", "#a686d8", "#b494de", "#b89ae0"][level]
        cv.line(pts * S, np.linspace(w0, w1, len(pts)) * (0.5 if level > 1 else 0.7), shade, 0.0016 * (1 - 0.15 * level), shade=0.25)
    cv.a[...] = cv.a * np.maximum(inside, 0.0)
    return cv.out(0.55)


def p_fan_stem(c):
    n = fbm(c.U * 4, c.V * 10, 3, 14, px=4)
    col = mix(hexc("#7a52b8"), hexc("#9a7ad0"), sstep(-0.3, 0.5, n))
    return {"color": col, "alpha": 1.0, "height": 0.0005 * n, "rough": 0.6}


def p_whip(base, polyp, tip, seed, rows=7, n_v=26):
    def paint(c):
        U, V = c.U, c.V
        n = fbm(U * 4, V * 12, 3, seed, px=4, py=12)
        col = mix(hexc(base), hexc(tip), sstep(-0.2, 0.6, n) * 0.5)
        # polyps in staggered rows: a raised calyx with a pale fuzzy tuft
        cu = U * rows
        cvv = V * n_v + 0.5 * np.floor(cu)
        fu, fv = cu - np.floor(cu) - 0.5, cvv - np.floor(cvv) - 0.5
        j = hash01(np.floor(cu), np.floor(cvv), seed)
        d = np.hypot(fu * 1.0, fv * 1.3) + 0.08 * (j - 0.5)
        cal = sstep(0.42, 0.2, d)
        tuft = sstep(0.24, 0.08, d)
        col = mix(col, hexc(base) * 0.75, sstep(0.5, 0.36, d) * (1 - cal) * 0.6)
        col = mix(col, hexc(polyp), tuft * (0.55 + 0.45 * j))
        h = 0.0012 * cal + 0.001 * tuft + 0.0002 * n
        return {"color": col, "alpha": 1.0, "height": h, "rough": 0.7}
    return paint


def p_plume(c):
    cv = Canvas(c, "#8f7fa8")
    w, h = c.region.size
    cv.line([(w / 2, 0), (w / 2, h)], [w * 0.05, w * 0.022], "#5f4a86", 0.0012)
    n = 44
    rng = np.random.RandomState(4)
    for i in range(n):
        y = h * (0.02 + 0.95 * i / n)
        sx = 1 if i % 2 else -1
        ln = w * 0.47 * (0.75 + 0.25 * rng.rand()) * min(1.0, 0.4 + 2.0 * (1 - i / n))
        a = math.pi / 2 - sx * rng.uniform(0.75, 0.95)
        x1, y1 = w / 2 + ln * math.cos(a), y + ln * math.sin(a)
        xm, ym = w / 2 + 0.55 * ln * math.cos(a - sx * 0.12), y + 0.55 * ln * math.sin(a - sx * 0.12)
        cv.line([(w / 2, y), (xm, ym), (x1, y1)], [w * 0.035, w * 0.03, w * 0.02], ["#8f7fb0", "#9d8cbc", "#a79ac4", "#8a7a9e"][i % 4], 0.0009)
    f = fbm(c.U * 30, c.V * 120, 2, 5)
    cv.col[...] = cv.col * (0.85 + 0.3 * f[..., None])
    return cv.out(0.7)


def p_barrel_out(c):
    U, V = c.U, c.V
    n = fbm(U * 8, V * 3, 5, 21, px=8)
    big = fbm(U * 14, V * 2.2, 3, 23, px=14)
    # knobbly rind: irregular lumps drawn out along the wall, and a fine open pore texture
    lump = fbm(U * 44 + 1.5 * big, V * 9, 3, 24, px=44)
    crev = sstep(0.05, -0.35, lump)
    f1, f2, sid = worley(U * 330, V * 140, 22, px=330)
    pore = sstep(0.4, 0.15, f1)
    grit = fbm(U * 200, V * 80, 2, 27, px=200)
    col = ramp(0.5 + 0.5 * n + 0.2 * big + 0.25 * lump, [(0.0, "#5a2e28"), (0.3, "#84483a"), (0.6, "#a8644e"), (0.85, "#c08468"), (1.0, "#d2a288")])
    col = mix(col, hexc("#3a201e"), crev * 0.55)
    col = col * (0.86 + 0.2 * grit[..., None])
    col = mix(col, hexc("#4a2a26"), pore * 0.3)
    # paler growing lip, silt in the hollows near the base
    col = mix(col, hexc("#d8b8a6"), sstep(0.93, 1.0, V) * 0.6)
    col = mix(col, hexc("#8f8368"), sstep(0.2, 0.0, V) * 0.5 * sstep(0.3, 0.7, n + 0.5))
    h = 0.010 * lump - 0.002 * pore + 0.004 * big + 0.0015 * grit
    return {"color": col, "alpha": 1.0, "height": h, "rough": 0.92, "ao": 1 - 0.45 * crev - 0.1 * pore}


def p_barrel_in(c):
    U, V = c.U, c.V
    n = fbm(U * 6, V * 3, 4, 25, px=6)
    f1, _, _ = worley(U * 90, V * 30, 26, px=90)
    pit = sstep(0.3, 0.1, f1)
    col = ramp(V + 0.2 * n, [(0.0, "#2a1614"), (0.35, "#5e3a34"), (0.75, "#9a6c60"), (1.0, "#d2b0a2")])
    col = mix(col, hexc("#3a211e"), pit * 0.6)
    return {"color": col, "alpha": 1.0, "height": -0.004 * pit, "rough": 0.9, "ao": mix(0.35, 1.0, sstep(0.0, 0.9, V))}


def p_tube_yellow(c):
    U, V = c.U, c.V           # V: 0 base .. 0.86 outer lip .. 1 down inside
    n = fbm(U * 5, V * 6, 4, 31, px=5)
    f1, f2, sid = worley(U * 16, V * 22, 32, px=16)
    con = sstep(0.5, 0.1, f1)           # conules: small pointed bumps
    col = ramp(0.45 + 0.5 * n + 0.2 * con, [(0.0, "#a8780c"), (0.4, "#d9a416"), (0.75, "#f0c62c"), (1.0, "#fbe26a")])
    col = mix(col, hexc("#8a6a22"), sstep(0.12, 0.0, V) * 0.6)
    inside = sstep(0.875, 0.9, V)
    col = mix(col, ramp((V - 0.88) / 0.12, [(0.0, "#c9960f"), (0.4, "#6e4d08"), (1.0, "#2a1c04")]), inside)
    h = 0.003 * con * (1 - inside) + 0.001 * n
    return {"color": col, "alpha": 1.0, "height": h, "rough": 0.8, "ao": 1 - 0.6 * inside * sstep(0.9, 1.0, V)}


def p_vase(c):
    U, V = c.U, c.V           # V: 0 base .. 0.82 lip .. 1 inside
    w = fbm(U * 4, V * 2.5, 3, 41, px=4)
    conv = 0.5 + 0.5 * np.cos(U * TAU * 9 + 4.5 * w + 2.0 * np.sin(V * 7))
    ridge = sstep(0.35, 0.9, conv)
    n = fbm(U * 10, V * 8, 3, 42, px=10)
    col = ramp(ridge * 0.55 + 0.3 * n + 0.25, [(0.0, "#3e349e"), (0.3, "#5a56c4"), (0.6, "#7a74d8"), (0.85, "#a98ade"), (1.0, "#d4a4e0")])
    col = mix(col, hexc("#6fb7e8"), sstep(0.3, 0.7, fbm(U * 3 + 5, V * 3, 2, 43, px=3)) * 0.4)
    col = mix(col, hexc("#e9a6d6"), sstep(0.5, 0.9, V / 0.82) * sstep(0.86, 0.8, V) * 0.4)
    inside = sstep(0.82, 0.86, V)
    col = mix(col, ramp((V - 0.84) / 0.16, [(0.0, "#b9a4e2"), (0.5, "#6a58b8"), (1.0, "#2a2060")]), inside)
    f1 = worley(U * 60, V * 40, 44, px=60)[0]
    h = 0.006 * ridge * (1 - inside) + 0.0008 * (0.5 - f1)
    return {"color": col, "alpha": 1.0, "height": h, "rough": 0.65, "ao": 1 - 0.35 * (1 - ridge) * (1 - inside)}


def p_rope(c):
    U, V = c.U, c.V
    n = fbm(U * 4, V * 8, 4, 51, px=4, py=8)
    f1, f2, sid = worley(U * 6, V * 12, 52, px=6, py=12)
    osc = sstep(0.16, 0.09, f1) * (sid > 0.72)
    rim = sstep(0.26, 0.17, f1) * (sid > 0.72) * (1 - osc)
    col = ramp(0.5 + 0.6 * n, [(0.0, "#6a0f14"), (0.4, "#a81c1c"), (0.75, "#cf3324"), (1.0, "#e8603c")])
    col = mix(col, hexc("#e2745a"), rim * 0.6)
    col = mix(col, hexc("#2a0606"), osc)
    fine = worley(U * 40, V * 80, 53, px=40, py=80)[0]
    h = 0.002 * rim - 0.004 * osc + 0.0006 * (0.5 - fine) + 0.002 * n
    return {"color": col, "alpha": 1.0, "height": h, "rough": 0.75, "ao": 1 - 0.6 * osc}


def p_encrust(c):
    U, V = c.U, c.V
    n = fbm(U * 5, V * 5, 4, 61)
    f1, f2, sid = worley(U * 9, V * 9, 62)
    osc = sstep(0.11, 0.06, f1) * (sid > 0.55)
    rim = sstep(0.24, 0.12, f1) * (sid > 0.55) * (1 - osc)
    chan = sstep(0.08, 0.0, f2 - f1) * 0.5
    col = ramp(0.5 + 0.6 * n, [(0.0, "#b8480c"), (0.4, "#e06a12"), (0.75, "#f58a22"), (1.0, "#fdb04a")])
    col = mix(col, hexc("#fbbf6a"), rim * 0.5)
    col = mix(col, hexc("#a8400a"), chan)
    col = mix(col, hexc("#2c1002"), osc)
    fine = worley(U * 70, V * 70, 63)[0]
    h = 0.004 * rim - 0.005 * osc - 0.0015 * chan + 0.0006 * (0.5 - fine)
    return {"color": col, "alpha": 1.0, "height": h, "rough": 0.8, "ao": 1 - 0.6 * osc - 0.2 * chan}


def p_tunicate(c):
    U, V = c.U, c.V            # V: base 0 .. siphon rim 1
    n = fbm(U * 4, V * 4, 3, 71, px=4)
    col = ramp(V + 0.15 * n, [(0.0, "#4a3aa8"), (0.5, "#5a66d8"), (0.85, "#7a8cf0"), (1.0, "#c8d4ff")])
    alpha = 0.28 + 0.1 * n
    # branchial basket: a fine grid seen through the wall
    grid = np.maximum(sstep(0.75, 0.95, np.cos(U * TAU * 12)), sstep(0.75, 0.95, np.cos(V * TAU * 9))) * sstep(0.15, 0.3, V) * sstep(0.85, 0.7, V)
    alpha = alpha + 0.2 * grid
    col = mix(col, hexc("#b8c4ff"), grid * 0.5)
    ring = sstep(0.9, 0.95, V)
    col = mix(col, hexc("#f2f5ff"), ring)
    alpha = np.maximum(alpha, ring * 0.95)
    endo = sstep(0.04, 0.015, np.abs(U - 0.5)) * sstep(0.1, 0.2, V) * sstep(0.9, 0.8, V)
    col = mix(col, hexc("#ffe9a8"), endo * 0.8)
    alpha = np.maximum(alpha, endo * 0.8)
    return {"color": col, "alpha": alpha, "height": 0.0003 * grid, "rough": 0.2}


def p_anemone_tent(c):
    U, V = c.U, c.V
    n = fbm(U * 3, V * 10, 3, 81, px=3)
    col = ramp(V + 0.06 * n, [(0.0, "#b9a27c"), (0.25, "#d8c8a0"), (0.6, "#e9dcc0"), (0.82, "#f0c8d8"), (0.92, "#e8589c"), (1.0, "#c22a7c")])
    stripe = 0.5 + 0.5 * np.cos(U * TAU * 5)
    col = col * (0.93 + 0.1 * stripe[..., None] * (1 - V[..., None]))
    return {"color": col, "alpha": 1.0, "height": 0.0003 * stripe, "rough": 0.3}


def p_anemone_col(c):
    U, V = c.U, c.V
    n = fbm(U * 6, V * 3, 4, 83, px=6)
    f1, _, sid = worley(U * 22, V * 7, 84, px=22)
    wart = sstep(0.3, 0.12, f1)
    col = ramp(V * 0.6 + 0.5 * n + 0.2, [(0.0, "#8a2c18"), (0.4, "#c2502a"), (0.8, "#e08a52"), (1.0, "#f0c49a")])
    col = mix(col, hexc("#f4d9b8"), wart * 0.5)
    groove = 0.5 + 0.5 * np.cos(U * TAU * 24)
    return {"color": col, "alpha": 1.0, "height": 0.001 * wart + 0.0008 * groove, "rough": 0.35}


def p_anemone_disc(c):
    x, y = c.U * 2 - 1, c.V * 2 - 1
    r = np.hypot(x, y)
    th = np.arctan2(y, x)
    rad = 0.5 + 0.5 * np.cos(th * 24)
    col = ramp(r + 0.05 * rad, [(0.0, "#f0b8a8"), (0.12, "#c96a5a"), (0.3, "#d9c09a"), (1.0, "#b9a27c")])
    col = col * (0.9 + 0.12 * rad[..., None])
    mouth = sstep(0.07, 0.03, np.hypot(x * 0.6, y))
    col = mix(col, hexc("#6a2a2a"), mouth)
    return {"color": col, "alpha": 1.0, "height": 0.0006 * rad - 0.002 * mouth, "rough": 0.3}


def p_xmas(c):
    U, V = c.U, c.V            # U along the spiral, V from the axis (0) to the radiole tips (1)
    k = 15
    cu = U * k
    f = np.abs(cu - np.floor(cu) - 0.5)
    w = 0.42 - 0.26 * V ** 1.2
    pinn = 0.5 + 0.5 * np.cos(V * TAU * 26 + np.floor(cu) * 1.7)
    a = sstep(w + 0.05, w - 0.05, f - 0.09 * pinn * sstep(0.15, 0.4, V))
    a = a * sstep(1.0, 0.96 - 0.05 * hash01(np.floor(cu), 0, 91), V)
    col = ramp(V + 0.08 * np.sin(np.floor(cu) * 2.3), [(0.0, "#c2460c"), (0.3, "#f07a14"), (0.5, "#fff0d0"), (0.62, "#f6a21c"), (0.85, "#ffd23c"), (1.0, "#fff6c0")])
    col = col * (0.82 + 0.25 * (1 - 2 * f[..., None]))
    return {"color": col, "alpha": a, "height": 0.0004 * (1 - 2 * f), "rough": 0.45}


def p_xmas_tube(c):
    U, V = c.U, c.V
    n = fbm(U * 5, V * 5, 3, 93, px=5)
    col = ramp(V + 0.2 * n, [(0.0, "#b8ac98"), (0.6, "#e6dcc8"), (0.8, "#f08a3c"), (1.0, "#c2460c")])
    return {"color": col, "alpha": 1.0, "height": 0.0006 * n, "rough": 0.7}


def p_duster(c):
    U, V = c.U, c.V            # U around, V from the tube (0) out to the tips (1)
    k = 14
    cu = U * k
    f = np.abs(cu - np.floor(cu) - 0.5)
    shaft = sstep(0.09, 0.04, f)
    pinn = sstep(0.25, 0.75, 0.5 + 0.5 * np.cos(V * TAU * 42 + f * 9.0))
    reach = 0.44 - 0.14 * V
    feather = sstep(reach + 0.04, reach - 0.04, f) * (0.35 + 0.65 * pinn) * sstep(0.04, 0.12, V)
    a = np.maximum(shaft, feather) * sstep(1.0, 0.95 - 0.06 * hash01(np.floor(cu), 1, 95), V)
    band = V * 5.2 + 0.25 * np.sin(np.floor(cu) * 0.9)
    col = ramp(np.mod(band, 1.0), [(0.0, "#6e2a22"), (0.3, "#a8563c"), (0.5, "#f2e6d2"), (0.7, "#c98a5c"), (1.0, "#6e2a22")])
    col = mix(col, hexc("#5a2a2a"), shaft * 0.3)
    return {"color": col, "alpha": a, "height": 0.0005 * shaft, "rough": 0.5}


def p_duster_tube(c):
    U, V = c.U, c.V
    n = fbm(U * 5, V * 14, 4, 97, px=5)
    ringz = 0.5 + 0.5 * np.cos(V * TAU * 18 + 2 * n)
    col = ramp(0.5 + 0.6 * n, [(0.0, "#6a5f4c"), (0.5, "#9a8c70"), (1.0, "#c9bca0")])
    col = col * (0.9 + 0.12 * ringz[..., None])
    return {"color": col, "alpha": 1.0, "height": 0.0008 * ringz + 0.001 * n, "rough": 0.9}


def p_rock(c):
    U, V = c.U, c.V
    n = fbm(U * 5, V * 5, 5, 99)
    f1 = worley(U * 14, V * 14, 98)[0]
    col = ramp(0.5 + 0.7 * n, [(0.0, "#5e5646"), (0.5, "#8f8468"), (1.0, "#b8ad8c")])
    col = mix(col, hexc("#6e7a4a"), sstep(0.1, 0.5, fbm(U * 3 + 3, V * 3, 3, 96)) * 0.4)
    return {"color": col, "alpha": 1.0, "height": 0.003 * n - 0.002 * sstep(0.3, 0.1, f1), "rough": 0.95}


def define(atl):
    A = atl["soft"]
    A.add("fan", 720, 720, p_fan, size=(FAN_SIZE, FAN_SIZE), ss=2)
    A.add("fan_stem", 32, 96, p_fan_stem, size=(0.04, 0.1), wrap_u=True)
    A.add("whip_orange", 72, 280, p_whip("#d9601c", "#fff2dc", "#f29a3c", 101), size=(0.02, 0.10), wrap_u=True, wrap_v=True)
    A.add("whip_purple", 72, 280, p_whip("#6a3a8a", "#f1e2c8", "#9a62b0", 103, rows=8, n_v=22), size=(0.035, 0.12), wrap_u=True, wrap_v=True)
    A.add("plume", 150, 520, p_plume, size=(0.085, 0.30), ss=2)
    A.add("barrel_out", 640, 330, p_barrel_out, size=(2.0, 0.85), wrap_u=True)
    A.add("barrel_in", 256, 128, p_barrel_in, size=(1.3, 0.55), wrap_u=True)
    A.add("tube_yellow", 220, 300, p_tube_yellow, size=(0.22, 0.40), wrap_u=True)
    A.add("vase", 380, 260, p_vase, size=(0.6, 0.42), wrap_u=True)
    A.add("rope", 120, 240, p_rope, size=(0.10, 0.20), wrap_u=True, wrap_v=True)
    A.add("encrust", 300, 300, p_encrust, size=(0.44, 0.44))
    A.add("tunicate", 100, 100, p_tunicate, size=(0.05, 0.035), wrap_u=True)
    A.add("anem_tent", 48, 230, p_anemone_tent, size=(0.02, 0.11), wrap_u=True)
    A.add("anem_col", 240, 90, p_anemone_col, size=(0.3, 0.1), wrap_u=True)
    A.add("anem_disc", 128, 128, p_anemone_disc, size=(0.12, 0.12))
    A.add("xmas", 240, 110, p_xmas, size=(0.04, 0.015), ss=2)
    A.add("xmas_tube", 48, 64, p_xmas_tube, size=(0.03, 0.03), wrap_u=True)
    A.add("duster", 300, 230, p_duster, size=(0.07, 0.055), ss=2)
    A.add("duster_tube", 64, 128, p_duster_tube, size=(0.05, 0.1), wrap_u=True)
    A.add("rock", 128, 128, p_rock, size=(0.2, 0.2))
    R = lambda n: A[n]

    def tube_rep(pts, rad, sides, region, rep_len, col=None, caps=(False, True), squash=1.0):
        """Tube whose texture repeats every rep_len meters: cut into pieces so UVs stay inside the region."""
        pts = np.asarray(pts, dtype=np.float64)
        n = len(pts)
        rad = np.broadcast_to(np.asarray(rad, dtype=np.float64), (n,))
        s, total = core.arclen(pts)
        d = s * total
        per = max(2, int(math.ceil((n - 1) / max(1.0, total / rep_len))))
        out = []
        i = 0
        while i < n - 1:
            j = min(n - 1, i + per)
            sl = slice(i, j + 1)
            tv = (d[sl] - d[i]) / rep_len
            tv = tv / max(tv[-1], 1.0) if tv[-1] > 1.0 else tv
            cc = None if col is None else (col[sl] if np.ndim(col) == 2 else col)
            out.append(tube(pts[sl], rad[sl], sides, region, col=cc, caps=(caps[0] and i == 0, caps[1] and j == n - 1), tv=tv, squash=squash))
            i = j
        p = merge(out)
        p.calc_normals()
        return p

    def holdfast(rad, region=None, h=0.02, n=8):
        region = region or R("rock")

        def dsp(TH, PH):
            return 1.0 + 0.18 * np.cos(TH * 3 + 1.0) + 0.1 * np.cos(TH * 5)

        p = ellipsoid((0, 0, 0), (rad, rad * 0.9, h), max(n, 10), 3, region, disp=dsp, v0=0.5, v1=1.0, col=C(0, 0, 0, 1))
        return p

    # ------------------------------------------------------------------ sea fan

    def sea_fan_purple():
        S = FAN_SIZE
        nu, nv = 16, 14
        u = np.linspace(0, 1, nu + 1)
        v = np.linspace(0, 1, nv + 1)
        Uu, Vv = np.meshgrid(u, v, indexing="ij")
        z0 = 0.035

        def pos(Uu, Vv):
            return np.stack([(Uu - 0.5) * S, fan_y(Uu, Vv), np.maximum(z0 + (Vv - FAN_BASE[1]) * S, 0.0)], -1)

        def sway(Vv):
            return np.clip((Vv - FAN_BASE[1]) / (1 - FAN_BASE[1]), 0, 1) ** 1.4

        dx, dy = Uu - FAN_BASE[0], Vv - FAN_BASE[1]
        inside = np.hypot(dx, dy) < fan_rmax(np.arctan2(dy, dx)) * 1.05
        keep = inside[:-1, :-1] | inside[1:, :-1] | inside[1:, 1:] | inside[:-1, 1:]
        sheet = surf(pos(Uu, Vv), R("fan"), tu=u, tv=v, col=C(sway(Vv), 0.0, 0.0, 1.0), keep=keep)
        parts = [sheet]
        for pts, w0, w1, level in FAN_VEINS:
            if level > 1 or len(pts) < 3:
                continue
            P3 = pos(pts[:, 0], pts[:, 1])
            rad = np.linspace(w0, w1, len(pts)) * 0.36
            parts.append(tube(P3, rad, 4, R("fan_stem"), col=C(sway(pts[:, 1]), 0, 0, 1), caps=(False, True)))
        base = pos(np.array([FAN_BASE[0]]), np.array([FAN_BASE[1]]))[0]
        stalk = np.stack([np.array([base[0], base[1] * 0.3, 0.0]), base * np.array([1, 0.7, 0.55]), base])
        parts.append(tube(stalk, [0.011, 0.008, 0.0065], 5, R("fan_stem"), col=C(0, 0, 0, 1), caps=(False, False)))
        parts.append(holdfast(0.035, R("fan_stem"), 0.008, 12).xf(t=(base[0], base[1] * 0.3, 0.0)))
        p = merge(parts)
        return Item("sea_fan_purple", p, CUT, "D", "fan 62 cm wide, 53 cm tall",
                    "Gorgonia. Alpha lattice on a curved sheet, with the main ribs as tubes. Faces +Z and -Z (flat side to the current).",
                    "cutout", "base")

    # ------------------------------------------------------------------ whips and plume

    def branch_path(p0, d, L, n, rng, wav=0.06, up=0.35):
        t = np.linspace(0, 1, n)
        d = core._unit(np.asarray(d, dtype=float))
        side = core._unit(np.cross(d, rng.normal(size=3)))
        s2 = np.cross(d, side)
        ph = rng.uniform(0, 6, 2)
        pts = p0[None] + d[None] * (L * t[:, None]) + side[None] * (wav * L * np.sin(t[:, None] * 3.0 + ph[0]) * t[:, None]) \
            + s2[None] * (wav * L * np.sin(t[:, None] * 2.3 + ph[1]) * t[:, None])
        pts[:, 2] += up * L * t ** 2 * (1 - abs(d[2]))
        return pts

    def sea_whip_a():
        rng = np.random.RandomState(2)
        parts = [holdfast(0.03)]
        H = 0.58
        for i in range(8):
            az = i * TAU / 8 + rng.uniform(-0.3, 0.3)
            tilt = rng.uniform(0.12, 0.5)
            d = (math.cos(az) * math.sin(tilt), math.sin(az) * math.sin(tilt), math.cos(tilt))
            L = rng.uniform(0.34, 0.6)
            p0 = np.array([0.012 * math.cos(az), 0.012 * math.sin(az), 0.01])
            pts = branch_path(p0, d, L, 11, rng, wav=0.05, up=0.3)
            t = np.linspace(0, 1, 11)
            rad = 0.0042 * (1 - 0.45 * t)
            sw = np.clip(pts[:, 2] / H, 0, 1) ** 1.5
            parts.append(tube_rep(pts, rad, 5, R("whip_orange"), 0.10, col=C(sw, 0.4 + 0.6 * t, 0, 1)))
            if i % 3 == 0:
                j = 4
                d2 = core._unit(pts[j + 1] - pts[j] + rng.normal(size=3) * 0.5 + np.array([0, 0, 0.3]))
                q = branch_path(pts[j], d2, L * 0.5, 7, rng, wav=0.05)
                t2 = np.linspace(0, 1, 7)
                parts.append(tube_rep(q, 0.0036 * (1 - 0.45 * t2), 5, R("whip_orange"), 0.10, col=C(np.clip(q[:, 2] / H, 0, 1) ** 1.5, 0.5 + 0.5 * t2, 0, 1)))
        p = merge(parts)
        return Item("sea_whip_a", p, SOLID, "D", "56 cm tall whips, 8 mm thick",
                    "Leptogorgia, orange. Long sparse whips. White polyps are in the color and normal maps. G rises to 1 at the tips.",
                    "opaque", "base")

    def sea_whip_b():
        rng = np.random.RandomState(12)
        parts = [holdfast(0.035)]
        H = 0.42

        def grow(p0, d, L, rad, depth):
            n = 5
            pts = branch_path(p0, d, L, n, rng, wav=0.04, up=0.45)
            t = np.linspace(0, 1, n)
            rr = rad * (1 - 0.18 * t)
            sw = np.clip(pts[:, 2] / H, 0, 1) ** 1.5
            last = depth >= 4
            parts.append(tube_rep(pts, rr, 5, R("whip_purple"), 0.12, col=C(sw, 0.3 + 0.2 * depth + (0.1 if last else 0) * t, 0, 1), caps=(False, last)))
            if not last:
                dd = core._unit(pts[-1] - pts[-2])
                side = core._unit(np.cross(dd, rng.normal(size=3)))
                for sgn in (-1, 1):
                    if depth < 2 or rng.rand() < 0.8:
                        nd = core._unit(dd + side * sgn * rng.uniform(0.45, 0.8) + np.array([0, 0, 0.35]))
                        grow(pts[-1], nd, L * rng.uniform(0.72, 0.92), rr[-1] * 0.9, depth + 1)

        grow(np.array([0, 0, 0.008]), (0.05, 0.02, 1.0), 0.10, 0.0085, 0)
        p = merge(parts)
        return Item("sea_whip_b", p, SOLID, "D", "38 cm tall candelabra, 1.7 cm thick at the base",
                    "Purple sea rod, forked four times. Polyps in the maps.", "opaque", "base")

    def sea_plume():
        rng = np.random.RandomState(5)
        parts = [holdfast(0.035, R("fan_stem"), 0.015)]
        H = 0.72
        for i in range(7):
            az = i * TAU / 7 + rng.uniform(-0.3, 0.3)
            tilt = rng.uniform(0.1, 0.42)
            d = (math.cos(az) * math.sin(tilt), math.sin(az) * math.sin(tilt), math.cos(tilt))
            L = rng.uniform(0.45, 0.72)
            p0 = np.array([0.012 * math.cos(az), 0.012 * math.sin(az), 0.008])
            n = 9
            pts = branch_path(p0, d, L, n, rng, wav=0.05, up=0.2)
            # the top arcs over
            t = np.linspace(0, 1, n)
            pts[:, 2] -= 0.12 * L * t ** 3
            pts[:, 0] += 0.10 * L * t ** 3 * math.cos(az)
            pts[:, 1] += 0.10 * L * t ** 3 * math.sin(az)
            sw = np.clip(pts[:, 2] / H, 0, 1) ** 1.4
            parts.append(tube(pts, 0.005 * (1 - 0.75 * t), 4, R("fan_stem"), col=C(sw, 0.2, 0, 1), caps=(False, True)))
            # feather cards start a little above the base; the region holds 30 cm of plume, so cut the ribbon in pieces
            i0 = 1
            reps = max(1, int(round(L * (1 - i0 / (n - 1)) / 0.30)))
            idx = np.linspace(i0, n - 1, reps + 1).round().astype(int)
            for k in range(2):
                nrm = (math.cos(az + 0.5 + k * 1.57), math.sin(az + 0.5 + k * 1.57), 0.2)
                for a, b in zip(idx[:-1], idx[1:]):
                    if b - a < 1:
                        continue
                    sl = slice(a, b + 1)
                    wd = 0.085 * (0.6 + 0.4 * np.sin(np.clip(t[sl] * 1.15, 0, 1) * math.pi) ** 0.5)
                    parts.append(ribbon(pts[sl], wd, nrm, R("plume"), col=C(np.clip(sw[sl] * 1.15, 0, 1), 0.6 + 0.4 * t[sl], 0, 1),
                                        edge_col=C(np.clip(sw[sl] * 1.3, 0, 1), 1.0, 0, 1), across=2, tv=np.linspace(0, 1, b - a + 1)))
        p = merge(parts)
        return Item("sea_plume", p, CUT, "D", "63 cm tall, 7 plumes",
                    "Sea plume. Tube stems with crossed alpha cards for the feathery branchlets.", "cutout", "base")

    # ------------------------------------------------------------------ sponges

    def sponge_barrel():
        nth = 64
        ro = np.array([0.15, 0.20, 0.27, 0.32, 0.35, 0.355, 0.34, 0.31, 0.285, 0.265])
        zo = np.array([0.0, 0.04, 0.14, 0.27, 0.42, 0.55, 0.66, 0.74, 0.785, 0.80])

        def rmod(TH, T):
            wig = 0.9 * fbm(TH * 3 / TAU * 3, T * 3, 2, 3, px=9)
            ridge = np.abs(np.sin(TH * 9.5 + 3.4 * wig + 1.5 * T)) ** 0.6
            knob = fbm(TH * 26 / TAU, T * 9, 2, 4, px=26)
            fin = 0.5 + 0.5 * np.sin(T * 38 + 5.0 * wig + TH * 3)          # the ridges break into knobs up the wall
            return 1.0 + (0.2 * (ridge - 0.55) * (0.55 + 0.45 * fin) + 0.07 * knob) * sstep(0.0, 0.15, T) * (1 - 0.5 * sstep(0.9, 1.0, T))

        def zmod(TH, T):
            return 0.035 * fbm(TH * 7 / TAU, 0.5 + 0 * T, 2, 6, px=7) * sstep(0.7, 1.0, T)

        ro, zo = core.spline(np.stack([ro, zo], 1), 17).T
        outer = lathe(ro, zo, nth, R("barrel_out"), rmod=rmod, zmod=zmod, col=C(0, 0, 0, 1))
        ri = np.array([0.265, 0.232, 0.215, 0.20, 0.17, 0.10, 0.0])
        zi = np.array([0.80, 0.79, 0.72, 0.58, 0.42, 0.33, 0.30])

        def rmod_i(TH, T):
            lip = rmod(TH, np.ones_like(T))
            return 1.0 + (lip - 1.0) * sstep(0.12, 0.0, T) + 0.05 * fbm(TH * 12 / TAU, T * 4, 2, 7, px=12) * sstep(0.02, 0.2, T)

        def zmod_i(TH, T):
            return 0.035 * fbm(TH * 7 / TAU, 0.5 + 0 * T, 2, 6, px=7) * sstep(0.3, 0.0, T)

        inner = lathe(ri, zi, nth, R("barrel_in"), rmod=rmod_i, zmod=zmod_i, col=C(0, 0, 0, 1), tv=[1.0, 0.92, 0.75, 0.55, 0.3, 0.1, 0.0])
        p = merge([outer, inner])
        p.calc_normals()
        return Item("sponge_barrel", p, SOLID, "D", "80 cm tall, 70 cm across, hollow to 30 cm above the base",
                    "Giant barrel sponge: ribbed wall, thin lip, open cavity. Rigid (R = 0).", "opaque", "base")

    def bend(part, d, amount, H):
        """Lean a part: shift along d by amount * (z / H)^2."""
        p = part.copy()
        k = np.clip(p.v[:, 2] / H, 0, 1.2) ** 2 * amount
        p.v[:, 0] += d[0] * k
        p.v[:, 1] += d[1] * k
        p.calc_normals()
        return p

    def sponge_tube_yellow():
        rng = np.random.RandomState(8)
        parts = []
        specs = [(0.0, 0.0, 0.38, 0.036), (0.07, 0.02, 0.30, 0.033), (-0.06, 0.04, 0.26, 0.03), (0.02, -0.07, 0.33, 0.034),
                 (-0.05, -0.05, 0.18, 0.027), (0.09, -0.05, 0.21, 0.028)]
        for i, (x, y, H, r) in enumerate(specs):
            prof_r = r * np.array([0.72, 0.9, 1.0, 1.0, 0.95, 0.9, 0.74, 0.68, 0.6, 0.0])
            prof_z = H * np.array([0.0, 0.12, 0.35, 0.65, 0.9, 1.0, 1.0, 0.85, 0.6, 0.5])
            tv = np.array([0.0, 0.1, 0.3, 0.55, 0.78, 0.86, 0.89, 0.93, 0.97, 1.0])
            sd = i * 7

            def rmod(TH, T, sd=sd):
                return 1.0 + 0.09 * fbm(TH * 5 / TAU + sd, T * 9, 2, sd + 1, px=5) * sstep(0.02, 0.2, T)

            sw = np.clip(prof_z / 0.38, 0, 1) ** 1.5 * 0.5
            t = lathe(prof_r, prof_z, 10, R("tube_yellow"), rmod=rmod, col=C(sw, 0, 0, 1), tv=tv)
            az = math.atan2(y, x) if (x or y) else rng.uniform(0, 6)
            t = bend(t, (math.cos(az), math.sin(az)), 0.05 + 0.04 * rng.rand(), H)
            parts.append(t.xf(t=(x, y, 0)))
        parts.append(ellipsoid((0.01, -0.01, 0.0), (0.105, 0.095, 0.035), 12, 3, R("tube_yellow"), v0=0.5, v1=1.0, col=C(0, 0, 0, 1), rect=(0, 0, 1, 0.3),
                               disp=lambda TH, PH: 1.0 + 0.2 * np.cos(TH * 3 + 1.0) + 0.12 * np.cos(TH * 7)))
        p = merge(parts)
        return Item("sponge_tube_yellow", p, SOLID, "D", "cluster of 6 tubes, tallest 38 cm, 7 cm across each",
                    "Yellow tube sponge. Hollow tubes with dark insides. R reaches 0.5 at the rims.", "opaque", "base")

    def sponge_vase_azure():
        prof_r = np.array([0.022, 0.03, 0.05, 0.078, 0.10, 0.112, 0.108, 0.092, 0.08, 0.06, 0.035, 0.0])
        prof_z = np.array([0.0, 0.02, 0.07, 0.14, 0.21, 0.265, 0.285, 0.28, 0.22, 0.14, 0.08, 0.06])
        tv = np.array([0.0, 0.06, 0.2, 0.4, 0.6, 0.75, 0.82, 0.86, 0.9, 0.94, 0.98, 1.0])

        def rmod(TH, T):
            w = fbm(TH * 4 / TAU, T * 2.5, 3, 41, px=4)
            conv = 0.5 + 0.5 * np.cos(TH * 9 + 4.5 * w + 2.0 * np.sin(T * 7))
            out = sstep(0.03, 0.2, T) * sstep(0.62, 0.5, T)
            return 1.0 + 0.26 * (sstep(0.3, 0.9, conv) - 0.4) * out

        def col(TH, T):
            w = fbm(TH * 4 / TAU, T * 2.5, 3, 41, px=4)
            conv = 0.5 + 0.5 * np.cos(TH * 9 + 4.5 * w + 2.0 * np.sin(T * 7))
            return C(0.0, 0.0, sstep(0.3, 0.9, conv) * sstep(0.6, 0.5, T), 1.0)

        p = lathe(prof_r, prof_z, 48, R("vase"), rmod=rmod, col=col, tv=tv)
        return Item("sponge_vase_azure", p, SOLID, "D", "28 cm tall vase, 26 cm across",
                    "Azure vase sponge with fluted convoluted ridges. B = 1 on the ridges: it fluoresces.", "opaque", "base")

    def sponge_rope_red():
        rng = np.random.RandomState(14)
        parts = [holdfast(0.05, R("rope"), 0.02)]
        H = 0.6
        specs = [(0.3, 0.25, 0.62, 0.017), (2.4, 0.5, 0.48, 0.016), (4.3, 0.75, 0.4, 0.015), (5.5, 0.15, 0.3, 0.014)]
        for i, (az, tilt, L, r) in enumerate(specs):
            d = (math.cos(az) * math.sin(tilt), math.sin(az) * math.sin(tilt), math.cos(tilt))
            n = 13
            pts = branch_path(np.array([0.015 * math.cos(az), 0.015 * math.sin(az), 0.005]), d, L, n, rng, wav=0.09, up=0.25)
            t = np.linspace(0, 1, n)
            rad = r * (0.85 + 0.25 * np.sin(t * 17 + i) * 0.6 + 0.2 * np.sin(t * 7.3 + 2 * i)) * (1 - 0.3 * t ** 3)
            sw = np.clip(pts[:, 2] / H, 0, 1) ** 1.5 * 0.7
            parts.append(tube_rep(pts, rad, 7, R("rope"), 0.20, col=C(sw, 0, 0, 1)))
            if i < 2:
                j = 6
                d2 = core._unit(pts[j + 1] - pts[j] + rng.normal(size=3) * 0.6 + np.array([0, 0, 0.4]))
                q = branch_path(pts[j], d2, L * 0.45, 8, rng, wav=0.08)
                t2 = np.linspace(0, 1, 8)
                parts.append(tube_rep(q, r * 0.85 * (0.9 + 0.2 * np.sin(t2 * 11)) * (1 - 0.3 * t2 ** 3), 7, R("rope"), 0.20,
                                      col=C(np.clip(q[:, 2] / H, 0, 1) ** 1.5 * 0.7, 0, 0, 1)))
        p = merge(parts)
        return Item("sponge_rope_red", p, SOLID, "D", "ropes to 60 cm long, 3.5 cm thick",
                    "Red rope sponge: lumpy branching ropes with dark oscules.", "opaque", "base")

    def sponge_encrusting_orange():
        nth, nr = 36, 10
        th = np.linspace(0, TAU, nth + 1)
        rr = np.linspace(0, 1, nr + 1)
        TH, RR = np.meshgrid(th, rr, indexing="ij")
        rout = 0.19 * (1 + 0.16 * np.cos(TH * 3 + 0.5) + 0.1 * np.cos(TH * 5 + 2.0) + 0.06 * np.cos(TH * 8))
        X = rout * RR * np.cos(TH)
        Y = rout * RR * np.sin(TH) * 0.85
        lump = fbm(X * 14, Y * 14, 3, 5)
        Z = 0.055 * (1 - RR ** 2.6) * (1.0 + 0.5 * lump) + 0.004 * (1 - RR)
        # oscule chimneys
        for (ox, oy, hh) in ((0.03, 0.02, 0.03), (-0.07, 0.05, 0.022), (0.08, -0.06, 0.02), (-0.04, -0.07, 0.025), (0.11, 0.06, 0.015)):
            d = np.hypot(X - ox, Y - oy)
            Z += hh * np.exp(-(d / 0.028) ** 2) * (1 - 0.6 * np.exp(-(d / 0.009) ** 2))
        P = np.stack([X, Y, np.maximum(Z, 0.0)], -1)
        p = surf(P, R("encrust"), tu=0.5 + X / 0.44, tv=0.5 + Y / 0.44, col=C(0, 0, 0, 1))
        p.orient(center=(0, 0, -1))
        return Item("sponge_encrusting_orange", p, SOLID, "D", "mound 40 cm across, 8 cm high",
                    "Orange encrusting sponge with raised oscules. Rigid.", "opaque", "base")

    def tunicate_cluster():
        rng = np.random.RandomState(17)
        parts = []
        for i in range(13):
            a = i * 2.4 + rng.uniform(-0.3, 0.3)
            rad = 0.012 * math.sqrt(i + 0.3)
            x, y = rad * math.cos(a), rad * math.sin(a)
            Hh = rng.uniform(0.022, 0.036) * (1.0 - 0.012 * i)
            w = Hh * rng.uniform(0.28, 0.34)
            pr = w * np.array([0.25, 0.5, 0.95, 1.0, 0.8, 0.52, 0.5, 0.6])
            pz = Hh * np.array([0.0, 0.08, 0.3, 0.55, 0.78, 0.9, 0.96, 1.0])
            colp = np.array([C(0, 0, 0, 0.3), C(0.1, 0.1, 0, 0.2), C(0.3, 0.3, 0, 0.15), C(0.5, 0.5, 0.1, 0.15), C(0.7, 0.8, 0.2, 0.2),
                             C(0.85, 0.95, 0.6, 0.6), C(0.95, 1.0, 1.0, 1.0), C(1.0, 1.0, 1.0, 1.0)])
            z = lathe(pr, pz, 8, R("tunicate"), col=colp)
            # atrial siphon: a short side spout
            sa = rng.uniform(0, TAU)
            sd = np.array([math.cos(sa), math.sin(sa), 0.0])
            sp = np.stack([sd * w * 0.75 + np.array([0, 0, Hh * 0.62]), sd * w * 1.25 + np.array([0, 0, Hh * 0.74]), sd * w * 1.45 + np.array([0, 0, Hh * 0.8])])
            sip = tube(sp, [w * 0.42, w * 0.34, w * 0.38], 5, R("tunicate"), col=np.array([C(0.5, 0.5, 0.1, 0.2), C(0.6, 0.8, 0.5, 0.5), C(0.7, 1.0, 1.0, 1.0)]),
                       caps=(False, False), tv=[0.6, 0.9, 1.0])
            zz = merge([z, sip])
            tilt = 0.12 + 0.6 * rad / 0.045
            M = core.rot_axis((-math.sin(a), math.cos(a), 0), tilt)
            parts.append(zz.xf(M, (x, y, 0.001)))
        p = merge(parts)
        return Item("tunicate_cluster", p, GLASS, "D", "13 sea squirts, 2 to 3.5 cm tall, cluster 10 cm across",
                    "Bluebell tunicates: translucent vases with bright siphon rims (B = 1, A = 1 at the rims, A near 0.15 on the walls).",
                    "translucent", "base")

    def anemone_giant():
        rng = np.random.RandomState(23)
        parts = []
        cr = np.array([0.058, 0.05, 0.042, 0.045, 0.056, 0.06])
        cz = np.array([0.0, 0.008, 0.035, 0.065, 0.085, 0.092])
        parts.append(lathe(cr, cz, 18, R("anem_col"), col=C(np.linspace(0, 0.15, 6), 0, 0, 1),
                           rmod=lambda TH, T: 1 + 0.04 * np.cos(TH * 6 + 3 * T)))
        dr = np.array([0.06, 0.04, 0.02, 0.0])
        dz = np.array([0.092, 0.094, 0.091, 0.086])
        disc = lathe(dr, dz, 18, R("anem_disc"), col=C(0.15, 0.1, 0, 1), disc=0.98, tv=[1.0, 0.66, 0.33, 0.0])
        disc.orient(center=(0, 0, 0))
        parts.append(disc)
        rings = [(0.054, 22, 0.125), (0.044, 17, 0.115), (0.033, 13, 0.10), (0.022, 9, 0.085)]
        for ri, (rr, cnt, L0) in enumerate(rings):
            for k in range(cnt):
                a = (k + 0.5 * (ri % 2)) * TAU / cnt + rng.uniform(-0.08, 0.08)
                L = L0 * rng.uniform(0.8, 1.12)
                out = 0.75 - 0.18 * ri + rng.uniform(-0.12, 0.12)       # outward lean in radians
                n = 5
                t = np.linspace(0, 1, n)
                rad_dir = np.array([math.cos(a), math.sin(a), 0.0])
                tang = np.array([-math.sin(a), math.cos(a), 0.0])
                ang = out * (0.55 + 0.75 * t) + 0.25 * np.sin(t * 3 + k)
                step = L / (n - 1)
                pts = [np.array([rr * math.cos(a), rr * math.sin(a), 0.093])]
                swirl = rng.uniform(-0.25, 0.25)
                for j in range(1, n):
                    dd = rad_dir * math.sin(ang[j]) + np.array([0, 0, 1.0]) * math.cos(ang[j]) + tang * swirl * t[j]
                    pts.append(pts[-1] + core._unit(dd) * step)
                pts = np.array(pts)
                rad = np.array([0.0055, 0.0048, 0.0042, 0.0040, 0.0052]) * rng.uniform(0.9, 1.1)
                col = C(t ** 1.2, t, sstep(0.7, 1.0, t), 1.0)
                parts.append(tube(pts, rad, 4, R("anem_tent"), col=col, caps=(False, True)))
        p = merge(parts)
        return Item("anemone_giant", p, SOLID, "D", "crown 30 cm across, 20 cm tall",
                    "Condylactis: 61 tentacles with swollen pink tips. R and G run 0 at the disc to 1 at the tips, B marks the tips.",
                    "opaque", "base")

    def christmas_tree_worms():
        parts = []
        for side, hand in ((-1, 1), (1, -1)):
            cx = side * 0.011
            whorls, per = 5, 12
            ns = whorls * per
            s = np.linspace(0, 1, ns + 1)
            phi = hand * s * whorls * TAU + (0 if side < 0 else 1.2)
            zc = 0.006 + 0.034 * s
            rout = 0.0155 * (1 - s) ** 0.75 + 0.0025
            lean = np.array([side * 0.004, 0.0, 0.0])
            # texture repeats every half whorl
            piece = per // 2
            for a in range(0, ns, piece):
                sl = slice(a, a + piece + 1)
                w = np.array([0.0, 0.55, 1.0])
                Rr = rout[sl][:, None] * w[None, :] + 0.0012
                P = np.stack([cx + lean[0] * s[sl][:, None] * 3 + Rr * np.cos(phi[sl])[:, None],
                              Rr * np.sin(phi[sl])[:, None],
                              zc[sl][:, None] + 0.0045 * w[None, :] ** 1.5 + 0 * Rr], -1)
                col = C(0.35 * w[None, :] + 0 * Rr, w[None, :] ** 0.8 + 0 * Rr, 0.6 * w[None, :] + 0 * Rr, 1.0)
                parts.append(surf(P, R("xmas"), tu=np.linspace(0, 1, piece + 1), tv=w, col=col))
            ax = np.stack([cx + lean[0] * s[::6] * 3, 0 * s[::6], zc[::6]], 1)
            parts.append(tube(ax, 0.0016 * (1 - 0.6 * s[::6]), 4, R("xmas_tube"), col=C(0.05, 0.1, 0, 1), rect=(0, 0.75, 1, 1), caps=(False, True)))
        tube_p = lathe([0.0085, 0.0075, 0.0062, 0.0055, 0.003], [0.0, 0.004, 0.008, 0.0065, 0.004], 8, R("xmas_tube"), col=C(0, 0, 0, 1), rect=(0, 0, 1, 0.7))
        parts.append(tube_p)
        # operculum: a small stalked plug between the crowns
        parts.append(tube(np.array([[0, 0.003, 0.004], [0, 0.006, 0.011], [0, 0.0075, 0.014]]), [0.001, 0.0012, 0.0028], 5, R("xmas_tube"),
                          col=C(0.05, 0.3, 0, 1), rect=(0, 0.7, 1, 1), caps=(False, True)))
        p = merge(parts)
        return Item("christmas_tree_worms", p, CUT, "D", "pair of spiral crowns, 4.5 cm tall, 6 cm across",
                    "One worm: two spiral crowns on a short tube. G = 1 at the radiole tips for the snap retract, origin at the tube mouth.",
                    "cutout", "base")

    def feather_duster_worm():
        parts = []
        tr = np.array([0.0095, 0.0085, 0.008, 0.0078, 0.0085, 0.0062])
        tz = np.array([0.0, 0.02, 0.05, 0.082, 0.09, 0.088])
        tb = lathe(tr, tz, 8, R("duster_tube"), col=C(np.array([0, 0.02, 0.06, 0.1, 0.1, 0.1]), 0, 0, 1))
        parts.append(tb)
        for layer, (r1, z1, rot, sc) in enumerate(((0.05, 0.132, 0.0, 1.0), (0.037, 0.138, 0.4, 0.9))):
            t = np.linspace(0, 1, 6)
            fr = 0.006 + (r1 - 0.006) * t ** 0.8
            fz = 0.086 + (z1 - 0.086) * t ** 1.5
            colp = C(t ** 1.3, t, 0.0, 1.0)

            def rmod(TH, T, layer=layer):
                return 1.0 + 0.08 * np.cos(TH * 2 + layer) * T + 0.04 * np.cos(TH * 7 + 2 * layer) * T

            def zmod(TH, T, layer=layer):
                return 0.006 * np.cos(TH * 2 + 1 + layer) * T ** 2

            f = lathe(fr, fz, 30, R("duster"), rmod=rmod, zmod=zmod, col=colp, reps=3, th0=rot, th1=rot + TAU)
            parts.append(f)
        p = merge(parts)
        p = bend(p, (1.0, 0.3), 0.015, 0.13)
        return Item("feather_duster_worm", p, CUT, "D", "14 cm tall with the crown, tube 9 cm, crown 10 cm across",
                    "Feather duster: a parchment tube with a double funnel of banded radioles (alpha). G = 1 at the tips for the retract.",
                    "cutout", "base")

    return [("sea_fan_purple", sea_fan_purple), ("sea_whip_a", sea_whip_a), ("sea_whip_b", sea_whip_b), ("sea_plume", sea_plume),
            ("sponge_barrel", sponge_barrel), ("sponge_tube_yellow", sponge_tube_yellow), ("sponge_vase_azure", sponge_vase_azure),
            ("sponge_rope_red", sponge_rope_red), ("sponge_encrusting_orange", sponge_encrusting_orange),
            ("tunicate_cluster", tunicate_cluster), ("anemone_giant", anemone_giant), ("christmas_tree_worms", christmas_tree_worms),
            ("feather_duster_worm", feather_duster_worm)]
