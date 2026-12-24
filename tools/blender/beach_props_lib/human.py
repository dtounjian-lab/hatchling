"""Group E: human traces on a patrolled nesting beach. Marked nest, sand fence, driftwood, litter, a chair."""
import math

import numpy as np

from .core import (Region, Prop, Part, grid_part, merge_parts, settle, ground, fix_winding, clean_part, tube_part,
                   ribbon_part, catmull, rot_x, rot_y, rot_z)
from .noise import F, fbm, fbm1, perlin, ridged, worley, smoothstep, mix, hash01
from .blobs import make_blob

TAU = 2 * math.pi


def _n(v):
    v = np.asarray(v, dtype=np.float64)
    return v / max(np.linalg.norm(v), 1e-12)


# --------------------------------------------------------------------------- wood

def wood_paint(base, dark, seed, size, crack=0.6, bleach=0.4, knots=1, paint_col=None, paint_amt=0.0, rough=0.82):
    """Weathered wood, grain along U. size = (length_m, width_m) that the region covers."""
    base = np.asarray(base, dtype=F)
    dark = np.asarray(dark, dtype=F)

    def paint(ctx):
        x = ctx.U * size[0]
        y = ctx.V * size[1]
        q = np.stack([x * 6.0, y * 260.0, np.zeros_like(x)], axis=-1)
        g = fbm(q, 4, seed=seed)
        wav = fbm(np.stack([x * 2.5, y * 30.0, np.zeros_like(x)], -1), 3, seed=seed + 1)
        ring = np.sin(y * 900.0 + 7.0 * wav + 3.0 * g)
        color = mix(base, dark, smoothstep(-0.4, 0.6, 0.6 * g + 0.4 * ring) * 0.7)
        # weather checks: long dark cracks following the grain
        cq = np.stack([x * 3.0, y * 150.0 + 2.0 * wav, np.zeros_like(x)], axis=-1)
        cr = smoothstep(0.80, 0.94, ridged(cq, 3, seed=seed + 2)) * crack
        # knots
        kh = np.zeros_like(x)
        for i in range(knots):
            kx = (0.2 + 0.6 * float(hash01(i, seed, 1))) * size[0]
            ky = (0.25 + 0.5 * float(hash01(i, seed, 2))) * size[1]
            d = np.hypot((x - kx) / 3.5, y - ky) / (0.35 * size[1])
            kh = np.maximum(kh, smoothstep(1.0, 0.2, d))
        color = mix(color, dark * 0.6, 0.7 * kh)
        silver = smoothstep(-0.2, 0.6, fbm(np.stack([x * 9.0, y * 40.0, np.zeros_like(x)], -1), 3, seed=seed + 3))
        color = mix(color, np.array([0.74, 0.73, 0.70], dtype=F), bleach * silver)
        if paint_col is not None:
            flake = smoothstep(0.0, 0.5, fbm(np.stack([x * 14.0, y * 90.0, np.zeros_like(x)], -1), 4, seed=seed + 4) + (paint_amt - 0.5))
            color = mix(color, np.asarray(paint_col, dtype=F), flake * (1 - cr))
        color = color * (1 - 0.55 * cr[..., None]) * (1.0 + 0.05 * ring[..., None])
        height = (0.00018 * g + 0.00010 * ring - 0.0007 * cr - 0.0003 * kh).astype(F)
        return {"color": color, "height": height, "rough": rough + 0.1 * cr, "ao": 1 - 0.4 * cr}

    return paint


def endgrain_paint(base, dark, seed, size=(0.04, 0.04)):
    base = np.asarray(base, dtype=F)
    dark = np.asarray(dark, dtype=F)

    def paint(ctx):
        x = (ctx.U - 0.5) * size[0]
        y = (ctx.V - 0.3) * size[1]
        r = np.hypot(x, y) + 0.002 * fbm(np.stack([ctx.U * 6, ctx.V * 6, np.zeros_like(x)], -1), 2, seed=seed)
        ring = np.sin(r * 2400.0)
        color = mix(base, dark, smoothstep(-0.5, 0.8, ring) * 0.6)
        saw = np.sin(ctx.V * 80.0 + 3 * ctx.U)
        return {"color": color * 0.9, "height": 0.00008 * ring + 0.00005 * saw, "rough": 0.9}

    return paint


def beam(region, p0, p1, w, h, up=(0, 0, 1), u0=0.0, u1=1.0, bands=None, soften=0.22, end_region=None, segs=1,
         taper=1.0, roll=0.0):
    """Rectangular bar from p0 to p1. w across (side), h along `up`. Four faces use v-bands of the region."""
    p0 = np.asarray(p0, dtype=np.float64)
    p1 = np.asarray(p1, dtype=np.float64)
    t = _n(p1 - p0)
    side = _n(np.cross(t, np.asarray(up, dtype=np.float64)))
    upv = np.cross(side, t)
    if roll:
        c, s = math.cos(roll), math.sin(roll)
        side, upv = side * c + upv * s, upv * c - side * s
    if bands is None:
        bands = [(0.0, 0.25), (0.25, 0.5), (0.5, 0.75), (0.75, 1.0)]
    corners = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    face_n = [-upv, side, upv, -side]
    verts, norms, ruv, tris = [], [], [], []
    ss = np.linspace(0, 1, segs + 1)
    for fi in range(4):
        c0, c1 = corners[fi], corners[(fi + 1) % 4]
        base = len(verts)
        for s in ss:
            k = 1.0 + (taper - 1.0) * s
            for ci, cc in enumerate((c0, c1)):
                off = side * (cc[0] * w / 2 * k) + upv * (cc[1] * h / 2 * k)
                verts.append(p0 + (p1 - p0) * s + off)
                cdir = _n(side * cc[0] + upv * cc[1])
                norms.append(_n(face_n[fi] + soften * cdir))
                ruv.append((u0 + (u1 - u0) * s, bands[fi][0] + (bands[fi][1] - bands[fi][0]) * ci))
        for i in range(segs):
            a = base + 2 * i
            tris += [(a, a + 1, a + 3), (a, a + 3, a + 2)]
    V = np.array(verts)
    N = np.array(norms)
    R = np.array(ruv)
    au, av = region.uv(R[:, 0], R[:, 1])
    part = fix_winding(Part(V, N, np.stack([au, av], 1), np.array(tris)))
    er = end_region if end_region is not None else region
    caps = []
    for end, sgn, k in ((p0, -1.0, 1.0), (p1, 1.0, taper)):
        cv = [end + side * (c[0] * w / 2 * k) + upv * (c[1] * h / 2 * k) for c in corners]
        cn = [_n(t * sgn + soften * _n(side * c[0] + upv * c[1])) for c in corners]
        cu = [(0.1 + 0.8 * (c[0] * 0.5 + 0.5), 0.1 + 0.8 * (c[1] * 0.5 + 0.5)) for c in corners]
        cu = np.array(cu)
        if end_region is None:
            cu = np.stack([np.full(4, u0 if sgn < 0 else u1) * 0.98 + 0.01, 0.05 + 0.15 * cu[:, 1]], 1)
        a_u, a_v = er.uv(cu[:, 0], cu[:, 1])
        caps.append(fix_winding(Part(np.array(cv), np.array(cn), np.stack([a_u, a_v], 1), np.array([(0, 1, 2), (0, 2, 3)]))))
    return merge_parts([part] + caps)


# --------------------------------------------------------------------------- marked nest

def nest_stakes(atlas):
    pine = wood_paint((0.80, 0.70, 0.52), (0.60, 0.47, 0.30), 301, (0.66, 0.09), crack=0.35, bleach=0.45, knots=2)
    r_wood = atlas.add(Region("stake_wood", 448, 72, pine, size=(0.66, 0.09)))
    r_end = atlas.add(Region("stake_end", 48, 48, endgrain_paint((0.80, 0.70, 0.52), (0.58, 0.45, 0.30), 302), size=(0.04, 0.04)))

    def tape_paint(ctx):
        x, y = ctx.U * 0.5, ctx.V * 0.025
        orange = np.array([0.98, 0.36, 0.06], dtype=F)
        n = fbm(np.stack([x * 40.0, y * 300.0, np.zeros_like(x)], -1), 3, seed=303)
        wr = ridged(np.stack([x * 55.0, y * 60.0, np.zeros_like(x)], -1), 3, seed=304)
        crease = smoothstep(0.7, 0.95, wr)
        color = orange * (0.92 + 0.10 * n[..., None]) * (1 - 0.18 * crease[..., None])
        color = mix(color, np.array([1.0, 0.62, 0.36], dtype=F), 0.25 * smoothstep(0.1, 0.6, fbm(np.stack([x * 9.0, y * 40.0, np.zeros_like(x)], -1), 2, seed=305)))
        return {"color": color, "height": 0.00012 * wr + 0.00003 * n, "rough": 0.38 + 0.2 * crease}

    r_tape = atlas.add(Region("flag_tape", 384, 40, tape_paint, size=(0.5, 0.025)))

    def sign_paint(ctx):
        U, V = ctx.U, ctx.V
        x, y = (U - 0.5) * 0.15, (V - 0.5) * 0.20
        yellow = np.array([0.96, 0.80, 0.10], dtype=F)
        n = fbm(np.stack([x * 60.0, y * 60.0, np.zeros_like(x)], -1), 4, seed=306)
        color = np.empty(U.shape + (3,), dtype=F)
        color[...] = yellow
        color = color * (0.93 + 0.08 * n[..., None])
        # sun fade toward the top, grime at the bottom edge
        color = mix(color, np.array([0.97, 0.90, 0.55], dtype=F), 0.35 * smoothstep(-0.02, 0.09, y))
        color = mix(color, np.array([0.62, 0.52, 0.30], dtype=F), 0.35 * smoothstep(-0.075, -0.1, y) + 0.2 * smoothstep(0.3, 0.7, n) * smoothstep(-0.03, -0.1, y))
        ink = np.array([0.10, 0.10, 0.09], dtype=F)
        # border
        bx, by = np.abs(x) - 0.066, np.abs(y) - 0.090
        bd = np.maximum(bx, by)
        border = smoothstep(0.0025, 0.0015, np.abs(bd + 0.004))
        # a plain turtle glyph: shell, head, four flippers, tail
        gy = y - 0.004
        shell = ((x / 0.030) ** 2 + (gy / 0.038) ** 2) < 1
        head = ((x / 0.011) ** 2 + ((gy - 0.047) / 0.014) ** 2) < 1

        def flip(cx, cy, ang, a, b):
            ca, sa = math.cos(ang), math.sin(ang)
            px, py = (x - cx) * ca + (gy - cy) * sa, -(x - cx) * sa + (gy - cy) * ca
            return ((px / a) ** 2 + (py / b) ** 2) < 1

        fl = flip(0.036, 0.022, math.radians(35), 0.024, 0.008) | flip(-0.036, 0.022, math.radians(145), 0.024, 0.008)
        fl = fl | flip(0.027, -0.034, math.radians(-50), 0.013, 0.007) | flip(-0.027, -0.034, math.radians(-130), 0.013, 0.007)
        tail = (np.abs(x) < 0.004 * (1 - np.clip((-gy - 0.036) / 0.012, 0, 1))) & (gy < -0.036) & (gy > -0.048)
        glyph = (shell | head | fl | tail).astype(F)
        scute = shell & (smoothstep(0.0012, 0.0006, np.abs(np.abs(x) - 0.012 + 0.2 * np.abs(gy))) > 0.5)
        ring2 = shell & (np.abs(np.hypot(x / 0.030, gy / 0.038) - 0.72) < 0.035)
        glyph = glyph * (1 - 0.85 * (scute | ring2).astype(F))
        scratch = smoothstep(0.86, 0.95, ridged(np.stack([x * 90.0 + y * 40.0, y * 260.0, np.zeros_like(x)], -1), 2, seed=307))
        color = mix(color, ink, 0.92 * np.maximum(glyph, border) * (1 - 0.5 * scratch))
        hole = (np.hypot(x, y - 0.085) < 0.0035) | (np.hypot(x, y + 0.085) < 0.0035)
        color = mix(color, np.array([0.45, 0.45, 0.46], dtype=F), hole.astype(F))
        return {"color": color, "height": 0.00006 * glyph - 0.00008 * scratch, "rough": 0.42 + 0.3 * scratch + 0.1 * n}

    r_sign = atlas.add(Region("nest_sign", 256, 336, sign_paint, size=(0.15, 0.20), ss=2))

    def build():
        rng = np.random.default_rng(31)
        parts = []
        tops = []
        corners = [(-0.5, -0.5), (0.5, -0.5), (0.5, 0.5), (-0.5, 0.5)]
        for i, (cx, cy) in enumerate(corners):
            lean = rng.normal(0, 0.03, 2)
            hgt = 0.60 + rng.uniform(-0.02, 0.02)
            p0 = np.array([cx, cy, -0.03])
            p1 = np.array([cx + lean[0] * hgt, cy + lean[1] * hgt, hgt])
            yaw = rng.uniform(0, 1.5)
            parts.append(beam(r_wood, p0, p1, 0.022, 0.022, up=(math.cos(yaw), math.sin(yaw), 0), u0=0.02 + 0.03 * i,
                              u1=0.97, end_region=r_end, segs=2))
            tops.append((p0, p1))

        def at(i, z):
            p0, p1 = tops[i]
            return p0 + (p1 - p0) * ((z - p0[2]) / (p1[2] - p0[2]))

        # tape: one run around the four stakes, sagging and twisting between them
        zt = [0.50, 0.47, 0.51, 0.48]
        for i in range(4):
            j = (i + 1) % 4
            a, b = at(i, zt[i]), at(j, zt[j])
            n = 26
            s = np.linspace(0, 1, n)
            sag = 0.035 + 0.02 * rng.random()
            pts = a[None, :] * (1 - s[:, None]) + b[None, :] * s[:, None]
            pts[:, 2] -= sag * 4 * s * (1 - s)
            d = _n(b - a)
            outw = _n(np.array([d[1], -d[0], 0.0]))
            pts += outw[None, :] * 0.013
            wob = 0.004 * np.sin(s * TAU * 2.3 + i)
            pts[:, 2] += wob
            tw = rng.uniform(-1, 1) * 3.0 * np.sin(s * math.pi) + 0.6 * np.sin(s * TAU * 1.5 + i) + 0.25
            parts.append(ribbon_part(r_tape, pts, 0.025, outw, u0=0.0, u1=1.0, across=2, twist=tw, double=True,
                                     fold=0.0015))
            # the wrap around the stake
            ang = np.linspace(0, TAU, 9)
            c = at(i, zt[i])
            ring = np.stack([c[0] + 0.0165 * np.cos(ang), c[1] + 0.0165 * np.sin(ang), np.full(9, c[2]) + 0.004 * np.sin(ang * 2)], 1)
            nr = np.stack([np.cos(ang), np.sin(ang), np.zeros(9)], 1)
            parts.append(ribbon_part(r_tape, ring, 0.026, nr, u0=0.1, u1=0.35, across=1, double=True))
        # loose tails
        for i, (ln, dirn) in enumerate([(0.20, (0.5, -0.8)), (0.14, (-0.9, 0.2)), (0.17, (0.3, 0.9))]):
            c = at([0, 2, 3][i], zt[[0, 2, 3][i]])
            s = np.linspace(0, 1, 9)
            d = _n(np.array([dirn[0], dirn[1], 0.0]))
            pts = c[None, :] + d[None, :] * (0.017 + 0.35 * ln * s[:, None] ** 0.8) + np.array([0, 0, -1.0])[None, :] * (ln * s[:, None] ** 1.5)
            pts[:, :2] += 0.012 * np.sin(s[:, None] * 7.0 + i) * np.array([d[1], -d[0]])[None, :]
            side_n = np.array([d[1], -d[0], 0.0])
            tw = 1.2 * s * (1 if i % 2 else -1) + 0.5 * np.sin(s * 9.0)
            parts.append(ribbon_part(r_tape, pts, 0.025 * (1 - 0.25 * s), side_n, u0=0.4, u1=0.9, across=1, twist=tw, double=True))
        # sign plate on the front-left stake, facing out (toward -Y)
        c = at(0, 0.36)
        sw, shh, st = 0.15, 0.20, 0.003
        cen = c + np.array([0.0, -0.016, 0.0])
        xv, zv, yv = np.array([1.0, 0, 0]), _n(tops[0][1] - tops[0][0]), np.array([0.0, -1.0, 0.0])
        quad = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        fv = [cen + xv * q[0] * sw / 2 + zv * q[1] * shh / 2 + yv * st / 2 for q in quad]
        bv = [cen + xv * q[0] * sw / 2 + zv * q[1] * shh / 2 - yv * st / 2 for q in quad]
        fu = np.array([(0.5 + 0.5 * q[0], 0.5 + 0.5 * q[1]) for q in quad])
        au, av = r_sign.uv(fu[:, 0] * 0.98 + 0.01, fu[:, 1] * 0.98 + 0.01)
        parts.append(fix_winding(Part(np.array(fv), np.tile(yv, (4, 1)), np.stack([au, av], 1), np.array([(0, 1, 2), (0, 2, 3)]))))
        bu, bvv = r_sign.uv(0.02 + 0.10 * fu[:, 0], 0.80 + 0.15 * fu[:, 1])
        parts.append(fix_winding(Part(np.array(bv), np.tile(-yv, (4, 1)), np.stack([bu, bvv], 1), np.array([(0, 1, 2), (0, 2, 3)]))))
        # plate edge
        for k in range(4):
            a, b = quad[k], quad[(k + 1) % 4]
            ev = [fv[k], fv[(k + 1) % 4], bv[(k + 1) % 4], bv[k]]
            en = _n(xv * (a[0] + b[0]) + zv * (a[1] + b[1]))
            eu, ev2 = r_sign.uv(np.full(4, 0.03), np.full(4, 0.9))
            parts.append(fix_winding(Part(np.array(ev), np.tile(en, (4, 1)), np.stack([eu, ev2], 1), np.array([(0, 1, 2), (0, 2, 3)]))))
        part = merge_parts(parts)
        return Prop("nest_stakes", part, "human", size_note="1 m square, stakes 60 cm tall, sign 15 x 20 cm",
                    notes="origin at the centre of the square; stakes run 3 cm below y = 0")

    return build


# --------------------------------------------------------------------------- sand fence

def sand_fence(atlas):
    regs = []
    for i in range(3):
        p = wood_paint((0.62, 0.58, 0.52), (0.36, 0.32, 0.28), 311 + i * 7, (1.25, 0.10), crack=0.9, bleach=0.75, knots=2, rough=0.88)
        regs.append(atlas.add(Region("fence_slat_%d" % i, 640, 52, p, size=(1.25, 0.10))))
    r_end = atlas.add(Region("fence_end", 40, 40, endgrain_paint((0.60, 0.56, 0.50), (0.34, 0.30, 0.27), 330), size=(0.04, 0.04)))

    def wire_paint(ctx):
        x = ctx.U * 0.6
        n = fbm(np.stack([x * 50.0, ctx.V * 4.0, np.zeros_like(x)], -1), 3, seed=331)
        rust = smoothstep(0.0, 0.5, n)
        color = mix(np.array([0.46, 0.47, 0.48], dtype=F), np.array([0.42, 0.24, 0.13], dtype=F), 0.8 * rust)
        return {"color": color, "height": 0.00005 * n, "rough": 0.45 + 0.4 * rust, "metal": 0.9 - 0.7 * rust}

    r_wire = atlas.add(Region("fence_wire", 192, 12, wire_paint, size=(0.6, 0.012)))

    def build():
        rng = np.random.default_rng(41)
        parts = []
        n_slat = 27
        pitch = 2.4 / n_slat
        lean_all = math.radians(9)
        heights = (0.20, 0.62, 1.02)
        slat_xy = []
        for i in range(n_slat):
            x = -1.2 + pitch * (i + 0.5)
            wave = 0.035 * math.sin(i * 0.5) + 0.02 * math.sin(i * 1.3 + 1)
            lean = lean_all + rng.normal(0, 0.03) + 0.04 * math.sin(i * 0.37)
            sidelean = rng.normal(0, 0.02)
            top = 1.16 + rng.uniform(-0.03, 0.03)
            if i in (7, 19):
                top = rng.uniform(0.45, 0.7)  # snapped off
            if i == 13:
                slat_xy.append((x, wave, lean, sidelean, 0.0))
                continue  # missing slat
            p0 = np.array([x, wave, -0.06])
            p1 = np.array([x + math.sin(sidelean) * top, wave + math.sin(lean) * top, math.cos(lean) * top])
            reg = regs[i % 3]
            u_off = rng.uniform(0.0, 0.06)
            parts.append(beam(reg, p0, p1, 0.038, 0.009, up=(0, 1, 0), u0=u_off, u1=u_off + (top + 0.06) / 1.25 * 0.94,
                              bands=[(0.02, 0.48), (0.46, 0.54), (0.52, 0.98), (0.46, 0.54)], end_region=r_end, soften=0.3,
                              roll=rng.normal(0, 0.05)))
            slat_xy.append((x, wave, lean, sidelean, top))
        # wire pairs, one strand in front of each slat and one behind, swapping sides in every gap
        for hz in heights:
            for phase in (0, 1):
                pts = []
                xs = [-1.2 - 0.03] + [s[0] for s in slat_xy] + [1.2 + 0.03]
                for k, x in enumerate(xs):
                    i = min(max(k - 1, 0), n_slat - 1)
                    sx, wave, lean, sidelean, top = slat_xy[i]
                    yy = wave + math.sin(lean) * hz
                    zz = math.cos(lean) * hz + 0.006 * math.sin(k * 0.9)
                    front = ((k + phase) % 2 == 0)
                    off = 0.0085 if front else -0.0085
                    if k == 0 or k == len(xs) - 1:
                        off = 0.0
                    pts.append((x + math.sin(sidelean) * hz, yy - off, zz))
                parts.append(tube_part(r_wire, np.array(pts), 0.0017, sides=3, u0=0.0, u1=1.0, vrepeat=6))
        # two posts behind the fence
        for px in (-0.86, 0.80):
            i = int((px + 1.2) / pitch)
            sx, wave, lean, sidelean, top = slat_xy[i]
            p0 = np.array([px, wave + 0.035, -0.10])
            p1 = np.array([px + 0.02, wave + 0.035 + math.sin(lean * 0.8) * 1.42, 1.42])
            parts.append(beam(regs[1], p0, p1, 0.05, 0.05, up=(0, 1, 0), u0=0.0, u1=1.0,
                              bands=[(0.0, 1.0), (0.0, 1.0), (1.0, 0.0), (1.0, 0.0)], end_region=r_end, soften=0.3))
        part = merge_parts(parts)
        return Prop("sand_fence_section", part, "human", size_note="2.4 m long, slats 1.16 m, leaning 9 degrees",
                    notes="runs along X, front faces glTF +Z, leans back; slats and posts run 6 to 10 cm below y = 0")

    return build


# --------------------------------------------------------------------------- driftwood

def driftwood(atlas, name, prm):
    seed = prm["seed"]
    spine, _ = catmull(prm["spine"])
    L = prm["length"]
    r0 = prm["radius"]

    def radius(U):
        U = np.asarray(U, dtype=np.float64)
        taper = 1.0 - prm.get("taper", 0.45) * U
        bulge = 1.0 + 0.16 * fbm1(U * 5.0 + seed, 3, seed=seed).astype(np.float64)
        for (ku, kw, ka) in prm.get("knots", []):
            bulge = bulge + ka * np.exp(-((U - ku) / kw) ** 2)
        ends = np.clip(1 - np.abs(2 * U - 1) ** 14, 0, 1) ** 0.5
        return r0 * taper * bulge * (0.25 + 0.75 * ends)

    def f(U, V):
        U = np.asarray(U, dtype=np.float64)
        V = np.asarray(V, dtype=np.float64)
        c = spine(U) * L
        e = 1e-3
        t = spine(np.clip(U + e, 0, 1)) - spine(np.clip(U - e, 0, 1))
        t = t / np.maximum(np.linalg.norm(t, axis=-1, keepdims=True), 1e-12)
        up = np.array([0.0, 0.0, 1.0])
        n1 = np.cross(t, up)
        n1 = n1 / np.maximum(np.linalg.norm(n1, axis=-1, keepdims=True), 1e-12)
        n2 = np.cross(t, n1)
        ang = TAU * V + 1.5 * U
        r = radius(U)
        lobes = 1.0 + 0.10 * np.cos(ang * 2 + 4.0 * U) + 0.06 * np.cos(ang * 3 + 9.0 * U + seed)
        r = r * lobes
        return c + n1 * (r * np.cos(ang))[..., None] + n2 * (r * np.sin(ang) * 0.88)[..., None]

    def paint(ctx):
        U, V, P = ctx.U, ctx.V, ctx.P
        x = U * L
        y = V * TAU * r0
        q = np.stack([x * 9.0, np.sin(V * TAU) * 30.0, np.cos(V * TAU) * 30.0], axis=-1)
        g = fbm(q, 4, seed=seed + 1)
        fine = fbm(np.stack([x * 30.0, np.sin(V * TAU) * 160.0, np.cos(V * TAU) * 160.0], -1), 3, seed=seed + 2)
        silver = np.array([0.74, 0.72, 0.68], dtype=F)
        warm = np.array([0.62, 0.55, 0.45], dtype=F)
        dark = np.array([0.34, 0.30, 0.26], dtype=F)
        color = mix(silver, warm, smoothstep(-0.2, 0.5, g) * 0.7)
        cq = np.stack([x * 5.0, np.sin(V * TAU) * 55.0 + g, np.cos(V * TAU) * 55.0], axis=-1)
        cr = smoothstep(0.78, 0.93, ridged(cq, 3, seed=seed + 3))
        kn = np.zeros_like(U)
        for (ku, kw, ka) in prm.get("knots", []):
            kn = np.maximum(kn, np.exp(-((U - ku) / (kw * 0.6)) ** 2) * (0.5 + 0.5 * np.sin(V * TAU + ku * 20)))
        # worm tracks left by shipworms and beetles
        f1, f2, wid = worley(P / 0.006, seed=seed + 4)
        holes = smoothstep(0.16, 0.08, f1) * (wid < 0.3)
        height = (0.00035 * g + 0.00012 * fine - 0.0010 * cr - 0.0008 * holes + 0.0004 * kn).astype(F)
        color = color * (1 - 0.5 * cr[..., None]) * (1 + 0.06 * fine[..., None]) * (1 - 0.6 * holes[..., None])
        color = mix(color, dark, 0.45 * kn * smoothstep(0.3, 0.8, kn))
        endz = smoothstep(0.93, 1.0, np.abs(2 * U - 1))
        color = mix(color, warm * 0.9, 0.5 * endz)
        return {"color": color, "height": height, "rough": 0.88, "ao": 1 - 0.45 * cr - 0.5 * holes}

    tex = prm.get("tex", (640, 176))
    reg = atlas.add(Region(name, tex[0], tex[1], paint, func=f, wrap_v=True))
    stubs = prm.get("stubs", [])
    sregs = []
    for si, st in enumerate(stubs):
        def make(st=st):
            su, sv, slen, srad, sdir = st

            def fs(U, V):
                U = np.asarray(U, dtype=np.float64)
                V = np.asarray(V, dtype=np.float64)
                base = f(np.full(U.shape, su), np.full(U.shape, sv))
                axis_c = spine(np.full(U.shape, su)) * L
                outd = base - axis_c
                outd = outd / np.maximum(np.linalg.norm(outd, axis=-1, keepdims=True), 1e-12)
                tdir = spine(np.full(U.shape, min(su + 0.01, 1.0))) - spine(np.full(U.shape, su))
                tdir = tdir / np.maximum(np.linalg.norm(tdir, axis=-1, keepdims=True), 1e-12)
                d = outd * math.cos(sdir) + tdir * math.sin(sdir)
                d = d / np.linalg.norm(d, axis=-1, keepdims=True)
                a1 = np.cross(d, tdir)
                a1 = a1 / np.maximum(np.linalg.norm(a1, axis=-1, keepdims=True), 1e-12)
                a2 = np.cross(d, a1)
                rr = srad * (1 - 0.45 * U) * np.clip(1 - U ** 10, 0, 1) ** 0.5 * (1 + 0.15 * np.cos(TAU * V * 2 + 1))
                cpos = axis_c + d * (U * slen + 0.3 * r0)[..., None]
                return cpos + a1 * (rr * np.cos(TAU * V))[..., None] + a2 * (rr * np.sin(TAU * V))[..., None]

            return fs

        fs = make()
        sregs.append((fs, atlas.add(Region("%s_stub%d" % (name, si), 144, 80, paint, func=fs, wrap_v=True))))

    def build():
        nu, nv = prm.get("nu", 26), prm.get("nv", 8)
        lin = np.linspace(0, 1, nu + 1)
        us = 0.55 * lin + 0.45 * (0.5 - 0.5 * np.cos(lin * math.pi))  # denser near the ends
        vs = np.linspace(0, 1, nv + 1)
        parts = [grid_part(reg, f, us, vs, flip=True)]
        for fs, rs in sregs:
            parts.append(grid_part(rs, fs, np.linspace(0, 1, 6), np.linspace(0, 1, 7), flip=True))
        part = fix_outward(merge_parts(parts))
        part = settle(part, prm.get("M", np.eye(3)), search=0.6, steps=31, sink=prm.get("sink", 0.002))
        return Prop(name, part, "human", size_note=prm["note"], notes="")

    return build


def fix_outward(part):
    """For tube-like parts built from grids: make the winding follow the stored normals, flipping normals that
    point at the local centroid."""
    return fix_winding(part)


# --------------------------------------------------------------------------- litter

def bottle_cap(atlas):
    R, Hh = 0.0155, 0.0125
    prof = np.array([(0.0, Hh), (0.55 * R, Hh), (R - 0.0012, Hh), (R, Hh - 0.0012), (R, 0.0010), (R - 0.0005, 0.0),
                     (R - 0.0013, 0.0), (R - 0.0016, 0.0012), (R - 0.0016, Hh - 0.0030), (0.6 * R, Hh - 0.0018),
                     (0.0, Hh - 0.0018)])
    seg = np.linalg.norm(prof[1:] - prof[:-1], axis=1)
    kn = np.concatenate([[0], np.cumsum(seg)])
    kn /= kn[-1]

    def f(U, V):
        V = np.asarray(V, dtype=np.float64)
        r = np.interp(V, kn, prof[:, 0])
        z = np.interp(V, kn, prof[:, 1])
        a = TAU * np.asarray(U, dtype=np.float64)
        return np.stack([r * np.cos(a), r * np.sin(a), z], axis=-1)

    def paint(ctx):
        U, V, P = ctx.U, ctx.V, ctx.P
        blue = np.array([0.16, 0.40, 0.72], dtype=F)
        fade = np.array([0.52, 0.68, 0.86], dtype=F)
        n = fbm(P * 220.0, 4, seed=351)
        top = (V < kn[2]).astype(F)
        side = ((V >= kn[3]) & (V <= kn[4])).astype(F)
        inner = (V > kn[6]).astype(F)
        color = mix(blue, fade, smoothstep(-0.3, 0.6, n) * 0.55 + 0.25 * top)
        scr = smoothstep(0.955, 0.99, ridged(np.stack([P[..., 0] * 260.0, P[..., 1] * 1500.0, P[..., 2] * 260.0], -1), 2, seed=352))
        color = mix(color, np.array([0.80, 0.86, 0.92], dtype=F), 0.45 * scr * (1 - inner))
        knurl = np.sin(U * TAU * 60.0)
        height = (0.00018 * smoothstep(-0.3, 0.6, knurl) * side - 0.00004 * scr).astype(F)
        # moulded ring on top
        rr = np.hypot(P[..., 0], P[..., 1]) / R
        ring = np.exp(-((rr - 0.62) / 0.04) ** 2) * top
        height = height + 0.00012 * ring
        color = mix(color, np.array([0.60, 0.56, 0.48], dtype=F), 0.35 * inner * smoothstep(0.0, 0.5, n))
        ao = 1.0 - 0.6 * inner * smoothstep(kn[7], kn[9], V) - 0.25 * side * (1 - smoothstep(-0.3, 0.6, knurl))
        return {"color": color * (1 - 0.25 * inner)[..., None], "height": height, "rough": 0.42 + 0.3 * scr + 0.1 * n, "ao": ao}

    reg = atlas.add(Region("bottle_cap", 256, 160, paint, func=f, wrap_u=True))

    def build():
        us = np.linspace(0, 1, 17)
        part = grid_part(reg, f, us, kn, flip=True)
        part = settle(part, rot_x(math.radians(14)) @ rot_y(math.radians(-6)), search=0.0, sink=0.0012)
        return Prop("bottle_cap", part, "human", size_note="3.1 cm plastic screw cap, faded blue", notes="plastic")

    return build


def plastic_bag(atlas):
    seed = 361
    f0 = make_blob(0.062, 0.048, 0.022, e1=0.9, e2=0.9, lump=0.22, lump_freq=1.9, seed=seed, fine=0.10, fine_freq=4.5,
                   planes=[((0, 0, -1), 0.55), ((0.6, 0.5, 0.6), 0.80), ((-0.8, 0.1, 0.5), 0.82)], plane_k=0.15)

    def paint(ctx):
        P = ctx.P
        # crumple: sharp creases at two scales
        r1 = ridged(P * 34.0, 4, seed=seed + 1)
        r2 = ridged(P * 90.0 + 4.0, 3, seed=seed + 2)
        crease = 0.65 * r1 + 0.35 * r2
        white = np.array([0.90, 0.91, 0.92], dtype=F)
        shade = np.array([0.72, 0.75, 0.80], dtype=F)
        color = mix(shade, white, smoothstep(0.25, 0.75, crease))
        # a faded red band of print, no lettering
        band = smoothstep(0.006, 0.004, np.abs(P[..., 2] - 0.026 + 0.004 * np.sin(P[..., 0] * 90.0))) * smoothstep(-0.01, 0.02, P[..., 1])
        band = band * smoothstep(0.2, 0.6, fbm(P * 50.0, 3, seed=seed + 3) + 0.5)
        color = mix(color, np.array([0.80, 0.26, 0.20], dtype=F), 0.40 * band)
        dirt = smoothstep(0.012, 0.0, P[..., 2]) * 0.5
        color = mix(color, np.array([0.74, 0.68, 0.58], dtype=F), dirt)
        height = (0.0022 * r1 + 0.0007 * r2).astype(F)
        rough = 0.26 + 0.25 * smoothstep(0.6, 0.2, crease) + 0.3 * dirt
        ao = 0.6 + 0.4 * smoothstep(0.2, 0.7, crease)
        return {"color": color, "height": height, "rough": rough, "ao": ao}

    reg = atlas.add(Region("plastic_bag_wad", 448, 224, paint, func=f0, wrap_u=True, nstrength=0.8))

    def build():
        us = np.linspace(0, 1, 17)
        t = np.linspace(-1, 1, 9)
        vs = 0.5 + 0.5 * np.sign(t) * np.abs(t) ** 0.85
        body = grid_part(reg, f0, us, vs)
        # one handle loop trailing on the sand
        s = np.linspace(0, 1, 13)
        ang = s * TAU * 0.82 + 0.5
        loop = np.stack([0.062 + 0.045 * (1 - np.cos(ang)) * 0.9, 0.01 + 0.036 * np.sin(ang), 0.006 + 0.012 * np.sin(s * math.pi) ** 2 + 0.01 * (1 - s) * 0], 1)
        nrm = np.tile(np.array([0.0, 0.0, 1.0]), (13, 1))
        strap = ribbon_part(reg, loop, 0.016 + 0.006 * np.sin(s * 9.0), nrm, u0=0.05, u1=0.45, v0=0.55, v1=0.75, across=1,
                            twist=0.9 * np.sin(s * TAU * 1.2), double=True, fold=0.002)
        part = ground(merge_parts([body, strap]))
        return Prop("plastic_bag_wad", part, "human", size_note="15 cm crumpled bag with one handle loop", notes="plastic")

    return build


# --------------------------------------------------------------------------- beach chair

def beach_chair(atlas):
    teak = wood_paint((0.60, 0.44, 0.28), (0.36, 0.25, 0.16), 371, (1.3, 0.18), crack=0.45, bleach=0.5, knots=2, rough=0.7)
    r_wood = atlas.add(Region("chair_wood", 640, 96, teak, size=(1.3, 0.18)))
    r_end = atlas.add(Region("chair_end", 40, 40, endgrain_paint((0.56, 0.42, 0.28), (0.34, 0.24, 0.16), 372), size=(0.05, 0.05)))

    def canvas_paint(ctx):
        U, V = ctx.U, ctx.V
        x, y = U * 1.25, V * 0.46
        navy = np.array([0.13, 0.22, 0.40], dtype=F)
        white = np.array([0.90, 0.88, 0.82], dtype=F)
        st = np.mod(V * 7.0 + 0.5, 2.0)
        stripe = smoothstep(0.96, 1.0, st) * (1 - smoothstep(1.96, 2.0, st)) + (st < 0.0)
        color = mix(white, navy, stripe)
        thin = smoothstep(0.03, 0.02, np.abs(np.mod(V * 7.0 + 0.5, 2.0) - 0.5)) * 0.8
        color = mix(color, np.array([0.70, 0.16, 0.14], dtype=F), thin)
        n = fbm(np.stack([x * 12.0, y * 12.0, np.zeros_like(x)], -1), 4, seed=373)
        fade = smoothstep(-0.2, 0.6, n) * 0.35 + 0.25 * np.exp(-((U - 0.55) / 0.2) ** 2)
        color = mix(color, np.array([0.82, 0.82, 0.80], dtype=F), fade)
        color = mix(color, np.array([0.60, 0.54, 0.44], dtype=F), 0.3 * smoothstep(0.2, 0.7, fbm(np.stack([x * 5.0, y * 5.0, np.ones_like(x)], -1), 3, seed=374)) * smoothstep(0.3, 0.7, U))
        weave = np.sin(x * TAU / 0.0016) * np.sin(y * TAU / 0.0016)
        wr = ridged(np.stack([x * 9.0, y * 26.0, np.zeros_like(x)], -1), 3, seed=375)
        height = (0.00008 * weave + 0.0012 * smoothstep(0.5, 0.95, wr) * 0.3).astype(F)
        hem = smoothstep(0.035, 0.03, np.minimum(V, 1 - V))
        color = color * (1 - 0.08 * hem[..., None]) * (0.97 + 0.03 * weave[..., None])
        return {"color": color, "height": height + 0.0003 * hem, "rough": 0.88}

    r_canvas = atlas.add(Region("chair_canvas", 640, 256, canvas_paint, size=(1.25, 0.46)))

    def build():
        parts = []

        def P3(x, z, y):
            return np.array([x, y, z])

        rw, rh = 0.024, 0.046

        def frame(a, b, half_w, bars, tag):
            # two rails from a to b (side view points), plus cross bars at the given fractions
            d = np.array([b[0] - a[0], 0.0, b[1] - a[1]])
            upv = _n(np.cross(d, np.array([0.0, 1.0, 0.0])))
            if upv[2] < 0:
                upv = -upv
            for sgn in (-1, 1):
                parts.append(beam(r_wood, P3(a[0], a[1], sgn * half_w), P3(b[0], b[1], sgn * half_w), rw, rh, up=upv,
                                  u0=0.02 + 0.02 * (sgn + 1), u1=0.02 + 0.74 * np.linalg.norm(d) / 1.3 + 0.2,
                                  end_region=r_end))
            for fr, rad in bars:
                c = (a[0] + (b[0] - a[0]) * fr, a[1] + (b[1] - a[1]) * fr)
                pts = np.array([P3(c[0], c[1], -half_w - 0.004), P3(c[0], c[1], half_w + 0.004)])
                parts.append(tube_part(r_wood, pts, rad, sides=6, u0=0.1, u1=0.5, v0=0.0, v1=0.5, cap_end=True))

        F_, T_ = (0.42, 0.012), (-0.48, 0.92)
        R_, S_ = (-0.62, 0.012), (0.50, 0.42)
        H_, N_ = (-0.192, 0.626), (-0.486, 0.075)
        frame(F_, T_, 0.290, [(0.985, 0.014), (0.07, 0.014)], "back")
        frame(R_, S_, 0.262, [(0.985, 0.014), (0.03, 0.014), (0.12, 0.012)], "seat")
        frame(H_, N_, 0.318, [(0.97, 0.012)], "strut")
        # the sling: canvas hanging from the top bar to the front bar
        path, _ = catmull([(-0.474, 0.905), (-0.36, 0.66), (-0.17, 0.39), (0.06, 0.245), (0.28, 0.265), (0.494, 0.405)])
        hw = 0.235

        def f_sling(U, V):
            U = np.asarray(U, dtype=np.float64)
            V = np.asarray(V, dtype=np.float64)
            c = path(U)
            y = (V - 0.5) * 2 * hw
            belly = 0.022 * np.sin(math.pi * np.clip(U, 0, 1)) * (1 - (2 * V - 1) ** 2)
            edge = 0.010 * np.sin(U * 14.0) * (2 * V - 1) ** 4
            return np.stack([c[..., 0] + 0.3 * belly, y, c[..., 1] - belly + edge], axis=-1)

        us = np.linspace(0, 1, 15)
        vs = np.linspace(0, 1, 5)
        top = grid_part(r_canvas, f_sling, us, vs, flip=False)
        under = grid_part(r_canvas, f_sling, us, vs, flip=True, offset=lambda U, V: np.full(np.shape(U), 0.0012))
        parts += [top, under]
        part = merge_parts(parts)
        lo, hi = part.verts.min(axis=0), part.verts.max(axis=0)
        part = part.transformed(None, [-(lo[0] + hi[0]) / 2, 0.0, -lo[2]])
        return Prop("beach_chair", part, "human", size_note="wooden deck chair, 1.1 m long, 0.64 m wide, 0.93 m high",
                    notes="canvas sling modelled with both faces")

    return build


def define(atlas):
    b = []
    b.append(nest_stakes(atlas))
    b.append(sand_fence(atlas))
    b.append(driftwood(atlas, "driftwood_small_a", dict(
        seed=381, length=0.56, radius=0.021, taper=0.50,
        spine=[(0.0, 0.0, 0.0), (0.22, 0.03, 0.01), (0.45, 0.01, 0.0), (0.70, -0.06, 0.012), (1.0, -0.10, 0.03)],
        knots=[(0.30, 0.05, 0.30), (0.62, 0.04, 0.22)], stubs=[(0.30, 0.20, 0.075, 0.011, 0.5), (0.62, 0.70, 0.045, 0.008, 0.3)],
        nu=26, nv=8, tex=(768, 176), note="56 cm bleached branch with two stubs")))
    b.append(driftwood(atlas, "driftwood_small_b", dict(
        seed=391, length=0.33, radius=0.013, taper=0.35,
        spine=[(0.0, 0.0, 0.0), (0.3, 0.08, 0.0), (0.6, 0.10, 0.02), (1.0, 0.02, 0.0)],
        knots=[(0.55, 0.06, 0.28)], stubs=[(0.55, 0.30, 0.035, 0.007, 0.6)],
        nu=20, nv=7, tex=(512, 144), note="33 cm bleached stick, bent")))
    b.append(bottle_cap(atlas))
    b.append(plastic_bag(atlas))
    b.append(beach_chair(atlas))
    return b
