"""The shore kit: ten whole seashells of Venice and Casey Key, for the tide line, the field guide and the chest.

    blender -b --factory-startup --python tools/blender/shorekit.py -- [--only lace_murex,lions_paw] [--export]

Everything is made here from how the shells grow (shorekit_lib: engine, snails, clams). Nothing from outside.
Every shell is baked once into assets_src/shorekit/<id>.npz; --only bakes just those again and packs the rest as it is.
--export writes public/assets/models/shore_shells.glb: "<id>" the near shape, "<id>_far" the far one, one material, one atlas.
Each shell is one unit long and rests on y = 0, lying as one looks at it best."""
import os
import subprocess
import sys
import time

import numpy as np

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)

from shorekit_lib import engine, snails, clams  # noqa: E402

KINDS = [("lace_murex", snails.lace_murex), ("banded_tulip", snails.tulip), ("horse_conch", snails.horse_conch), ("shark_eye", snails.shark_eye), ("alphabet_cone", snails.alphabet_cone),
         ("sunray_venus", clams.sunray_venus), ("angel_wing", clams.angel_wing), ("kittens_paw", clams.kittens_paw), ("lions_paw", clams.lions_paw), ("rose_petal_tellin", clams.rose_petal_tellin)]
SRC = os.path.join(ROOT, "assets_src", "shorekit")
OUT = os.path.join(ROOT, "public", "assets", "models", "shore_shells.glb")
CLI = "@gltf-transform/cli@4.5.1"
ATLAS = (2048, 2688)  # (the frame of the normals depends on its shape: change it and bake all ten again)


def gather(patches, grids, M):
    """All patches of one shell as one mesh, lying down, one unit long."""
    P, N, T, X, base = [], [], [], [], 0
    for i, p in enumerate(patches):
        g = grids.get(p.name)
        if g is None:
            continue
        for C in p.copies:
            K = M @ C
            flip = np.linalg.det(K) < 0
            v, n = g["v"] @ K.T, engine.unit(g["n"] @ K.T)
            t = g["t"][:, [0, 2, 1]] if flip else g["t"]
            used = np.unique(t)
            idx = np.full(len(v), -1)
            idx[used] = np.arange(len(used))
            P.append(v[used])
            N.append(n[used])
            X.append(np.concatenate([np.full((len(used), 1), float(i)), g["uv"][used]], 1))
            T.append(idx[t] + base)
            base += len(used)
    return np.concatenate(P), np.concatenate(N), np.concatenate(X), np.concatenate(T)


def bake(kid, make):
    t0 = time.time()
    s = make()
    near, far = {}, {}
    for p in s["patches"]:
        near[p.name] = p.grid(p.us, p.vs)
        if p.far is not None:
            far[p.name] = p.grid(np.asarray(p.far[0]), np.asarray(p.far[1]))
    engine.bake_ao(s["patches"], near)
    aw, ah = ATLAS
    out = {"kid": kid, "names": np.array([p.name for p in s["patches"]]), "sizes": np.array([[p.w, p.h] for p in s["patches"]])}
    for i, p in enumerate(s["patches"]):
        b = p.bake(near[p.name], p.ao, aw, ah)
        for k in b:
            out["%s_%d" % (k, i)] = np.clip(np.nan_to_num(b[k], nan=0.5) * 255 + 0.5, 0, 255).astype(np.uint8)
    lo = hi = None
    for tag, grids in (("near", near), ("far", far)):
        P, N, X, T = gather(s["patches"], grids, s["M"])
        if lo is None:
            lo, hi = P.min(axis=0), P.max(axis=0)
            L = float((hi - lo).max())
            c = np.array([(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2])
        out[tag + "_P"], out[tag + "_N"], out[tag + "_X"], out[tag + "_T"] = (P - c) / L, N, X, T
        print("  %-18s %-4s %5d triangles %5d points" % (kid, tag, len(T), len(P)))
    os.makedirs(SRC, exist_ok=True)
    np.savez(os.path.join(SRC, kid + ".npz"), **out)
    print("  %-18s %.1f s   box %s" % (kid, time.time() - t0, np.round((hi - lo) / L, 3)))


def run(cmd, **kw):
    r = subprocess.run(cmd, capture_output=True, text=True, **kw)
    if r.returncode:
        print((r.stdout or "")[-2000:], (r.stderr or "")[-2000:])
        raise RuntimeError(" ".join(cmd))
    return r.stdout or ""


def export():
    width, height = ATLAS
    class Box:
        pass
    boxes, shells = [], []
    for kid, _ in KINDS:
        f = os.path.join(SRC, kid + ".npz")
        if not os.path.exists(f):
            print("  not baked yet:", kid)
            continue
        d = dict(np.load(f, allow_pickle=False))
        mine = []
        for i, (w, h) in enumerate(d["sizes"]):
            b = Box()
            b.w, b.h, b.kid, b.i, b.d = int(w), int(h), kid, i, d
            boxes.append(b)
            mine.append(b)
        shells.append((kid, d, mine))
    used = engine.pack(boxes, width)
    print("  atlas: %d wide, %d of %d high used" % (width, used, height))
    assert used <= height, "the atlas is full"
    paths = {}
    for k in ("color", "normal", "orm"):
        a = np.zeros((height, width, 3), np.float32)
        a[...] = {"color": (0.8, 0.72, 0.62), "normal": (0.5, 0.5, 1.0), "orm": (1.0, 0.5, 0.0)}[k]
        for b in boxes:
            engine.blit(a, b, b.d["%s_%d" % (k, b.i)].astype(np.float32) / 255)
        if k == "orm":  # (occlusion and roughness are soft: half the size will do)
            a = a.reshape(height // 2, 2, width // 2, 2, 3).mean(axis=(1, 3))
        paths[k] = os.path.join(SRC, "shore_%s.png" % k)
        engine.write_png(paths[k], a)
    meshes = []
    for kid, d, mine in shells:
        for tag, name in (("near", kid), ("far", kid + "_far")):
            X = d[tag + "_X"]
            i = X[:, 0].astype(int)
            org = np.array([[b.x, b.y] for b in mine], dtype=np.float64)[i]
            siz = np.array([[b.w, b.h] for b in mine], dtype=np.float64)[i]
            meshes.append((name, d[tag + "_P"], d[tag + "_N"], (org + X[:, 1:] * siz) / np.array([width, height]), d[tag + "_T"]))
    raw = os.path.join(SRC, "shore_raw.glb")
    engine.write_glb(raw, meshes, paths)
    t = [os.path.join(SRC, "t%d.glb" % i) for i in range(3)]
    npx = ["npx", "--yes", CLI]
    run(npx + ["webp", raw, t[0], "--slots", "baseColorTexture", "--quality", "83"])
    run(npx + ["webp", t[0], t[1], "--slots", "normalTexture", "--quality", "80"])
    run(npx + ["webp", t[1], t[2], "--slots", "occlusionTexture", "--quality", "80"])
    mods = os.path.dirname(os.path.dirname(run(["npx", "--yes", "-p", CLI, "-c", "which gltf-transform"]).strip().splitlines()[-1].strip()))
    print(run(["node", os.path.join(HERE, "beach_props_lib", "meshopt_props.cjs"), t[2], OUT], env=dict(os.environ, NODE_PATH=mods)))
    for p in t:
        os.remove(p)
    print("  %s  %.2f MB" % (OUT, os.path.getsize(OUT) / 1e6))


def main():
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    only = a[a.index("--only") + 1].split(",") if "--only" in a else None
    if "--pack" not in a:
        for kid, make in KINDS:
            if only is None or kid in only:
                bake(kid, make)
    if "--export" in a or "--pack" in a:
        export()


if __name__ == "__main__":
    main()
