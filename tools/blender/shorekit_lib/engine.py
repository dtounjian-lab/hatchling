"""What the ten shells of the shore kit are built with.

A shell is a handful of patches. A patch is a surface P(U, V) with U and V in 0..1 that carries everything big
enough to change the outline (whorls, ribs, knobs), a fine relief on top of it (`micro`, a height along the normal)
and a painter. From one patch come: a fine and a coarse grid of vertices, and for every texel of its place in the
atlas the color, the roughness, the baked occlusion and a normal. The normal is the one of the full surface, written in the frame three.js will rebuild from
the coarse triangles (its derivative frame, scaled as it scales it), so nothing is lost between the two and there are
no seams where the texture is mirrored or stretched.
"""
import math
import os
import struct
import zlib

import numpy as np

TAU = 2 * math.pi


# ------------------------------------------------------------------ small things

def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def hexc(h):
    h = h.lstrip("#")
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)])


def catmull(points, closed=False, dense=4000):
    """Centripetal-ish spline through the points, by arc length: returns f(t in 0..1) and the t of every point."""
    p = np.asarray(points, dtype=np.float64)
    n = len(p)
    if closed:
        q = np.concatenate([p[-1:], p, p[:2]])
        nseg = n
    else:
        q = np.concatenate([2 * p[:1] - p[1:2], p, 2 * p[-1:] - p[-2:-1]])
        nseg = n - 1
    d = np.sqrt(np.linalg.norm(np.diff(q, axis=0), axis=1)) + 1e-9  # knots by the root of the distance: no loops at tight bends
    k = np.concatenate([[0], np.cumsum(d)])
    per = max(8, dense // nseg)
    out = []
    for i in range(nseg):
        t0, t1, t2, t3 = k[i:i + 4]
        t = np.linspace(t1, t2, per, endpoint=False)[:, None]
        p0, p1, p2, p3 = q[i:i + 4]
        a1 = (t1 - t) / (t1 - t0) * p0 + (t - t0) / (t1 - t0) * p1
        a2 = (t2 - t) / (t2 - t1) * p1 + (t - t1) / (t2 - t1) * p2
        a3 = (t3 - t) / (t3 - t2) * p2 + (t - t2) / (t3 - t2) * p3
        b1 = (t2 - t) / (t2 - t0) * a1 + (t - t0) / (t2 - t0) * a2
        b2 = (t3 - t) / (t3 - t1) * a2 + (t - t1) / (t3 - t1) * a3
        out.append((t2 - t) / (t2 - t1) * b1 + (t - t1) / (t2 - t1) * b2)
    c = np.concatenate(out + [p[:1] if closed else p[-1:]])
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))])
    s /= s[-1]
    knots = np.array([s[min(i * per, len(s) - 1)] for i in range(n)])

    def f(t):
        t = np.asarray(t, dtype=np.float64)
        return np.stack([np.interp(t, s, c[:, j]) for j in range(c.shape[1])], axis=-1)

    return f, knots


def rot(axis, a):
    c, s = math.cos(a), math.sin(a)
    if axis == "x":
        return np.array([[1, 0, 0], [0, c, -s], [0, s, c]], dtype=np.float64)
    if axis == "y":
        return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]], dtype=np.float64)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]], dtype=np.float64)


# ------------------------------------------------------------------ patches

class Patch:
    """pos(U, V) -> P; us, vs: the fine grid; far: (us, vs) of the coarse one (None: left out from afar).
    side(P, N) -> array whose mean says whether N points out of the shell (the winding follows from it).
    plan: None for a plain rectangle, or an object with uv(U, V) and inverse(x, y) for a patch laid out flat.
    copies: matrices, one per copy that shares the texture. keep(u, v) -> False for cells nobody sees."""

    def __init__(self, name, size, pos, us, vs, paint, side, far=None, micro=None, plan=None, copies=None, keep=None, ao_dist=0.3, ao_grid=(96, 48), weld=True):
        self.name, self.w, self.h = name, int(size[0]), int(size[1])
        self.pos, self.paint, self.side, self.micro, self.plan, self.keep = pos, paint, side, micro, plan, keep
        self.us, self.vs = np.asarray(us, dtype=np.float64), np.asarray(vs, dtype=np.float64)
        self.far = far
        self.copies = [np.eye(3)] if copies is None else copies
        self.ao_dist, self.ao_grid, self.weld = ao_dist, ao_grid, weld
        self.x = self.y = 0

    # ---- vertices
    def grid(self, us, vs):
        U, V = np.meshgrid(us, vs, indexing="ij")
        P = self.pos(U, V)
        nu, nv = U.shape
        i = np.arange((nu - 1) * (nv - 1)).reshape(nu - 1, nv - 1)
        a = (np.arange(nu - 1)[:, None] * nv + np.arange(nv - 1)[None, :])
        cells = np.stack([a, a + nv, a + nv + 1, a + 1], axis=-1)
        if self.keep is not None:
            um, vm = 0.5 * (us[1:] + us[:-1]), 0.5 * (vs[1:] + vs[:-1])
            cells = cells[self.keep(*np.meshgrid(um, vm, indexing="ij"))]
        cells = cells.reshape(-1, 4)
        v = P.reshape(-1, 3)
        # each four-sided cell is cut along its shorter diagonal
        d0 = np.linalg.norm(v[cells[:, 0]] - v[cells[:, 2]], axis=1)
        d1 = np.linalg.norm(v[cells[:, 1]] - v[cells[:, 3]], axis=1)
        k = d0 <= d1
        q = cells
        t = np.concatenate([
            np.where(k[:, None], q[:, [0, 1, 2]], q[:, [0, 1, 3]]),
            np.where(k[:, None], q[:, [0, 2, 3]], q[:, [1, 2, 3]])])
        fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
        t = t[np.linalg.norm(fn, axis=1) > 1e-12]
        fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
        cen = v[t].mean(axis=1)
        if np.sum(self.side(cen, unit(fn)) * np.linalg.norm(fn, axis=1)) < 0:
            t = t[:, [0, 2, 1]]
            fn = -fn
        # normals: by area, with points that lie on one another taken as one
        n = np.zeros_like(v)
        for c in range(3):
            np.add.at(n, t[:, c], fn)
        if self.weld:
            key = np.round(v / 1e-5).astype(np.int64)
            _, inv = np.unique(key, axis=0, return_inverse=True)
            inv = inv.reshape(-1)
            acc = np.zeros((inv.max() + 1, 3))
            np.add.at(acc, inv, n)
            n = acc[inv]
        n = unit(n)
        x, y = self.plan.uv(U, V) if self.plan else (U, V)
        uv = np.stack([x, y], axis=-1).reshape(-1, 2)
        return {"P": P, "v": v, "n": n, "N": n.reshape(P.shape), "t": t, "uv": uv, "us": us, "vs": vs}

    # ---- texels
    def params(self):
        x, y = np.meshgrid((np.arange(self.w) + 0.5) / self.w, (np.arange(self.h) + 0.5) / self.h, indexing="ij")
        return self.plan.inverse(x, y) if self.plan else (x, y)

    def sample(self, G, key, U, V):
        A = G[key]
        fu = np.interp(U, G["us"], np.arange(len(G["us"])))
        fv = np.interp(V, G["vs"], np.arange(len(G["vs"])))
        i, j = np.minimum(fu.astype(int), A.shape[0] - 2), np.minimum(fv.astype(int), A.shape[1] - 2)
        a, b = (fu - i)[..., None], (fv - j)[..., None]
        return (A[i, j] * (1 - a) + A[i + 1, j] * a) * (1 - b) + (A[i, j + 1] * (1 - a) + A[i + 1, j + 1] * a) * b

    def bake(self, near, ao, aw, ah):
        U, V = self.params()
        P0 = self.pos(U, V)
        gx, gy = np.gradient(P0, axis=0), np.gradient(P0, axis=1)
        N0 = unit(np.cross(gx, gy))
        N = unit(self.sample(near, "N", U, V))
        flip = np.where(np.sum(N0 * N, -1) < 0, -1.0, 1.0)[..., None]
        N0 = N0 * flip
        h = self.micro(U, V, P0) if self.micro else np.zeros(U.shape)
        P1 = P0 + N0 * h[..., None]
        hx, hy = np.gradient(P1, axis=0), np.gradient(P1, axis=1)
        Nh = unit(np.cross(hx, hy)) * flip
        # the frame three.js builds from the triangles (getTangentFrame): the slopes of u and v across the surface
        L = self.sample(near, "P", U, V)
        q0, q1 = np.gradient(L, axis=0), np.gradient(L, axis=1)
        hand = np.where(np.sum(np.cross(q0, q1) * N, -1) < 0, -1.0, 1.0)[..., None]
        T, B = np.cross(q1, N) * hand * ah, np.cross(N, q0) * hand * aw
        s = 1 / np.sqrt(np.maximum(np.maximum(np.sum(T * T, -1), np.sum(B * B, -1)), 1e-20))[..., None]
        T, B = T * s, B * s
        d = Nh / np.maximum(np.sum(Nh * N, -1, keepdims=True), 0.25) - N
        d = d - N * np.sum(d * N, -1, keepdims=True)
        tt, bb, tb = np.sum(T * T, -1), np.sum(B * B, -1), np.sum(T * B, -1)
        dt, db = np.sum(d * T, -1), np.sum(d * B, -1)
        D = np.maximum(tt * bb - tb * tb, 0.02 * tt * bb + 1e-9)
        a, b = (dt * bb - db * tb) / D, (db * tt - dt * tb) / D
        m = unit(np.stack([np.clip(a, -4, 4), -np.clip(b, -4, 4), np.ones_like(a)], -1))  # (green up, as glTF has it)
        out = self.paint(U, V, P0, h)
        occ = self.sample(ao, "A", U, V)[..., 0]
        occ = np.clip(occ * out.get("ao", 1.0), 0.0, 1.0)
        # hollows of the fine relief are a little darker than its crests
        col = np.clip(out["color"], 0, 1) * (0.55 + 0.45 * np.clip(occ, 0, 1) ** 0.8)[..., None]
        ones = np.ones(U.shape)
        # what no triangle shows is one even color: it costs nothing in the file
        used = V <= 1.03 if self.plan else (self.keep(U, V) if self.keep is not None else ones > 0)
        if not used.all():
            for ax in (0, 1):
                k = np.cumsum(np.pad(used.astype(np.float64), [(9, 8) if i == ax else (0, 0) for i in (0, 1)]), axis=ax)
                used = (np.take(k, np.arange(16, k.shape[ax]), axis=ax) - np.take(k, np.arange(0, k.shape[ax] - 16), axis=ax)) > 0.5
                used = used[:U.shape[0], :U.shape[1]]
            col = np.where(used[..., None], col, col[used].mean(axis=0))
            m = np.where(used[..., None], m, [0.0, 0.0, 1.0])
            occ = np.where(used, occ, 0.8)
        return {"color": col, "normal": m * 0.5 + 0.5, "orm": np.stack([occ, np.clip(out.get("rough", 0.4) * ones, 0.04, 1), 0 * ones], -1)}


# ------------------------------------------------------------------ occlusion

def bake_ao(patches, grids, rays=48, seed=3):
    """How much of the sky every point of a patch sees past the rest of the shell. Rays through Blender's BVH."""
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    V, T, base = [], [], 0
    for p in patches:
        g = grids[p.name]
        for M in p.copies:
            v = g["v"] @ M.T
            V.append(v)
            T.append(g["t"] + base)
            base += len(v)
    V, T = np.concatenate(V), np.concatenate(T)
    tree = BVHTree.FromPolygons([Vector(v) for v in V.tolist()], T.tolist(), all_triangles=True)
    r = np.random.RandomState(seed)
    u1 = (np.arange(rays) + 0.5) / rays
    ph = np.arange(rays) * 2.399963 + r.uniform(0, 6)
    loc = np.stack([np.sqrt(u1) * np.cos(ph), np.sqrt(u1) * np.sin(ph), np.sqrt(1 - u1)], -1)
    for p in patches:
        g = grids[p.name]
        us, vs = np.linspace(0, 1, p.ao_grid[0]), np.linspace(0, 1, p.ao_grid[1])
        U, Vv = np.meshgrid(us, vs, indexing="ij")
        M = p.copies[0]
        P = (p.sample(g, "P", U, Vv) @ M.T).reshape(-1, 3)
        N = unit(p.sample(g, "N", U, Vv) @ M.T * (1 if np.linalg.det(M) > 0 else 1)).reshape(-1, 3)
        up = np.where(np.abs(N[:, 2:3]) < 0.9, [[0, 0, 1.0]], [[1.0, 0, 0]])
        t = unit(np.cross(up, N))
        b = np.cross(N, t)
        A = np.zeros(len(P))
        dist = p.ao_dist
        for i in range(len(P)):
            o = Vector((P[i] + N[i] * 0.004).tolist())
            D = loc @ np.stack([t[i], b[i], N[i]])
            hit = 0.0
            for d in D.tolist():
                q = tree.ray_cast(o, Vector(d), dist)
                if q[0] is not None:
                    hit += 1 - 0.75 * q[3] / dist
            A[i] = 1 - hit / rays
        A = A.reshape(U.shape)
        for _ in range(2):  # (a grid this coarse carries a little noise)
            K = np.pad(A, 1, mode="edge")
            A = (K[1:-1, 1:-1] * 4 + K[:-2, 1:-1] * 2 + K[2:, 1:-1] * 2 + K[1:-1, :-2] * 2 + K[1:-1, 2:] * 2 + K[:-2, :-2] + K[2:, 2:] + K[:-2, 2:] + K[2:, :-2]) / 16
        p.ao = {"A": A[..., None], "us": us, "vs": vs}


# ------------------------------------------------------------------ the atlas

def pack(patches, width, pad=6):
    """Shelves, tallest first, each patch on the first shelf that has room, short ones on top of each other. Returns the height used."""
    shelves, top = [], 0
    for p in sorted(patches, key=lambda p: (-p.h, -p.w)):
        W, H = p.w + 2 * pad, p.h + 2 * pad
        for s in shelves:
            col = next((c for c in s["cols"] if c[2] + H <= s["h"] and W <= c[1]), None)
            if col:
                p.x, p.y = col[0] + pad, s["y"] + col[2] + pad
                col[2] += H
                break
            if s["x"] + W <= width:
                p.x, p.y = s["x"] + pad, s["y"] + pad
                s["cols"].append([s["x"], W, H])
                s["x"] += W
                break
        else:
            shelves.append({"y": top, "h": H, "x": W, "cols": [[0, W, H]]})
            p.x, p.y = pad, top + pad
            top += H
    return top


def blit(atlas, p, img, pad=6):
    im = np.pad(img, ((pad, pad), (pad, pad), (0, 0)), mode="edge")
    atlas[p.y - pad:p.y + p.h + pad, p.x - pad:p.x + p.w + pad] = np.swapaxes(im, 0, 1)


def write_png(path, arr):
    a = np.clip(np.round(arr * 255), 0, 255).astype(np.uint8)
    h, w, c = a.shape
    raw = np.concatenate([np.zeros((h, 1), np.uint8), a.reshape(h, w * c)], axis=1).tobytes()
    chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b""))


# ------------------------------------------------------------------ glTF

def write_glb(path, meshes, images):
    """meshes: [(name, positions, normals, uvs, indices)]; images: {color, normal, orm: png path}. One material."""
    blob, views, acc = b"", [], []

    def view(data, target=None):
        nonlocal blob
        blob += b"\x00" * ((4 - len(blob) % 4) % 4)
        v = {"buffer": 0, "byteOffset": len(blob), "byteLength": len(data)}
        if target:
            v["target"] = target
        views.append(v)
        blob += data
        return len(views) - 1

    def accessor(a, ctype, kind, target, minmax=False):
        o = {"bufferView": view(a.tobytes(), target), "componentType": ctype, "count": len(a), "type": kind}
        if minmax:
            o["min"], o["max"] = a.min(axis=0).tolist(), a.max(axis=0).tolist()
        acc.append(o)
        return len(acc) - 1

    js = {"asset": {"version": "2.0", "generator": "Hatchling shorekit.py"}, "scene": 0, "scenes": [{"nodes": []}], "nodes": [], "meshes": []}
    for name, P, N, T, I in meshes:
        at = {"POSITION": accessor(P.astype("<f4"), 5126, "VEC3", 34962, True), "NORMAL": accessor(N.astype("<f4"), 5126, "VEC3", 34962), "TEXCOORD_0": accessor(T.astype("<f4"), 5126, "VEC2", 34962)}
        idx = accessor(I.reshape(-1).astype("<u4"), 5125, "SCALAR", 34963)
        js["meshes"].append({"name": name, "primitives": [{"attributes": at, "indices": idx, "material": 0}]})
        js["nodes"].append({"name": name, "mesh": len(js["meshes"]) - 1})
        js["scenes"][0]["nodes"].append(len(js["nodes"]) - 1)
    js["images"], js["textures"], js["samplers"] = [], [], [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}]
    for k in ("color", "normal", "orm"):
        with open(images[k], "rb") as f:
            js["images"].append({"name": "shore_" + k, "mimeType": "image/png", "bufferView": view(f.read())})
        js["textures"].append({"source": len(js["images"]) - 1, "sampler": 0})
    js["materials"] = [{"name": "shore_shells", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicRoughnessTexture": {"index": 2}, "metallicFactor": 0, "roughnessFactor": 1},
                        "normalTexture": {"index": 1}, "occlusionTexture": {"index": 2}}]
    js["bufferViews"], js["accessors"], js["buffers"] = views, acc, [{"byteLength": len(blob)}]
    import json
    jb = json.dumps(js, separators=(",", ":")).encode()
    jb += b" " * ((4 - len(jb) % 4) % 4)
    blob += b"\x00" * ((4 - len(blob) % 4) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(jb) + 8 + len(blob)) + struct.pack("<II", len(jb), 0x4E4F534A) + jb + struct.pack("<II", len(blob), 0x004E4942) + blob)
