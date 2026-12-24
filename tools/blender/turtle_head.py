# Heads: lofted skull + neck with a real jaw line and eyelid loops around the eye opening.
# Unit space: +Z forward, beak tip z = 1, skull back around z = -0.4, neck to z = -1.9.
import numpy as np

from turtle_mesh import MeshBuilder
from turtle_util import fbm, hash1, lerp, normalize, pchip, smoothstep, vnoise, voronoi, voronoi_edge

HEAD_UNIT = 0.16                                   # typical world size of one head unit (headR)
HEAD_SCALE = np.array([0.95, 0.88, 1.1]) * HEAD_UNIT

#        d(=1-z) top    bot    w      y0
PROFILE = {
    'normal': [
        (0.000, -0.21, -0.21, 0.000, -0.21),
        (0.012, -0.13, -0.245, 0.052, -0.19),
        (0.035, -0.05, -0.268, 0.092, -0.16),
        (0.070, 0.035, -0.29, 0.134, -0.12),
        (0.115, 0.115, -0.31, 0.180, -0.08),
        (0.170, 0.2, -0.335, 0.230, -0.03),
        (0.235, 0.295, -0.36, 0.290, 0.01),
        (0.340, 0.42, -0.4, 0.385, 0.05),
        (0.460, 0.54, -0.45, 0.498, 0.08),
        (0.580, 0.645, -0.5, 0.605, 0.10),
        (0.700, 0.73, -0.55, 0.710, 0.10),
        (0.850, 0.8, -0.6, 0.800, 0.08),
        (1.000, 0.84, -0.64, 0.860, 0.06),
        (1.150, 0.855, -0.66, 0.885, 0.03),
        (1.300, 0.845, -0.66, 0.880, 0.01),
        (1.450, 0.8, -0.64, 0.845, 0.00),
        (1.600, 0.71, -0.6, 0.770, -0.02),
        (1.800, 0.56, -0.54, 0.660, -0.03),
        (1.950, 0.45, -0.5, 0.600, -0.03),
        (2.100, 0.42, -0.48, 0.585, -0.03),
        (2.900, 0.4, -0.45, 0.555, -0.03),
    ],
    # hawksbill: narrow, long snout, upper beak hooking down over the lower jaw
    'hooked': [
        (0.000, -0.36, -0.36, 0.000, -0.36),
        (0.012, -0.25, -0.395, 0.040, -0.34),
        (0.035, -0.14, -0.40, 0.072, -0.30),
        (0.070, -0.03, -0.385, 0.108, -0.25),
        (0.115, 0.07, -0.37, 0.148, -0.19),
        (0.170, 0.165, -0.37, 0.19, -0.13),
        (0.235, 0.26, -0.385, 0.238, -0.07),
        (0.340, 0.39, -0.43, 0.315, -0.01),
        (0.460, 0.52, -0.49, 0.405, 0.04),
        (0.580, 0.635, -0.55, 0.50, 0.07),
        (0.700, 0.73, -0.61, 0.60, 0.09),
        (0.850, 0.81, -0.68, 0.71, 0.08),
        (1.000, 0.855, -0.74, 0.79, 0.06),
        (1.150, 0.87, -0.77, 0.83, 0.03),
        (1.300, 0.855, -0.77, 0.835, 0.01),
        (1.450, 0.81, -0.74, 0.80, 0.00),
        (1.600, 0.71, -0.68, 0.735, -0.02),
        (1.800, 0.56, -0.59, 0.645, -0.03),
        (1.950, 0.45, -0.53, 0.595, -0.03),
        (2.100, 0.42, -0.50, 0.58, -0.03),
        (2.900, 0.40, -0.46, 0.555, -0.03),
    ],
}
MOUTH = {   # d -> mouth line height (unit y)
    'normal': [(0.0, -0.21), (0.05, -0.192), (0.12, -0.18), (0.25, -0.178), (0.45, -0.19), (0.62, -0.205),
               (0.72, -0.20), (0.9, -0.19), (1.3, -0.19), (2.9, -0.12)],
    'hooked': [(0.0, -0.36), (0.05, -0.30), (0.12, -0.235), (0.22, -0.215), (0.40, -0.22), (0.62, -0.235),
               (0.78, -0.225), (0.95, -0.21), (1.3, -0.20), (2.9, -0.12)],
}
VAR = {
    # axis: where the eye looks (mostly sideways, a little forward and up)
    'normal': dict(corner=0.72, setback=0.05, eye_z=0.42, eye_phi=66.0, eye_r=0.30, protrude=0.055,
                   axis=(0.88, 0.10, 0.46)),
    'hooked': dict(corner=0.80, setback=0.14, eye_z=0.34, eye_phi=66.0, eye_r=0.28, protrude=0.055,
                   axis=(0.90, 0.10, 0.42)),
}
LEVELS = {
    0: dict(Jm=24, Jb=12, K=4, Kb=4, h=0.055, tip=[0, .012, .035, .07, .115, .17, .235, .30],
            neck=[-0.60, -0.70, -0.82, -0.96, -1.12, -1.30, -1.50, -1.70, -1.9]),
    1: dict(Jm=12, Jb=6, K=2, Kb=2, h=0.12, tip=[0, .02, .07, .15, .25],
            neck=[-0.68, -0.88, -1.14, -1.48, -1.9]),
}
A_H, A_VU, A_VD, A_P, A_TILT = np.radians(45.0), np.radians(29.0), np.radians(33.0), 1.8, np.radians(-9.0)


class Head:
    def __init__(self, variant='normal'):
        self.variant = variant
        self.name = 'head_' + variant
        pr = np.array(PROFILE[variant])
        self.pd, self.ptop, self.pbot, self.pw, self.py0 = pr.T
        self.md, self.my = np.array(MOUTH[variant]).T
        self.v = VAR[variant]
        self._eye_frame()

    # ---------------- base surface
    def sec(self, d):
        d = np.asarray(d, dtype=np.float64)
        top = pchip(self.pd, self.ptop, d)
        bot = pchip(self.pd, self.pbot, d)
        w = pchip(self.pd, self.pw, d)
        y0 = pchip(self.pd, self.py0, d)
        nt = 2.15 + 0.55 * smoothstep(0.15, 0.6, d) * (1 - smoothstep(1.35, 1.75, d))
        nb = 1.72 + 0.38 * smoothstep(0.75, 1.5, d)          # a narrower, more V shaped lower jaw up front
        return top, bot, w, y0, nt, nb

    def base(self, d, phi):
        """phi in [0, pi] from the top; returns the +X side point."""
        top, bot, w, y0, nt, nb = self.sec(d)
        s = np.clip(np.sin(phi), 0, 1)
        c = np.cos(phi)
        up = c >= 0
        n = np.where(up, nt, nb)
        x = w * s ** (2.0 / n)
        y = np.where(up, y0 + (top - y0) * np.abs(c) ** (2.0 / nt), y0 - (y0 - bot) * np.abs(c) ** (2.0 / nb))
        return np.stack([x, y, 1.0 - d + 0 * x], axis=-1)

    def phi_mouth(self, d):
        top, bot, w, y0, nt, nb = self.sec(d)
        ym = pchip(self.md, self.my, d)
        r = np.clip((y0 - ym) / np.maximum(y0 - bot, 1e-6), 0.0, 1.0)
        return np.arccos(-(r ** (nb / 2.0)))

    def phi_of(self, d, mm):
        """mm: 0 top .. 1 mouth line .. 2 bottom centre."""
        pm = self.phi_mouth(d)
        return np.where(mm <= 1.0, mm * pm, pm + (mm - 1.0) * (np.pi - pm))

    def top_point(self, x, z):
        """Surface point above (x, z) on the +X side (x >= 0)."""
        d = 1.0 - np.asarray(z, dtype=np.float64)
        top, bot, w, y0, nt, nb = self.sec(d)
        s = np.clip(np.abs(x) / np.maximum(w, 1e-6), 0, 0.999) ** (nt / 2.0)
        return self.base(d, np.arcsin(s))

    def side_point(self, z, y):
        d = 1.0 - np.asarray(z, dtype=np.float64)
        top, bot, w, y0, nt, nb = self.sec(d)
        up = y >= y0
        c = np.where(up, np.clip((y - y0) / np.maximum(top - y0, 1e-6), 0, 1) ** (nt / 2.0),
                     -(np.clip((y0 - y) / np.maximum(y0 - bot, 1e-6), 0, 1) ** (nb / 2.0)))
        return self.base(d, np.arccos(c))

    def _eye_frame(self):
        v = self.v
        d = 1.0 - v['eye_z']
        ph = np.radians(v['eye_phi'])
        p = self.base(np.array(d), np.array(ph))
        ax = normalize(np.array(v['axis'], dtype=np.float64))
        self.eye_r = v['eye_r']
        self.eye_c = p - ax * (self.eye_r - v['protrude'])
        zf = np.array([0.0, 0.0, 1.0])
        f = normalize(zf - ax * (zf @ ax))
        u = np.cross(f, ax)
        self.eye_e, self.eye_f, self.eye_u = ax, f, u

    def lid_alpha(self, psi):
        psi = psi - A_TILT
        av = np.where(np.sin(psi) >= 0, A_VU, A_VD)
        return (np.abs(np.cos(psi) / A_H) ** A_P + np.abs(np.sin(psi) / av) ** A_P) ** (-1.0 / A_P)

    def lid_dir(self, psi, alpha):
        e, f, u = self.eye_e, self.eye_f, self.eye_u
        return (e * np.cos(alpha)[..., None]
                + (f * np.cos(psi)[..., None] + u * np.sin(psi)[..., None]) * np.sin(alpha)[..., None])

    # ---------------- game mesh
    def build(self, level=0, name=None):
        L = LEVELS[level]
        v = self.v
        Jm, Jb, K, Kb, h = L['Jm'], L['Jb'], L['K'], L['Kb'], L['h']
        half = Jm + Jb
        NJ = 2 * half
        ze = v['eye_z']
        zs = [1.0 - t for t in L['tip']]
        z = ze + h * int(np.floor((zs[-1] - 0.5 * h - ze) / h))
        while z > -0.53:
            zs.append(z)
            z -= h
        zs += L['neck']
        zs = np.array(zs)
        d = 1.0 - zs
        NI = len(zs)
        ie = int(np.argmin(np.abs(zs - ze)))
        me = int(round(np.radians(v['eye_phi']) / float(self.phi_mouth(np.array(1 - ze))) * Jm))
        # half index m (0 top .. half bottom) for every column; columns run bottom(-x) .. top .. bottom(+x)
        col = np.arange(NJ + 1)
        m = np.abs(col - half)
        side = np.where(col >= half, 1.0, -1.0)
        fade_m = 1.0 - smoothstep(v['corner'] - 0.10, v['corner'] + 0.06, d)       # mouth exists in front of the corner
        mm = np.zeros((NI, NJ + 1))
        for i in range(NI):
            lower = (m - Jm) / float(Jb)
            first = lerp(1.0 / Jb, 0.16 / Jb, fade_m[i])        # the vertex just under the lip hugs it
            low = np.where(m <= Jm, 0.0, first + (lower - 1.0 / Jb) * (1 - first) / (1 - 1.0 / Jb))
            mm[i] = np.where(m <= Jm, m / float(Jm), 1.0 + low)
        D = np.broadcast_to(d[:, None], mm.shape)
        P = self.base(D, self.phi_of(D, mm))
        top, bot, w, y0, nt, nb = self.sec(D)
        cen = np.stack([np.zeros_like(D), y0, 1.0 - D], -1)
        # jaw: the upper beak's cutting edge overhangs an inset lower jaw
        fm = np.broadcast_to(fade_m[:, None], mm.shape)
        below = np.broadcast_to((m > Jm)[None, :], mm.shape)
        k_below = np.broadcast_to(np.maximum(m - Jm - 1, 0)[None, :], mm.shape)
        inset = np.where(below, 0.032 * fm * np.exp(-k_below / 3.0), 0.0)
        lip = np.broadcast_to((m == Jm)[None, :], mm.shape)
        inset = inset - np.where(lip, 0.010 * fm, 0.0)
        rad = P - cen
        rl = np.maximum(np.sqrt((rad ** 2).sum(-1, keepdims=True)), 1e-6)
        P = cen + rad * np.maximum(1.0 - inset[..., None] / rl, 0.0)
        setb = v['setback'] * (1.0 - smoothstep(0.0, 0.32, D)) * smoothstep(0.0, 0.02, D)
        P[..., 2] -= np.where(below, setb, 0.0)
        P[..., 1] -= np.where(lip, 0.008 * fm, 0.0)
        # eyelids: concentric loops around the opening on a sphere just outside the eyeball
        r_lid = self.eye_r * 1.05
        r_in = self.eye_r * 0.84
        r_cup = self.eye_r * 0.78
        ii = np.arange(NI)[:, None]
        a = -(ii - ie) + 0 * m[None, :]
        b = -(m[None, :] - me) + 0 * ii
        kk = np.maximum(np.abs(a), np.abs(b)).astype(np.float64)
        wide = np.abs(a) > np.abs(b)
        with np.errstate(divide='ignore', invalid='ignore'):
            th = np.where(wide, (np.pi / 4) * (b / np.where(a == 0, 1, a)),
                          (np.pi / 2) - (np.pi / 4) * (a / np.where(b == 0, 1, b)))
        rr = np.where(wide, a, b)
        psi = np.where(rr < 0, th + np.pi, th)
        al0 = self.lid_alpha(psi)
        zone = kk <= (K + Kb)
        c = self.eye_c
        Q = np.zeros_like(P)
        edge = kk == K
        inn = kk == K - 1
        cup = kk < K - 1
        out = (kk > K) & zone
        Q[edge] = c + r_lid * self.lid_dir(psi[edge], al0[edge])
        Q[inn] = c + r_in * self.lid_dir(psi[inn], 0.95 * al0[inn])
        Q[cup] = c + r_cup * self.lid_dir(psi[cup], 0.95 * al0[cup] * kk[cup] / max(K - 1, 1))
        step = 0.62 / max(K, 1)
        al_out = al0[out] + (kk[out] - K) * step
        Q[out] = c + r_lid * self.lid_dir(psi[out], np.minimum(al_out, np.radians(140)))
        wgt = np.where(out, smoothstep(0.0, 1.0, (kk - K) / float(Kb)), np.where(zone, 0.0, 1.0))
        # brow: the upper lid carries a heavier fold
        Pe = Q * (1 - wgt[..., None]) + P * wgt[..., None]
        P = np.where(zone[..., None], Pe, P)
        # the orbit: wherever the eyeball would break the surface, the skin bulges over it
        dv = P - c
        dl = np.sqrt((dv ** 2).sum(-1))
        push = (kk >= K) & (dl < self.eye_r * 1.035)
        P = np.where(push[..., None], c + dv / np.maximum(dl, 1e-6)[..., None] * self.eye_r * 1.035, P)
        P[..., 0] *= side[None, :]
        # close the ends: the tip is a pole already (w = 0); add a centre row for the neck end
        endc = np.zeros((1, NJ + 1, 3))
        endc[0, :, 1] = float(y0[-1, 0])
        endc[0, :, 2] = zs[-1] - 0.02
        Pall = np.concatenate([P, endc], axis=0)
        # UVs: cylinder cut along the throat. More room for the skull than for the neck
        seg = np.sqrt(((P[1:, half] - P[:-1, half]) ** 2).sum(-1))
        wgt_v = np.where(zs[1:] < -0.55, 0.55, 1.0)
        cum = np.concatenate([[0.0], np.cumsum(seg * wgt_v)])
        vrow = 0.988 - 0.966 * cum / cum[-1]
        vrow = np.concatenate([vrow, [0.008]])
        U = np.broadcast_to(0.012 + 0.976 * col[None, :] / NJ, Pall.shape[:2])
        V = np.broadcast_to(vrow[:, None], Pall.shape[:2])
        hp = np.stack([np.concatenate([D, D[-1:]], 0), np.concatenate([mm, mm[-1:]], 0),
                       np.concatenate([kk, kk[-1:] + 99], 0)], -1)
        mb = MeshBuilder(name or self.name)
        mb.add_grid(Pall, np.stack([U, V], -1), region=0, attrs={'hp': hp}, ref=(0, 0, -0.3))
        return mb.finish()

    # ---------------- patterns
    def seeds(self):
        """Explicit head scale layout: named plates (power-diagram seeds), then small filler scales."""
        T, S = self.top_point, self.side_point
        hook = self.variant == 'hooked'
        zs = 0.92 if hook else 1.0      # the hawksbill's plates sit a little further back on a longer snout
        named = [
            # dorsal midline
            ('frontal', T(0.0, 0.33 * zs), 0.17), ('frontoparietal', T(0.0, 0.03), 0.20),
            ('interparietal', T(0.0, -0.30), 0.16),
            # dorsal pairs: two pairs of prefrontals (loggerhead, hawksbill)
            ('prefrontal_1', T(0.105, 0.73 * zs), 0.115), ('prefrontal_2', T(0.15, 0.545 * zs), 0.14),
            ('supraocular', T(0.42, 0.30), 0.17), ('parietal', T(0.27, -0.14), 0.20),
            ('temporal_1', T(0.56, 0.02), 0.15), ('temporal_2', T(0.60, -0.26), 0.17),
            ('occipital', T(0.32, -0.46), 0.16),
            # sides: three postoculars, then the big cheek (tympanic) plates
            ('postocular_1', S(0.085, 0.42), 0.115), ('postocular_2', S(0.05, 0.21), 0.12),
            ('postocular_3', S(0.085, 0.0), 0.115),
            ('tympanic_1', S(-0.17, 0.33), 0.15), ('tympanic_2', S(-0.20, 0.07), 0.16),
            ('tympanic_3', S(-0.45, 0.22), 0.16), ('tympanic_4', S(-0.44, -0.08), 0.15),
            ('subocular_1', S(0.30, -0.075), 0.075), ('subocular_2', S(0.45, -0.085), 0.07),
            ('loreal', S(0.70, 0.13), 0.085),
            # lower jaw behind the horn
            ('mandibular_1', S(0.22, -0.43), 0.12), ('mandibular_2', S(0.0, -0.42), 0.13),
            ('mandibular_3', S(-0.24, -0.40), 0.13), ('mandibular_4', S(0.08, -0.62), 0.12),
        ]
        pts, rad, names = [], [], []
        for nm, p, r in named:
            p = np.asarray(p, dtype=np.float64).reshape(3)
            if abs(p[0]) < 1e-6:
                pts.append(p); rad.append(r); names.append(nm)
            else:
                pts.append(p); rad.append(r); names.append(nm + '_L')
                pts.append(p * np.array([-1, 1, 1])); rad.append(r); names.append(nm + '_R')
        pts = np.array(pts)
        rad = np.array(rad)
        # filler: jittered rows over the whole surface, dropped where a named plate already rules
        fill = []
        frad = []
        dd = 0.03
        row = 0
        while dd < 2.92:
            sp = 0.075 if dd < 1.5 else 0.062
            top, bot, w, y0, nt, nb = self.sec(np.array(dd))
            per = 2.0 * (float(w) + 0.5 * float(top - bot))      # half perimeter (approx)
            n = max(3, int(per / sp))
            for k in range(n):
                t = (k + 0.5 * (row % 2) + 0.3 * (float(hash1(np.array(row * 131 + k), 5)) - 0.5)) / n
                dj = dd + sp * 0.3 * (float(hash1(np.array(row * 977 + k), 6)) - 0.5)
                p = self.base(np.array(max(dj, 0.01)), np.array(np.clip(t, 0.0, 1.0) * np.pi))
                fill.append(p)
                frad.append(sp * 0.5)
            dd += sp * 0.9
            row += 1
        fill = np.array(fill)
        frad = np.array(frad)
        keep = np.ones(len(fill), bool)
        for p, r in zip(pts, rad):
            if p[0] >= -1e-6:
                keep &= np.sqrt(((fill - p) ** 2).sum(-1)) > r + 0.7 * frad
        fill, frad = fill[keep], frad[keep]
        mir = fill[fill[:, 0] > 0.03] * np.array([-1, 1, 1])
        mrad = frad[fill[:, 0] > 0.03]
        allp = np.concatenate([pts, fill, mir], axis=0)
        allr = np.concatenate([rad, frad, mrad], axis=0)
        return allp, allr, len(pts)

    def beak_mask(self, d, mm):
        v = self.v
        cor = v['corner']
        # upper horn: the whole snout tip, narrowing to a band along the jaw toward the mouth corner
        up_edge = lerp(-0.2, 0.86, smoothstep(0.07, cor * 0.85, d) ** 0.6)
        upper = smoothstep(up_edge - 0.05, up_edge + 0.05, mm) * (mm <= 1.0)
        lo_edge = lerp(2.0, 1.30, smoothstep(0.12, cor * 0.9, d))
        lower = (1.0 - smoothstep(lo_edge - 0.08, lo_edge + 0.08, mm)) * (mm > 1.0)
        return (upper + lower) * (1.0 - smoothstep(cor - 0.10, cor + 0.03, d))

    def pattern(self, ctx):
        P = ctx['P']
        hp = ctx['attrs']['hp']
        d, mm, kk = hp[:, 0], hp[:, 1], hp[:, 2]
        n = len(P)
        U = HEAD_UNIT
        seeds, rad, n_named = self.seeds()
        w2 = rad ** 2
        id1, s1, id2, s2 = voronoi(P, seeds, rad * 2.6 + 0.05, weight=w2)
        e = voronoi_edge(seeds, id1, s1, id2, s2)
        e = np.maximum(e + (fbm(P, 9.0, 3, seed=2) - 0.5) * 0.012, 0.0)
        r1 = rad[np.maximum(id1, 0)]
        beak = self.beak_mask(d, mm)
        # eye: lids and their folds replace the scales near the opening
        c = self.eye_c * np.array([1, 1, 1])
        Pm = P * np.array([1.0, 1.0, 1.0])
        Pm[:, 0] = np.abs(Pm[:, 0])
        dv = Pm - c
        dl = np.sqrt((dv ** 2).sum(-1))
        dn = dv / np.maximum(dl[:, None], 1e-6)
        ca = np.clip(dn @ self.eye_e, -1, 1)
        alpha = np.arccos(ca)
        psi = np.arctan2(dn @ self.eye_u, dn @ self.eye_f)
        a0 = self.lid_alpha(psi)
        near = dl < self.eye_r * 2.2
        lid = (1.0 - smoothstep(a0 + 0.30, a0 + 0.62, alpha)) * near
        skin = np.clip(1.0 - beak, 0, 1) * (1.0 - lid)
        # plates: flat tops, rounded shoulders, grooves between
        # (low plates with soft shoulders: the seams are shallow folds between them, not engraved lines)
        hpl = np.minimum(0.0080, 0.09 * r1)
        t = np.clip(e / np.maximum(0.32 * r1, 1e-4), 0, 1)
        plate = hpl * (1.0 - (1.0 - t) ** 2.0)
        groove = -0.32 * hpl * np.exp(-(e / 0.010) ** 2)
        h = (plate + groove) * skin + (fbm(P, 15.0, 2, seed=18) - 0.5) * 0.0040
        seam = (0.72 * np.exp(-(e / 0.011) ** 2) + 0.28 * np.exp(-e / 0.028)) * skin
        # neck: transverse folds of loose skin, deeper under the throat
        z = P[:, 2]
        neck = smoothstep(-0.42, -0.72, z)
        warp = (fbm(P, 2.2, 3, seed=7) - 0.5) * 1.6 + (vnoise(P, 6.0, seed=8) - 0.5) * 0.25
        s_f = z * 6.4 + warp
        fold = np.abs(np.sin(np.pi * s_f)) ** 0.62
        fold2 = np.abs(np.sin(np.pi * (z * 15.0 + warp * 2.3 + 2.0 * (fbm(P, 4.0, 2, seed=12) - 0.5)))) ** 0.7
        under = smoothstep(0.1, -0.35, P[:, 1])
        h += neck * (0.040 * (fold - 0.6) + 0.012 * (fold2 - 0.6)) * (0.75 + 0.45 * under)
        seam = np.maximum(seam, neck * (1.0 - smoothstep(0.0, 0.32, fold)) * 0.8)
        # loose skin between skull and neck, and a few throat creases
        throat = smoothstep(-0.25, -0.55, P[:, 1]) * (1.0 - neck) * smoothstep(0.55, 0.2, z)
        tf = np.abs(np.sin(np.pi * (z * 7.5 + warp * 1.2))) ** 0.7
        h += throat * 0.012 * (tf - 0.6)
        # eyelids: rolled edge and concentric folds
        da = alpha - a0
        lidfold = np.cos(2 * np.pi * da / 0.30 + 2.2 * (fbm(P, 5.0, 3, seed=14) - 0.5))
        fold_amp = (0.55 + 0.45 * np.sin(psi)) * smoothstep(0.05, 0.16, da) * (1.0 - smoothstep(0.30, 0.55, da))
        h += lid * (0.0075 * lidfold * fold_amp + 0.010 * np.exp(-(da / 0.06) ** 2))
        seam = np.maximum(seam, lid * smoothstep(0.5, 0.98, -lidfold) * fold_amp * 0.45)
        seam = np.maximum(seam, near * np.exp(-((da - 0.035) / 0.035) ** 2) * 0.8)     # the pale lid margin
        # beak: smooth horn with fine growth lines; jaw line groove; nostrils
        arc = 0.42
        dm = np.abs(mm - 1.0) * arc
        v = self.v
        mfade = 1.0 - smoothstep(v['corner'] - 0.04, v['corner'] + 0.08, d)
        jaw = np.exp(-(dm / 0.018) ** 2) * mfade
        h += -0.020 * jaw
        seam = np.maximum(seam, jaw)
        nz = 0.905 if self.variant == 'normal' else 0.86
        npt = self.top_point(np.array(0.072), np.array(nz))
        dno = np.sqrt((np.abs(P[:, 0]) - npt[0]) ** 2 + (P[:, 1] - npt[1]) ** 2 + (P[:, 2] - npt[2]) ** 2)
        nost = np.exp(-(dno / 0.019) ** 2)
        h += -0.022 * nost
        # fine skin grain everywhere
        shade = hash1(id1.astype(np.int64) + 3, seed=101)
        G = np.clip(0.15 + 0.7 * shade, 0, 1) * skin + 0.5 * (1 - skin)
        G = np.clip(G - 0.25 * neck * (1.0 - fold) * 0.6, 0, 1)
        return dict(h=h * U, R=np.clip(seam, 0, 1), G=G, A=np.clip(beak, 0, 1))
