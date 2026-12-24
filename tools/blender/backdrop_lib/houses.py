"""Casey Key beach houses on pilings, plus a dune walkover section.

Blender space: X right, Y away from the beach, Z up. The beach side of every house faces -Y (glTF +Z).
Vertex color: G = 1 on window glass (material slot 1, "backdrop_houses_glass"), B = random id per window.
"""
import math

import numpy as np

from . import core
from .core import Mesh, vnorm, rng
from .houses_tex import SIDING_H, ROOF_W, ROOF_V

Z = np.array([0.0, 0.0, 1.0])


def make_materials(paths):
    return [core.make_material("backdrop_houses", paths), core.make_material("backdrop_houses_glass", paths)]


class HB:
    """House builder: a Mesh plus the kit of walls, roofs, porches, stairs and pilings."""

    def __init__(self, name, atlas, seed=1):
        self.m = Mesh(name)
        self.A = atlas
        self.r = rng(seed)
        self.wid = 0
        self.nwin = 0

    # ------------------------------------------------------------------ basics
    def box(self, lo, hi, region, faces="xXyYzZ", top=None, swap=False):
        """Box with world-scale UVs. top: other region for the +Z face."""
        R = self.A[region]
        su, sv = R.size_m

        def uvmap(f, P):
            du = np.linalg.norm(P[1] - P[0])
            dv = np.linalg.norm(P[2] - P[1])
            if swap:
                a, b = min(du / sv, 1.0), min(dv / su, 1.0)
                return [[0, 0], [0, a], [b, a], [b, 0]]
            a, b = min(du / su, 1.0), min(dv / sv, 1.0)
            return [[0, 0], [a, 0], [a, b], [0, b]]

        fs = faces if top is None else faces.replace("Z", "")
        self.m.box(lo, hi, R, faces=fs, uvmap=uvmap)
        if top is not None and "Z" in faces:
            Rt = self.A[top]
            tu, tv = Rt.size_m

            def uvtop(f, P):
                du = np.linalg.norm(P[1] - P[0])
                dv = np.linalg.norm(P[2] - P[1])
                a, b = min(du / tu, 1.0), min(dv / tv, 1.0)
                return [[0, 0], [a, 0], [a, b], [0, b]]

            self.m.box(lo, hi, Rt, faces="Z", uvmap=uvtop)

    def beam(self, a, b, w, h, region="trim_white", caps=False, up=(0, 0, 1)):
        R = self.A[region]
        L = float(np.linalg.norm(np.asarray(b, dtype=float) - np.asarray(a, dtype=float)))
        self.m.beam(a, b, w, h, R, uvr=(0, 0, 1, min(L / R.size_m[1], 1.0)), caps=caps, up=up)

    def post(self, x, y, z0, z1, s=0.14, region="trim_white"):
        self.beam((x, y, z0), (x, y, z1), s, s, region)

    def pilings(self, xs, ys, z0, z1, s, region, skip=(), round_=False):
        for x in xs:
            for y in ys:
                if (x, y) in skip:
                    continue
                if round_:
                    R = self.A[region]
                    self.m.rod((x, y, z0), (x, y, z1), s * 0.5, R, sides=8, uvr=(0, 0, 1, min((z1 - z0) / R.size_m[1], 1.0)))
                else:
                    self.post(x, y, z0, z1, s, region)

    def corner_trim(self, corners, z0, z1, w=0.11, region="trim_white"):
        """Corner boards on a box of walls, plus a band board along the bottom."""
        for (x, y) in corners:
            cx = np.mean([c[0] for c in corners])
            cy = np.mean([c[1] for c in corners])
            ox, oy = (0.02 if x > cx else -0.02), (0.02 if y > cy else -0.02)
            self.beam((x + ox, y + oy, z0), (x + ox, y + oy, z1), w, w, region)
        k = len(corners)
        for i in range(k):
            a, b = corners[i], corners[(i + 1) % k]
            t = vnorm(np.array([b[0] - a[0], b[1] - a[1], 0.0]))
            n = np.array([t[1], -t[0], 0.0]) * 0.02
            self.beam(np.array([a[0], a[1], z0 + 0.09]) + n, np.array([b[0], b[1], z0 + 0.09]) + n, 0.04, 0.18, region)

    def spandrel(self, a, b, z, drop=0.32, spacing=0.14, region="trim_white"):
        """Fretwork band of short spindles hanging under a porch beam."""
        a = np.array([a[0], a[1], 0.0])
        b = np.array([b[0], b[1], 0.0])
        L = float(np.linalg.norm(b - a))
        t = (b - a) / L
        T = self.A[region].uvs([[0, 0], [1, 0], [1, 1], [0, 1]])
        self.beam(a + Z * (z - drop), b + Z * (z - drop), 0.04, 0.04, region)
        n = max(int(L / spacing), 1)
        for i in range(n):
            c = a + t * ((i + 0.5) * L / n)
            p0, p1 = c - t * 0.018, c + t * 0.018
            self.m.add([p0 + Z * (z - drop), p1 + Z * (z - drop), p1 + Z * z, p0 + Z * z], [[0, 1, 2], [0, 2, 3]], T, two_sided=True)

    def fan(self, x, y, z, region="trim_dark"):
        """Ceiling fan hanging from z."""
        R = self.A[region]
        self.m.rod((x, y, z), (x, y, z - 0.35), 0.025, R, sides=3)
        T = R.uvs([[0, 0], [1, 0], [1, 1], [0, 1]])
        for k in range(4):
            a = k * math.pi / 2 + 0.3
            d = np.array([math.cos(a), math.sin(a), 0.0])
            sd = np.array([-math.sin(a), math.cos(a), 0.0]) * 0.07
            c = np.array([x, y, z - 0.35])
            self.m.add([c + d * 0.1 - sd, c + d * 0.62 - sd, c + d * 0.62 + sd, c + d * 0.1 + sd], [[0, 1, 2], [0, 2, 3]], T,
                       two_sided=True)

    def slats(self, a, b, z0, z1, spacing=0.14, w=0.05, region="wood_post"):
        a = np.array([a[0], a[1], 0.0])
        b = np.array([b[0], b[1], 0.0])
        L = float(np.linalg.norm(b - a))
        n = max(int(L / spacing), 1)
        for i in range(n + 1):
            c = a + (b - a) * (i / n)
            self.beam(c + Z * z0, c + Z * z1, w, w, region)

    def spiral_stair(self, cx, cy, z0, z1, radius=0.95, turns=1.2, start=0.0, tread="wood_deck", metal="trim_dark"):
        n = int(round((z1 - z0) / 0.2))
        Rm, Rt = self.A[metal], self.A[tread]
        self.m.rod((cx, cy, z0), (cx, cy, z1 + 1.0), 0.06, Rm, sides=6, caps=(False, True))
        hel = []
        for i in range(n + 1):
            a0 = start + turns * 2 * math.pi * i / n
            a1 = a0 + turns * 2 * math.pi / n * 1.08
            z = z0 + (i + 1) * (z1 - z0) / (n + 1)
            c = np.array([cx, cy, z])
            d0 = np.array([math.cos(a0), math.sin(a0), 0.0])
            d1 = np.array([math.cos(a1), math.sin(a1), 0.0])
            self.m.add([c + d0 * 0.06, c + d0 * radius, c + d1 * radius, c + d1 * 0.06], [[0, 1, 2], [0, 2, 3]],
                       Rt.uvs([[0, 0], [0.25, 0], [0.25, 0.08], [0, 0.08]]), two_sided=True)
            am = 0.5 * (a0 + a1)
            dm = np.array([math.cos(am), math.sin(am), 0.0])
            self.m.rod(c + dm * radius, c + dm * radius + Z * 0.95, 0.014, Rm, sides=3)
            hel.append(c + dm * radius + Z * 0.95)
        self.m.tube(np.array(hel), 0.028, 4, Rm)

    def umbrella(self, x, y, z, r=1.35, region="shutter_teal"):
        self.m.rod((x, y, z), (x, y, z + 2.45), 0.025, self.A["trim_white"], sides=4)
        self.m.lathe([(r, 2.0), (r * 0.5, 2.28), (0.0, 2.5)], 8, self.A[region], origin=(x, y, z), two_sided=True)

    def xbrace(self, p, q, z0, z1, region="wood_post", w=0.05, h=0.16):
        a0, a1 = (p[0], p[1], z0), (q[0], q[1], z1)
        b0, b1 = (p[0], p[1], z1), (q[0], q[1], z0)
        d = vnorm(np.array([q[0] - p[0], q[1] - p[1], 0.0]))
        side = np.cross(d, Z) * 0.03
        self.beam(np.array(a0) + side, np.array(a1) + side, w, h, region)
        self.beam(np.array(b0) - side, np.array(b1) - side, w, h, region)

    def lattice(self, p, q, z0, z1):
        """Two-sided lattice panel between 2D points, split so the pattern keeps its scale."""
        Rl = self.A["lattice"]
        L = math.hypot(q[0] - p[0], q[1] - p[1])
        vv = min((z1 - z0) / 2.4, 1.0)
        s = 0.0
        while s < L - 1e-6:
            e = min(s + 2.4, L)
            a = (p[0] + (q[0] - p[0]) * s / L, p[1] + (q[1] - p[1]) * s / L)
            b = (p[0] + (q[0] - p[0]) * e / L, p[1] + (q[1] - p[1]) * e / L)
            uu = (e - s) / 2.4
            self.m.add([(a[0], a[1], z0), (b[0], b[1], z0), (b[0], b[1], z1), (a[0], a[1], z1)], [[0, 1, 2], [0, 2, 3]],
                       Rl.uvs([[0, 0], [uu, 0], [uu, vv], [0, vv]]), two_sided=True)
            s = e

    # ------------------------------------------------------------------ walls and openings
    def wall(self, a, b, z0, z1, region, openings=(), zfloor=None):
        """Wall from a to b (2D), outward normal on the right of a->b. Openings are cut and filled."""
        R = self.A[region]
        a = np.array([a[0], a[1], 0.0])
        b = np.array([b[0], b[1], 0.0])
        L = float(np.linalg.norm(b - a))
        t = (b - a) / L
        n = np.array([t[1], -t[0], 0.0])
        zf = z0 if zfloor is None else zfloor

        def pt(s, z, depth=0.0):
            return a + t * s - n * depth + Z * z

        def wuv(s, z):
            return [min(s / 20.0, 1.0), min(max((z - zf) / R.size_m[1], 0.0), 1.0)]

        sb = sorted(set([0.0, L] + [o["s0"] for o in openings] + [o["s1"] for o in openings]))
        zb = sorted(set([z0, z1] + [o["z0"] for o in openings] + [o["z1"] for o in openings]))
        for j in range(len(zb) - 1):
            za, zc = zb[j], zb[j + 1]
            zm = 0.5 * (za + zc)
            run = None
            for i in range(len(sb) - 1):
                sm = 0.5 * (sb[i] + sb[i + 1])
                hole = any(o["s0"] < sm < o["s1"] and o["z0"] < zm < o["z1"] for o in openings)
                if not hole:
                    run = [sb[i], sb[i + 1]] if run is None else [run[0], sb[i + 1]]
                if (hole or i == len(sb) - 2) and run is not None:
                    s0, s1 = run
                    self.m.add([pt(s0, za), pt(s1, za), pt(s1, zc), pt(s0, zc)], [[0, 1, 2], [0, 2, 3]],
                               R.uvs([wuv(s0, za), wuv(s1, za), wuv(s1, zc), wuv(s0, zc)]))
                    run = None
        for o in openings:
            self._opening(pt, o)

    def _opening(self, pt, o):
        s0, s1, z0, z1 = o["s0"], o["s1"], o["z0"], o["z1"]
        kind = o.get("kind", "window_dh")
        d = o.get("depth", 0.09)
        trim = self.A[o.get("trim", "trim_white")]
        T = trim.uvs([[0, 0], [1, 0], [1, 1], [0, 1]])
        Q = [[0, 1, 2], [0, 2, 3]]
        # reveals
        self.m.add([pt(s0, z0, 0), pt(s0, z0, d), pt(s0, z1, d), pt(s0, z1, 0)], Q, T)
        self.m.add([pt(s1, z0, d), pt(s1, z0, 0), pt(s1, z1, 0), pt(s1, z1, d)], Q, T)
        self.m.add([pt(s0, z0, 0), pt(s1, z0, 0), pt(s1, z0, d), pt(s0, z0, d)], Q, T)
        self.m.add([pt(s0, z1, d), pt(s1, z1, d), pt(s1, z1, 0), pt(s0, z1, 0)], Q, T)
        # fill
        R = self.A[kind]
        glass = kind.startswith("window") or kind == "door"
        npan = int(o.get("panels", 1))
        for k in range(npan):
            sa = s0 + (s1 - s0) * k / npan
            sb = s0 + (s1 - s0) * (k + 1) / npan
            if glass:
                self.wid += 1
                self.nwin += 1
                col = (0.0, 1.0, (self.wid * 0.6180339) % 1.0)
                mat = 1
            else:
                col, mat = (0.0, 0.0, 0.0), 0
            self.m.add([pt(sa, z0, d), pt(sb, z0, d), pt(sb, z1, d), pt(sa, z1, d)], Q,
                       R.uvs([[0, 0], [1, 0], [1, 1], [0, 1]]), color=col, mat=mat)
        # casing in front of the wall
        cw = o.get("casing", 0.09)
        if cw:
            e = -0.025
            for (a0, a1, b0, b1) in ((s0 - cw, s1 + cw, z1, z1 + cw * 1.3), (s0 - cw, s1 + cw, z0 - cw, z0),
                                      (s0 - cw, s0, z0, z1), (s1, s1 + cw, z0, z1)):
                self.m.add([pt(a0, b0, e), pt(a1, b0, e), pt(a1, b1, e), pt(a0, b1, e)], Q, T)
        sh = o.get("shutters")
        if sh:
            Rs = self.A[sh]
            S = Rs.uvs([[0, 0], [1, 0], [1, 1], [0, 1]])
            if o.get("bahama"):
                hgt = (z1 - z0) * 0.82
                ang = math.radians(o.get("bahama_angle", 38))
                zt = z1 + 0.06
                zbm = zt - hgt * math.cos(ang)
                outd = -(0.05 + hgt * math.sin(ang))
                self.m.add([pt(s0 - 0.05, zbm, outd), pt(s1 + 0.05, zbm, outd), pt(s1 + 0.05, zt, -0.05), pt(s0 - 0.05, zt, -0.05)],
                           Q, S, two_sided=True)
            else:
                sw = min((s1 - s0) * 0.5, 0.5)
                e = -0.04
                for (a0, a1) in ((s0 - sw - cw, s0 - cw), (s1 + cw, s1 + cw + sw)):
                    self.m.add([pt(a0, z0, e), pt(a1, z0, e), pt(a1, z1, e), pt(a0, z1, e)], Q, S)

    def windows(self, L, n, w, z0, z1, kind="window_dh", margin=0.9, **kw):
        """n evenly spaced openings along a wall of length L."""
        out = []
        if n == 1:
            cs = [L * 0.5]
        else:
            cs = np.linspace(margin + w * 0.5, L - margin - w * 0.5, n)
        for c in cs:
            o = dict(s0=float(c - w * 0.5), s1=float(c + w * 0.5), z0=z0, z1=z1, kind=kind)
            o.update(kw)
            out.append(o)
        return out

    # ------------------------------------------------------------------ roofs
    def slab(self, poly, thick, region, uvl, side="trim_white", bottom=None):
        """Prism under a convex polygon (counter-clockwise seen from outside/above), extruded down by thick."""
        P = np.asarray(poly, dtype=np.float64)
        k = len(P)
        R = self.A[region]
        self.m.poly(P, R, uvl)
        B = P - Z * thick
        Rb = self.A[bottom or side]
        ub = [[0.1 + 0.8 * (i % 2), 0.1 + 0.8 * ((i // 2) % 2)] for i in range(k)]
        self.m.poly(B[::-1], Rb, ub[::-1])
        Rs = self.A[side]
        S = Rs.uvs([[0, 0], [1, 0], [1, 1], [0, 1]])
        for i in range(k):
            j = (i + 1) % k
            self.m.add([B[i], B[j], P[j], P[i]], [[0, 1, 2], [0, 2, 3]], S)

    def roof_plane(self, e0, e1, r1, r0, region="roof_silver", thick=0.14, side="trim_white"):
        """Roof plane from eave e0->e1 (left to right seen from outside) up to ridge r0..r1 (may coincide)."""
        e0, e1, r1, r0 = [np.asarray(p, dtype=np.float64) for p in (e0, e1, r1, r0)]
        ed = vnorm(e1 - e0)
        nrm = vnorm(np.cross(e1 - e0, r1 - e0))
        up = np.cross(nrm, ed)
        pts = [e0, e1, r1] if np.linalg.norm(r1 - r0) < 1e-6 else [e0, e1, r1, r0]
        uvl = [[min(max(np.dot(p - e0, ed) / ROOF_W, 0), 1), min(max(np.dot(p - e0, up) / ROOF_V, 0), 1)] for p in pts]
        self.slab(pts, thick, region, uvl, side=side)

    def hip_roof(self, x0, x1, y0, y1, z, pitch_deg, region="roof_silver", thick=0.14):
        """Hip roof over the eave rectangle; ridge along the longer side. Returns the ridge height."""
        t = math.tan(math.radians(pitch_deg))
        if (x1 - x0) >= (y1 - y0):
            hd = (y1 - y0) * 0.5
            zr = z + hd * t
            ra, rb = (x0 + hd, y0 + hd, zr), (x1 - hd, y0 + hd, zr)
            self.roof_plane((x0, y0, z), (x1, y0, z), rb, ra, region, thick)
            self.roof_plane((x1, y1, z), (x0, y1, z), ra, rb, region, thick)
            self.roof_plane((x1, y0, z), (x1, y1, z), rb, rb, region, thick)
            self.roof_plane((x0, y1, z), (x0, y0, z), ra, ra, region, thick)
        else:
            hd = (x1 - x0) * 0.5
            zr = z + hd * t
            ra, rb = (x0 + hd, y0 + hd, zr), (x0 + hd, y1 - hd, zr)
            self.roof_plane((x1, y0, z), (x1, y1, z), rb, ra, region, thick)
            self.roof_plane((x0, y1, z), (x0, y0, z), ra, rb, region, thick)
            self.roof_plane((x0, y0, z), (x1, y0, z), ra, ra, region, thick)
            self.roof_plane((x1, y1, z), (x0, y1, z), rb, rb, region, thick)
        # caps along ridge and hips
        ra, rb = np.array(ra), np.array(rb)
        if np.linalg.norm(rb - ra) > 0.05:
            self.beam(ra + Z * 0.02, rb + Z * 0.02, 0.16, 0.08, "trim_white")
        for c in ((x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)):
            c = np.array(c)
            rp = ra if np.linalg.norm(c - ra) < np.linalg.norm(c - rb) else rb
            self.beam(c + Z * 0.03, rp + Z * 0.03, 0.12, 0.06, "trim_white")
        return zr

    def gable_roof(self, x0, x1, y0, y1, z, pitch_deg, region="roof_silver", thick=0.14, ridge_y=None):
        """Gable roof, ridge along X. Eaves at y0 and y1 (both at height z if ridge centered). Returns ridge (y, z)."""
        t = math.tan(math.radians(pitch_deg))
        yr = 0.5 * (y0 + y1) if ridge_y is None else ridge_y
        zr = z + (yr - y0) * t
        zb = zr - (y1 - yr) * t
        self.roof_plane((x0, y0, z), (x1, y0, z), (x1, yr, zr), (x0, yr, zr), region, thick)
        self.roof_plane((x1, y1, zb), (x0, y1, zb), (x0, yr, zr), (x1, yr, zr), region, thick)
        self.beam((x0 - 0.02, yr, zr + 0.02), (x1 + 0.02, yr, zr + 0.02), 0.18, 0.08, "trim_white")
        return yr, zr

    def dormer(self, xc, yf, zroof, w, hwall, roof_tan, region="roof_silver", siding="siding_white", pitch_deg=38,
               window="window_small"):
        """Gabled dormer on a roof slope that rises toward +Y with slope roof_tan. Front face at y = yf."""
        x0, x1 = xc - w * 0.5, xc + w * 0.5
        zt = zroof + hwall
        yb = yf + hwall / roof_tan
        t = math.tan(math.radians(pitch_deg))
        zr = zt + w * 0.5 * t
        ybr = yf + (zr - zroof) / roof_tan
        # front wall with a window, and the little gable triangle above
        wz0, wz1 = zroof + 0.22, zt - 0.10
        self.wall((x0, yf), (x1, yf), zroof, zt, siding, openings=[dict(s0=0.16, s1=w - 0.16, z0=wz0, z1=wz1, kind=window,
                                                                        casing=0.06)])
        Rs = self.A[siding]
        self.m.poly([(x0, yf, zt), (x1, yf, zt), (xc, yf, zr)], Rs, [[0, 0], [w / 20.0, 0], [w / 40.0, (zr - zt) / SIDING_H]])
        # cheeks
        self.m.poly([(x0, yf, zroof), (x0, yf, zt), (x0, yb, zt)], Rs, [[0, 0], [0, 0.2], [0.05, 0.2]])
        self.m.poly([(x1, yb, zt), (x1, yf, zt), (x1, yf, zroof)], Rs, [[0.05, 0.2], [0, 0.2], [0, 0]])
        ov = 0.22
        self.roof_plane((x1 + ov, yf - ov, zt - ov * t), (x1 + ov, yb + (0) / roof_tan, zt - ov * t), (xc, ybr, zr),
                        (xc, yf - ov, zr), region, 0.08)
        self.roof_plane((x0 - ov, yb, zt - ov * t), (x0 - ov, yf - ov, zt - ov * t), (xc, yf - ov, zr), (xc, ybr, zr),
                        region, 0.08)

    # ------------------------------------------------------------------ porches, rails, stairs
    def railing(self, a, b, z, h=0.95, style="baluster", spacing=0.16, region="trim_white", posts=True, end_posts=True):
        a = np.array([a[0], a[1], 0.0])
        b = np.array([b[0], b[1], 0.0])
        L = float(np.linalg.norm(b - a))
        if L < 0.05:
            return
        t = (b - a) / L
        R = self.A[region]
        T = R.uvs([[0, 0], [1, 0], [1, 1], [0, 1]])
        Q = [[0, 1, 2], [0, 2, 3]]
        self.beam(a + Z * (z + h), b + Z * (z + h), 0.09, 0.05, region)
        if style == "baluster":
            self.beam(a + Z * (z + 0.10), b + Z * (z + 0.10), 0.05, 0.05, region)
            n = max(int(L / spacing), 1)
            for i in range(n):
                c = a + t * ((i + 0.5) * L / n)
                p0, p1 = c - t * 0.022, c + t * 0.022
                self.m.add([p0 + Z * (z + 0.12), p1 + Z * (z + 0.12), p1 + Z * (z + h - 0.02), p0 + Z * (z + h - 0.02)], Q, T,
                           two_sided=True)
        elif style == "cable":
            for k in range(5):
                zz = z + 0.12 + k * (h - 0.2) / 4.6
                self.m.add([a + Z * zz, b + Z * zz, b + Z * (zz + 0.022), a + Z * (zz + 0.022)], Q, T, two_sided=True)
            n = max(int(round(L / 1.15)), 1)
            for i in range(n + 1):
                if (i == 0 or i == n) and not end_posts:
                    continue
                c = a + t * (i * L / n)
                self.beam(c + Z * z, c + Z * (z + h), 0.05, 0.05, region)
        elif style == "cross":
            self.beam(a + Z * (z + 0.10), b + Z * (z + 0.10), 0.05, 0.05, region)
            n = max(int(round(L / 1.3)), 1)
            for i in range(n):
                p, q = a + t * (i * L / n), a + t * ((i + 1) * L / n)
                self.beam(p + Z * (z + 0.12), q + Z * (z + h - 0.03), 0.035, 0.05, region)
                self.beam(p + Z * (z + h - 0.03), q + Z * (z + 0.12), 0.035, 0.05, region)
                if i > 0:
                    self.beam(p + Z * z, p + Z * (z + h), 0.06, 0.06, region)

    def brackets(self, x, y, z, dirs, size=0.38, region="trim_white"):
        """Little triangular brackets under a beam at the top of a post."""
        R = self.A[region]
        for d in dirs:
            d = np.array([d[0], d[1], 0.0])
            p = np.array([x, y, z])
            self.m.add([p, p + d * size, p - Z * size], [[0, 1, 2]], R.uvs([[0, 1], [1, 1], [0, 0]]), two_sided=True)

    def stairs(self, top, direction, rise, width, region="wood_deck", rail="baluster", rail_region="trim_white", step=0.19,
               run=0.27):
        """Flight going down from `top` (x, y, z at the nosing of the upper floor) along +/-X or +/-Y. Returns the foot."""
        n = int(round(rise / step))
        rh = rise / n
        d = np.array([direction[0], direction[1], 0.0])
        side = np.cross(Z, d)  # left of travel
        top = np.asarray(top, dtype=np.float64)
        for i in range(1, n):
            c = top + d * (i - 0.5) * run - Z * (i * rh)
            lo = c - np.abs(d) * (run * 0.5 + 0.02) - np.abs(side) * (width * 0.5) - Z * 0.05
            hi = c + np.abs(d) * (run * 0.5 + 0.02) + np.abs(side) * (width * 0.5)
            self.box(lo, hi, region, faces="xXyYzZ")
        foot = top + d * (n * run) - Z * rise
        for sgn in (-1, 1):
            off = side * (sgn * width * 0.5)
            self.beam(top + off - Z * 0.22, foot + off - Z * 0.05 + Z * 0.0, 0.06, 0.26, "wood_post")
            if rail:
                h = 0.95
                self.beam(top + off + Z * h, foot + off + Z * h, 0.08, 0.05, rail_region)
                self.beam(top + off + Z * 0.45, foot + off + Z * 0.45, 0.04, 0.04, rail_region)
                for f in (0.0, 0.33, 0.66, 1.0):
                    p = top + (foot - top) * f + off
                    self.beam(p - Z * 0.05, p + Z * h, 0.08, 0.08, rail_region)
        return foot


# --------------------------------------------------------------------------- house A: Old Florida cottage

def build_house_a(atlas):
    H = HB("house_a", atlas, 1)
    zp, z1, z2, z3 = 2.8, 3.1, 6.1, 8.9
    sid = "siding_white"
    xs = [-6.75, -3.4, 0.0, 3.4, 6.75]
    ys = [-5.0, -1.7, 1.7, 5.0]
    H.pilings(xs, ys, -0.3, zp, 0.3, "wood_post", round_=True)
    for x in (xs[0], xs[-1]):
        H.xbrace((x, ys[0]), (x, ys[1]), 0.4, zp - 0.15)
        H.xbrace((x, ys[2]), (x, ys[3]), 0.4, zp - 0.15)
    H.xbrace((xs[0], ys[3]), (xs[1], ys[3]), 0.4, zp - 0.15)
    H.xbrace((xs[3], ys[3]), (xs[4], ys[3]), 0.4, zp - 0.15)
    H.xbrace((xs[1], ys[0]), (xs[2], ys[0]), 0.4, zp - 0.15)
    # storage enclosure with lattice under the back of the house
    for (p, q) in (((-3.4, 1.7), (3.4, 1.7)), ((3.4, 1.7), (3.4, 5.0)), ((-3.4, 5.0), (-3.4, 1.7))):
        H.lattice(p, q, 0.05, zp)
    # floor structure: white rim, deck boards on top
    H.box((-7.0, -5.3, zp), (7.0, 5.3, z1), "trim_white", top="wood_deck")
    bx0, bx1, by0, by1 = -4.5, 4.5, -2.7, 5.0
    W, D = bx1 - bx0, by1 - by0
    A_, B_, C_, D_ = (bx0, by0), (bx1, by0), (bx1, by1), (bx0, by1)
    sh = dict(shutters="shutter_green")
    # first floor
    front = H.windows(W, 4, 1.0, z1 + 0.75, z1 + 2.45, margin=0.7, **sh)
    front = front[:2] + [dict(s0=W / 2 - 0.5, s1=W / 2 + 0.5, z0=z1 + 0.02, z1=z1 + 2.2, kind="door")] + front[2:]
    H.wall(A_, B_, z1, z2, sid, front)
    H.wall(B_, C_, z1, z2, sid, H.windows(D, 3, 1.0, z1 + 0.75, z1 + 2.45, margin=1.0, **sh))
    H.wall(C_, D_, z1, z2, sid, H.windows(W, 3, 1.0, z1 + 0.75, z1 + 2.45, margin=1.2))
    H.wall(D_, A_, z1, z2, sid, H.windows(D, 3, 1.0, z1 + 0.75, z1 + 2.45, margin=1.0, **sh))
    # second floor (windows sit above the porch roof)
    H.wall(A_, B_, z2, z3, sid, H.windows(W, 5, 0.95, z2 + 1.0, z2 + 2.4, margin=0.75, **sh))
    H.wall(B_, C_, z2, z3, sid, H.windows(D, 3, 0.95, z2 + 1.0, z2 + 2.4, margin=1.0, **sh))
    H.wall(C_, D_, z2, z3, sid, H.windows(W, 4, 0.95, z2 + 1.0, z2 + 2.4, margin=1.0))
    H.wall(D_, A_, z2, z3, sid, H.windows(D, 3, 0.95, z2 + 1.0, z2 + 2.4, margin=1.0, **sh))
    H.corner_trim([A_, B_, C_, D_], z1, z2)
    H.corner_trim([A_, B_, C_, D_], z2, z3)
    for (p, q) in ((A_, B_), (B_, C_), (C_, D_), (D_, A_)):
        H.beam((p[0], p[1], z3 - 0.16), (q[0], q[1], z3 - 0.16), 0.08, 0.3)
    for (fx, fy) in ((-2.7, -4.0), (2.7, -4.0), (-5.7, 1.0), (5.7, 1.0)):
        H.fan(fx, fy, 5.75)
    # wraparound porch: posts, header beam, railing
    px, py = 6.85, -5.15
    zb = 5.5
    fposts = [-6.85, -4.1, -1.37, 1.37, 4.1, 6.85]
    sposts = [-2.3, 0.7, 3.7]
    for x in fposts:
        H.post(x, py, z1, zb, 0.15)
        H.brackets(x, py, zb, [(1, 0), (-1, 0)] if abs(x) < 6 else [(-np.sign(x), 0), (0, 1)])
    for sx in (-1, 1):
        for y in sposts:
            H.post(sx * px, y, z1, zb, 0.15)
            H.brackets(sx * px, y, zb, [(0, 1), (0, -1)])
        H.post(sx * px, 5.15, z1, zb, 0.15)
        H.beam((sx * px, py, zb + 0.1), (sx * px, 5.15, zb + 0.1), 0.14, 0.2)
        ysq = [py] + sposts + [5.15]
        for i in range(len(ysq) - 1):
            H.railing((sx * px, ysq[i]), (sx * px, ysq[i + 1]), z1)
        H.railing((sx * px, 5.15), (sx * 4.5, 5.15), z1)
    H.beam((-px, py, zb + 0.1), (px, py, zb + 0.1), 0.14, 0.2)
    for i in range(len(fposts) - 1):
        if i == 3:
            continue  # stair landing bay
        H.railing((fposts[i], py), (fposts[i + 1], py), z1)
    # porch roof on three sides
    zo, zi, ov = 5.72, 6.55, 0.4
    H.roof_plane((-px - ov, py - ov, zo), (px + ov, py - ov, zo), (bx1, by0, zi), (bx0, by0, zi))
    H.roof_plane((px + ov, py - ov, zo), (px + ov, 5.35, zo), (bx1, 5.35, zi), (bx1, by0, zi))
    H.roof_plane((-px - ov, 5.35, zo), (-px - ov, py - ov, zo), (bx0, by0, zi), (bx0, 5.35, zi))
    # stairs along the front, with a landing
    H.box((1.37, -6.5, z1 - 0.12), (2.6, -5.3, z1), "trim_white", top="wood_deck")
    H.post(1.45, -6.42, -0.2, z1 - 0.12, 0.14, "wood_post")
    H.post(2.52, -6.42, -0.2, z1 - 0.12, 0.14, "wood_post")
    H.railing((1.37, -6.44), (2.6, -6.44), z1)
    H.railing((1.37, -6.44), (1.37, -5.3), z1)
    H.stairs((2.6, -5.9, z1), (1, 0), z1, 1.1)
    # main hip roof, cupola, chimney, dormer
    ex0, ex1, ey0, ey1 = bx0 - 0.75, bx1 + 0.75, by0 - 0.75, by1 + 0.75
    pitch = 27
    zr = H.hip_roof(ex0, ex1, ey0, ey1, z3 - 0.05, pitch)
    yc = 0.5 * (ey0 + ey1)
    cz = zr - 0.55
    for (p, q) in (((-0.7, yc - 0.7), (0.7, yc - 0.7)), ((0.7, yc - 0.7), (0.7, yc + 0.7)), ((0.7, yc + 0.7), (-0.7, yc + 0.7)),
                   ((-0.7, yc + 0.7), (-0.7, yc - 0.7))):
        H.wall(p, q, cz, cz + 1.25, sid,
               [dict(s0=0.25, s1=1.15, z0=cz + 0.5, z1=cz + 1.12, kind="window_small", casing=0.05, depth=0.04)])
    H.hip_roof(-1.05, 1.05, yc - 1.05, yc + 1.05, cz + 1.25, 36)
    H.m.rod((0, yc, cz + 1.9), (0, yc, cz + 2.9), 0.025, atlas["trim_dark"], sides=4)
    H.m.lathe([(0.0, -0.09), (0.09, 0.0), (0.0, 0.09)], 6, atlas["trim_dark"], origin=(0, yc, cz + 2.45))
    H.box((-3.4, 3.2, z3 + 0.6), (-2.75, 3.75, zr + 0.75), "brick")
    H.box((-3.48, 3.12, zr + 0.75), (-2.67, 3.83, zr + 0.88), "concrete")
    t = math.tan(math.radians(pitch))
    for dx_ in (-3.0, 0.0, 3.0):
        H.dormer(dx_, ey0 + 1.3, z3 - 0.05 + 1.3 * t, 1.5 if dx_ else 1.8, 0.95 if dx_ else 1.1, t, siding=sid,
                 window="window_small")
    for (vx, vy) in ((2.6, 3.6), (-1.5, 4.2)):
        H.m.rod((vx, vy, z3 + 0.5), (vx, vy, z3 + 0.5 + (ey1 - vy) * t + 0.45), 0.05, atlas["trim_white"], sides=5,
                caps=(False, True))
    # porch life: two chairs and a ceiling fan silhouette
    for cx in (-3.2, -2.2):
        H.box((cx - 0.3, -4.2, z1), (cx + 0.3, -3.6, z1 + 0.42), "trim_white")
        H.box((cx - 0.3, -3.68, z1 + 0.42), (cx + 0.3, -3.6, z1 + 1.05), "trim_white")
    H.m.info = {"windows": H.nwin}
    return H.m


# --------------------------------------------------------------------------- house C: Key West double gallery

def build_house_c(atlas):
    H = HB("house_c", atlas, 3)
    zp, z1, z2, z3 = 2.5, 2.8, 5.8, 8.5
    sid = "siding_aqua"
    bx0, bx1, by0, by1 = -4.5, 4.5, -1.5, 4.5
    gy = -3.7  # gallery front edge
    xs = [-4.3, -2.15, 0.0, 2.15, 4.3]
    H.pilings(xs, [gy + 0.2, by0 + 0.1, 1.5, by1 - 0.2], -0.3, zp, 0.4, "stucco")
    for i in range(len(xs) - 1):
        H.lattice((xs[i] + 0.2, gy + 0.2), (xs[i + 1] - 0.2, gy + 0.2), 0.05, zp)
    for (ya, yb) in ((gy + 0.4, by0 - 0.1), (by0 + 0.3, 1.3), (1.7, by1 - 0.4)):
        for x in (xs[0], xs[-1]):
            H.lattice((x, ya), (x, yb), 0.05, zp)
    H.box((bx0 - 0.1, gy, zp), (bx1 + 0.1, by1 + 0.1, z1), "trim_white", top="wood_deck")
    W, D = bx1 - bx0, by1 - by0
    A_, B_, C_, D_ = (bx0, by0), (bx1, by0), (bx1, by1), (bx0, by1)
    tl = dict(shutters="shutter_teal")
    bh = dict(shutters="shutter_teal", bahama=True)
    for (za, zb_) in ((z1, z2), (z2, z3)):
        fr = H.windows(W, 4, 0.95, za + 0.5, za + 2.4, margin=0.7, **tl)
        if za == z1:
            fr = fr[:2] + [dict(s0=W / 2 - 0.5, s1=W / 2 + 0.5, z0=za + 0.02, z1=za + 2.2, kind="door")] + fr[2:]
        else:
            fr = fr[:1] + [dict(s0=W / 2 - 1.75, s1=W / 2 - 0.8, z0=za + 0.02, z1=za + 2.2, kind="door")] + fr[2:]
        H.wall(A_, B_, za, zb_, sid, fr)
        right = H.windows(D, 2, 0.95, za + 0.8, za + 2.3, margin=1.0, **bh) if za == z2 else [
            dict(s0=1.6, s1=2.6, z0=za + 0.02, z1=za + 2.2, kind="door")]
        H.wall(B_, C_, za, zb_, sid, right)
        H.wall(C_, D_, za, zb_, sid, H.windows(W, 3, 0.95, za + 0.8, za + 2.3, margin=1.2))
        H.wall(D_, A_, za, zb_, sid, H.windows(D, 2, 0.95, za + 0.8, za + 2.3, margin=0.8, **bh))
    H.corner_trim([A_, B_, C_, D_], z1, z2)
    H.corner_trim([A_, B_, C_, D_], z2, z3)
    # double gallery
    H.box((bx0 - 0.1, gy, z2 - 0.22), (bx1 + 0.1, by0, z2), "trim_white", top="wood_deck")
    gposts = [-4.4, -2.2, 0.0, 2.2, 4.4]
    for (za, zt) in ((z1, z2 - 0.22), (z2, z3 - 0.25)):
        for x in gposts:
            H.post(x, gy + 0.12, za, zt, 0.13)
            H.brackets(x, gy + 0.12, zt, [(1, 0), (-1, 0)] if abs(x) < 4 else [(-np.sign(x), 0)], size=0.42)
        for i in range(len(gposts) - 1):
            H.railing((gposts[i], gy + 0.12), (gposts[i + 1], gy + 0.12), za, style="baluster")
            H.spandrel((gposts[i] + 0.4, gy + 0.12), (gposts[i + 1] - 0.4, gy + 0.12), zt)
        for fx in (-2.2, 2.2):
            H.fan(fx, gy + 1.2, zt)
        H.railing((bx1 + 0.02, gy + 0.12), (bx1 + 0.02, by0), za)
        if za == z2:
            H.railing((bx0 - 0.02, gy + 0.12), (bx0 - 0.02, by0), za)
    H.beam((bx0 - 0.1, gy + 0.12, z3 - 0.14), (bx1 + 0.1, gy + 0.12, z3 - 0.14), 0.14, 0.22)
    # gable roof over house and gallery, ridge along X
    pitch = 35
    t = math.tan(math.radians(pitch))
    ey0, ey1 = gy - 0.45, by1 + 0.4
    yr = 0.5 * (ey0 + ey1)
    yr, zr = H.gable_roof(bx0 - 0.4, bx1 + 0.4, ey0, ey1, z3, pitch, region="roof_green")
    Rs = atlas[sid]

    def zroof(y):
        return z3 + (y - ey0) * t if y <= yr else z3 + (ey1 - y) * t

    for sx, order in ((bx1, 1), (bx0, -1)):
        pts = [(sx, ey0 + 0.25, z3), (sx, ey1 - 0.25, z3), (sx, yr, zr - 0.1)]
        uvl = [[(p[1] - ey0) / 20.0, (p[2] - z3) / SIDING_H] for p in pts]
        if order < 0:
            pts, uvl = pts[::-1], uvl[::-1]
        H.m.poly(pts, Rs, uvl)
        # gable vent
        d = 0.03 * order
        Rv = atlas["shutter_white"]
        yv, zv = yr, z3 + 1.5
        q = [(sx + d, yv - 0.35, zv - 0.45), (sx + d, yv + 0.35, zv - 0.45), (sx + d, yv + 0.35, zv + 0.45), (sx + d, yv - 0.35, zv + 0.45)]
        H.m.add(q if order > 0 else q[::-1], [[0, 1, 2], [0, 2, 3]], Rv.uvs([[0, 0], [1, 0], [1, 1], [0, 1]]))
        # rake boards under the roof edge
        for (ya, yb) in ((ey0, yr), (ey1, yr)):
            ox = sx + 0.4 * order
            H.beam((ox, ya, zroof(ya) - 0.16), (ox, yb, zr - 0.16), 0.05, 0.2)
    for xc in (-2.9, 0.0, 2.9):
        yf = ey0 + 2.1
        H.dormer(xc, yf, zroof(yf), 1.25, 1.05, t, siding=sid, region="roof_green")
    # exposed rafter tails under the front and back eaves
    for k in range(21):
        x = bx0 - 0.3 + k * (bx1 - bx0 + 0.6) / 20.0
        H.beam((x, ey0 + 0.02, z3 - 0.2), (x, ey0 + 0.5, z3 - 0.2 + 0.48 * t), 0.05, 0.12)
    # two rocking chairs on the lower gallery
    for cx in (1.2, 3.1):
        H.box((cx - 0.3, gy + 0.9, z1), (cx + 0.3, gy + 1.5, z1 + 0.42), "trim_white")
        H.box((cx - 0.3, gy + 1.42, z1 + 0.42), (cx + 0.3, gy + 1.5, z1 + 1.05), "trim_white")
    # screened porch wing on the right
    sx0, sx1, sy0, sy1, sz = bx1, 7.4, -1.0, 3.4, 5.35
    H.pilings([sx1 - 0.2], [sy0 + 0.2, sy1 - 0.2], -0.3, zp, 0.4, "stucco")
    H.box((sx0, sy0, zp), (sx1, sy1, z1), "trim_white", top="wood_deck")
    Rsc = atlas["screen"]
    for (p, q) in (((sx0, sy0), (sx1, sy0)), ((sx1, sy0), (sx1, sy1)), ((sx1, sy1), (sx0, sy1))):
        L = math.hypot(q[0] - p[0], q[1] - p[1])
        n = max(int(round(L / 1.45)), 1)
        for i in range(n):
            a = (p[0] + (q[0] - p[0]) * i / n, p[1] + (q[1] - p[1]) * i / n)
            b = (p[0] + (q[0] - p[0]) * (i + 1) / n, p[1] + (q[1] - p[1]) * (i + 1) / n)
            H.m.add([(a[0], a[1], z1 + 0.05), (b[0], b[1], z1 + 0.05), (b[0], b[1], sz), (a[0], a[1], sz)], [[0, 1, 2], [0, 2, 3]],
                    Rsc.uvs([[0, 0], [0.7, 0], [0.7, 1], [0, 1]]))
            H.post(a[0], a[1], z1, sz, 0.1)
        H.post(q[0], q[1], z1, sz, 0.1)
        H.beam((p[0], p[1], z1 + 0.9), (q[0], q[1], z1 + 0.9), 0.07, 0.08)
        H.beam((p[0], p[1], sz), (q[0], q[1], sz), 0.12, 0.16)
    H.roof_plane((sx1 + 0.35, sy0 - 0.3, sz + 0.02), (sx1 + 0.35, sy1 + 0.3, sz + 0.02), (sx0, sy1 + 0.3, sz + 0.75),
                 (sx0, sy0 - 0.3, sz + 0.75), "roof_green")
    # exterior stairs up to the gallery, along the front
    H.stairs((bx0 - 0.1, gy + 0.65, z1), (-1, 0), z1, 1.1, rail="baluster")
    # chimney on the left gable wall
    H.box((bx0 - 0.55, 1.6, 0.0), (bx0 + 0.05, 2.5, zr + 0.9), "brick")
    H.box((bx0 - 0.63, 1.52, zr + 0.9), (bx0 + 0.13, 2.58, zr + 1.02), "concrete")
    H.m.info = {"windows": H.nwin}
    return H.m


# --------------------------------------------------------------------------- house B: modern coastal

def build_house_b(atlas):
    H = HB("house_b", atlas, 2)
    zp, z1, z2, z3 = 2.9, 3.2, 6.5, 9.7
    dk = dict(trim="trim_dark", casing=0)
    H.pilings([-7.6, -3.6, 0.4, 4.4], [-1.2, 4.6], -0.3, zp, 0.4, "concrete")
    H.pilings([-7.9, -2.6, 2.6, 7.8], [-4.3], -0.3, zp, 0.3, "concrete")
    # stair and elevator core
    tx0, tx1, ty0, ty1, tz = 5.0, 8.2, 0.4, 4.6, 11.5
    H.wall((tx0, ty0), (tx1, ty0), 0, tz, "stucco", [dict(s0=1.2, s1=2.0, z0=z1 + 0.3, z1=tz - 0.9, kind="window_tall", **dk),
                                                      dict(s0=1.1, s1=2.1, z0=0.02, z1=2.2, kind="door", **dk)], zfloor=0)
    H.wall((tx1, ty0), (tx1, ty1), 0, tz, "stucco", [dict(s0=1.6, s1=2.6, z0=z2 + 0.4, z1=z2 + 2.6, kind="window_tall", **dk)],
           zfloor=0)
    H.wall((tx1, ty1), (tx0, ty1), 0, tz, "stucco", zfloor=0)
    H.wall((tx0, ty1), (tx0, ty0), 0, tz, "stucco", zfloor=0)
    H.box((tx0 - 0.3, ty0 - 0.3, tz), (tx1 + 0.3, ty1 + 0.3, tz + 0.2), "trim_white")
    # level 1 volume
    ax0, ax1, ay0, ay1 = -8.0, 5.0, -1.5, 5.0
    H.box((ax0 - 0.3, -4.6, zp), (tx1, ay1, z1), "trim_white", top="wood_deck")
    W1 = ax1 - ax0
    front1 = [dict(s0=0.5, s1=4.3, z0=z1 + 0.05, z1=z1 + 2.6, kind="window_slider", panels=1, **dk),
              dict(s0=4.8, s1=8.6, z0=z1 + 0.05, z1=z1 + 2.6, kind="window_slider", panels=1, **dk),
              dict(s0=9.1, s1=12.5, z0=z1 + 0.05, z1=z1 + 2.6, kind="window_slider", panels=1, **dk)]
    H.wall((ax0, ay0), (ax1, ay0), z1, z2, "stucco", front1)
    H.wall((ax1, ay0), (ax1, ay1), z1, z2, "stucco")
    H.wall((ax1, ay1), (ax0, ay1), z1, z2, "stucco", H.windows(W1, 4, 1.0, z1 + 1.0, z1 + 2.4, kind="window_tall", margin=1.5, **dk))
    H.wall((ax0, ay1), (ax0, ay0), z1, z2, "wood_clad", [dict(s0=2.2, s1=4.4, z0=z1 + 0.6, z1=z1 + 2.5, kind="window_slider", **dk)])
    # level 2 volume, set back, with a wood accent wall
    cx0, cx1, cy0, cy1 = -4.5, 5.0, -0.5, 5.0
    W2 = cx1 - cx0
    front2 = [dict(s0=0.5, s1=4.3, z0=z2 + 0.05, z1=z2 + 2.6, kind="window_slider", **dk),
              dict(s0=5.3, s1=9.0, z0=z2 + 0.05, z1=z2 + 2.6, kind="window_slider", **dk)]
    H.wall((cx0, cy0), (cx1, cy0), z2, z3, "wood_clad", front2)
    H.wall((cx1, cy0), (cx1, cy1), z2, z3, "stucco")
    H.wall((cx1, cy1), (cx0, cy1), z2, z3, "stucco", H.windows(W2, 3, 1.0, z2 + 1.0, z2 + 2.4, kind="window_tall", margin=1.3, **dk))
    H.wall((cx0, cy1), (cx0, cy0), z2, z3, "stucco", [dict(s0=1.5, s1=4.0, z0=z2 + 0.05, z1=z2 + 2.6, kind="window_slider", **dk)])
    # level 2 floor slab: roof terrace on the left, cantilevered balcony in front
    H.box((ax0 - 0.2, -3.3, z2 - 0.28), (cx1, ay1, z2), "trim_white", top="wood_deck")
    # railings: level 1 terrace and level 2 terrace
    H.railing((ax0 - 0.25, -4.5), (-3.6, -4.5), z1, style="cable", region="trim_dark")
    H.railing((-2.5, -4.5), (tx1 - 0.05, -4.5), z1, style="cable", region="trim_dark")
    H.railing((tx1 - 0.05, -4.5), (tx1 - 0.05, ty0), z1, style="cable", region="trim_dark")
    H.railing((ax0 - 0.25, ay0), (ax0 - 0.25, -4.5), z1, style="cable", region="trim_dark")
    H.railing((ax0 - 0.15, -3.2), (cx1 - 0.05, -3.2), z2, style="cable", region="trim_dark")
    H.railing((ax0 - 0.15, ay1 - 0.05), (ax0 - 0.15, -3.2), z2, style="cable", region="trim_dark")
    H.railing((cx0, ay1 - 0.05), (ax0 - 0.15, ay1 - 0.05), z2, style="cable", region="trim_dark")
    H.railing((cx1 - 0.05, -3.2), (cx1 - 0.05, cy0), z2, style="cable", region="trim_dark")
    # pergola on the roof terrace
    pz = z2 + 2.55
    for (x, y) in ((-7.7, -2.6), (-4.9, -2.6), (-7.7, 3.6), (-4.9, 3.6)):
        H.post(x, y, z2, pz, 0.14, "wood_post")
    for x in (-7.7, -4.9):
        H.beam((x, -3.1, pz + 0.1), (x, 4.1, pz + 0.1), 0.1, 0.22, "wood_post", caps=True)
    for k in range(10):
        y = -2.9 + k * 0.75
        H.beam((-8.2, y, pz + 0.3), (-4.4, y, pz + 0.3), 0.06, 0.18, "wood_post", caps=True)
    # main roof: thin mono-pitch slab rising toward the beach, deep overhangs
    rx0, rx1, ry0, ry1 = cx0 - 1.3, cx1, -3.9, cy1 + 0.9
    zlo, zhi = z3 + 0.05, z3 + 0.95
    H.roof_plane((rx1, ry1, zlo), (rx0, ry1, zlo), (rx0, ry0, zhi), (rx1, ry0, zhi), "roof_white", thick=0.26)
    # clerestory wedge between the wall top and the tilted roof, front side
    Rst = atlas["stucco"]
    zf = zlo + (zhi - zlo) * (ry1 - cy0) / (ry1 - ry0) - 0.26
    H.wall((cx0, cy0), (cx1, cy0), z3, zf, "wood_clad", [dict(s0=0.5, s1=9.0, z0=z3 + 0.08, z1=zf - 0.08, kind="window_slider",
                                                                panels=3, **dk)], zfloor=z2)
    for sxx, flip in ((cx0, True), (cx1, False)):
        pts = [(sxx, cy0, z3), (sxx, cy1, z3), (sxx, cy0, zf)]
        H.m.poly(pts[::-1] if flip else pts, Rst, [[0, 0], [1, 0], [0, 0.2]][::-1] if flip else [[0, 0], [1, 0], [0, 0.2]])
    # sun louvers on the right side of level 2 and a steel flue
    for k in range(9):
        zz = z2 + 0.5 + k * 0.3
        H.beam((ax1 + 0.02, -3.2, zz), (ax1 + 0.02, cy0, zz), 0.22, 0.03, "wood_post", caps=True)
    H.m.rod((-1.0, 3.0, z3), (-1.0, 3.0, z3 + 2.0), 0.11, atlas["trim_dark"], sides=6, caps=(False, True))
    H.box((-1.2, 2.8, z3 + 2.0), (-0.8, 3.2, z3 + 2.08), "trim_dark")
    # spiral stair from the terrace up to the roof terrace, crow's nest rail on the tower, slat screen, umbrella
    H.spiral_stair(-6.6, -3.0, z1, z2, radius=0.95, turns=1.15, start=0.5)
    for (p, q) in (((tx0 - 0.2, ty0 - 0.2), (tx1 + 0.2, ty0 - 0.2)), ((tx1 + 0.2, ty0 - 0.2), (tx1 + 0.2, ty1 + 0.2)),
                   ((tx1 + 0.2, ty1 + 0.2), (tx0 - 0.2, ty1 + 0.2)), ((tx0 - 0.2, ty1 + 0.2), (tx0 - 0.2, ty0 - 0.2))):
        H.railing(p, q, tz + 0.2, style="cable", region="trim_dark")
    H.slats((tx1 - 0.05, -4.4), (tx1 - 0.05, ty0 - 0.1), z1 + 0.05, z2 - 0.3, spacing=0.16)
    H.umbrella(2.0, -3.4, z1)
    H.umbrella(-6.3, 1.2, z2, r=1.2, region="trim_white")
    for lx in (-0.6, 3.6):
        H.box((lx, -3.9, z1 + 0.25), (lx + 0.65, -2.2, z1 + 0.33), "trim_white")
        H.box((lx, -2.5, z1 + 0.33), (lx + 0.65, -2.2, z1 + 0.75), "trim_white")
    # trellis fins under the front roof overhang, and solar panels on the roof
    for k in range(13):
        x = cx0 + 0.3 + k * (cx1 - cx0 - 0.6) / 12.0
        H.beam((x, -3.25, z3 - 0.05), (x, cy0, z3 - 0.05), 0.05, 0.2, "wood_post", caps=True)
    Rg = atlas["window_slider"]
    for k in range(5):
        x0_ = -4.2 + k * 1.75
        for (ya, yb_) in ((1.0, 2.6), (3.2, 4.8)):
            za_ = zlo + (zhi - zlo) * (ry1 - ya) / (ry1 - ry0) + 0.12
            H.m.add([(x0_, ya, za_ + 0.02), (x0_ + 1.6, ya, za_ + 0.02), (x0_ + 1.6, yb_, za_ + 0.55), (x0_, yb_, za_ + 0.55)],
                    [[0, 1, 2], [0, 2, 3]], Rg.uvs([[0.05, 0.1], [0.3, 0.1], [0.3, 0.9], [0.05, 0.9]]), two_sided=True)
            H.beam((x0_ + 0.8, yb_ - 0.05, za_ - 0.2), (x0_ + 0.8, yb_ - 0.05, za_ + 0.52), 0.04, 0.04, "trim_dark")
    # stairs from the sand up to the terrace
    H.stairs((-3.6, -5.15, z1), (-1, 0), z1, 1.1, rail=True, rail_region="trim_dark")
    H.box((-3.6, -5.7, z1 - 0.12), (-2.5, -4.6, z1), "trim_white", top="wood_deck")
    H.railing((-3.6, -5.68), (-2.5, -5.68), z1, style="cable", region="trim_dark")
    H.railing((-2.5, -5.68), (-2.5, -4.5), z1, style="cable", region="trim_dark")
    # outdoor furniture and AC units for scale
    H.box((6.0, 5.0, 0.0), (7.0, 5.8, 0.9), "concrete")
    H.m.info = {"windows": H.nwin}
    return H.m


# --------------------------------------------------------------------------- dune walkover

def build_boardwalk(atlas):
    """4 m of dune walkover along Y (glTF Z). Deck top 0.9 m above the origin, posts go 0.6 m into the sand."""
    H = HB("boardwalk_section", atlas, 4)
    w, zd = 1.5, 0.9
    Rd = atlas["wood_deck"]
    n = 28
    for i in range(n):
        y0 = -2.0 + i * 4.0 / n
        H.m.box((-w / 2, y0 + 0.008, zd - 0.04), (w / 2, y0 + 4.0 / n - 0.008, zd), Rd, faces="xXyYZ",
                uvmap=lambda f, P, i=i: [[0, (i % 24) / 24.0], [0.375, (i % 24) / 24.0], [0.375, (i % 24 + 1) / 24.0],
                                         [0, (i % 24 + 1) / 24.0]] if f == "Z" else [[0, 0], [0.3, 0], [0.3, 0.03], [0, 0.03]])
    for sx in (-1, 1):
        x = sx * (w / 2 - 0.06)
        H.beam((x * 0.75, -2.0, zd - 0.14), (x * 0.75, 2.0, zd - 0.14), 0.06, 0.2, "wood_post")
        for y in (-1.3333, 0.0, 1.3333):
            H.beam((sx * (w / 2 + 0.05), y, -0.6), (sx * (w / 2 + 0.05), y, zd + 1.05), 0.1, 0.1, "wood_post", caps=True)
        xr = sx * (w / 2 + 0.05)
        H.beam((xr, -2.0, zd + 1.0), (xr, 2.0, zd + 1.0), 0.12, 0.04, "wood_deck")
        H.beam((xr - sx * 0.07, -2.0, zd + 0.9), (xr - sx * 0.07, 2.0, zd + 0.9), 0.04, 0.09, "wood_post")
        H.beam((xr - sx * 0.07, -2.0, zd + 0.48), (xr - sx * 0.07, 2.0, zd + 0.48), 0.04, 0.09, "wood_post")
    for y in (-1.3333, 0.0, 1.3333):
        H.beam((-w / 2 - 0.05, y, zd - 0.16), (w / 2 + 0.05, y, zd - 0.16), 0.08, 0.16, "wood_post")
        H.xbrace((-w / 2 - 0.05, y), (w / 2 + 0.05, y), 0.05, zd - 0.28, w=0.04, h=0.1)
    return H.m


def build_all(atlas):
    return [build_house_a(atlas), build_house_b(atlas), build_house_c(atlas), build_boardwalk(atlas)]


ATLAS = dict(name="houses", alpha=False, double_sided=False, strip_color_from=("backdrop_houses",))
