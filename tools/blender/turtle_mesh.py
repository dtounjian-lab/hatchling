# Mesh assembly (numpy) and the bridge to Blender meshes.
# All geometry is authored in glTF space: +Y up, +Z forward (the turtle's head end), +X to her left.
# Blender space is (x, -z, y), so the glTF exporter's "+Y up" puts everything back.
import numpy as np

import bpy

from turtle_util import normalize


def g2b(P):
    P = np.asarray(P)
    return np.stack([P[..., 0], -P[..., 2], P[..., 1]], axis=-1)


def b2g(P):
    P = np.asarray(P)
    return np.stack([P[..., 0], P[..., 2], -P[..., 1]], axis=-1)


class MeshBuilder:
    """Collects patches (grids of quads, fans) with per-vertex UVs and attributes, then welds positions."""

    def __init__(self, name):
        self.name = name
        self.P = []
        self.UV = []
        self.A = {}
        self.tris = []
        self.region = []
        self.n = 0

    def _add_verts(self, P, UV, attrs):
        P = np.asarray(P, dtype=np.float64).reshape(-1, 3)
        UV = np.asarray(UV, dtype=np.float64).reshape(-1, 2)
        base = self.n
        self.P.append(P)
        self.UV.append(UV)
        for k, v in (attrs or {}).items():
            v = np.asarray(v, dtype=np.float64)
            self.A.setdefault(k, []).append((base, v.reshape(len(P), -1)))
        self.n += len(P)
        return base

    def add_grid(self, P, UV, region=0, attrs=None, ref=None, flip=None, wrap_j=False):
        """P (n,m,3), UV (n,m,2). Orientation: faces point away from ref (a 3D point) unless flip is given."""
        P = np.asarray(P, dtype=np.float64)
        n, m = P.shape[:2]
        base = self._add_verts(P, UV, attrs)
        idx = base + np.arange(n * m).reshape(n, m)
        a = idx[:-1, :-1]
        b = idx[1:, :-1]
        c = idx[1:, 1:]
        d = idx[:-1, 1:]
        if wrap_j:
            raise NotImplementedError
        pa, pb, pc, pd = P[:-1, :-1], P[1:, :-1], P[1:, 1:], P[:-1, 1:]
        # split along the shorter diagonal
        dac = ((pa - pc) ** 2).sum(-1)
        dbd = ((pb - pd) ** 2).sum(-1)
        use_ac = dac <= dbd
        t1 = np.where(use_ac[..., None], np.stack([a, b, c], -1), np.stack([a, b, d], -1))
        t2 = np.where(use_ac[..., None], np.stack([a, c, d], -1), np.stack([b, c, d], -1))
        tris = np.concatenate([t1.reshape(-1, 3), t2.reshape(-1, 3)], axis=0)
        self._add_tris(tris, region, ref, flip)

    def add_tris(self, P, UV, tris, region=0, attrs=None, ref=None, flip=None):
        base = self._add_verts(P, UV, attrs)
        self._add_tris(base + np.asarray(tris, dtype=np.int64), region, ref, flip)

    def _add_tris(self, tris, region, ref, flip):
        if flip is None:
            allP = np.concatenate(self.P, axis=0)
            p0, p1, p2 = allP[tris[:, 0]], allP[tris[:, 1]], allP[tris[:, 2]]
            nrm = np.cross(p1 - p0, p2 - p0)
            cen = (p0 + p1 + p2) / 3.0
            r = np.zeros(3) if ref is None else np.asarray(ref, dtype=np.float64)
            flip = float((nrm * (cen - r)).sum()) < 0
        if flip:
            tris = tris[:, ::-1]
        self.tris.append(tris)
        self.region.append(np.full(len(tris), region, np.int32))

    def finish(self, weld_eps=1e-5):
        P = np.concatenate(self.P, axis=0)
        UV = np.concatenate(self.UV, axis=0)
        tris = np.concatenate(self.tris, axis=0)
        region = np.concatenate(self.region, axis=0)
        key = np.round(P / weld_eps).astype(np.int64)
        _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        inv = inv.reshape(-1)
        Pw = P[first]
        tw = inv[tris]
        ok = (tw[:, 0] != tw[:, 1]) & (tw[:, 1] != tw[:, 2]) & (tw[:, 0] != tw[:, 2])
        # drop slivers with (near) zero area
        a = np.cross(Pw[tw[:, 1]] - Pw[tw[:, 0]], Pw[tw[:, 2]] - Pw[tw[:, 0]])
        ok &= np.sqrt((a * a).sum(-1)) > 1e-10
        tris, tw, region = tris[ok], tw[ok], region[ok]
        attrs = {}
        for k, lst in self.A.items():
            dim = lst[0][1].shape[1]
            full = np.zeros((len(P), dim))
            for base, v in lst:
                full[base:base + len(v)] = v
            attrs[k] = full[tris]  # (T,3,dim)
        return MeshData(self.name, Pw, tw, UV[tris], region, attrs)


class MeshData:
    def __init__(self, name, P, tris, uv, region, attrs):
        self.name = name
        self.P = P          # (K,3) welded positions, glTF space
        self.tris = tris    # (T,3) into P
        self.uv = uv        # (T,3,2)
        self.region = region  # (T,)
        self.attrs = attrs  # name -> (T,3,dim)
        self.obj = None
        self.nrm = None     # (T,3,3) corner normals (glTF space)
        self.tan = None     # (T,3,3)
        self.sign = None    # (T,3)

    @property
    def ntris(self):
        return len(self.tris)

    def to_blender(self, sharp_deg=180.0, collection=None, uv1=None, uv1_scale=(1.0 / 3.0, 1.0)):
        me = bpy.data.meshes.new(self.name)
        me.from_pydata(g2b(self.P).tolist(), [], self.tris.tolist())
        me.update()
        uvl = me.uv_layers.new(name='UVMap')
        uvl.data.foreach_set('uv', self.uv.reshape(-1).astype(np.float32))
        if uv1 is not None and uv1 in self.attrs:
            l1 = me.uv_layers.new(name='UVParam')
            l1.data.foreach_set('uv', (self.attrs[uv1][..., :2] * np.array(uv1_scale)).reshape(-1).astype(np.float32))
            me.uv_layers.active = uvl
            uvl.active_render = True
        me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
        if sharp_deg < 179.9:
            me.set_sharp_from_angle(angle=np.radians(sharp_deg))
        me.update()
        ob = bpy.data.objects.new(self.name, me)
        (collection or bpy.context.scene.collection).objects.link(ob)
        self.obj = ob
        # read back shading frame exactly as the exporter will see it
        me.calc_tangents(uvmap='UVMap')
        nl = len(me.loops)
        nrm = np.zeros(nl * 3, np.float32)
        tan = np.zeros(nl * 3, np.float32)
        sg = np.zeros(nl, np.float32)
        vi = np.zeros(nl, np.int32)
        me.loops.foreach_get('normal', nrm)
        me.loops.foreach_get('tangent', tan)
        me.loops.foreach_get('bitangent_sign', sg)
        me.loops.foreach_get('vertex_index', vi)
        assert nl == self.ntris * 3 and np.array_equal(vi.reshape(-1, 3), self.tris), 'loop order changed'
        self.nrm = b2g(nrm.reshape(-1, 3)).reshape(-1, 3, 3).astype(np.float64)
        self.tan = b2g(tan.reshape(-1, 3)).reshape(-1, 3, 3).astype(np.float64)
        self.sign = sg.reshape(-1, 3).astype(np.float64)
        me.free_tangents()
        return ob

    def corner_pos(self):
        return self.P[self.tris]


def concentric_ring_param(n):
    """Square grid indices (2n+1)^2 -> (rho, tau): rho = Chebyshev radius / n, tau = fraction around the ring
    (0 at the top middle (i=0, j=+n), increasing clockwise toward +i)."""
    i, j = np.meshgrid(np.arange(-n, n + 1), np.arange(-n, n + 1), indexing='ij')
    k = np.maximum(np.abs(i), np.abs(j))
    t = np.zeros(i.shape, dtype=np.float64)
    top = (j == k)
    right = (i == k) & ~top
    bottom = (j == -k) & ~right & ~top
    left = (i == -k) & ~bottom & ~top & ~right
    t[top] = i[top]
    t[right] = k[right] + (k[right] - j[right])
    t[bottom] = 3 * k[bottom] + (k[bottom] - i[bottom])
    t[left] = 5 * k[left] + (j[left] + k[left])
    kk = np.maximum(k, 1)
    tau = np.mod(t / (8.0 * kk), 1.0)
    rho = k / float(n)
    return i, j, rho, tau
