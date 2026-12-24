"""Plating for the wreck: turns the slab and hull descriptions from layout.py into thin, torn, two sided
plate meshes with frames behind them. Pure Python.

Each patch is meshed by marching squares over a scalar field in its own (u, v) plane, so openings, rust
holes, portholes and torn edges are real holes with irregular outlines, and they sit exactly where the
collision boxes say they are.
"""
import math

from .geo import (TILE, fbm, vnoise, vadd, vmul, vsub, vnorm, vcross, vdot, add_box, add_quad, add_torus,
                  add_disc, add_tube)

PLATE_T = 0.035     # visual plate thickness (front and back skins)
BIG = 1e9


# ------------------------------------------------------------------ surfaces
class PlaneSurf:
    def __init__(self, p):
        self.p = p
        self.axis = p['axis']
        self.face = p['face']
        self.off = p['off']
        self.pos = (p['a1'] - 0.02) if p['face'] > 0 else (p['a0'] + 0.02)
        self.depth = (p['a1'] - p['a0']) - 0.05
        self.rect = p['rect']

    def conv(self, r):
        return r

    def P(self, u, v, d=0.0):
        """Point at (u, v), d units out along the visible normal."""
        a = self.pos + d * self.face
        o = self.off
        if self.axis == 'x':
            return (a + o[0], v + o[1], u + o[2])
        if self.axis == 'y':
            return (u + o[0], a + o[1], v + o[2])
        return (u + o[0], v + o[1], a + o[2])

    def N(self, u, v):
        f = float(self.face)
        return {'x': (f, 0.0, 0.0), 'y': (0.0, f, 0.0), 'z': (0.0, 0.0, f)}[self.axis]

    def uv(self, u, v):
        if self.axis == 'y':
            return (v / TILE, u / TILE)      # strakes run fore and aft on decks
        return (u / TILE, v / TILE)


class HullSurf:
    """Shell plating: u is arc length along the plan curve, v is height."""

    def __init__(self, p):
        self.p = p
        self.side = p['side']
        self.hb = p['hb']
        self.off = p['off']
        z0, z1, y0, y1 = p['rect']
        n = 600
        self.zs = [z0 + (z1 - z0) * i / n for i in range(n + 1)]
        self.ss = [0.0]
        for i in range(n):
            dz = self.zs[i + 1] - self.zs[i]
            dx = self.hb(self.zs[i + 1]) - self.hb(self.zs[i])
            self.ss.append(self.ss[-1] + math.hypot(dz, dx))
        self.rect = (0.0, self.ss[-1], y0, y1)
        self.depth = 0.34
        self.face = 1

    def z2s(self, z):
        zs = self.zs
        if z <= zs[0]:
            return 0.0
        if z >= zs[-1]:
            return self.ss[-1]
        t = (z - zs[0]) / (zs[-1] - zs[0]) * (len(zs) - 1)
        i = min(len(zs) - 2, int(t))
        return self.ss[i] + (self.ss[i + 1] - self.ss[i]) * (t - i)

    def s2z(self, s):
        ss = self.ss
        lo, hi = 0, len(ss) - 1
        while hi - lo > 1:
            mid = (lo + hi) // 2
            if ss[mid] <= s:
                lo = mid
            else:
                hi = mid
        d = ss[hi] - ss[lo]
        t = (s - ss[lo]) / d if d > 1e-12 else 0.0
        return self.zs[lo] + (self.zs[hi] - self.zs[lo]) * max(0.0, min(1.0, t))

    def conv(self, r):
        return (self.z2s(r[0]), self.z2s(r[1]), r[2], r[3])

    def N(self, u, v):
        z = self.s2z(u)
        slope = (self.hb(z + 0.04) - self.hb(z - 0.04)) / 0.08
        return vnorm((float(self.side), 0.0, -slope))

    def P(self, u, v, d=0.0):
        z = self.s2z(u)
        n = self.N(u, v)
        o = self.off
        rake = self.p.get('rake')
        dz = rake(z, v) if rake else 0.0
        return (self.side * self.hb(z) + n[0] * d + o[0], v + o[1], z + dz + n[2] * d + o[2])

    def uv(self, u, v):
        return (u / TILE, v / TILE)


# ------------------------------------------------------------------ fields
def sd_rect(u, v, r):
    """Negative inside the rect, positive outside (Chebyshev)."""
    return max(r[0] - u, u - r[1], r[2] - v, v - r[3])


def sd_round(u, v, r, rad):
    """Rounded rectangle: negative inside. A sphere of radius 1.3 passing through a rectangular gap never
    touches its corners, so torn openings may be rounded by up to that much and still agree with collision."""
    rad = min(rad, (r[1] - r[0]) / 2.0, (r[3] - r[2]) / 2.0)
    qx = abs(u - (r[0] + r[1]) / 2.0) - ((r[1] - r[0]) / 2.0 - rad)
    qy = abs(v - (r[2] + r[3]) / 2.0) - ((r[3] - r[2]) / 2.0 - rad)
    return math.hypot(max(qx, 0.0), max(qy, 0.0)) + min(max(qx, qy), 0.0) - rad


STYLE_AMP = {'rust': 0.26, 'tear': 0.42, 'lattice': 0.3}
STYLE_RAD = {'door': 0.3, 'window': 0.28, 'hatch': 0.22, 'edge': 0.0}


class Field:
    def __init__(self, p, surf, seed):
        self.p = p
        self.surf = surf
        self.seed = seed
        self.rect = surf.rect
        self.clean = [(surf.conv(h['r']), STYLE_RAD[h['style']]) for h in p['holes']
                      if h['style'] in ('door', 'hatch', 'window', 'edge')]
        u0, u1, v0, v1 = surf.rect
        self.ragged = []
        for h in p['holes']:
            if h['style'] in ('rust', 'tear'):
                r = surf.conv(h['r'])
                # an opening that reaches the edge of the plate (a tear notch) keeps square corners there
                on_edge = r[0] <= u0 + 1e-3 or r[1] >= u1 - 1e-3 or r[2] <= v0 + 1e-3 or r[3] >= v1 - 1e-3
                self.ragged.append((r, STYLE_AMP.get(h['style'], 0.26), 0.0 if on_edge else 0.95))
        self.lattice = [surf.conv(r) for r in p['lattice']]
        conv_c = (lambda u, v, r: (surf.z2s(u), v, r)) if isinstance(surf, HullSurf) else (lambda u, v, r: (u, v, r))
        self.ports = [conv_c(*c) for c in p['ports']]
        self.rholes = [conv_c(*c) for c in p.get('rustholes', ())]
        self.tear = p.get('tear') or {}
        self.clip = p.get('clip')

    def struct(self, u, v):
        """Positive where the structure (frames, beams) exists: everything but real openings."""
        f = BIG
        for r, rad in self.clean:
            f = min(f, sd_rect(u, v, r))
        for r, amp, rad in self.ragged:
            f = min(f, sd_rect(u, v, r))
        if self.clip:
            f = min(f, self.clip(u, v))
        return f

    def plate(self, u, v):
        """(f, rag): f > 0 where plating survives, rag = distance to the nearest torn or rusted edge."""
        f, rag = BIG, BIG
        sd = self.seed
        for r, rad in self.clean:
            f = min(f, sd_round(u, v, r, rad) if rad else sd_rect(u, v, r))
        for r, amp, rad in self.ragged:
            n = fbm(u * 0.9, v * 0.9, sd + 3, 3)
            t = (sd_round(u, v, r, rad) if rad else sd_rect(u, v, r)) - (amp - 0.1) + amp * n
            f = min(f, t)
            rag = min(rag, t)
        for r in self.lattice:
            # plating gone in an irregular patch, with islands of plate still hanging on the frames
            n = fbm(u * 0.45 + 5.0, v * 0.45, sd + 9, 3)
            hole = sd_round(u, v, r, 1.1) + 0.3 + 0.75 * n
            frag = 1.1 * (fbm(u * 0.62 + 2.0, v * 0.62 + 7.0, sd + 13, 3) - 0.22)
            t = max(hole, frag)
            f = min(f, t)
            rag = min(rag, abs(t) if t > 0 else t)
        for (a, b, r) in self.rholes:
            d = math.hypot((u - a) * (1.0 + 0.5 * vnoise(a * 3.1, b * 1.7, sd)), (v - b) * (1.0 - 0.3 * vnoise(a * 3.1, b * 1.7, sd)))
            if d < r + 1.5:
                t = d - r * (0.72 + 0.6 * fbm(u * 1.9, v * 1.9, sd + 21, 2))
                f = min(f, t)
                rag = min(rag, t)
        for (a, b, r) in self.ports:
            d = math.hypot(u - a, v - b)
            if d < r + 1.0:
                f = min(f, d - r)
        u0, u1, v0, v1 = self.rect
        for edge, amp in self.tear.items():
            dist = {'u0': u - u0, 'u1': u1 - u, 'v0': v - v0, 'v1': v1 - v}[edge]
            along = v if edge[0] == 'u' else u
            n = fbm(along * 0.75, 3.3, sd + 31, 3)
            t = dist - amp * (1.0 + n) - 0.03
            f = min(f, t)
            rag = min(rag, t)
        if self.clip:
            f = min(f, self.clip(u, v))
        return f, rag


# ------------------------------------------------------------------ marching squares
RING = 0.4          # plates run this far into a neighbouring solid so no slit of light is left at a joint


def _inside_other(pt, solids, own):
    for b in solids:
        if b['name'] == own:
            continue
        mn, mx = b['min'], b['max']
        if mn[0] <= pt[0] <= mx[0] and mn[1] <= pt[1] <= mx[1] and mn[2] <= pt[2] <= mx[2]:
            return True
    return False


def mesh_patch(p, geos, seed, stats=None, solids=()):
    surf = HullSurf(p) if p['kind'] == 'hull' else PlaneSurf(p)
    fld = Field(p, surf, seed)
    u0, u1, v0, v1 = surf.rect
    cs = p.get('cell') or (0.66 if p['kind'] == 'hull' else (0.62 if p.get('axis') == 'y' else 0.5))
    nu = max(1, int(round((u1 - u0) / cs)))
    nv = max(1, int(round((v1 - v0) / cs)))
    us = [u0 + (u1 - u0) * i / nu for i in range(nu + 1)]
    vs = [v0 + (v1 - v0) * j / nv for j in range(nv + 1)]
    ring = p['kind'] == 'plane' and bool(solids) and p.get('ring', True)
    if ring:
        us = [u0 - RING] + us + [u1 + RING]
        vs = [v0 - RING] + vs + [v1 + RING]
        nu += 2
        nv += 2
    geo = geos[p['mesh']]
    two_sided = p.get('two_sided', True)
    curl_amp = 0.5 if (fld.tear or any(x[1] > 0.4 for x in fld.ragged)) else 0.3
    mid = -(surf.depth / 2.0)

    F = [[None] * (nv + 1) for _ in range(nu + 1)]
    for i in range(nu + 1):
        for j in range(nv + 1):
            u, v = us[i], vs[j]
            if ring and (i in (0, nu) or j in (0, nv)):
                uc, vc = min(max(u, u0), u1), min(max(v, v0), v1)
                probe = surf.P(uc + (u - uc) * 0.5, vc + (v - vc) * 0.5, mid)
                if _inside_other(probe, solids, p.get('name')):
                    f, rag = fld.plate(uc, vc)
                    F[i][j] = (f if f <= 0 else max(f, 0.5), rag)
                else:
                    F[i][j] = (-BIG, BIG)
            else:
                F[i][j] = fld.plate(u, v)

    verts, uvs, faces = [], [], []
    vid = {}

    def emit(key, u, v, rag):
        k = vid.get(key)
        if k is not None:
            return k
        n = surf.N(u, v)
        dish = 0.085 * fbm(u * 0.3, v * 0.3, seed + 40, 2) + 0.03 * fbm(u * 1.1, v * 1.1, seed + 41, 2)
        curl = 0.0
        if rag < 1.1:
            w = (1.0 - max(0.0, rag) / 1.1) ** 2
            curl = curl_amp * w * (0.25 + fbm(u * 0.33 + 1.7, v * 0.33, seed + 50, 2))
        pt = surf.P(u, v, dish + curl)
        vid[key] = len(verts)
        verts.append((pt, n, u, v))
        uvs.append(surf.uv(u, v))
        return vid[key]

    def node(i, j):
        return emit(('n', i, j), us[i], vs[j], F[i][j][1])

    def cross(i, j, i2, j2):
        key = ('e', min((i, j), (i2, j2)), max((i, j), (i2, j2)))
        fa, fb = F[i][j][0], F[i2][j2][0]
        t = fa / (fa - fb)
        t = max(0.01, min(0.99, t))
        u = us[i] + (us[i2] - us[i]) * t
        v = vs[j] + (vs[j2] - vs[j]) * t
        ra, rb = min(F[i][j][1], 9.0), min(F[i2][j2][1], 9.0)
        return emit(key, u, v, max(0.0, ra + (rb - ra) * t))

    for i in range(nu):
        for j in range(nv):
            cs4 = ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))
            ins = [F[a][b][0] > 0 for a, b in cs4]
            if not any(ins):
                continue
            poly = []
            for k in range(4):
                a, b = cs4[k], cs4[(k + 1) % 4]
                if ins[k]:
                    poly.append(node(*a))
                if ins[k] != ins[(k + 1) % 4]:
                    poly.append(cross(a[0], a[1], b[0], b[1]))
            if len(poly) >= 3:
                if len(poly) <= 4:
                    faces.append(tuple(poly))
                else:
                    for k in range(1, len(poly) - 1):
                        faces.append((poly[0], poly[k], poly[k + 1]))
    if not faces:
        return surf, fld
    # orientation: faces must wind counter clockwise seen from the visible side
    f0 = faces[0]
    a, b, c = verts[f0[0]][0], verts[f0[1]][0], verts[f0[2]][0]
    flip = vdot(vcross(vsub(b, a), vsub(c, a)), verts[f0[0]][1]) < 0
    front = [v[0] for v in verts]
    geo.add(front, [f[::-1] if flip else f for f in faces], uvs)
    if two_sided:
        back = [vsub(v[0], vmul(v[1], PLATE_T)) for v in verts]
        geo.add(back, [f if flip else f[::-1] for f in faces], uvs)
    if stats is not None:
        stats['plate_faces'] = stats.get('plate_faces', 0) + len(faces) * (2 if two_sided else 1)
    return surf, fld


# ------------------------------------------------------------------ frames, beams, stiffeners
def bar(geo, surf, pts, width, depth, back, along_u, sub=2.1):
    """A flat bar standing on the back of the plating along a (u, v) polyline (two points)."""
    (ua, va), (ub, vb) = pts
    length = math.hypot(ub - ua, vb - va)
    n = max(1, int(round(length / sub)))
    hw = width / 2.0
    rows = []
    for k in range(n + 1):
        t = k / n
        u, v = ua + (ub - ua) * t, va + (vb - va) * t
        if along_u:
            e1, e2 = (u, v - hw), (u, v + hw)
        else:
            e1, e2 = (u - hw, v), (u + hw, v)
        rows.append((surf.P(e1[0], e1[1], -back), surf.P(e2[0], e2[1], -back),
                     surf.P(e1[0], e1[1], -back - depth), surf.P(e2[0], e2[1], -back - depth)))
    for k in range(n):
        a1, a2, a3, a4 = rows[k]
        b1, b2, b3, b4 = rows[k + 1]
        for quad in ((a1, b1, b3, a3), (b2, a2, a4, b4), (a3, b3, b4, a4)):
            q = quad
            nrm = vcross(vsub(q[1], q[0]), vsub(q[3], q[0]))
            # make each face look away from the bar's own axis
            ctr = vmul(vadd(vadd(a1, a2), vadd(b3, b4)), 0.25)
            mid = vmul(vadd(vadd(q[0], q[1]), vadd(q[2], q[3])), 0.25)
            if vdot(nrm, vsub(mid, ctr)) < 0:
                q = (q[0], q[3], q[2], q[1])
            add_quad(geo, q[0], q[1], q[2], q[3], grow=0.7)


def frames_for(p, surf, fld, geos, stats=None):
    spacing = p.get('frames', 'auto')
    if spacing is None:
        return
    u0, u1, v0, v1 = surf.rect
    geo = geos['wreck_interior'] if p['mesh'] != 'wreck_machinery' else geos['wreck_machinery']
    hull = p['kind'] == 'hull'
    if spacing == 'auto':
        spacing = 1.2
    depth = surf.depth - PLATE_T
    width = 0.11 if not hull else 0.13
    lines = []          # (along_u, fixed coordinate)
    if hull:
        k = math.ceil((u0 + 0.3) / spacing)
        while k * spacing < u1 - 0.2:
            lines.append((False, k * spacing))
            k += 1
        y = math.ceil((v0 + 0.8) / 2.25) * 2.25 + 0.6
        while y < v1 - 0.3:
            lines.append((True, y))
            y += 2.25
    elif p['axis'] == 'y':
        # deck beams run athwartships (along u = x) at every frame station
        k = math.ceil((v0 + 0.3) / spacing)
        while k * spacing < v1 - 0.2:
            lines.append((True, k * spacing))
            k += 1
        if spacing < 0.8:
            k = math.ceil((u0 + 0.15) / spacing)
            while k * spacing < u1 - 0.1:
                lines.append((False, k * spacing))
                k += 1
        elif u1 - u0 > 7:
            lines += [(False, -2.9), (False, 2.9)]
    else:
        k = math.ceil((u0 + 0.35) / spacing)
        while k * spacing < u1 - 0.3:
            lines.append((False, k * spacing + 0.07))
            k += 1
        if v1 - v0 > 3.5 and spacing >= 0.8:
            lines.append((True, v0 + (v1 - v0) * 0.52))
    count = 0
    for along_u, c in lines:
        a0, a1 = (u0, u1) if along_u else (v0, v1)
        step = 0.2
        n = max(1, int(round((a1 - a0) / step)))
        run = None
        for k in range(n + 1):
            t = a0 + (a1 - a0) * k / n
            u, v = (t, c) if along_u else (c, t)
            ok = fld.struct(u, v) > 0.12
            if ok and run is None:
                run = t
            if (not ok or k == n) and run is not None:
                end = t if ok else t - step
                if end - run > 0.5:
                    pa, pb = ((run, c), (end, c)) if along_u else ((c, run), (c, end))
                    bar(geo, surf, (pa, pb), width, depth, PLATE_T, along_u)
                    count += 1
                run = None
    if stats is not None:
        stats['bars'] = stats.get('bars', 0) + count


# ------------------------------------------------------------------ rims around openings and portholes
def rims_for(p, surf, fld, geos):
    if p['kind'] == 'hull':
        z2s = surf.z2s
        for (a, b, r) in p['ports']:
            porthole(geos, surf, z2s(a), b, r)
        return
    for (a, b, r) in p['ports']:
        porthole(geos, surf, a, b, r)
    geo = geos['wreck_interior'] if p['mesh'] != 'wreck_hull' else geos['wreck_hull']
    for h in p['holes']:
        if h['style'] not in ('door', 'hatch', 'window'):
            continue
        a, b, c, d = h['r']
        w = 0.13
        out = 0.1 if h['style'] != 'hatch' else 0.16
        u0, u1, v0, v1 = surf.rect
        segs = [((a - w, b + w, c - w, c), 'v0'), ((a - w, b + w, d, d + w), 'v1'),
                ((a - w, a, c, d), 'u0'), ((b, b + w, c, d), 'u1')]
        for (ra, rb, rc, rd), edge in segs:
            # a sill is left out where the opening reaches the floor or the edge of the plate
            if edge == 'v0' and c <= v0 + 1e-3:
                continue
            if edge == 'v1' and d >= v1 - 1e-3:
                continue
            if edge == 'u0' and a <= u0 + 1e-3:
                continue
            if edge == 'u1' and b >= u1 - 1e-3:
                continue
            ra, rb = max(ra, u0), min(rb, u1)
            rc, rd = max(rc, v0), min(rd, v1)
            if rb - ra < 0.02 or rd - rc < 0.02:
                continue
            for sgn, lo, hi in ((1, 0.0, out), (-1, PLATE_T, PLATE_T + out * 0.8)):
                corners = [surf.P(ra, rc, sgn * lo), surf.P(rb, rd, sgn * hi)]
                mn = tuple(min(corners[0][i], corners[1][i]) for i in range(3))
                mx = tuple(max(corners[0][i], corners[1][i]) for i in range(3))
                add_box(geo, mn, mx, sub=1.5, grow=0.8)


def porthole(geos, surf, u, v, r):
    n = surf.N(u, v)
    c = surf.P(u, v, 0.03)
    brass = geos['wreck_brass']
    add_torus(brass, c, n, r * 0.86, r * 0.17, seg=10, tseg=3, grow=0.6, silt=0.3)
