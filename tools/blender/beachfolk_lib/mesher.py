"""From a solid to a light mesh: skin of the field, fewer triangles, normals and shade straight from the field."""
import bmesh
import bpy
import numpy as np
import openvdb as vdb

from .sdf import Solid


def tri(quads, tris):
    out = [np.asarray(tris, np.int64).reshape(-1, 3)] if len(tris) else []
    if len(quads):
        q = np.asarray(quads, np.int64)
        out += [q[:, [0, 1, 2]], q[:, [0, 2, 3]]]
    return np.concatenate(out) if out else np.zeros((0, 3), np.int64)


def simplify(P, T, count, weight=None):
    """collapse edges down to about `count` triangles; weight 0..1 per point: how much of its detail a place may lose"""
    if len(T) <= count:
        return P, T
    me = bpy.data.meshes.new("m")
    me.from_pydata(P.tolist(), [], T.tolist())
    ob = bpy.data.objects.new("m", me)
    bpy.context.scene.collection.objects.link(ob)
    if weight is not None:
        g = ob.vertex_groups.new(name="w")
        for i, w in enumerate(weight):
            g.add([i], float(w), "REPLACE")
    m = ob.modifiers.new("d", "DECIMATE")
    m.ratio = count / len(T)
    m.use_collapse_triangulate = True
    if weight is not None:
        m.vertex_group = "w"
        m.vertex_group_factor = 1.0
    dg = bpy.context.evaluated_depsgraph_get()
    e = ob.evaluated_get(dg).to_mesh()
    p = np.array([v.co[:] for v in e.vertices], np.float32)
    t = np.array([f.vertices[:] for f in e.polygons], np.int64)
    bpy.data.objects.remove(ob)
    return p, t


def skin(solid, h, count, relax=1, box=None):
    """-> P, N, T, shade. box: (low corner, high corner), only what is inside of it, open where it was cut"""
    S = solid
    if box is not None:
        lo_, hi_ = np.array(box[0], np.float32), np.array(box[1], np.float32)
        S = Solid(solid.add, solid.cut, lambda P, d: np.maximum(solid.clip(P, d) if solid.clip else d, np.maximum(lo_ - P, P - hi_).max(-1)))
        lo, d = S.grid(h, lo_ - 2 * h, hi_ + 2 * h)
    else:
        lo, d = S.grid(h)
    g = vdb.FloatGrid(background=float(d.max()))
    g.copyFromArray(d.astype(np.float32))
    p, q = g.convertToQuads(isovalue=0.0)
    P = np.asarray(p, np.float32) * h + lo
    T = tri(q, [])
    if box is not None:  # (the lids of the cut)
        on = (np.abs(P - lo_) < h * 0.75) | (np.abs(P - hi_) < h * 0.75)
        T = T[~(on[T].all(1).any(-1))]
        used = np.unique(T)
        re = np.full(len(P), -1)
        re[used] = np.arange(len(used))
        P, T = P[used], re[T]
    # (onto the true skin: the grid only knows it to a fraction of a cell)
    for _ in range(relax + 1):
        P = P - solid.normal(P) * np.clip(solid(P), -h, h)[:, None]
    P, T = simplify(P, T, count)
    P = P - solid.normal(P) * np.clip(solid(P), -h, h)[:, None]
    N = solid.normal(P)
    # (outside out)
    a, b, c = P[T[:, 0]], P[T[:, 1]], P[T[:, 2]]
    fn = np.cross(b - a, c - a)
    if ((fn * N[T[:, 0]]).sum(-1) > 0).mean() < 0.5:
        T = T[:, [0, 2, 1]]
    return P, N, T, solid.shade(P, N)


def smooth_normals(P, T):
    a, b, c = P[T[:, 0]], P[T[:, 1]], P[T[:, 2]]
    f = np.cross(b - a, c - a)
    N = np.zeros_like(P)
    for i in range(3):
        np.add.at(N, T[:, i], f)
    return N / np.maximum(np.linalg.norm(N, axis=-1, keepdims=True), 1e-9)


__all__ = ["skin", "simplify", "smooth_normals", "tri", "bmesh"]
