# Flippers, tail, eye and the soft body that shows between carapace and plastron.
import numpy as np

from turtle_mesh import MeshBuilder
from turtle_shell import SHELL_SCALE, SPECIES, Y_PLASTRON
from turtle_util import (ClosedCurve, catmull_closed, fbm, hash1, lerp, normalize, pchip, pchip_periodic_half,
                         smoothstep, vnoise, voronoi, voronoi_edge, worley)

FRONT_UNIT = 0.52      # typical game scale of the front flipper (uniform)
REAR_UNIT = 0.21
TAIL_SCALE = np.array([0.035, 0.028, 0.10])


# ================================================================ flippers
class Flipper:
    """+X side flipper: root at the origin, tip at x = 1. aFlip-like params: t along the span, c across the chord
    (-1 trailing edge .. +1 leading edge)."""

    def __init__(self, front=True):
        self.front = front
        self.name = 'flipper_front' if front else 'flipper_rear'
        self.unit = FRONT_UNIT if front else REAR_UNIT
        if front:
            self.hw_t = [0.0, 0.08, 0.2, 0.35, 0.5, 0.65, 0.78, 0.9, 0.96, 0.99, 1.0]
            self.hw_v = [0.088, 0.10, 0.132, 0.185, 0.228, 0.24, 0.212, 0.148, 0.092, 0.046, 0.0]
            self.th_t = [0.0, 0.12, 0.3, 0.5, 0.75, 0.95, 1.0]
            self.th_v = [0.088, 0.090, 0.068, 0.046, 0.026, 0.012, 0.006]
            self.claws = [(0.565, 0.030), (0.735, 0.024)]
        else:
            self.hw_t = [0.0, 0.15, 0.4, 0.6, 0.8, 0.92, 0.975, 0.995, 1.0]
            self.hw_v = [0.20, 0.30, 0.455, 0.50, 0.43, 0.29, 0.16, 0.07, 0.0]
            self.th_t = [0.0, 0.15, 0.4, 0.7, 0.95, 1.0]
            self.th_v = [0.100, 0.092, 0.056, 0.032, 0.015, 0.006]
            self.claws = [(0.50, 0.035)]
        self._seeds = None

    def hw(self, t):
        return pchip(self.hw_t, self.hw_v, np.clip(t, 0, 1))

    def th(self, t):
        return pchip(self.th_t, self.th_v, np.clip(t, 0, 1))

    def zc(self, t):
        t = np.clip(t, 0, 1)
        if self.front:
            return -0.42 * t ** 1.8 + 0.04 * np.sin(np.pi * t)
        return -0.10 * t ** 2 + 0.03 * np.sin(np.pi * t)

    def yc(self, t, c):
        t = np.clip(t, 0, 1)
        if self.front:
            return -0.04 * t * t + 0.022 * np.sin(np.pi * t) * (1 - c * c)
        return -0.03 * t * t + 0.015 * np.sin(np.pi * t) * (1 - c * c)

    def foil(self, t, c):
        """Half thickness profile across the chord. The bones run along the leading edge, so that is where the
        flesh is: a round, thick front that thins to a membrane at the trailing edge (a wing section). At the
        root the arm is simply round."""
        u = (0.5 * (1.0 - np.clip(c, -1, 1))) ** 0.85            # 0 at the leading edge, 1 at the trailing edge
        a = (0.2969 * np.sqrt(u) - 0.1260 * u - 0.3516 * u ** 2 + 0.2843 * u ** 3 - 0.1036 * u ** 4) / 0.1
        e = np.sqrt((1 - c * c).clip(0, 1))
        k = smoothstep(0.05, 0.3, t)
        return lerp(e, np.clip(a, 0, 1.01), k)

    def claw(self, t, c):
        """Forward push of the leading edge at the claw nubs."""
        out = 0.0
        for tc, amp in self.claws:
            dt = t - tc
            w = np.where(dt < 0, 0.030, 0.016)
            out = out + amp * np.exp(-(dt / w) ** 2) * smoothstep(0.55, 1.0, c) ** 1.5
        return out

    def point(self, t, c, sgn):
        """sgn +1 top, -1 bottom."""
        hw = self.hw(t)
        x = t + 0 * c
        z = self.zc(t) + c * hw + self.claw(t, c)
        y = self.yc(t, c) + sgn * self.th(t) * self.foil(t, c)
        return np.stack([x, y, z], -1)

    def stations(self, level):
        if self.front:
            ns = 32 if level == 0 else 24
        else:
            ns = 22 if level == 0 else 14
        t = list(np.linspace(0, 0.93, ns + 1)) + [0.96, 0.985, 1.0]
        if level == 0:
            for tc, _ in self.claws:
                t += [tc - 0.024, tc, tc + 0.014]
        t = np.array(sorted(t))
        keep = [0]
        for i in range(1, len(t)):
            if t[i] - t[keep[-1]] > 0.006:
                keep.append(i)
        return t[keep]

    def build(self, level=0, name=None):
        mb = MeshBuilder(name or self.name)
        t = self.stations(level)
        nh = 14 if level == 0 else 6
        c = -np.cos(np.pi * np.arange(nh + 1) / nh)
        T, C = np.meshgrid(t, c, indexing='ij')
        hwmax = max(self.hw_v)
        for sgn, vmid in ((1.0, 0.752), (-1.0, 0.248)):
            P = self.point(T, C, sgn)
            # root cap rows
            r1 = P[0] * np.array([1, 0.72, 1]) + np.array([-0.035, 0, 0])
            zc0 = self.zc(np.array(0.0))
            r1[:, 2] = zc0 + (r1[:, 2] - zc0) * 0.72
            r2 = np.broadcast_to(np.array([-0.05, self.yc(np.array(0.0), np.array(0.0)), zc0]), r1.shape)
            Pall = np.concatenate([r2[None], r1[None], P], axis=0)
            tt = np.concatenate([[-0.05, -0.035], t])
            TT = np.broadcast_to(tt[:, None], Pall.shape[:2])
            CC = np.broadcast_to(c[None, :], Pall.shape[:2])
            wloc = np.concatenate([[0.0, 0.72 * self.hw(0.0)], self.hw(t)])[:, None]
            if self.front:
                U = 0.012 + 0.976 * (TT + 0.05) / 1.05
                V = vmid + sgn * 0 + (CC * wloc / hwmax) * 0.232
            else:
                V = 0.012 + 0.976 * (TT + 0.05) / 1.05
                umid = 0.752 if sgn > 0 else 0.248
                U = umid + (CC * wloc / hwmax) * 0.232
            fp = np.stack([TT, CC, np.full(TT.shape, sgn)], -1)
            mb.add_grid(Pall, np.stack([U, V], -1), region=0 if sgn > 0 else 1, attrs={'fp': fp},
                        flip=(sgn < 0))
        md = mb.finish()
        # make sure the top faces up
        P = md.P[md.tris]
        nrm = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
        top = md.region == 0
        if (nrm[top, 1]).sum() < 0:
            md.tris = md.tris[:, ::-1].copy()
            md.uv = md.uv[:, ::-1].copy()
            for k in md.attrs:
                md.attrs[k] = md.attrs[k][:, ::-1].copy()
        return md

    # ---------------- scales: explicit rows (leading edge, trailing edge, digits), small polygons between
    def seeds(self):
        if self._seeds is not None:
            return self._seeds
        pts, rad = [], []

        def mid(t, c):
            hw = self.hw(np.array(t))
            return np.array([t, float(self.yc(np.array(t), np.array(c))), float(self.zc(np.array(t)) + c * hw)])

        def row(dist_fn, t0, t1, size_fn, edge):
            t = t0
            k = 0
            while t < t1:
                sz = size_fn(t)
                hw = float(self.hw(np.array(t)))
                d = dist_fn(t)
                if hw > d * 1.2:
                    c = edge * (1.0 - d / hw)
                    pts.append(mid(t, c)); rad.append(sz * 0.5)
                t += sz * (1.0 + 0.12 * (float(hash1(np.array(k), 3 + int(edge * 7))) - 0.5))
                k += 1

        if self.front:
            # leading edge: a row of large rectangular scales, a second large row behind it
            row(lambda t: 0.020, 0.06, 0.985, lambda t: lerp(0.050, 0.064, smoothstep(0.2, 0.7, t)) * (1 - 0.35 * smoothstep(0.86, 1.0, t)), +1)
            row(lambda t: 0.068, 0.10, 0.95, lambda t: lerp(0.052, 0.074, smoothstep(0.2, 0.7, t)), +1)
            # trailing edge: large elongated scales, biggest on the blade
            row(lambda t: 0.024, 0.16, 0.985, lambda t: lerp(0.046, 0.072, smoothstep(0.3, 0.7, t)) * (1 - 0.3 * smoothstep(0.88, 1.0, t)), -1)
            row(lambda t: 0.078, 0.30, 0.94, lambda t: lerp(0.05, 0.076, smoothstep(0.3, 0.7, t)), -1)
            small = lambda t: lerp(0.036, 0.058, smoothstep(0.25, 0.8, t))
            band = (0.118, 0.128)
        else:
            row(lambda t: 0.035, 0.05, 0.98, lambda t: lerp(0.085, 0.11, smoothstep(0.2, 0.7, t)), +1)
            row(lambda t: 0.04, 0.10, 0.98, lambda t: lerp(0.08, 0.12, smoothstep(0.2, 0.7, t)), -1)
            small = lambda t: lerp(0.07, 0.105, smoothstep(0.2, 0.8, t))
            band = (0.095, 0.10)
        n_rows = len(pts)
        # interior: jittered staggered rows between the edge rows
        t = 0.02
        r = 0
        while t < 0.985:
            sp = small(t)
            hw = float(self.hw(np.array(t)))
            lo, hi = -hw + band[1], hw - band[0]
            if hi - lo > sp * 0.4:
                n = max(1, int(round((hi - lo) / sp)))
                for k in range(n):
                    u = (k + 0.5 + 0.25 * (r % 2) * 2 - 0.25 + 0.3 * (float(hash1(np.array(r * 53 + k), 9)) - 0.5)) / n
                    zz = lo + (hi - lo) * np.clip(u, 0.02, 0.98)
                    tj = t + sp * 0.25 * (float(hash1(np.array(r * 91 + k), 10)) - 0.5)
                    p = mid(min(max(tj, 0.0), 0.999), 0.0)
                    p[2] = float(self.zc(np.array(tj))) + zz
                    pts.append(p); rad.append(sp * 0.5)
            elif hw > 0.01 and (hi - lo) > -sp * 0.5:
                p = mid(t, 0.0)
                pts.append(p); rad.append(sp * 0.45)
            t += sp * 0.88
            r += 1
        self._seeds = (np.array(pts), np.array(rad), n_rows)
        return self._seeds

    def pattern(self, ctx):
        P = ctx['P']
        fp = ctx['attrs']['fp']
        t, c = fp[:, 0], np.clip(fp[:, 1], -1.2, 1.2)
        U = self.unit
        seeds, rad, n_rows = self.seeds()
        Pm = P.copy()
        Pm[:, 1] = self.yc(t, np.clip(c, -1, 1))          # flatten onto the mid surface so both faces match at the edges
        id1, s1, id2, s2 = voronoi(Pm, seeds, rad * 2.8 + 0.03, weight=rad ** 2)
        e = voronoi_edge(seeds, id1, s1, id2, s2)
        e = np.maximum(e + (fbm(P, 14.0, 2, seed=2) - 0.5) * 0.006, 0)
        r1 = rad[np.maximum(id1, 0)]
        big = id1 < n_rows
        # (scales are low and soft edged: at a metre they read as a mosaic of tones, not as a net of lines)
        hpl = np.where(big, 0.0040, np.minimum(0.0034, 0.11 * r1))
        tt = np.clip(e / np.maximum(0.36 * r1, 1e-4), 0, 1)
        plate = hpl * (1.0 - (1.0 - tt) ** 2.0)
        groove = -0.28 * hpl * np.exp(-(e / 0.0055) ** 2)
        # the fleshy arm: wrinkles instead of clean plates
        arm = 1.0 - smoothstep(0.03, 0.22 if self.front else 0.16, t)
        warp = (fbm(P, 5.0, 3, seed=6) - 0.5) * 1.3
        fold = np.abs(np.sin(np.pi * (t * (17.0 if self.front else 12.0) + warp))) ** 0.65
        crease = (fbm(P, 38.0, 3, seed=16) - 0.5) * 0.0018 + (fbm(P, 9.0, 3, seed=17) - 0.5) * 0.0030
        h = (plate + groove) * (1.0 - 0.6 * arm) + arm * 0.011 * (fold - 0.6) + crease
        seam = (0.72 * np.exp(-(e / 0.0052) ** 2) + 0.28 * np.exp(-e / 0.013)) * (1.0 - 0.5 * arm)
        seam = np.maximum(seam, arm * (1.0 - smoothstep(0.0, 0.3, fold)) * 0.5)
        # claws: smooth horn nubs
        claw = 0.0
        for tc, amp in self.claws:
            claw = np.maximum(claw, np.exp(-((t - tc + 0.004) / 0.022) ** 2) * smoothstep(0.80, 0.97, c))
        h = h * (1.0 - claw) + claw * 0.004
        seam = seam * (1.0 - claw)
        shade = hash1(id1.astype(np.int64) + 11, seed=61 + int(self.front))
        G = np.clip(0.15 + 0.7 * shade, 0, 1)
        # pale margin: trailing edge and tip band (bright on hatchlings)
        A = np.clip(smoothstep(-0.80, -0.97, c) + smoothstep(0.93, 1.0, t) * 0.6, 0, 1) * (1.0 - claw)
        return dict(h=h * U, R=np.clip(seam, 0, 1), G=G, A=A)


# ================================================================ tail and eye
def build_tail(level=0, name='tail'):
    ns, nr = (16, 8) if level == 0 else (8, 4)
    mb = MeshBuilder(name)
    tz = np.linspace(0, 1, nr + 1) ** 0.85
    th = np.linspace(-np.pi, np.pi, ns + 1)
    T, TH = np.meshgrid(tz, th, indexing='ij')
    rr = (1.0 - T) ** 0.8 * (1.0 - 0.06 * np.cos(TH))
    P = np.stack([rr * np.sin(TH) * 1.0, rr * np.cos(TH) * 0.9 - 0.05 * T, -T], -1)
    base = np.broadcast_to(np.array([0.0, 0.0, 0.03]), P[:1].shape)
    Pall = np.concatenate([base, P], axis=0)
    u0, v0, u1, v1 = TAIL_UV
    U = u0 + (TH + np.pi) / (2 * np.pi) * (u1 - u0)
    V = v1 - (0.08 + 0.92 * T) * (v1 - v0)
    U = np.concatenate([U[:1], U], 0)
    V = np.concatenate([np.full_like(V[:1], v1), V], 0)
    tp = np.stack([np.concatenate([T[:1] * 0 - 0.05, T], 0), np.concatenate([TH[:1], TH], 0)], -1)
    mb.add_grid(Pall, np.stack([U, V], -1), region=5, attrs={'tp': tp}, ref=(0, 0, -0.4))
    return mb.finish()


def tail_pattern(ctx):
    P = ctx['P']
    Pw = P * TAIL_SCALE
    e, hid, f1 = worley(Pw, 0.0072, seed=21)
    plate = 0.0007 * (1.0 - np.exp(-(e / 0.0018) ** 2))
    ring = np.abs(np.sin(np.pi * (P[:, 2] * 7.0 + 0.6 * (fbm(P, 3.0, 2, seed=5) - 0.5)))) ** 0.7
    h = plate + 0.0012 * (ring - 0.6)
    R = np.maximum(0.6 * np.exp(-(e / 0.0012) ** 2), (1.0 - smoothstep(0.0, 0.3, ring)) * 0.5)
    return dict(h=h, R=R, G=np.clip(0.2 + 0.6 * hid, 0, 1), A=np.zeros(len(P)))


def build_eye(level=0, name='eye'):
    """Unit sphere, poles on the Y axis (hidden under the lids)."""
    ns, nr = (16, 12) if level == 0 else (10, 7)
    mb = MeshBuilder(name)
    lat = np.linspace(0, np.pi, nr + 1)
    lon = np.linspace(0, 2 * np.pi, ns + 1)
    LA, LO = np.meshgrid(lat, lon, indexing='ij')
    P = np.stack([np.sin(LA) * np.cos(LO), np.cos(LA), np.sin(LA) * np.sin(LO)], -1)
    UV = np.stack([LO / (2 * np.pi), 1.0 - LA / np.pi], -1)
    mb.add_grid(P, UV, region=0, ref=(0, 0, 0))
    return mb.finish()


# ================================================================ body
BODY_UV = (0.012, 0.275, 0.988, 0.988)
TAIL_UV = (0.012, 0.012, 0.30, 0.25)
CAP_UV = ((0.33, 0.012, 0.56, 0.25), (0.59, 0.012, 0.82, 0.25))
RIM_S = [0.0, 0.035, 0.08, 0.13, 0.20, 0.30, 0.38, 0.45, 0.5]
RIM_Y = [0.37, 0.34, 0.17, 0.035, -0.05, -0.06, -0.02, 0.03, 0.05]

# where the parts meet the body, shell unit space (+X side). These follow computeRig.
ATTACH = dict(front=(0.775, -0.20, 0.50), rear=(0.525, -0.25, -0.74), tail=(0.0, -0.23, -0.88), neck=(0.0, 0.02, 0.94))


class Body:
    """Skin band under the shell rim: collar, shoulder and hip sleeves, tail base. One mesh for every species."""
    name = 'body'

    def __init__(self):
        pts = np.mean([np.array(SPECIES[k]['outline']) for k in ('loggerhead', 'green', 'hawksbill', 'kemps')], axis=0)
        pts[0, 0] = pts[-1, 0] = 0.0
        mirror = pts[-2:0:-1] * np.array([-1.0, 1.0])
        self.curve = ClosedCurve(catmull_closed(np.concatenate([pts, mirror], axis=0), per_seg=60))
        s = np.linspace(0, 1, 4000, endpoint=False)
        c = self.curve.at(s)
        self._s = s
        self._ang = np.arctan2(c[:, 0], c[:, 1])
        self.s_front = self._s_of(ATTACH['front'])
        self.s_rear = self._s_of(ATTACH['rear'])

    def _s_of(self, p):
        a = np.arctan2(p[0], p[2])
        return float(self._s[np.argmin(np.abs(self._ang - a))])

    def y_rim(self, s):
        return pchip_periodic_half(RIM_S, RIM_Y, s)

    def _arc(self, s, s0):
        d = np.abs(np.mod(s - s0 + 0.5, 1.0) - 0.5)
        return d * self.curve.length

    def profile(self, s):
        """Rows of (rho, y) from the hidden top edge, over the bulge, to the hidden bottom edge."""
        yr = self.y_rim(s)
        y_hi = yr - 0.07
        y_lo = Y_PLASTRON + 0.055
        # sleeves: the band swells toward each limb root
        sh = np.where(s > 0.5, 1.0 - s, s)
        af = self._arc(sh, self.s_front)
        ar = self._arc(sh, self.s_rear)
        at = self._arc(sh, 0.5)
        an = self._arc(sh, 0.0)
        bulge = (0.085 * np.exp(-(af / 0.30) ** 2) + 0.060 * np.exp(-(ar / 0.26) ** 2)
                 + 0.035 * np.exp(-(at / 0.16) ** 2) + 0.060 * np.exp(-(an / 0.40) ** 2))
        rho_max = 0.865 + bulge
        ymid_f = ATTACH['front'][1]
        y_mid = lerp(0.5 * (y_hi + y_lo), ymid_f, np.exp(-(af / 0.3) ** 2))
        y_mid = lerp(y_mid, ATTACH['rear'][1], np.exp(-(ar / 0.25) ** 2))
        rows = [
            (0.66 + 0 * s, y_hi + 0.13),
            (0.76 + 0 * s, y_hi + 0.05),
            (0.80 + 0.4 * bulge, y_hi + 0.0),
            (lerp(0.80, rho_max, 0.72), lerp(y_hi, y_mid, 0.38)),
            (lerp(0.80, rho_max, 0.94), lerp(y_hi, y_mid, 0.72)),
            (rho_max, y_mid),
            (lerp(0.78, rho_max, 0.94), lerp(y_lo, y_mid, 0.70)),
            (lerp(0.78, rho_max, 0.72), lerp(y_lo, y_mid, 0.36)),
            (0.78 + 0.4 * bulge, y_lo + 0.005),
            (0.70 + 0 * s, y_lo - 0.012),
            (0.56 + 0 * s, y_lo - 0.012),
        ]
        return rows

    def build(self, level=0, name=None):
        na = 112 if level == 0 else 48
        mb = MeshBuilder(name or 'body')
        # cut the band at the hidden -X bridge
        # columns (and UV width) go where the skin shows: the front and rear openings, little along the bridge
        fs = np.linspace(0.0, 1.0, 4001)
        sf = np.mod(0.75 + fs, 1.0)
        shf = np.where(sf > 0.5, 1.0 - sf, sf)
        wgt = 0.32 + 1.9 * (1.0 - smoothstep(0.17, 0.22, shf)) + 1.3 * smoothstep(0.29, 0.34, shf)
        cw = np.concatenate([[0.0], np.cumsum(0.5 * (wgt[1:] + wgt[:-1]))])
        cw /= cw[-1]
        s = np.mod(0.75 + np.interp(np.arange(na + 1) / na, cw, fs), 1.0)
        s[-1] = s[0]
        C = self.curve.at(s)
        rows = self.profile(s)
        if level == 1:
            rows = [rows[i] for i in (0, 2, 4, 5, 6, 8, 10)]
        rows = [(r[0] + 0 * s, r[1] + 0 * s) for r in rows]
        G = np.stack([np.stack([r[0] * C[:, 0], r[1], r[0] * C[:, 1]], -1) for r in rows], axis=0)
        W = SHELL_SCALE
        seg = np.sqrt((((G[1:] - G[:-1]) * W) ** 2).sum(-1)).mean(1)
        cum = np.concatenate([[0], np.cumsum(seg)])
        u0, v0, u1, v1 = BODY_UV
        U = np.broadcast_to(u0 + (np.arange(na + 1) / na)[None, :] * (u1 - u0), G.shape[:2])
        V = np.broadcast_to((v1 - cum / cum[-1] * (v1 - v0))[:, None], G.shape[:2])
        bp = np.stack([np.broadcast_to(s[None, :], G.shape[:2]),
                       np.broadcast_to(np.linspace(0, 1, len(rows))[:, None], G.shape[:2])], -1)
        mb.add_grid(G, np.stack([U, V], -1), region=0, attrs={'bp': bp}, ref=(0, -0.1, 0))
        # hidden caps
        for ring, yoff, rect, ref in ((G[0], 0.04, CAP_UV[0], (0, -5, 0)), (G[-1], 0.0, CAP_UV[1], (0, 5, 0))):
            cen = np.array([0.0, ring[:, 1].mean() + yoff, 0.0])
            a0, b0, a1, b1 = rect
            uvr = np.stack([(a0 + a1) / 2 + ring[:, 0] * (a1 - a0) / 2.2, (b0 + b1) / 2 + ring[:, 2] * (b1 - b0) / 2.2], -1)
            Pc = np.concatenate([ring[:-1], cen[None]], 0)
            UVc = np.concatenate([uvr[:-1], np.array([[(a0 + a1) / 2, (b0 + b1) / 2]])], 0)
            m = len(ring) - 1
            tris = [(i, (i + 1) % m, m) for i in range(m)]
            bpc = np.concatenate([np.stack([s[:-1], np.full(m, -1.0)], -1), np.array([[0.0, -1.0]])], 0)
            mb.add_tris(Pc, UVc, tris, region=4, attrs={'bp': bpc}, ref=ref)
        return mb.finish()

    def pattern(self, ctx):
        P = ctx['P']
        Pw = P * SHELL_SCALE
        n = len(P)
        e, hid, f1 = worley(Pw, 0.019, seed=33)
        plate = 0.0010 * (1.0 - np.exp(-(e / 0.0040) ** 2))
        # folds wrap around each limb root and around the neck; loose creases elsewhere
        Pa = np.abs(P * np.array([1.0, 1, 1]))
        Pa[:, 0] = np.abs(P[:, 0])
        warp = (fbm(Pw, 9.0, 3, seed=7) - 0.5)
        h = plate.copy()
        seam = np.exp(-(e / 0.0028) ** 2) * 0.40
        tot = 0.0
        for key, freq, rad, amp in (('front', 30.0, 0.26, 0.0050), ('rear', 34.0, 0.20, 0.0042),
                                    ('tail', 40.0, 0.12, 0.0032), ('neck', 26.0, 0.36, 0.0055)):
            a = np.array(ATTACH[key]) * SHELL_SCALE
            if key == 'neck':
                # rings around the neck axis (which runs along z)
                dist = np.sqrt((Pw[:, 0] - a[0]) ** 2 + ((Pw[:, 1] - a[1]) * 1.25) ** 2)
                wgt = np.exp(-(np.sqrt(((Pw - a) ** 2).sum(-1)) / rad) ** 2)
            else:
                dv = Pw - a
                dv[:, 0] = np.abs(Pw[:, 0]) - a[0]
                dist = np.sqrt((dv ** 2).sum(-1))
                wgt = np.exp(-(dist / rad) ** 2)
            fold = np.abs(np.sin(np.pi * (dist * freq + warp * 1.6))) ** 0.6
            h += wgt * amp * (fold - 0.6)
            seam = np.maximum(seam, wgt * (1.0 - smoothstep(0.0, 0.3, fold)) * 0.85)
            tot = tot + wgt
        loose = np.clip(1.0 - tot, 0, 1)
        fold = np.abs(np.sin(np.pi * (Pw[:, 1] * 46.0 + warp * 2.4))) ** 0.6
        h += loose * 0.0030 * (fold - 0.6)
        seam = np.maximum(seam, loose * (1.0 - smoothstep(0.0, 0.3, fold)) * 0.7)
        vis = (ctx['region'] == 0).astype(np.float64)        # the caps are never seen: keep them flat
        return dict(h=h * vis, R=np.clip(seam, 0, 1) * vis, G=np.clip(0.2 + 0.6 * hid, 0, 1), A=np.zeros(n))
