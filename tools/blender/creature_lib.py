# Shared helpers for the creature scripts (gull.py, ghost_crab.py).
# Procedural mesh building with per-vertex skin weights, UV-space attribute rasteriser for
# texture painting, small noise library, armature + baked-clip animation, render checks, glTF export.
import bpy, math, os, sys, time, json, struct
import numpy as np
from mathutils import Vector, Matrix, Quaternion

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))


def log(*a):
    print('[creature]', *a, flush=True)


# ----------------------------------------------------------------------------- small math
def lerp(a, b, t):
    return a + (b - a) * t


def clamp01(x):
    return np.clip(x, 0.0, 1.0)


def sstep(a, b, x):
    t = np.clip((np.asarray(x, dtype=np.float64) - a) / (b - a + 1e-20), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def fsstep(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a + 1e-20)))
    return t * t * (3.0 - 2.0 * t)


def catmull(pts, t):
    """Catmull-Rom through a list of points (tuples / vectors), t in [0,1]."""
    n = len(pts)
    if n == 1:
        return np.array(pts[0], dtype=float)
    x = min(max(t, 0.0), 1.0) * (n - 1)
    i = min(int(math.floor(x)), n - 2)
    f = x - i
    p0 = np.array(pts[max(i - 1, 0)], dtype=float)
    p1 = np.array(pts[i], dtype=float)
    p2 = np.array(pts[i + 1], dtype=float)
    p3 = np.array(pts[min(i + 2, n - 1)], dtype=float)
    return 0.5 * ((2 * p1) + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (-p0 + 3 * p1 - 3 * p2 + p3) * f ** 3)


def curve1(keys, x):
    """Piecewise smooth 1D curve through (x, y) keys (monotone x), Catmull-Rom on y."""
    xs = [k[0] for k in keys]
    if x <= xs[0]:
        return keys[0][1]
    if x >= xs[-1]:
        return keys[-1][1]
    for i in range(len(xs) - 1):
        if xs[i] <= x <= xs[i + 1]:
            f = (x - xs[i]) / (xs[i + 1] - xs[i])
            y0 = keys[max(i - 1, 0)][1]
            y1 = keys[i][1]
            y2 = keys[i + 1][1]
            y3 = keys[min(i + 2, len(keys) - 1)][1]
            return 0.5 * ((2 * y1) + (-y0 + y2) * f + (2 * y0 - 5 * y1 + 4 * y2 - y3) * f * f + (-y0 + 3 * y1 - 3 * y2 + y3) * f ** 3)
    return keys[-1][1]


def rot_axis(axis, ang):
    return Matrix.Rotation(ang, 3, Vector(axis).normalized())


def RX(a):
    return Matrix.Rotation(a, 3, 'X')


def RY(a):
    return Matrix.Rotation(a, 3, 'Y')


def RZ(a):
    return Matrix.Rotation(a, 3, 'Z')


def mirror_rot(M):
    """Mirror a 3x3 rotation across the YZ plane (x -> -x)."""
    S = Matrix(((-1, 0, 0), (0, 1, 0), (0, 0, 1)))
    return S @ M @ S


def deg(a):
    return math.radians(a)


# ----------------------------------------------------------------------------- atlas
class Rect:
    def __init__(self, x, y, w, h, S, pad=3):
        self.x, self.y, self.w, self.h, self.S, self.pad = x, y, w, h, S, pad

    def uv(self, a, b):
        """a, b in 0..1 (b down in the image) -> uv with v up."""
        px = self.x + self.pad + a * (self.w - 2 * self.pad)
        py = self.y + self.pad + b * (self.h - 2 * self.pad)
        return (px / self.S, 1.0 - py / self.S)

    def sub(self, a0, b0, a1, b1, pad=None):
        return Rect(self.x + a0 * self.w, self.y + b0 * self.h, (a1 - a0) * self.w, (b1 - b0) * self.h, self.S,
                    self.pad if pad is None else pad)


# ----------------------------------------------------------------------------- mesh builder
class MeshBuilder:
    def __init__(self):
        self.P = []     # positions
        self.W = []     # dict bone -> weight
        self.F = []     # faces (tuples of vertex ids)
        self.UV = []    # per face list of uv
        self.AT = []    # per face list of attr 4-tuples
        self.PART = []  # per face part id
        self.PRIO = []  # per face paint priority

    def vert(self, p, w):
        self.P.append((float(p[0]), float(p[1]), float(p[2])))
        if isinstance(w, str):
            w = {w: 1.0}
        self.W.append(w)
        return len(self.P) - 1

    def face(self, idx, uv, part=0, attr=None, prio=0.0):
        self.F.append(tuple(idx))
        self.UV.append([tuple(u) for u in uv])
        if attr is None:
            attr = [(0.0, 0.0, 0.0, 0.0)] * len(idx)
        self.AT.append([tuple(a) + (0.0,) * (4 - len(a)) for a in attr])
        self.PART.append(part)
        self.PRIO.append(prio)

    def tri_count(self):
        return sum(len(f) - 2 for f in self.F)

    def grid(self, P, UVg, Wg, part=0, ATg=None, closed=False, outward='auto', prio=0.0, center=None, weld_first=False,
             weld_last=False, reuse_first=None):
        """Add a grid of quads. P[i][j] positions (rows i, columns j); UVg[i][j] uv (when closed, UVg has one
        extra column for the seam); Wg[i][j] weights (or a single dict/str). outward: 'auto' (away from centroid),
        a vector (faces should point along it) or None (keep winding i->i+1, j->j+1).
        weld_first / weld_last: collapse the first / last row to a single vertex (fan)."""
        ni = len(P)
        nj = len(P[0])
        ids = []
        for i in range(ni):
            row = []
            collapse = (i == 0 and weld_first) or (i == ni - 1 and weld_last)
            if i == 0 and reuse_first is not None:
                ids.append(list(reuse_first))
                continue
            for j in range(nj):
                w = Wg if isinstance(Wg, (dict, str)) else Wg[i][j]
                if collapse and j > 0:
                    row.append(row[0])
                else:
                    row.append(self.vert(P[i][j], w))
            ids.append(row)
        ncol = nj if closed else nj - 1
        faces = []
        for i in range(ni - 1):
            for j in range(ncol):
                j2 = (j + 1) % nj
                ju = j + 1  # uv column (seam aware)
                quad = [ids[i][j], ids[i][j2], ids[i + 1][j2], ids[i + 1][j]]
                uvs = [UVg[i][j], UVg[i][ju], UVg[i + 1][ju], UVg[i + 1][j]]
                if ATg is not None:
                    ats = [ATg[i][j], ATg[i][ju], ATg[i + 1][ju], ATg[i + 1][j]]
                else:
                    ats = [(0, 0, 0, 0)] * 4
                # drop degenerate corners (fans)
                keep = []
                for k in range(4):
                    if quad[k] != quad[(k + 1) % 4]:
                        keep.append(k)
                if len(keep) < 3:
                    continue
                faces.append(([quad[k] for k in keep], [uvs[k] for k in keep], [ats[k] for k in keep]))
        flip = False
        if outward is not None and faces:
            if isinstance(outward, str):
                c = np.mean(np.array([p for row in P for p in row], dtype=float), axis=0) if center is None else np.array(center, dtype=float)
                s = 0.0
                for q, _, _ in faces:
                    pts = np.array([self.P[v] for v in q])
                    n = np.cross(pts[1] - pts[0], pts[2] - pts[0])
                    s += float(np.dot(n, pts.mean(axis=0) - c))
                flip = s < 0
            else:
                d = np.array(outward, dtype=float)
                s = 0.0
                for q, _, _ in faces:
                    pts = np.array([self.P[v] for v in q])
                    s += float(np.dot(np.cross(pts[1] - pts[0], pts[2] - pts[0]), d))
                flip = s < 0
        for q, uvs, ats in faces:
            if flip:
                q, uvs, ats = q[::-1], uvs[::-1], ats[::-1]
            self.face(q, uvs, part, ats, prio)
        return ids

    def build(self, name):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.P, [], self.F)
        mesh.update()
        uvl = mesh.uv_layers.new(name='UVMap')
        flat = np.array([c for f in self.UV for uv in f for c in uv], dtype=np.float32)
        uvl.data.foreach_set('uv', flat)
        mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
        mesh.update()
        if mesh.validate(verbose=False):
            log('WARNING mesh.validate changed the mesh', name)
        ob = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(ob)
        groups = {}
        for vi, w in enumerate(self.W):
            tot = sum(w.values())
            items = sorted(w.items(), key=lambda kv: -kv[1])[:4]
            tot = sum(v for _, v in items)
            for b, v in items:
                if v <= 1e-5:
                    continue
                g = groups.get(b)
                if g is None:
                    g = groups[b] = ob.vertex_groups.new(name=b)
                g.add([vi], v / tot, 'REPLACE')
        return ob


# ----------------------------------------------------------------------------- noise
def _hash(ix, iy, iz, seed):
    h = (ix.astype(np.uint32) * np.uint32(374761393) + iy.astype(np.uint32) * np.uint32(668265263)
         + iz.astype(np.uint32) * np.uint32(2147483647) + np.uint32(seed * 1013904223 & 0xFFFFFFFF))
    h = (h ^ (h >> np.uint32(13))) * np.uint32(1274126177)
    h = h ^ (h >> np.uint32(16))
    return (h & np.uint32(0xFFFFFF)).astype(np.float32) / np.float32(0xFFFFFF)


def vnoise2(x, y, seed=0):
    x = np.asarray(x, dtype=np.float32)
    y = np.asarray(y, dtype=np.float32)
    ix = np.floor(x)
    iy = np.floor(y)
    fx = x - ix
    fy = y - iy
    fx = fx * fx * (3 - 2 * fx)
    fy = fy * fy * (3 - 2 * fy)
    ix = ix.astype(np.int64)
    iy = iy.astype(np.int64)
    z = np.zeros_like(ix)
    a = _hash(ix, iy, z, seed)
    b = _hash(ix + 1, iy, z, seed)
    c = _hash(ix, iy + 1, z, seed)
    d = _hash(ix + 1, iy + 1, z, seed)
    return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy


def vnoise3(x, y, z, seed=0):
    x = np.asarray(x, dtype=np.float32)
    y = np.asarray(y, dtype=np.float32)
    z = np.asarray(z, dtype=np.float32)
    ix = np.floor(x)
    iy = np.floor(y)
    iz = np.floor(z)
    fx = x - ix
    fy = y - iy
    fz = z - iz
    fx = fx * fx * (3 - 2 * fx)
    fy = fy * fy * (3 - 2 * fy)
    fz = fz * fz * (3 - 2 * fz)
    ix = ix.astype(np.int64)
    iy = iy.astype(np.int64)
    iz = iz.astype(np.int64)
    out = 0
    for dz in (0, 1):
        a = _hash(ix, iy, iz + dz, seed)
        b = _hash(ix + 1, iy, iz + dz, seed)
        c = _hash(ix, iy + 1, iz + dz, seed)
        d = _hash(ix + 1, iy + 1, iz + dz, seed)
        v = (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy
        out = out + v * (fz if dz else (1 - fz))
    return out


def fbm2(x, y, octaves=4, seed=0, gain=0.5, lac=2.03):
    s = 0
    a = 1.0
    tot = 0
    for o in range(octaves):
        s = s + a * vnoise2(x, y, seed + o * 17)
        tot += a
        a *= gain
        x = x * lac
        y = y * lac
    return s / tot


def fbm3(x, y, z, octaves=4, seed=0, gain=0.5, lac=2.03):
    s = 0
    a = 1.0
    tot = 0
    for o in range(octaves):
        s = s + a * vnoise3(x, y, z, seed + o * 17)
        tot += a
        a *= gain
        x = x * lac
        y = y * lac
        z = z * lac
    return s / tot


def worley2(x, y, seed=0, jitter=1.0):
    """Returns (F1, F2, cell random) for 2D cellular noise."""
    x = np.asarray(x, dtype=np.float32)
    y = np.asarray(y, dtype=np.float32)
    ix = np.floor(x).astype(np.int64)
    iy = np.floor(y).astype(np.int64)
    f1 = np.full(x.shape, 9.0, dtype=np.float32)
    f2 = np.full(x.shape, 9.0, dtype=np.float32)
    cid = np.zeros(x.shape, dtype=np.float32)
    z = np.zeros_like(ix)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            cx = ix + dx
            cy = iy + dy
            px = cx + 0.5 + (_hash(cx, cy, z, seed) - 0.5) * jitter
            py = cy + 0.5 + (_hash(cx, cy, z, seed + 7) - 0.5) * jitter
            d = np.sqrt((px - x) ** 2 + (py - y) ** 2)
            r = _hash(cx, cy, z, seed + 13)
            closer = d < f1
            f2 = np.where(closer, f1, np.minimum(f2, d))
            cid = np.where(closer, r, cid)
            f1 = np.where(closer, d, f1)
    return f1, f2, cid


def blur(img, sigma):
    if sigma <= 0:
        return img
    r = max(1, int(math.ceil(sigma * 2.5)))
    xs = np.arange(-r, r + 1)
    k = np.exp(-xs * xs / (2 * sigma * sigma))
    k /= k.sum()
    out = np.zeros_like(img, dtype=np.float32)
    for i, w in zip(xs, k):
        out += np.roll(img, i, axis=0) * w
    out2 = np.zeros_like(out)
    for i, w in zip(xs, k):
        out2 += np.roll(out, i, axis=1) * w
    return out2


# ----------------------------------------------------------------------------- UV rasteriser
class Bake:
    """Rasterises the builder's faces into UV space: per texel part id, rest position, normal, attr."""

    def __init__(self, mb, ob, S):
        self.S = S
        t0 = time.time()
        mesh = ob.data
        nv = len(mesh.vertices)
        vn = np.zeros(nv * 3, dtype=np.float32)
        mesh.vertices.foreach_get('normal', vn)
        vn = vn.reshape(nv, 3)
        P = np.array(mb.P, dtype=np.float32)
        self.part = np.full((S, S), -1, dtype=np.int16)
        self.pos = np.zeros((S, S, 3), dtype=np.float32)
        self.nrm = np.zeros((S, S, 3), dtype=np.float32)
        self.attr = np.zeros((S, S, 4), dtype=np.float32)
        order = sorted(range(len(mb.F)), key=lambda i: mb.PRIO[i])
        for fi in order:
            f = mb.F[fi]
            uv = mb.UV[fi]
            at = mb.AT[fi]
            part = mb.PART[fi]
            for k in range(1, len(f) - 1):
                tri = (0, k, k + 1)
                x = [uv[t][0] * S - 0.5 for t in tri]
                y = [(1.0 - uv[t][1]) * S - 0.5 for t in tri]
                x0 = max(int(math.floor(min(x))) - 1, 0)
                x1 = min(int(math.ceil(max(x))) + 1, S - 1)
                y0 = max(int(math.floor(min(y))) - 1, 0)
                y1 = min(int(math.ceil(max(y))) + 1, S - 1)
                if x1 < x0 or y1 < y0:
                    continue
                den = (y[1] - y[2]) * (x[0] - x[2]) + (x[2] - x[1]) * (y[0] - y[2])
                if abs(den) < 1e-12:
                    continue
                gx, gy = np.meshgrid(np.arange(x0, x1 + 1, dtype=np.float32), np.arange(y0, y1 + 1, dtype=np.float32))
                w0 = ((y[1] - y[2]) * (gx - x[2]) + (x[2] - x[1]) * (gy - y[2])) / den
                w1 = ((y[2] - y[0]) * (gx - x[2]) + (x[0] - x[2]) * (gy - y[2])) / den
                w2 = 1.0 - w0 - w1
                eps = -0.6 / max(1.0, math.sqrt(abs(den)))  # slightly conservative
                m = (w0 >= eps) & (w1 >= eps) & (w2 >= eps)
                if not m.any():
                    continue
                w0 = np.clip(w0[m], 0, 1)
                w1 = np.clip(w1[m], 0, 1)
                w2 = np.clip(w2[m], 0, 1)
                ws = w0 + w1 + w2
                w0, w1, w2 = w0 / ws, w1 / ws, w2 / ws
                yy = gy[m].astype(np.int32)
                xx = gx[m].astype(np.int32)
                v = [f[t] for t in tri]
                self.part[yy, xx] = part
                self.pos[yy, xx] = w0[:, None] * P[v[0]] + w1[:, None] * P[v[1]] + w2[:, None] * P[v[2]]
                self.nrm[yy, xx] = w0[:, None] * vn[v[0]] + w1[:, None] * vn[v[1]] + w2[:, None] * vn[v[2]]
                a = [np.array(at[t], dtype=np.float32) for t in tri]
                self.attr[yy, xx] = w0[:, None] * a[0] + w1[:, None] * a[1] + w2[:, None] * a[2]
        self.mask = self.part >= 0
        n = np.linalg.norm(self.nrm, axis=2, keepdims=True)
        self.nrm = self.nrm / np.maximum(n, 1e-8)
        # metres per texel along x / y (for normal-map strength)
        dpx = np.linalg.norm(np.roll(self.pos, -1, axis=1) - np.roll(self.pos, 1, axis=1), axis=2) * 0.5
        dpy = np.linalg.norm(np.roll(self.pos, -1, axis=0) - np.roll(self.pos, 1, axis=0), axis=2) * 0.5
        okx = self.mask & np.roll(self.mask, -1, axis=1) & np.roll(self.mask, 1, axis=1) & \
            (np.roll(self.part, -1, axis=1) == self.part) & (np.roll(self.part, 1, axis=1) == self.part)
        oky = self.mask & np.roll(self.mask, -1, axis=0) & np.roll(self.mask, 1, axis=0) & \
            (np.roll(self.part, -1, axis=0) == self.part) & (np.roll(self.part, 1, axis=0) == self.part)
        med = float(np.median(dpx[okx])) if okx.any() else 1e-4
        self.mpt_x = np.where(okx & (dpx > med * 0.1) & (dpx < med * 10), dpx, med).astype(np.float32)
        self.mpt_y = np.where(oky & (dpy > med * 0.1) & (dpy < med * 10), dpy, med).astype(np.float32)
        self.mpt_x = blur(self.mpt_x, 2.0)
        self.mpt_y = blur(self.mpt_y, 2.0)
        log('bake raster %d faces in %.1fs, coverage %.1f%%' % (len(mb.F), time.time() - t0, 100.0 * self.mask.mean()))

    def dilate(self, arrs, iters=12):
        """Edge-extend a list of arrays (H,W) or (H,W,C) from the mask into empty texels."""
        mask = self.mask.copy()
        arrs = [a.copy() for a in arrs]
        for _ in range(iters):
            if mask.all():
                break
            newmask = mask.copy()
            acc = [np.zeros_like(a, dtype=np.float32) for a in arrs]
            cnt = np.zeros(mask.shape, dtype=np.float32)
            for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
                m = np.roll(np.roll(mask, dy, axis=0), dx, axis=1)
                cnt += m
                for a, ac in zip(arrs, acc):
                    sh = np.roll(np.roll(a, dy, axis=0), dx, axis=1)
                    if a.ndim == 3:
                        ac += sh * m[:, :, None]
                    else:
                        ac += sh * m
            fill = (~mask) & (cnt > 0)
            for a, ac in zip(arrs, acc):
                if a.ndim == 3:
                    a[fill] = ac[fill] / cnt[fill][:, None]
                else:
                    a[fill] = ac[fill] / cnt[fill]
            newmask |= fill
            mask = newmask
        return arrs

    def normal_from_height(self, H, strength=1.0):
        dHdx = (np.roll(H, -1, axis=1) - np.roll(H, 1, axis=1)) * 0.5 / self.mpt_x
        dHdy = (np.roll(H, -1, axis=0) - np.roll(H, 1, axis=0)) * 0.5 / self.mpt_y
        nx = -dHdx * strength
        ny = dHdy * strength
        nz = np.ones_like(nx)
        l = np.sqrt(nx * nx + ny * ny + nz * nz)
        return np.stack([nx / l, ny / l, nz / l], axis=2)


def cavity_ao(H, mpt, radius_px=6.0, strength=1.0):
    """Cheap AO from a height map: darker where the surface is below its blurred neighbourhood."""
    b = blur(H, radius_px)
    d = (b - H) / (mpt * radius_px)
    return np.clip(1.0 - strength * np.clip(d, 0, None), 0.0, 1.0)


def srgb_to_lin(c):
    c = np.asarray(c, dtype=np.float32)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def hexcol(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)], dtype=np.float32)


def save_image(name, arr, path, colorspace='sRGB'):
    """arr: (H,W,3|4) float 0..1, row 0 = top. Returns the bpy image (file backed)."""
    arr = np.clip(arr, 0.0, 1.0).astype(np.float32)
    h, w = arr.shape[:2]
    if arr.shape[2] == 3:
        arr = np.concatenate([arr, np.ones((h, w, 1), dtype=np.float32)], axis=2)
    old = bpy.data.images.get(name)
    if old:
        bpy.data.images.remove(old)
    img = bpy.data.images.new(name, w, h, alpha=False)
    img.colorspace_settings.name = colorspace
    img.pixels.foreach_set(np.flipud(arr).ravel())
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.filepath_raw = path
    img.file_format = 'PNG'
    img.save()
    img.pack()
    return img


def downscale(arr, f):
    h, w = arr.shape[:2]
    return arr.reshape(h // f, f, w // f, f, -1).mean(axis=(1, 3))


# ----------------------------------------------------------------------------- material
def gltf_output_group():
    g = bpy.data.node_groups.get('glTF Material Output')
    if g is None:
        g = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        g.interface.new_socket(name='Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
        g.nodes.new('NodeGroupInput')
    return g


def make_material(name, img_base, img_normal, img_orm, double_sided=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    tb = nt.nodes.new('ShaderNodeTexImage')
    tb.image = img_base
    nt.links.new(tb.outputs['Color'], bsdf.inputs['Base Color'])
    tn = nt.nodes.new('ShaderNodeTexImage')
    tn.image = img_normal
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(tn.outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    to = nt.nodes.new('ShaderNodeTexImage')
    to.image = img_orm
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(to.outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], bsdf.inputs['Roughness'])
    nt.links.new(sep.outputs['Blue'], bsdf.inputs['Metallic'])
    grp = nt.nodes.new('ShaderNodeGroup')
    grp.node_tree = gltf_output_group()
    nt.links.new(sep.outputs['Red'], grp.inputs['Occlusion'])
    mat.use_backface_culling = not double_sided
    return mat


# ----------------------------------------------------------------------------- armature + animation
def build_armature(name, bones):
    """bones: list of dict(name, parent, head, tail). Returns the armature object."""
    arm = bpy.data.armatures.new(name)
    ob = bpy.data.objects.new(name, arm)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT')
    for b in bones:
        eb = arm.edit_bones.new(b['name'])
        eb.head = b['head']
        eb.tail = b['tail']
        eb.roll = b.get('roll', 0.0)
        if b.get('parent'):
            eb.parent = arm.edit_bones[b['parent']]
            eb.use_connect = False
    bpy.ops.object.mode_set(mode='OBJECT')
    for pb in ob.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    return ob


def skin_to(mesh_ob, arm_ob):
    mesh_ob.parent = arm_ob
    mod = mesh_ob.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm_ob


class Pose(dict):
    """bone -> dict(rot=Matrix3 (armature axes, carried by the parent), loc=Vector (same axes), scale=(x,y,z) bone-local)."""

    def rot(self, bone, M):
        self.setdefault(bone, {})['rot'] = M
        return self

    def loc(self, bone, v):
        self.setdefault(bone, {})['loc'] = Vector(v)
        return self

    def scale(self, bone, s):
        if isinstance(s, (int, float)):
            s = (s, s, s)
        self.setdefault(bone, {})['scale'] = s
        return self

    def mul(self, bone, M):
        d = self.setdefault(bone, {})
        d['rot'] = M @ d['rot'] if 'rot' in d else M
        return self


class Animator:
    def __init__(self, arm_ob, fps):
        self.arm = arm_ob
        self.fps = fps
        self.R = {b.name: b.matrix_local.to_3x3() for b in arm_ob.data.bones}
        self.clips = []  # (name, action, nframes, loop)
        self.prevq = {}
        arm_ob.animation_data_create()
        bpy.context.scene.render.fps = fps

    def apply(self, pose):
        for pb in self.arm.pose.bones:
            d = pose.get(pb.name, {})
            R = self.R[pb.name]
            Ri = R.inverted()
            D = d.get('rot')
            q = (Ri @ D @ R).to_quaternion() if D is not None else Quaternion()
            pq = self.prevq.get(pb.name)
            if pq is not None and pq.dot(q) < 0:
                q = -q
            self.prevq[pb.name] = q.copy()
            pb.rotation_quaternion = q
            l = d.get('loc')
            pb.location = (Ri @ l) if l is not None else Vector((0, 0, 0))
            s = d.get('scale')
            pb.scale = Vector(s) if s is not None else Vector((1, 1, 1))

    def bake(self, name, nframes, func, loop):
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        ad = self.arm.animation_data
        ad.action = act
        self.prevq = {}
        for f in range(nframes + 1):
            t = f / nframes
            if loop and f == nframes:
                t = 0.0
            pose = func(t)
            self.apply(pose)
            for pb in self.arm.pose.bones:
                pb.keyframe_insert('rotation_quaternion', frame=f)
                pb.keyframe_insert('location', frame=f)
                pb.keyframe_insert('scale', frame=f)
        self.clips.append((name, act, nframes, loop))
        log('clip %s: %d frames (%.3fs)%s' % (name, nframes, nframes / self.fps, ' loop' if loop else ''))
        return act

    def use(self, name):
        ad = self.arm.animation_data
        for n, act, nf, loop in self.clips:
            if n == name:
                ad.action = act
                try:
                    if act.slots and ad.action_slot is None:
                        ad.action_slot = act.slots[0]
                except Exception:
                    pass
                return nf
        raise KeyError(name)

    def rest(self):
        self.arm.animation_data.action = None
        for pb in self.arm.pose.bones:
            pb.rotation_quaternion = Quaternion()
            pb.location = Vector((0, 0, 0))
            pb.scale = Vector((1, 1, 1))

    def to_nla(self):
        ad = self.arm.animation_data
        ad.action = None
        for n, act, nf, loop in self.clips:
            tr = ad.nla_tracks.new()
            tr.name = n
            st = tr.strips.new(n, 0, act)
            st.name = n
            tr.mute = True
        self.rest()


def bone_world(arm_ob, bone, local=(0, 0, 0)):
    """World position of a bone-local point in the current pose (depsgraph evaluated)."""
    dg = bpy.context.evaluated_depsgraph_get()
    ev = arm_ob.evaluated_get(dg)
    return ev.matrix_world @ ev.pose.bones[bone].matrix @ Vector(local)


# ----------------------------------------------------------------------------- scene / render
def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.unit_settings.system = 'METRIC'
    return sc


def setup_cycles(res=(768, 768), samples=64):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'METAL'
        prefs.get_devices()
        for d in prefs.devices:
            d.use = (d.type == 'METAL')
        sc.cycles.device = 'GPU'
    except Exception as e:
        log('GPU setup failed, CPU render:', e)
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 6
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'PNG'
    sc.render.use_persistent_data = True
    sc.view_settings.view_transform = 'AgX'
    try:
        sc.view_settings.look = 'AgX - Medium High Contrast'
    except Exception:
        pass
    sc.render.film_transparent = False


def setup_world(sun_elev=22.0, sun_az=140.0, strength=0.12, sun_strength=3.6):
    sc = bpy.context.scene
    w = bpy.data.worlds.new('sky')
    sc.world = w
    w.use_nodes = True
    nt = w.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputWorld')
    bg = nt.nodes.new('ShaderNodeBackground')
    sky = nt.nodes.new('ShaderNodeTexSky')
    try:
        sky.sky_type = 'MULTIPLE_SCATTERING'
    except Exception:
        pass
    sky.sun_disc = False
    sky.sun_elevation = math.radians(sun_elev)
    sky.sun_rotation = math.radians(sun_az)
    bg.inputs['Strength'].default_value = strength
    nt.links.new(sky.outputs[0], bg.inputs['Color'])
    nt.links.new(bg.outputs[0], out.inputs['Surface'])
    # explicit sun lamp (soft dawn sun), direction matched to the sky
    sd = bpy.data.lights.new('sun', 'SUN')
    sd.energy = sun_strength
    sd.angle = math.radians(1.2)
    sd.color = (1.0, 0.86, 0.70)
    so = bpy.data.objects.new('sun', sd)
    sc.collection.objects.link(so)
    el = math.radians(sun_elev)
    az = math.radians(sun_az)
    # sky sun_rotation is measured clockwise from +Y; light points along -Z of the object
    d = Vector((math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el)))
    so.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    return so


def make_sand(size=30.0):
    me = bpy.data.meshes.new('sand')
    s = size
    me.from_pydata([(-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0)], [], [(0, 1, 2, 3)])
    ob = bpy.data.objects.new('sand', me)
    bpy.context.scene.collection.objects.link(ob)
    mat = bpy.data.materials.new('sand')
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    n1 = nt.nodes.new('ShaderNodeTexNoise')
    n1.inputs['Scale'].default_value = 1400.0
    n1.inputs['Detail'].default_value = 3.0
    n2 = nt.nodes.new('ShaderNodeTexNoise')
    n2.inputs['Scale'].default_value = 18.0
    n2.inputs['Detail'].default_value = 5.0
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.3
    ramp.color_ramp.elements[0].color = (0.30, 0.245, 0.175, 1)
    ramp.color_ramp.elements[1].position = 0.75
    ramp.color_ramp.elements[1].color = (0.50, 0.43, 0.33, 1)
    nt.links.new(tc.outputs['Object'], n1.inputs['Vector'])
    nt.links.new(tc.outputs['Object'], n2.inputs['Vector'])
    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'FLOAT'
    mix.inputs[0].default_value = 0.35
    nt.links.new(n1.outputs['Fac'], mix.inputs[2])
    nt.links.new(n2.outputs['Fac'], mix.inputs[3])
    nt.links.new(mix.outputs[0], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.6
    bump.inputs['Distance'].default_value = 0.0006
    nt.links.new(n1.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    bsdf.inputs['Roughness'].default_value = 0.85
    me.materials.append(mat)
    return ob


def make_camera(name='cam', lens=50.0):
    cd = bpy.data.cameras.new(name)
    cd.lens = lens
    cd.clip_start = 0.005
    cd.clip_end = 500
    co = bpy.data.objects.new(name, cd)
    bpy.context.scene.collection.objects.link(co)
    bpy.context.scene.camera = co
    return co


def aim(cam, pos, target, lens=None, roll_up=(0, 0, 1)):
    cam.location = Vector(pos)
    d = Vector(target) - Vector(pos)
    q = d.to_track_quat('-Z', 'Y')
    cam.rotation_euler = q.to_euler()
    if lens:
        cam.data.lens = lens


def render_to(path):
    sc = bpy.context.scene
    os.makedirs(os.path.dirname(path), exist_ok=True)
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


def load_px(path):
    img = bpy.data.images.load(path, check_existing=False)
    w, h = img.size
    a = np.zeros(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    a = np.flipud(a.reshape(h, w, 4))
    bpy.data.images.remove(img)
    return a


def contact_sheet(paths, out, cols=2, scale=1.0):
    ims = [load_px(p) for p in paths]
    h, w = ims[0].shape[:2]
    if scale != 1.0:
        f = int(round(1 / scale))
        ims = [downscale(i[:h // f * f, :w // f * f], f) for i in ims]
        h, w = ims[0].shape[:2]
    rows = (len(ims) + cols - 1) // cols
    sheet = np.zeros((rows * h, cols * w, 4), dtype=np.float32)
    sheet[..., 3] = 1
    for k, im in enumerate(ims):
        r, c = divmod(k, cols)
        sheet[r * h:(r + 1) * h, c * w:(c + 1) * w] = im
    img = bpy.data.images.new('sheet', cols * w, rows * h, alpha=False)
    img.colorspace_settings.name = 'sRGB'
    img.pixels.foreach_set(np.flipud(sheet).ravel())
    img.filepath_raw = out
    img.file_format = 'JPEG'
    bpy.context.scene.render.image_settings.quality = 90
    img.save()
    bpy.data.images.remove(img)


# ----------------------------------------------------------------------------- export
def export_glb(path, objects, quality=88, meshopt=True, webp=True):
    for o in bpy.context.scene.objects:
        o.select_set(False)
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    os.makedirs(os.path.dirname(path), exist_ok=True)
    kw = dict(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
              export_animations=True, export_animation_mode='NLA_TRACKS', export_force_sampling=True,
              export_frame_step=1, export_anim_slide_to_zero=True, export_optimize_animation_size=False,
              export_skins=True, export_influence_nb=4, export_all_influences=False, export_morph=False,
              export_tangents=False, export_cameras=False, export_lights=False, export_extras=False,
              export_rest_position_armature=True, export_reset_pose_bones=True, export_def_bones=False,
              export_image_format='WEBP' if webp else 'AUTO', export_image_quality=quality,
              export_meshopt_compression_enable=meshopt, export_texcoords=True, export_normals=True,
              export_materials='EXPORT', export_vertex_color='NONE')
    bpy.ops.export_scene.gltf(**kw)
    return os.path.getsize(path)


def glb_json(path):
    with open(path, 'rb') as f:
        data = f.read()
    magic, ver, length = struct.unpack('<III', data[:12])
    clen, ctype = struct.unpack('<II', data[12:20])
    return json.loads(data[20:20 + clen].decode('utf8'))


def glb_summary(path):
    j = glb_json(path)
    out = {'bytes': os.path.getsize(path), 'extensionsUsed': j.get('extensionsUsed'),
           'meshes': [m.get('name') for m in j.get('meshes', [])],
           'animations': [], 'nodes': len(j.get('nodes', [])), 'skins': [len(s['joints']) for s in j.get('skins', [])],
           'images': [(i.get('name'), i.get('mimeType')) for i in j.get('images', [])],
           'materials': j.get('materials')}
    acc = j.get('accessors', [])
    for a in j.get('animations', []):
        tmax = 0.0
        for s in a['samplers']:
            tmax = max(tmax, acc[s['input']].get('max', [0])[0])
        out['animations'].append((a.get('name'), round(tmax, 4), len(a['channels'])))
    tris = 0
    for m in j.get('meshes', []):
        for p in m['primitives']:
            tris += acc[p['indices']]['count'] // 3
    out['triangles'] = tris
    return out
