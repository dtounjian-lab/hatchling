"""A plain GLB: nodes, bones and meshes with small numbers (normals, colors and weights in bytes). No textures."""
import json
import struct

import numpy as np

KIND = {np.dtype(np.float32): 5126, np.dtype(np.uint32): 5125, np.dtype(np.uint16): 5123, np.dtype(np.uint8): 5121, np.dtype(np.int8): 5120}
TYPE = {1: "SCALAR", 2: "VEC2", 3: "VEC3", 4: "VEC4", 16: "MAT4"}


class GLB:
    def __init__(s):
        s.bin, s.views, s.acc, s.meshes, s.nodes, s.skins, s.roots = bytearray(), [], [], [], [], [], []

    def data(s, a, target=None, norm=False, bounds=False):
        a = np.ascontiguousarray(a)
        n = 1 if a.ndim == 1 else a.shape[1]
        while len(s.bin) % 4:
            s.bin.append(0)
        v = {"buffer": 0, "byteOffset": len(s.bin), "byteLength": a.nbytes}
        if target:
            v["target"] = target
        s.bin += a.tobytes()
        s.views.append(v)
        c = {"bufferView": len(s.views) - 1, "componentType": KIND[a.dtype], "count": len(a), "type": TYPE[n]}
        if norm:
            c["normalized"] = True
        if bounds:
            c["min"], c["max"] = a.min(0).tolist(), a.max(0).tolist()
        s.acc.append(c)
        return len(s.acc) - 1

    def mesh(s, name, P, N, C, UV, T, J=None, W=None):
        """C: 0..1 rgb in linear light, UV: (roughness, what it is), J and W: four bones and their share"""
        at = {"POSITION": s.data(P.astype(np.float32), 34962, bounds=True)}
        n = np.zeros((len(N), 4), np.int8)
        n[:, :3] = np.round(np.clip(N, -1, 1) * 127)
        at["NORMAL"] = s.data(N.astype(np.float32), 34962)
        c = np.full((len(C), 4), 255, np.uint8)
        c[:, :3] = np.round(np.clip(C, 0, 1) ** (1 / 2.2) * 255)  # (kept as a square-root like code, so dark colors keep their steps: the game undoes it)
        at["_TINT"] = s.data(c, 34962, norm=True)
        at["TEXCOORD_0"] = s.data(UV.astype(np.float32), 34962)
        if J is not None:
            w = np.round(W * 255).astype(int)
            w[np.arange(len(w)), W.argmax(1)] += 255 - w.sum(1)
            at["JOINTS_0"] = s.data(J.astype(np.uint8), 34962)
            at["WEIGHTS_0"] = s.data(w.astype(np.uint8), 34962, norm=True)
        T = T.astype(np.uint16 if len(P) < 65535 else np.uint32).reshape(-1)
        s.meshes.append({"name": name, "primitives": [{"attributes": at, "indices": s.data(T, 34963)}]})
        return len(s.meshes) - 1

    def node(s, name, mesh=None, skin=None, at=None, children=None, root=True):
        n = {"name": name}
        if mesh is not None:
            n["mesh"] = mesh
        if skin is not None:
            n["skin"] = skin
        if at is not None:
            n["translation"] = [float(x) for x in at]
        if children:
            n["children"] = children
        s.nodes.append(n)
        if root:
            s.roots.append(len(s.nodes) - 1)
        return len(s.nodes) - 1

    def skeleton(s, name, bones):
        """bones: [(name, parent index or -1, place in the world)], all unturned at rest -> skin index"""
        base = len(s.nodes)
        for i, (n, p, at) in enumerate(bones):
            here = np.array(at) - (np.array(bones[p][2]) if p >= 0 else 0)
            s.node(f"{name}_{n}", at=here, root=p < 0)
        for i, (n, p, at) in enumerate(bones):
            if p >= 0:
                s.nodes[base + p].setdefault("children", []).append(base + i)
        inv = np.zeros((len(bones), 16), np.float32)
        for i, b in enumerate(bones):
            m = np.eye(4, dtype=np.float32)
            m[:3, 3] = -np.array(b[2])
            inv[i] = m.T.reshape(-1)
        s.skins.append({"name": name, "joints": [base + i for i in range(len(bones))], "inverseBindMatrices": s.data(inv), "skeleton": base})
        return len(s.skins) - 1

    def save(s, path):
        while len(s.bin) % 4:
            s.bin.append(0)
        g = {"asset": {"version": "2.0", "generator": "beachfolk"}, "scene": 0, "scenes": [{"nodes": s.roots}], "nodes": s.nodes, "meshes": s.meshes, "accessors": s.acc, "bufferViews": s.views, "buffers": [{"byteLength": len(s.bin)}]}
        if s.skins:
            g["skins"] = s.skins
        j = json.dumps(g, separators=(",", ":")).encode()
        j += b" " * (-len(j) % 4)
        with open(path, "wb") as f:
            f.write(struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(j) + 8 + len(s.bin)))
            f.write(struct.pack("<I4s", len(j), b"JSON") + j)
            f.write(struct.pack("<I4s", len(s.bin), b"BIN\0") + s.bin)
