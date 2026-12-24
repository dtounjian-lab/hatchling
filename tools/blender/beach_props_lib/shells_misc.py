"""Other beach finds: keyhole sand dollar, fossil shark teeth, sea glass, a whelk shoulder fragment."""
import math

import numpy as np

from .core import (Region, Prop, Part, grid_part, mesh_part, merge_parts, settle, ground, fix_winding, clean_part,
                   rot_x, rot_y, rot_z)
from .noise import F, fbm, fbm1, perlin, ridged, worley, smoothstep, mix
from .blobs import make_blob, blob_prop
from . import shells_bivalve as sb

TAU = 2 * math.pi


# --------------------------------------------------------------------------- keyhole sand dollar

def sand_dollar(atlas):
    R = 0.040
    T_EDGE = 0.0016
    H0 = 0.0072
    SPAN = 2.12 * R
    # petals at 90 (front, +Y), 90 +- 72, 90 +- 144 degrees; slots beyond the four side petals, plus a longer
    # one at the back between the two rear petals
    petal_ang = [math.radians(90 + 72 * k) for k in range(5)]
    lun = [(petal_ang[1], 0.70, 0.25, 0.060), (petal_ang[2], 0.70, 0.25, 0.060), (petal_ang[3], 0.70, 0.25, 0.060),
           (petal_ang[4], 0.70, 0.25, 0.060), (math.radians(270), 0.565, 0.36, 0.066)]

    def r_out(ang):
        return R * (1.0 + 0.012 * np.cos(5 * (ang - math.radians(90))) + 0.022 * np.cos(2 * ang)
                    - 0.03 * np.clip(-np.sin(ang), 0, 1) ** 6)

    def lun_sdf(x, y):
        """Signed distance (m) to the nearest slot, negative inside."""
        best = np.full(np.shape(x), 1.0)
        for ang, rc, ln, wd in lun:
            ca, sa = math.cos(ang), math.sin(ang)
            a = x * ca + y * sa - rc * R
            b = -x * sa + y * ca
            half = (ln * R - wd * R) / 2
            d = np.hypot(np.maximum(np.abs(a) - half, 0.0), b) - wd * R / 2
            best = np.minimum(best, d)
        return best

    def z_top(x, y):
        r = np.hypot(x, y)
        ang = np.arctan2(y, x)
        q = np.clip(r / r_out(ang), 0, 1)
        z = T_EDGE + (H0 - T_EDGE) * (1 - q ** 2.2) ** 0.9
        z = z - 0.0005 * smoothstep(0.004, 0.0, lun_sdf(x, y))
        return z

    def f_top(U, V):
        x = (np.asarray(U, dtype=np.float64) - 0.5) * SPAN
        y = (np.asarray(V, dtype=np.float64) - 0.5) * SPAN
        return np.stack([x, y, z_top(x, y)], axis=-1)

    def f_bot(U, V):
        x = (np.asarray(U, dtype=np.float64) - 0.5) * SPAN
        y = (np.asarray(V, dtype=np.float64) - 0.5) * SPAN
        q = np.clip(np.hypot(x, y) / R, 0, 1)
        return np.stack([x, y, 0.0007 * (1 - q ** 2)], axis=-1)

    def petals(x, y):
        """Returns (inside petal 0..1, pore band 0..1, along-petal coordinate in meters)."""
        ins = np.zeros(np.shape(x), dtype=F)
        pore = np.zeros(np.shape(x), dtype=F)
        along = np.zeros(np.shape(x), dtype=F)
        for ang in petal_ang:
            ca, sa = math.cos(ang), math.sin(ang)
            a = x * ca + y * sa
            b = -x * sa + y * ca
            s = (a - 0.07 * R) / (0.43 * R)
            sc = np.clip(s, 0, 1)
            w = 0.092 * R * np.clip(np.sin(math.pi * sc ** 0.85), 0, 1) ** 0.7 + 1e-6
            t = np.abs(b) / w
            m = (s > 0) & (s < 1)
            ins = np.maximum(ins, (smoothstep(1.05, 0.9, t) * m).astype(F))
            pore = np.maximum(pore, (smoothstep(0.50, 0.62, t) * smoothstep(1.06, 0.94, t) * m).astype(F))
            along = np.where(m & (t < 1.1), a, along)
        return ins, pore, along

    def paint_top(ctx):
        P = ctx.P
        x, y = P[..., 0], P[..., 1]
        r = np.hypot(x, y)
        ang = np.arctan2(y, x)
        q = r / r_out(ang)
        ins, pore, along = petals(x, y)
        white = np.array([0.900, 0.885, 0.845], dtype=F)
        grey = np.array([0.780, 0.765, 0.720], dtype=F)
        tan = np.array([0.800, 0.730, 0.600], dtype=F)
        n = fbm(P * 45.0, 4, seed=121)
        color = mix(white, grey, smoothstep(-0.2, 0.5, n)[..., None] * 0.6)
        color = mix(color, tan, 0.35 * smoothstep(0.1, 0.6, fbm(P * 22.0 + 5.0, 3, seed=122)))
        slit = 0.5 + 0.5 * np.sin(along * TAU / 0.00075)
        color = mix(color, np.array([0.60, 0.57, 0.52], dtype=F), 0.55 * pore * (0.45 + 0.55 * slit))
        color = mix(color, np.array([0.86, 0.84, 0.79], dtype=F), 0.3 * ins * (1 - pore))
        # granular test: tiny tubercles
        f1, f2, gid = worley(P / 0.00055, seed=123)
        tub = smoothstep(0.42, 0.15, f1)
        # faint plate sutures radiating to the rim
        sut = smoothstep(0.92, 1.0, np.abs(np.sin(ang * 10.0 + 0.3 * np.sin(q * 9.0)))) * smoothstep(0.5, 0.75, q)
        ld = lun_sdf(x, y)
        edge = smoothstep(0.0022, 0.0, ld)
        height = (0.000030 * tub + 0.00012 * ins * (1 - pore) - 0.00006 * pore * slit - 0.00004 * sut
                  - 0.0002 * edge).astype(F)
        color = color * (1 - 0.10 * sut[..., None]) * (1 - 0.30 * edge[..., None]) * (0.96 + 0.06 * tub[..., None])
        rimw = smoothstep(0.93, 1.0, q)
        color = mix(color, grey * 0.95, 0.35 * rimw)
        ao = 1.0 - 0.45 * edge
        return {"color": color, "height": height, "rough": 0.86 - 0.05 * tub, "ao": ao}

    def paint_bot(ctx):
        P = ctx.P
        x, y = P[..., 0], P[..., 1]
        r = np.hypot(x, y)
        ang = np.arctan2(y, x)
        n = fbm(P * 45.0, 4, seed=126)
        color = mix(np.array([0.870, 0.850, 0.800], dtype=F), np.array([0.740, 0.715, 0.660], dtype=F),
                    smoothstep(-0.2, 0.5, n)[..., None] * 0.7)
        # food grooves: one from the mouth toward each slot, forking around it
        groove = np.zeros(r.shape, dtype=F)
        for ga, rc, ln, wd in lun:
            ca, sa = math.cos(ga), math.sin(ga)
            a = x * ca + y * sa
            b = -x * sa + y * ca
            fork = 0.055 * R * smoothstep(0.18 * R, (rc - ln / 2) * R, a) + 0.03 * R * smoothstep(rc * R, R, a)
            d = np.minimum(np.abs(b - fork), np.abs(b + fork))
            g = smoothstep(0.0007, 0.0002, d) * (a > 0.03 * R) * (a < 0.97 * R)
            groove = np.maximum(groove, g.astype(F))
        mouth = smoothstep(0.0022, 0.0014, r)
        f1, f2, gid = worley(P / 0.0006, seed=127)
        tub = smoothstep(0.42, 0.15, f1)
        ld = lun_sdf(x, y)
        edge = smoothstep(0.002, 0.0, ld)
        height = (0.000025 * tub - 0.00012 * groove - 0.0005 * mouth - 0.00015 * edge).astype(F)
        color = color * (1 - 0.25 * groove[..., None]) * (1 - 0.8 * mouth[..., None]) * (1 - 0.3 * edge[..., None])
        return {"color": color, "height": height, "rough": 0.88, "ao": 0.8 - 0.3 * edge}

    r_top = atlas.add(Region("sand_dollar_top", 640, 640, paint_top, func=f_top))
    r_bot = atlas.add(Region("sand_dollar_bot", 448, 448, paint_bot, func=f_bot))

    def build():
        from mathutils import Vector
        from mathutils.geometry import delaunay_2d_cdt
        pts, edges, loops = [], [], []

        def add_loop(xy):
            i0 = len(pts)
            pts.extend(xy)
            n = len(xy)
            edges.extend([(i0 + i, i0 + (i + 1) % n) for i in range(n)])
            loops.append(list(range(i0, i0 + n)))

        n_out = 64
        aa = np.linspace(0, TAU, n_out, endpoint=False)
        add_loop([(float(r_out(a) * math.cos(a)), float(r_out(a) * math.sin(a))) for a in aa])
        for ang, rc, ln, wd in lun:
            ca, sa = math.cos(ang), math.sin(ang)
            half = (ln * R - wd * R) / 2
            rad = wd * R / 2
            loop = []
            for k in range(5):
                t = -math.pi / 2 + math.pi * k / 4
                loop.append((half + rad * math.cos(t), rad * math.sin(t)))
            for k in range(5):
                t = math.pi / 2 + math.pi * k / 4
                loop.append((-half + rad * math.cos(t), rad * math.sin(t)))
            add_loop([(rc * R * ca + a_ * ca - b_ * sa, rc * R * sa + a_ * sa + b_ * ca) for a_, b_ in loop])
        n_bound = len(pts)
        # interior points on rings, kept away from the slots and the rim
        for rr, cnt in ((0.0, 1), (0.14, 8), (0.30, 14), (0.46, 20), (0.60, 26), (0.86, 40), (0.945, 52)):
            for i in range(cnt):
                a = TAU * (i + 0.37 * (cnt % 3)) / cnt
                x, y = rr * R * math.cos(a), rr * R * math.sin(a)
                if rr > 0.9:
                    x, y = (r_out(a) - 0.055 * R) * math.cos(a), (r_out(a) - 0.055 * R) * math.sin(a)
                if lun_sdf(np.array(x), np.array(y)) > 0.0022:
                    pts.append((x, y))
        res = delaunay_2d_cdt([Vector(p) for p in pts], edges, [], 0, 1e-7)
        vco = np.array([[v.x, v.y] for v in res[0]])
        faces = np.array([f for f in res[2] if len(f) == 3], dtype=np.int64)
        cen = vco[faces].mean(axis=1)
        cr = np.hypot(cen[:, 0], cen[:, 1])
        ca = np.arctan2(cen[:, 1], cen[:, 0])
        ok = (cr < r_out(ca)) & (lun_sdf(cen[:, 0], cen[:, 1]) > 0)
        faces = faces[ok]
        x, y = vco[:, 0], vco[:, 1]
        # top
        zt = z_top(x, y)
        e = 1e-4
        nx = -(z_top(x + e, y) - z_top(x - e, y)) / (2 * e)
        ny = -(z_top(x, y + e) - z_top(x, y - e)) / (2 * e)
        ntop = np.stack([nx, ny, np.ones_like(nx)], 1)
        ntop /= np.linalg.norm(ntop, axis=1, keepdims=True)
        uvt = np.stack([x / SPAN + 0.5, y / SPAN + 0.5], 1)
        top = mesh_part(r_top, np.stack([x, y, zt], 1), ntop, uvt, faces)
        zb = 0.0007 * (1 - np.clip(np.hypot(x, y) / R, 0, 1) ** 2)
        nbot = np.tile(np.array([0.0, 0.0, -1.0]), (len(x), 1))
        bot = mesh_part(r_bot, np.stack([x, y, zb], 1), nbot, uvt, faces[:, ::-1])
        parts = [top, bot]
        # walls around the rim and inside the slots
        for li, loop in enumerate(loops):
            idx = np.array(loop)
            lx, ly = np.array([pts[i][0] for i in loop]), np.array([pts[i][1] for i in loop])
            n = len(idx)
            tx = np.roll(lx, -1) - np.roll(lx, 1)
            ty = np.roll(ly, -1) - np.roll(ly, 1)
            ow = np.stack([ty, -tx, np.zeros(n)], 1)
            ow /= np.linalg.norm(ow, axis=1, keepdims=True)
            cx, cy = lx.mean(), ly.mean()
            sgn = np.sign(((lx - cx) * ow[:, 0] + (ly - cy) * ow[:, 1]).mean())
            ow *= sgn if li == 0 else -sgn  # rim faces outward, slot walls face into the slot
            ztop = z_top(lx, ly)
            zbot = 0.0007 * (1 - np.clip(np.hypot(lx, ly) / R, 0, 1) ** 2)
            A = np.stack([lx, ly, ztop], 1)
            B = np.stack([lx, ly, zbot], 1)
            up = np.array([0.0, 0.0, 1.0])
            nA = ow + 0.6 * up
            nA /= np.linalg.norm(nA, axis=1, keepdims=True)
            nB = ow - 0.6 * up
            nB /= np.linalg.norm(nB, axis=1, keepdims=True)
            verts = np.concatenate([A, B])
            norms = np.concatenate([nA, nB])
            ins = 0.985 if li == 0 else 1.0
            ruv = np.concatenate([np.stack([lx * ins / SPAN + 0.5, ly * ins / SPAN + 0.5], 1)] * 2)
            i = np.arange(n)
            j = (i + 1) % n
            tris = np.concatenate([np.stack([i, j, j + n], 1), np.stack([i, j + n, i + n], 1)])
            parts.append(fix_winding(mesh_part(r_top, verts, norms, ruv, tris)))
        part = merge_parts(parts)
        return Prop("sand_dollar", ground(part), "shells", size_note="8 cm keyhole urchin test, 7 mm high",
                    notes="five real slots (holes in the mesh)")

    return build


# --------------------------------------------------------------------------- fossil shark teeth

def shark_tooth(atlas, name, prm):
    H = prm["H"]
    vr = prm["root_frac"]
    Wb, Wr = prm["Wb"] * H, prm["Wr"] * H
    Tb, Tr = prm["Tb"] * H, prm["Tr"] * H
    arch, slant, pb = prm["arch"], prm["slant"], prm.get("pb", 0.95)
    seed = prm["seed"]

    def outline(V):
        t = np.clip((V - vr) / (1 - vr), 0, 1)
        w_blade = Wb * (1 - t) ** pb
        w_root = Wr * (0.80 + 0.20 * np.sin(math.pi * np.clip(V / vr, 0, 1) ** 0.7))
        k = smoothstep(vr - 0.07, vr + 0.03, V)
        return w_root * (1 - k) + w_blade * k, t

    def make(side):
        def f(U, V):
            U = np.asarray(U, dtype=np.float64)
            V = np.asarray(V, dtype=np.float64)
            a = 2 * U - 1
            w, t = outline(V)
            zb = arch * H * (1 - np.abs(a) ** 1.7)
            hgt = zb * (1 - V) ** 1.5 + V * H
            x = a * w + slant * H * t ** 1.5
            k = smoothstep(vr - 0.08, vr + 0.08, V)
            T0 = (Tr * (0.65 + 0.35 * np.sin(math.pi * np.clip(V / vr, 0, 1)))) * (1 - k) + Tb * (1 - 0.8 * t) * k
            T0 = T0 * smoothstep(0.0, 0.10, V) ** 0.5
            lens = np.clip(1 - np.abs(a) ** 2.2, 0, 1) ** (0.55 + 0.25 * k)
            T = T0 * lens
            y = (0.64 if side > 0 else -0.36) * T
            # tip points toward -Y (glTF +Z), lingual face up
            return np.stack([x, -hgt, y + 0.36 * Tr], axis=-1)

        return f

    def boundary(a, side):
        return vr + (0.045 if side > 0 else -0.03) * (1 - a * a) + 0.0

    def make_paint(side):
        def paint(ctx):
            U, V, P = ctx.U, ctx.V, ctx.P
            a = 2 * U - 1
            en = smoothstep(-0.012, 0.012, V - boundary(a, side) + 0.01 * fbm1(U * 9.0, 2, seed=seed)).astype(F)
            n = fbm(P * 160.0, 4, seed=seed + 1)
            streak = fbm1(U * 46.0 + 0.6 * V, 3, seed=seed + 2)
            e0, e1 = np.asarray(prm["enamel"][0], dtype=F), np.asarray(prm["enamel"][1], dtype=F)
            r0, r1 = np.asarray(prm["root"][0], dtype=F), np.asarray(prm["root"][1], dtype=F)
            enamel = mix(e0, e1, smoothstep(-0.1, 0.6, 0.6 * streak + 0.5 * n)[..., None])
            root = mix(r0, r1, smoothstep(-0.3, 0.4, fbm(P * 90.0, 4, seed=seed + 3))[..., None])
            pores = (worley(P / 0.00045, seed=seed + 4)[0] < 0.26).astype(F)
            root = root * (1 - 0.45 * pores[..., None])
            color = mix(root, enamel, en)
            # the band where enamel meets root is a little lighter and duller
            bl = np.exp(-((V - boundary(a, side)) / 0.03) ** 2).astype(F) * (0.5 if side > 0 else 0.25)
            color = mix(color, (e1 + r1) * 0.5 + 0.05, bl)
            edge = smoothstep(0.86, 0.97, np.abs(a)).astype(F) * en
            serr = prm.get("serr", 0.0) * (0.5 + 0.5 * np.sin(V * TAU * 42.0)) * edge
            color = color * (1 - 0.5 * serr[..., None])
            groove = np.exp(-(a / 0.07) ** 2) * smoothstep(vr * 0.9, vr * 0.3, V) * (1.0 if side > 0 else 0.0)
            height = ((0.000020 * streak + 0.000008 * n) * en + (0.00005 * n - 0.00009 * pores - 0.00020 * groove) * (1 - en)
                      - 0.00006 * serr).astype(F)
            rough = mix(0.86 + 0.0 * n, 0.14 + 0.10 * smoothstep(0.0, 0.6, n), en)
            return {"color": color, "height": height, "rough": rough, "ao": 1.0 - 0.3 * pores * (1 - en)}

        return paint

    f_up, f_dn = make(+1), make(-1)
    tw, th = prm.get("tex", (192, 256))
    r_up = atlas.add(Region(name + "_lingual", tw, th, make_paint(+1), func=f_up))
    r_dn = atlas.add(Region(name + "_labial", tw, th, make_paint(-1), func=f_dn))

    def build():
        us = np.linspace(0, 1, 11)
        vs = np.array([0.0, 0.05, 0.12, 0.22, vr - 0.06, vr + 0.02, vr + 0.14, 0.62, 0.76, 0.88, 0.96, 1.0])
        up = grid_part(r_up, f_up, us, vs, flip=True)
        dn = grid_part(r_dn, f_dn, us, vs, flip=False)
        part = fix_winding_outward(merge_parts([up, dn]))
        part = settle(part, rot_z(math.radians(prm.get("rz", 0.0))), search=0.25, steps=21)
        return Prop(name, part, "shells", size_note=prm["note"], notes="glossy enamel blade, matte root")

    return build


def fix_winding_outward(part):
    """Make normals and winding point away from the centroid (for closed convex-ish two-patch solids)."""
    c = part.verts.mean(axis=0)
    out = part.verts - c
    flipn = (part.normals * out).sum(axis=1) < 0
    n = part.normals.copy()
    n[flipn] *= -1
    return fix_winding(Part(part.verts, n, part.uvs, part.tris, part.vcol))


# --------------------------------------------------------------------------- sea glass

def sea_glass(atlas, name, variant):
    if variant == 0:
        dims = (0.0150, 0.0105, 0.0019)
        base, deep = np.array([0.60, 0.76, 0.66], dtype=F), np.array([0.42, 0.62, 0.52], dtype=F)
        planes = [((1, 0.25, 0), 0.74), ((-0.7, 0.8, 0), 0.70), ((-0.5, -1, 0), 0.72)]
        note = "3 cm, frosted sea-foam green"
        seed = 131
    else:
        dims = (0.0115, 0.0090, 0.0021)
        base, deep = np.array([0.66, 0.50, 0.30], dtype=F), np.array([0.50, 0.34, 0.18], dtype=F)
        planes = [((1, -0.4, 0), 0.72), ((-1, -0.2, 0), 0.78), ((0.1, 1, 0), 0.70), ((0.2, -1, 0), 0.80)]
        note = "2.3 cm, frosted amber brown"
        seed = 141
    f = make_blob(dims[0], dims[1], dims[2], e1=0.42, e2=0.9, planes=planes, plane_k=0.10, lump=0.05, lump_freq=1.6,
                  seed=seed, bend=0.05)

    def paint(ctx):
        P = ctx.P
        n = fbm(P * 120.0, 4, seed=seed + 1)
        color = mix(base, deep, smoothstep(-0.3, 0.5, n)[..., None] * 0.5)
        # frosting: dense tiny crescent pits, whiter on the rounded edges
        f1, f2, gid = worley(P / 0.00042, seed=seed + 2)
        pit = smoothstep(0.34, 0.12, f1) * (gid < 0.55)
        micro = perlin(P / 0.00016, seed=seed + 3)
        z = P[..., 2]
        edge = smoothstep(0.55, 1.0, np.abs(z - dims[2]) / dims[2]) * 0 + smoothstep(0.2, 0.9, fbm(P * 60.0 + 3.0, 3, seed=seed + 4))
        color = mix(color, np.array([0.90, 0.92, 0.90], dtype=F), 0.32 + 0.20 * edge + 0.16 * pit)
        height = (-0.000035 * pit + 0.000008 * micro).astype(F)
        return {"color": color, "height": height, "rough": 0.80 + 0.12 * pit + 0.04 * micro}

    return blob_prop(atlas, name, f, paint, (256, 128), 18, 9, "shells", size_note=note, search=0.3,
                     notes="frosted, a candidate for the game's translucency")


# --------------------------------------------------------------------------- whelk shoulder fragment

def whelk_fragment(atlas, whelk_shell):
    sh = whelk_shell
    k = sh.knots
    u1, u2 = float(sh.u_of(-2.25)), float(sh.u_of(-0.75))
    v1, v2 = k[0] + 0.01, k[5]
    um = (u1 + u2) / 2

    def surf(U, V):
        # mirrored in u so that dP/du x dP/dv points out of the shell
        return sh.surf(2 * um - np.asarray(U, dtype=np.float64), V)

    def po(ctx, u, w):
        P = ctx.P
        uu = 2 * um - u
        gl = fbm1(uu * 300.0, 3, seed=151, gain=0.6)
        n = fbm(P * 50.0, 4, seed=152)
        color = mix(np.array([0.93, 0.90, 0.83], dtype=F), np.array([0.84, 0.72, 0.56], dtype=F),
                    smoothstep(-0.1, 0.5, n)[..., None] * 0.6)
        th, g = sh.theta_of(uu)
        ph = th / TAU * 11.0 + 0.3 * fbm1(th * 1.3, 2, seed=6)
        st = smoothstep(0.86, 0.98, np.abs(np.mod(ph, 1.0) - 0.5) * 2.0)
        color = mix(color, np.array([0.55, 0.36, 0.26], dtype=F), 0.45 * st)
        pits = (worley(P / 0.0015, seed=153)[0] < 0.2).astype(F) * smoothstep(0.0, 0.5, n)
        return {"color": color * (1 + 0.04 * gl[..., None]) * (1 - 0.4 * pits[..., None]),
                "height": 0.00004 * gl - 0.0001 * pits, "rough": 0.72}

    def pi(ctx, u, w):
        n = fbm(ctx.P * 50.0, 3, seed=154)
        color = mix(np.array([0.95, 0.90, 0.80], dtype=F), np.array([0.90, 0.72, 0.52], dtype=F),
                    smoothstep(-0.2, 0.5, n)[..., None])
        return {"color": color, "height": 0.00001 * n, "rough": 0.34}

    win = sb.polar_window(((u1 + u2) / 2, (v1 + v2) / 2), ((u2 - u1) / 2 * 0.74, (v2 - v1) / 2 * 0.74), 11, sides=5, na=20)
    return sb.shard_prop(atlas, "shell_broken_c", surf, win, 0.0015, po, pi, tex=(400, 150), seed=11,
                         pose=rot_x(math.radians(100)), size_note="4 cm whelk shoulder with knobs")
