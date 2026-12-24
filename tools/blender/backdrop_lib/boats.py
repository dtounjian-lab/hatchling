"""Gulf boats, channel markers and a crab trap buoy. Waterline at z = 0 (glTF y = 0), bows toward glTF +Z.

Boats are authored in boat space (X forward, Y port, Z up) and rotated into Blender space at the end.
Material slot 0 "backdrop_boats" is opaque and single sided; slot 1 "backdrop_boats_cutout" is alpha tested and
double sided (sails, nets).
"""
import math

import numpy as np

from . import core
from .core import Mesh, vnorm, rng, smoothstep, frame_from

Z = np.array([0.0, 0.0, 1.0])
TO_BLENDER = np.array([[0.0, 1.0, 0.0], [-1.0, 0.0, 0.0], [0.0, 0.0, 1.0]])


def make_materials(paths):
    return [core.make_material("backdrop_boats", paths),
            core.make_material("backdrop_boats_cutout", paths, alpha=True, double_sided=True)]


class BB:
    def __init__(self, name, atlas):
        self.name = name
        self.m = Mesh(name)
        self.A = atlas
        self.info = {}

    def finish(self):
        out = Mesh(self.name)
        out.merge(self.m, M=TO_BLENDER)
        out.info = self.info
        return out

    # ------------------------------------------------------------------ small parts
    def rod(self, a, b, r, region="alu", sides=3, caps=(False, False), **kw):
        R = self.A[region]
        self.m.rod(a, b, r, R, sides=sides, caps=caps, **kw)

    def pipe(self, pts, r, region="alu", sides=4, **kw):
        self.m.tube(np.asarray(pts, dtype=np.float64), r, sides, self.A[region], **kw)

    def box(self, lo, hi, region, faces="xXyYzZ"):
        self.m.box(lo, hi, self.A[region], faces=faces)

    def obox(self, center, size, region, M=None):
        t = Mesh()
        h = np.asarray(size, dtype=np.float64) * 0.5
        t.box(-h, h, self.A[region])
        self.m.merge(t, M=M, t=center)

    def ellipsoid(self, center, radii, region, sides=8, rings=5, uvr=(0, 0, 1, 1), axis="z", power=2.0, **kw):
        """Ellipsoid; power > 2 makes it boxier (superellipsoid)."""
        th = np.linspace(0.02, math.pi - 0.02, rings + 1)
        ph = np.linspace(0, 2 * math.pi, sides + 1)
        T, Pp = np.meshgrid(th, ph, indexing="ij")
        unit = np.stack([np.sin(T) * np.cos(Pp), np.sin(T) * np.sin(Pp), -np.cos(T)], -1)
        if power != 2.0:
            unit = np.sign(unit) * np.abs(unit) ** (2.0 / power)
        if axis == "x":
            unit = unit[..., [2, 0, 1]]
        rad = np.asarray(radii, dtype=np.float64)
        P = unit * rad + np.asarray(center, dtype=np.float64)
        N = vnorm(unit / rad)
        u0, v0, u1, v1 = uvr
        UV = np.stack([u0 + (u1 - u0) * Pp / (2 * math.pi), v0 + (v1 - v0) * T / math.pi], -1)
        self.m.grid(P, UV, self.A[region], normals=N, flip=True, **kw)

    def ring(self, center, normal, R, r, region="rubber", n=10, sides=4):
        Fm = frame_from(normal)
        a = np.linspace(0, 2 * math.pi, n + 1)
        pts = np.asarray(center) + R * (np.cos(a)[:, None] * Fm[:, 0] + np.sin(a)[:, None] * Fm[:, 1])
        self.m.tube(pts, r, sides, self.A[region], up=Fm[:, 2])

    def plate(self, prof, thick, region, y=0.0):
        """Flat plate in the XZ plane from a convex profile [(x, z)], counter-clockwise seen from +Y (port)."""
        R = self.A[region]
        P = np.array([[p[0], y, p[1]] for p in prof], dtype=np.float64)
        lo, hi = P.min(0), P.max(0)
        uv = [[(p[0] - lo[0]) / max(hi[0] - lo[0], 1e-6), (p[2] - lo[2]) / max(hi[2] - lo[2], 1e-6)] for p in P]
        off = np.array([0, thick * 0.5, 0])
        self.m.poly((P - off)[::-1], R, uv[::-1])
        self.m.poly(P + off, R, uv)
        k = len(P)
        for i in range(k):
            j = (i + 1) % k
            self.m.add([P[i] - off, P[i] + off, P[j] + off, P[j] - off], [[0, 1, 2], [0, 2, 3]],
                       R.uvs([uv[i], uv[i], uv[j], uv[j]]))

    def foil(self, top, bottom, chord_top, chord_bot, region, thick=0.12, sides=8):
        self.m.tube(np.array([top, bottom], dtype=np.float64), [chord_top * 0.5, chord_bot * 0.5], sides, self.A[region],
                    caps=(True, True), up=(0, 1, 0), squash=thick)

    def prop(self, c, axis, R, hub, nb, region="bronze"):
        c = np.asarray(c, dtype=np.float64)
        Fm = frame_from(axis)
        ax = Fm[:, 2]
        self.m.lathe([(0.0, -hub * 1.3), (hub, -hub * 0.8), (hub * 0.9, hub * 0.8), (0.0, hub * 2.2)], 6, self.A[region],
                     origin=c, axis_frame=Fm)
        fr = np.array([0.0, 0.3, 0.65, 0.9, 1.0])
        chord = np.array([0.34, 0.62, 0.70, 0.46, 0.12]) * R
        beta = np.radians([62, 50, 38, 30, 27])
        for k in range(nb):
            a = 2 * math.pi * k / nb
            er = math.cos(a) * Fm[:, 0] + math.sin(a) * Fm[:, 1]
            et = -math.sin(a) * Fm[:, 0] + math.cos(a) * Fm[:, 1]
            rows = []
            for i in range(len(fr)):
                rr = hub * 0.8 + (R - hub * 0.8) * fr[i]
                cd = math.cos(beta[i]) * et + math.sin(beta[i]) * ax
                p = c + er * rr + cd * (0.12 * chord[i])
                rows.append([p - cd * chord[i] * 0.5, p + cd * chord[i] * 0.5])
            UV = np.array([[[0.1, i / 4.0], [0.9, i / 4.0]] for i in range(len(fr))])
            self.m.grid(np.array(rows), UV, self.A[region], two_sided=True)
        self.info.setdefault("propellers", []).append({"center_boat_xyz": [round(float(v), 3) for v in c], "radius": R,
                                                        "blades": nb})

    # ------------------------------------------------------------------ hull
    def hull(self, spec, nt, nb, ns, side_region, bottom_region, hard_chine=False):
        t = np.linspace(0, 1, nt)
        x0, zk, yw, zw, ys, zs = (np.asarray(spec[k](t), dtype=np.float64) * np.ones(nt) for k in
                                  ("x", "keel", "wl_y", "wl_z", "sheer_y", "sheer_z"))
        p = np.asarray(spec.get("p", 2.0), dtype=np.float64) * np.ones(nt)
        fl = np.asarray(spec.get("flare", 1.0), dtype=np.float64) * np.ones(nt)
        rake = np.asarray(spec["rake"](t), dtype=np.float64) * np.ones(nt)
        rows = []
        for j in range(nb + 1):
            ph = (j / nb) * math.pi / 2
            y = yw * math.sin(ph) ** (2.0 / p) if j else np.zeros(nt)
            z = zk + (zw - zk) * (1 - math.cos(ph) ** (2.0 / p)) if j < nb else zw.copy()
            rows.append(np.stack([x0 + rake * z, y, z], 1))
        for k in range(1, ns + 1):
            s = k / ns
            y = yw + (ys - yw) * s ** fl
            z = zw + (zs - zw) * s
            rows.append(np.stack([x0 + rake * z, y, z], 1))
        P = np.stack(rows, 1)  # (nt, nb + ns + 1, 3), port side
        dt = np.gradient(P, axis=0)
        dv = np.gradient(P, axis=1)
        N = np.cross(dv, dt)
        ln = np.linalg.norm(N, axis=-1, keepdims=True)
        N = np.where(ln > 1e-9, N / np.maximum(ln, 1e-12), np.array([0.0, 1.0, 0.0]))
        for i in range(nt - 1, -1, -1):  # collapsed bow rows borrow the next station aft
            bad = ln[i, :, 0] < 1e-6
            if bad.any() and i > 0:
                N[i, bad] = N[i - 1, bad]
        Rs, Rb = self.A[side_region], self.A[bottom_region]
        tt = np.broadcast_to(t[:, None], (nt, nb + ns + 1))
        vb = np.broadcast_to((np.arange(nb + 1) / nb)[None], (nt, nb + 1))
        vs = np.broadcast_to((np.arange(ns + 1) / ns)[None], (nt, ns + 1))
        mir = np.array([1.0, -1.0, 1.0])
        for sgn in (1, -1):
            Pp = P if sgn > 0 else P * mir
            Nn = N if sgn > 0 else N * mir
            nb_ = None if hard_chine else Nn[:, :nb + 1]
            ns_ = None if hard_chine else Nn[:, nb:]
            self.m.grid(Pp[:, :nb + 1], np.stack([tt[:, :nb + 1], vb], -1), Rb, flip=(sgn > 0), normals=nb_)
            self.m.grid(Pp[:, nb:], np.stack([tt[:, nb:], vs], -1), Rs, flip=(sgn > 0), normals=ns_)
        # transom
        sec = P[0]
        if sec[-1, 1] > 0.05:
            ring = np.concatenate([(sec * mir), sec[::-1][:-1]])  # keel, starboard up, port down
            ctr = np.array([sec[:, 0].mean(), 0.0, 0.5 * (sec[0, 2] + sec[-1, 2])])
            ymax = max(sec[:, 1].max(), 1e-6)
            uv = lambda q: [0.02 + 0.10 * (q[1] / ymax * 0.5 + 0.5), float(np.clip((q[2] - zw[0]) / max(zs[0] - zw[0], 1e-6), 0, 1))]
            verts = [ctr] + list(ring)
            tris = [[0, 1 + i, 1 + (i + 1) % len(ring)] for i in range(len(ring))]
            self.m.add(verts, tris, Rs.uvs([uv(q) for q in verts]))
        return dict(t=t, P=P, sheer=P[:, -1], nb=nb, ns=ns)

    def deck(self, hd, zdeck, margin, region, crown=0.04, i0=0, i1=None, cap="gelcoat", liner="gelcoat", cap_w=0.12):
        """Deck at height zdeck (scalar or per station) fitted inside the hull, plus rail cap and inner liner."""
        Pall = hd["P"]
        nt = len(Pall)
        zdeck = np.broadcast_to(np.asarray(zdeck, dtype=np.float64), (nt,))
        idx = range(nt)[i0:i1]
        S = Pall[i0:i1, -1]
        n = len(S)
        zd = np.minimum(zdeck[i0:i1], S[:, 2] - 0.01)
        yin = np.array([max(float(np.interp(zd[k], Pall[i, :, 2], Pall[i, :, 1])) - margin, 0.0) for k, i in enumerate(idx)])
        ycap = np.maximum(S[:, 1] - cap_w, 0.0)
        R = self.A[region]
        x = S[:, 0]
        xd = np.array([float(np.interp(zd[k], Pall[i, :, 2], Pall[i, :, 0])) for k, i in enumerate(idx)])
        Pd = np.stack([np.stack([xd, yin, zd], 1), np.stack([xd, np.zeros(n), zd + crown], 1), np.stack([xd, -yin, zd], 1)], 1)
        su, sv = R.size_m
        u = np.clip((x - x.min()) / max(su, x.max() - x.min()), 0, 1)
        ym = max(yin.max(), 1e-6)
        UV = np.stack([np.stack([u, 0.5 + 0.5 * yin / ym], 1), np.stack([u, np.full(n, 0.5)], 1),
                       np.stack([u, 0.5 - 0.5 * yin / ym], 1)], 1)
        self.m.grid(Pd, UV, R, flip=True)
        Rc, Rl = self.A[cap], self.A[liner]
        for sgn in (1, -1):
            outer = S * np.array([1, sgn, 1])
            inner = np.stack([x, sgn * ycap, S[:, 2]], 1)
            low = np.stack([xd, sgn * yin, zd], 1)
            uvc = np.stack([np.stack([u, np.zeros(n)], 1), np.stack([u, np.full(n, 0.2)], 1)], 1)
            self.m.grid(np.stack([outer, inner], 1), uvc, Rc, flip=(sgn > 0))
            uvl = np.stack([np.stack([u, np.full(n, 0.9)], 1), np.stack([u, np.full(n, 0.1)], 1)], 1)
            self.m.grid(np.stack([inner, low], 1), uvl, Rl, flip=(sgn > 0))
        return Pd

    def rail(self, pts, height, r=0.018, region="alu", every=2, sides=3):
        """Tube rail above a line of points, with stanchions."""
        pts = np.asarray(pts, dtype=np.float64)
        top = pts + Z * height
        self.pipe(top, r, region, sides=sides)
        for i in range(0, len(pts), every):
            self.rod(pts[i], top[i], r * 0.9, region)


def sym(fn):
    fn(1.0)
    fn(-1.0)


def truss(B, a, b, w_mid, region="steel_white", bays=11, r_chord=0.032, r_lace=0.017):
    """Three-chord lattice boom from a to b, widest in the middle (Gulf shrimp boat outrigger)."""
    a = np.asarray(a, dtype=np.float64)
    b = np.asarray(b, dtype=np.float64)
    Fm = frame_from(b - a)
    ang = [math.pi / 2, math.pi * 7 / 6, math.pi * 11 / 6]

    def node(k, s):
        w = w_mid * (0.22 + 0.78 * math.sin(math.pi * min(max(s, 0.0), 1.0)) ** 0.6)
        return a + (b - a) * s + (math.cos(ang[k]) * Fm[:, 0] + math.sin(ang[k]) * Fm[:, 1]) * w

    ss_ = np.linspace(0, 1, bays + 1)
    for k in range(3):
        B.pipe([node(k, s) for s in ss_[::2]] + ([node(k, 1.0)] if bays % 2 else []), r_chord, region, sides=3)
        for i in range(bays):
            B.rod(node(k, ss_[i]), node((k + 1) % 3, ss_[i + 1]), r_lace, region)


def outboard(B, ex, y, atlas):
    """Outboard engine hung on the transom at x = ex: cowling above, lower unit and propeller in the water."""
    B.box((ex - 0.16, y - 0.13, 0.15), (ex + 0.02, y + 0.13, 0.66), "engine_mid")
    B.ellipsoid((ex - 0.42, y, 1.02), (0.37, 0.215, 0.33), "engine", sides=10, rings=6, uvr=(0, 1, 1, 0), power=3.2)
    B.box((ex - 0.62, y - 0.17, 0.62), (ex - 0.14, y + 0.17, 0.72), "engine_mid")
    B.m.tube(np.array([[ex - 0.38, y, 0.66], [ex - 0.4, y, 0.2], [ex - 0.43, y, -0.42]]), [0.14, 0.11, 0.09], 6, atlas["engine_mid"],
             up=(0, 1, 0), squash=0.5)
    B.box((ex - 0.80, y - 0.15, -0.235), (ex - 0.28, y + 0.15, -0.215), "engine_mid")
    B.ellipsoid((ex - 0.47, y, -0.5), (0.30, 0.075, 0.075), "engine_mid", sides=6, rings=5, axis="x")
    B.plate([(ex - 0.36, -0.55), (ex - 0.62, -0.55), (ex - 0.66, -0.82), (ex - 0.52, -0.78)], 0.02, "engine_mid", y=y)
    B.prop((ex - 0.80, y, -0.5), (-1, 0, 0), 0.19, 0.05, 3, "alu")


# --------------------------------------------------------------------------- center console

def build_center_console(atlas):
    B = BB("boat_center_console", atlas)
    ss = smoothstep
    spec = dict(
        x=lambda t: -3.5 + 6.75 * t,
        keel=lambda t: -0.42 + 0.50 * ss(0.5, 1.0, t) ** 1.8,
        wl_y=lambda t: 1.2 * (1 - ss(0.3, 1.0, t) ** 1.8) * (0.93 + 0.07 * ss(0.0, 0.3, t)),
        wl_z=lambda t: -0.07 + 0.50 * ss(0.4, 1.0, t) ** 1.6,
        sheer_y=lambda t: 1.27 * (1 - ss(0.45, 1.0, t) ** 2.6) ** 0.9 * (0.97 + 0.03 * ss(0.0, 0.3, t)),
        sheer_z=lambda t: 0.74 + 0.36 * t ** 2.2,
        rake=lambda t: 0.5 * ss(0.72, 1.0, t),
        p=1.15, flare=0.75)
    nt = 34
    hd = B.hull(spec, nt, 5, 4, "hull_navy", "gelcoat_bottom", hard_chine=True)
    sh = hd["sheer"]
    zdeck = 0.24
    ist = 21  # station where the cockpit sole steps up to the casting deck
    zfore = sh[:, 2] - 0.14
    B.deck(hd, zdeck, 0.02, "nonskid", crown=0.0, i1=ist + 1, cap_w=0.15)
    Pf = B.deck(hd, zfore, 0.02, "nonskid", crown=0.02, i0=ist, cap_w=0.15)
    ystep = float(np.interp(zdeck, hd["P"][ist, :, 2], hd["P"][ist, :, 1]))
    B.m.add([(Pf[0, 0, 0], Pf[0, 0, 1], zfore[ist]), (Pf[0, 0, 0], -Pf[0, 0, 1], zfore[ist]), (sh[ist, 0], -ystep, zdeck),
             (sh[ist, 0], ystep, zdeck)], [[0, 1, 2], [0, 2, 3]], atlas["gelcoat"].uvs([[0, 0.3], [1, 0.3], [1, 0], [0, 0]]))
    sym(lambda s: B.pipe(sh[:-1] * np.array([1, s, 1]) + np.array([0, s * 0.02, -0.03]), 0.028, "rubber", sides=3))
    xs_ = sh[ist, 0]
    B.box((xs_ - 0.02, -0.5, zfore[ist]), (xs_ + 0.75, 0.5, zfore[ist] + 0.08), "cushion")
    # console, seat in front, windshield, wheel, electronics
    B.box((-0.35, -0.42, zdeck), (0.5, 0.42, 1.28), "gelcoat")
    B.box((0.5, -0.36, zdeck), (0.9, 0.36, 0.72), "gelcoat")
    B.box((0.5, -0.34, 0.72), (0.9, 0.34, 0.80), "cushion")
    B.box((0.44, -0.34, 0.80), (0.52, 0.34, 1.15), "cushion")
    Rw = atlas["port_dark"]
    wq = [(0.38, -0.44, 1.28), (0.38, 0.44, 1.28), (0.18, 0.40, 1.80), (0.18, -0.40, 1.80)]
    B.m.add(wq, [[0, 1, 2], [0, 2, 3]], Rw.uvs([[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]]), two_sided=True)
    B.pipe([wq[0], wq[3], wq[2], wq[1]], 0.014, "alu", sides=3)
    B.ring((-0.42, 0.0, 1.18), (1, 0, 0.35), 0.19, 0.018, "alu", n=10, sides=3)
    B.rod((-0.35, 0, 1.12), (-0.42, 0, 1.18), 0.02, "alu")
    B.obox((-0.2, 0.0, 1.36), (0.08, 0.5, 0.2), "rubber", M=core.rot_y(-0.35))
    # leaning post with rod holders, cooler under it
    B.box((-1.3, -0.48, 0.92), (-0.95, 0.48, 1.04), "cushion")
    B.box((-1.36, -0.48, 1.04), (-1.28, 0.48, 1.40), "cushion")
    B.box((-1.28, -0.36, zdeck), (-0.98, 0.36, 0.66), "gelcoat")
    for (x, y) in ((-1.25, -0.44), (-1.25, 0.44), (-1.0, -0.44), (-1.0, 0.44)):
        B.rod((x, y, zdeck), (x, y, 0.92), 0.02, "alu")
    for y in (-0.36, -0.12, 0.12, 0.36):
        B.rod((-1.42, y, 0.95), (-1.5, y, 1.34), 0.028, "alu", sides=4)
    # transom: livewell box, stern seats, cleats, stern light
    B.box((-3.38, -0.9, zdeck), (-2.95, 0.9, 0.78), "gelcoat")
    B.box((-3.36, -0.86, 0.78), (-2.97, -0.2, 0.84), "cushion")
    B.box((-3.36, 0.2, 0.78), (-2.97, 0.86, 0.84), "cushion")
    for (ci, sgn) in ((2, 1), (2, -1), (15, 1), (15, -1), (27, 1), (27, -1)):
        c = sh[ci] * np.array([1, sgn, 1]) + np.array([0, -sgn * 0.08, 0.03])
        B.obox(c, (0.2, 0.035, 0.04), "alu")
    B.rod((-3.2, 1.0, sh[1, 2]), (-3.25, 1.0, sh[1, 2] + 1.0), 0.012, "alu")
    B.ellipsoid((-3.25, 1.0, sh[1, 2] + 1.03), (0.03, 0.03, 0.04), "lens_white", sides=5, rings=3)
    sym(lambda s: B.obox((-3.52, s * 0.85, -0.2), (0.3, 0.3, 0.02), "alu"))  # trim tabs
    # rods in the gunwale holders
    for (ci, sgn, lean) in ((6, 1, -0.3), (9, -1, -0.25), (5, -1, -0.35)):
        a = sh[ci] * np.array([1, sgn, 1]) + np.array([0, -sgn * 0.09, -0.05])
        d = vnorm(np.array([lean, sgn * 0.25, 1.0]))
        B.pipe([a, a + d * 1.0, a + d * 2.1 + np.array([-0.12, 0, -0.06])], [0.014, 0.009, 0.004], "rubber", sides=3)
        B.obox(a + d * 0.35 + np.array([0.04, 0, 0]), (0.07, 0.05, 0.09), "alu")
    # T-top: legs, frame, canvas, rocket launcher with rods, antenna, outriggers, light, radar dome
    ztop = 2.22
    for (x, y, xt) in ((-0.3, 0.44, -0.7), (0.45, 0.44, 0.75)):
        sym(lambda s: B.pipe([(x, s * y, zdeck), (x, s * y, 1.2), (xt, s * 0.72, ztop)], 0.024, "alu", sides=4))
    sym(lambda s: B.rod((-0.3, s * 0.44, 1.2), (0.45, s * 0.44, 1.2), 0.02, "alu"))
    sym(lambda s: B.rod((-0.7, s * 0.72, ztop), (0.75, s * 0.72, ztop), 0.024, "alu", sides=4))
    B.rod((-0.7, -0.72, ztop), (-0.7, 0.72, ztop), 0.024, "alu", sides=4)
    B.rod((0.75, -0.72, ztop), (0.75, 0.72, ztop), 0.024, "alu", sides=4)
    B.box((-1.0, -0.85, ztop + 0.02), (1.0, 0.85, ztop + 0.08), "canvas")
    B.box((-0.55, -0.4, ztop - 0.18), (0.4, 0.4, ztop + 0.02), "gelcoat")
    B.ellipsoid((0.45, -0.35, ztop + 0.16), (0.2, 0.2, 0.09), "gelcoat", sides=8, rings=3)
    for i, y in enumerate((-0.6, -0.3, 0.0, 0.3, 0.6)):
        a = np.array([-1.0, y, ztop - 0.05])
        d = vnorm(np.array([-0.45, 0.0, 1.0]))
        B.rod(a, a + d * 0.32, 0.03, "alu", sides=4)
        if i in (0, 2, 4):
            B.pipe([a + d * 0.05, a + d * 1.1, a + d * 2.2 + np.array([-0.15, 0, -0.05])], [0.014, 0.009, 0.004], "rubber", sides=3)
            B.obox(a + d * 0.45 + np.array([0.04, 0, 0]), (0.07, 0.05, 0.09), "alu")
    sym(lambda s: B.pipe([(0.2, s * 0.85, ztop + 0.05), (-1.4, s * 1.9, ztop + 1.5), (-3.0, s * 2.7, ztop + 2.7)],
                         [0.022, 0.016, 0.008], "alu", sides=3))
    B.pipe([(0.8, 0.6, ztop + 0.08), (0.75, 0.62, ztop + 1.3), (0.6, 0.66, ztop + 2.4)], [0.012, 0.008, 0.004], "gelcoat", sides=3)
    B.rod((0.0, 0.0, ztop + 0.08), (0.0, 0.0, ztop + 0.38), 0.012, "alu")
    B.ellipsoid((0.0, 0.0, ztop + 0.42), (0.035, 0.035, 0.045), "lens_white", sides=5, rings=3)
    # bow rail and bow light
    fw = sh[20:nt - 1]
    sym(lambda s: B.rail(fw * np.array([1, s, 1]) + np.array([-0.05, -s * 0.09, 0.0]), 0.28, r=0.016, every=2))
    B.obox(sh[-1] + np.array([-0.18, 0.0, 0.06]), (0.1, 0.12, 0.06), "lens_red")
    # twin outboards
    for y in (-0.36, 0.36):
        outboard(B, -3.5, y, atlas)
    B.info.update({"length_m": 7.0, "waterline_y": 0.0, "note": "twin outboards; lower units and 3 blade propellers under the transom"})
    return B.finish()


# --------------------------------------------------------------------------- shrimp trawler

def build_shrimper(atlas):
    B = BB("boat_shrimper", atlas)
    ss = smoothstep
    L = 13.9
    spec = dict(
        x=lambda t: -7.5 + L * t,
        keel=lambda t: -0.55 - 0.8 * ss(0.0, 0.3, t) + 1.3 * ss(0.55, 1.0, t) ** 1.6,
        wl_y=lambda t: 2.35 * (1 - t ** 3.2) ** 0.85 * (0.87 + 0.13 * ss(0.0, 0.3, t)),
        wl_z=lambda t: 0.0 * t,
        sheer_y=lambda t: 2.5 * (1 - t ** 4.2) ** 0.72 * (0.9 + 0.1 * ss(0.0, 0.3, t)),
        sheer_z=lambda t: 1.3 + 0.22 * (1 - ss(0.0, 0.3, t)) + 1.95 * ss(0.35, 1.0, t) ** 1.4,
        rake=lambda t: 0.42 * ss(0.7, 1.0, t),
        p=2.5, flare=1.15)
    hd = B.hull(spec, 36, 6, 5, "hull_work", "bottom_red")
    sh = hd["sheer"]
    t = hd["t"]
    drop = 0.62 - 0.3 * ss(0.58, 0.72, t)
    B.deck(hd, sh[:, 2] - drop, 0.02, "deck_work", crown=0.06, cap="steel_white", liner="house_work", cap_w=0.1)
    # guard rails along the topsides
    for row, off in ((hd["nb"] + 2, 0.03), (hd["nb"] + 4, 0.03)):
        sym(lambda s_: B.pipe(hd["P"][1:-1, row] * np.array([1, s_, 1]) + np.array([0, s_ * off, 0]), 0.045, "steel_white", sides=3))
    zd = lambda x: float(np.interp(x, sh[:, 0], sh[:, 2] - drop))
    yb = lambda x: float(np.interp(x, sh[:, 0], sh[:, 1]))
    # keel, skeg, shoe, propeller, rudder
    B.plate([(-5.9, -0.55), (-5.75, -2.0), (4.4, -1.75), (5.3, -0.7)], 0.26, "bottom_red")
    B.plate([(-7.1, -1.9), (-7.1, -2.04), (-5.7, -2.04), (-5.7, -1.9)], 0.14, "bottom_red")
    B.rod((-5.85, 0, -1.22), (-6.25, 0, -1.22), 0.08, "bronze", sides=6)
    B.prop((-6.33, 0.0, -1.22), (-1, 0, 0), 0.56, 0.11, 4)
    B.foil((-6.9, 0, -0.45), (-6.9, 0, -1.92), 0.85, 0.78, "bottom_red", thick=0.1)
    B.rod((-6.85, 0, 0.3), (-6.85, 0, -0.5), 0.05, "steel_rust", sides=5)
    # wheelhouse, forward
    hx0, hx1 = 1.0, 4.3
    hz0 = zd(2.5) - 0.05
    hz1 = hz0 + 2.25
    w0, w1 = 1.35, 1.0
    Rh = atlas["house_work"]
    Rp = atlas["port"]
    corners = [(hx0, w0), (hx1, w1), (hx1, -w1), (hx0, -w0)]

    def hwall(a, b, wins, door=False):
        a3, b3 = np.array([a[0], a[1], hz0]), np.array([b[0], b[1], hz0])
        Lw = np.linalg.norm(b3 - a3)
        B.m.add([a3, b3, b3 + Z * 2.25, a3 + Z * 2.25], [[0, 1, 2], [0, 2, 3]],
                Rh.uvs([[0, 0], [min(Lw / 3, 1), 0], [min(Lw / 3, 1), 0.94], [0, 0.94]]))
        d = vnorm(b3 - a3)
        n = np.cross(d, Z)
        for k in range(wins):
            c = a3 + d * (Lw * (k + 0.5) / wins) + Z * 1.5 + n * 0.02
            hw = min(Lw / wins * 0.36, 0.42)
            B.m.add([c - d * hw - Z * 0.34, c + d * hw - Z * 0.34, c + d * hw + Z * 0.34, c - d * hw + Z * 0.34],
                    [[0, 1, 2], [0, 2, 3]], Rp.uvs([[0, 0], [1, 0], [1, 1], [0, 1]]))
        if door:
            c = a3 + d * (Lw * 0.3) + n * 0.02
            B.m.add([c - d * 0.33 + Z * 0.1, c + d * 0.33 + Z * 0.1, c + d * 0.33 + Z * 1.95, c - d * 0.33 + Z * 1.95],
                    [[0, 1, 2], [0, 2, 3]], atlas["steel_white"].uvs([[0, 0.4], [1, 0.4], [1, 0.6], [0, 0.6]]))

    hwall(corners[1], corners[0], 3)           # port side
    hwall(corners[3], corners[2], 3)           # starboard side
    hwall(corners[2], corners[1], 3)           # front
    hwall(corners[0], corners[3], 1, door=True)  # aft
    # roof with a visor
    rp = [(hx0 - 0.45, w0 + 0.22, hz1), (hx1 + 0.55, w1 + 0.2, hz1), (hx1 + 0.55, -w1 - 0.2, hz1), (hx0 - 0.45, -w0 - 0.22, hz1)]
    Rg = atlas["gelcoat"]
    top = np.array([[p[0], p[1], p[2] + 0.1] for p in rp])
    bot = np.array(rp)
    B.m.poly(top[::-1], Rg, [[0, 0], [1, 0], [1, 1], [0, 1]])
    B.m.poly(bot, atlas["house_work"], [[0, 0], [1, 0], [1, 0.3], [0, 0.3]])
    for i in range(4):
        j = (i + 1) % 4
        B.m.add([bot[j], bot[i], top[i], top[j]], [[0, 1, 2], [0, 2, 3]], Rg.uvs([[0, 0], [1, 0], [1, 0.1], [0, 0.1]]))
    # on the roof: light mast with radar, antennas, horn, searchlight, exhaust stack
    zr = hz1 + 0.1
    B.rod((2.6, 0, zr), (2.6, 0, zr + 2.3), 0.05, "steel_white", sides=5)
    B.rod((2.6, -0.7, zr + 1.6), (2.6, 0.7, zr + 1.6), 0.03, "steel_white", sides=4)
    B.ellipsoid((3.0, 0, zr + 0.5), (0.33, 0.33, 0.12), "gelcoat", sides=8, rings=3)
    B.rod((3.0, 0, zr), (3.0, 0, zr + 0.4), 0.05, "steel_white", sides=4)
    B.ellipsoid((2.6, 0, zr + 2.38), (0.06, 0.06, 0.08), "lens_white", sides=5, rings=3)
    sym(lambda s: B.pipe([(2.2, s * 0.9, zr), (2.15, s * 0.95, zr + 1.8), (2.0, s * 1.05, zr + 3.4)], [0.014, 0.01, 0.005], "gelcoat",
                         sides=3))
    B.ellipsoid((3.9, 0.5, zr + 0.22), (0.16, 0.14, 0.14), "alu", sides=6, rings=3)
    B.rod((3.9, 0.5, zr), (3.9, 0.5, zr + 0.1), 0.03, "alu")
    B.rod((1.25, -0.8, hz0 + 1.2), (1.25, -0.8, zr + 1.5), 0.1, "steel_rust", sides=6, caps=(False, True))
    B.obox((hx1 - 0.6, w1 + 0.12, hz0 + 1.75), (0.22, 0.1, 0.16), "lens_red")
    B.obox((hx1 - 0.6, -w1 - 0.12, hz0 + 1.75), (0.22, 0.1, 0.16), "lens_green")
    B.ring((hx0 + 0.9, w0 + 0.03, hz0 + 1.0), (0.1, 1, 0), 0.3, 0.06, "lens_red", n=10, sides=4)
    # main mast, boom, outriggers, rigging
    mx = 0.45
    mz0, mz1 = zd(mx), 10.4
    B.m.tube(np.array([[mx, 0, mz0], [mx, 0, 5.5], [mx, 0, mz1]]), [0.13, 0.11, 0.07], 6, atlas["steel_white"], caps=(False, True))
    B.rod((mx, -0.9, 8.6), (mx, 0.9, 8.6), 0.04, "steel_white", sides=4)
    B.ellipsoid((mx, 0, mz1 + 0.08), (0.06, 0.06, 0.08), "lens_white", sides=5, rings=3)
    boom_a, boom_b = np.array([mx - 0.1, 0, mz0 + 1.9]), np.array([-5.3, 0, 5.6])
    B.m.tube(np.array([boom_a, boom_b]), [0.09, 0.06], 5, atlas["steel_white"], caps=(False, True))
    B.rod((mx, 0, mz1 - 0.3), boom_b, 0.018, "rope")
    B.rod(boom_b, (-7.3, 0, zd(-7.3) + 0.7), 0.018, "rope")
    stem_top = sh[-1] + np.array([0, 0, 0.0])
    B.rod((mx, 0, mz1 - 0.2), stem_top, 0.018, "rope")
    tips = {}
    for s in (1.0, -1.0):
        base = np.array([mx - 0.2, s * (yb(mx) - 0.1), zd(mx) + 0.75])
        d = vnorm(np.array([-0.06, s * math.sin(math.radians(40)), math.cos(math.radians(40))]))
        tip = base + d * 10.2
        tips[s] = (base, d, tip)
        truss(B, base, tip, 0.2)
        B.rod(base + d * 0.5, (mx, 0, mz0 + 2.6), 0.03, "steel_white", sides=4)
        B.rod((mx, 0, mz1 - 0.35), tip, 0.018, "rope")
        B.rod((mx, 0, 8.6), base + d * 5.4, 0.016, "rope")
        B.rod(tip, stem_top, 0.016, "rope")
        B.rod(tip, (-7.2, s * (yb(-7.2) - 0.1), zd(-7.2) + 0.62), 0.016, "rope")
        # trawl door hanging under the tip
        dc = tip + np.array([-0.2, -s * 0.7, -3.0])
        for dx_ in (-0.8, 0.8):
            B.rod(tip - d * 0.25, dc + np.array([dx_, 0, 0.58]), 0.016, "steel_rust")
        B.obox(dc, (2.1, 0.09, 1.15), "door")
        B.rod(dc + np.array([-1.05, 0, -0.6]), dc + np.array([1.05, 0, -0.6]), 0.05, "steel_rust", sides=4)
        # net veil from the outrigger down to the stern quarter rail
        gather = np.array([-4.2, s * (yb(-4.2) - 0.15), zd(-4.2) + 0.7])
        us = np.linspace(0, 1, 5)
        vsn = np.linspace(0, 1, 6)
        P = np.zeros((6, 5, 3))
        UV = np.zeros((6, 5, 2))
        for i, v in enumerate(vsn):
            for j, u in enumerate(us):
                topp = base + d * (10.2 * (0.38 + 0.57 * u))
                p = topp + (gather - topp) * (v ** 0.85)
                p = p + np.array([-0.5 * math.sin(math.pi * v) * (u - 0.3), 0, -0.9 * math.sin(math.pi * v) * (1 - 0.5 * u)])
                p[1] += s * 0.25 * math.sin(3.0 * u + 5 * v) * math.sin(math.pi * v)
                P[i, j] = p
                UV[i, j] = (0.02 + 0.96 * u, 0.98 - 0.96 * v)
        B.m.grid(P, UV, atlas["net"], mat=1)
    # cod end bag and try net hanging from the boom
    bag_top = boom_a + (boom_b - boom_a) * 0.82
    bz = zd(-4.0) + 0.5
    prof = [(0.05, 0.0), (0.16, -0.25 * (bag_top[2] - bz)), (0.42, -0.7 * (bag_top[2] - bz)), (0.36, -0.9 * (bag_top[2] - bz)),
            (0.05, -(bag_top[2] - bz))]
    B.m.lathe(prof[::-1], 7, atlas["net"], uvr=(0, 0.05, 0.6, 0.9), origin=bag_top, mat=1)
    # deck gear: winch, hatch, fish boxes, stern gallows, tires, bow rail, anchor
    wz = zd(-0.9)
    B.box((-1.6, -0.75, wz), (-0.5, 0.75, wz + 0.35), "steel_rust")
    for y in (-0.42, 0.42):
        B.m.lathe([(0.3, -0.26), (0.34, -0.24), (0.18, -0.2), (0.18, 0.2), (0.34, 0.24), (0.3, 0.26)], 8, atlas["steel_rust"],
                  origin=(-1.05, y, wz + 0.7), axis_frame=np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], dtype=float))
    B.box((-3.9, -0.85, zd(-3.2)), (-2.5, 0.85, zd(-3.2) + 0.32), "house_work")
    B.box((-5.6, 0.5, zd(-5.2)), (-4.8, 1.5, zd(-5.2) + 0.45), "deck_teak")
    B.box((-5.4, -1.5, zd(-5.2)), (-4.6, -0.6, zd(-5.2) + 0.4), "nonskid")
    gz = zd(-7.0)
    sym(lambda s: B.rod((-7.0, s * 1.75, gz), (-6.9, s * 1.5, gz + 2.3), 0.06, "steel_white", sides=5))
    B.rod((-6.9, -1.5, gz + 2.3), (-6.9, 1.5, gz + 2.3), 0.06, "steel_white", sides=5)
    B.obox((-6.9, 0.0, gz + 2.42), (0.16, 0.3, 0.14), "lens_white")
    for x in (-4.6, -1.2, 2.4):
        sym(lambda s: (B.ring((x, s * (yb(x) + 0.13), 0.75), (0, 1, 0), 0.3, 0.11, "rubber", n=9, sides=4),
                       B.rod((x, s * (yb(x) + 0.1), 1.05), (x, s * yb(x), float(np.interp(x, sh[:, 0], sh[:, 2]))), 0.015, "rope")))
    fwd = sh[25:35]
    sym(lambda s: B.rail(fwd * np.array([1, s, 1]) + np.array([0, -s * 0.1, 0.0]), 0.55, r=0.022, region="steel_white", every=2))
    # anchor on the bow, samson post, more deck clutter, life raft, extra stays
    ax_, az_ = sh[-1, 0], sh[-1, 2]
    B.rod((ax_ - 0.25, 0, az_ - 0.25), (ax_ + 0.05, 0, az_ - 1.15), 0.035, "steel_rust", sides=4)
    B.obox((ax_ + 0.06, 0, az_ - 1.2), (0.1, 0.55, 0.22), "steel_rust", M=core.rot_y(0.3))
    fz = zd(5.2)
    B.box((4.9, -0.12, fz), (5.15, 0.12, fz + 0.7), "steel_white")
    B.box((4.4, -0.45, fz - 0.05), (4.85, 0.45, fz + 0.4), "steel_rust")
    B.ellipsoid((1.9, 0.75, zr + 0.2), (0.5, 0.22, 0.22), "gelcoat", sides=6, rings=4, axis="x")
    for (bx_, by_) in ((-2.2, 1.35), (-2.9, -1.4), (-6.0, 0.2)):
        B.m.lathe([(0.26, 0.0), (0.3, 0.3), (0.0, 0.3)], 7, atlas["steel_rust" if by_ > 0 else "rope"], origin=(bx_, by_, zd(bx_)))
    B.box((-4.6, -0.3, zd(-4.3)), (-4.0, 0.9, zd(-4.3) + 0.75), "steel_white", faces="xXyYZ")
    for s in (1.0, -1.0):
        base, d, tip = tips[s]
        B.rod(base + d * 7.5, (mx, 0, 5.2), 0.014, "rope")
        B.rod(base + d * 3.0, (4.6, s * (yb(4.6) - 0.1), zd(4.6) + 0.5), 0.014, "rope")
        for k in range(3):   # orange floats bunched where the net is tied to the outrigger
            q = base + d * (10.2 * (0.42 + 0.2 * k)) - Z * 0.22
            B.ellipsoid(q, (0.13, 0.13, 0.16), "buoy", sides=5, rings=3, uvr=(0, 0.6, 1, 0.75))
    B.info.update({"length_m": 15.3, "waterline_y": 0.0, "outrigger_tips_boat_xyz": [[round(float(v), 2) for v in tips[s][2]] for s in (1.0, -1.0)],
                   "note": "outriggers spread 40 degrees from vertical; nets and cod end use material slot 1"})
    return B.finish()


# --------------------------------------------------------------------------- sailing sloop

def build_sail(atlas):
    B = BB("boat_sail", atlas)
    ss = smoothstep
    spec = dict(
        x=lambda t: -4.25 + 8.3 * t,
        keel=lambda t: -0.58 * np.sin(math.pi * np.clip(t, 0, 1)) ** 0.6,
        wl_y=lambda t: 1.3 * (1 - t ** 2.6) ** 0.9 * (0.70 + 0.30 * ss(0.0, 0.45, t)),
        wl_z=lambda t: 0.0 * t,
        sheer_y=lambda t: 1.5 * (1 - t ** 4.5) ** 0.75 * (0.80 + 0.20 * ss(0.0, 0.45, t)),
        sheer_z=lambda t: 0.95 + 0.28 * (2 * t - 0.8) ** 2,
        rake=lambda t: 0.45 * ss(0.75, 1.0, t) - 0.3 * (1 - ss(0.0, 0.2, t)),
        p=2.2, flare=1.1)
    hd = B.hull(spec, 34, 6, 4, "hull_sail", "bottom_blue")
    sh = hd["sheer"]
    B.deck(hd, sh[:, 2] - 0.04, 0.0, "nonskid", crown=0.07, cap="deck_teak", liner="deck_teak", cap_w=0.06)
    zdk = lambda x: float(np.interp(x, sh[:, 0], sh[:, 2])) + 0.02
    ysh = lambda x: float(np.interp(x, sh[:, 0], sh[:, 1]))
    # fin keel with bulb, spade rudder, shaft, strut, propeller
    B.foil((-0.05, 0, -0.4), (-0.25, 0, -1.5), 1.45, 0.95, "bottom_blue", thick=0.11)
    B.ellipsoid((-0.2, 0, -1.52), (0.62, 0.13, 0.12), "bottom_blue", sides=6, rings=6, axis="x")
    B.foil((-3.45, 0, -0.05), (-3.58, 0, -1.2), 0.55, 0.34, "bottom_blue", thick=0.13)
    B.rod((-2.3, 0, -0.42), (-3.02, 0, -0.66), 0.022, "bronze", sides=5)
    B.plate([(-2.8, -0.3), (-2.95, -0.3), (-2.98, -0.64), (-2.9, -0.64)], 0.03, "bronze")
    B.prop((-3.06, 0.0, -0.67), (-1, 0, 0.33), 0.2, 0.035, 2)
    # cabin trunk
    cx = np.linspace(-1.3, 2.3, 7)
    rows = []
    uvr = []
    for i, x in enumerate(cx):
        w = min(ysh(x) - 0.42, 0.95) * (1.0 if i < 6 else 0.75)
        h = 0.44 * (1.0 if i < 5 else (0.7 if i == 5 else 0.12))
        z = zdk(x)
        rows.append([(x, w + 0.05, z), (x, w, z + h), (x, 0, z + h + 0.07), (x, -w, z + h), (x, -w - 0.05, z)])
        uvr.append([[i / 6.0, 0], [i / 6.0, 0.3], [i / 6.0, 0.5], [i / 6.0, 0.7], [i / 6.0, 1]])
    B.m.grid(np.array(rows), np.array(uvr), atlas["gelcoat"], flip=True)
    cab = np.array(rows)
    B.m.poly([cab[0, 4], cab[0, 3], cab[0, 2], cab[0, 1], cab[0, 0]], atlas["gelcoat"], [[0, 0], [0, 0.4], [0.5, 0.5], [1, 0.4], [1, 0]])
    Rpd = atlas["port_dark"]
    for x in (-0.6, 0.35, 1.3):
        for s in (1, -1):
            w = min(ysh(x) - 0.42, 0.95)
            z = zdk(x) + 0.24
            q = [(x - 0.3, s * (w + 0.035), z - 0.08), (x + 0.3, s * (w + 0.035), z - 0.08), (x + 0.3, s * (w + 0.015), z + 0.1),
                 (x - 0.3, s * (w + 0.015), z + 0.1)]
            B.m.add(q[::-1] if s > 0 else q, [[0, 1, 2], [0, 2, 3]], Rpd.uvs([[0, 0.25], [1, 0.25], [1, 0.75], [0, 0.75]]))
    # cockpit coamings, wheel, companionway spray hood
    zc = zdk(-2.4)
    sym(lambda s: B.box((-3.5, s * 0.78 - 0.05, zc), (-1.3, s * 0.78 + 0.05, zc + 0.26), "gelcoat"))
    B.box((-3.4, -0.72, zc + 0.005), (-1.35, 0.72, zc + 0.02), "deck_teak", faces="Z")
    B.rod((-2.9, 0, zc), (-2.9, 0, zc + 0.85), 0.04, "gelcoat", sides=5)
    B.ring((-2.98, 0, zc + 0.9), (1, 0, 0.2), 0.36, 0.014, "alu", n=12, sides=3)
    hood = []
    huv = []
    for i, x in enumerate((-1.75, -1.3, -0.95)):
        row = []
        for k, a in enumerate(np.linspace(0, math.pi, 6)):
            hh = (0.62, 0.66, 0.5)[i]
            row.append((x, 0.72 * math.cos(a), zc + 0.44 + hh * math.sin(a) * (0.9 if i else 1.0)))
        hood.append(row)
        huv.append([[i / 2.0, k / 5.0] for k in range(6)])
    B.m.grid(np.array(hood), np.array(huv), atlas["canvas"], two_sided=True)
    # toe rail, stanchions and lifelines, pulpit, pushpit
    sym(lambda s: B.pipe(sh[:-1] * np.array([1, s, 1]) + np.array([0, -s * 0.03, 0.03]), 0.022, "deck_teak", sides=3))
    idx = [4, 8, 13, 18, 23, 28]
    for s in (1, -1):
        base = sh[idx] * np.array([1, s, 1]) + np.array([0, -s * 0.07, 0.03])
        for h in (0.32, 0.62):
            B.pipe(base + Z * h, 0.01, "alu", sides=3)
        for p in base:
            B.rod(p, p + Z * 0.62, 0.014, "alu")
    bow = sh[-1]
    pul = [sh[28] * np.array([1, 1, 1]) + np.array([0, -0.07, 0.65]), bow + np.array([0.05, 0.25, 0.7]), bow + np.array([0.22, 0, 0.72]),
           bow + np.array([0.05, -0.25, 0.7]), sh[28] * np.array([1, -1, 1]) + np.array([0, 0.07, 0.65])]
    B.pipe(pul, 0.016, "alu", sides=3)
    for p in (pul[1], pul[3]):
        B.rod(p, (p[0] - 0.1, p[1], p[2] - 0.68), 0.014, "alu")
    st = sh[0]
    psh = [sh[4] * np.array([1, 1, 1]) + np.array([0, -0.07, 0.65]), st + np.array([-0.02, -0.1, 0.68]), st * np.array([1, -1, 1]) + np.array([-0.02, 0.1, 0.68]),
           sh[4] * np.array([1, -1, 1]) + np.array([0, 0.07, 0.65])]
    B.pipe(psh, 0.016, "alu", sides=3)
    for p in (psh[1], psh[2]):
        B.rod(p, (p[0] + 0.02, p[1], p[2] - 0.66), 0.014, "alu")
    # mast, boom, spreaders, standing rigging
    mx = 0.95
    mz0 = zdk(mx) + 0.5
    mz1 = mz0 + 11.3
    B.m.tube(np.array([[mx, 0, mz0], [mx - 0.02, 0, mz0 + 6], [mx - 0.08, 0, mz1]]), [0.075, 0.07, 0.045], 6, atlas["alu"],
             caps=(False, True))
    ang = math.radians(11)
    boom_a = np.array([mx - 0.1, 0, mz0 + 1.0])
    boom_b = boom_a + np.array([-3.75 * math.cos(ang), -3.75 * math.sin(ang), 0.08])
    B.m.tube(np.array([boom_a, boom_b]), 0.055, 5, atlas["alu"], caps=(True, True))
    zsp = mz0 + 6.0
    head = np.array([mx - 0.08, 0, mz1 - 0.05])
    for s in (1, -1):
        tip = np.array([mx - 0.2, s * 0.95, zsp + 0.05])
        B.rod((mx - 0.03, 0, zsp), tip, 0.02, "alu", sides=4)
        chain = np.array([mx - 0.15, s * (ysh(mx) - 0.05), zdk(mx)])
        B.rod(head, tip, 0.011, "alu")
        B.rod(tip, chain, 0.011, "alu")
        B.rod((mx - 0.03, 0, zsp - 0.1), chain + np.array([0.35, 0, 0]), 0.011, "alu")
    stem = bow + np.array([0.02, 0, 0.06])
    hound = np.array([mx - 0.06, 0, mz1 - 0.35])
    B.rod(hound, stem, 0.012, "alu")
    B.rod(head, (st[0] - 0.02, 0, st[2] + 0.05), 0.011, "alu")
    B.rod((boom_b[0], boom_b[1], boom_b[2]), (-3.3, 0, zdk(-3.3) + 0.25), 0.012, "rope")
    B.rod(head, head + Z * 0.5, 0.008, "alu")
    B.ellipsoid(head + Z * 0.12, (0.04, 0.04, 0.05), "lens_white", sides=5, rings=3)
    # mainsail: luff on the mast, roach on the leech, belly and twist to starboard
    tack = boom_a + np.array([-0.05, 0, 0.1])
    clew = boom_b + np.array([0.15, 0, 0.1])
    hd_pt = np.array([mx - 0.12, 0, mz1 - 0.3])
    nu, nv = 9, 14
    P = np.zeros((nv, nu, 3))
    UV = np.zeros((nv, nu, 2))
    for i in range(nv):
        v = i / (nv - 1.0)
        luff = tack + (hd_pt - tack) * v
        chord_end = clew + (hd_pt + np.array([-0.18, 0, 0]) - clew) * v
        roach = 0.42 * math.sin(math.pi * v ** 0.9) * (1 - 0.3 * v)
        chord_end = chord_end + np.array([-roach, 0, 0])
        twist = -0.55 * v ** 1.3
        chord_end = chord_end + np.array([0, twist, 0])
        cl = np.linalg.norm(chord_end - luff)
        for j in range(nu):
            u = j / (nu - 1.0)
            p = luff + (chord_end - luff) * u
            p = p + np.array([0, -0.11 * cl * math.sin(math.pi * u ** 0.75), 0])
            P[i, j] = p
            UV[i, j] = (u, v)
    B.m.grid(P, UV, atlas["sail_main"], mat=1)
    # jib on the forestay, sheeted to starboard
    jt = stem + (hound - stem) * 0.03
    jh = stem + (hound - stem) * 0.95
    jc = np.array([0.15, -1.2, zdk(0.2) + 0.75])
    nu, nv = 8, 13
    P = np.zeros((nv, nu, 3))
    UV = np.zeros((nv, nu, 2))
    for i in range(nv):
        v = i / (nv - 1.0)
        luff = jt + (jh - jt) * v
        end = jc + (jh - jc) * v + np.array([0.25 * math.sin(math.pi * v), -0.25 * v * (1 - v) * 4 * 0.5, 0])
        cl = np.linalg.norm(end - luff)
        for j in range(nu):
            u = j / (nu - 1.0)
            p = luff + (end - luff) * u
            p = p + np.array([0, -0.13 * cl * math.sin(math.pi * u ** 0.7), -0.05 * cl * math.sin(math.pi * u) * (1 - v)])
            P[i, j] = p
            UV[i, j] = (u, v)
    B.m.grid(P, UV, atlas["sail_jib"], mat=1)
    B.rod(jc, (-2.0, -0.95, zdk(-2.0) + 0.3), 0.01, "rope")
    B.m.lathe([(0.07, 0.0), (0.09, 0.04), (0.09, 0.12), (0.05, 0.16)], 6, atlas["alu"], origin=jt - Z * 0.12)
    # deck hardware: winches, handrails, hatch, anchor, vang, topping lift, radar, horseshoe buoy, solar panel
    for (wx, wy) in ((-1.9, 0.78), (-1.9, -0.78), (-1.15, 0.5), (-1.15, -0.5)):
        zw_ = zc + 0.26 if abs(wy) > 0.6 else zdk(wx) + 0.5
        B.m.lathe([(0.06, 0.0), (0.045, 0.05), (0.06, 0.11), (0.0, 0.12)], 6, atlas["alu"], origin=(wx, wy, zw_))
    for s in (1, -1):
        hr = [(x, s * (min(ysh(x) - 0.42, 0.95) - 0.12), zdk(x) + 0.5 + (0.07 if abs(x) < 3 else 0)) for x in (-1.0, 0.0, 1.0)]
        B.rail(np.array(hr) - Z * 0.02, 0.07, r=0.012, region="deck_teak", every=1)
    B.box((0.1, -0.3, zdk(0.3) + 0.5), (0.7, 0.3, zdk(0.3) + 0.56), "port_dark", faces="xXyYZ")
    B.plate([(bow[0] + 0.3, bow[2] - 0.05), (bow[0] + 0.05, bow[2] + 0.05), (bow[0] - 0.25, bow[2] - 0.02), (bow[0] + 0.12, bow[2] - 0.28)], 0.1,
            "alu")
    B.rod((mx - 0.08, 0, mz0 + 0.15), boom_a + (boom_b - boom_a) * 0.28, 0.018, "alu")
    B.rod(head, boom_b + Z * 0.05, 0.007, "rope")
    B.rod((mx + 0.05, 0, mz0 + 7.6), (mx + 0.32, 0, mz0 + 7.6), 0.02, "alu")
    B.ellipsoid((mx + 0.42, 0, mz0 + 7.68), (0.2, 0.2, 0.09), "gelcoat", sides=8, rings=3)
    B.ring(psh[1] + np.array([0.05, 0.35, -0.3]), (1, 0.2, 0), 0.2, 0.05, "buoy", n=8, sides=4)
    q = [psh[2] + np.array([-0.05, -0.1, 0.02]), psh[2] + np.array([-0.05, 0.6, 0.02]), psh[2] + np.array([0.45, 0.6, 0.1]), psh[2] + np.array([0.45, -0.1, 0.1])]
    B.m.add(q, [[0, 1, 2], [0, 2, 3]], atlas["port_dark"].uvs([[0.3, 0.3], [0.7, 0.3], [0.7, 0.7], [0.3, 0.7]]), two_sided=True)
    sym(lambda s: B.rod(jc if s < 0 else (0.3, 1.1, zdk(0.3) + 0.1), (-1.9, s * 0.78, zc + 0.32), 0.009, "rope"))
    B.info.update({"length_m": 9.0, "waterline_y": 0.0, "mast_top_y": round(float(mz1), 2),
                   "note": "sails use material slot 1 (double sided); boom and jib are sheeted to starboard"})
    return B.finish()


# --------------------------------------------------------------------------- channel marker and buoy

def build_marker(atlas, name, kind):
    B = BB(name, atlas)
    Rp = atlas["piling"]
    zs = np.array([-3.0, -1.5, -0.3, 0.3, 2.0, 4.0])
    B.m.tube(np.stack([0.02 * np.sin(zs), 0.015 * np.cos(zs * 1.3), zs], 1), [0.2, 0.19, 0.185, 0.18, 0.17, 0.16], 12, Rp,
             vs=(zs + 3.0) / 7.2, caps=(True, True))
    Rd = atlas["daymark_" + kind]
    for a in (math.radians(35), math.radians(215)):
        n = np.array([math.cos(a), math.sin(a), 0.0])   # board normal; boat +X is glTF +Z
        sd = np.cross(Z, n)
        c = np.array([0, 0, 3.05]) + n * 0.2
        if kind == "red":
            pts = [c - sd * 0.5 - Z * 0.42, c + sd * 0.5 - Z * 0.42, c + Z * 0.45]
            uv = [[0.02, 0.04], [0.98, 0.04], [0.5, 0.98]]
        else:
            pts = [c - sd * 0.45 - Z * 0.45, c + sd * 0.45 - Z * 0.45, c + sd * 0.45 + Z * 0.45, c - sd * 0.45 + Z * 0.45]
            uv = [[0, 0], [1, 0], [1, 1], [0, 1]]
        B.m.poly(pts, Rd, uv)
        back = [p - n * 0.03 for p in pts]
        B.m.poly(back[::-1], atlas["alu"], [[0.2, 0.2]] * len(pts))
        k = len(pts)
        for i in range(k):
            j = (i + 1) % k
            B.m.add([back[i], back[j], pts[j], pts[i]], [[0, 1, 2], [0, 2, 3]], atlas["alu"].uvs([[0, 0], [1, 0], [1, 0.1], [0, 0.1]]))
        B.rod(c - n * 0.03 - Z * 0.25, np.array([0, 0, 2.8]), 0.025, "steel_rust")
        B.rod(c - n * 0.03 + Z * 0.15, np.array([0, 0, 3.2]), 0.025, "steel_rust")
    # light: bracket, lantern, small solar panel
    B.rod((0, 0, 4.0), (0, 0, 4.22), 0.035, "alu", sides=5)
    lens = "lens_red" if kind == "red" else "lens_green"
    B.m.lathe([(0.085, 0.0), (0.10, 0.03), (0.085, 0.2), (0.0, 0.23)], 8, atlas[lens], origin=(0, 0, 4.22))
    B.m.lathe([(0.105, 0.0), (0.105, 0.02), (0.0, 0.06)], 8, atlas["alu"], origin=(0, 0, 4.42))
    Ra = atlas["port_dark"]
    q = [(-0.11, 0.1, 4.04), (0.11, 0.1, 4.04), (0.11, 0.26, 4.16), (-0.11, 0.26, 4.16)]
    B.m.add(q, [[0, 1, 2], [0, 2, 3]], Ra.uvs([[0.3, 0.3], [0.7, 0.3], [0.7, 0.7], [0.3, 0.7]]), two_sided=True)
    B.rod((0, 0.05, 4.02), (0, 0.2, 4.12), 0.015, "alu")
    B.info.update({"waterline_y": 0.0, "top_y": 4.48, "bottom_y": -3.0, "light_y": 4.33, "daymark": kind})
    return B.finish()


def build_buoy(atlas):
    B = BB("crab_trap_buoy", atlas)
    tilt = math.radians(24)
    M = np.array([[math.cos(tilt), 0, math.sin(tilt)], [0, 1, 0], [-math.sin(tilt), 0, math.cos(tilt)]])
    prof = [(0.0, -0.16), (0.05, -0.15), (0.075, -0.08), (0.08, 0.02), (0.07, 0.10), (0.04, 0.15), (0.0, 0.16)]
    v = np.linspace(0, 1, len(prof))
    B.m.lathe(prof, 9, atlas["buoy"], origin=(0, 0, 0.02), axis_frame=M)
    top = np.array([0, 0, 0.02]) + M @ np.array([0, 0, 0.16])
    bot = np.array([0, 0, 0.02]) + M @ np.array([0, 0, -0.16])
    B.rod(top, top + M @ np.array([0, 0, 0.12]), 0.012, "rope")
    zs = np.linspace(0, 1, 9)
    line = np.stack([bot[0] - 0.55 * zs ** 0.6, 0.04 * np.sin(zs * 5), bot[2] - 3.0 * zs], 1)
    B.pipe(line, 0.012, "rope", sides=3)
    B.info.update({"waterline_y": 0.0, "line_bottom_y": round(float(line[-1, 2]), 2)})
    return B.finish()


def build_all(atlas):
    return [build_center_console(atlas), build_shrimper(atlas), build_sail(atlas), build_marker(atlas, "channel_marker", "red"),
            build_marker(atlas, "channel_marker_green", "green"), build_buoy(atlas)]


ATLAS = dict(name="boats", alpha=True, double_sided=False, vertex_color=False)
