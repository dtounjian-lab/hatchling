"""Dune vegetation meshes: cabbage palms, coconut palm, sea grape, saw palmetto, dune grass.

Vertex color R is the wind sway weight (0 at the base, 1 at the tips).
"""
import math

import numpy as np

from .core import Mesh, vnorm, rng, smooth_normals, rot_z
from .plants_tex import FAN, fan_len

GOLD = math.radians(137.508)
Z = np.array([0.0, 0.0, 1.0])


def _dir(az, el):
    return np.array([math.cos(el) * math.cos(az), math.cos(el) * math.sin(az), math.sin(el)])


def _rot_about(v, axis, ang):
    axis = vnorm(axis)
    return v * math.cos(ang) + np.cross(axis, v) * math.sin(ang) + axis * np.dot(axis, v) * (1 - math.cos(ang))


def fan_blade(mesh, R, lay, origin, fwd, right, size, arch, fold, droop, sway, center, nang=12,
              rings=(0.34, 0.62, 0.84, 1.04), span_scale=1.0, nblend=0.4):
    """Folded fan frond. size = (lateral m, forward m) per uv unit. sway = (at hub, at tips)."""
    f = vnorm(fwd)
    r = vnorm(right - f * np.dot(right, f))
    u = np.cross(r, f)
    span = lay["span"] * span_scale
    th = np.linspace(-span, span, nang + 1)
    L = fan_len(th, lay)
    hx, hy = lay["hast"]
    sref = max(fan_len(0.0, lay) * size[1], 1e-6)
    kappa = arch / sref
    verts = [np.asarray(origin, dtype=np.float64)]
    uvl = [(hx, hy)]
    sw = [sway[0]]
    for rho in rings:
        a = rho * L * np.sin(th) * size[0]
        s = rho * L * np.cos(th) * size[1]
        sp = np.maximum(s, 0.0)
        if abs(kappa) > 1e-6:
            fpos = np.where(s > 0, np.sin(kappa * sp) / kappa, s)
            upos = -(1 - np.cos(kappa * sp)) / kappa
        else:
            fpos, upos = s, np.zeros_like(s)
        us = np.cos(kappa * sp)[:, None] * u + np.sin(kappa * sp)[:, None] * f
        P = (origin + r * (a * math.cos(fold))[:, None] + f * fpos[:, None] + u * upos[:, None]
             + us * (np.abs(a) * math.sin(fold))[:, None])
        k = max((rho - 0.45) / 0.55, 0.0)
        P[:, 2] -= droop * k * k * (0.55 + 0.45 * np.abs(np.sin(th)))
        verts.extend(P)
        ru = min(rho, 1.04)
        uvl.extend(zip(hx + ru * L * np.sin(th), hy + ru * L * np.cos(th)))
        sw.extend([sway[0] + (sway[1] - sway[0]) * min(rho, 1.0)] * (nang + 1))
    verts = np.array(verts)
    n1 = nang + 1
    tris = []
    for j in range(nang):
        tris.append((0, 1 + j + 1, 1 + j))
    for i in range(len(rings) - 1):
        b0 = 1 + i * n1
        b1 = 1 + (i + 1) * n1
        for j in range(nang):
            a_, b_, c_, d_ = b0 + j, b1 + j, b1 + j + 1, b0 + j + 1
            tris.append((a_, c_, b_))
            tris.append((a_, d_, c_))
    tris = np.array(tris)
    n = smooth_normals(verts, tris)
    out = vnorm(verts - np.asarray(center) + np.array([0, 0, 0.25]))
    n = vnorm(n * (1 - nblend) + out * nblend)
    col = np.zeros((len(verts), 3))
    col[:, 0] = sw
    mesh.add(verts, tris, R.uvs(np.clip(np.array(uvl), 0, 1)), color=col, normals=n)


def _trunk_boots(m, atlas, path, radii, z0, z1, r, dens=20.0, sway_top=0.12):
    """Old leaf bases sticking out of the trunk between heights z0 and z1."""
    Rb = atlas["boot"]
    H = path[-1, 2]
    n = int((z1 - z0) * dens)
    for k in range(n):
        f = (k + r.rand() * 0.6) / n
        z = z0 + (z1 - z0) * f
        ctr = np.array([np.interp(z, path[:, 2], path[:, 0]), np.interp(z, path[:, 2], path[:, 1]), z])
        rad = np.interp(z, path[:, 2], radii)
        az = k * GOLD + r.rand() * 0.3
        out = np.array([math.cos(az), math.sin(az), 0.0])
        keep = 0.25 + 0.75 * f  # lower boots are broken short
        if r.rand() > 0.35 + 0.65 * f:
            continue
        ln = (0.22 + 0.26 * r.rand()) * keep + (0.25 * r.rand() if f > 0.8 else 0.0)
        tilt = math.radians(28 + 22 * r.rand())
        d = out * math.sin(tilt) + Z * math.cos(tilt)
        p0 = ctr + out * (rad * 0.82) - Z * 0.04
        p1 = p0 + d * ln * 0.55 + out * 0.01
        p2 = p0 + d * ln
        sw = sway_top * (z / H) ** 2
        m.tube([p0, p1, p2], [0.075, 0.06, 0.03], 3, Rb, uvr=(0, 0, 1, 1), caps=(False, True), up=out,
               squash=0.42, color=(sw, 0, 0), phase=math.pi / 2)


def build_sabal(atlas, name, seed, h_trunk, boot_len, lean, n_fronds, blade=1.7, n_dead=12):
    m = Mesh(name)
    r = rng(seed)
    Rt = atlas["sabal_trunk"]
    zs = np.linspace(0, 1, 15)
    wob = 0.05 * (np.sin(zs * 5 + seed) - math.sin(seed)) * zs
    path = np.stack([lean[0] * zs ** 1.7 + wob, lean[1] * zs ** 1.7 + 0.6 * wob, h_trunk * zs], 1)
    zb = h_trunk - boot_len
    z = path[:, 2]
    radii = np.interp(z, [0, 0.25, 0.7, max(zb - 0.3, 0.8), zb + 0.4, h_trunk - 0.3, h_trunk],
                      [0.25, 0.20, 0.175, 0.165, 0.20, 0.23, 0.20])
    vs = np.clip(0.5 + (z - zb) / 10.0, 0.01, 0.99)
    sway_t = 0.12 * (z / h_trunk) ** 2
    col = np.stack([sway_t, np.zeros_like(z), np.zeros_like(z)], 1)
    m.tube(path, radii, 10, Rt, uvr=(0, 0, 1, 1), vs=vs, color=col, caps=(False, True))
    _trunk_boots(m, atlas, path, radii, max(zb, 0.3), h_trunk - 0.1, r)
    top = path[-1]
    center = top + np.array([0, 0, 0.45])
    Rp = atlas["petiole"]
    # living fronds: newest upright in the middle, oldest drooping under the crown
    for i in range(n_fronds):
        a = i / (n_fronds - 1.0)
        az = i * GOLD + (r.rand() - 0.5) * 0.5
        el = math.radians(80 - 122 * a ** 0.95 + (r.rand() - 0.5) * 16)
        d0 = _dir(az, el)
        lp = (0.75 + 0.55 * a + 0.25 * r.rand()) * blade / 1.7
        base = top + np.array([math.cos(az), math.sin(az), 0]) * 0.13 + Z * (0.45 - 0.5 * a)
        sag = (0.05 + 0.30 * a * a) * lp
        t = np.linspace(0, 1, 4)[:, None]
        pp = base + d0 * lp * t - Z * sag * t * t
        fwd = vnorm(d0 * lp - Z * sag * 2.0)
        right = np.array([math.sin(az), -math.cos(az), 0.0])
        right = _rot_about(right, fwd, (r.rand() - 0.5) * 0.7)
        s0 = 0.14 + 0.1 * a
        pc = np.zeros((4, 3))
        pc[:, 0] = s0 + (0.3 - s0) * t[:, 0]
        m.tube(pp, [0.034, 0.028, 0.024, 0.02], 3, Rp, uvr=(0, 0.05, 1, 0.95), color=pc, up=np.cross(fwd, right),
               squash=0.6)
        young = a < 0.12
        bl = blade * (0.72 + 0.1 * r.rand() if young else 0.9 + 0.2 * r.rand())
        arch = math.radians(25 if young else 62 + 40 * r.rand())
        fold = math.radians(62 if young else 20 + 20 * r.rand())
        droop = (0.02 if young else 0.10 + 0.22 * a + 0.10 * r.rand()) * bl
        old = a > 0.78 and r.rand() < 0.75
        Rf = atlas["sabal_fan_old" if old else "sabal_fan"]
        fan_blade(m, Rf, FAN["sabal"], pp[-1], fwd, right, (bl, bl), arch, fold, droop, (0.3, 1.0), center,
                  rings=(0.34, 0.68, 1.04))
    # dead fronds hang against the trunk
    Rd = atlas["sabal_dead"]
    for i in range(n_dead):
        az = i * GOLD * 1.7 + r.rand()
        el = math.radians(-58 - 22 * r.rand())
        d0 = _dir(az, el)
        base = top + np.array([math.cos(az), math.sin(az), 0]) * 0.16 - Z * (0.05 + 0.25 * r.rand())
        lp = 0.55 + 0.5 * r.rand()
        tip = base + d0 * lp
        m.tube([base, tip], [0.028, 0.02], 3, atlas["boot"], uvr=(0, 0, 1, 1), color=(0.12, 0, 0), squash=0.6)
        fwd = vnorm(d0 * 0.35 - Z)
        right = np.array([math.sin(az), -math.cos(az), 0.0])
        fan_blade(m, Rd, FAN["dead"], tip, fwd, right, (0.62, 1.25 + 0.3 * r.rand()), math.radians(-12),
                  math.radians(38 + 20 * r.rand()), 0.0, (0.25, 0.8), center - Z * 1.0, nang=4,
                  rings=(0.4, 0.75, 1.04), nblend=0.25)
    # arching flower and fruit stalks
    Ri = atlas["inflorescence"]
    for i in range(3):
        az = i * 2.2 + seed + r.rand()
        el = math.radians(20 + 25 * r.rand())
        d0 = _dir(az, el)
        side = np.array([math.sin(az), -math.cos(az), 0.0])
        L = 1.9 + 0.5 * r.rand()
        base = top + Z * 0.2
        rows = []
        for k in range(5):
            t = k / 4.0
            p = base + d0 * L * t - Z * (0.9 * t * t * L * 0.55)
            w = 0.45 * (0.25 + 0.75 * min(t * 2.0, 1.0))
            rows.append([p - side * w, p + side * w])
        P = np.array(rows)
        UV = np.array([[[0.0, k / 4.0], [1.0, k / 4.0]] for k in range(5)])
        cc = np.zeros((5, 2, 3))
        cc[:, :, 0] = np.linspace(0.3, 1.0, 5)[:, None]
        m.grid(P, UV, Ri, color=cc, normals=np.broadcast_to(vnorm(d0 + Z), (5, 2, 3)))
    return m


def build_coconut(atlas, name, seed=7, n_fronds=24):
    m = Mesh(name)
    r = rng(seed)
    Rt = atlas["coco_trunk"]
    from .core import catmull
    ctrl = np.array([[0, 0, 0], [0.55, -0.12, 1.3], [1.35, -0.3, 3.1], [2.05, -0.45, 4.9], [2.45, -0.52, 6.5]])
    path = catmull(ctrl, 20)
    z = path[:, 2]
    radii = np.interp(z, [0, 0.3, 0.9, 3.0, 6.0, 6.5], [0.30, 0.24, 0.165, 0.14, 0.125, 0.15])
    col = np.zeros((len(z), 3))
    col[:, 0] = 0.15 * (z / z[-1]) ** 2
    m.tube(path, radii, 10, Rt, uvr=(0, 0.01, 1, 0.99), color=col, caps=(False, True))
    top = path[-1]
    axis = vnorm(path[-1] - path[-3])
    center = top + axis * 0.5
    Rp = atlas["petiole"]
    ns = 15
    for i in range(n_fronds):
        a = i / (n_fronds - 1.0)
        az = i * GOLD + (r.rand() - 0.5) * 0.4
        el0 = math.radians(76 - 118 * a ** 0.9 + (r.rand() - 0.5) * 12)
        Lf = (3.3 + 1.1 * r.rand()) * (0.75 if a < 0.1 else 1.0)
        bend = math.radians(50 + 55 * a + 20 * r.rand())
        h = np.array([math.sin(az), -math.cos(az), 0.0])
        out = np.array([math.cos(az), math.sin(az), 0.0])
        s = np.linspace(0, 1, ns + 1)
        el = el0 - bend * s ** 1.35
        T = np.cos(el)[:, None] * out + np.sin(el)[:, None] * Z
        pts = top + axis * 0.25 + out * 0.1 + np.concatenate([[np.zeros(3)], np.cumsum(T[:-1] * (Lf / ns), axis=0)])
        up = np.cross(h, T)
        tw0 = math.radians((r.rand() - 0.5) * 150) * (0.4 + 0.6 * a)
        tw = tw0 * s ** 1.6
        rt = h * np.cos(tw)[:, None] + up * np.sin(tw)[:, None]
        upt = -h * np.sin(tw)[:, None] + up * np.cos(tw)[:, None]
        sway = 0.25 + 0.75 * s
        pc = np.zeros((ns + 1, 3))
        pc[:, 0] = sway
        m.tube(pts, np.linspace(0.04, 0.007, ns + 1), 3, Rp, uvr=(0, 0.05, 1, 0.95), color=pc, up=up[0], squash=0.7)
        old = a > 0.8 and r.rand() < 0.7
        Rf = atlas["coco_frond_old" if old else "coco_frond"]
        w = 0.95
        k0 = 2  # bare petiole before the first leaflets
        d1 = math.radians(16 + 22 * a + 10 * r.rand())
        d2 = d1 + math.radians(22 + 14 * r.rand())
        uu = (s[k0:] - s[k0]) / (1 - s[k0])
        for sgn in (-1.0, 1.0):
            dd1 = np.radians(np.degrees(d1) + 25 * s[k0:])[:, None]
            dd2 = np.radians(np.degrees(d2) + 30 * s[k0:])[:, None]
            v1 = sgn * rt[k0:] * np.cos(dd1) - upt[k0:] * np.sin(dd1)
            v2 = sgn * rt[k0:] * np.cos(dd2) - upt[k0:] * np.sin(dd2)
            P0 = pts[k0:]
            P1 = P0 + v1 * (0.5 * w)
            P2 = P1 + v2 * (0.5 * w) - Z * 0.08
            P = np.stack([P0, P1, P2], axis=1)
            UV = np.stack([np.stack([uu, np.zeros_like(uu)], 1), np.stack([uu, np.full_like(uu, 0.5)], 1),
                           np.stack([uu, np.ones_like(uu)], 1)], axis=1)
            cc = np.zeros(P.shape)
            cc[:, 0, 0] = sway[k0:]
            cc[:, 1, 0] = np.minimum(sway[k0:] + 0.1, 1)
            cc[:, 2, 0] = np.minimum(sway[k0:] + 0.2, 1)
            vv = P.reshape(-1, 3)
            nn = np.broadcast_to(upt[k0:, None, :], P.shape).reshape(-1, 3)
            outn = vnorm(vv - center + Z * 0.3)
            nn = vnorm(nn * 0.6 + outn * 0.4)
            m.grid(P, UV, Rf, color=cc, flip=(sgn > 0), normals=nn)
    # coconuts under the crown
    Rc = atlas["coconut"]
    for i in range(7):
        az = i * 0.9 + 0.4 * r.rand()
        c = top + axis * 0.05 + np.array([math.cos(az), math.sin(az), 0]) * (0.2 + 0.05 * r.rand()) - Z * (0.05 + 0.18 * r.rand())
        rad = 0.105 + 0.03 * r.rand()
        prof = [(rad * math.sin(t), -rad * 1.15 * math.cos(t)) for t in np.linspace(0.05, math.pi - 0.05, 5)]
        m.lathe(prof, 6, Rc, origin=c, color=(0.2, 0, 0))
    return m


def _crooked(r, start, d0, length, nseg, crook, lift=0.0):
    pts = [np.asarray(start, dtype=np.float64)]
    d = vnorm(d0)
    for i in range(nseg):
        d = vnorm(d + (r.rand(3) - 0.5) * crook + Z * lift)
        pts.append(pts[-1] + d * (length / nseg))
    return np.array(pts), d


def build_seagrape(atlas, name, seed, height, spread, n_stems=6, n_anchor=44, cards_per=14, singles=240):
    """Wind-pruned mound of round leaves on crooked stems. Seaward side (-Y) is lower."""
    m = Mesh(name)
    r = rng(seed)
    Rb = atlas["grape_bark"]
    ex, ey = spread * 0.5, spread * 0.42
    ph = r.rand(3) * 6.28

    def dome(az, sel):
        """Point on the lumpy canopy surface for azimuth az and sin(elevation) sel."""
        cel = math.sqrt(max(1 - sel * sel, 0))
        lump = 1.0 + 0.16 * math.sin(3 * az + ph[0]) + 0.10 * math.sin(5 * az + ph[1]) + 0.08 * math.sin(7 * sel + ph[2])
        p = np.array([ex * cel * math.cos(az), ey * cel * math.sin(az), height * sel]) * lump
        k = 0.70 + 0.36 * min(max((p[1] + ey) / (2 * ey), 0), 1)  # salt pruning
        p[2] *= k
        nrm = vnorm(np.array([cel * math.cos(az) / ex, cel * math.sin(az) / ey, sel / height]))
        return p, nrm

    anchors = []
    for i in range(n_anchor):
        az = i * GOLD + r.rand() * 0.4
        sel = 0.10 + 0.90 * ((i + 0.5) / n_anchor) ** 0.8
        p, nrm = dome(az, sel)
        p = p * (0.80 + 0.14 * r.rand())
        if i % 6 == 5:   # a few sprigs reach past the mound so the outline is not a smooth dome
            p = p * (1.16 + 0.12 * r.rand())
        p[2] = max(p[2], 0.35)
        anchors.append([p, nrm])
    # main stems run to the highest anchors in each sector, the rest hang off them
    stems = []
    for si in range(n_stems):
        az = si * 2 * math.pi / n_stems + (r.rand() - 0.5) * 0.6
        tgt, _ = dome(az, 0.55 + 0.4 * r.rand())
        tgt = tgt * 0.72
        start = np.array([math.cos(az), math.sin(az), 0]) * (0.05 + 0.12 * r.rand())
        n = 7
        t = np.linspace(0, 1, n)[:, None]
        mid = start + (tgt - start) * 0.5 + np.array([math.cos(az), math.sin(az), 0]) * 0.45 * spread * 0.2 - Z * 0.25 * height
        pts = (1 - t) ** 2 * start + 2 * t * (1 - t) * mid + t * t * tgt
        pts[1:-1] += (r.rand(n - 2, 3) - 0.5) * 0.30
        pts[:, 2] = np.maximum(pts[:, 2], 0.05 * np.arange(n))
        rad = np.linspace(0.085, 0.03, n) * (0.85 + 0.35 * r.rand())
        cc = np.zeros((n, 3))
        cc[:, 0] = np.linspace(0, 0.4, n)
        m.tube(pts, rad, 5, Rb, uvr=(0, 0, 1, 1), color=cc)
        stems.append((pts, rad))
    allp = np.concatenate([s_[0][2:] for s_ in stems])
    allr = np.concatenate([s_[1][2:] for s_ in stems])
    for (p, nrm) in anchors:
        dd = np.linalg.norm(allp - p, axis=1)
        k = int(np.argmin(dd))
        b0 = allp[k]
        midp = (b0 + p) * 0.5 + (r.rand(3) - 0.5) * 0.3 * min(dd[k], 1.0) + Z * 0.08
        cc = np.zeros((3, 3))
        cc[:, 0] = (0.35, 0.5, 0.65)
        m.tube([b0, midp, p], [min(allr[k] * 0.7, 0.03), 0.018, 0.009], 3, Rb, uvr=(0, 0, 1, 0.5), color=cc)
    # dark opaque inner shell so the shrub is dense and sky does not show through
    Rd = atlas["grape_dense"]
    na, ne = 10, 4
    Ps = np.zeros((ne + 1, na + 1, 3))
    UVs = np.zeros((ne + 1, na + 1, 2))
    Ns = np.zeros((ne + 1, na + 1, 3))
    for i in range(ne + 1):
        sel = 0.03 + 0.97 * i / ne
        for j in range(na + 1):
            az = 2 * math.pi * j / na
            q, qn = dome(az, min(sel, 0.999))
            Ps[i, j] = q * 0.70
            Ns[i, j] = qn
            UVs[i, j] = ((j / na * 3.0) % 1.0001, i / ne)
    cs = np.zeros((ne + 1, na + 1, 3))
    cs[:, :, 0] = np.linspace(0.1, 0.55, ne + 1)[:, None]
    for j in range(na):  # one strip per azimuth step keeps the wrapped u range inside the region
        uu = np.array([[[0.0, i / ne], [1.0, i / ne]] for i in range(ne + 1)])
        m.grid(Ps[:, j:j + 2], uu, Rd, color=cs[:, j:j + 2], normals=Ns[:, j:j + 2], flip=True)
    ctr = np.array([0, 0, height * 0.25])
    reach = max(float(np.linalg.norm(a_[0])) for a_ in anchors) + 0.3
    names = ["grape_cluster_a", "grape_cluster_b", "grape_cluster_c"]
    for (p, nrm) in anchors:
        t1 = vnorm(np.cross(nrm, Z + 1e-3))
        t2 = np.cross(nrm, t1)
        n = int(round(cards_per * (0.8 + 0.4 * r.rand())))
        for k in range(n):
            a_, rr = r.rand() * 6.28, 0.62 * math.sqrt(r.rand())
            pos = p + t1 * math.cos(a_) * rr + t2 * math.sin(a_) * rr + nrm * (r.rand() - 0.6) * 0.34
            pos[2] = max(pos[2], 0.20 + 0.1 * r.rand())
            outw = vnorm(pos - ctr)
            cn = vnorm(nrm * 0.8 + (r.rand(3) - 0.5) * 1.1 + Z * 0.2)
            upv = vnorm(outw * 0.35 + Z * 0.55 + (r.rand(3) - 0.5) * 1.0)
            upv = vnorm(upv - cn * np.dot(upv, cn))
            sd = np.cross(upv, cn)
            sz = 0.50 + 0.16 * r.rand()
            base = pos - upv * sz * 0.5
            P = [base - sd * sz * 0.5, base + sd * sz * 0.5, base + sd * sz * 0.5 + upv * sz, base - sd * sz * 0.5 + upv * sz]
            sw = float(np.clip(0.2 + 0.8 * np.linalg.norm(pos) / reach, 0, 0.92))
            col = [(sw - 0.1, 0, 0), (sw - 0.1, 0, 0), (min(sw + 0.08, 1), 0, 0), (min(sw + 0.08, 1), 0, 0)]
            nn = vnorm(cn * 0.4 + nrm * 0.6)
            m.quad(P, atlas[names[r.randint(0, 3)]], color=col, normals=[nn] * 4)
    for k in range(singles):
        p, nrm = anchors[r.randint(0, len(anchors))]
        t1 = vnorm(np.cross(nrm, Z + 1e-3))
        t2 = np.cross(nrm, t1)
        a_, rr = r.rand() * 6.28, 0.6 * math.sqrt(r.rand())
        pos = p + t1 * math.cos(a_) * rr + t2 * math.sin(a_) * rr + nrm * (0.02 + 0.12 * r.rand())
        pos[2] = max(pos[2], 0.15)
        cn = vnorm(nrm + (r.rand(3) - 0.5) * 1.5)
        upv = vnorm(Z * 0.6 + nrm * 0.5 + (r.rand(3) - 0.5) * 1.2)
        upv = vnorm(upv - cn * np.dot(upv, cn))
        sd = np.cross(upv, cn)
        sz = 0.17 + 0.07 * r.rand()
        P = [pos - sd * sz * 0.5, pos + sd * sz * 0.5, pos + sd * sz * 0.5 + upv * sz, pos - sd * sz * 0.5 + upv * sz]
        Rl = atlas["grape_leaf_red" if r.rand() < 0.16 else "grape_leaf_green"]
        sw = float(np.clip(0.3 + 0.8 * np.linalg.norm(pos) / reach, 0, 1))
        m.quad(P, Rl, color=(sw, 0, 0), normals=[vnorm(cn * 0.5 + nrm * 0.5)] * 4)
    return m


def build_palmetto(atlas, name, seed=31, n_fans=24):
    m = Mesh(name)
    r = rng(seed)
    Rp = atlas["petiole"]
    Rf = atlas["palmetto_fan"]
    lay = FAN["palmetto"]
    hubs = [np.array([0.0, 0.0, 0.05]), np.array([0.3, 0.12, 0.04]), np.array([-0.22, -0.24, 0.04]), np.array([0.05, 0.3, 0.04])]
    # creeping trunk, half buried
    m.tube([[-0.36, -0.32, -0.04], [-0.1, -0.1, 0.02], [0.14, 0.04, 0.03], [0.4, 0.14, -0.03]], [0.05, 0.07, 0.07, 0.05],
           5, atlas["boot"], uvr=(0, 0, 1, 0.5), caps=(True, True))
    center = np.array([0, 0, 0.3])
    for i in range(n_fans):
        hub = hubs[i % 4]
        a = i / (n_fans - 1.0)
        az = i * GOLD + (r.rand() - 0.5) * 0.6
        el = math.radians(84 - 66 * a ** 0.8 + (r.rand() - 0.5) * 14)
        d0 = _dir(az, el)
        lp = 0.28 + 0.34 * r.rand() + 0.14 * a
        t = np.linspace(0, 1, 3)[:, None]
        pp = hub + d0 * lp * t - Z * 0.05 * t * t
        pc = np.zeros((3, 3))
        pc[:, 0] = np.linspace(0.0, 0.4, 3)
        m.tube(pp, [0.013, 0.011, 0.009], 3, Rp, uvr=(0, 0.05, 1, 0.95), color=pc)
        fwd = vnorm(d0 * 0.75 + np.array([math.cos(az), math.sin(az), 0]) * 0.35 - Z * 0.12)
        right = _rot_about(np.array([math.sin(az), -math.cos(az), 0.0]), fwd, (r.rand() - 0.5) * 1.1)
        sz = 0.70 + 0.22 * r.rand()
        dead = a > 0.85 and r.rand() < 0.6
        fan_blade(m, atlas["sabal_fan_old"] if dead else Rf, FAN["sabal"] if dead else lay, pp[-1], fwd, right,
                  (sz * (0.55 if dead else 1.0), sz * (0.55 if dead else 1.0)), math.radians(14 + 14 * r.rand()),
                  math.radians(6 + 14 * r.rand()), 0.03 + 0.06 * a, (0.4, 1.0), center, nang=8, rings=(0.45, 0.8, 1.04),
                  nblend=0.3)
    return m


def build_grass(atlas, name, seed=5, n_cards=18, height=0.5):
    m = Mesh(name)
    r = rng(seed)
    for i in range(n_cards):
        seedy = i % 5 == 0
        R = atlas["grass_b" if seedy else "grass_a"]
        az = i * GOLD + (r.rand() - 0.5) * 0.5
        out = np.array([math.cos(az), math.sin(az), 0.0])
        side = np.array([-math.sin(az), math.cos(az), 0.0])
        rad = 0.02 + 0.07 * r.rand()
        base = out * rad
        h = height * ((1.0 if seedy else 0.72) + 0.2 * r.rand())
        lean = 0.08 + 0.35 * r.rand() * (0.5 if seedy else 1.0)
        w = 0.24
        rows = []
        for k in range(4):
            t = k / 3.0
            p = base + Z * (h * t * (1 - 0.18 * lean * t)) + out * (lean * h * t * t)
            rows.append([p - side * w * 0.5, p + side * w * 0.5])
        P = np.array(rows)
        UV = np.array([[[0.0, k / 3.0], [1.0, k / 3.0]] for k in range(4)])
        cc = np.zeros((4, 2, 3))
        cc[:, :, 0] = (np.linspace(0, 1, 4) ** 1.5)[:, None]
        nn = np.broadcast_to(vnorm(Z * 0.45 + out * 0.9), (4, 2, 3))
        m.grid(P, UV, R, color=cc, normals=nn)
    return m


def build_all(atlas):
    out = []
    out.append(build_sabal(atlas, "palm_sabal_a", 11, 5.9, 2.4, (0.25, -0.1), 46))
    out.append(build_sabal(atlas, "palm_sabal_b", 23, 4.2, 3.5, (-0.45, -0.2), 40, blade=1.55, n_dead=14))
    out.append(build_coconut(atlas, "palm_coconut"))
    out.append(build_seagrape(atlas, "sea_grape_a", 41, 2.45, 4.6, n_stems=6, n_anchor=52, cards_per=17, singles=280))
    out.append(build_seagrape(atlas, "sea_grape_b", 57, 1.9, 3.6, n_stems=5, n_anchor=48, cards_per=17, singles=260))
    out.append(build_palmetto(atlas, "saw_palmetto"))
    out.append(build_grass(atlas, "dune_grass_clump"))
    return out


ATLAS = dict(name="plants", alpha=True, double_sided=True)
