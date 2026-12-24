"""Group E: animals a turtle eats or meets on the bottom. All face -Y in Blender (+Z in glTF), origin at the base
unless noted. Sway weight in R (legs, antennae, spines, arms), pulse in G, glow or flash mask in B."""
import math

import numpy as np

from . import core
from .core import TAU, Item, tube, ribbon, card, merge, surf, lathe, ellipsoid, loft
from .noise import fbm, gnoise, worley, sstep, mix, hexc, ramp, hash01
from .shells import define_shells

MAT = "reef_animals"


def C(r=0.0, g=0.0, b=0.0, a=1.0):
    arrs = np.broadcast_arrays(*[np.asarray(x, dtype=np.float64) for x in (r, g, b, a)])
    return np.stack(arrs, axis=-1)


# --------------------------------------------------------------------------- painters: crabs

def p_cara(kind):
    def paint(c):
        U, V = c.U, c.V            # planar from above: U = left to right, V = front (0) to back (1)
        x, y = U * 2 - 1, V * 2 - 1
        n = fbm(U * 6, V * 5, 4, 301 + kind)
        f1, f2, sid = worley(U * 40, V * 26, 302 + kind)
        gran = sstep(0.3, 0.1, f1)
        if kind == 0:      # blue crab: olive to blue-green, pale granules, orange spine tips
            col = ramp(0.5 + 0.6 * n, [(0.0, "#3c4a34"), (0.4, "#56664a"), (0.7, "#6f7c5c"), (1.0, "#8a9474")])
            col = mix(col, hexc("#3f6f8a"), sstep(0.55, 1.0, np.abs(x)) * 0.45)
            col = mix(col, hexc("#d6d9c0"), gran * (sid > 0.5) * 0.6)
            col = mix(col, hexc("#e0762c"), sstep(0.9, 1.0, np.abs(x)) * 0.8)
            groove = sstep(0.05, 0.015, np.abs(np.abs(x) - 0.2 - 0.12 * np.cos(y * 3.0))) * sstep(0.7, 0.3, np.abs(y))
            groove = np.maximum(groove, sstep(0.05, 0.015, np.abs(y + 0.05 - 0.12 * np.cos(x * 6))) * sstep(0.42, 0.25, np.abs(x)))
        elif kind == 1:    # stone crab: tan to brown red, dark freckles
            col = ramp(0.5 + 0.6 * n, [(0.0, "#5c3324"), (0.4, "#8a5638"), (0.7, "#a87650"), (1.0, "#c9a078")])
            col = mix(col, hexc("#3a2218"), gran * (sid > 0.35) * 0.7)
            col = mix(col, hexc("#6e6a62"), sstep(0.2, 0.6, fbm(U * 3 + 4, V * 3, 3, 305)) * 0.35)
            groove = sstep(0.05, 0.015, np.abs(np.abs(x) - 0.22 - 0.1 * np.cos(y * 3.0))) * sstep(0.6, 0.2, np.abs(y)) * 0.6
        else:              # decorator spider crab: dull brown under silt and turf
            col = ramp(0.5 + 0.6 * n, [(0.0, "#4a3c28"), (0.5, "#6e5c3c"), (1.0, "#948258")])
            col = mix(col, hexc("#5f6a3a"), sstep(0.0, 0.5, fbm(U * 5 + 2, V * 5, 3, 306)) * 0.5)
            col = mix(col, hexc("#b9ae8c"), gran * (sid > 0.6) * 0.5)
            groove = gran * 0.0
        col = mix(col, col * 0.55, groove)
        h = 0.0007 * gran - 0.0012 * groove + 0.0006 * n
        return {"color": col, "alpha": 1.0, "height": h, "rough": 0.45 if kind < 2 else 0.85}
    return paint


def p_belly(kind):
    def paint(c):
        U, V = c.U, c.V
        x, y = U * 2 - 1, V * 2 - 1
        n = fbm(U * 5, V * 5, 3, 311 + kind)
        base = ["#e9ecea", "#e2cfae", "#b9a67c"][kind]
        shade = ["#b9cbd6", "#b98a5c", "#7c6a48"][kind]
        col = mix(hexc(base), hexc(shade), sstep(-0.2, 0.5, n) * 0.5 + 0.4 * sstep(0.5, 1.0, np.abs(x)))
        seg = sstep(0.06, 0.02, np.abs(np.mod(y * 4 + 0.5, 1.0) - 0.5)) * sstep(0.45, 0.3, np.abs(x) + 0.3 * (y + 1) / 2)
        col = mix(col, col * 0.7, seg)
        return {"color": col, "alpha": 1.0, "height": -0.0006 * seg, "rough": 0.4}
    return paint


def p_claw(kind):
    def paint(c):
        U, V = c.U, c.V            # U around (0.25 = top), V along: arm 0..0.45, palm 0.45..0.75, fingers 0.75..1
        top = 0.5 + 0.5 * np.cos((U - 0.25) * TAU)
        n = fbm(U * 4, V * 10, 4, 321 + kind, px=4)
        f1, _, sid = worley(U * 12, V * 30, 322 + kind, px=12)
        gran = sstep(0.3, 0.12, f1) * (sid > 0.5)
        if kind == 0:
            col = ramp(top + 0.2 * n, [(0.0, "#eef2f4"), (0.35, "#bcd6e6"), (0.6, "#4f8fc4"), (0.85, "#2f6aa8"), (1.0, "#3a5f7a")])
            col = mix(col, hexc("#55664a"), sstep(0.8, 1.0, top) * sstep(0.4, 0.0, V) * 0.6)
            tipc = ramp((V - 0.72) / 0.28, [(0.0, "#3f7ab8"), (0.3, "#e8642c"), (0.75, "#d92a1c"), (1.0, "#f6e6d8")])
            col = mix(col, tipc, sstep(0.74, 0.82, V))
            col = mix(col, hexc("#f1f4f2"), gran * 0.4)
        elif kind == 1:
            col = ramp(top + 0.25 * n, [(0.0, "#e9d6b0"), (0.4, "#c99a6a"), (0.75, "#9a5a38"), (1.0, "#7a4630")])
            col = mix(col, hexc("#3a2218"), gran * 0.6)
            col = mix(col, hexc("#16100c"), sstep(0.78, 0.84, V))
            col = mix(col, hexc("#d9b98c"), sstep(0.72, 0.78, V) * sstep(0.84, 0.78, V) * 0.5)
        else:
            col = ramp(top + 0.3 * n, [(0.0, "#a8946a"), (0.5, "#7a6642"), (1.0, "#54452c"),])
            col = mix(col, hexc("#e9dcc0"), sstep(0.85, 0.95, V) * 0.7)
        joint = sstep(0.03, 0.01, np.abs(V - 0.45)) + sstep(0.03, 0.01, np.abs(V - 0.33))
        col = mix(col, hexc("#e8703c") if kind == 0 else col * 0.6, np.clip(joint, 0, 1) * 0.7)
        teeth = sstep(0.75, 0.8, V) * sstep(0.1, 0.03, np.abs(U - 0.75)) * (0.5 + 0.5 * np.cos(V * TAU * 40))
        col = mix(col, hexc("#fbf6ea"), teeth * 0.6)
        return {"color": col, "alpha": 1.0, "height": 0.0005 * gran + 0.0003 * n, "rough": 0.35}
    return paint


def p_leg(kind):
    def paint(c):
        U, V = c.U, c.V            # V from the body to the tip
        top = 0.5 + 0.5 * np.cos((U - 0.25) * TAU)
        n = fbm(U * 3, V * 12, 3, 331 + kind, px=3)
        if kind == 0:
            col = ramp(top + 0.2 * n, [(0.0, "#e6ecee"), (0.4, "#9cc2dc"), (0.8, "#4a86b8"), (1.0, "#5a7a6a")])
            joint = np.clip(sstep(0.035, 0.012, np.abs(V - 0.35)) + sstep(0.035, 0.012, np.abs(V - 0.68)), 0, 1)
            col = mix(col, hexc("#e56a34"), joint * 0.85)
            col = mix(col, hexc("#c94a2a"), sstep(0.92, 1.0, V) * 0.7)
        elif kind == 1:
            band = sstep(0.3, 0.7, 0.5 + 0.5 * np.cos(V * TAU * 4.5))
            col = mix(hexc("#8a4a30"), hexc("#e2b878"), band)
            col = mix(col, hexc("#2a1a12"), sstep(0.9, 1.0, V))
            hair = (hash01(np.floor(U * 40), np.floor(V * 200), 333) > 0.82)
            col = mix(col, hexc("#3c2a1c"), hair * 0.4)
        else:
            col = ramp(0.5 + 0.7 * n, [(0.0, "#4a3c28"), (0.5, "#7a6644"), (1.0, "#a08c60")])
            col = mix(col, hexc("#5f6a3a"), sstep(0.1, 0.5, fbm(U * 3, V * 9, 2, 334, px=3)) * 0.5)
            col = mix(col, hexc("#d9c9a0"), sstep(0.94, 1.0, V) * 0.6)
        return {"color": col, "alpha": 1.0, "height": 0.0003 * n, "rough": 0.4 if kind < 2 else 0.8}
    return paint


def p_decor(c):
    U, V = c.U, c.V   # four columns: sponge orange, algae green, red algae, hydroid tan
    k = np.floor(U * 4)
    n = fbm(U * 16, V * 8, 3, 341)
    cols = np.stack([hexc("#e07a1c"), hexc("#4f9a34"), hexc("#b0343c"), hexc("#c9b88a")])
    col = cols[np.clip(k.astype(int), 0, 3)] * (0.8 + 0.4 * (n[..., None] + 0.3))
    f1 = worley(U * 30, V * 12, 342)[0]
    return {"color": col, "alpha": 1.0, "height": 0.001 * (0.4 - f1), "rough": 0.85}


def p_eye_dark(c):
    r = np.hypot(c.U * 2 - 1, c.V * 2 - 1)
    col = mix(hexc("#0a0a0a"), hexc("#3a3a30"), sstep(0.4, 1.0, r))
    col = mix(col, hexc("#ffffff"), sstep(0.2, 0.08, np.hypot(c.U * 2 - 1 + 0.3, c.V * 2 - 1 - 0.3)))
    return {"color": col, "alpha": 1.0, "rough": 0.1}


# --------------------------------------------------------------------------- painters: shrimp, lobster

def p_shrimp(c):
    U, V = c.U, c.V             # U around (0.25 = back, 0.75 = belly), V head (0) to tail (1)
    top = 0.5 + 0.5 * np.cos((U - 0.25) * TAU)
    n = fbm(U * 4, V * 10, 4, 351, px=4)
    col = ramp(top + 0.2 * n, [(0.0, "#f3e6dc"), (0.4, "#eccbbf"), (0.75, "#dba896"), (1.0, "#c98f80")])
    dots = worley(U * 30, V * 90, 352, px=30)
    col = mix(col, hexc("#a8503c"), sstep(0.25, 0.1, dots[0]) * (dots[2] > 0.4) * 0.6)
    segs = np.array([0.36, 0.46, 0.56, 0.66, 0.75, 0.84, 0.92])
    seg = np.zeros_like(V)
    for s0 in segs:
        seg = np.maximum(seg, sstep(0.012, 0.003, np.abs(V - s0 - 0.01 * np.sin(U * TAU))))
    col = mix(col, hexc("#b0705c"), seg * 0.6)
    spot = sstep(0.11, 0.05, np.hypot((np.abs(U - 0.25) - 0.2) * 2.4, (V - 0.61) * 5.0))
    col = mix(col, hexc("#6e2a20"), spot * 0.85)
    cara = sstep(0.34, 0.3, V)
    col = mix(col, hexc("#e2b8a8"), cara * 0.3)
    groove = sstep(0.012, 0.004, np.abs((np.abs(U - 0.25) - 0.13))) * sstep(0.08, 0.14, V) * sstep(0.32, 0.26, V)
    col = mix(col, hexc("#b88474"), groove * 0.6)
    return {"color": col, "alpha": 1.0, "height": -0.0005 * seg - 0.0003 * groove, "rough": 0.25}


def p_shrimp_fan(c):
    U, V = c.U, c.V             # V base (0) to tip (1)
    rays = 0.5 + 0.5 * np.cos(U * TAU * 9)
    col = ramp(V, [(0.0, "#e6c4b4"), (0.5, "#dcae9c"), (0.8, "#7a6a8a"), (1.0, "#3a3a5c")])
    col = col * (0.9 + 0.12 * rays[..., None])
    return {"color": col, "alpha": 1.0, "height": 0.0003 * rays, "rough": 0.3}


def p_shrimp_leg(c):
    V = c.V
    band = 0.5 + 0.5 * np.cos(V * TAU * 5)
    col = mix(hexc("#f0d6c8"), hexc("#d49a84"), band * 0.5)
    return {"color": col, "alpha": 1.0, "rough": 0.3}


def p_lob_cara(c):
    U, V = c.U, c.V             # U around (0.25 = back), V front (0) to back (1)
    top = 0.5 + 0.5 * np.cos((U - 0.25) * TAU)
    n = fbm(U * 6, V * 6, 4, 361, px=6)
    col = ramp(top * 0.8 + 0.3 * n + 0.1, [(0.0, "#e2d2a8"), (0.3, "#b98a5c"), (0.6, "#8a5a3c"), (1.0, "#5c3a2c")])
    f1, _, sid = worley(U * 14, V * 10, 362, px=14)
    spine = sstep(0.28, 0.08, f1) * (sid > 0.4) * sstep(0.3, 0.6, top)
    col = mix(col, hexc("#f0c070"), spine * 0.75)
    col = mix(col, hexc("#3a2420"), sstep(0.05, 0.02, np.abs(f1 - 0.3)) * (sid > 0.4) * sstep(0.3, 0.6, top) * 0.5)
    spots = worley(U * 6, V * 5, 363, px=6)
    col = mix(col, hexc("#f3e2b0"), sstep(0.2, 0.12, spots[0]) * (spots[2] > 0.6) * 0.8)
    groove = sstep(0.025, 0.008, np.abs(V - 0.55 - 0.08 * np.cos((U - 0.25) * TAU)))
    col = mix(col, col * 0.5, groove * 0.7)
    return {"color": col, "alpha": 1.0, "height": 0.003 * spine - 0.001 * groove + 0.0005 * n, "rough": 0.5}


def p_lob_abd(c):
    U, V = c.U, c.V
    top = 0.5 + 0.5 * np.cos((U - 0.25) * TAU)
    n = fbm(U * 6, V * 6, 4, 365, px=6)
    col = ramp(top * 0.8 + 0.25 * n + 0.1, [(0.0, "#ecdcb0"), (0.3, "#c49a66"), (0.6, "#8f6040"), (1.0, "#684434")])
    segf = V * 6
    k = np.floor(segf)
    f = segf - k
    edge = sstep(0.9, 0.98, f)
    col = mix(col, hexc("#3a2620"), edge * 0.7)
    col = mix(col, hexc("#e9c880"), sstep(0.8, 0.9, f) * (1 - edge) * 0.5)
    # big cream ocelli on segments 2 and 6, small paired dots on the others
    side = np.abs(U - 0.25)
    for seg_i, rad_, off in ((1, 0.2, 0.11), (5, 0.17, 0.09), (0, 0.08, 0.07), (2, 0.08, 0.13), (3, 0.08, 0.07), (4, 0.08, 0.12)):
        d = np.hypot((side - off) * 5.0, (f - 0.45) * 1.0) * (k == seg_i) + 9.0 * (k != seg_i)
        col = mix(col, hexc("#fbf0c4"), sstep(rad_, rad_ * 0.7, d))
        col = mix(col, hexc("#2a1a16"), sstep(rad_ * 1.25, rad_ * 1.1, d) * sstep(rad_ * 0.95, rad_ * 1.05, d) * 0.8)
    return {"color": col, "alpha": 1.0, "height": -0.0015 * edge + 0.0004 * n, "rough": 0.4}


def p_lob_leg(c):
    U, V = c.U, c.V
    stripe = sstep(0.3, 0.7, 0.5 + 0.5 * np.cos(U * TAU * 3))
    col = mix(hexc("#5a4a7a"), hexc("#f0d890"), stripe)
    col = mix(col, hexc("#8a5a3c"), 0.25 + 0.2 * fbm(U * 3, V * 9, 2, 367, px=3))
    joint = np.clip(sstep(0.03, 0.01, np.abs(V - 0.4)) + sstep(0.03, 0.01, np.abs(V - 0.72)), 0, 1)
    col = mix(col, hexc("#f3e0a0"), joint * 0.7)
    return {"color": col, "alpha": 1.0, "rough": 0.4}


def p_lob_ant(c):
    U, V = c.U, c.V
    n = fbm(U * 4, V * 20, 3, 369, px=4)
    col = ramp(V * 0.6 + 0.3 * n + 0.2, [(0.0, "#6a3a2c"), (0.5, "#a8603c"), (1.0, "#d9a46c")])
    f1, _, sid = worley(U * 6, V * 40, 370, px=6)
    sp = sstep(0.3, 0.1, f1) * (sid > 0.5)
    col = mix(col, hexc("#f6dc9a"), sp * 0.7)
    rings = 0.5 + 0.5 * np.cos(V * TAU * 60)
    return {"color": col, "alpha": 1.0, "height": 0.0012 * sp + 0.0003 * rings, "rough": 0.5}


def p_lob_fan(c):
    U, V = c.U, c.V
    rays = 0.5 + 0.5 * np.cos(U * TAU * 12)
    col = ramp(V, [(0.0, "#8f6040"), (0.5, "#a8744a"), (0.72, "#2a1a16"), (0.82, "#f0d078"), (1.0, "#c9a05c")])
    col = col * (0.88 + 0.14 * rays[..., None])
    return {"color": col, "alpha": 1.0, "height": 0.0004 * rays, "rough": 0.45}


# --------------------------------------------------------------------------- painters: echinoderms, scallop, cephalopods

def p_urchin_test(c):
    U, V = c.U, c.V
    n = fbm(U * 10, V * 5, 3, 381, px=10)
    col = mix(hexc("#0c0c12"), hexc("#22202c"), sstep(-0.2, 0.5, n))
    line = sstep(0.02, 0.006, np.abs(np.mod(U * 5, 1.0) - 0.5)) * sstep(0.15, 0.4, V)
    col = mix(col, hexc("#3f8fe8"), line * 0.9)
    dots = worley(U * 40, V * 20, 382, px=40)[0]
    col = mix(col, hexc("#4a4658"), sstep(0.2, 0.08, dots) * 0.5)
    col = mix(col, hexc("#d9d2c8"), sstep(0.96, 1.0, V) * 0.6)
    return {"color": col, "alpha": 1.0, "height": 0.0005 * sstep(0.2, 0.08, dots), "rough": 0.35}


def p_urchin_spine(c):
    V = c.V
    rings = 0.5 + 0.5 * np.cos(V * TAU * 40)
    col = mix(hexc("#08080c"), hexc("#2c2a3a"), rings * 0.6)
    col = mix(col, hexc("#5a5668"), sstep(0.1, 0.0, V) * 0.5)
    return {"color": col, "alpha": 1.0, "height": 0.0002 * rings, "rough": 0.3}


def p_star_top(c):
    U, V = c.U, c.V
    x, y = U * 2 - 1, V * 2 - 1
    n = fbm(U * 5, V * 5, 4, 391)
    f1, f2, sid = worley(U * 21, V * 21, 392, jitter=0.6)
    net = sstep(0.12, 0.03, f2 - f1)
    knob = sstep(0.17, 0.07, f1)
    col = ramp(0.5 + 0.55 * n, [(0.0, "#b85a1c"), (0.45, "#d9822c"), (0.8, "#e9a44a"), (1.0, "#f3c070")])
    col = mix(col, hexc("#7a2f14"), net * 0.75)
    col = mix(col, hexc("#fbe9a8"), knob * 0.95)
    col = mix(col, hexc("#c9601c"), sstep(0.16, 0.2, f1) * sstep(0.3, 0.2, f1) * 0.4)
    h = 0.006 * knob + 0.002 * net + 0.0008 * n
    return {"color": col, "alpha": 1.0, "height": h, "rough": 0.7}


def p_star_bot(c):
    x, y = c.U * 2 - 1, c.V * 2 - 1
    r = np.hypot(x, y)
    th = np.arctan2(y, x)
    a = th * 5 / TAU
    d = np.abs(a - np.round(a)) / 5 * TAU * r
    groove = sstep(0.07, 0.03, d)
    col = mix(hexc("#f0dcae"), hexc("#d9b070"), sstep(0.2, 0.9, r))
    feet = (worley(c.U * 50, c.V * 50, 394)[0] < 0.25) * groove
    col = mix(col, hexc("#a8703c"), groove * 0.5)
    col = mix(col, hexc("#fbf2d8"), feet * 0.8)
    return {"color": col, "alpha": 1.0, "height": -0.003 * groove, "rough": 0.6}


def p_cuke(c):
    U, V = c.U, c.V             # U around (0.25 = back, 0.75 = sole), V mouth (0) to rear (1)
    top = 0.5 + 0.5 * np.cos((U - 0.25) * TAU)
    n = fbm(U * 6, V * 8, 4, 401, px=6)
    col = ramp(0.5 + 0.5 * n, [(0.0, "#b8883c"), (0.5, "#d9ae5c"), (1.0, "#ecd08a")])
    f1, f2, sid = worley(U * 7, V * 11, 402, px=7, jitter=0.75)
    wart = sstep(0.36, 0.14, f1) * (sid > 0.25) * sstep(0.25, 0.5, top)
    col = mix(col, hexc("#4a2814"), wart * 0.92)
    col = mix(col, hexc("#2a1608"), sstep(0.16, 0.06, f1) * (sid > 0.25) * sstep(0.25, 0.5, top) * 0.5)
    blot = sstep(0.1, 0.5, fbm(U * 3 + 2, V * 4, 3, 403, px=3)) * sstep(0.3, 0.6, top)
    col = mix(col, hexc("#6e3c1c"), blot * 0.45)
    sole = sstep(0.3, 0.1, top)
    col = mix(col, hexc("#e9d6a8"), sole * 0.8)
    feet = (worley(U * 30, V * 60, 404, px=30)[0] < 0.25) * sole
    col = mix(col, hexc("#b98a4c"), feet * 0.7)
    fine = worley(U * 50, V * 80, 405, px=50)[0]
    h = 0.004 * wart + 0.0006 * (0.5 - fine)
    return {"color": col, "alpha": 1.0, "height": h, "rough": 0.55}


def p_scallop(kind):
    def paint(c):
        U, V = c.U, c.V         # U across the fan, V from the hinge (0) to the margin (1)
        ribs = 0.5 + 0.5 * np.cos((U - 0.5) * TAU * 18)
        n = fbm(U * 5, V * 6, 4, 411 + kind)
        bands = 0.5 + 0.5 * np.cos(V * TAU * 9 + 3 * n)
        if kind == 0:
            col = ramp(0.45 + 0.5 * n + 0.2 * bands, [(0.0, "#3c3438"), (0.35, "#6a5a5c"), (0.65, "#9a8478"), (1.0, "#d9c8b0")])
            col = mix(col, hexc("#7a4a3c"), sstep(0.2, 0.6, fbm(U * 3 + 5, V * 3, 3, 413)) * 0.4)
        else:
            col = ramp(0.5 + 0.4 * n + 0.15 * bands, [(0.0, "#d9c49c"), (0.5, "#efe2c4"), (1.0, "#faf4e2")])
        col = col * (0.82 + 0.22 * ribs[..., None])
        return {"color": col, "alpha": 1.0, "height": 0.0012 * ribs * sstep(0.05, 0.3, V) + 0.0004 * bands, "rough": 0.55}
    return paint


def p_scallop_in(c):
    U, V = c.U, c.V
    ribs = 0.5 + 0.5 * np.cos((U - 0.5) * TAU * 18)
    col = mix(hexc("#f6f0e6"), hexc("#e2d4c8"), ribs * 0.3 * V[..., None] if False else ribs * 0.3)
    scar = sstep(0.2, 0.12, np.hypot((U - 0.55) * 1.2, V - 0.45))
    col = mix(col, hexc("#d9c2b8"), scar * 0.6)
    col = mix(col, hexc("#b88a8a"), sstep(0.9, 1.0, V) * 0.4)
    return {"color": col, "alpha": 1.0, "rough": 0.2}


def p_scallop_mantle(c):
    U, V = c.U, c.V             # U along the margin, V from the shell (0) to the free edge (1)
    n = fbm(U * 30, V * 3, 3, 417, px=30)
    col = ramp(V + 0.3 * n, [(0.0, "#6e3a24"), (0.4, "#c2703c"), (0.75, "#e9a45c"), (1.0, "#f6d8a0")])
    stripes = 0.5 + 0.5 * np.cos(U * TAU * 40)
    col = col * (0.85 + 0.2 * stripes[..., None])
    return {"color": col, "alpha": 1.0, "rough": 0.3}


def p_scallop_eye(c):
    r = np.hypot(c.U * 2 - 1, c.V * 2 - 1)
    col = ramp(r, [(0.0, "#04101c"), (0.25, "#0a2a5c"), (0.5, "#1f7ae8"), (0.8, "#7cc8ff"), (1.0, "#2a4a8a")])
    col = mix(col, hexc("#ffffff"), sstep(0.25, 0.1, np.hypot(c.U * 2 - 1 + 0.3, c.V * 2 - 1 - 0.3)))
    return {"color": col, "alpha": 1.0, "rough": 0.08}


def p_octo_skin(c):
    U, V = c.U, c.V
    n = fbm(U * 5, V * 5, 5, 421, px=5)
    f1, f2, sid = worley(U * 16, V * 16, 422, px=16)
    pap = sstep(0.32, 0.1, f1)
    col = ramp(0.5 + 0.7 * n, [(0.0, "#5c2a1c"), (0.35, "#8f4a30"), (0.65, "#b8734c"), (1.0, "#dcae84")])
    col = mix(col, hexc("#f0d9b8"), pap * (sid > 0.6) * 0.75)
    col = mix(col, hexc("#3c1c14"), sstep(0.1, 0.0, f2 - f1) * 0.35)
    pale = sstep(0.6, 0.9, 0.5 - 0.5 * np.cos((U - 0.25) * TAU))
    col = mix(col, hexc("#e9d2b8"), pale * 0.6)
    return {"color": col, "alpha": 1.0, "height": 0.002 * pap + 0.0008 * n, "rough": 0.38}


def p_octo_arm(c):
    U, V = c.U, c.V             # U around: 0 = top, 0.5 = underside with two rows of suckers; V base to tip
    under = 0.5 - 0.5 * np.cos(U * TAU)
    n = fbm(U * 4, V * 14, 4, 425, px=4)
    f1, f2, sid = worley(U * 8, V * 40, 426, px=8)
    col = ramp(0.5 + 0.7 * n, [(0.0, "#5c2a1c"), (0.35, "#8f4a30"), (0.65, "#b8734c"), (1.0, "#dcae84")])
    col = mix(col, hexc("#f0d9b8"), sstep(0.3, 0.1, f1) * (sid > 0.6) * 0.7)
    col = mix(col, hexc("#f0dccc"), sstep(0.55, 0.85, under))
    cu = (U - 0.5) * 9.0
    cvv = V * 34 + 0.5 * (cu > 0)
    d = np.hypot(np.abs(cu) - 0.55, (cvv - np.floor(cvv) - 0.5) * 1.1)
    ring = sstep(0.42, 0.34, d) * sstep(0.2, 0.28, d)
    cup = sstep(0.24, 0.14, d)
    col = mix(col, hexc("#fff6ec"), ring * 0.9)
    col = mix(col, hexc("#c99a8a"), cup * 0.8)
    h = 0.0015 * ring - 0.001 * cup + 0.0012 * sstep(0.3, 0.1, f1) * (1 - under)
    return {"color": col, "alpha": 1.0, "height": h, "rough": 0.35}


def p_octo_eye(c):
    x, y = c.U * 2 - 1, c.V * 2 - 1
    r = np.hypot(x, y)
    col = ramp(r, [(0.0, "#d9a03c"), (0.5, "#c98a2c"), (0.8, "#8a5a2c"), (1.0, "#8f4a30")])
    slit = sstep(0.16, 0.09, np.abs(y)) * sstep(0.62, 0.5, np.abs(x))
    col = mix(col, hexc("#050505"), slit)
    col = mix(col, hexc("#5c2a1c"), sstep(0.3, 0.2, np.abs(y - 0.45)) * 0.6)
    return {"color": col, "alpha": 1.0, "rough": 0.12}


def p_squid(c):
    U, V = c.U, c.V             # U around (0.25 = back), V tail (0) to head (1)
    top = 0.5 + 0.5 * np.cos((U - 0.25) * TAU)
    n = fbm(U * 5, V * 6, 4, 431, px=5)
    col = ramp(top + 0.2 * n, [(0.0, "#eee6dc"), (0.35, "#d9c4ae"), (0.7, "#a8805c"), (1.0, "#7a5638")])
    d1 = worley(U * 26, V * 34, 432, px=26)
    d2 = worley(U * 60, V * 80, 433, px=60)
    chroma = sstep(0.3, 0.14, d1[0]) * (d1[2] > 0.3) * sstep(0.2, 0.6, top)
    col = mix(col, hexc("#5c2a14"), chroma * 0.85)
    col = mix(col, hexc("#8a4a24"), sstep(0.25, 0.1, d2[0]) * (d2[2] > 0.5) * 0.5)
    iri = sstep(0.26, 0.12, worley(U * 14, V * 18, 434, px=14)[0]) * sstep(0.12, 0.03, np.abs(np.abs(U - 0.25) - 0.2))
    col = mix(col, hexc("#6fe0d8"), iri * 0.8)
    stripe = sstep(0.03, 0.012, np.abs(U - 0.25)) * 0.3
    col = mix(col, hexc("#f6e8c8"), stripe)
    return {"color": col, "alpha": 1.0, "height": 0.0003 * n, "rough": 0.18}


def p_squid_fin(c):
    U, V = c.U, c.V             # U from the body (0) to the fin edge (1)
    d1 = worley(U * 6, V * 40, 436)
    col = ramp(U, [(0.0, "#b08c68"), (0.5, "#d2bca0"), (1.0, "#efe6d6")])
    col = mix(col, hexc("#6a3418"), sstep(0.3, 0.15, d1[0]) * (d1[2] > 0.4) * (1 - U) * 0.7)
    col = mix(col, hexc("#6fe0d8"), sstep(0.12, 0.04, U) * 0.5)
    return {"color": col, "alpha": 1.0, "rough": 0.2}


def p_squid_eye(c):
    x, y = c.U * 2 - 1, c.V * 2 - 1
    r = np.hypot(x, y)
    col = ramp(r, [(0.0, "#101010"), (0.42, "#101010"), (0.5, "#d9d2b8"), (0.75, "#b8c4c0"), (1.0, "#a8805c")])
    wpup = sstep(0.2, 0.1, np.abs(y - 0.18 * np.cos(x * 5.0))) * sstep(0.5, 0.4, np.abs(x))
    col = mix(col, hexc("#101010"), wpup * sstep(0.3, 0.45, r))
    col = mix(col, hexc("#ffffff"), sstep(0.2, 0.08, np.hypot(x + 0.3, y - 0.35)))
    return {"color": col, "alpha": 1.0, "rough": 0.08}


def define(atl):
    A = atl["animals"]
    for k, nm in enumerate(("bc", "sc", "dc")):
        A.add(nm + "_cara", 230, 150, p_cara(k), size=((0.17, 0.11, 0.06)[k], (0.075, 0.085, 0.08)[k]))
        A.add(nm + "_belly", 110, 80, p_belly(k), size=((0.14, 0.11, 0.06)[k], 0.07))
        A.add(nm + "_claw", 90, 230, p_claw(k), size=(0.05, 0.2), wrap_u=True)
        A.add(nm + "_leg", 48, 150, p_leg(k), size=(0.025, 0.1), wrap_u=True)
    A.add("decor", 96, 48, p_decor, size=(0.06, 0.03))
    A.add("eye_dark", 24, 24, p_eye_dark, size=(0.006, 0.006))
    A.add("shrimp", 190, 260, p_shrimp, size=(0.05, 0.12), wrap_u=True)
    A.add("shrimp_fan", 48, 80, p_shrimp_fan, size=(0.012, 0.025))
    A.add("shrimp_leg", 12, 64, p_shrimp_leg, size=(0.004, 0.05), wrap_u=True)
    A.add("lob_cara", 260, 200, p_lob_cara, size=(0.22, 0.13), wrap_u=True)
    A.add("lob_abd", 260, 240, p_lob_abd, size=(0.2, 0.16), wrap_u=True)
    A.add("lob_leg", 40, 170, p_lob_leg, size=(0.03, 0.13), wrap_u=True)
    A.add("lob_ant", 48, 300, p_lob_ant, size=(0.03, 0.4), wrap_u=True)
    A.add("lob_fan", 80, 80, p_lob_fan, size=(0.04, 0.05))
    A.add("urchin_test", 160, 80, p_urchin_test, size=(0.22, 0.09), wrap_u=True)
    A.add("urchin_spine", 12, 96, p_urchin_spine, size=(0.004, 0.15), wrap_u=True)
    A.add("star_top", 320, 320, p_star_top, size=(0.28, 0.28))
    A.add("star_bot", 140, 140, p_star_bot, size=(0.28, 0.28))
    A.add("cuke", 280, 300, p_cuke, size=(0.17, 0.27), wrap_u=True)
    A.add("scal_top", 200, 190, p_scallop(0), size=(0.068, 0.064))
    A.add("scal_bot", 150, 140, p_scallop(1), size=(0.068, 0.064))
    A.add("scal_in", 80, 80, p_scallop_in, size=(0.068, 0.064))
    A.add("scal_mantle", 160, 24, p_scallop_mantle, size=(0.1, 0.005), wrap_u=True)
    A.add("scal_eye", 20, 20, p_scallop_eye, size=(0.002, 0.002))
    A.add("octo_skin", 260, 260, p_octo_skin, size=(0.3, 0.2), wrap_u=True)
    A.add("octo_arm", 110, 330, p_octo_arm, size=(0.06, 0.3), wrap_u=True)
    A.add("octo_eye", 48, 48, p_octo_eye, size=(0.02, 0.02))
    A.add("squid", 260, 220, p_squid, size=(0.13, 0.15), wrap_u=True)
    A.add("squid_fin", 48, 180, p_squid_fin, size=(0.025, 0.12))
    A.add("squid_eye", 40, 40, p_squid_eye, size=(0.018, 0.018))
    R = lambda n: A[n]

    # ------------------------------------------------------------------ shared limb builder

    def limb(joints, radii, sides, region, rect=None, squash=1.0, sway=(0.0, 1.0), up=None, tv=None, cap_end=True, swell=1.12, g=0.0):
        """Jointed limb: a tube through the joints, pinched at each joint and a little swollen between them."""
        J = np.asarray(joints, dtype=np.float64)
        rj = np.asarray(radii, dtype=np.float64)
        pts, rad = [J[0]], [rj[0]]
        for i in range(len(J) - 1):
            pts.append((J[i] + J[i + 1]) / 2)
            rad.append((rj[i] + rj[i + 1]) / 2 * swell)
            pts.append(J[i + 1])
            rad.append(rj[i + 1] * (0.82 if i < len(J) - 2 else 1.0))
        pts, rad = np.array(pts), np.array(rad)
        s, _ = core.arclen(pts)
        col = C(sway[0] + (sway[1] - sway[0]) * s, g, 0, 1)
        return tube(pts, rad, sides, region, rect=rect, col=col, squash=squash, up=up, caps=(False, cap_end), tv=s if tv is None else tv)

    def eye_ball(pos, r, region="eye_dark", stalk_from=None, stalk_r=None, stalk_reg=None, b=0.0):
        parts = [ellipsoid(pos, (r, r, r), 6, 4, R(region), col=C(0, 0, b, 1))]
        if stalk_from is not None:
            parts.append(tube(np.stack([np.asarray(stalk_from, dtype=float), np.asarray(pos, dtype=float)]), stalk_r or r * 0.6, 4, R(stalk_reg),
                              col=C(0, 0, 0, 1), caps=(False, False), rect=(0, 0, 1, 0.2)))
        return parts

    def eye_dome(center, direction, r, region, squash=0.6, b=0.0, n=8, x_hint=(0, 1, 0)):
        """Half ball whose pole looks along `direction`; the eye texture is mapped as a disc centered on the pole."""
        th = np.linspace(0, TAU, n + 1)
        ph = np.linspace(0.0, math.pi / 2, 4)
        TH, PH = np.meshgrid(th, ph, indexing="ij")
        P = np.stack([np.cos(PH) * np.cos(TH) * r, np.cos(PH) * np.sin(TH) * r, np.sin(PH) * r * squash], -1)
        ruv = (math.pi / 2 - PH) / (math.pi / 2)
        e = surf(P, R(region), tu=0.5 + 0.49 * ruv * np.cos(TH), tv=0.5 + 0.49 * ruv * np.sin(TH), col=C(0, 0, b, 1))
        e.orient(center=(0, 0, -r))
        return e.xf(core.basis_from(direction, x_hint), center)

    # ------------------------------------------------------------------ crabs

    def carapace(outline, H, zc, drop, nm, n_th=36, n_r=5, bump=None, span=None):
        th = np.linspace(0, TAU, n_th + 1)
        rh = np.linspace(0, 1, n_r + 1) ** 0.75
        TH, RH = np.meshgrid(th, rh, indexing="ij")
        bx, by = outline(TH)
        X, Y = bx * RH, by * RH
        Z = zc + H * (1 - RH ** 2.4) ** 0.7
        if bump is not None:
            Z = Z + bump(X, Y) * (1 - RH ** 4)
        sx, sy = span
        top = surf(np.stack([X, Y, Z], -1), R(nm + "_cara"), tu=0.5 + X / sx, tv=0.5 + Y / sy, col=C(0, 0, 0, 1))
        top.orient(center=(0, 0, zc - 1.0))
        rh2 = np.array([1.0, 0.8, 0.4, 0.0])
        TH2, RH2 = np.meshgrid(th, rh2, indexing="ij")
        bx, by = outline(TH2)
        X2, Y2 = bx * RH2, by * RH2
        Z2 = zc - drop * (1 - RH2 ** 2) ** 0.6
        bot = surf(np.stack([X2, Y2, Z2], -1), R(nm + "_belly"), tu=0.5 + X2 / sx, tv=0.5 + Y2 / sy, col=C(0, 0, 0, 1))
        bot.orient(center=(0, 0, zc + 1.0))
        p = merge([top, bot])
        p.calc_normals()
        return p

    def crab_blue():
        nm = "bc"
        parts = []

        def outline(TH):
            c, s = np.cos(TH), np.sin(TH)
            spine = sstep(0.82, 1.0, np.abs(c)) ** 2.2
            x = 0.062 * c + 0.024 * np.sign(c) * spine
            b = np.where(s < 0, 0.031, 0.040)
            y = b * s * (1 - 0.75 * spine) - 0.006 * spine
            teeth = 0.0022 * np.abs(np.sin(TH * 9.0)) * (s < 0) * sstep(0.2, 0.5, np.abs(c)) * (1 - spine)
            return x * (1 + teeth / 0.06), y * (1 + teeth / 0.03)

        zc = 0.031
        parts.append(carapace(outline, 0.019, zc, 0.017, nm, n_th=40, span=(0.176, 0.076),
                              bump=lambda X, Y: 0.003 * np.cos(X * 60) * np.exp(-(Y / 0.02) ** 2)))
        legr = R(nm + "_leg")
        clawr = R(nm + "_claw")
        for sx in (-1, 1):
            # three walking legs
            for k, (y0, ang, ln) in enumerate(((-0.010, -0.35, 0.105), (0.002, 0.05, 0.11), (0.014, 0.45, 0.10))):
                d = np.array([sx * math.cos(ang), math.sin(ang), 0.0])
                p0 = np.array([sx * 0.040, y0, zc - 0.009])
                j1 = p0 + d * ln * 0.42 + np.array([0, 0, 0.022])
                j2 = j1 + d * ln * 0.33 + np.array([0, 0, -0.016])
                j3 = p0 + d * ln + np.array([0, 0, -(zc - 0.009)])
                parts.append(limb([p0, j1, j2, j3], [0.0052, 0.0046, 0.0036, 0.0007], 5, legr, squash=0.65, sway=(0.05, 1.0)))
            # swimming paddle
            p0 = np.array([sx * 0.036, 0.024, zc - 0.008])
            j1 = p0 + np.array([sx * 0.03, 0.022, 0.012])
            j2 = j1 + np.array([sx * 0.022, 0.02, -0.004])
            j3 = j2 + np.array([sx * 0.012, 0.016, -0.004])
            parts.append(limb([p0, j1, j2, j3], [0.005, 0.0048, 0.0042, 0.004], 5, legr, rect=(0, 0, 1, 0.7), squash=0.6, sway=(0.05, 0.6), cap_end=False))
            pd = np.stack([j3, j3 + np.array([sx * 0.008, 0.012, -0.002]), j3 + np.array([sx * 0.014, 0.026, -0.004]), j3 + np.array([sx * 0.016, 0.036, -0.006])])
            parts.append(tube(pd, [0.0042, 0.0125, 0.011, 0.002], 6, legr, rect=(0, 0.7, 1, 1), squash=0.22, up=(sx * 0.8, -0.5, 0.1),
                              col=C(np.linspace(0.6, 1.0, 4), 0, 0, 1), caps=(False, True)))
            # cheliped: arm, elbow, palm with fixed finger, movable finger
            s0 = np.array([sx * 0.038, -0.018, zc - 0.008])
            el = s0 + np.array([sx * 0.062, -0.022, 0.006])
            wr = el + np.array([sx * 0.008, -0.02, 0.0])
            pe = wr + np.array([-sx * 0.022, -0.036, -0.002])
            ft = pe + np.array([-sx * 0.020, -0.028, -0.004])
            parts.append(limb([s0, el, wr], [0.0085, 0.0095, 0.0088], 6, clawr, rect=(0, 0, 1, 0.45), squash=0.75, sway=(0.03, 0.2), cap_end=False))
            palm = np.stack([wr, (wr + pe) / 2 + np.array([0, 0, 0.001]), pe, (pe + ft) / 2 + np.array([0, 0, -0.002]), ft])
            parts.append(tube(palm, [0.0088, 0.013, 0.0108, 0.0056, 0.0008], 6, clawr, rect=(0, 0.45, 1, 1), squash=0.72,
                              col=C(np.linspace(0.2, 0.35, 5), 0, 0, 1), caps=(False, True), tv=[0.0, 0.3, 0.55, 0.8, 1.0]))
            dt = np.stack([pe + np.array([0, 0, 0.006]), (pe + ft) / 2 + np.array([sx * 0.004, 0, 0.011]), ft + np.array([sx * 0.003, 0.001, 0.008])])
            parts.append(tube(dt, [0.0046, 0.0036, 0.0007], 5, clawr, rect=(0, 0.75, 1, 1), squash=0.8, col=C([0.3, 0.4, 0.5], 0, 0, 1), caps=(False, True)))
            parts += eye_ball((sx * 0.017, -0.033, zc + 0.008), 0.0026, stalk_from=(sx * 0.016, -0.027, zc + 0.002), stalk_r=0.0016, stalk_reg=nm + "_leg")
        p = merge(parts)
        return Item("crab_blue", core.ground(p, center_xy=False), MAT, "E", "17 cm across the spines, 30 cm with claws and legs",
                    "Blue crab: olive shell with long side spines, blue claws with red tips, swimming paddles. R runs from 0 at the body to 1 at the leg tips.",
                    "opaque", "base")

    def crab_stone():
        nm = "sc"
        parts = []

        def outline(TH):
            c, s = np.cos(TH), np.sin(TH)
            b = np.where(s < 0, 0.036, 0.042)
            x = 0.057 * np.sign(c) * np.abs(c) ** 0.85
            lobes = 1 + 0.02 * np.abs(np.sin(TH * 4.5)) * (s < 0)
            return x * lobes, b * s * lobes

        zc = 0.036
        parts.append(carapace(outline, 0.026, zc, 0.022, nm, n_th=32, span=(0.118, 0.086)))
        legr, clawr = R(nm + "_leg"), R(nm + "_claw")
        for sx in (-1, 1):
            for k, (y0, ang, ln) in enumerate(((-0.006, -0.3, 0.075), (0.006, 0.05, 0.08), (0.017, 0.4, 0.078), (0.027, 0.8, 0.07))):
                d = np.array([sx * math.cos(ang), math.sin(ang), 0.0])
                p0 = np.array([sx * 0.038, y0, zc - 0.012])
                j1 = p0 + d * ln * 0.45 + np.array([0, 0, 0.018])
                j2 = j1 + d * ln * 0.32 + np.array([0, 0, -0.016])
                j3 = p0 + d * ln + np.array([0, 0, -(zc - 0.012)])
                parts.append(limb([p0, j1, j2, j3], [0.0068, 0.0062, 0.005, 0.001], 5, legr, squash=0.7, sway=(0.05, 1.0)))
            big = 1.25 if sx > 0 else 0.95        # the right claw is the crusher
            s0 = np.array([sx * 0.034, -0.022, zc - 0.012])
            el = s0 + np.array([sx * 0.03, -0.024, 0.004])
            wr = el + np.array([-sx * 0.004, -0.016, 0.0])
            pe = wr + np.array([-sx * 0.032, -0.018, 0.0]) * big
            ft = pe + np.array([-sx * 0.022, -0.008, -0.006]) * big
            parts.append(limb([s0, el, wr], [0.010, 0.0115, 0.011], 6, clawr, rect=(0, 0, 1, 0.45), squash=0.8, sway=(0.02, 0.1), cap_end=False))
            palm = np.stack([wr, (wr + pe) / 2, pe, (pe + ft) / 2 + np.array([0, 0, -0.002]), ft])
            parts.append(tube(palm, np.array([0.0115, 0.019, 0.0165, 0.009, 0.0015]) * big, 7, clawr, rect=(0, 0.45, 1, 1), squash=0.7, up=(0, 0, 1),
                              col=C(np.linspace(0.1, 0.2, 5), 0, 0, 1), caps=(False, True), tv=[0.0, 0.3, 0.6, 0.82, 1.0]))
            dt = np.stack([pe + np.array([0, 0, 0.012 * big]), (pe + ft) / 2 + np.array([0, -0.003, 0.016 * big]), ft + np.array([0, -0.002, 0.009 * big])])
            parts.append(tube(dt, np.array([0.008, 0.0065, 0.0012]) * big, 5, clawr, rect=(0, 0.8, 1, 1), squash=0.8, col=C([0.15, 0.2, 0.25], 0, 0, 1), caps=(False, True)))
            parts += eye_ball((sx * 0.02, -0.037, zc + 0.006), 0.003, stalk_from=(sx * 0.019, -0.031, zc + 0.001), stalk_r=0.002, stalk_reg=nm + "_leg")
        p = merge(parts)
        return Item("crab_stone", core.ground(p, center_xy=False), MAT, "E", "11 cm shell, 24 cm with legs",
                    "Stone crab: smooth oval shell, massive black fingered claws (the right one is the crusher), banded legs.", "opaque", "base")

    def crab_spider_decorator():
        nm = "dc"
        rng = np.random.RandomState(31)
        parts = []

        def outline(TH):
            c, s = np.cos(TH), np.sin(TH)
            front = np.maximum(-s, 0)
            a = 0.027 * (1 - 0.55 * front ** 1.5)
            b = np.where(s < 0, 0.045, 0.03)
            horn = 0.006 * sstep(0.9, 1.0, front) * np.sign(c) * 0
            return a * c + horn, b * s

        zc = 0.05
        parts.append(carapace(outline, 0.022, zc, 0.016, nm, n_th=28, span=(0.06, 0.08),
                              bump=lambda X, Y: 0.004 * fbm(X * 90, Y * 90, 2, 5)))
        legr, clawr = R(nm + "_leg"), R(nm + "_claw")
        tips = []
        for sx in (-1, 1):
            for k, (y0, ang, ln) in enumerate(((-0.008, -0.55, 0.125), (0.002, -0.1, 0.13), (0.011, 0.35, 0.115), (0.019, 0.85, 0.10))):
                d = np.array([sx * math.cos(ang), math.sin(ang), 0.0])
                p0 = np.array([sx * 0.02, y0, zc - 0.008])
                j1 = p0 + d * ln * 0.42 + np.array([0, 0, 0.035])
                j2 = j1 + d * ln * 0.36 + np.array([0, 0, -0.03])
                j3 = p0 + d * ln + np.array([0, 0, -(zc - 0.008)])
                parts.append(limb([p0, j1, j2, j3], [0.0036, 0.003, 0.0025, 0.0006], 5, legr, squash=0.85, sway=(0.05, 1.0)))
                tips += [(j1, 0.3), ((p0 + j1) / 2, 0.15), ((j1 + j2) / 2, 0.5)]
            s0 = np.array([sx * 0.018, -0.02, zc - 0.008])
            el = s0 + np.array([sx * 0.03, -0.03, 0.01])
            pe = el + np.array([-sx * 0.012, -0.035, -0.012])
            ft = pe + np.array([-sx * 0.006, -0.018, -0.008])
            parts.append(limb([s0, el, pe], [0.0035, 0.0036, 0.004], 5, clawr, rect=(0, 0, 1, 0.75), sway=(0.03, 0.3), cap_end=False))
            parts.append(tube(np.stack([pe, (pe + ft) / 2, ft]), [0.004, 0.0028, 0.0006], 5, clawr, rect=(0, 0.75, 1, 1), col=C([0.3, 0.4, 0.5], 0, 0, 1), caps=(False, True)))
            parts.append(tube(np.stack([pe + np.array([0, 0, 0.003]), (pe + ft) / 2 + np.array([0, 0, 0.006]), ft + np.array([0, 0, 0.004])]),
                              [0.0026, 0.002, 0.0005], 4, clawr, rect=(0, 0.8, 1, 1), col=C([0.3, 0.4, 0.5], 0, 0, 1), caps=(False, True)))
            parts += eye_ball((sx * 0.009, -0.04, zc + 0.006), 0.002, stalk_from=(sx * 0.008, -0.036, zc + 0.003), stalk_r=0.0013, stalk_reg=nm + "_leg")
            # rostrum horn
            parts.append(tube(np.array([[sx * 0.004, -0.04, zc + 0.006], [sx * 0.006, -0.05, zc + 0.007], [sx * 0.009, -0.058, zc + 0.009]]),
                              [0.003, 0.002, 0.0004], 4, R(nm + "_leg"), col=C(0, 0, 0, 1), caps=(False, True)))
        # decorations: bits of sponge, algae and hydroid stuck on the shell and legs
        D = R("decor")
        for i in range(16):
            a = rng.uniform(0, TAU)
            rr = rng.uniform(0.0, 0.8)
            bx, by = outline(np.array([a]))
            pos = np.array([bx[0] * rr, by[0] * rr, zc + 0.022 * (1 - rr ** 2.4) ** 0.7])
            k = rng.randint(4)
            hgt = rng.uniform(0.008, 0.02)
            parts.append(decor_tuft(pos, hgt, k, rng, D, 0.3))
        for (pos, sw) in tips[::2]:
            parts.append(decor_tuft(np.asarray(pos) + np.array([0, 0, 0.002]), rng.uniform(0.006, 0.014), rng.randint(4), rng, D, sw))
        p = merge(parts)
        return Item("crab_spider_decorator", core.ground(p, center_xy=False), MAT, "E", "shell 7.5 cm long, 30 cm leg span",
                    "Decorator spider crab: pear shaped shell on long legs, dressed in tufts of sponge and algae (R sways the tufts and legs).",
                    "opaque", "base")

    def decor_tuft(pos, hgt, kind, rng, D, sway):
        """A small tuft: lumpy blob for sponge, a spray of spikes for algae and hydroids."""
        rect = (kind / 4 + 0.02, 0.05, (kind + 1) / 4 - 0.02, 0.95)
        if kind == 0:
            return ellipsoid(pos + np.array([0, 0, hgt * 0.4]), (hgt * 0.7, hgt * 0.6, hgt * 0.6), 5, 3, D, rect=rect, col=C(sway * 0.5, 0, 0, 1))
        out = []
        for j in range(3):
            d = core._unit(np.array([rng.uniform(-0.6, 0.6), rng.uniform(-0.6, 0.6), 1.0]))
            s_ = core._unit(np.cross(d, rng.normal(size=3)))
            tip = pos + d * hgt * 1.4
            w = hgt * 0.35
            P = np.array([[pos - s_ * w, pos + d * hgt * 0.7 - s_ * w * 0.8, tip], [pos + s_ * w, pos + d * hgt * 0.7 + s_ * w * 0.8, tip]])
            cc = np.array([[C(sway * 0.5, 0, 0, 1), C(sway * 0.8, 0, 0, 1), C(min(1.0, sway + 0.3), 0, 0, 1)]] * 2)
            out.append(surf(P, D, rect=rect, col=cc).doubled())
        return merge(out)

    # ------------------------------------------------------------------ shrimp

    def shrimp_pink():
        parts = []
        n = 16
        t = np.linspace(0, 1, n)
        y = -0.052 + 0.108 * t
        z = 0.022 + 0.005 * np.sin(t * math.pi * 0.8) - 0.017 * sstep(0.55, 1.0, t) ** 1.4
        seg = 1 - 0.07 * np.maximum(0, np.cos((t - 0.36) * TAU * 9.5)) ** 6 * (t > 0.34)
        rx = 0.0078 * np.interp(t, [0, 0.04, 0.2, 0.36, 0.6, 0.85, 1.0], [0.25, 0.75, 1.0, 0.95, 0.78, 0.5, 0.2]) * seg
        ru = 0.0098 * np.interp(t, [0, 0.04, 0.2, 0.36, 0.6, 0.85, 1.0], [0.3, 0.8, 1.0, 0.98, 0.8, 0.5, 0.15]) * seg
        rd = 0.0085 * np.interp(t, [0, 0.04, 0.2, 0.36, 0.6, 0.85, 1.0], [0.3, 0.8, 1.0, 0.9, 0.7, 0.42, 0.12]) * seg
        cen = np.stack([np.zeros(n), y, z], 1)
        parts.append(loft(cen, rx, ru, rd, 10, R("shrimp"), col=C(0.35 * sstep(0.5, 1.0, t), 0, 0, 0.6), tv=t))
        leg, fan = R("shrimp_leg"), R("shrimp_fan")
        # rostrum: a serrated blade, drawn as a two sided sliver
        rp = np.array([[0, -0.05, 0.03], [0, -0.062, 0.034], [0, -0.074, 0.036]])
        parts.append(ribbon(rp, [0.005, 0.0035, 0.0003], (1, 0, 0), leg, col=C(0, 0, 0, 0.7), double=True))
        for sx in (-1, 1):
            parts += eye_ball((sx * 0.0075, -0.05, 0.028), 0.0024, stalk_from=(sx * 0.004, -0.047, 0.026), stalk_r=0.0012, stalk_reg="shrimp_leg")
            # antennal scale
            sp = np.array([[sx * 0.005, -0.05, 0.022], [sx * 0.008, -0.062, 0.022], [sx * 0.009, -0.072, 0.023]])
            parts.append(ribbon(sp, [0.004, 0.005, 0.001], (0, 0, 1), fan, col=C(0.2, 0, 0, 0.5), double=True))
            # long antenna: forward, out, then trailing back along the body
            a0 = np.array([sx * 0.005, -0.05, 0.021])
            ap = core.spline(np.stack([a0, a0 + np.array([sx * 0.012, -0.03, 0.008]), a0 + np.array([sx * 0.035, -0.035, 0.02]),
                                       a0 + np.array([sx * 0.055, 0.0, 0.03]), a0 + np.array([sx * 0.06, 0.06, 0.03]), a0 + np.array([sx * 0.05, 0.12, 0.022])]), 13)
            parts.append(tube(ap, np.linspace(0.0009, 0.00025, 13), 3, leg, col=C(np.linspace(0, 1, 13) ** 0.7, 0, 0, 0.5), caps=(False, True)))
            # antennule: short and forked
            for dz in (0.006, -0.002):
                up_ = np.stack([np.array([sx * 0.003, -0.052, 0.025]), np.array([sx * 0.006, -0.066, 0.027 + dz]), np.array([sx * 0.01, -0.08, 0.026 + 2 * dz])])
                parts.append(tube(up_, [0.0006, 0.0004, 0.00015], 3, leg, col=C([0.2, 0.6, 1.0], 0, 0, 0.5), caps=(False, True)))
            # five walking legs under the carapace
            for k in range(5):
                yy = -0.036 + 0.008 * k
                p0 = np.array([sx * 0.004, yy, 0.014])
                j1 = p0 + np.array([sx * 0.008, -0.006 + 0.003 * k, -0.006])
                j2 = np.array([sx * (0.012 + 0.002 * k), yy - 0.012 + 0.006 * k, 0.0])
                parts.append(tube(np.stack([p0, j1, j2]), [0.0011, 0.0009, 0.0003], 3, leg, col=C([0.1, 0.5, 1.0], 0, 0, 0.5), caps=(False, True)))
            # five pairs of swimmerets under the tail
            for k in range(5):
                tt = 0.4 + 0.1 * k
                base = np.array([sx * 0.003, np.interp(tt, t, y), np.interp(tt, t, z) - np.interp(tt, t, rd) * 0.9])
                pp = np.stack([base, base + np.array([sx * 0.002, 0.005, -0.006]), base + np.array([sx * 0.003, 0.011, -0.010])])
                parts.append(ribbon(pp, [0.0022, 0.0034, 0.0012], (sx, 0, 0.3), fan, col=C([0.3, 0.7, 1.0], 0, 0, 0.4), double=True))
        # tail fan: telson and four uropods
        tail = cen[-1]
        tdir = core._unit(cen[-1] - cen[-2])
        side = np.array([1.0, 0, 0])
        for a_, ln, wd in ((0.0, 0.019, 0.0045), (-0.45, 0.02, 0.0085), (0.45, 0.02, 0.0085), (-0.95, 0.017, 0.0075), (0.95, 0.017, 0.0075)):
            d = core._unit(tdir * math.cos(a_) + side * math.sin(a_))
            pp = np.stack([tail - tdir * 0.003, tail + d * ln * 0.5, tail + d * ln])
            parts.append(ribbon(pp, [wd * 0.6, wd, wd * (0.2 if a_ == 0 else 0.7)], (0, 0.3, 1), fan, col=C([0.4, 0.7, 1.0], 0, 0, 0.35), double=True))
        p = merge(parts)
        return Item("shrimp_pink", core.ground(p, center_xy=False), MAT, "E", "body 12 cm, antennae trail 17 cm",
                    "Gulf pink shrimp with the dark side spot. A is below 1 everywhere (0.35 to 0.7): treat as translucent if wanted. R: antennae, legs, swimmerets, tail.",
                    "opaque", "base")

    # ------------------------------------------------------------------ spiny lobster

    def lobster_spiny():
        parts = []
        zc = 0.075
        # cephalothorax
        n = 9
        t = np.linspace(0, 1, n)
        y = -0.145 + 0.125 * t
        rx = 0.036 * np.interp(t, [0, 0.1, 0.4, 0.8, 1.0], [0.45, 0.75, 1.0, 1.0, 0.9])
        ru = 0.040 * np.interp(t, [0, 0.1, 0.4, 0.8, 1.0], [0.5, 0.8, 1.0, 1.0, 0.88])
        rd = 0.03 * np.interp(t, [0, 0.1, 0.4, 0.8, 1.0], [0.5, 0.8, 1.0, 1.0, 0.9])
        cen = np.stack([np.zeros(n), y, np.full(n, zc)], 1)
        parts.append(loft(cen, rx, ru, rd, 12, R("lob_cara"), col=C(0, 0, 0, 1), tv=t))
        parts.append(ellipsoid((0, -0.146, zc), (0.016, 0.006, 0.018), 6, 3, R("lob_cara"), rect=(0.6, 0.0, 0.9, 0.2)))
        # abdomen, curving down to the tail fan
        m = 14
        s = np.linspace(0, 1, m)
        ya = -0.022 + 0.17 * s
        za = zc - 0.004 - 0.028 * s ** 2
        segp = 1 - 0.06 * np.maximum(0, np.cos(s * TAU * 6)) ** 8
        rxa = 0.034 * (1 - 0.38 * s) * segp
        rua = 0.034 * (1 - 0.42 * s) * segp
        rda = 0.022 * (1 - 0.35 * s) * segp
        cena = np.stack([np.zeros(m), ya, za], 1)
        parts.append(loft(cena, rxa, rua, rda, 12, R("lob_abd"), col=C(0.25 * s, 0, 0, 1), tv=s))
        fan = R("lob_fan")
        tail = cena[-1]
        tdir = core._unit(cena[-1] - cena[-2])
        for a_, ln, wd in ((0.0, 0.05, 0.03), (-0.5, 0.052, 0.034), (0.5, 0.052, 0.034), (-1.0, 0.045, 0.03), (1.0, 0.045, 0.03)):
            d = core._unit(tdir * math.cos(a_) + np.array([1.0, 0, 0]) * math.sin(a_))
            pp = np.stack([tail - tdir * 0.012, tail + d * ln * 0.5, tail + d * ln])
            parts.append(ribbon(pp, [wd * 0.6, wd, wd * 0.75], (0, 0.3, 1), fan, col=C([0.25, 0.4, 0.6], 0, 0, 1), double=True, cup=0.004))
        legr, antr = R("lob_leg"), R("lob_ant")
        for sx in (-1, 1):
            # horns over the eyes, eyes on stalks
            hb = np.array([sx * 0.014, -0.135, zc + 0.03])
            parts.append(tube(np.stack([hb, hb + np.array([sx * 0.004, -0.018, 0.016]), hb + np.array([sx * 0.006, -0.036, 0.022])]),
                              [0.0055, 0.0035, 0.0005], 5, R("lob_cara"), rect=(0.1, 0.2, 0.4, 0.45), col=C(0, 0, 0, 1), caps=(False, True)))
            parts += eye_ball((sx * 0.024, -0.147, zc + 0.022), 0.006, stalk_from=(sx * 0.016, -0.14, zc + 0.014), stalk_r=0.0035, stalk_reg="lob_leg")
            # antenna: thick spiny base, then the long whip
            a0 = np.array([sx * 0.016, -0.146, zc + 0.004])
            a1 = a0 + np.array([sx * 0.02, -0.03, 0.012])
            a2 = a1 + np.array([sx * 0.012, -0.035, 0.016])
            parts.append(limb([a0, a1, a2], [0.0105, 0.0095, 0.0075], 6, antr, rect=(0, 0, 1, 0.22), sway=(0.0, 0.1), cap_end=False))
            wp = core.spline(np.stack([a2, a2 + np.array([sx * 0.03, -0.08, 0.05]), a2 + np.array([sx * 0.08, -0.17, 0.09]),
                                       a2 + np.array([sx * 0.15, -0.25, 0.10]), a2 + np.array([sx * 0.24, -0.31, 0.08])]), 13)
            tw = np.linspace(0, 1, 13)
            parts.append(tube(wp, 0.0068 * (1 - tw) ** 0.9 + 0.0006, 5, antr, rect=(0, 0.22, 1, 1), col=C(0.1 + 0.9 * tw ** 0.8, 0, 0, 1), caps=(False, True)))
            # antennule
            u0 = np.array([sx * 0.006, -0.15, zc + 0.006])
            for dz, dx in ((0.02, 0.01), (0.004, 0.02)):
                up_ = core.spline(np.stack([u0, u0 + np.array([sx * 0.004, -0.04, 0.008]), u0 + np.array([sx * dx, -0.085, dz])]), 5)
                parts.append(tube(up_, np.linspace(0.0022, 0.0004, 5), 4, legr, col=C(np.linspace(0, 1, 5), 0, 0, 1), caps=(False, True)))
            # five walking legs
            for k in range(5):
                yy = -0.12 + 0.024 * k
                ang = -0.5 + 0.28 * k
                ln = 0.12 - 0.006 * abs(k - 1)
                d = np.array([sx * math.cos(ang), math.sin(ang), 0.0])
                p0 = np.array([sx * 0.022, yy, zc - 0.024])
                j1 = p0 + d * ln * 0.42 + np.array([0, 0, 0.012])
                j2 = j1 + d * ln * 0.36 + np.array([0, 0, -0.02])
                j3 = p0 + d * ln + np.array([0, 0, -(zc - 0.024)])
                parts.append(limb([p0, j1, j2, j3], [0.0065, 0.0055, 0.0042, 0.0008], 5, legr, sway=(0.05, 1.0)))
        # a few spines on the back
        rng = np.random.RandomState(3)
        for i in range(14):
            a = rng.uniform(0.15, math.pi - 0.15)
            tt = rng.uniform(0.15, 0.95)
            base = np.array([0.036 * math.cos(a) * np.interp(tt, t, rx) / 0.036, np.interp(tt, t, y), zc + np.interp(tt, t, ru) * math.sin(a)])
            nrm = core._unit(np.array([math.cos(a), -0.6, math.sin(a)]))
            parts.append(tube(np.stack([base - nrm * 0.002, base + nrm * 0.009]), [0.0028, 0.0003], 4, R("lob_cara"), rect=(0.1, 0.2, 0.4, 0.45),
                              col=C(0, 0, 0, 1), caps=(False, True)))
        p = merge(parts)
        return Item("lobster_spiny", core.ground(p, center_xy=False), MAT, "E", "body 33 cm, antennae reach 40 cm ahead",
                    "Caribbean spiny lobster: horns over the eyes, spotted tail, striped legs. Antenna whips carry R from 0.1 to 1.",
                    "opaque", "base")

    # ------------------------------------------------------------------ echinoderms

    def sea_urchin_long_spined():
        rng = np.random.RandomState(41)
        zc = 0.062
        rt = np.array([0.036, 0.036, 0.027])
        parts = [ellipsoid((0, 0, zc), rt, 12, 6, R("urchin_test"), col=lambda TH, PH: C(0, 0, sstep(0.02, 0.006, np.abs(np.mod(TH / TAU * 5, 1.0) - 0.5)) * (PH > -0.5), 1))]
        parts.append(ellipsoid((0, 0, zc + 0.027), (0.007, 0.007, 0.006), 6, 3, R("urchin_test"), rect=(0, 0.9, 1, 1), col=C(0, 0.6, 0, 1)))
        S = R("urchin_spine")
        nsp = 230
        gold = math.pi * (3 - math.sqrt(5))
        for i in range(nsp):
            zf = 1 - 2 * (i + 0.5) / nsp
            rr = math.sqrt(max(0.0, 1 - zf * zf))
            a = i * gold
            d = np.array([rr * math.cos(a), rr * math.sin(a), zf])
            d = core._unit(d + rng.normal(size=3) * 0.1)
            long_ = i % 3 != 0
            L = rng.uniform(0.11, 0.2) if long_ else rng.uniform(0.03, 0.07)
            if d[2] < -0.2:
                L = min(L, (zc - 0.004) / max(-d[2], 0.2) - 0.03)    # lower spines stop at the sand
                if L < 0.012:
                    continue
            base = np.array([0, 0, zc]) + d * rt * 0.97
            br = 0.0013 if long_ else 0.0009
            a_ = core._unit(np.cross(d, [0.3, 0.2, 0.9]))
            b_ = np.cross(d, a_)
            ring = [base + (a_ * math.cos(q) + b_ * math.sin(q)) * br for q in (0, TAU / 3, 2 * TAU / 3)]
            tip = base + d * L
            V = np.array(ring + [tip])
            tu, tv = S.uv(np.array([0.0, 0.33, 0.66, 0.5]), np.array([0.0, 0.0, 0.0, min(1.0, L / 0.15)]))
            col = np.array([C(0, 0, 0, 1)] * 3 + [C(min(1.0, L / 0.16), 0, 0.2, 1)])
            parts.append(core.Part(V, [[0, 1, 3], [1, 2, 3], [2, 0, 3]], np.stack([tu, tv], 1), col))
        p = merge(parts)
        return Item("sea_urchin_long_spined", core.ground(p, center_xy=False), MAT, "E", "test 7 cm, spines to 20 cm, 40 cm across",
                    "Diadema: black test with blue lines (B = 1) and about 200 needle spines. R is 0 at each spine base and up to 1 at the tip.",
                    "opaque", "base")

    def sea_star_cushion():
        nth, nr = 50, 9
        th = np.linspace(0, TAU, nth + 1)
        rh = np.linspace(0, 1, nr + 1) ** 0.85
        TH, RH = np.meshgrid(th, rh, indexing="ij")
        arm = (0.5 + 0.5 * np.cos(TH * 5)) ** 1.25
        rout = 0.072 + 0.062 * arm
        X, Y = rout * RH * np.cos(TH), rout * RH * np.sin(TH)
        f1, f2, sid = worley((0.5 + X / 0.28) * 21, (0.5 + Y / 0.28) * 21, 392, jitter=0.6)
        Z = 0.056 * (1 - RH ** 2.0) ** 0.75 * (0.75 + 0.25 * arm ** 0.5) + 0.004 + 0.003 * sstep(0.17, 0.07, f1) * (1 - RH ** 3)
        top = surf(np.stack([X, Y, Z], -1), R("star_top"), tu=0.5 + X / 0.28, tv=0.5 + Y / 0.28, col=C(0, 0, 0, 1))
        top.orient(center=(0, 0, -1))
        rh2 = np.array([1.0, 0.55, 0.0])
        TH2, RH2 = np.meshgrid(th, rh2, indexing="ij")
        rout2 = 0.072 + 0.062 * (0.5 + 0.5 * np.cos(TH2 * 5)) ** 1.25
        X2, Y2 = rout2 * RH2 * np.cos(TH2), rout2 * RH2 * np.sin(TH2)
        bot = surf(np.stack([X2, Y2, 0.004 * RH2 ** 2 + 0.0 * X2], -1), R("star_bot"), tu=0.5 + X2 / 0.28, tv=0.5 + Y2 / 0.28, col=C(0, 0, 0, 1))
        bot.orient(center=(0, 0, 1))
        p = merge([top, bot])
        p.calc_normals()
        return Item("sea_star_cushion", core.ground(p), MAT, "E", "25 cm across, 6 cm thick",
                    "Cushion sea star: inflated body, orange with a net of pale knobs. Rigid.", "opaque", "base")

    def sea_cucumber():
        n = 22
        t = np.linspace(0, 1, n)
        y = -0.125 + 0.25 * t
        x = 0.025 * np.sin(t * 3.2 + 0.4)
        rz = 0.032 * np.interp(t, [0, 0.05, 0.2, 0.5, 0.85, 1.0], [0.25, 0.7, 0.95, 1.0, 0.85, 0.2])
        rx = 0.034 * np.interp(t, [0, 0.05, 0.2, 0.5, 0.85, 1.0], [0.3, 0.75, 0.98, 1.0, 0.88, 0.2])
        cen = np.stack([x, y, 0.012 + 0.0 * t], 1)
        sides = 16

        def col(Aa, Sg):
            return C(0, 0.25 * np.sin(Sg * math.pi), 0, 1)

        body = loft(cen, rx, rz, 0.012 * rz / 0.032, sides, R("cuke"), col=col, tv=t, expo=0.9)
        # raise the warts that the texture paints
        uv_u = body.uv[:, 0]
        reg = R("cuke")
        lu = (body.uv[:, 0] * reg.atlas_size - reg.x) / reg.w
        lv = (body.uv[:, 1] * reg.atlas_size - reg.y) / reg.h
        f1, f2, sid = worley(lu * 7, lv * 11, 402, px=7, jitter=0.75)
        topm = 0.5 + 0.5 * np.cos((lu - 0.25) * TAU)
        wart = sstep(0.36, 0.14, f1) * (sid > 0.25) * sstep(0.25, 0.5, topm)
        body.v = body.v + body.n * (0.006 * wart)[:, None]
        body.calc_normals()
        parts = [body]
        # ring of feeding tentacles around the mouth, pressed to the sand
        head = cen[0]
        for k in range(12):
            a = k * TAU / 12
            d = np.array([math.cos(a) * 0.8, -0.6 - 0.4 * abs(math.sin(a)), math.sin(a) * 0.5])
            b0 = head + np.array([math.cos(a) * 0.008, -0.002, 0.006 + math.sin(a) * 0.006])
            tp = np.stack([b0, b0 + d * 0.012, b0 + d * 0.02 + np.array([0, 0, -0.008])])
            tp[:, 2] = np.maximum(tp[:, 2], 0.002)
            parts.append(tube(tp, [0.003, 0.0035, 0.005], 4, R("cuke"), rect=(0.6, 0.0, 0.9, 0.05), col=C([0.2, 0.6, 1.0], [0.3, 0.7, 1.0], 0, 1), caps=(False, True)))
        p = merge(parts)
        return Item("sea_cucumber", core.ground(p, center_xy=False), MAT, "E", "25 cm long, 7 cm wide",
                    "Three rowed sea cucumber: tan with chocolate warts (raised in the mesh), flat pale sole, ring of feeding tentacles (G = 1).",
                    "opaque", "base")

    # ------------------------------------------------------------------ scallop

    def scallop_bay():
        parts = []
        na, nb = 36, 6
        a = np.linspace(-1, 1, na + 1)
        b = np.linspace(0, 1, nb + 1)
        Aa, Bb = np.meshgrid(a, b, indexing="ij")
        span = 1.0

        def valve(dome, rib_amp, flipz):
            phi = Aa * span
            Rv = 0.066 * np.cos(phi) ** 0.75          # near circular outline through the hinge
            rr = Bb * Rv
            X = rr * np.sin(phi) * 1.03
            Y = -rr * np.cos(phi)                       # the margin points toward -Y (the front)
            rib = rib_amp * np.cos(Aa * span / (2 * span) * TAU * 18) * sstep(0.05, 0.35, Bb)
            Z = dome * np.sin(np.clip(Bb, 0, 1) ** 0.75 * math.pi) ** 0.8 * (1 - 0.45 * Aa ** 4) * 0.9 + rib
            Z = Z + dome * 0.35 * (1 - Bb) * Bb * 0
            return X, Y, Z * flipz

        hinge_z = 0.012
        open_ang = 0.42
        # lower (right) valve, lying nearly flat
        X, Y, Z = valve(0.010, 0.0007, -1.0)
        Pl = np.stack([X, Y, Z], -1)
        Ml = core.rot_x(0.08)
        lower = surf(Pl, R("scal_bot"), tu=(a + 1) / 2, tv=b, col=C(0, 0, 0, 1))
        lower.orient(center=(0, -0.03, 0.05))
        lin = surf((Pl + np.array([0, 0, 0.0016]))[::2, :], R("scal_in"), tu=(a[::2] + 1) / 2, tv=b, col=C(0, 0, 0, 1))
        lin.orient(center=(0, -0.03, -0.05))
        # upper (left) valve, opened about the hinge line (X axis)
        X, Y, Z = valve(0.013, 0.0008, 1.0)
        Pu = np.stack([X, Y, Z], -1)
        upper = surf(Pu, R("scal_top"), tu=(a + 1) / 2, tv=b, col=C(0, Bb, 0, 1))
        upper.orient(center=(0, -0.03, -0.05))
        uin = surf((Pu - np.array([0, 0, 0.0016]))[::2, :], R("scal_in"), tu=(a[::2] + 1) / 2, tv=b, col=C(0, Bb[::2], 0, 1))
        uin.orient(center=(0, -0.03, 0.05))
        Mu = core.rot_x(-open_ang)

        def ears(sign, reg, M, g):
            out = []
            for sx in (-1, 1):
                P = np.array([[[0, 0, 0], [sx * 0.012, -0.006, 0.0]], [[sx * 0.016, 0.004, 0.0], [sx * 0.024, -0.016, 0.001 * sign]]], dtype=float)
                e = surf(P, reg, rect=(0.3, 0.0, 0.5, 0.15), col=C(0, 0, 0, 1)).doubled()
                out.append(e.xf(M))
            return out

        # mantle curtain and eyes along both margins
        def mantle(Pv, sign, M, g):
            edge = Pv[:, -1]                  # (na+1, 3) the valve margin
            inner = Pv[:, -2] * 0.45 + edge * 0.55 + np.array([0, 0, -sign * 0.0058])
            lip = edge * 0.985 + np.array([0, 0, -sign * 0.0012])
            st = merge([surf(np.stack([lip[i0:i0 + 13], inner[i0:i0 + 13]], 1), R("scal_mantle"), tu=np.linspace(0, 1, 13), tv=[1.0, 0.0],
                             col=C(0, g, 0, 1)).doubled() for i0 in (0, 12, 24)])
            out = [st.xf(M)]
            E = R("scal_eye")
            for i in range(2, na - 1, 2):
                c0 = lip[i] * 0.55 + inner[i] * 0.45 + core._unit(lip[i] - Pv[i, -3]) * 0.0012
                dirv = core._unit(lip[i] - inner[i] + np.array([0, 0, -sign * 0.002]))
                eye = ellipsoid((0, 0, 0), (0.0014, 0.0014, 0.0014), 5, 3, E, col=C(0, g, 1.0, 1))
                out.append(eye.xf(core.basis_from(dirv), c0).xf(M))
                # a sensory tentacle between the eyes
                c1 = lip[i + 1] * 0.5 + inner[i + 1] * 0.5
                d1 = core._unit(lip[i + 1] - inner[i + 1])
                tri = core.Part(np.array([c1 - np.array([0.0006, 0, 0]), c1 + np.array([0.0006, 0, 0]), c1 + d1 * 0.006 + np.array([0, 0, -sign * 0.001])]),
                                [[0, 1, 2]], np.stack(R("scal_mantle").uv(np.array([0.1, 0.12, 0.11]), np.array([0.3, 0.3, 0.9])), 1),
                                np.array([C(0.2, g, 0, 1), C(0.2, g, 0, 1), C(1.0, g, 0, 1)])).doubled()
                out.append(tri.xf(M))
            return out

        # the animal inside: pale adductor muscle and body, seen through the gape
        parts.append(ellipsoid((0, -0.03, 0.0075), (0.019, 0.02, 0.0085), 10, 4, R("scal_in"), rect=(0.35, 0.3, 0.75, 0.6), col=C(0, 0.3, 0, 1)))
        parts += [lower.xf(Ml), lin.xf(Ml)] + ears(-1, R("scal_bot"), Ml, 0) + mantle(Pl, -1.0, Ml, 0.0)
        parts += [upper.xf(Mu), uin.xf(Mu)] + ears(1, R("scal_top"), Mu, 0.1) + mantle(Pu, 1.0, Mu, 0.8)
        p = merge(parts)
        return Item("scallop_bay", core.ground(p), MAT, "E", "7 cm across, gaping 2.5 cm",
                    "Bay scallop, open: ribbed valves, mantle curtains with a row of blue eyes on each (B = 1) and small tentacles. G is 0 at the hinge and 1 at the upper valve margin, to clap it shut.",
                    "opaque", "base")

    # ------------------------------------------------------------------ cephalopods

    def octopus_common():
        rng = np.random.RandomState(51)
        parts = []
        # mantle and head in one loft, back to front
        yb = np.array([0.125, 0.115, 0.09, 0.055, 0.025, 0.005, -0.012, -0.03, -0.045, -0.052])
        rx = np.array([0.0, 0.028, 0.046, 0.052, 0.044, 0.033, 0.035, 0.036, 0.024, 0.0])
        ru = np.array([0.0, 0.026, 0.044, 0.052, 0.046, 0.032, 0.03, 0.03, 0.02, 0.0])
        rd = np.array([0.0, 0.02, 0.032, 0.036, 0.034, 0.028, 0.026, 0.026, 0.02, 0.0])
        cz = np.array([0.05, 0.052, 0.056, 0.058, 0.054, 0.048, 0.046, 0.042, 0.036, 0.034])
        cen = np.stack([np.zeros(10), yb, cz], 1)
        tn = (yb[0] - yb) / (yb[0] - yb[-1])

        def col(Aa, Sg):
            return C(0, np.sin(np.clip(Sg / 0.55, 0, 1) * math.pi) ** 1.2, 0, 1)

        body = loft(cen[::-1], rx[::-1], ru[::-1], rd[::-1], 14, R("octo_skin"), col=None, tv=tn[::-1])
        g = np.sin(np.clip((body.v[:, 1] - 0.0) / 0.125, 0, 1) * math.pi) ** 1.2
        body.col(g=g)
        parts.append(body)
        for sx in (-1, 1):
            e = ellipsoid((0, 0, 0), (0.012, 0.014, 0.012), 8, 4, R("octo_skin"), rect=(0.1, 0.1, 0.3, 0.3))
            parts.append(e.xf(t=(sx * 0.023, -0.022, 0.066)))
            # eye with the slit pupil, set into the outer side of the bump
            parts.append(eye_dome((sx * 0.0305, -0.024, 0.0685), (sx * 1.0, -0.25, 0.25), 0.0085, "octo_eye", squash=0.5))
        # eight arms: out along the sand, then curling
        A_ = R("octo_arm")
        for k in range(8):
            a0 = math.pi * (1.5 + (k - 3.5) * 0.235) + rng.uniform(-0.06, 0.06)       # fan around the front and sides
            L = rng.uniform(0.2, 0.27)
            n = 16
            s = np.linspace(0, 1, n)
            curl_dir = 1 if (k % 2 == 0) else -1
            turn = curl_dir * (0.6 * s + 4.6 * sstep(0.35, 1.0, s) ** 1.6) + 0.5 * np.sin(s * 5 + k)
            ang = a0 + turn
            step = L / (n - 1) * (1 - 0.35 * s)
            pts = np.zeros((n, 3))
            pts[0] = (0.022 * math.cos(a0), -0.02 + 0.022 * math.sin(a0), 0.03)
            for i in range(1, n):
                pts[i] = pts[i - 1] + step[i] * np.array([math.cos(ang[i]), math.sin(ang[i]), 0.0])
            rad = 0.0125 * (1 - s) ** 1.15 + 0.0012
            pts[:, 2] = rad * 0.85 + 0.022 * (1 - sstep(0.0, 0.18, s)) + 0.012 * sstep(0.75, 1.0, s) * (k % 3 == 0)
            parts.append(tube(pts, rad, 6, A_, col=C(s ** 1.1, 0, 0, 1), up=(0, 0, 1), caps=(False, True), squash=0.9))
        p = merge(parts)
        return Item("octopus_common", core.ground(p, center_xy=False), MAT, "E", "27 cm across the curled arms, mantle 12 cm",
                    "Common octopus in a den pose: arms curled on the sand, suckers underneath. G = 1 on the mantle for breathing, R runs down each arm.",
                    "opaque", "base")

    def squid_reef():
        parts = []
        n = 12
        t = np.linspace(0, 1, n)
        y = 0.105 - 0.125 * t
        rx = 0.0235 * np.interp(t, [0, 0.08, 0.3, 0.7, 0.95, 1.0], [0.0, 0.35, 0.75, 1.0, 0.95, 0.85])
        rz = 0.0175 * np.interp(t, [0, 0.08, 0.3, 0.7, 0.95, 1.0], [0.0, 0.35, 0.75, 1.0, 0.95, 0.85])
        cen = np.stack([np.zeros(n), y, 0.002 * np.sin(t * 3)], 1)
        parts.append(loft(cen[::-1], rx[::-1], rz[::-1], rz[::-1] * 0.9, 12, R("squid"), col=C(0, 0.4 * t[::-1], 1.0, 0.6), tv=(t * 0.78)[::-1]))
        # head
        hy = np.array([-0.016, -0.026, -0.04, -0.052, -0.058])
        hrx = np.array([0.016, 0.019, 0.02, 0.014, 0.008])
        hrz = np.array([0.013, 0.015, 0.015, 0.011, 0.007])
        hc = np.stack([np.zeros(5), hy, np.zeros(5)], 1)
        parts.append(loft(hc[::-1], hrx[::-1], hrz[::-1], None, 10, R("squid"), col=C(0, 0, 0.5, 0.7), tv=np.linspace(1.0, 0.8, 5)))
        for sx in (-1, 1):
            parts.append(eye_dome((sx * 0.0175, -0.038, 0.002), (sx * 1.0, -0.1, 0.05), 0.0092, "squid_eye", squash=0.5, n=10))
            # fin along the mantle
            m = 11
            s = np.linspace(0, 1, m)
            fy = 0.1 - 0.105 * s
            frx = np.interp(fy, y[::-1], rx[::-1])
            wid = 0.021 * np.sin(s * math.pi) ** 0.55 + 0.001
            base = np.stack([sx * frx * 0.92, fy, np.zeros(m)], 1)
            wave = 0.004 * np.sin(s * TAU * 1.6 + (0 if sx > 0 else 1.0))
            edge = base + np.stack([sx * wid, np.zeros(m), wave], 1)
            mid = (base + edge) / 2 + np.stack([np.zeros(m), np.zeros(m), wave * 0.3], 1)
            cc = np.stack([np.tile(C(0, 0, 0.6, 0.5), (m, 1)), np.tile(C(0.5, 0, 0.3, 0.35), (m, 1)), np.tile(C(1.0, 0, 0.2, 0.25), (m, 1))], 0)
            parts.append(surf(np.stack([base, mid, edge], 0), R("squid_fin"), tu=[0.0, 0.5, 1.0], tv=s, col=cc).doubled())
        # eight arms and two longer tentacles, held together in a point
        for k in range(10):
            a = k * TAU / 10 + 0.3
            tent = k in (2, 7)
            L = 0.085 if tent else 0.062
            b0 = np.array([0.006 * math.cos(a), -0.056, 0.005 * math.sin(a)])
            m = 6
            s = np.linspace(0, 1, m)
            spread = 0.012 * np.sin(s * math.pi) ** 0.8 * (0.6 if tent else 1.0)
            pts = b0[None] + np.stack([spread * math.cos(a), -L * s, spread * math.sin(a) + 0.006 * s ** 2], 1)
            rad = (0.0032 if not tent else 0.0022) * (1 - s) ** 0.8 + 0.0004
            if tent:
                rad[-2] *= 2.2
            parts.append(tube(pts, rad, 4, R("squid"), rect=(0.0, 0.8, 1.0, 1.0), col=C(s, 0, 0.3, 0.6), caps=(False, True)))
        p = merge(parts)
        return Item("squid_reef", core.centered(p), MAT, "E", "25 cm long with arms, 8 cm across the fins",
                    "Caribbean reef squid, swimming. B = 1 over the mantle for color flashes, R on the fin edges and arm tips, A 0.25 to 0.8 (translucent if wanted). Origin at the center.",
                    "opaque", "center")

    shells = define_shells(A)
    by = dict(shells)
    return [("crab_blue", crab_blue), ("crab_stone", crab_stone), ("crab_spider_decorator", crab_spider_decorator),
            ("shrimp_pink", shrimp_pink), ("conch_queen", by["conch_queen"]), ("conch_fighting", by["conch_fighting"]),
            ("whelk_lightning", by["whelk_lightning"]), ("lobster_spiny", lobster_spiny),
            ("sea_urchin_long_spined", sea_urchin_long_spined), ("sea_star_cushion", sea_star_cushion),
            ("sea_cucumber", sea_cucumber), ("scallop_bay", scallop_bay), ("octopus_common", octopus_common),
            ("squid_reef", squid_reef)]
