"""Atlas regions for the beach houses: siding, metal roof, wood, stucco, windows, shutters. Opaque atlas.

Directional materials (lap siding, standing seam roof, decking) get thin regions: the texture repeats along one
axis and is nearly constant along the other, so walls can stretch across it without tiling.
"""
import math

import numpy as np

from .core import F, fbm, vnoise, hash1, smoothstep, mixc

SIDING_H = 4.48      # meters of wall height covered by a siding region (32 boards of 14 cm)
ROOF_W = 20.0        # meters of eave length covered by a roof region (50 seams of 40 cm)
ROOF_V = 9.0         # meters of slope length covered by a roof region
DECK_W = 3.36        # meters across the planks (24 boards of 14 cm)


def paint_siding(base, seed, dirt=0.25):
    def paint(U, V, R):
        nb = 32
        fy = V * nb
        row = np.floor(fy)
        t = fy - row  # 0 at the bottom edge of a board, 1 at its top (tucked under the next board)
        n = fbm(U * 3, V * 40, 4, seed)
        tone = hash1(row.astype(np.int64), seed + 1)
        col = np.asarray(base, dtype=F) * (0.90 + 0.10 * tone + 0.06 * (n - 0.5))[..., None]
        shadow = smoothstep(0.16, 0.0, t)          # shadow line under each lap
        col = col * (1 - 0.42 * shadow)[..., None]
        streak = smoothstep(0.55, 0.9, fbm(U * 26, V * 2.5, 3, seed + 2)) * dirt
        col = mixc(col, (0.42, 0.40, 0.36), streak * (0.3 + 0.7 * (1 - V)))
        col = mixc(col, (0.36, 0.40, 0.30), smoothstep(0.12, 0.0, V) * 0.35)  # splash-back algae near the bottom
        height = 0.012 * t - 0.004 * shadow
        return dict(color=col, height=height, rough=0.62 + 0.15 * n, ao=1 - 0.35 * shadow)

    return paint


def paint_roof(base, seed, rust=0.0, metal=0.5):
    def paint(U, V, R):
        ns = 50
        fx = U * ns
        t = fx - np.floor(fx)
        seam = np.exp(-((t - 0.5) / 0.055) ** 2)
        n = fbm(U * 60, V * 3, 4, seed)
        n2 = fbm(U * 14, V * 5, 3, seed + 1)
        col = np.asarray(base, dtype=F) * (0.86 + 0.2 * n2)[..., None]
        col = col * (1 + 0.16 * seam - 0.22 * np.exp(-((t - 0.60) / 0.04) ** 2))[..., None]
        streak = smoothstep(0.5, 0.85, n) * (0.25 + 0.75 * (1 - V))
        col = mixc(col, np.asarray(base, dtype=F) * 0.62, streak * 0.35)
        if rust > 0:
            rm = smoothstep(0.62, 0.8, fbm(U * 30, V * 6, 4, seed + 3)) * rust
            col = mixc(col, (0.46, 0.27, 0.15), rm)
        return dict(color=col, height=0.022 * seam, rough=0.34 + 0.2 * n2 + 0.2 * streak, metal=metal, ao=1.0)

    return paint


def paint_wood(base, seed, planks=24, gap=0.06, along_u=True, grain=1.0):
    """Planks stacked along V, running along U (or the other way round)."""
    def paint(U, V, R):
        a, b = (U, V) if along_u else (V, U)
        fy = b * planks
        row = np.floor(fy)
        t = fy - row
        tone = hash1(row.astype(np.int64), seed)
        g = fbm(a * 5 + tone * 9, b * planks * 6, 4, seed + 1)
        col = np.asarray(base, dtype=F) * (0.72 + 0.36 * tone + 0.22 * grain * (g - 0.5))[..., None]
        col = mixc(col, (0.50, 0.49, 0.46), 0.25 * smoothstep(0.5, 0.8, fbm(a * 3, b * 9, 3, seed + 2)))
        gp = np.clip(1 - np.minimum(t, 1 - t) / max(gap, 1e-6), 0, 1) * (gap > 0)
        col = col * (1 - 0.7 * gp)[..., None]
        return dict(color=col, height=-0.006 * gp + 0.002 * g, rough=0.85, ao=1 - 0.5 * gp)

    return paint


def paint_plain(base, seed, var=0.06, rough=0.7, metal=0.0, stain=0.0):
    def paint(U, V, R):
        n = fbm(U * 6, V * 6, 4, seed)
        col = np.asarray(base, dtype=F) * (1 - var + 2 * var * n)[..., None]
        if stain > 0:
            st = smoothstep(0.5, 0.9, fbm(U * 18, V * 2.2, 4, seed + 1)) * stain
            col = mixc(col, (0.45, 0.42, 0.36), st)
        return dict(color=col, height=0.0015 * n, rough=rough + 0.1 * (n - 0.5), metal=metal)

    return paint


def _glass(U, V, seed):
    """Dark glass with a soft reflected sky gradient and a pale curtain hint."""
    n = fbm(U * 2, V * 2, 3, seed)
    col = mixc((0.05, 0.08, 0.10), (0.24, 0.34, 0.40), np.clip(0.15 + 0.75 * V + 0.25 * (n - 0.5), 0, 1))
    return col


def paint_window(cols, rows, seed, frame=(0.93, 0.93, 0.90), bar=0.035, outer=0.07, meeting=True):
    def paint(U, V, R):
        col = _glass(U, V, seed)
        fx, fy = U * cols, V * rows
        dx = np.minimum(fx - np.floor(fx), np.ceil(fx) - fx) / cols
        dy = np.minimum(fy - np.floor(fy), np.ceil(fy) - fy) / rows
        ku = R.size_m[1] / R.size_m[0]
        m = (dx < bar * 0.5 * ku) | (dy < bar * 0.5)
        edge = (np.minimum(U, 1 - U) < outer * ku) | (np.minimum(V, 1 - V) < outer)
        if meeting:
            edge = edge | (np.abs(V - 0.5) < 0.022)
        fm = (m | edge).astype(F)
        fc = np.asarray(frame, dtype=F) * (0.92 + 0.08 * fbm(U * 5, V * 5, 2, seed + 1))[..., None]
        col = mixc(col, fc, fm)
        rough = 0.07 + 0.5 * fm
        return dict(color=col, height=0.012 * fm, rough=rough, ao=1 - 0.25 * (1 - fm) * smoothstep(0.85, 1.0, V))

    return paint


def paint_door(base, seed):
    def paint(U, V, R):
        col = np.asarray(base, dtype=F) * (0.94 + 0.1 * fbm(U * 4, V * 8, 3, seed))[..., None]
        height = np.zeros_like(U)
        rough = np.full_like(U, 0.55)
        # glass lights in the top half, two panels below
        for (u0, u1, v0, v1, glass) in ((0.16, 0.84, 0.55, 0.92, True), (0.16, 0.46, 0.08, 0.46, False),
                                        (0.54, 0.84, 0.08, 0.46, False)):
            m = ((U > u0) & (U < u1) & (V > v0) & (V < v1)).astype(F)
            if glass:
                col = mixc(col, _glass(U, V, seed + 3), m)
                rough = rough * (1 - m) + 0.08 * m
            else:
                col = col * (1 - 0.12 * m)[..., None]
            height = height - 0.006 * m
        fr = ((np.minimum(U, 1 - U) < 0.05) | (V > 0.97)).astype(F)
        col = mixc(col, (0.93, 0.93, 0.9), fr)
        return dict(color=col, height=height, rough=rough)

    return paint


def paint_shutter(base, seed):
    def paint(U, V, R):
        nl = 26
        t = V * nl - np.floor(V * nl)
        col = np.asarray(base, dtype=F) * (0.62 + 0.5 * t)[..., None]
        fr = ((np.minimum(U, 1 - U) < 0.12) | (np.minimum(V, 1 - V) < 0.035) | (np.abs(V - 0.5) < 0.02)).astype(F)
        col = mixc(col, np.asarray(base, dtype=F) * 1.05, fr)
        col = col * (0.95 + 0.1 * fbm(U * 3, V * 9, 3, seed))[..., None]
        return dict(color=col, height=0.01 * t * (1 - fr) + 0.012 * fr, rough=0.6, ao=0.75 + 0.25 * np.maximum(t, fr))

    return paint


def paint_screen(U, V, R):
    n = fbm(U * 3, V * 3, 3, 71)
    mesh = 0.5 + 0.25 * np.sin(U * 220) * np.sin(V * 220)
    col = mixc((0.10, 0.11, 0.12), (0.26, 0.28, 0.29), np.clip(0.25 + 0.5 * V + 0.2 * (n - 0.5), 0, 1)) * (0.85 + 0.3 * mesh)[..., None]
    return dict(color=col, rough=0.75, metal=0.0)


def paint_lattice(U, V, R):
    k = 9
    a = np.abs(((U + V) * k) % 1.0 - 0.5)
    b = np.abs(((U - V) * k) % 1.0 - 0.5)
    slat = ((a < 0.16) | (b < 0.16)).astype(F)
    over = (a < 0.16).astype(F)
    col = mixc((0.07, 0.07, 0.07), (0.90, 0.90, 0.86), slat) * (0.9 + 0.1 * over + 0.08 * fbm(U * 5, V * 5, 2, 81))[..., None]
    return dict(color=col, height=0.01 * slat + 0.006 * over, rough=0.7, ao=0.4 + 0.6 * slat)


def paint_brick(U, V, R):
    rows, cols = 22, 5
    fy = V * rows
    row = np.floor(fy)
    fx = U * cols + 0.5 * np.mod(row, 2)
    tx, ty = fx - np.floor(fx), fy - row
    mortar = ((tx < 0.06) | (ty < 0.12)).astype(F)
    tone = hash1((np.floor(fx) + row * 13).astype(np.int64), 91)
    col = mixc((0.48, 0.24, 0.17), (0.68, 0.40, 0.28), tone)
    col = mixc(col, (0.72, 0.70, 0.64), mortar)
    col = col * (0.9 + 0.2 * fbm(U * 20, V * 40, 3, 92))[..., None]
    return dict(color=col, height=-0.005 * mortar, rough=0.9)


def define(atlas):
    K = 1.5

    def A(name, w, h, paint, **kw):
        return atlas.add(name, int(w * K), int(h * K), paint, **kw)

    A("siding_white", 128, 512, paint_siding((0.90, 0.90, 0.86), 1), size_m=(4.0, SIDING_H))
    A("siding_yellow", 128, 512, paint_siding((0.92, 0.82, 0.52), 2), size_m=(4.0, SIDING_H))
    A("siding_aqua", 128, 512, paint_siding((0.50, 0.74, 0.72), 3), size_m=(4.0, SIDING_H))
    A("roof_silver", 1024, 128, paint_roof((0.74, 0.76, 0.77), 4, rust=0.12), size_m=(ROOF_W, ROOF_V))
    A("roof_white", 1024, 128, paint_roof((0.90, 0.90, 0.88), 5, metal=0.25), size_m=(ROOF_W, ROOF_V))
    A("roof_green", 1024, 128, paint_roof((0.36, 0.50, 0.44), 6, rust=0.06, metal=0.35), size_m=(ROOF_W, ROOF_V))
    A("wood_deck", 256, 384, paint_wood((0.56, 0.52, 0.46), 7), size_m=(4.0, DECK_W))
    A("wood_post", 64, 512, paint_wood((0.40, 0.33, 0.26), 8, planks=1, gap=0.0, along_u=False, grain=1.6), size_m=(0.3, 3.0))
    A("wood_clad", 128, 512, paint_wood((0.52, 0.34, 0.20), 9, planks=40, gap=0.10), size_m=(4.0, 4.0))
    A("stucco", 256, 256, paint_plain((0.93, 0.91, 0.86), 10, var=0.05, rough=0.85, stain=0.3), size_m=(6.0, 6.0))
    A("concrete", 128, 256, paint_plain((0.66, 0.65, 0.62), 11, var=0.10, rough=0.9, stain=0.5), size_m=(0.4, 3.0))
    A("trim_white", 64, 64, paint_plain((0.94, 0.94, 0.91), 12, var=0.03, rough=0.55), size_m=(1.0, 1.0))
    A("trim_dark", 64, 64, paint_plain((0.16, 0.15, 0.14), 13, var=0.05, rough=0.4, metal=0.4), size_m=(1.0, 1.0))
    A("window_dh", 128, 256, paint_window(2, 4, 21), size_m=(0.95, 1.7))
    A("window_small", 128, 128, paint_window(2, 2, 22, meeting=False), size_m=(0.8, 0.8))
    A("window_slider", 256, 256, paint_window(3, 1, 23, frame=(0.14, 0.13, 0.12), bar=0.03, outer=0.025, meeting=False),
      size_m=(3.6, 2.4))
    A("window_tall", 128, 256, paint_window(1, 3, 24, frame=(0.14, 0.13, 0.12), bar=0.02, outer=0.03, meeting=False),
      size_m=(1.0, 2.4))
    A("door", 128, 256, paint_door((0.88, 0.88, 0.84), 25), size_m=(0.95, 2.1))
    A("shutter_green", 64, 256, paint_shutter((0.13, 0.30, 0.22), 31), size_m=(0.42, 1.7))
    A("shutter_teal", 64, 256, paint_shutter((0.10, 0.36, 0.42), 32), size_m=(0.42, 1.7))
    A("shutter_white", 64, 256, paint_shutter((0.88, 0.88, 0.84), 33), size_m=(0.42, 1.7))
    A("screen", 128, 128, paint_screen, size_m=(2.0, 2.0))
    A("lattice", 256, 256, paint_lattice, size_m=(2.4, 2.4))
    A("brick", 128, 256, paint_brick, size_m=(1.0, 2.0))
