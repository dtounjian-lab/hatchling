# Shells: outlines, explicit scute layouts (polygons per species), the dome, game meshes whose edges follow the
# seams, and the relief and mask patterns (one height function feeds both the mesh and the normal map).
# Unit space: half-width 1 on X, half-length 1 on Z (head end +Z), carapace top y ~0.95, plastron y -0.35.
import numpy as np

from turtle_mesh import MeshBuilder
from turtle_util import (ClosedCurve, catmull_closed, fbm, gauss, hash1, lerp, normalize, pchip,
                         pchip_periodic_half, poly_gauge, poly_sdf, smoothstep, vnoise, voronoi, voronoi_edge)

# typical game scale of the shell (unit space -> turtle 1 unit long); used as the bake metric
SHELL_SCALE = np.array([0.4, 0.19, 0.5])
WX, WZ = SHELL_SCALE[0], SHELL_SCALE[2]

# UV rectangles
UV_CARA = (0.014, 0.014, 0.650, 0.986)
UV_PLAS = (0.672, 0.520, 0.988, 0.988)
UV_RIM_R = (0.672, 0.014, 0.816, 0.500)
UV_RIM_L = (0.844, 0.014, 0.988, 0.500)
UV_LB_BOTTOM = (0.672, 0.014, 0.988, 0.986)
RIM_ACROSS = [0.0, 0.2, 0.6, 1.0]     # across-strip coordinate of rings R0..R3
RING_ATTR = [1.0, 1.2, 1.6, 2.0]      # 'ring' attribute (uv1.x) of rings R0..R3; plastron 2..3

SPECIES = {
    'loggerhead': dict(
        # heart shaped, widest in front of the middle, tapering to a slightly pointed rear
        outline=[(0, 0.962), (0.30, 1.0), (0.63, 0.87), (0.89, 0.57), (1.0, 0.20), (0.955, -0.17),
                 (0.79, -0.53), (0.52, -0.81), (0.23, -0.955), (0, -1.0)],
        K=12, nuchal=0.024, f1=0.016, f5=0.040, rho_m=0.83,
        zv=[0.50, 0.17, -0.17, -0.50], wv=[0.19, 0.205, 0.19, 0.15],
        apex={1: (0.245, 0.61), 2: (0.295, 0.36), 3: (0.285, 0.03), 4: (0.24, -0.31)},
        costal_seams=[(1, 0.53), (2, 0.25), (3, -0.07), (4, -0.42)],   # (vertebral with the apex, z where it meets the marginals)
        serr=0.022, serr_from=0.30, keel_v=1.0, keel_c=0.85, imbricate=0.0,
        # dome: k is how steeply the flank meets the rim, front and rear how long the back stays high that way
        dome=dict(k=0.935, front=1.5, rear=0.32), ridge=0.7, rings=7, streak=0.14,
    ),
    'green': dict(
        # smooth broad oval
        outline=[(0, 0.985), (0.33, 0.985), (0.66, 0.83), (0.90, 0.53), (1.0, 0.12), (0.965, -0.28),
                 (0.81, -0.61), (0.54, -0.85), (0.25, -0.965), (0, -1.0)],
        K=11, nuchal=0.016, f1=0.036, f5=0.045, rho_m=0.84,
        zv=[0.47, 0.14, -0.20, -0.52], wv=[0.215, 0.225, 0.21, 0.16],
        apex={2: (0.315, 0.32), 3: (0.315, -0.02), 4: (0.27, -0.36)},
        costal_seams=[(2, 0.24), (3, -0.10), (4, -0.44)],
        serr=0.0, serr_from=0.5, keel_v=0.0, keel_c=0.0, imbricate=0.0,
        dome=dict(k=0.915, front=1.3, rear=0.25), ridge=0.0, rings=8, streak=0.30,
    ),
    'hawksbill': dict(
        # narrower shield, strongly serrated rear, thick overlapping scutes, central keel
        outline=[(0, 0.985), (0.29, 0.985), (0.60, 0.85), (0.86, 0.57), (0.985, 0.18), (0.93, -0.22),
                 (0.73, -0.58), (0.44, -0.84), (0.17, -0.97), (0, -1.0)],
        K=11, nuchal=0.015, f1=0.032, f5=0.040, rho_m=0.83,
        zv=[0.47, 0.14, -0.19, -0.51], wv=[0.20, 0.215, 0.20, 0.15],
        apex={2: (0.30, 0.33), 3: (0.30, -0.01), 4: (0.255, -0.35)},
        costal_seams=[(2, 0.24), (3, -0.10), (4, -0.43)],
        serr=0.085, serr_from=0.22, keel_v=0.8, keel_c=0.0, imbricate=1.0,
        dome=dict(k=0.93, front=1.4, rear=0.30), ridge=1.0, rings=7, streak=0.38,
    ),
    'kemps': dict(
        # nearly circular
        outline=[(0, 0.975), (0.37, 0.955), (0.72, 0.74), (0.95, 0.38), (1.0, -0.02), (0.925, -0.40),
                 (0.71, -0.72), (0.42, -0.905), (0.19, -0.975), (0, -1.0)],
        K=12, nuchal=0.022, f1=0.014, f5=0.040, rho_m=0.82,
        zv=[0.49, 0.17, -0.16, -0.49], wv=[0.185, 0.20, 0.185, 0.15],
        apex={1: (0.25, 0.60), 2: (0.30, 0.35), 3: (0.29, 0.03), 4: (0.245, -0.30)},
        costal_seams=[(1, 0.52), (2, 0.25), (3, -0.06), (4, -0.40)],
        serr=0.014, serr_from=0.30, keel_v=0.9, keel_c=0.6, imbricate=0.0,
        dome=dict(k=0.94, front=1.2, rear=0.35), ridge=0.8, rings=6, streak=0.10,
    ),
}

Y_TOP = 0.95
Y_PLASTRON = -0.35
C0 = np.array([0.0, 0.0])
RIM_S = [0.0, 0.035, 0.08, 0.13, 0.20, 0.30, 0.38, 0.45, 0.5]
RIM_Y = [0.37, 0.34, 0.17, 0.035, -0.05, -0.06, -0.02, 0.03, 0.05]
PL_S = [0.0, 0.06, 0.11, 0.155, 0.20, 0.30, 0.345, 0.40, 0.46, 0.5]
PL_F = [0.74, 0.76, 0.72, 0.75, 0.905, 0.905, 0.73, 0.64, 0.60, 0.66]

# Carapace vertices per level (world units, turtle 1 long): spacing along the seams, the distances of the
# rows that follow each seam inside a scute (they carry the rounded scute edge), their spacing, the fill
# spacing in the middle of a scute and the spacing along the keel lines.
MESH = {
    0: dict(seam=0.0110, rings=(0.0080, 0.022), ring_sp=(0.0120, 0.0160), fill=0.023, keel=0.011),
    1: dict(seam=0.026, rings=(0.017,), ring_sp=(0.046,), fill=0.055, keel=0.028),
}


def open_ness(s):
    """1 in the front and rear limb openings, 0 along the bridge."""
    s = np.mod(s, 1.0)
    s = np.where(s > 0.5, 1.0 - s, s)
    return 1.0 - smoothstep(0.155, 0.20, s) * (1.0 - smoothstep(0.30, 0.345, s))


class PointSet:
    """Points kept at least a given distance apart (a hash grid; a few thousand points)."""

    def __init__(self, cell):
        self.cell = cell
        self.pts = []
        self.grid = {}

    def near(self, p, tol):
        r = int(np.ceil(tol / self.cell))
        cx, cy = int(np.floor(p[0] / self.cell)), int(np.floor(p[1] / self.cell))
        t2 = tol * tol
        for ix in range(cx - r, cx + r + 1):
            for iy in range(cy - r, cy + r + 1):
                for k in self.grid.get((ix, iy), ()):
                    q = self.pts[k]
                    if (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 < t2:
                        return True
        return False

    def add(self, p, tol=0.0):
        if tol > 0 and self.near(p, tol):
            return False
        self.grid.setdefault((int(np.floor(p[0] / self.cell)), int(np.floor(p[1] / self.cell))), []).append(len(self.pts))
        self.pts.append((float(p[0]), float(p[1])))
        return True


def _resample(poly, sp):
    """Points along an open polyline at about sp apart (both ends kept)."""
    poly = np.asarray(poly, dtype=np.float64)
    seg = np.sqrt(((poly[1:] - poly[:-1]) ** 2).sum(-1))
    cum = np.concatenate([[0.0], np.cumsum(seg)])
    n = max(1, int(round(cum[-1] / sp)))
    t = np.linspace(0.0, cum[-1], n + 1)
    return np.stack([np.interp(t, cum, poly[:, 0]), np.interp(t, cum, poly[:, 1])], -1)


def _chains(poly, seam, corner_deg=22.0):
    """Split a closed polygon into its corners and the runs of seam edges between them."""
    poly = np.asarray(poly, dtype=np.float64)
    K = len(poly)
    seam = [True] * K if seam is None else list(seam)
    e = np.roll(poly, -1, axis=0) - poly
    ang = np.arctan2(e[:, 1], e[:, 0])
    turn = np.abs(np.mod(ang - np.roll(ang, 1) + np.pi, 2 * np.pi) - np.pi)
    corner = (turn > np.radians(corner_deg)) | (np.array(seam) != np.roll(np.array(seam), 1))
    idx = np.flatnonzero(corner)
    if not len(idx):
        idx = np.array([0])
    out = []
    for a, b in zip(idx, np.roll(idx, -1)):
        n = (b - a) % K or K
        run = [(a + j) % K for j in range(n + 1)]
        if all(seam[k] for k in run[:-1]):
            out.append(poly[run])
    return poly[idx], out


class Shell:
    def __init__(self, name):
        self.name = name
        p = SPECIES[name]
        self.p = p
        pts = np.array(p['outline'], dtype=np.float64)
        mirror = pts[-2:0:-1] * np.array([-1.0, 1.0])
        self.curve = ClosedCurve(catmull_closed(np.concatenate([pts, mirror], axis=0), per_seg=60))
        K = p['K']
        n0 = p['nuchal']
        # marginal seams on the +X half: slightly longer scutes toward the rear
        k = np.arange(K + 1) / K
        self.seams = n0 + (0.5 - n0) * (0.92 * k + 0.08 * k * k)
        self._layout = None
        self._radial_tables()

    # ---------------- outline
    def serration(self, s):
        p = self.p
        s = np.mod(np.asarray(s, dtype=np.float64), 1.0)
        sh = np.where(s > 0.5, 1.0 - s, s)
        if p['serr'] <= 0:
            return np.zeros_like(sh)
        sm = self.seams
        k = np.clip(np.searchsorted(sm, sh, side='left') - 1, 0, len(sm) - 2)
        f = np.clip((sh - sm[k]) / (sm[k + 1] - sm[k]), 0, 1)
        f = np.where(sh < sm[0], 0.0, f)
        amp = p['serr'] * smoothstep(p['serr_from'], p['serr_from'] + 0.09, sm[k + 1])
        amp = amp * (1.0 - 0.75 * smoothstep(0.49, 0.5, sh))
        return amp * f ** 1.6

    def normal_out(self, s):
        t = self.curve.tangent(s)
        return np.stack([-t[..., 1], t[..., 0]], axis=-1)

    def outline(self, s, serr=True):
        c = self.curve.at(s)
        if serr and self.p['serr'] > 0:
            c = c + self.normal_out(s) * self.serration(s)[..., None]
        return c

    def y_rim(self, s):
        return pchip_periodic_half(RIM_S, RIM_Y, s)

    # ---------------- the dome
    def _radial_tables(self):
        """Angle around the middle -> outline fraction and rim distance (with and without the saw teeth)."""
        s = np.linspace(0.0, 1.0, 7200, endpoint=False)
        s = np.unique(np.concatenate([s, self.seams, 1.0 - self.seams, np.mod(self.seams + 1e-6, 1.0),
                                      np.mod(1.0 - self.seams + 1e-6, 1.0)]))
        s = s[(s >= 0) & (s < 1.0)]
        tabs = []
        for serr in (True, False):
            c = self.outline(s, serr=serr)
            a = np.mod(np.arctan2(c[:, 0], c[:, 1]), 2 * np.pi)
            a[0] = 0.0
            a = np.maximum.accumulate(a)
            r = np.hypot(c[:, 0], c[:, 1])
            tabs.append((np.concatenate([a, [2 * np.pi]]), np.concatenate([r, r[:1]])))
        self._ang, self._rs = tabs[0]
        self._ang0, self._r0 = tabs[1]
        self._stab = np.concatenate([s, [1.0]])

    def radial(self, x, z):
        """(x, z) -> rho (0 in the middle, 1 on the rim) and the outline fraction s the ray points at."""
        x = np.asarray(x, dtype=np.float64)
        z = np.asarray(z, dtype=np.float64)
        a = np.mod(np.arctan2(x, z), 2 * np.pi)
        r = np.hypot(x, z)
        s = np.interp(a, self._ang, self._stab)
        r1 = np.interp(a, self._ang, self._rs)
        r0 = np.interp(a, self._ang0, self._r0)
        # the saw teeth of the margin shape only the outer part of the back
        R = lerp(r0, r1, smoothstep(0.80, 1.0, r / r0))
        return r / R, s

    def dome_y(self, x, z):
        d = self.p['dome']
        rho, s = self.radial(x, z)
        yr = self.y_rim(s)
        dz = z / np.maximum(np.hypot(x, z), 1e-9)
        # the back stays high toward the neck and falls away slowly toward the tail
        e = 1.0 + d['front'] * np.maximum(dz, 0.0) ** 2 + d['rear'] * np.maximum(-dz, 0.0) ** 2
        rr = np.clip(rho, 0.0, 1.04) ** e
        k = d['k']
        prof = 1.0 - (1.0 - np.sqrt(np.maximum(1.0 - (k * rr) ** 2, 1e-6))) / (1.0 - np.sqrt(1.0 - k * k))
        return yr + (Y_TOP - yr) * prof

    def dome_frame(self, q, eps=2e-3):
        """Base surface point (unit space) and its unit normal in scaled space, for points q (n,2) = (x, z)."""
        x, z = q[:, 0], q[:, 1]
        y = self.dome_y(x, z)
        dx = (self.dome_y(x + eps, z) - self.dome_y(x - eps, z)) / (2 * eps)
        dz = (self.dome_y(x, z + eps) - self.dome_y(x, z - eps)) / (2 * eps)
        n = np.stack([-dx / SHELL_SCALE[0] * SHELL_SCALE[1], np.ones_like(dx), -dz / SHELL_SCALE[2] * SHELL_SCALE[1]], -1)
        return np.stack([x, y, z], -1), normalize(n)

    def plastron_xz(self, s, k=1.0):
        f = pchip_periodic_half(PL_S, PL_F, s) * k
        return C0 + f[..., None] * (self.outline(s, serr=False) - C0)

    # ---------------- vertex / seam alignment
    def warp(self, n):
        """tau (index fraction around a ring) -> outline fraction s, with marginal seams on boundary vertices."""
        K = self.p['K']
        half = 4 * n
        h0 = max(1, int(round(half * self.seams[0] / 0.5)))
        rest = half - h0
        base, rem = divmod(rest, K)
        counts = [base + (1 if (K - 1 - i) < rem else 0) for i in range(K)]
        idx = np.concatenate([[0, h0], h0 + np.cumsum(counts)]).astype(np.float64)
        sk = np.concatenate([[0.0], self.seams])
        tk = idx / (8.0 * n)

        def W(tau):
            tau = np.mod(np.asarray(tau, dtype=np.float64), 1.0)
            th = np.where(tau > 0.5, 1.0 - tau, tau)
            sh = np.interp(th, tk, sk)
            return np.where(tau > 0.5, 1.0 - sh, sh)
        return W

    # ---------------- game mesh
    def build(self, n=25, name=None, level=0):
        from mathutils import Vector
        from mathutils.geometry import delaunay_2d_cdt
        mb = MeshBuilder(name or ('shell_' + self.name))
        W = self.warp(n)
        nb = 8 * n
        sb = W(np.arange(nb + 1) / nb)
        sb[-1] = 1.0
        rings = self._under_rings(sb)
        # the carapace: vertices follow the seams, so the scutes are modelled and not only drawn
        Cb = self.outline(sb[:-1])
        q = self._mesh_points(Cb, level)
        res = delaunay_2d_cdt([Vector(p) for p in q], [], [list(range(nb))], 1, 1e-7)
        qv = np.array([tuple(v) for v in res[0]])
        tris = np.array([tuple(f) for f in res[2] if len(f) == 3], dtype=np.int64)
        orig = res[3]
        f = self.top_fields(qv)
        S0, N0 = self.dome_frame(qv)
        rho, s = self.radial(qv[:, 0], qv[:, 1])
        P = S0 + N0 * f['hm'][:, None] / SHELL_SCALE
        for i, o in enumerate(orig):
            b = [k for k in o if k < nb]
            if b:                       # a rim vertex: exactly where the underside starts
                k = b[0]
                P[i] = rings[0][k]
                rho[i], s[i] = 1.0, sb[k]
        ext = self._extent()
        mb.add_tris(P, self._uv_top(S0, ext), tris, region=0,
                    attrs={'prm': np.stack([np.clip(rho, 0, 1), s], -1)}, ref=(0, -5.0, 0))
        half = nb // 2
        for side, sl, rect in (('R', slice(0, half + 1), UV_RIM_R), ('L', slice(half, nb + 1), UV_RIM_L)):
            ss = sb[sl]
            G = np.stack([r[sl] for r in rings[:4]], axis=0)       # (4, m, 3)
            u0, v0, u1, v1 = rect
            if side == 'R':
                along = ss / 0.5
            else:
                along = (1.0 - ss) / 0.5
            V = v1 - along * (v1 - v0)
            UV = np.stack([np.broadcast_to(u0 + np.array(RIM_ACROSS)[:, None] * (u1 - u0), G.shape[:2]),
                           np.broadcast_to(V[None, :], G.shape[:2])], axis=-1)
            prm = np.stack([np.broadcast_to(np.array(RING_ATTR)[:, None], G.shape[:2]),
                            np.broadcast_to(ss[None, :], G.shape[:2])], axis=-1)
            mb.add_grid(G, UV, region=1, attrs={'prm': prm}, ref=(0, 0.3, 0))
        # plastron: edge top (R3), a rounded shoulder (R3b, R4), inner ring, centre
        cz = 0.04
        inner = rings[4].copy()
        inner[:, 0] *= 0.45
        inner[:, 2] = cz + (inner[:, 2] - cz) * 0.45
        cen = np.broadcast_to(np.array([0.0, Y_PLASTRON, cz]), inner.shape)
        G = np.stack([rings[3], rings[5], rings[4], inner, cen], axis=0)
        prm = np.stack([np.broadcast_to(np.array([2.0, 2.05, 2.12, 2.55, 3.0])[:, None], G.shape[:2]),
                        np.broadcast_to(sb[None, :], G.shape[:2])], axis=-1)
        mb.add_grid(G, self._uv_plastron(G), region=2, attrs={'prm': prm}, ref=(0, 0.3, 0))
        return mb.finish()

    def _mesh_points(self, Cb, level):
        """Carapace vertices in the top-down plane (unit x, z). The rim ring comes first, in order."""
        cfg = MESH[level]
        Wv = np.array([WX, WZ])
        ps = PointSet(0.004)
        for c in Cb * Wv:
            ps.add(c)
        sp = cfg['seam']

        def inside(pw, margin):
            rho, _ = self.radial(pw[:, 0] / WX, pw[:, 1] / WZ)
            return rho < 1.0 - margin

        scutes = self.layout()
        # marginals first: their seams end on rim vertices and their inner corners are where three scutes meet
        order = sorted(range(len(scutes)), key=lambda k: {'M': 0, 'V': 1, 'C': 2}[scutes[k]['kind']])
        polys = {k: np.array(scutes[k]['poly']) * Wv for k in order}
        split = {k: _chains(polys[k], scutes[k]['seam']) for k in order}
        for k in order:
            c = split[k][0]
            for pw in c[inside(c, 0.02)]:
                ps.add(pw, 0.5 * sp)
        for k in order:
            for ch in split[k][1]:
                r = _resample(ch, sp)
                for pw in r[inside(r, 0.022)]:
                    ps.add(pw, 0.55 * sp)
        # rows that follow each seam inside the scute
        for d, rsp in zip(cfg['rings'], cfg['ring_sp']):
            for k in order:
                poly = polys[k]
                closed = np.concatenate([poly, poly[:1]], 0)
                r = _resample(closed, rsp)[:-1]
                e = np.roll(r, -1, axis=0) - np.roll(r, 1, axis=0)
                nrm = normalize(np.stack([-e[:, 1], e[:, 0]], -1))
                area = 0.5 * np.sum(poly[:, 0] * np.roll(poly[:, 1], -1) - np.roll(poly[:, 0], -1) * poly[:, 1])
                cand = r + nrm * d * (1.0 if area > 0 else -1.0)
                ins, dist = poly_sdf(cand, poly, scutes[k]['seam'])
                ok = ins & (dist > 0.9 * d) & inside(cand, 0.03)
                for pw in cand[ok]:
                    ps.add(pw, 0.62 * rsp)
        # the keel lines (hatchling knobs are pushed out of these vertices by the game)
        ks = cfg['keel']
        for sc in scutes:
            if sc['kind'] == 'M':
                continue
            a = np.array(sc['areola']) * Wv
            lf, lr = (0.085, 0.03) if sc['kind'] == 'V' else (0.07, 0.03)
            for dzw in np.arange(-lr, lf + 1e-6, ks):
                pw = np.array([[a[0], a[1] + dzw]])
                if poly_sdf(pw, np.array(sc['poly']) * Wv)[0][0] and inside(pw, 0.03)[0]:
                    ps.add(pw[0], 0.6 * ks)
        # fill what is left
        fs = cfg['fill']
        xs = np.arange(-WX, WX + fs, fs)
        zs = np.arange(-WZ, WZ + fs, fs * 0.866)
        for j, zz in enumerate(zs):
            row = np.stack([xs + (0.5 * fs if j % 2 else 0.0), np.full(len(xs), zz)], -1)
            for pw in row[inside(row, 0.035)]:
                ps.add(pw, 0.8 * fs)
        return np.array(ps.pts) / Wv

    def _under_rings(self, sb):
        C = self.outline(sb)
        yr = self.y_rim(sb)
        o = open_ness(sb)
        nin = -self.normal_out(sb)
        r0 = np.stack([C[:, 0], yr, C[:, 1]], -1)
        c1 = C + nin * 0.022
        r1 = np.stack([c1[:, 0], yr - 0.055, c1[:, 1]], -1)
        rho2 = lerp(0.955, 0.82, o)
        c2 = C0 + rho2[:, None] * (self.outline(sb, serr=False) - C0)
        y2 = lerp(yr - 0.17, yr - 0.045, o)
        r2 = np.stack([c2[:, 0], y2, c2[:, 1]], -1)
        # the plastron's edge is a rounded shoulder, not the corner of a slab
        c3 = self.plastron_xz(sb)
        r3 = np.stack([c3[:, 0], np.full(len(sb), Y_PLASTRON + 0.05), c3[:, 1]], -1)
        c3b = self.plastron_xz(sb, 0.972)
        r3b = np.stack([c3b[:, 0], np.full(len(sb), Y_PLASTRON + 0.016), c3b[:, 1]], -1)
        c4 = self.plastron_xz(sb, 0.915)
        r4 = np.stack([c4[:, 0], np.full(len(sb), Y_PLASTRON), c4[:, 1]], -1)
        return [r0, r1, r2, r3, r4, r3b]

    def _extent(self):
        s = np.linspace(0, 1, 2000, endpoint=False)
        C = self.outline(s)
        return np.abs(C[:, 0]).max(), C[:, 1].min(), C[:, 1].max()

    def _uv_top(self, P, ext):
        xm, z0, z1 = ext
        u0, v0, u1, v1 = UV_CARA
        u = (u0 + u1) / 2 - P[..., 0] / xm * (u1 - u0) / 2
        v = v0 + (P[..., 2] - z0) / (z1 - z0) * (v1 - v0)
        return np.stack([u, v], -1)

    def _uv_top_inv(self, uv, ext):
        """The carapace island is a plain top-down view: texel -> (x, z)."""
        xm, z0, z1 = ext
        u0, v0, u1, v1 = UV_CARA
        x = ((u0 + u1) / 2 - uv[:, 0]) / ((u1 - u0) / 2) * xm
        z = z0 + (uv[:, 1] - v0) / (v1 - v0) * (z1 - z0)
        return np.stack([x, z], -1)

    def _uv_plastron(self, G):
        s = np.linspace(0, 1, 800, endpoint=False)
        c = self.plastron_xz(s)
        xm = np.abs(c[:, 0]).max() * WX
        z0, z1 = c[:, 1].min() * WZ, c[:, 1].max() * WZ
        u0, v0, u1, v1 = UV_PLAS
        k = min((u1 - u0) / (2 * xm), (v1 - v0) / (z1 - z0))
        u = (u0 + u1) / 2 + G[..., 0] * WX * k
        v = (v0 + v1) / 2 + (G[..., 2] * WZ - (z0 + z1) / 2) * k
        return np.stack([u, v], -1)

    # ---------------- scute layout (explicit polygons, unit x,z)
    def mb_point(self, s):
        return C0 + self.p['rho_m'] * (self.curve.at(s) - C0)

    def _s_at_z(self, z):
        """Outline fraction on the +X half where the marginal inner boundary crosses height z."""
        s = np.linspace(0.03, 0.47, 4000)
        zz = self.mb_point(s)[:, 1]
        i = np.argmin(np.abs(zz - z))
        return float(s[i])

    def _unsym(self, pts):
        """No living shell is a mirror image of itself: a small smooth drift of the seams, different on the two
        sides, fading to nothing at the rim (where the seams must meet the underside's)."""
        pts = np.asarray(pts, dtype=np.float64)
        x, z = pts[:, 0], pts[:, 1]
        rho, _ = self.radial(x, z)
        a = 0.017 * (1.0 - np.clip(rho, 0, 1) ** 3)
        sd = 0.37 * len(self.name)
        dx = a * (0.6 * np.sin(2.1 * z + 0.5 + sd) + 0.4 * np.sin(5.3 * z + 3.0 * x + 1.7 + sd))
        dz = a * (0.7 * np.sin(3.1 * x + 1.3 * z + 0.8 + sd) + 0.3 * np.sin(6.7 * x - 2.2 + sd))
        return np.stack([x + dx, z + dz], -1)

    def layout(self):
        if self._layout is not None:
            return self._layout
        p = self.p
        K = p['K']
        sm = self.seams
        sc = []

        def mb_run(a, b, step=0.006):
            n = max(2, int(abs(b - a) / step) + 1)
            return [tuple(q) for q in self.mb_point(np.linspace(a, b, n))]

        def mirror(poly):
            return [(-x, z) for x, z in poly][::-1]

        # marginals and nuchal: wedges between seam rays (extended past the rim so every texel is covered)
        def ray_out(s):
            a = self.mb_point(np.array([s]))[0]
            tip = self.outline(np.array([s - 1e-7]))[0]
            return tuple(a + (tip - a) * 1.6)

        nu = [ray_out(-sm[0])] + mb_run(-sm[0], sm[0]) + [ray_out(sm[0])]
        seam = [True] * (len(nu) - 1) + [False]
        cen = self.outline(np.array([0.0]))[0]
        sc.append(dict(name='nuchal', kind='M', poly=nu, seam=seam, areola=(0.0, cen[1] - 0.03)))
        for k in range(1, K + 1):
            a, b = sm[k - 1], sm[k]
            inner = mb_run(a, b)
            poly = [ray_out(a)] + inner + [ray_out(b)]
            seam = [True] * (len(poly) - 1) + [False]
            mid = self.outline(np.array([a + (b - a) * 0.7]))[0]
            inn = self.mb_point(np.array([a + (b - a) * 0.7]))[0]
            ar = tuple(inn + (mid - inn) * 0.75)
            sc.append(dict(name=f'marginal_{k}_R', kind='M', poly=poly, seam=seam, areola=ar))
            sc.append(dict(name=f'marginal_{k}_L', kind='M', poly=mirror(poly),
                           seam=seam[::-1][1:] + [False], areola=(-ar[0], ar[1])))
        # vertebrals
        zv, wv, apex = p['zv'], p['wv'], p['apex']
        f1, f5 = p['f1'], p['f5']
        front_r = mb_run(0.0, f1)         # from the midline to V1's front corner
        rear_r = mb_run(0.5 - f5, 0.5)    # V5's rear corner to the midline
        z_front = front_r[0][1]
        z_rear = rear_r[-1][1]
        zs = [z_front] + list(zv) + [z_rear]

        def side(kv):
            """Right side chain of vertebral kv (1..5), front to back, without the end points."""
            return [apex[kv]] if kv in apex else []

        for kv in range(1, 6):
            if kv == 1:
                right = front_r + side(1) + [(wv[0], zv[0])]
            elif kv == 5:
                right = [(wv[3], zv[3])] + side(5) + rear_r
            else:
                right = [(wv[kv - 2], zv[kv - 2])] + side(kv) + [(wv[kv - 1], zv[kv - 1])]
            left = [(-x, z) for x, z in right][::-1]
            poly = right + left
            # drop duplicated midline points
            cl = []
            for q in poly:
                if not cl or (abs(q[0] - cl[-1][0]) + abs(q[1] - cl[-1][1])) > 1e-9:
                    cl.append(q)
            if (abs(cl[0][0] - cl[-1][0]) + abs(cl[0][1] - cl[-1][1])) < 1e-9:
                cl.pop()
            zf, zr = zs[kv - 1], zs[kv]
            sc.append(dict(name=f'vertebral_{kv}', kind='V', poly=cl, seam=None,
                           areola=(0.0, zr + 0.30 * (zf - zr)), zf=zf, zr=zr))
        # costals (+X side), then mirrored. The vertebral column's right edge, front to back:
        chain = [front_r[-1]]
        for kv in range(1, 6):
            if kv in apex:
                chain.append(apex[kv])
            if kv <= 4:
                chain.append((wv[kv - 1], zv[kv - 1]))
        chain.append(rear_r[0])
        cs = p['costal_seams']
        ends = [f1] + [self._s_at_z(z) for _, z in cs] + [0.5 - f5]
        anchors = [0] + [chain.index(apex[kv]) for kv, _ in cs] + [len(chain) - 1]
        nco = len(cs) + 1

        def dedupe(poly):
            cl = []
            for q in poly:
                if not cl or (abs(q[0] - cl[-1][0]) + abs(q[1] - cl[-1][1])) > 1e-9:
                    cl.append(q)
            if (abs(cl[0][0] - cl[-1][0]) + abs(cl[0][1] - cl[-1][1])) < 1e-9:
                cl.pop()
            return cl

        for c in range(nco):
            outer = mb_run(ends[c], ends[c + 1])
            med = chain[anchors[c]:anchors[c + 1] + 1][::-1]
            cl = dedupe(outer + med)
            arr = np.array(cl)
            cx, cz = arr[:, 0].mean(), arr[:, 1].mean()
            medx = np.array(med)[:, 0].mean()
            ar = (cx + (medx - cx) * 0.25, cz - 0.03)
            sc.append(dict(name=f'costal_{c + 1}_R', kind='C', poly=cl, seam=None, areola=ar))
            sc.append(dict(name=f'costal_{c + 1}_L', kind='C', poly=mirror(cl), seam=None, areola=(-ar[0], ar[1])))
        for s_ in sc:
            s_['poly'] = [tuple(q) for q in self._unsym(np.array(s_['poly']))]
            s_['areola'] = tuple(self._unsym(np.array([s_['areola']]))[0])
        self._layout = sc
        return sc

    # ---------------- relief and masks of the carapace, at any points of the top-down plane
    def top_fields(self, q):
        """q (n,2) unit (x, z). Returns h (full relief, world units along the normal), hm (the part of it the
        game mesh carries), R, G, A."""
        p = self.p
        W = np.array([WX, WZ])
        pts = np.asarray(q, dtype=np.float64) * W
        n = len(pts)
        P3 = np.stack([pts[:, 0], np.zeros(n), pts[:, 1]], -1)
        sid = np.full(n, -1, np.int32)
        dseam = np.full(n, 1e3)
        gauge = np.zeros(n)
        ang = np.zeros(n)        # direction and distance from the scute's areola (for radiating streaks)
        rad = np.zeros(n)
        zrel = np.zeros(n)       # 0 at a scute's front edge .. 1 at its rear edge
        scutes = self.layout()
        for k, sc in enumerate(scutes):
            poly = np.array(sc['poly']) * W
            lo, hi = poly.min(0) - 0.02, poly.max(0) + 0.02
            sel = np.flatnonzero((pts[:, 0] >= lo[0]) & (pts[:, 0] <= hi[0]) & (pts[:, 1] >= lo[1]) & (pts[:, 1] <= hi[1]))
            if not len(sel):
                continue
            inside, d = poly_sdf(pts[sel], poly, sc['seam'])
            ii = sel[inside]
            sid[ii] = k
            dseam[ii] = d[inside]
            ar = np.array(sc['areola']) * W
            gauge[ii] = poly_gauge(pts[ii], poly, ar)
            ang[ii] = np.arctan2(pts[ii, 0] - ar[0], pts[ii, 1] - ar[1])
            rad[ii] = np.hypot(pts[ii, 0] - ar[0], pts[ii, 1] - ar[1])
            zf, zr = poly[:, 1].max(), poly[:, 1].min()
            if sc['kind'] == 'M':
                zf, zr = poly[1:-1, 1].max(), poly[1:-1, 1].min()
            zrel[ii] = np.clip((zf - pts[ii, 1]) / max(zf - zr, 1e-6), 0, 1)
        miss = sid < 0
        dseam[miss] = 0.0
        kinds = np.array([{'V': 0, 'C': 1, 'M': 2}[s['kind']] for s in scutes] + [2])
        kind = kinds[sid]
        rho, _ = self.radial(pts[:, 0] / WX, pts[:, 1] / WZ)
        # ---- relief
        wob = (fbm(P3, 60.0, 3, seed=11) - 0.5) * 0.0014
        d = np.maximum(dseam + wob * (dseam > 0.002), 0.0)
        # a shallow seam between rounded scute edges: the scute falls away over a couple of centimetres on a
        # metre-long turtle, and only the last few millimetres are the groove itself
        groove = -0.0020 * np.exp(-(d / 0.0042) ** 2)
        pillow = 0.0036 * (1.0 - np.exp(-d / 0.017))
        g1 = np.clip(gauge, 0.0, 1.0)
        dome = np.where(kind == 1, 0.0022, np.where(kind == 0, 0.0015, 0.0008)) * (1.0 - g1 * g1)
        # the low ridge down the middle of the back, a hump on each vertebral toward its rear edge
        hump = smoothstep(0.0, 0.55, zrel) * (1.0 - smoothstep(0.82, 1.0, zrel))
        ridge = p['ridge'] * 0.0034 * np.exp(-(pts[:, 0] / 0.034) ** 2) * (0.35 + 0.65 * hump) * (kind == 0)
        form = pillow + dome + ridge
        if p['imbricate'] > 0:
            # shingles: each plate thickens toward its free rear edge and steps down onto the next
            form = form + (0.0065 * zrel ** 1.5 * (kind != 2) + 0.004 * zrel ** 1.5 * (kind == 2)) * p['imbricate']
        # wear: a worn, slightly uneven horn surface with faint growth lines (not a corrugated roof)
        nr = p['rings']
        gg = np.clip(gauge + (fbm(P3, 9.0, 3, seed=15) - 0.5) * 0.14, 0, 1.2)
        ring_sig = 0.5 - 0.5 * np.cos(2 * np.pi * nr * gg ** 0.85 + 5.0 * (fbm(P3, 14.0, 2, seed=5) - 0.5))
        ring_fade = smoothstep(0.30, 0.65, gg) * smoothstep(0.0, 0.016, d)
        rings = 0.00013 * ring_sig * ring_fade
        wear = (fbm(P3, 26.0, 4, seed=71) - 0.5) * 0.0007 + (fbm(P3, 110.0, 2, seed=72) - 0.5) * 0.00022
        pit = -0.00022 * smoothstep(0.80, 0.90, vnoise(P3, 75.0, seed=73)) * smoothstep(0.004, 0.012, d)
        h = groove + form + rings + wear + pit
        # the mesh carries the form and a softened groove; it ends flush with the rim
        rim_fade = 1.0 - smoothstep(0.90, 0.985, rho)
        hm = (form + 0.6 * groove) * rim_fade
        # ---- masks
        R = 0.72 * np.exp(-(d / 0.0040) ** 2) + 0.28 * np.exp(-d / 0.011)
        shade = hash1(sid.astype(np.int64) + 7, seed=31 + len(self.name))
        # streaks radiating from each areola (the sunburst of greens and hawksbills, faint on the others)
        sc_ = np.stack([ang * 2.4, rad * 16.0, sid * 3.17], -1)
        streak = smoothstep(0.34, 0.66, fbm(sc_, 1.0, 3, seed=41)) - 0.5
        streak = streak * smoothstep(0.012, 0.05, rad) * (kind != 2)
        mott = fbm(P3, 17.0, 3, seed=83) - 0.5
        G = np.clip(0.5 + (0.70 - 0.5 * p['streak']) * (shade - 0.5) + p['streak'] * 1.3 * streak
                    + 0.05 * (ring_sig - 0.5) * ring_fade + 0.22 * mott, 0, 1)
        # keel knobs (hatchling): a ridge on each vertebral and each costal, highest toward the scute's rear
        a = np.zeros(n)
        for k, sc in enumerate(scutes):
            amp = p['keel_v'] if sc['kind'] == 'V' else (p['keel_c'] if sc['kind'] == 'C' else 0.0)
            if amp <= 0:
                continue
            c = np.array(sc['areola']) * W
            dx = pts[:, 0] - c[0]
            dz = pts[:, 1] - c[1]
            if sc['kind'] == 'V':
                wx, wf, wr = 0.024, 0.055, 0.042
            else:
                wx, wf, wr = 0.022, 0.046, 0.036
            wz = np.where(dz > 0, wf, wr)
            a = np.maximum(a, amp * np.exp(-(dx / wx) ** 2 - (dz / wz) ** 2))
        return dict(h=h, hm=hm, R=np.clip(R, 0, 1), G=G, A=np.clip(a, 0, 1))

    # ---------------- patterns
    def pattern(self, ctx):
        P = ctx['P']
        reg = ctx['region']
        prm = ctx['attrs']['prm']
        n = len(P)
        h = np.zeros(n)
        R = np.zeros(n)
        G = np.full(n, 0.5)
        A = np.zeros(n)
        Phi = np.full((n, 3), np.nan)
        top = reg == 0
        if top.any():
            idx = np.flatnonzero(top)
            q = self._uv_top_inv(ctx['uv'][idx], self._extent())
            f = self.top_fields(q)
            h[idx], R[idx], G[idx], A[idx] = f['h'], f['R'], f['G'], f['A']
            S0, N0 = self.dome_frame(q)
            Phi[idx] = S0 * SHELL_SCALE + N0 * f['h'][:, None]
        rim = reg == 1
        if rim.any():
            self._pattern_rim(P[rim], prm[rim], h, R, G, np.flatnonzero(rim))
        pl = reg == 2
        if pl.any():
            self._pattern_plastron(P[pl], h, R, G, np.flatnonzero(pl))
        return dict(h=h, R=R, G=G, A=A, Phi=Phi)

    def _pattern_rim(self, P, prm, h, R, G, idx):
        # underside of the marginals (ring 1..1.6) and the bridge inframarginals (ring 1.6..2 on the bridge)
        ring = prm[:, 0]
        s = np.mod(prm[:, 1], 1.0)
        sh = np.where(s > 0.5, 1.0 - s, s)
        Lw = self.curve.length * 0.45       # outline length in world units (approx)
        sm = self.seams
        k = np.clip(np.searchsorted(sm, sh) - 1, -1, len(sm) - 2)
        dm = np.min(np.abs(sh[:, None] - sm[None, :]), axis=1) * Lw
        o = open_ness(s)
        bridge = o < 0.5
        # inframarginals: four per side
        lo, hi = 0.178, 0.322
        inf_seams = np.linspace(lo, hi, 5)
        di = np.min(np.abs(sh[:, None] - inf_seams[None, :]), axis=1) * Lw
        ki = np.clip(np.floor((sh - lo) / (hi - lo) * 4), 0, 3)
        d_ring = np.abs(ring - 1.6) * 0.10       # world distance to the marginal / inframarginal seam (approx)
        marg = ring < 1.6
        d = np.where(marg, np.minimum(dm, np.where(bridge, d_ring, 1e3)),
                     np.where(bridge, np.minimum(di, d_ring), 1e3))
        hidden = (~marg) & (~bridge)
        groove = -0.0020 * np.exp(-(d / 0.0048) ** 2)
        pillow = 0.0016 * (1.0 - np.exp(-d / 0.02))
        hh = np.where(hidden, 0.0, groove + pillow)
        h[idx] = hh
        R[idx] = np.where(hidden, 0.0, 0.72 * np.exp(-(d / 0.0050) ** 2) + 0.28 * np.exp(-d / 0.012))
        side = (s > 0.5).astype(np.int64)
        pid = np.where(marg, k + 2 + 40 * side, 100 + ki + 10 * side).astype(np.int64)
        G[idx] = np.where(hidden, 0.5, 0.15 + 0.7 * hash1(pid, seed=77))

    def _pattern_plastron(self, P, h, R, G, idx):
        # paired gular, humeral, pectoral, abdominal, femoral, anal: midline seam plus five transverse seams
        x = P[:, 0] * WX
        z = P[:, 2] * WZ
        s = np.linspace(0, 1, 400, endpoint=False)
        c = self.plastron_xz(s)
        z1, z0 = c[:, 1].max() * WZ, c[:, 1].min() * WZ
        L = z1 - z0
        cuts = np.array([0.13, 0.30, 0.50, 0.70, 0.86])       # fractions from the front
        slope = np.array([0.20, 0.10, 0.0, -0.09, -0.18])     # seams sweep back at the front, forward at the rear
        ax = np.abs(x)
        zc = z1 - cuts[None, :] * L - slope[None, :] * ax[:, None]
        dz = (z[:, None] - zc) / np.sqrt(1 + slope[None, :] ** 2)
        band = (dz < 0).sum(1)
        d = np.minimum(np.min(np.abs(dz), axis=1), ax)
        wob = (fbm(P * SHELL_SCALE, 50.0, 3, seed=21) - 0.5) * 0.0018
        d = np.maximum(d + wob * (d > 0.002), 0)
        groove = -0.0022 * np.exp(-(d / 0.0050) ** 2)
        pillow = 0.0018 * (1.0 - np.exp(-d / 0.03))
        # growth rings around each scute's outer rear corner
        zf = z1 - np.concatenate([[0.0], cuts])[band] * L
        zr = z1 - np.concatenate([cuts, [1.0]])[band] * L
        gx = np.clip(1.0 - ax / 0.30, 0, 1)
        gz = np.clip((zf - z) / np.maximum(zf - zr, 1e-6), 0, 1)
        g = np.maximum(gx, 1 - gz)
        ring_sig = 0.5 - 0.5 * np.cos(2 * np.pi * 6 * g)
        ring_fade = smoothstep(0.25, 0.5, g) * smoothstep(0.0, 0.012, d)
        h[idx] = groove + pillow + 0.00018 * ring_sig * ring_fade
        R[idx] = 0.72 * np.exp(-(d / 0.0052) ** 2) + 0.28 * np.exp(-d / 0.012)
        pid = (band * 2 + (x > 0)).astype(np.int64)
        G[idx] = np.clip(0.2 + 0.6 * hash1(pid, seed=91) + 0.10 * (ring_sig - 0.5) * ring_fade, 0, 1)


# ============================================================ leatherback
LB_OUTLINE = [(0, 0.955), (0.34, 0.965), (0.70, 0.84), (0.94, 0.56), (1.0, 0.24), (0.92, -0.10),
              (0.72, -0.44), (0.45, -0.74), (0.20, -0.925), (0, -1.0)]
LB_RIDGES = [-1.0, -0.70, -0.36, 0.0, 0.36, 0.70, 1.0]
LB_RIDGE_H = 0.13        # the seven keels stand well clear of the back (unit height)


class Leatherback:
    """No scutes: an elongated teardrop with seven sharp dorsal ridges (the outer pair forms the rim)."""
    name = 'leatherback'

    def __init__(self):
        pts = np.array(LB_OUTLINE, dtype=np.float64)
        mirror = pts[-2:0:-1] * np.array([-1.0, 1.0])
        self.curve = ClosedCurve(catmull_closed(np.concatenate([pts, mirror], axis=0), per_seg=60))
        s = np.linspace(0.0, 0.5, 3000)
        c = self.curve.at(s)
        self._z = c[::-1, 1]
        self._w = c[::-1, 0]

    def half_width(self, z):
        return np.interp(z, self._z, self._w)

    def y_side(self, z):
        return pchip([-1.0, -0.6, 0.0, 0.5, 0.8, 0.95], [0.10, 0.0, -0.06, -0.03, 0.10, 0.2], z)

    def crest(self, z):
        return pchip([-1.0, -0.85, -0.5, 0.0, 0.3, 0.7, 0.95], [0.16, 0.36, 0.70, 0.90, 0.92, 0.80, 0.58], z)

    def top(self, u, z, ridges=True):
        w = self.half_width(z)
        ys = self.y_side(z)
        yc = self.crest(z)
        base = (1.0 - np.abs(u) ** 2.3) ** 0.62
        y = ys + (yc - ys) * base
        if ridges:
            b = 0.0
            for r in LB_RIDGES:
                b = np.maximum(b, np.exp(-np.abs((u - r) / 0.05) ** 1.3))
            amp = LB_RIDGE_H * smoothstep(-1.0, -0.8, z) * (1.0 - 0.5 * smoothstep(0.75, 0.97, z))
            y = y + amp * b * (0.55 + 0.45 * (1 - np.abs(u)))
            # the lateral ridges also push outward
            w = w * (1.0 + 0.0 * b)
        return np.stack([u * w, y, np.broadcast_to(z, np.shape(u * w)).copy()], axis=-1)

    def bottom(self, u, z):
        w = self.half_width(z)
        ys = self.y_side(z)
        depth = pchip([-1.0, -0.8, -0.4, 0.2, 0.7, 0.95], [0.04, 0.22, 0.34, 0.35, 0.33, 0.24], z)
        yb = -depth
        prof = (1.0 - np.abs(u) ** 3.6) ** 0.4
        y = ys + (yb - ys) * prof
        # meet the lateral ridge of the top surface exactly (same crest height at |u| = 1)
        amp = LB_RIDGE_H * smoothstep(-1.0, -0.8, z) * (1.0 - 0.5 * smoothstep(0.75, 0.97, z))
        y = y + amp * 0.55 * np.exp(-np.abs((1.0 - np.abs(u)) / 0.05) ** 1.3)
        return np.stack([u * w, y, np.broadcast_to(z, np.shape(u * w)).copy()], axis=-1)

    def build(self, rows=60, sub=4, nb=14, name=None):
        mb = MeshBuilder(name or 'shell_leatherback')
        # rows: denser toward both ends
        t = np.linspace(0, 1, rows + 1)
        z = 0.93 - (0.93 + 0.985) * (0.5 - 0.5 * np.cos(np.pi * t)) * 0.75 - (0.93 + 0.985) * t * 0.25
        offs = {4: [0.0, 0.14, 0.5, 0.86], 2: [0.0, 0.5], 3: [0.0, 0.2, 0.8]}[sub]
        us = []
        for a, b in zip(LB_RIDGES[:-1], LB_RIDGES[1:]):
            us += [a + (b - a) * o for o in offs]
        us.append(1.0)
        us = np.array(us)
        U, Z = np.meshgrid(us, z, indexing='xy')
        Pt = self.top(U, Z)
        xm = 1.0
        u0, v0, u1, v1 = UV_CARA
        uv = np.stack([(u0 + u1) / 2 - Pt[..., 0] / xm * (u1 - u0) / 2,
                       v0 + (Pt[..., 2] + 1.0) / 2.0 * (v1 - v0)], -1)
        rho = np.abs(U)
        prm = np.stack([rho, np.broadcast_to((1 - (Z + 1) / 2) * 0.5, U.shape)], -1)
        mb.add_grid(Pt, uv, region=0, attrs={'prm': prm}, ref=(0, -5, 0))
        ub = np.linspace(-1, 1, nb + 1)
        ub = np.sign(ub) * np.abs(ub) ** 0.8
        Ub, Zb = np.meshgrid(ub, z, indexing='xy')
        Pb = self.bottom(Ub, Zb)
        b0, c0, b1, c1 = UV_LB_BOTTOM
        k = min((b1 - b0) / (2 * WX), (c1 - c0) / (2 * WZ))
        uvb = np.stack([(b0 + b1) / 2 + Pb[..., 0] * WX * k, (c0 + c1) / 2 + Pb[..., 2] * WZ * k], -1)
        prmb = np.stack([3.0 - np.abs(Ub), np.broadcast_to((1 - (Zb + 1) / 2) * 0.5, Ub.shape)], -1)
        mb.add_grid(Pb, uvb, region=2, attrs={'prm': prmb}, ref=(0, 5, 0))
        # blunt front cap and the rear tip
        for zi, zc, tip_y in ((0, z[0] + 0.035, None), (-1, -1.0, None)):
            ringt = Pt[zi]
            ringb = Pb[zi][::-1]
            ring = np.concatenate([ringt, ringb[1:-1]], axis=0)
            uvr = np.concatenate([uv[zi], uvb[zi][::-1][1:-1]], axis=0)
            cen = np.array([0.0, ring[:, 1].mean(), zc])
            cuv = uv[zi][len(us) // 2]
            m = len(ring)
            Pc = np.concatenate([ring, cen[None]], axis=0)
            UVc = np.concatenate([uvr, cuv[None]], axis=0)
            if zi == 0:
                # the blunt front (the neck comes out of it) gets its own small island above the belly island
                UVc = np.stack([0.83 + Pc[:, 0] * 0.15, 0.86 + (Pc[:, 1] - 0.15) * 0.15], -1)
            tris = [(i, (i + 1) % m, m) for i in range(m)]
            prc = np.concatenate([prm[zi], prmb[zi][::-1][1:-1], prm[zi][len(us) // 2][None]], axis=0)
            mb.add_tris(Pc, UVc, tris, region=3, attrs={'prm': prc}, ref=(0, 0, 0))
        return mb.finish()

    def pattern(self, ctx):
        P = ctx['P']
        reg = ctx['region']
        n = len(P)
        Pw = P * SHELL_SCALE
        # fine beaded leather: small close-packed beads from a jittered lattice
        cell = 0.013
        g = np.floor(Pw / cell).astype(np.int64)
        # evaluate beads with a hashed-lattice worley (27 neighbours), cheap and regular enough for beads
        f1 = np.full(n, 9.0)
        f2 = np.full(n, 9.0)
        hid = np.zeros(n)
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for dz in (-1, 0, 1):
                    cx, cy, cz = g[:, 0] + dx, g[:, 1] + dy, g[:, 2] + dz
                    jx = (hash1(cx * 73856093 ^ cy * 19349663 ^ cz * 83492791, seed=1) - 0.5) * 0.7
                    jy = (hash1(cx * 73856093 ^ cy * 19349663 ^ cz * 83492791, seed=2) - 0.5) * 0.7
                    jz = (hash1(cx * 73856093 ^ cy * 19349663 ^ cz * 83492791, seed=3) - 0.5) * 0.7
                    d = np.sqrt((Pw[:, 0] - (cx + 0.5 + jx) * cell) ** 2 + (Pw[:, 1] - (cy + 0.5 + jy) * cell) ** 2
                                + (Pw[:, 2] - (cz + 0.5 + jz) * cell) ** 2)
                    closer = d < f1
                    f2 = np.where(closer, f1, np.minimum(f2, d))
                    hid = np.where(closer, hash1(cx * 73856093 ^ cy * 19349663 ^ cz * 83492791, seed=4), hid)
                    f1 = np.where(closer, d, f1)
        edge = (f2 - f1) * 0.5
        bead = 0.0012 * (1.0 - np.exp(-(edge / 0.0027) ** 2))
        wr = (fbm(Pw, 22.0, 3, seed=6) - 0.5) * 0.0016
        h = bead + wr
        R = np.exp(-(edge / 0.0020) ** 2)
        # pale spots: sparse clusters of beads
        spots = smoothstep(0.62, 0.72, fbm(Pw, 34.0, 2, seed=9)) * (hid > 0.35)
        G = np.clip(0.18 + 0.25 * hid + 0.55 * spots, 0, 1)
        # A: ridge crest mask (pale stripes on hatchlings)
        A = np.zeros(n)
        top = reg == 0
        u = np.zeros(n)
        w = self.half_width(P[:, 2])
        u = np.clip(P[:, 0] / np.maximum(w, 1e-4), -1.2, 1.2)
        b = 0.0
        for r in LB_RIDGES:
            b = np.maximum(b, np.exp(-((u - r) / 0.06) ** 2))
        A = np.where((top | (np.abs(u) > 0.9)) & (reg != 3), b, 0.0) * smoothstep(-1.0, -0.85, P[:, 2])
        # faint ventral ridges
        if (reg == 2).any():
            vb = 0.0
            for r in (-0.6, -0.3, 0.0, 0.3, 0.6):
                vb = np.maximum(vb, np.exp(-((u - r) / 0.07) ** 2))
            h = h + np.where(reg == 2, 0.0025 * vb, 0.0)
        return dict(h=h, R=R, G=G, A=A)


def make_shell(name):
    return Leatherback() if name == 'leatherback' else Shell(name)
