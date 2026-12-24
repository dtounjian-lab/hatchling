"""Group C: pebbles of the Venice / Casey Key shoreline. Quartz, dark phosphate, shell-rock coquina, limestone."""
import math

import numpy as np

from .blobs import make_blob, blob_prop
from .core import rot_x, rot_y, rot_z
from .noise import F, fbm, perlin, ridged, worley, smoothstep, mix


def quartz(seed, tint=(0.93, 0.91, 0.86), stain=(0.86, 0.72, 0.48), scale=1.0):
    def paint(ctx):
        P = ctx.P / scale
        n = fbm(P * 55.0, 4, seed=seed)
        milky = smoothstep(-0.4, 0.5, n)
        color = mix(np.array(tint, dtype=F) * 0.86, np.array(tint, dtype=F), milky)
        # healed fractures: thin brighter veins, and iron staining soaking in along some of them
        r = ridged(P * 38.0 + 3.0, 3, seed=seed + 1)
        vein = smoothstep(0.80, 0.95, r)
        color = mix(color, np.array([0.97, 0.96, 0.94], dtype=F), 0.6 * vein)
        st = smoothstep(0.15, 0.65, fbm(P * 30.0 + 7.0, 3, seed=seed + 2)) * (0.4 + 0.6 * smoothstep(0.6, 0.9, r))
        color = mix(color, np.array(stain, dtype=F), 0.65 * st)
        f1, f2, pid = worley(P / 0.0011, seed=seed + 3)
        pit = smoothstep(0.30, 0.10, f1) * (pid < 0.35)
        micro = perlin(P / 0.0003, seed=seed + 4)
        height = (-0.00006 * pit + 0.000012 * micro - 0.00003 * vein).astype(F) * scale
        color = color * (1 - 0.18 * pit[..., None])
        rough = 0.40 + 0.25 * pit + 0.08 * micro + 0.1 * st
        return {"color": color, "height": height, "rough": rough, "ao": 1 - 0.2 * pit}

    return paint


def phosphate(seed, base=(0.075, 0.070, 0.068), warm=(0.20, 0.15, 0.11), scale=1.0):
    def paint(ctx):
        P = ctx.P / scale
        n = fbm(P * 45.0, 4, seed=seed)
        color = mix(np.array(base, dtype=F), np.array(warm, dtype=F), smoothstep(-0.1, 0.6, n) * 0.75)
        grey = smoothstep(0.3, 0.8, fbm(P * 110.0 + 5.0, 3, seed=seed + 1))
        color = mix(color, np.array([0.30, 0.29, 0.28], dtype=F), 0.35 * grey)
        f1, f2, pid = worley(P / 0.0009, seed=seed + 2)
        pit = smoothstep(0.26, 0.08, f1) * (pid < 0.22)
        scuff = smoothstep(0.55, 0.9, ridged(P * 60.0, 3, seed=seed + 3))
        height = (-0.00007 * pit - 0.00002 * scuff + 0.00001 * perlin(P / 0.0004, seed=seed + 4)).astype(F) * scale
        color = mix(color, np.array([0.36, 0.34, 0.32], dtype=F), 0.25 * scuff)
        color = mix(color, np.array([0.55, 0.50, 0.42], dtype=F), 0.6 * pit)  # sand packed into the pits
        rough = 0.34 + 0.30 * scuff + 0.4 * pit + 0.1 * grey
        return {"color": color, "height": height, "rough": rough, "ao": 1 - 0.15 * pit}

    return paint


def coquina_rock(seed):
    """Shell hash cemented by lime: curved shell fragments of every size lying in a sandy tan matrix, with
    open pores where bits have weathered out."""
    def paint(ctx):
        P = ctx.P
        n = fbm(P * 48.0, 4, seed=seed)
        matrix = mix(np.array([0.74, 0.62, 0.44], dtype=F), np.array([0.84, 0.74, 0.56], dtype=F), smoothstep(-0.3, 0.5, n))
        color = matrix
        height = (0.00012 * fbm(P * 420.0, 2, seed=seed + 9)).astype(F)
        cover = np.zeros(P.shape[:-1], dtype=F)
        pal = [np.array(c, dtype=F) for c in ((0.93, 0.90, 0.83), (0.88, 0.80, 0.66), (0.86, 0.68, 0.50), (0.78, 0.60, 0.44),
                                               (0.95, 0.94, 0.91), (0.70, 0.62, 0.56))]
        for li, (cell, thick) in enumerate(((0.0058, 0.11), (0.0034, 0.13), (0.0021, 0.16))):
            # each cell holds one arc-shaped fragment: a ring segment around a point offset from the cell centre
            warp = 0.35 * np.stack([fbm(P * 60.0 + 3.0 * li, 2, seed=seed + 20 + li), fbm(P * 60.0 + 7.0 * li + 5.0, 2, seed=seed + 30 + li),
                                    fbm(P * 60.0 + 11.0, 2, seed=seed + 40 + li)], axis=-1)
            f1, f2, cid = worley(P / cell + warp + li * 17.0, seed=seed + li, jitter=1.0)
            rr = 0.20 + 0.22 * ((cid * 5.3) % 1.0)
            ring = np.abs(f1 - rr)
            half = thick * (0.5 + 0.6 * ((cid * 9.1) % 1.0)) * 0.5
            # only part of the ring is there: cut it with a second, coarser cell pattern
            g1, g2, gid = worley(P / (cell * 0.62) + 9.0 * li, seed=seed + 50 + li)
            present = ((cid * 3.7) % 1.0 < 0.72) & (gid < 0.62)
            m = smoothstep(half, half * 0.55, ring) * present
            k = ((cid * 7.77) % 1.0 * len(pal)).astype(int) % len(pal)
            col_f = np.stack([np.choose(k, [c[j] for c in pal]) for j in range(3)], axis=-1).astype(F)
            ribs = np.sin(f1 * 60.0 + cid * 30.0) * (((cid * 2.3) % 1.0) > 0.5)
            col_f = col_f * (0.92 + 0.08 * ribs[..., None])
            color = mix(color, col_f, m * (1 - cover * 0.2))
            dome = np.sqrt(np.clip(1 - (ring / np.maximum(half, 1e-6)) ** 2, 0, 1)) * present
            height = np.maximum(height, (cell * 0.085) * dome * (m > 0.02) + height * (m <= 0.02))
            cover = np.maximum(cover, m)
        # pores and vugs in the matrix between fragments
        p1, p2, pid = worley(P / 0.0026, seed=seed + 60)
        vug = smoothstep(0.26, 0.14, p1) * (pid < 0.42) * (1 - cover)
        cav = smoothstep(0.45, 0.75, fbm(P * 95.0 + 2.0, 3, seed=seed + 61)) * (1 - cover)
        height = height - 0.00050 * vug - 0.00030 * cav
        color = color * (1 - 0.55 * vug[..., None]) * (1 - 0.30 * cav[..., None])
        color = mix(color, np.array([0.60, 0.50, 0.36], dtype=F), 0.25 * smoothstep(0.2, 0.7, fbm(P * 25.0 + 8.0, 3, seed=seed + 62)))
        rough = 0.90 - 0.18 * cover
        return {"color": color, "height": height.astype(F), "rough": rough, "ao": 1 - 0.55 * vug - 0.3 * cav}

    return paint


def limestone(seed):
    def paint(ctx):
        P = ctx.P
        n = fbm(P * 40.0, 4, seed=seed)
        n2 = fbm(P * 150.0, 4, seed=seed + 7)
        color = mix(np.array([0.63, 0.62, 0.58], dtype=F), np.array([0.79, 0.77, 0.71], dtype=F), smoothstep(-0.3, 0.5, n + 0.3 * n2))
        color = mix(color, np.array([0.74, 0.67, 0.54], dtype=F), 0.40 * smoothstep(0.1, 0.6, fbm(P * 22.0 + 4.0, 3, seed=seed + 1)))
        # sponge borings: holes of mixed size gathered into patches, plus a few worm tubes
        cl = smoothstep(0.05, 0.45, fbm(P * 42.0 + 9.0, 3, seed=seed + 3))
        warp = 0.3 * np.stack([fbm(P * 90.0, 2, seed=seed + 11), fbm(P * 90.0 + 4.0, 2, seed=seed + 12), fbm(P * 90.0 + 8.0, 2, seed=seed + 13)], -1)
        f1, f2, pid = worley(P / 0.0024 + warp, seed=seed + 2)
        rad = 0.12 + 0.20 * ((pid * 6.1) % 1.0)
        hole = smoothstep(rad, rad * 0.6, f1) * ((pid * 2.9) % 1.0 < 0.75 * cl)
        g1, g2, gid = worley(P / 0.0009 + warp, seed=seed + 4)
        fine = smoothstep(0.26, 0.10, g1) * (gid < 0.25 + 0.4 * cl)
        tube = smoothstep(0.90, 0.97, ridged(P * 55.0 + 2.0, 2, seed=seed + 5)) * smoothstep(0.3, 0.6, fbm(P * 30.0, 2, seed=seed + 6))
        grain = fbm(P * 600.0, 2, seed=seed + 8)
        height = (-0.00055 * hole - 0.00010 * fine - 0.00018 * tube + 0.00004 * grain + 0.00008 * n2).astype(F)
        color = color * (1 - 0.60 * hole[..., None]) * (1 - 0.25 * fine[..., None]) * (1 - 0.30 * tube[..., None]) * (1 + 0.04 * grain[..., None])
        # sand caught in the bigger holes
        color = mix(color, np.array([0.70, 0.64, 0.52], dtype=F), 0.35 * hole * smoothstep(0.0, 0.5, n2))
        return {"color": color, "height": height, "rough": 0.84 + 0.1 * hole, "ao": 1 - 0.5 * hole - 0.2 * tube}

    return paint


def define(atlas):
    b = []
    tex = (448, 224)
    # a: milky quartz, well rounded
    f = make_blob(0.0115, 0.0090, 0.0070, e1=0.92, e2=0.95, lump=0.08, lump_freq=1.3, seed=1,
                  planes=[((0.3, 1, 0.4), 0.88), ((-1, -0.3, 0.2), 0.90)], plane_k=0.25)
    b.append(blob_prop(atlas, "pebble_a", f, quartz(201), tex, 18, 10, "pebbles", size_note="2.3 cm milky quartz, rounded"))
    # b: dark phosphate, a flat smooth oval
    f = make_blob(0.0165, 0.0115, 0.0052, e1=0.80, e2=0.95, lump=0.06, lump_freq=1.2, seed=2,
                  planes=[((0, 0, 1), 0.86), ((0.9, 0.5, 0), 0.90)], plane_k=0.22)
    b.append(blob_prop(atlas, "pebble_b", f, phosphate(211), tex, 18, 9, "pebbles", size_note="3.3 cm black phosphate, flat"))
    # c: coquina shell-rock, lumpy
    f = make_blob(0.0200, 0.0160, 0.0125, e1=0.85, e2=0.85, lump=0.16, lump_freq=1.7, seed=3, fine=0.07, fine_freq=5.0,
                  planes=[((1, 0.2, 0.3), 0.74), ((-0.6, 0.9, 0.1), 0.78), ((0.1, -0.8, 0.7), 0.80), ((-0.5, -0.5, -0.8), 0.78)],
                  plane_k=0.14)
    b.append(blob_prop(atlas, "pebble_c", f, coquina_rock(221), (512, 256), 20, 12, "pebbles",
                       size_note="4 cm coquina shell-rock, sub-angular"))
    # d: grey limestone with borings
    f = make_blob(0.0175, 0.0140, 0.0100, e1=0.88, e2=0.92, lump=0.11, lump_freq=1.5, seed=4,
                  planes=[((0.8, -0.5, 0.2), 0.84), ((-0.3, 0.2, 1), 0.86)], plane_k=0.2)
    b.append(blob_prop(atlas, "pebble_d", f, limestone(231), (512, 256), 20, 11, "pebbles",
                       size_note="3.5 cm grey limestone, bored"))
    # e: small phosphate chip, sub-angular
    f = make_blob(0.0068, 0.0052, 0.0036, e1=0.80, e2=0.85, lump=0.10, lump_freq=1.8, seed=5,
                  planes=[((1, 0.3, 0.2), 0.66), ((-0.8, 0.6, 0.1), 0.70), ((0.1, -1, 0.3), 0.70), ((0, 0.2, 1), 0.74),
                          ((-0.3, -0.3, -1), 0.72)], plane_k=0.09)
    b.append(blob_prop(atlas, "pebble_e", f, phosphate(241, base=(0.11, 0.095, 0.085), warm=(0.26, 0.19, 0.13), scale=0.5),
                       (320, 160), 14, 8, "pebbles", size_note="1.3 cm dark phosphate chip, sub-angular"))
    # f: honey coloured quartz, sub-angular
    f = make_blob(0.0092, 0.0075, 0.0058, e1=0.82, e2=0.86, lump=0.09, lump_freq=1.6, seed=6,
                  planes=[((1, -0.2, 0.3), 0.70), ((-0.7, 0.7, 0.3), 0.74), ((-0.2, -1, -0.1), 0.72), ((0.2, 0.3, 1), 0.78)],
                  plane_k=0.10)
    b.append(blob_prop(atlas, "pebble_f", f, quartz(251, tint=(0.90, 0.80, 0.60), stain=(0.72, 0.48, 0.24), scale=0.8),
                       (384, 192), 16, 9, "pebbles", size_note="1.8 cm honey quartz, sub-angular"))
    return b
