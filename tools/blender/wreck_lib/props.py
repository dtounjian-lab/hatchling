"""Machinery, cargo, debris and small fittings for the wreck. Pure Python. Every builder fills the
collision box it was given in layout.py (or, for details, hugs a solid)."""
import math
import random
import zlib

from .geo import (TILE, fbm, vadd, vsub, vmul, vnorm, vcross, vlen, add_box, add_obox, add_quad, add_tube, add_cyl,
                  add_lathe, add_torus, add_disc, add_blob)


def _seed(d):
    return zlib.crc32(str(d.get('name', d['kind'])).encode()) & 0xffff


def _rnd(d):
    return random.Random(_seed(d))


def _dims(d):
    mn, mx = d['box']
    return mn, mx, [(mn[i] + mx[i]) / 2 for i in range(3)], [mx[i] - mn[i] for i in range(3)]


# ------------------------------------------------------------------ machinery
def engine(d, G):
    g = G['wreck_machinery']
    mn, mx, c, s = _dims(d)
    y0, y1 = mn[1], mx[1]
    add_box(g, (mn[0], y0, mn[2]), (mx[0], y0 + 0.45, mx[2]), skip=('-y',))
    L = s[2]
    diam = [1.05, 1.5, 2.15]
    top = y1 - 0.25
    for k in range(3):
        zc = mx[2] - L * (k + 0.5) / 3.0
        r = diam[k] / 2
        cyl_h = 2.3
        yb = top - cyl_h
        # cylinder with flanges and a domed cover
        add_lathe(g, (c[0], yb, zc), (0, 1, 0), [(r * 0.75, 0.0), (r + 0.1, 0.0), (r + 0.1, 0.12), (r, 0.12),
                                                (r, cyl_h - 0.12), (r + 0.1, cyl_h - 0.12), (r + 0.1, cyl_h),
                                                (r * 0.8, cyl_h + 0.16), (r * 0.3, cyl_h + 0.25), (0.0, cyl_h + 0.25)], seg=14)
        add_disc(g, (c[0], yb, zc), (0, -1, 0), r * 0.75, seg=14)
        # valve chest on the starboard side
        add_box(g, (c[0] - r - 0.55, yb + 0.3, zc - 0.35), (c[0] - r + 0.1, yb + cyl_h - 0.3, zc + 0.35))
        # A-frame columns
        for sx in (-1, 1):
            for dz in (-0.42, 0.42):
                p0 = (c[0] + sx * (s[0] / 2 - 0.2), y0 + 0.45, zc + dz)
                p1 = (c[0] + sx * min(r * 0.7, 0.75), yb, zc + dz * 0.8)
                add_tube(g, [p0, vadd(p0, vmul(vsub(p1, p0), 0.5)), p1], [0.17, 0.14, 0.15], seg=7, caps=(False, False))
        # piston rod, crosshead, connecting rod, crank
        add_cyl(g, (c[0], yb, zc), (c[0], yb - 1.5, zc), 0.07, seg=6, caps=(False, False))
        add_box(g, (c[0] - 0.25, yb - 1.75, zc - 0.16), (c[0] + 0.25, yb - 1.45, zc + 0.16))
        crank_y = y0 + 1.05
        ang = k * 2.1
        cp = (c[0] + math.sin(ang) * 0.38, crank_y + math.cos(ang) * 0.38, zc)
        add_cyl(g, (c[0], yb - 1.7, zc), cp, 0.09, seg=6, caps=(False, False))
        for dz in (-0.2, 0.2):
            add_disc(g, (c[0], crank_y, zc + dz), (0, 0, 1 if dz > 0 else -1), 0.55, seg=10)
            add_disc(g, (c[0], crank_y, zc + dz - (0.06 if dz > 0 else -0.06)), (0, 0, -1 if dz > 0 else 1), 0.55, seg=10)
    add_cyl(g, (c[0], y0 + 1.05, mn[2] - 0.6), (c[0], y0 + 1.05, mx[2]), 0.2, seg=8, sub=3)
    add_lathe(g, (c[0], y0 + 1.05, mn[2] - 0.62), (0, 0, -1), [(0.2, 0.0), (0.5, 0.0), (0.5, 0.18), (0.2, 0.18)], seg=10)
    add_disc(g, (c[0], y0 + 1.05, mn[2] - 0.8), (0, 0, -1), 0.2, seg=10)
    # steam pipe along the cylinder tops and the big exhaust to the condenser side
    add_tube(g, [(c[0] + 0.55, top + 0.1, mx[2] - 0.3), (c[0] + 0.6, top + 0.35, mx[2] - L * 0.3),
                 (c[0] + 0.6, top + 0.35, mn[2] + L * 0.25), (c[0] + 0.5, top + 0.05, mn[2] + 0.4)], 0.16, seg=7)
    add_box(g, (mx[0] - 0.75, y0 + 0.45, mn[2] + 0.3), (mx[0], y0 + 2.3, mn[2] + L * 0.45))   # condenser


def boiler(d, G):
    g = G['wreck_machinery'] if d.get('tag') == 'machinery' else G['wreck_debris']
    cx, cy = d['center']
    r = d['radius']
    mn, mx = d['box']
    z0, z1 = mn[2], mx[2]
    roll = 0.9 if 'rolled' in d['name'] else 0.0
    n = 4
    pts = [(cx, cy, z0 + (z1 - z0) * i / n) for i in range(n + 1)]
    add_tube(g, pts, r - 0.03, seg=22, caps=(False, False), grow=1.1)
    for end, sgn in ((z0, -1), (z1, 1)):
        add_lathe(g, (cx, cy, end), (0, 0, sgn), [(r - 0.03, 0.0), (r - 0.1, 0.07), (r * 0.6, 0.13), (0.0, 0.15)]
                  if False else [(0.0, 0.15), (r * 0.6, 0.13), (r - 0.1, 0.07), (r - 0.03, 0.0)][::-1], seg=22)
    for i in range(n + 1):
        add_torus(g, pts[i], (0, 0, 1), r - 0.01, 0.055, seg=22, tseg=4)
    # three furnace mouths on the firing end (the end nearer the bow)
    brass = G['wreck_brass']
    for k in (-1, 0, 1):
        a = roll + k * 0.95 - math.pi / 2
        fx, fy = cx + math.cos(a) * r * 0.52, cy + math.sin(a) * r * 0.52 + (0.0 if roll else 0.0)
        add_torus(g, (fx, fy, z1 + 0.14), (0, 0, 1), 0.42, 0.09, seg=12, tseg=5)
        add_disc(g, (fx, fy, z1 + 0.1), (0, 0, 1), 0.42, seg=12, grow=0.2)
    add_torus(brass, (cx + math.cos(roll + 1.2) * r * 0.5, cy + math.sin(roll + 1.2) * r * 0.5, z1 + 0.16), (0, 0, 1),
              0.2, 0.05, seg=10, tseg=4, grow=0.3)
    # manhole and steam dome stub
    up = (math.cos(roll + math.pi / 2), math.sin(roll + math.pi / 2), 0.0)
    base = (cx + up[0] * (r - 0.1), cy + up[1] * (r - 0.1), (z0 + z1) / 2)
    add_lathe(g, base, up, [(0.5, 0.0), (0.5, 0.25), (0.35, 0.36), (0.0, 0.38)], seg=10)


def funnel(d, G):
    g = G['wreck_debris']
    cx, cy = d['center']
    r = d['radius']
    mn, mx = d['box']
    z0, z1 = mn[2], mx[2]
    n = 9
    pts, radii = [], []
    for i in range(n + 1):
        t = i / n
        z = z0 + (z1 - z0) * t
        sag = -0.25 * math.sin(t * math.pi) * 0.0
        pts.append((cx + 0.12 * math.sin(t * 5.0), cy + sag - 0.22, z))
        radii.append(r * (1.0 if t < 0.82 else 1.0 - 0.35 * ((t - 0.82) / 0.18)))
    add_tube(g, pts, radii, seg=18, caps=(False, False), squash=((0, 1, 0), 0.78), grow=1.3)
    # crushed top end, open bottom end with a dark throat
    add_tube(g, [pts[-1], vadd(pts[-1], (0, -0.15, 0.5))], [radii[-1], radii[-1] * 0.5], seg=18, caps=(False, True),
             squash=((0, 1, 0), 0.35))
    throat = [pts[0], vadd(pts[0], (0, 0, 1.6))]
    add_tube(g, throat, [r - 0.08, r - 0.12], seg=18, caps=(False, False), squash=((0, 1, 0), 0.78), inside=True, grow=0.2)
    add_disc(g, throat[1], (0, 0, -1), r - 0.1, seg=18, grow=0.0)
    for t in (0.06, 0.42, 0.78):
        k = int(t * n)
        add_torus(g, pts[k], (0, 0, 1), radii[k] * 0.9, 0.07, seg=18, tseg=4, squash=1.0)
    # the whistle pipe that ran up its fore side
    add_tube(g, [(cx + r * 0.75, cy + 0.55, z0 + 0.5), (cx + r * 0.8, cy + 0.6, z0 + (z1 - z0) * 0.7)], 0.09, seg=6)


def winch(d, G):
    g = G['wreck_machinery']
    mn, mx, c, s = _dims(d)
    add_box(g, mn, (mx[0], mn[1] + 0.18, mx[2]), skip=('-y',))
    yc = mn[1] + s[1] * 0.56
    for sx in (mn[0] + 0.22, mx[0] - 0.22):
        add_box(g, (sx - 0.09, mn[1] + 0.18, mn[2] + 0.12), (sx + 0.09, yc + 0.3, mx[2] - 0.12))
    add_cyl(g, (mn[0] + 0.3, yc, c[2]), (mx[0] - 0.3, yc, c[2]), 0.36, seg=12)
    add_lathe(g, (mn[0] + 0.32, yc, c[2]), (1, 0, 0), [(0.5, 0.0), (0.5, 0.06)], seg=12)
    add_disc(g, (mn[0] + 0.38, yc, c[2]), (1, 0, 0), 0.5, seg=12)
    add_disc(g, (mn[0] + 0.32, yc, c[2]), (-1, 0, 0), 0.5, seg=12)
    for sgn, x in ((-1, mn[0] + 0.13), (1, mx[0] - 0.13)):
        add_lathe(g, (x, yc, c[2]), (sgn, 0, 0), [(0.2, 0.0), (0.14, 0.1), (0.24, 0.24), (0.0, 0.24)], seg=10)
    add_cyl(g, (c[0] - 0.4, mn[1] + 0.42, mn[2] + 0.2), (c[0] + 0.4, mn[1] + 0.42, mn[2] + 0.2), 0.17, seg=8)
    add_torus(G['wreck_brass'], (mx[0] - 0.32, yc + 0.48, mx[2] - 0.2), (0, 0, 1), 0.2, 0.03, seg=10, tseg=4, grow=0.3)


def windlass(d, G):
    g = G['wreck_machinery']
    mn, mx, c, s = _dims(d)
    add_box(g, mn, (mx[0], mn[1] + 0.2, mx[2]), skip=('-y',))
    yc = mn[1] + 0.85
    add_box(g, (c[0] - 0.55, mn[1] + 0.2, c[2] - 0.6), (c[0] + 0.55, mn[1] + 1.3, c[2] + 0.6))
    add_cyl(g, (mn[0] + 0.1, yc, c[2]), (mx[0] - 0.1, yc, c[2]), 0.13, seg=8, sub=2)
    for sx in (-1, 1):
        x = c[0] + sx * 1.15
        add_lathe(g, (x - 0.3, yc, c[2]), (1, 0, 0), [(0.2, 0.0), (0.62, 0.0), (0.62, 0.1), (0.42, 0.18), (0.42, 0.42),
                                                    (0.62, 0.5), (0.62, 0.6), (0.2, 0.6)], seg=14)
        add_box(g, (x - 0.5, mn[1] + 0.2, c[2] - 0.5), (x - 0.36, yc + 0.2, c[2] + 0.5))
        xe = c[0] + sx * (s[0] / 2 - 0.02)
        add_lathe(g, (xe - sx * 0.42, yc, c[2]), (sx, 0, 0), [(0.2, 0.0), (0.3, 0.0), (0.2, 0.2), (0.33, 0.4), (0.0, 0.4)], seg=10)
    add_torus(G['wreck_brass'], (c[0], mn[1] + 1.42, c[2] - 0.2), (0, 1, 0), 0.26, 0.035, seg=10, tseg=4, grow=0.3)
    add_cyl(g, (c[0], mn[1] + 1.3, c[2] - 0.2), (c[0], mn[1] + 1.42, c[2] - 0.2), 0.04, seg=5)


def steering_gear(d, G):
    g = G['wreck_machinery']
    mn, mx, c, s = _dims(d)
    add_cyl(g, (c[0], mn[1], mx[2] - 0.5), (c[0], mx[1] - 0.1, mx[2] - 0.5), 0.28, seg=10)
    # quadrant: a flat sector on the rudder stock
    y = mn[1] + 0.9
    verts, faces, uvs = [(c[0], y, mx[2] - 0.5)], [], [(0, 0)]
    for i in range(9):
        a = math.radians(-70 + 140 * i / 8) - math.pi / 2
        verts.append((c[0] + math.cos(a) * 1.35, y, mx[2] - 0.5 + math.sin(a) * 1.25))
        uvs.append((verts[-1][0] / TILE, verts[-1][2] / TILE))
    for i in range(8):
        faces.append((0, 2 + i, 1 + i))
    g.add(verts, faces, uvs)
    g.add([(v[0], v[1] - 0.08, v[2]) for v in verts], [f[::-1] for f in faces], uvs)
    add_box(g, (c[0] - 1.2, mn[1], mn[2] + 0.05), (c[0] - 0.3, mn[1] + 0.8, mn[2] + 0.7))
    add_cyl(g, (c[0] - 1.0, mn[1] + 0.8, mn[2] + 0.38), (c[0] - 1.0, mn[1] + 1.35, mn[2] + 0.38), 0.2, seg=8)
    add_cyl(g, (c[0] - 0.5, mn[1] + 0.8, mn[2] + 0.38), (c[0] - 0.5, mn[1] + 1.35, mn[2] + 0.38), 0.2, seg=8)
    add_torus(G['wreck_brass'], (c[0] + 0.9, mn[1] + 1.05, mn[2] + 0.3), (0, 0, 1), 0.38, 0.04, seg=12, tseg=4, grow=0.3)
    add_cyl(g, (c[0] + 0.9, mn[1], mn[2] + 0.3), (c[0] + 0.9, mn[1] + 1.05, mn[2] + 0.3), 0.06, seg=6)


def wheel_pedestal(d, G):
    g, brass = G['wreck_machinery'], G['wreck_brass']
    mn, mx, c, s = _dims(d)
    add_lathe(g, (c[0], mn[1], c[2]), (0, 1, 0), [(0.3, 0.0), (0.3, 0.08), (0.16, 0.2), (0.13, 0.9), (0.2, 1.0), (0.2, 1.2), (0.0, 1.25)], seg=10)
    hub = (c[0], mn[1] + 1.1, c[2] - 0.26)
    add_cyl(brass, (c[0], mn[1] + 1.1, c[2] - 0.05), hub, 0.07, seg=6, grow=0.3)
    add_torus(brass, hub, (0, 0, 1), 0.6, 0.045, seg=16, tseg=5, grow=0.4)
    for i in range(8):
        a = i * math.pi / 4
        add_cyl(brass, hub, (hub[0] + math.cos(a) * 0.74, hub[1] + math.sin(a) * 0.74, hub[2]), 0.028, seg=4, grow=0.4)
    # engine order telegraph beside it
    tx = c[0] + 0.85
    add_lathe(g, (tx, mn[1], c[2]), (0, 1, 0), [(0.2, 0.0), (0.09, 0.12), (0.08, 1.0), (0.14, 1.08)], seg=8)
    add_cyl(brass, (tx - 0.1, mn[1] + 1.28, c[2]), (tx + 0.1, mn[1] + 1.28, c[2]), 0.24, seg=12, grow=0.3)


def propeller(d, G):
    brass = G['wreck_brass']
    hub = d['hub']
    R = d['radius']
    add_lathe(brass, (hub[0], hub[1], hub[2] + 0.5), (0, 0, -1), [(0.4, 0.0), (0.46, 0.3), (0.42, 0.7), (0.22, 1.0), (0.0, 1.1)], seg=12, grow=1.2)
    for k in range(4):
        a0 = k * math.pi / 2 + 0.5
        nr, nc = 5, 4
        verts, uvs, faces = [], [], []
        for i in range(nr + 1):
            t = i / nr
            rad = 0.38 + (R - 0.38) * t
            chord = 0.2 + 1.15 * math.sin(math.pi * (0.12 + 0.82 * t)) ** 0.8
            pitch = math.radians(58 - 34 * t)
            for j in range(nc + 1):
                sgn = j / nc - 0.5
                along = sgn * chord
                ang = a0 + along * math.cos(pitch) / max(rad, 0.3)
                verts.append((hub[0] + math.cos(ang) * rad, hub[1] + math.sin(ang) * rad, hub[2] + along * math.sin(pitch)))
                uvs.append((j / nc * 0.3, t * 0.5))
        for i in range(nr):
            for j in range(nc):
                p = i * (nc + 1) + j
                faces.append((p, p + 1, p + nc + 2, p + nc + 1))
        brass.add(verts, faces, uvs, grow=1.2)
        brass.add([(v[0], v[1], v[2] - 0.05) for v in verts], [f[::-1] for f in faces], uvs, grow=1.2)
    g = G['wreck_hull']
    add_cyl(g, (hub[0], hub[1], hub[2] + 0.5), (hub[0], hub[1], hub[2] + 0.95), 0.3, seg=8)


def rudder(d, G):
    g = G['wreck_hull']
    mn, mx, c, s = _dims(d)
    add_cyl(g, (c[0], 0.0, mx[2] - 0.15), (c[0], mx[1] + 0.25, mx[2] - 0.15), 0.2, seg=8, sub=3)
    verts = []
    prof = [(0.0, mx[2]), (0.4, mx[2]), (1.6, mx[2]), (3.4, mx[2]), (4.4, mx[2])]
    back = [mn[2] + 0.5, mn[2] + 0.05, mn[2], mn[2] + 0.1, mn[2] + 0.55]
    for sx in (1, -1):
        vs, uv, fs = [], [], []
        for k, (y, zf) in enumerate(prof):
            y = max(0.0, min(mx[1] - 0.1, y))
            vs += [(c[0] + sx * 0.14, y, zf - 0.15), (c[0] + sx * 0.05, y, back[k])]
            uv += [(zf / TILE, y / TILE), (back[k] / TILE, y / TILE)]
        for k in range(len(prof) - 1):
            q = (2 * k, 2 * k + 1, 2 * k + 3, 2 * k + 2)
            fs.append(q if sx < 0 else q[::-1])
        g.add(vs, fs, uv)


def sternpost(d, G):
    g = G['wreck_hull']
    mn, mx = d['box']
    add_box(g, mn, mx, skip=('-y',), sub=1.5)


def vent(d, G):
    g = G['wreck_hull']
    mn, mx, c, s = _dims(d)
    r = 0.3
    h = s[1]
    face = d.get('face', (0, 0, 1))
    top = (c[0], mn[1] + h - 0.55, c[2])
    add_cyl(g, (c[0], mn[1], c[2]), top, r, seg=10, sub=2, caps=(False, False))
    add_lathe(g, (c[0], mn[1], c[2]), (0, 1, 0), [(r + 0.1, 0.0), (r + 0.1, 0.1), (r, 0.1)], seg=10)
    # the cowl: a bend that flares to a mouth
    pts, rad = [], []
    for i in range(6):
        a = (math.pi / 2) * i / 5
        pts.append((top[0] + face[0] * 0.35 * (1 - math.cos(a)), top[1] + 0.35 * math.sin(a), top[2] + face[2] * 0.35 * (1 - math.cos(a))))
        rad.append(r * (1.0 + 0.55 * (i / 5) ** 1.5))
    add_tube(g, pts, rad, seg=10, caps=(False, False))
    add_tube(g, pts, [x - 0.04 for x in rad], seg=10, caps=(False, False), inside=True, grow=0.3)


# ------------------------------------------------------------------ cargo
def barrels(d, G):
    g = G['wreck_cargo']
    rnd = _rnd(d)
    mn, mx, c, s = _dims(d)
    prof = [(0.44, 0.0), (0.52, 0.25), (0.56, 0.5), (0.52, 0.75), (0.44, 1.0)]
    if d.get('upright', True):
        h = min(1.75, s[1])
        nx, nz = max(1, int(s[0] / 1.14)), max(1, int(s[2] / 1.14))
        for i in range(nx):
            for j in range(nz):
                if rnd.random() < 0.08:
                    continue
                x = mn[0] + (i + 0.5) * s[0] / nx + rnd.uniform(-0.03, 0.03)
                z = mn[2] + (j + 0.5) * s[2] / nz + rnd.uniform(-0.03, 0.03)
                tilt = (rnd.uniform(-0.05, 0.05), 1.0, rnd.uniform(-0.05, 0.05))
                hh = h * rnd.uniform(0.9, 0.98)
                add_lathe(g, (x, mn[1], z), tilt, [(r, t * hh) for r, t in prof], seg=10)
                add_disc(g, (x + tilt[0] * hh, mn[1] + hh - 0.05, z + tilt[2] * hh), (0, 1, 0), 0.43, seg=10)
    else:
        L = 1.75
        nxr = max(1, int(s[0] / L))
        nzr = max(1, int(s[2] / 1.14))
        for i in range(nxr):
            for j in range(nzr):
                x0 = mn[0] + i * s[0] / nxr + 0.04
                z = mn[2] + (j + 0.5) * s[2] / nzr
                ll = min(L, s[0] / nxr - 0.08) * rnd.uniform(0.93, 1.0)
                yaw = rnd.uniform(-0.06, 0.06)
                ax = (math.cos(yaw), 0.0, math.sin(yaw))
                add_lathe(g, (x0, mn[1] + 0.57, z), ax, [(r, t * ll) for r, t in prof], seg=10)
                add_disc(g, (x0 + 0.04, mn[1] + 0.57, z), (-1, 0, 0), 0.43, seg=10)
                add_disc(g, (x0 + ax[0] * (ll - 0.04), mn[1] + 0.57, z + ax[2] * ll), (1, 0, 0), 0.43, seg=10)


def crates(d, G):
    g = G['wreck_cargo']
    rnd = _rnd(d)
    mn, mx, c, s = _dims(d)
    # split the footprint into two to four crates of uneven height
    nx = 2 if s[0] > 2.6 else 1
    nz = 2 if s[2] > 2.6 else 1
    for i in range(nx):
        for j in range(nz):
            a0 = mn[0] + i * s[0] / nx
            b0 = mn[2] + j * s[2] / nz
            w, l = s[0] / nx, s[2] / nz
            h = s[1] * (1.0 if (i + j) % 2 == 0 else rnd.uniform(0.55, 0.8))
            yaw = rnd.uniform(-0.07, 0.07)
            cx, cz = a0 + w / 2, b0 + l / 2
            hw, hl = w / 2 - 0.09, l / 2 - 0.09
            ax = (math.cos(yaw) * hw, 0, math.sin(yaw) * hw)
            az = (-math.sin(yaw) * hl, 0, math.cos(yaw) * hl)
            add_obox(g, (cx, mn[1] + h / 2, cz), ax, (0, h / 2, 0), az)
            # battens
            for sy in (0.12, h - 0.12):
                add_obox(g, (cx, mn[1] + sy, cz), vmul(ax, 1.03), (0, 0.07, 0), vmul(az, 1.03))


def coil(d, G):
    g = G['wreck_machinery']
    mn, mx, c, s = _dims(d)
    R = min(s[0], s[2]) / 2 - 0.2
    n = max(2, int(s[1] / 0.3))
    for k in range(n):
        y = mn[1] + 0.16 + k * (s[1] - 0.3) / max(1, n - 1)
        for rr in (R, R - 0.3, R - 0.6):
            add_torus(g, (c[0] + 0.03 * math.sin(k * 2.0), y, c[2] + 0.03 * math.cos(k * 1.3)), (0, 1, 0), rr, 0.16, seg=16, tseg=5)
    add_tube(g, [(c[0] + R, mn[1] + s[1] - 0.15, c[2]), (c[0] + R + 0.15, mn[1] + 0.5, c[2] + 0.5),
                 (c[0] + R * 0.6, mn[1] + 0.12, c[2] + R * 0.9)], 0.13, seg=6)


def lumber(d, G):
    g = G['wreck_cargo']
    rnd = _rnd(d)
    mn, mx, c, s = _dims(d)
    n = int(s[0] * s[1] * s[2] / 1.35)
    along_z = s[2] >= s[0]
    for k in range(n):
        L = rnd.uniform(0.6, 0.96) * (s[2] if along_z else s[0])
        w, t = rnd.choice(((0.34, 0.12), (0.28, 0.14), (0.22, 0.22), (0.4, 0.09)))
        yaw = rnd.gauss(0, 0.13)
        pitch = rnd.gauss(0, 0.05)
        y = mn[1] + t / 2 + rnd.random() ** 1.4 * (s[1] - t - 0.05)
        reach = abs(math.sin(yaw)) * L / 2 + w
        if along_z:
            cx = rnd.uniform(mn[0] + reach, mx[0] - reach) if mx[0] - mn[0] > 2 * reach else c[0]
            cz = rnd.uniform(mn[2] + L / 2 * math.cos(yaw), mx[2] - L / 2 * math.cos(yaw))
            ax = (math.cos(yaw) * w / 2, 0, -math.sin(yaw) * w / 2)
            az = (math.sin(yaw) * L / 2, math.sin(pitch) * L / 2, math.cos(yaw) * L / 2)
        else:
            cz = rnd.uniform(mn[2] + reach, mx[2] - reach) if mx[2] - mn[2] > 2 * reach else c[2]
            cx = rnd.uniform(mn[0] + L / 2 * math.cos(yaw), mx[0] - L / 2 * math.cos(yaw))
            az = (math.cos(yaw) * L / 2, math.sin(pitch) * L / 2, math.sin(yaw) * L / 2)
            ax = (-math.sin(yaw) * w / 2, 0, math.cos(yaw) * w / 2)
        yy = min(max(y, mn[1] + t / 2 + abs(az[1])), mx[1] - t / 2 - abs(az[1]))
        ay = (0, t / 2, 0)
        if vcross(ax, ay)[0] * az[0] + vcross(ax, ay)[1] * az[1] + vcross(ax, ay)[2] * az[2] < 0:
            ax = vmul(ax, -1)
        add_obox(g, (cx, yy, cz), ax, ay, az)


def chain_pile(d, G):
    g = G['wreck_machinery']
    rnd = _rnd(d)
    mn, mx, c, s = _dims(d)
    add_blob(g, (c[0], mn[1], c[2]), (s[0] / 2, s[1] * 0.9, s[2] / 2), seg=12, rings=4, rough=0.25, seed=4)
    for k in range(22):
        a, rr = rnd.uniform(0, 6.28), rnd.uniform(0.1, 0.95)
        x, z = c[0] + math.cos(a) * rr * s[0] / 2, c[2] + math.sin(a) * rr * s[2] / 2
        y = mn[1] + s[1] * 0.9 * math.sqrt(max(0.0, 1 - rr * rr)) + 0.05
        ax = vnorm((rnd.uniform(-1, 1), rnd.uniform(0.2, 1), rnd.uniform(-1, 1)))
        add_torus(g, (x, y, z), ax, 0.2, 0.065, seg=7, tseg=4, squash=1.5)


def coal(d, G):
    g = G['wreck_debris']
    mn, mx, c, s = _dims(d)
    add_blob(g, (c[0] + 0.3, mn[1] - 0.05, c[2]), (s[0] / 2 + 0.2, s[1] * 1.0, s[2] / 2 + 0.1), seg=14, rings=5, rough=0.3, seed=9,
             silt=1.5, grow=0.3)
    rnd = _rnd(d)
    for k in range(16):
        x, z = rnd.uniform(mn[0] - 0.9, mx[0]), rnd.uniform(mn[2] - 0.2, mx[2] + 0.4)
        r = rnd.uniform(0.1, 0.24)
        add_blob(g, (x, mn[1] - 0.02, z), (r, r * 0.8, r * 1.1), seg=5, rings=2, rough=0.4, seed=k, grow=0.2)


# ------------------------------------------------------------------ deck gear and debris
def mast(d, G):
    g = G['wreck_debris']
    rnd = _rnd(d)
    mn, mx, c, s = _dims(d)
    if d.get('lying'):
        r0 = s[1] / 2
        n = 8
        pts = [(c[0] + 0.1 * math.sin(i * 0.8), r0 * 0.75, mn[2] + s[2] * i / n) for i in range(n + 1)]
        add_tube(g, pts, [r0 * (1.0 - 0.4 * i / n) for i in range(n + 1)], seg=9, grow=1.3)
        zc = mn[2] + s[2] * 0.7
        add_cyl(g, (c[0] - 1.6, r0 * 0.8, zc), (c[0] + 1.6, r0 * 0.5, zc + 0.2), 0.1, seg=6)
        add_torus(g, (c[0], r0 * 0.75, zc - 0.5), (0, 0, 1), r0 * 0.8, 0.06, seg=9, tseg=4)
        return
    r0 = s[0] / 2 - 0.03
    n = 5
    pts = [(c[0], mn[1] + s[1] * i / n, c[2]) for i in range(n + 1)]
    add_tube(g, pts, [r0 * (1 - 0.12 * i / n) for i in range(n + 1)], seg=10, caps=(False, False), grow=1.2)
    # torn top
    base = len(g.v) - 11
    for i in range(11):
        v = g.v[base + i]
        g.v[base + i] = (v[0], v[1] + 0.6 * fbm(i * 0.9, 1.3, 7, 2) + 0.3, v[2])
    g.v[base + 10] = g.v[base]
    add_tube(g, [vadd(pts[-1], (0, 0.5, 0)), pts[-2]], r0 * 0.82, seg=10, caps=(False, True), inside=True, grow=0.2)
    add_lathe(g, (c[0], mn[1], c[2]), (0, 1, 0), [(r0 + 0.25, 0.0), (r0 + 0.25, 0.12), (r0 + 0.02, 0.5)], seg=10)
    add_torus(g, (c[0], mn[1] + 1.4, c[2]), (0, 1, 0), r0, 0.07, seg=10, tseg=4)
    add_box(g, (c[0] - 0.14, mn[1] + 1.2, c[2] + r0 - 0.05), (c[0] + 0.14, mn[1] + 1.6, c[2] + r0 + 0.3))


def boom(d, G):
    g = G['wreck_debris']
    mn, mx, c, s = _dims(d)
    ax = 0 if d.get('axis') == 'x' else 2
    L = s[ax]
    r = min(s[1], s[2] if ax == 0 else s[0]) / 2 - 0.03
    n = 7
    pts = []
    for i in range(n + 1):
        t = i / n
        p = [c[0], c[1] + 0.04 * math.sin(t * 3.1) - 0.02, c[2]]
        p[ax] = (mn[ax] if ax == 2 else mx[ax]) + (L * t if ax == 2 else -L * t)
        pts.append(tuple(p))
    add_tube(g, pts, [r * (0.72 + 0.28 * math.sin(math.pi * (0.15 + 0.7 * i / n))) for i in range(n + 1)], seg=8, grow=1.2)
    for k in (0, n):
        add_torus(g, pts[k], vsub(pts[1], pts[0]), r * 0.8, 0.05, seg=8, tseg=4)


def plate(d, G):
    g = G['wreck_debris']
    rnd = _rnd(d)
    mn, mx, c, s = _dims(d)
    n = 5
    tilt = d.get('tilt', 0.0)
    verts, uvs, faces = [], [], []
    for i in range(n + 1):
        for j in range(n + 1):
            u, v = i / n, j / n
            edge = min(u, 1 - u, v, 1 - v)
            x = mn[0] + s[0] * u + (0.25 * fbm(v * 3 + 1, i * 0.7, 3, 2) if i in (0, n) else 0)
            z = mn[2] + s[2] * v + (0.25 * fbm(u * 3 + 5, j * 0.7, 4, 2) if j in (0, n) else 0)
            y = 0.12 + (s[1] - 0.14) * (0.5 + 0.5 * fbm(u * 1.7 + 2, v * 1.7, _seed(d) & 255, 2)) + tilt * (u - 0.5) * s[0] * 0.3
            verts.append((x, max(0.05, y), z))
            uvs.append((x / TILE, z / TILE))
    for i in range(n):
        for j in range(n):
            p = i * (n + 1) + j
            faces.append((p, p + 1, p + n + 2, p + n + 1))
    g.add(verts, faces, uvs, silt=1.2)
    g.add([(v[0], v[1] - 0.04, v[2]) for v in verts], [f[::-1] for f in faces], uvs)


def davit(d, G):
    g = G['wreck_debris']
    mn, mx, c, s = _dims(d)
    y = 0.22
    pts = [(mx[0], y, c[2])]
    L = s[0] - 1.1
    pts.append((mx[0] - L * 0.5, y + 0.05, c[2]))
    pts.append((mx[0] - L, y, c[2]))
    for i in range(1, 6):
        a = (math.pi / 2) * i / 5
        pts.append((mx[0] - L - 1.0 * math.sin(a), y, c[2] + 1.0 * (1 - math.cos(a)) * 0.6))
    add_tube(g, pts, [0.2, 0.19, 0.17, 0.16, 0.15, 0.14, 0.13, 0.12], seg=7, grow=1.3)
    add_torus(g, pts[-1], (0, 1, 0), 0.16, 0.04, seg=8, tseg=4)


def anchor(d, G):
    g = G['wreck_debris']
    mn, mx, c, s = _dims(d)
    y = 0.3
    add_obox(g, (c[0], y, c[2] - 0.2), (0.14, 0, 0), (0, 0.14, 0), (0, 0, s[2] / 2 - 0.35))
    zc = mx[2] - 0.45
    add_obox(g, (c[0], y, zc), (s[0] / 2 - 0.1, 0, 0), (0, 0.2, 0), (0, 0, 0.3))
    for sx in (-1, 1):
        fx = c[0] + sx * (s[0] / 2 - 0.35)
        verts = [(fx - 0.28, 0.1, zc - 0.2), (fx + 0.28, 0.1, zc - 0.2), (fx, 0.75, zc - 1.7),
                 (fx - 0.28, 0.42, zc - 0.2), (fx + 0.28, 0.42, zc - 0.2)]
        g.add(verts, [(0, 1, 2), (3, 2, 4), (0, 2, 3), (1, 4, 2), (0, 3, 4, 1)], [(v[0] / TILE, v[2] / TILE) for v in verts])
    add_torus(g, (c[0], y, mn[2] + 0.12), (0, 1, 0), 0.28, 0.07, seg=8, tseg=4)


def anchor_chain(d, G):
    g = G['wreck_debris']
    pts = d['pts']
    # resample the polyline as a smooth curve of links
    fine = []
    for k in range(len(pts) - 1):
        p0 = pts[max(0, k - 1)]
        p1, p2 = pts[k], pts[k + 1]
        p3 = pts[min(len(pts) - 1, k + 2)]
        for i in range(12):
            t = i / 12.0
            fine.append(tuple(0.5 * ((2 * p1[a]) + (-p0[a] + p2[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t * t
                                      + (-p0[a] + 3 * p1[a] - 3 * p2[a] + p3[a]) * t ** 3) for a in range(3)))
    fine.append(tuple(pts[-1]))
    link = 0.56
    acc, k = 0.0, 0
    for i in range(1, len(fine)):
        seg = vlen(vsub(fine[i], fine[i - 1]))
        acc += seg
        if acc >= link:
            acc = 0.0
            dirv = vnorm(vsub(fine[i], fine[i - 1]))
            ref = (0, 1, 0) if abs(dirv[1]) < 0.8 else (1, 0, 0)
            a = vnorm(vcross(ref, dirv))
            b = vcross(dirv, a)
            axis = a if k % 2 == 0 else b
            p = (fine[i][0], max(0.1, fine[i][1]), fine[i][2])
            # torus whose long direction follows the chain
            _link(g, p, axis, dirv)
            k += 1


def _link(g, c, axis, dirv, R=0.2, r=0.06, stretch=1.65):
    side = vcross(axis, dirv)
    verts, uvs, faces = [], [], []
    seg, tseg = 8, 4
    for i in range(seg + 1):
        ang = 2 * math.pi * i / seg
        rad = vadd(vmul(dirv, math.cos(ang) * stretch), vmul(side, math.sin(ang)))
        out = vnorm(vadd(vmul(dirv, math.cos(ang)), vmul(side, math.sin(ang))))
        for j in range(tseg + 1):
            t = 2 * math.pi * j / tseg
            verts.append(vadd(c, vadd(vmul(rad, R), vadd(vmul(out, r * math.cos(t)), vmul(axis, r * math.sin(t))))))
            uvs.append((i / seg, j / tseg * 0.2))
    for i in range(seg):
        for j in range(tseg):
            p = i * (tseg + 1) + j
            faces.append((p, p + 1, p + tseg + 2, p + tseg + 1))
    g.add(verts, faces, uvs, grow=1.2)


# ------------------------------------------------------------------ small fittings (visual only)
def skylight(d, G):
    g = G['wreck_hull']
    mn, mx = d['box']
    c = [(mn[i] + mx[i]) / 2 for i in range(3)]
    add_box(g, (mn[0], mn[1], mn[2]), (mx[0], mn[1] + 0.28, mx[2]), skip=('-y',))
    ridge = mx[1]
    add_box(g, (c[0] - 0.06, mn[1] + 0.28, mn[2]), (c[0] + 0.06, ridge, mx[2]))
    n = 6
    for k in range(n + 1):
        z = mn[2] + (mx[2] - mn[2]) * k / n
        for sx in (-1, 1):
            a = (c[0], ridge - 0.04, z)
            b = (c[0] + sx * (mx[0] - c[0] - 0.05), mn[1] + 0.3, z)
            mid = vmul(vadd(a, b), 0.5)
            half = vmul(vsub(b, a), 0.5)
            up = vnorm(vcross((0, 0, 1), half))
            add_obox(g, mid, half, vmul(up, 0.04 if sx > 0 else -0.04), (0, 0, 0.045 if sx > 0 else -0.045))
    # a few surviving panes, silted over
    for k in (0, 2, 3, 5):
        z0 = mn[2] + (mx[2] - mn[2]) * k / n + 0.05
        z1 = mn[2] + (mx[2] - mn[2]) * (k + 1) / n - 0.05
        sx = 1 if k % 2 == 0 else -1
        a = (c[0] + sx * 0.08, ridge - 0.09, z0)
        b = (c[0] + sx * (mx[0] - c[0] - 0.08), mn[1] + 0.3, z0)
        a2, b2 = (a[0], a[1], z1), (b[0], b[1], z1)
        if sx > 0:
            add_quad(g, b, b2, a2, a, silt=1.6, grow=0.4)
        else:
            add_quad(g, a, a2, b2, b, silt=1.6, grow=0.4)


def bunker_doors(d, G):
    g = G['wreck_interior']
    off = d['off']
    x = d['wall_x'] + off[0]
    y = d['y'] + off[1]
    for z in d['zs']:
        z = z + off[2]
        add_box(g, (x, y + 0.7, z - 0.55), (x + 0.07, y + 1.9, z + 0.55), skip=('-x',))
        add_box(g, (x + 0.07, y + 1.2, z - 0.08), (x + 0.16, y + 1.36, z + 0.08))
        for dz in (-0.42, 0.42):
            add_box(g, (x + 0.05, y + 1.75, z + dz - 0.07), (x + 0.11, y + 1.95, z + dz + 0.07))


def bell(d, G):
    g, brass = G['wreck_hull'], G['wreck_brass']
    p = d['pos']
    for sx in (-0.5, 0.5):
        add_box(g, (p[0] + sx - 0.06, p[1], p[2] - 0.06), (p[0] + sx + 0.06, p[1] + 1.55, p[2] + 0.06), skip=('-y',))
    add_box(g, (p[0] - 0.62, p[1] + 1.5, p[2] - 0.07), (p[0] + 0.62, p[1] + 1.63, p[2] + 0.07))
    top = (p[0], p[1] + 1.46, p[2])
    add_lathe(brass, top, (0, -1, 0), [(0.0, 0.0), (0.1, 0.02), (0.19, 0.12), (0.23, 0.32), (0.3, 0.5), (0.37, 0.56)], seg=12, grow=0.6)
    add_lathe(brass, top, (0, -1, 0), [(0.0, 0.05), (0.08, 0.07), (0.15, 0.15), (0.19, 0.33), (0.26, 0.5), (0.34, 0.56)], seg=12, grow=0.2)
    brass.f[-12 * 5:] = [f[::-1] for f in brass.f[-12 * 5:]]
    add_cyl(brass, (p[0], p[1] + 1.3, p[2]), (p[0] + 0.05, p[1] + 0.88, p[2]), 0.035, seg=5, grow=0.3)
    add_blob(brass, (p[0] + 0.05, p[1] + 0.8, p[2]), (0.07, 0.09, 0.07), seg=6, rings=3, rough=0.0, bottom=1.0, grow=0.3)


def bollards(d, G):
    g = G['wreck_hull']
    for p in d['pts']:
        add_box(g, (p[0] - 0.3, p[1], p[2] - 0.6), (p[0] + 0.3, p[1] + 0.08, p[2] + 0.6), skip=('-y',))
        for dz in (-0.33, 0.33):
            add_lathe(g, (p[0], p[1] + 0.08, p[2] + dz), (0, 1, 0), [(0.19, 0.0), (0.17, 0.5), (0.25, 0.56), (0.25, 0.66), (0.0, 0.7)], seg=9)


def pipe(d, G):
    g = G['wreck_machinery']
    pts = d['pts']
    add_tube(g, pts, d.get('r', 0.12), seg=7, grow=0.8)
    for k in d.get('flanges', range(1, len(pts) - 1)):
        dirv = vsub(pts[min(k + 1, len(pts) - 1)], pts[max(0, k - 1)])
        add_torus(g, pts[k], dirv, d.get('r', 0.12) + 0.03, 0.045, seg=8, tseg=4)
    for (k, up) in d.get('valves', ()):
        p = pts[k]
        r = d.get('r', 0.12)
        top = vadd(p, vmul(up, 0.55))
        add_cyl(g, p, top, 0.04, seg=5)
        add_torus(G['wreck_brass'], top, up, 0.22, 0.03, seg=10, tseg=4, grow=0.3)
        a, b = vnorm(vcross(up, (0.3, 0.5, 0.8))), None
        b = vcross(up, a)
        for v in (a, b):
            add_cyl(G['wreck_brass'], vsub(top, vmul(v, 0.21)), vadd(top, vmul(v, 0.21)), 0.018, seg=4, grow=0.3)


def ladder(d, G):
    g = G['wreck_interior']
    p0, p1 = d['p0'], d['p1']
    side = d['side']
    out = d.get('out', 0.12)
    n = vnorm(d['normal'])
    for sg in (-1, 1):
        a = vadd(vadd(p0, vmul(side, sg * 0.24)), vmul(n, out))
        b = vadd(vadd(p1, vmul(side, sg * 0.24)), vmul(n, out))
        add_cyl(g, a, b, 0.035, seg=4, sub=max(1, int(vlen(vsub(b, a)) / 1.5)), caps=(False, False))
    L = vlen(vsub(p1, p0))
    k = int(L / 0.42)
    rnd = random.Random(int(L * 100))
    for i in range(1, k):
        if rnd.random() < 0.12:
            continue
        c = vadd(vadd(p0, vmul(vsub(p1, p0), i / k)), vmul(n, out))
        add_cyl(g, vsub(c, vmul(side, 0.24)), vadd(c, vmul(side, 0.24)), 0.025, seg=4, caps=(False, False))


def rail(d, G):
    """Stanchions and what is left of the rails along a deck edge."""
    g = G['wreck_hull']
    pts = d['pts']
    rnd = random.Random(d.get('seed', 1))
    h = d.get('h', 1.1)
    posts = []
    for k in range(len(pts) - 1):
        a, b = pts[k], pts[k + 1]
        L = vlen(vsub(b, a))
        n = max(1, int(round(L / 1.7)))
        for i in range(n + (1 if k == len(pts) - 2 else 0)):
            posts.append(vadd(a, vmul(vsub(b, a), i / n)))
    alive = []
    for p in posts:
        if rnd.random() < d.get('gone', 0.25):
            alive.append(None)
            continue
        lean = (rnd.gauss(0, 0.06), 1.0, rnd.gauss(0, 0.06))
        hh = h * (1.0 if rnd.random() > 0.2 else rnd.uniform(0.4, 0.8))
        top = (p[0] + lean[0] * hh, p[1] + hh, p[2] + lean[2] * hh)
        add_cyl(g, p, top, 0.04, seg=4, caps=(False, True), grow=1.3)
        alive.append((p, top, hh))
    for i in range(len(alive) - 1):
        a, b = alive[i], alive[i + 1]
        if a is None or b is None or a[2] < h * 0.9 or b[2] < h * 0.9:
            continue
        for f in (1.0, 0.5):
            if rnd.random() < 0.45:
                continue
            pa = vadd(a[0], vmul(vsub(a[1], a[0]), f))
            pb = vadd(b[0], vmul(vsub(b[1], b[0]), f))
            mid = vadd(vmul(vadd(pa, pb), 0.5), (0, -0.07, 0))
            add_tube(g, [pa, mid, pb], 0.025, seg=4, caps=(False, False), grow=1.3)


def hawse(d, G):
    g = G['wreck_hull']
    p, n = d['pos'], vnorm(d['normal'])
    add_torus(g, p, n, 0.42, 0.13, seg=10, tseg=4, squash=1.35)
    add_disc(g, vadd(p, vmul(n, 0.02)), n, 0.4, seg=10, grow=0.0)


def boat_davit(d, G):
    g = G['wreck_hull']
    p, o = d['pos'], d['out']
    pts = [p, vadd(p, (0, 1.6, 0))]
    for i in range(1, 6):
        a = (math.pi / 2) * i / 5
        pts.append((p[0] + o[0] * 0.9 * (1 - math.cos(a)), p[1] + 1.6 + 0.9 * math.sin(a), p[2] + o[2] * 0.9 * (1 - math.cos(a))))
    add_tube(g, pts, [0.11, 0.1, 0.095, 0.09, 0.085, 0.08, 0.07], seg=6, grow=1.2)
    add_lathe(g, p, (0, 1, 0), [(0.2, 0.0), (0.2, 0.12), (0.11, 0.2)], seg=7)


def sealed_door(d, G):
    """The watertight door of the captain's cabin. Built relative to its hinge (the node origin)."""
    g, brass = G['door_sealed'], G['door_sealed_brass']
    w, h, t = d['w'], d['h'], 0.14
    # the door lies in the local Y (up) / Z plane, hinge on the edge z = 0
    def rounded(x):
        rr = 0.35
        pts = []
        for (cy, cz, a0) in ((rr, w - rr, -90), (h - rr, w - rr, 0), (h - rr, rr, 90), (rr, rr, 180)):
            for k in range(5):
                a = math.radians(a0 + 90 * k / 4)
                pts.append((x, cy + math.sin(a) * rr, cz + math.cos(a) * rr))
        return pts
    for x, flip in ((t / 2, False), (-t / 2, True)):
        ring = rounded(x)
        verts = [(x, h / 2, w / 2)] + ring
        uvs = [(v[2] / TILE, v[1] / TILE) for v in verts]
        faces = []
        for i in range(len(ring)):
            j = (i + 1) % len(ring)
            f = (0, 1 + i, 1 + j)
            faces.append(f[::-1] if not flip else f)
        g.add(verts, faces, uvs, grow=0.5)
    ra, rb = rounded(t / 2), rounded(-t / 2)
    verts = ra + rb
    n = len(ra)
    faces = []
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, n + j, n + i))
    g.add(verts, faces, [(v[2] / TILE, v[1] / TILE) for v in verts], grow=0.5)
    for sgn in (1, -1):
        x = sgn * t / 2
        # stiffening ribs, dogs and a handwheel on both faces
        for yy in (h * 0.3, h * 0.7):
            add_box(g, (min(x, x + sgn * 0.06), yy - 0.05, 0.25), (max(x, x + sgn * 0.06), yy + 0.05, w - 0.25), grow=0.5)
        for (yy, zz) in ((0.45, 0.2), (h / 2, 0.14), (h - 0.45, 0.2), (0.45, w - 0.2), (h / 2, w - 0.14), (h - 0.45, w - 0.2)):
            add_box(g, (min(x, x + sgn * 0.09), yy - 0.06, zz - 0.2), (max(x, x + sgn * 0.09), yy + 0.06, zz + 0.2), grow=0.4)
        hub = (x + sgn * 0.16, h / 2, w / 2)
        add_cyl(g, (x, h / 2, w / 2), hub, 0.06, seg=6, grow=0.3)
        add_torus(brass, hub, (1, 0, 0), 0.36, 0.04, seg=14, tseg=5, grow=0.3)
        for k in range(3):
            a = k * math.pi / 3
            v = (0, math.sin(a) * 0.36, math.cos(a) * 0.36)
            add_cyl(brass, vsub(hub, v), vadd(hub, v), 0.025, seg=4, grow=0.3)
    for yy in (0.5, h - 0.5):
        add_cyl(g, (0, yy - 0.16, -0.03), (0, yy + 0.16, -0.03), 0.07, seg=6, grow=0.4)


BUILDERS = dict(engine=engine, boiler=boiler, funnel=funnel, winch=winch, windlass=windlass,
                steering_gear=steering_gear, wheel_pedestal=wheel_pedestal, propeller=propeller, rudder=rudder,
                sternpost=sternpost, vent=vent, barrels=barrels, crates=crates, coil=coil, lumber=lumber,
                chain_pile=chain_pile, coal=coal, mast=mast, boom=boom, plate=plate, davit=davit, anchor=anchor,
                anchor_chain=anchor_chain, skylight=skylight, bunker_doors=bunker_doors, bell=bell, bollards=bollards,
                pipe=pipe, ladder=ladder, rail=rail, sealed_door=sealed_door, hawse=hawse, boat_davit=boat_davit)


def build_props(ship, G, log=print):
    done = {}
    for d in ship.props:
        fn = BUILDERS.get(d['kind'])
        if fn is None:
            log('[props] no builder for', d['kind'])
            continue
        fn(d, G)
        done[d['kind']] = done.get(d['kind'], 0) + 1
    return done
