"""Atlas regions for the Gulf boats, channel marker and crab trap buoy. The atlas has alpha (nets only)."""
import math

import numpy as np

from .core import F, fbm, vnoise, hash1, smoothstep, mixc, rng

RUST = (0.44, 0.24, 0.12)
RUST_D = (0.28, 0.14, 0.08)


def _streaks(U, V, seed, n=40, top=True):
    """Vertical run-off streaks that start at random heights and fade downward."""
    col = np.floor(U * n)
    hh = hash1(col.astype(np.int64), seed)
    start = 0.55 + 0.45 * hash1(col.astype(np.int64), seed + 1)
    fx = U * n - col
    w = np.exp(-((fx - 0.5) / (0.12 + 0.2 * hh)) ** 2)
    fall = np.clip((start - V) / 0.7, 0, 1) * (V < start)
    return w * (1 - fall) * (V < start) * (hh > 0.45)


def paint_gelcoat(base, seed, scum=0.0):
    def paint(U, V, R):
        n = fbm(U * 5, V * 5, 4, seed)
        col = np.asarray(base, dtype=F) * (0.95 + 0.07 * n)[..., None]
        st = _streaks(U, V, seed + 1, 30) * 0.12
        col = mixc(col, (0.55, 0.52, 0.45), st)
        height = 0.0
        if scum > 0:
            col = mixc(col, (0.42, 0.44, 0.30), smoothstep(0.75, 1.0, V + 0.15 * (n - 0.5)) * scum)
            # lifting strakes along the bottom of a planing hull
            st2 = np.maximum(np.exp(-((V - 0.36) / 0.022) ** 2), np.exp(-((V - 0.66) / 0.022) ** 2))
            col = col * (1 - 0.18 * st2)[..., None]
            height = 0.012 * st2
        return dict(color=col, height=height, rough=0.22 + 0.2 * n, ao=1.0)

    return paint


def paint_topsides(base, seed, stripe=None, boot=None, band=None, rust=0.0, plates=0):
    """Hull side: U along the boat, V from the waterline (0) to the rail (1)."""
    def paint(U, V, R):
        n = fbm(U * 14, V * 4, 4, seed)
        col = np.asarray(base, dtype=F) * (0.93 + 0.1 * n)[..., None]
        height = np.zeros_like(U)
        if plates:
            px = np.abs((U * plates) % 1.0 - 0.5)
            seam = np.exp(-((0.5 - px) / 0.012) ** 2) + np.exp(-((V - 0.52) / 0.012) ** 2)
            col = col * (1 - 0.12 * np.clip(seam, 0, 1))[..., None]
            height = height - 0.002 * np.clip(seam, 0, 1)
        if band is not None:
            m = smoothstep(0.84, 0.86, V)
            col = mixc(col, np.asarray(band, dtype=F) * (0.9 + 0.2 * n)[..., None], m)
            col = mixc(col, (0.90, 0.90, 0.86), smoothstep(0.955, 0.965, V))
        if stripe is not None:
            col = mixc(col, stripe, ((V > 0.78) & (V < 0.84)).astype(F))
        if boot is not None:
            col = mixc(col, boot, (V < 0.09).astype(F))
        if rust > 0:
            st = _streaks(U, V, seed + 3, 46)
            blot = smoothstep(0.6, 0.8, fbm(U * 40, V * 9, 4, seed + 4))
            r = np.clip(st * (0.15 + 0.9 * blot) + 0.4 * blot * smoothstep(0.7, 1.0, V), 0, 1) * rust
            col = mixc(col, RUST, r)
            col = mixc(col, RUST_D, np.clip(r - 0.6, 0, 1))
        grime = smoothstep(0.22, 0.0, V + 0.08 * (n - 0.5))
        col = mixc(col, (0.36, 0.38, 0.28), 0.55 * grime)
        return dict(color=col, height=height, rough=0.35 + 0.3 * n + 0.2 * grime, ao=1.0)

    return paint


def paint_bottom(base, seed):
    """Antifouling paint with slime and barnacles. V = 1 is the waterline."""
    def paint(U, V, R):
        n = fbm(U * 10, V * 6, 5, seed)
        col = np.asarray(base, dtype=F) * (0.72 + 0.45 * n)[..., None]
        slime = smoothstep(0.55, 1.0, V + 0.3 * (n - 0.5))
        col = mixc(col, (0.20, 0.30, 0.16), 0.6 * slime)
        barn = smoothstep(0.86, 0.92, vnoise(U * 260, V * 110, seed + 2)) * smoothstep(0.45, 0.8, fbm(U * 6, V * 4, 3, seed + 3))
        col = mixc(col, (0.58, 0.56, 0.48), 0.7 * barn)
        wear = smoothstep(0.7, 0.85, fbm(U * 5, V * 12, 3, seed + 5))
        col = mixc(col, np.asarray(base, dtype=F) * 0.45, 0.4 * wear)
        return dict(color=col, height=0.004 * barn + 0.002 * n, rough=0.85, ao=1 - 0.2 * slime)

    return paint


def paint_deck(base, seed, planks=0, wear=0.3):
    def paint(U, V, R):
        n = fbm(U * 8, V * 8, 4, seed)
        col = np.asarray(base, dtype=F) * (0.85 + 0.25 * n)[..., None]
        height = 0.001 * n
        if planks:
            fy = V * planks
            t = fy - np.floor(fy)
            tone = hash1(np.floor(fy).astype(np.int64), seed + 1)
            col = col * (0.85 + 0.25 * tone)[..., None]
            gap = np.clip(1 - np.minimum(t, 1 - t) / 0.07, 0, 1)
            col = col * (1 - 0.75 * gap)[..., None]
            height = height - 0.004 * gap
        w = smoothstep(0.55, 0.8, fbm(U * 4, V * 4, 4, seed + 2)) * wear
        col = mixc(col, (0.50, 0.47, 0.42), w)
        return dict(color=col, height=height, rough=0.8)

    return paint


def paint_house(seed, rust=0.5):
    def paint(U, V, R):
        n = fbm(U * 6, V * 6, 4, seed)
        col = np.asarray((0.90, 0.90, 0.86), dtype=F) * (0.9 + 0.12 * n)[..., None]
        px = np.abs((U * 5) % 1.0 - 0.5)
        seam = np.exp(-((0.5 - px) / 0.02) ** 2)
        col = col * (1 - 0.15 * seam)[..., None]
        st = _streaks(U, V, seed + 1, 34)
        col = mixc(col, RUST, np.clip(st * rust * (0.4 + 0.9 * fbm(U * 20, V * 5, 3, seed + 2)), 0, 1))
        col = mixc(col, (0.40, 0.42, 0.34), smoothstep(0.15, 0.0, V) * 0.4)
        return dict(color=col, height=-0.002 * seam, rough=0.6 + 0.2 * n)

    return paint


def paint_port(seed, frame=(0.90, 0.90, 0.86), round_=0.18):
    def paint(U, V, R):
        dx = np.abs(U - 0.5) * 2
        dy = np.abs(V - 0.5) * 2
        d = (dx ** 4 + dy ** 4) ** 0.25
        glass = (d < 0.78).astype(F)
        g = mixc((0.03, 0.05, 0.07), (0.20, 0.30, 0.36), np.clip(0.2 + 0.7 * V + 0.3 * (fbm(U * 2, V * 2, 2, seed) - 0.5), 0, 1))
        col = mixc(np.asarray(frame, dtype=F) * np.ones(U.shape + (3,), dtype=F), g, glass)
        return dict(color=col, height=0.006 * (1 - glass), rough=0.5 - 0.42 * glass)

    return paint


def paint_metal(base, seed, rust=0.0, rough=0.4, metal=0.6):
    def paint(U, V, R):
        n = fbm(U * 3, V * 30, 4, seed)
        col = np.asarray(base, dtype=F) * (0.85 + 0.25 * n)[..., None]
        m = np.full_like(U, metal)
        rr = np.full_like(U, rough) + 0.15 * (n - 0.5)
        if rust > 0:
            r = smoothstep(0.5, 0.75, fbm(U * 4, V * 24, 4, seed + 1)) * rust
            band = np.exp(-(((V * 6) % 1.0 - 0.5) / 0.08) ** 2) * rust
            r = np.clip(r + band * 0.8, 0, 1)
            col = mixc(col, RUST, r)
            m = m * (1 - r)
            rr = rr + 0.4 * r
        return dict(color=col, rough=rr, metal=m)

    return paint


def paint_flat(base, seed, var=0.08, rough=0.7, metal=0.0):
    def paint(U, V, R):
        n = fbm(U * 6, V * 6, 4, seed)
        return dict(color=np.asarray(base, dtype=F) * (1 - var + 2 * var * n)[..., None], rough=rough, metal=metal)

    return paint


def paint_engine(U, V, R):
    """Outboard cowling: U wraps, V from the bottom of the cowl to the top."""
    n = fbm(U * 4, V * 4, 3, 61)
    col = np.asarray((0.10, 0.10, 0.11), dtype=F) * (0.9 + 0.3 * n)[..., None]
    stripe = ((V > 0.52) & (V < 0.60)).astype(F)
    col = mixc(col, (0.78, 0.80, 0.82), stripe)
    col = mixc(col, (0.75, 0.10, 0.08), ((V > 0.60) & (V < 0.63)).astype(F))
    vent = ((V > 0.8) & (V < 0.9) & (np.abs((U * 8) % 1 - 0.5) < 0.3)).astype(F)
    col = col * (1 - 0.6 * vent)[..., None]
    return dict(color=col, rough=0.28 + 0.1 * n, metal=0.1)


def paint_sail(seed, jib=False):
    """Sail cloth: U from luff to leech, V from foot to head."""
    def paint(U, V, R):
        n = fbm(U * 6, V * 10, 4, seed)
        col = np.asarray((0.93, 0.92, 0.87), dtype=F) * (0.93 + 0.09 * n)[..., None]
        npan = 11
        fy = V * npan + 0.25 * (U - 0.5)
        t = fy - np.floor(fy)
        seam = np.exp(-(np.minimum(t, 1 - t) / 0.03) ** 2)
        tone = hash1(np.floor(fy).astype(np.int64), seed + 1)
        col = col * (0.97 + 0.04 * tone - 0.07 * seam)[..., None]
        height = 0.002 * seam
        if not jib:
            for vb in (0.30, 0.48, 0.66, 0.84):  # batten pockets run in from the leech
                b = np.exp(-((V - vb - 0.04 * (U - 1)) / 0.006) ** 2) * (U > 0.35)
                col = col * (1 - 0.14 * b)[..., None]
                height = height + 0.003 * b
            for vb in (0.16, 0.30):  # reef points
                dots = (np.abs(V - vb) < 0.006) & (np.abs((U * 12) % 1 - 0.5) < 0.08)
                col = col * (1 - 0.4 * dots)[..., None]
            # class insignia high in the sail
            du, dv = (U - 0.45) / 0.09, (V - 0.74) / 0.035
            ring = np.abs(np.sqrt(du * du + dv * dv) - 0.8) < 0.14
            col = mixc(col, (0.10, 0.18, 0.42), ring.astype(F) * 0.9)
            col = mixc(col, (0.86, 0.86, 0.84), (U < 0.03).astype(F))
        else:
            # sun cover strip on leech and foot of a furling jib
            uvs = ((U > 0.945) | (V < 0.035)).astype(F)
            col = mixc(col, (0.12, 0.22, 0.46), uvs)
            col = mixc(col, (0.86, 0.86, 0.84), (U < 0.035).astype(F))
        for (cu, cv) in ((0.0, 0.0), (1.0, 0.0), (0.0, 1.0)):
            d = np.sqrt(((U - cu) * 1.0) ** 2 + ((V - cv) * 2.0) ** 2)
            col = col * (1 - 0.10 * smoothstep(0.22, 0.05, d))[..., None]
        stain = smoothstep(0.6, 0.85, fbm(U * 3, V * 5, 4, seed + 3))
        col = mixc(col, (0.78, 0.74, 0.62), 0.25 * stain)
        return dict(color=col, alpha=1.0, height=height, rough=0.75)

    return paint


def paint_net(seed):
    """Trawl net hanging in folds: fine diamond mesh, gathered strands, a float line along the top."""
    def paint(U, V, R):
        n = fbm(U * 5, V * 5, 4, seed)
        gather = 1.0 + 1.6 * smoothstep(0.3, 1.0, V)
        k = 64
        a = np.abs(((U * gather + V * 0.8) * k + 2 * n) % 1.0 - 0.5)
        b = np.abs(((U * gather - V * 0.8) * k + 2 * n) % 1.0 - 0.5)
        cord = np.maximum(np.clip((0.17 - a) / 0.08, 0, 1), np.clip((0.17 - b) / 0.08, 0, 1))
        strand = fbm(U * 46 * gather + 3 * n, V * 1.6, 3, seed + 1)
        fold = smoothstep(0.44, 0.56, strand + 0.20 * V)
        hole = smoothstep(0.62, 0.72, fbm(U * 7, V * 5, 3, seed + 4))
        alpha = np.maximum(cord * (1 - 0.8 * hole), fold)
        col = mixc((0.06, 0.16, 0.11), (0.15, 0.30, 0.20), np.clip(n + 0.25 * fold, 0, 1))
        col = mixc(col, (0.03, 0.08, 0.06), 0.5 * fold * (1 - strand))
        chafe = smoothstep(0.14, 0.0, V) * smoothstep(0.35, 0.6, fbm(U * 40, V * 40, 3, seed + 2) + 0.3)
        col = mixc(col, (0.55, 0.44, 0.14), chafe)
        alpha = np.maximum(alpha, chafe)
        rope = np.clip((0.010 - np.abs(V - 0.98)) / 0.005, 0, 1)
        fl = np.clip(1 - (((U * 14) % 1.0 - 0.5) / 0.16) ** 2 - ((V - 0.972) / 0.02) ** 2, 0, 1)
        col = mixc(col, (0.26, 0.22, 0.16), rope)
        col = mixc(col, (0.80, 0.38, 0.10), (fl > 0.3).astype(F))
        alpha = np.maximum(alpha, np.maximum(rope, (fl > 0.3).astype(F)))
        return dict(color=col, alpha=alpha, height=0.003 * cord, rough=0.9)

    return paint


def paint_door(U, V, R):
    """Otter board (trawl door): planks with steel straps and a rusty shoe."""
    fy = V * 6
    t = fy - np.floor(fy)
    n = fbm(U * 8, V * 30, 4, 71)
    col = np.asarray((0.42, 0.33, 0.24), dtype=F) * (0.7 + 0.5 * n + 0.15 * hash1(np.floor(fy).astype(np.int64), 72))[..., None]
    gap = np.clip(1 - np.minimum(t, 1 - t) / 0.06, 0, 1)
    col = col * (1 - 0.6 * gap)[..., None]
    strap = ((np.abs(U - 0.2) < 0.03) | (np.abs(U - 0.8) < 0.03) | (V < 0.1) | (np.abs(U - 0.5) < 0.025)).astype(F)
    sc = mixc(RUST_D, RUST, fbm(U * 20, V * 20, 3, 73))
    col = mixc(col, sc, strap)
    return dict(color=col, height=0.004 * strap - 0.003 * gap, rough=0.85, metal=0.2 * strap)


def paint_piling(U, V, R):
    """Channel marker pile: V 0 = 3 m under water, the waterline sits at V = 3/7.2."""
    circ, hm = R.size_m
    z = V * hm - 3.0
    n = fbm(U * 6, V * 40, 5, 81, px=6)
    grain = vnoise(U * 40, V * 12, 82, px=40)
    wood = mixc((0.26, 0.20, 0.15), (0.48, 0.40, 0.31), np.clip(0.2 + 0.7 * n + 0.25 * (grain - 0.5), 0, 1))
    crack = smoothstep(0.7, 0.85, vnoise(U * 30, V * 8 + n, 83, px=30))
    wood = wood * (1 - 0.4 * crack)[..., None]
    sun = smoothstep(1.0, 4.0, z)
    wood = mixc(wood, (0.56, 0.53, 0.48), 0.6 * sun)
    guano = smoothstep(3.3, 4.1, z + 0.6 * (fbm(U * 8, V * 14, 3, 84, px=8) - 0.5))
    wood = mixc(wood, (0.88, 0.87, 0.82), 0.8 * guano)
    # tide zone: dark algae, then a band of barnacles and oysters, then soft growth below
    tide = smoothstep(0.9, 0.2, z) * smoothstep(-0.5, 0.0, z)
    col = mixc(wood, (0.10, 0.12, 0.08), 0.85 * tide)
    barn = smoothstep(0.35, -0.1, z) * smoothstep(-1.3, -0.5, z + 0.5 * (n - 0.5))
    bn = smoothstep(0.45, 0.65, fbm(U * 48, V * 300, 3, 85, px=48))
    col = mixc(col, mixc((0.50, 0.48, 0.42), (0.80, 0.78, 0.70), bn), barn * (0.5 + 0.5 * bn))
    deep = smoothstep(-0.6, -1.4, z)
    growth = mixc((0.16, 0.22, 0.14), (0.34, 0.26, 0.20), fbm(U * 6, V * 30, 4, 86, px=6))
    col = mixc(col, growth, 0.9 * deep)
    height = 0.012 * barn * bn - 0.006 * crack * (1 - barn) + 0.006 * deep * n
    return dict(color=col, height=height, rough=0.9, ao=1 - 0.3 * crack)


GLYPHS = {
    "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
    "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
    "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
}


def _glyph(U, V, ch, cx, cy, w, h):
    g = GLYPHS[ch]
    gx = (U - (cx - w / 2)) / w * 5
    gy = ((cy + h / 2) - V) / h * 7
    ix = np.clip(np.floor(gx).astype(np.int64), 0, 4)
    iy = np.clip(np.floor(gy).astype(np.int64), 0, 6)
    tab = np.array([[int(c) for c in row] for row in g], dtype=F)
    inside = (gx >= 0) & (gx < 5) & (gy >= 0) & (gy < 7)
    return tab[iy, ix] * inside


def paint_daymark(kind):
    def paint(U, V, R):
        n = fbm(U * 5, V * 5, 4, 91)
        if kind == "red":
            base, edge, ch = (0.74, 0.10, 0.08), (0.52, 0.05, 0.05), "4"
            # triangle: apex at the top center
            dl = (U * 0.96 - (V - 0.04) * 0.5) / 1.082
            dr = ((1 - U) * 0.96 - (V - 0.04) * 0.5) / 1.082
            border = np.minimum(np.minimum(dl, dr), V - 0.04) < 0.06
            col = mixc(base, edge, border.astype(F))
            col = mixc(col, (0.95, 0.95, 0.92), _glyph(U, V, ch, 0.5, 0.34, 0.2, 0.3))
        else:
            base, edge, ch = (0.10, 0.46, 0.22), (0.05, 0.30, 0.14), "3"
            border = np.minimum(np.minimum(U, 1 - U), np.minimum(V, 1 - V)) < 0.08
            col = mixc(base, edge, border.astype(F))
            col = mixc(col, (0.95, 0.95, 0.92), _glyph(U, V, ch, 0.5, 0.5, 0.3, 0.46))
        col = col * (0.9 + 0.15 * n)[..., None]
        col = mixc(col, (0.88, 0.87, 0.82), smoothstep(0.55, 0.8, fbm(U * 7, V * 3, 3, 92) + 0.3 * V - 0.15) * 0.35)
        return dict(color=col, rough=0.5)

    return paint


def paint_buoy(U, V, R):
    n = fbm(U * 6, V * 8, 4, 95, px=6)
    col = np.asarray((0.92, 0.91, 0.86), dtype=F) * (0.9 + 0.12 * n)[..., None]
    col = mixc(col, (0.90, 0.36, 0.08), ((V > 0.55) & (V < 0.8)).astype(F))
    col = mixc(col, (0.28, 0.34, 0.20), smoothstep(0.42, 0.2, V + 0.1 * (n - 0.5)) * 0.75)
    pit = smoothstep(0.7, 0.8, vnoise(U * 40, V * 60, 96, px=40))
    col = col * (1 - 0.2 * pit)[..., None]
    return dict(color=col, height=-0.002 * pit, rough=0.9)


def define(atlas):
    A = atlas.add
    A("gelcoat", 256, 256, paint_gelcoat((0.93, 0.93, 0.90), 1), size_m=(3, 3))
    A("gelcoat_bottom", 512, 192, paint_gelcoat((0.90, 0.90, 0.86), 2, scum=0.7), size_m=(7, 1.4))
    A("hull_navy", 768, 160, paint_topsides((0.07, 0.13, 0.26), 3, boot=(0.92, 0.92, 0.88)), size_m=(7, 1.0))
    A("hull_work", 1024, 256, paint_topsides((0.90, 0.90, 0.85), 4, band=(0.10, 0.34, 0.24), boot=(0.10, 0.10, 0.10), rust=0.9,
                                             plates=9), size_m=(15, 3.0))
    A("hull_sail", 768, 160, paint_topsides((0.94, 0.94, 0.91), 5, stripe=(0.10, 0.22, 0.46), boot=(0.10, 0.22, 0.46)),
      size_m=(9, 1.1))
    A("bottom_red", 768, 256, paint_bottom((0.50, 0.16, 0.12), 6), size_m=(15, 2.0))
    A("bottom_blue", 512, 192, paint_bottom((0.10, 0.20, 0.36), 7), size_m=(9, 1.5))
    A("deck_work", 256, 256, paint_deck((0.36, 0.44, 0.40), 8, wear=0.5), size_m=(4, 4))
    A("deck_teak", 256, 256, paint_deck((0.62, 0.46, 0.30), 9, planks=18, wear=0.2), size_m=(2, 2))
    A("nonskid", 128, 128, paint_deck((0.88, 0.88, 0.84), 10, wear=0.15), size_m=(2, 2))
    A("house_work", 256, 256, paint_house(11), size_m=(3, 2.4))
    A("port", 128, 128, paint_port(12), size_m=(0.7, 0.7))
    A("port_dark", 128, 128, paint_port(13, frame=(0.10, 0.10, 0.10)), size_m=(0.7, 0.7))
    A("steel_white", 64, 512, paint_metal((0.88, 0.88, 0.84), 14, rust=0.38, rough=0.55, metal=0.2), size_m=(0.4, 10))
    A("steel_rust", 128, 128, paint_metal((0.36, 0.30, 0.26), 15, rust=1.0, rough=0.7, metal=0.3), size_m=(1, 1))
    A("alu", 32, 256, paint_metal((0.80, 0.81, 0.82), 16, rough=0.32, metal=0.6), size_m=(0.1, 2))
    A("bronze", 64, 64, paint_metal((0.62, 0.46, 0.22), 17, rough=0.4, metal=0.7), size_m=(0.3, 0.3))
    A("rubber", 64, 64, paint_flat((0.05, 0.05, 0.05), 18, var=0.3, rough=0.85), size_m=(0.5, 0.5))
    A("engine", 128, 256, paint_engine, size_m=(1.4, 0.7), wrap_u=True)
    A("engine_mid", 64, 128, paint_flat((0.16, 0.16, 0.17), 19, var=0.15, rough=0.4, metal=0.3), size_m=(0.3, 0.6))
    A("canvas", 128, 128, paint_flat((0.07, 0.12, 0.24), 20, var=0.12, rough=0.9), size_m=(2, 2))
    A("cushion", 64, 64, paint_flat((0.90, 0.89, 0.84), 21, var=0.05, rough=0.6), size_m=(1, 1))
    A("sail_main", 384, 768, paint_sail(22), size_m=(3.6, 10.5))
    A("sail_jib", 320, 640, paint_sail(23, jib=True), size_m=(3.8, 10.5))
    A("net", 512, 512, paint_net(24), size_m=(4, 6), ss=2)
    A("rope", 16, 256, paint_flat((0.20, 0.17, 0.13), 25, var=0.3, rough=0.9), size_m=(0.03, 3))
    A("door", 192, 128, paint_door, size_m=(2.2, 1.1))
    A("piling", 128, 1024, paint_piling, size_m=(1.1, 7.2), wrap_u=True)
    A("daymark_red", 256, 256, paint_daymark("red"), size_m=(0.95, 0.95))
    A("daymark_green", 256, 256, paint_daymark("green"), size_m=(0.9, 0.9))
    A("buoy", 128, 256, paint_buoy, size_m=(0.45, 0.32), wrap_u=True)
    A("lens_red", 32, 32, paint_flat((0.85, 0.10, 0.08), 26, var=0.1, rough=0.15), size_m=(0.1, 0.1))
    A("lens_green", 32, 32, paint_flat((0.10, 0.75, 0.30), 27, var=0.1, rough=0.15), size_m=(0.1, 0.1))
    A("lens_white", 32, 32, paint_flat((0.95, 0.95, 0.85), 28, var=0.05, rough=0.15), size_m=(0.1, 0.1))
