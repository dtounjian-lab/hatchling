"""Geometry accumulation, noise and primitives for the wreck. Pure Python, ship local coordinates
(+X port, +Y up, +Z bow). Faces are wound counter clockwise seen from outside. Hard edges never share
vertices, so every mesh can be shaded smooth and carry per vertex colours."""
import math

TILE = 4.0   # world units covered by one repeat of the tiling textures


class Geo:
    def __init__(self, name):
        self.name = name
        self.v = []
        self.uv = []
        self.f = []
        self.bias = []     # per vertex (silt multiplier, growth multiplier)

    def add(self, verts, faces, uvs=None, silt=1.0, grow=1.0):
        base = len(self.v)
        self.v.extend(verts)
        if uvs is None:
            uvs = [(0.0, 0.0)] * len(verts)
        self.uv.extend(uvs)
        self.bias.extend([(silt, grow)] * len(verts))
        for f in faces:
            self.f.append(tuple(base + i for i in f))
        return base

    def tri_count(self):
        return sum(len(f) - 2 for f in self.f)


# ------------------------------------------------------------------ vector helpers
def vadd(a, b):
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def vsub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def vmul(a, s):
    return (a[0] * s, a[1] * s, a[2] * s)


def vdot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def vcross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def vlen(a):
    return math.sqrt(vdot(a, a))


def vnorm(a):
    n = vlen(a) or 1.0
    return (a[0] / n, a[1] / n, a[2] / n)


def frame_of(d):
    """Two unit vectors perpendicular to d."""
    d = vnorm(d)
    ref = (0.0, 1.0, 0.0) if abs(d[1]) < 0.9 else (1.0, 0.0, 0.0)
    a = vnorm(vcross(ref, d))
    b = vcross(d, a)
    return a, b


# ------------------------------------------------------------------ noise
def _h(i, j, seed):
    n = (i * 374761393 + j * 668265263 + seed * 1442695041) & 0xffffffff
    n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
    return ((n ^ (n >> 16)) & 0xffff) / 65535.0


def vnoise(x, y, seed=0):
    """Smooth value noise in -1..1."""
    xi, yi = math.floor(x), math.floor(y)
    fx, fy = x - xi, y - yi
    fx = fx * fx * (3 - 2 * fx)
    fy = fy * fy * (3 - 2 * fy)
    a = _h(xi, yi, seed)
    b = _h(xi + 1, yi, seed)
    c = _h(xi, yi + 1, seed)
    d = _h(xi + 1, yi + 1, seed)
    return 2.0 * (a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy) - 1.0


def fbm(x, y, seed=0, octaves=3):
    s, amp, tot = 0.0, 1.0, 0.0
    for o in range(octaves):
        s += amp * vnoise(x, y, seed + o * 17)
        tot += amp
        x, y, amp = x * 2.03 + 11.1, y * 2.03 + 7.3, amp * 0.5
    return s / tot


def noise3(p, scale, seed=0):
    return (fbm(p[0] * scale, p[1] * scale + p[2] * scale * 0.61, seed, 2)
            + fbm(p[2] * scale + 3.1, p[1] * scale * 0.7 - p[0] * scale * 0.43, seed + 5, 2)) * 0.5


def smooth(a, b, x):
    if b == a:
        return 0.0 if x < a else 1.0
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


# ------------------------------------------------------------------ primitives
def quad_uv(p, n):
    """Planar UV from the dominant axis of the normal."""
    ax = max(range(3), key=lambda i: abs(n[i]))
    if ax == 0:
        return (p[2] / TILE, p[1] / TILE)
    if ax == 1:
        return (p[0] / TILE, p[2] / TILE)
    return (p[0] / TILE, p[1] / TILE)


def add_quad(geo, a, b, c, d, sub=(1, 1), **kw):
    """Quad a,b,c,d (ccw from outside), optionally subdivided so vertex colours have something to hold."""
    n = vnorm(vcross(vsub(b, a), vsub(d, a)))
    nu, nv = sub
    verts, uvs, faces = [], [], []
    for j in range(nv + 1):
        t = j / nv
        for i in range(nu + 1):
            s = i / nu
            p0 = vadd(a, vmul(vsub(b, a), s))
            p1 = vadd(d, vmul(vsub(c, d), s))
            p = vadd(p0, vmul(vsub(p1, p0), t))
            verts.append(p)
            uvs.append(quad_uv(p, n))
    for j in range(nv):
        for i in range(nu):
            k = j * (nu + 1) + i
            faces.append((k, k + 1, k + nu + 2, k + nu + 1))
    geo.add(verts, faces, uvs, **kw)


def add_box(geo, mn, mx, skip=(), sub=1.6, **kw):
    """Axis aligned box. skip: faces to leave out, any of '-x +x -y +y -z +z'."""
    x0, y0, z0 = mn
    x1, y1, z1 = mx

    def s(a, b):
        return max(1, int(round(abs(b - a) / sub)))
    if '+x' not in skip:
        add_quad(geo, (x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (s(z0, z1), s(y0, y1)), **kw)
    if '-x' not in skip:
        add_quad(geo, (x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0), (s(z0, z1), s(y0, y1)), **kw)
    if '+y' not in skip:
        add_quad(geo, (x0, y1, z0), (x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (s(z0, z1), s(x0, x1)), **kw)
    if '-y' not in skip:
        add_quad(geo, (x0, y0, z1), (x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (s(z0, z1), s(x0, x1)), **kw)
    if '+z' not in skip:
        add_quad(geo, (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1), (s(x0, x1), s(y0, y1)), **kw)
    if '-z' not in skip:
        add_quad(geo, (x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0), (s(x0, x1), s(y0, y1)), **kw)


def add_obox(geo, c, ax, ay, az, **kw):
    """Oriented box: centre c, half-extent vectors ax, ay, az (right handed)."""
    def P(i, j, k):
        return (c[0] + i * ax[0] + j * ay[0] + k * az[0], c[1] + i * ax[1] + j * ay[1] + k * az[1],
                c[2] + i * ax[2] + j * ay[2] + k * az[2])
    add_quad(geo, P(1, -1, 1), P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), **kw)
    add_quad(geo, P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1), **kw)
    add_quad(geo, P(-1, 1, -1), P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), **kw)
    add_quad(geo, P(-1, -1, 1), P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), **kw)
    add_quad(geo, P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), **kw)
    add_quad(geo, P(1, -1, -1), P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1), **kw)


def add_tube(geo, pts, radii, seg=10, caps=(True, True), squash=None, rings_uv=1.0, inside=False, **kw):
    """Surface of revolution swept along a polyline. radii: one radius per point (or a number).
    squash = (axis vector, factor) flattens the section. inside=True flips it (for the bore of a pipe)."""
    if not isinstance(radii, (list, tuple)):
        radii = [radii] * len(pts)
    n = len(pts)
    verts, uvs, faces = [], [], []
    length = 0.0
    prev_a = None
    for k in range(n):
        if k == 0:
            d = vsub(pts[1], pts[0])
        elif k == n - 1:
            d = vsub(pts[-1], pts[-2])
        else:
            d = vadd(vnorm(vsub(pts[k], pts[k - 1])), vnorm(vsub(pts[k + 1], pts[k])))
        d = vnorm(d)
        if prev_a is None:
            a, b = frame_of(d)
        else:
            a = vnorm(vsub(prev_a, vmul(d, vdot(prev_a, d))))
            b = vcross(d, a)
        prev_a = a
        if k > 0:
            length += vlen(vsub(pts[k], pts[k - 1]))
        r = radii[k]
        for i in range(seg + 1):
            ang = 2 * math.pi * i / seg
            o = vadd(vmul(a, math.cos(ang) * r), vmul(b, math.sin(ang) * r))
            if squash:
                sa, sf = squash
                o = vsub(o, vmul(sa, vdot(o, sa) * (1.0 - sf)))
            verts.append(vadd(pts[k], o))
            uvs.append((i / seg * max(1, round(2 * math.pi * max(r, 0.05) / TILE * rings_uv * 2)) / 2.0, length / TILE))
    for k in range(n - 1):
        for i in range(seg):
            p = k * (seg + 1) + i
            q = (p, p + seg + 1, p + seg + 2, p + 1)
            faces.append(q[::-1] if not inside else q)
    geo.add(verts, faces, uvs, **kw)
    for end, on in ((0, caps[0]), (n - 1, caps[1])):
        if not on or radii[end] < 1e-4:
            continue
        ring = [verts[end * (seg + 1) + i] for i in range(seg)]
        c = pts[end]
        cv = [c] + ring
        cuv = [quad_uv(p, (0, 0, 1)) for p in cv]
        cf = []
        for i in range(seg):
            j = (i + 1) % seg
            tri = (0, 1 + i, 1 + j) if end == 0 else (0, 1 + j, 1 + i)
            cf.append(tri[::-1] if not inside else tri)
        geo.add(cv, cf, cuv, **kw)


def add_cyl(geo, p0, p1, r, seg=10, sub=1, **kw):
    pts = [vadd(p0, vmul(vsub(p1, p0), i / sub)) for i in range(sub + 1)]
    add_tube(geo, pts, r, seg, **kw)


def add_lathe(geo, base, axis, profile, seg=12, **kw):
    """Revolve profile [(radius, height), ...] about axis starting at base. Open ended."""
    axis = vnorm(axis)
    a, b = frame_of(axis)
    verts, uvs, faces = [], [], []
    run = 0.0
    for k, (r, h) in enumerate(profile):
        if k:
            run += math.hypot(r - profile[k - 1][0], h - profile[k - 1][1])
        for i in range(seg + 1):
            ang = 2 * math.pi * i / seg
            verts.append(vadd(vadd(base, vmul(axis, h)), vadd(vmul(a, math.cos(ang) * r), vmul(b, math.sin(ang) * r))))
            uvs.append((i / seg, run / TILE))
    for k in range(len(profile) - 1):
        for i in range(seg):
            p = k * (seg + 1) + i
            faces.append((p + 1, p + seg + 2, p + seg + 1, p))
    geo.add(verts, faces, uvs, **kw)


def add_torus(geo, c, axis, R, r, seg=14, tseg=6, arc=(0.0, 1.0), squash=1.0, **kw):
    axis = vnorm(axis)
    a, b = frame_of(axis)
    verts, uvs, faces = [], [], []
    n = seg
    closed = arc[1] - arc[0] >= 0.999
    for i in range(n + 1):
        ang = 2 * math.pi * (arc[0] + (arc[1] - arc[0]) * i / n)
        rad = vadd(vmul(a, math.cos(ang)), vmul(b, math.sin(ang) * squash))
        for j in range(tseg + 1):
            t = 2 * math.pi * j / tseg
            verts.append(vadd(c, vadd(vmul(rad, R + r * math.cos(t)), vmul(axis, r * math.sin(t)))))
            uvs.append((i / n * max(1.0, round(2 * math.pi * R / TILE * 2) / 2.0), j / tseg * 0.25))
    for i in range(n):
        for j in range(tseg):
            p = i * (tseg + 1) + j
            faces.append((p, p + tseg + 1, p + tseg + 2, p + 1))
    geo.add(verts, faces, uvs, **kw)
    return closed


def add_disc(geo, c, axis, r, seg=12, r_in=0.0, **kw):
    axis = vnorm(axis)
    a, b = frame_of(axis)
    verts, uvs, faces = [], [], []
    for i in range(seg):
        ang = 2 * math.pi * i / seg
        d = vadd(vmul(a, math.cos(ang)), vmul(b, math.sin(ang)))
        verts.append(vadd(c, vmul(d, r)))
        verts.append(vadd(c, vmul(d, r_in)))
    for v in verts:
        uvs.append(quad_uv(v, axis))
    for i in range(seg):
        j = (i + 1) % seg
        if r_in > 1e-5:
            faces.append((2 * i, 2 * j, 2 * j + 1, 2 * i + 1))
        else:
            faces.append((2 * i, 2 * j, 2 * i + 1))
    geo.add(verts, faces, uvs, **kw)


def add_blob(geo, c, radii, seg=10, rings=5, rough=0.2, seed=0, bottom=0.0, **kw):
    """A lumpy dome (coal heap, chain heap, silt). bottom = fraction of the sphere cut off below."""
    verts, uvs, faces = [], [], []
    for j in range(rings + 1):
        phi = (math.pi / 2) * (1 - j / rings) if bottom <= 0 else math.pi * (0.5 - (0.5 + bottom * 0.5) * j / rings)
        for i in range(seg + 1):
            th = 2 * math.pi * i / seg
            d = (math.cos(phi) * math.cos(th), math.sin(phi), math.cos(phi) * math.sin(th))
            k = 1.0 + rough * fbm(d[0] * 2.1 + seed, d[2] * 2.1 + d[1] * 1.7, seed, 2)
            p = (c[0] + d[0] * radii[0] * k, c[1] + d[1] * radii[1] * k, c[2] + d[2] * radii[2] * k)
            verts.append(p)
            uvs.append((p[0] / TILE, p[2] / TILE))
    for j in range(rings):
        for i in range(seg):
            p = j * (seg + 1) + i
            faces.append((p, p + 1, p + seg + 2, p + seg + 1))
    geo.add(verts, faces, uvs, **kw)
