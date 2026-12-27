"""The volunteer who walks the nesting beach at night: a young woman in her late twenties, blonde, in the shirt and shorts of the turtle patrol.

    blender -b --factory-startup --python tools/blender/volunteer.py -- [--look out.png --view all,face,...] [--export]

Her body is made the way the people of the beach are (beachfolk_lib/person.py), nothing from outside: she only has longer hair, a shirt of her own
and softer colors. --export writes public/assets/models/volunteer.glb."""
import os
import sys
import time

import numpy as np

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)

from beachfolk_lib.person import Person, lin, mix, smooth  # noqa: E402
from beachfolk_lib.sdf import Cone, Egg, Fn, Solid, V, both, noise, smax, smin  # noqa: E402


class Volunteer(Person):
    def head_solid(s):
        """A soft oval face: a small chin, high cheeks, a short straight nose, large eyes and the beginning of a smile. (The skull and where the
        eyes sit are the same as the others', so the bones fit)"""
        H = [
            Egg((0, 1.712, -0.02), (0.0735, 0.087, 0.093), k=0.02),  # skull
            Egg((0, 1.697, 0.028), (0.0585, 0.074, 0.052), k=0.035),  # face
            Egg((0, 1.640, 0.030), (0.040, 0.044, 0.046), k=0.035),
            Egg((0, 1.5975, 0.0625), (0.0115, 0.0125, 0.0115), k=0.026),  # chin
            Egg((0, 1.733, 0.055), (0.045, 0.03, 0.022), k=0.03),  # forehead
            Cone((0, 1.690, 0.0775), (0, 1.664, 0.0900), 0.0042, 0.0056, k=0.012),  # nose
            Egg((0, 1.6585, 0.0915), (0.0072, 0.0062, 0.0074), k=0.007),
        ] + both([
            Cone((0.012, 1.602, 0.054), (0.0435, 1.642, -0.002), 0.0090, 0.0095, k=0.03),  # jaw
            Egg((0.0405, 1.6655, 0.050), (0.019, 0.0145, 0.0155), (0, 30, 20), k=0.026),  # cheek
            Cone((0.014, 1.7045, 0.0745), (0.047, 1.7055, 0.0565), 0.0040, 0.0040, k=0.016),  # brow
            Egg((0.0086, 1.6570, 0.0855), (0.0050, 0.0045, 0.0066), k=0.006),  # nostril wings
            Egg((0.0308, 1.6826, 0.0636), (0.0152, 0.0136, 0.0142), k=0.005),  # lids
            Cone((0.0045, 1.6275, 0.0806), (0.0205, 1.6290, 0.0735), 0.0034, 0.0014, k=0.006),  # upper lip, turned up at the ends
            Cone((0.0, 1.6203, 0.0790), (0.0180, 1.6270, 0.0735), 0.0044, 0.0014, k=0.006),  # lower
            Egg((0.0735, 1.676, -0.012), (0.0050, 0.028, 0.016), (12, 24, 6), k=0.008),  # ear
        ])
        C = both([
            Egg((0.031, 1.6830, 0.0872), (0.0172, 0.0110, 0.0088), (0, 14, 3), k=0.010),  # sockets
            Egg((0.0070, 1.6520, 0.0905), (0.0024, 0.0018, 0.004), k=0.002),
            Egg((0.0314, 1.6818, 0.0775), (0.0136, 0.0042, 0.0088), (0, 14, 6), k=0.0015),  # between the lids, a little higher outside
            Cone((0.0, 1.6240, 0.0870), (0.0225, 1.6285, 0.0772), 0.0010, 0.0012, k=0.002),  # the line of her mouth, going up
        ])
        return Solid(H, cut=C)

    def eyes(s, count):
        P, N, C, R, T, k = Person.eyes(s, count)
        white, iris = lin("efeae2"), lin("5d8f9c")
        old = lin("5b4128"), lin("bdb4aa")
        C = np.where((np.abs(C - old[1]).sum(-1) < 1e-4)[:, None], white, np.where((np.abs(C - old[0]).sum(-1) < 1e-4)[:, None], iris, C))
        return P, N, C.astype(np.float32), R, T, k

    def hair_solid(s):
        """Blonde, drawn back loosely from a side parting into a long low tail, with two strands of it at her face."""
        flow = lambda P: noise(P * V(1.0, 0.16, 1.0), 74, 3) * 0.0026 + noise(P * V(1, 0.25, 1), 170, 5) * 0.0016
        cap = Egg((0, 1.718, -0.025), (0.081, 0.094, 0.1))

        def edge(P):
            z, x0 = P[..., 2], P[..., 0]
            x = np.abs(x0)
            front = 1.762 - 0.046 * smooth(0.012, 0.07, np.abs(x0 - 0.022))
            line = front + (1.676 - front) * smooth(0.052, 0.012, z)
            line = line + (1.612 - line) * smooth(-0.008, -0.05, z)
            return line - P[..., 1]

        def f(P):
            y = P[..., 1]
            part = np.exp(-((P[..., 0] - 0.022) / 0.006) ** 2) * smooth(1.77, 1.80, y) * smooth(-0.06, 0.0, P[..., 2])
            a = 0.006 + 0.008 * smooth(1.70, 1.80, y) + 0.003 * smooth(0.0, 0.07, P[..., 2]) - 0.0045 * part
            return smax(cap(P) - a - flow(P) * 1.25, edge(P) + noise(P, 130, 1) * 0.0018, 0.007)

        # the tail, low at the nape, falling between her shoulders in a soft bend
        pts = [((0, 1.668, -0.118), 0.019), ((0.002, 1.640, -0.150), 0.025), ((0.006, 1.575, -0.166), 0.032), ((0.012, 1.500, -0.163), 0.033), ((0.008, 1.425, -0.150), 0.029), ((-0.004, 1.355, -0.146), 0.020), ((-0.014, 1.300, -0.150), 0.007)]
        adds = [Cone(a, b, ra, rb, k=0.018) for (a, ra), (b, rb) in zip(pts, pts[1:])]
        # loose strands before her ears
        side = [((0.066, 1.735, 0.040), 0.006), ((0.0735, 1.690, 0.036), 0.0062), ((0.072, 1.640, 0.034), 0.0052), ((0.064, 1.600, 0.042), 0.002)]
        adds += both([Cone(a, b, ra, rb, k=0.008) for (a, ra), (b, rb) in zip(side, side[1:])])
        base = Fn(f, (-0.105, 1.55, -0.14), (0.105, 1.84, 0.1))
        s.hairs = Solid([base] + adds, clip=lambda P, dd: dd - flow(P) * 0.8)

    def paint_hair(s, P, N, sh):
        y = P[:, 1]
        streak = 0.5 + 0.5 * noise(P * V(1, 0.16, 1), 105, 3)
        dark, light = s.hairc * V(0.62, 0.55, 0.46), np.minimum(s.hairc * V(1.35, 1.38, 1.5), 1)
        c = mix(np.tile(dark, (len(P), 1)), light, np.clip(0.25 + 0.75 * streak + 0.18 * smooth(1.68, 1.5, y), 0, 1))
        c = mix(c, dark, 0.35 * smooth(1.735, 1.80, y) * (np.abs(P[:, 0] - 0.022) < 0.007))
        band = smooth(0.010, 0.006, np.abs(np.linalg.norm(P - V(0, 1.660, -0.124), axis=-1) - 0.012))
        c = mix(c, s.cloth, band * (P[:, 2] < -0.112) * (y < 1.685))
        return c * (0.38 + 0.62 * sh)[:, None], np.full(len(P), 0.5, np.float32)

    def clothes(s):
        Person.clothes(s)
        for i, (name, so, paint, hh, k) in enumerate(s.layers):
            if name == "top":  # (it falls over her shorts, and is taken in at the waist)
                old = so
                f = lambda P: old(P) - 0.023 * smooth(1.12, 1.03, P[..., 1]) - 0.004 * smooth(1.03, 0.96, P[..., 1])
                s.layers[i] = (name, Solid([Fn(f, (-0.40, 0.92, -0.20), (0.40, 1.56, 0.18))]), paint, hh, k)

    def paint_top(s, P, N, sh):
        c = np.tile(s.cloth, (len(P), 1))
        return c * (1 + 0.04 * noise(P, 50, 1))[:, None] * (0.34 + 0.66 * sh)[:, None], np.full(len(P), 0.86, np.float32)

    def paint_skin(s, P, N, sh):
        c, r = Person.paint_skin(s, P, N, sh)
        ax = np.stack([np.abs(P[:, 0]), P[:, 1], P[:, 2]], -1)
        y, z = P[:, 1], P[:, 2]
        # her lips, by the solids they are made of, the lashes at the upper lid, and a touch of color on her cheeks. (Her brows and the hems of her shirt
        # are drawn in the game, creatures/volunteer.js: they are finer than the mesh)
        lips = Solid([Cone((0.0045, 1.6275, 0.0806), (0.0205, 1.6290, 0.0735), 0.0034, 0.0014), Cone((0.0, 1.6203, 0.0790), (0.0180, 1.6270, 0.0735), 0.0044, 0.0014)])(ax.astype(np.float32))
        c = mix(c, lin("bd6f66") * (0.35 + 0.65 * sh)[:, None], 0.5 * smooth(0.0012, -0.0004, lips) * (z > 0.068))
        slit = Egg((0.0314, 1.6818, 0.0775), (0.0136, 0.0042, 0.0088), (0, 14, 6))(ax.astype(np.float32))
        c = mix(c, lin("2c1c12"), 0.85 * smooth(0.0030, 0.0010, slit) * (y > 1.6822) * (z > 0.045))
        c = mix(c, lin("8d5f4a"), 0.35 * smooth(0.0026, 0.0010, slit) * (y <= 1.6822) * (z > 0.045))
        q = np.stack([np.abs(P[:, 0]), P[:, 1], P[:, 2]], -1) - V(0.043, 1.655, 0.066)
        return mix(c, c * V(1.1, 0.78, 0.76), 0.3 * np.exp(-(q ** 2).sum(-1) / 0.018 ** 2)), r


WHO = dict(w=1.22, tall=1.70, skin_tone="dcab8a", hair_tone="d8b26a", hair="tail", wear="rider", cloth="2f7f86", trim="f3efe2", second="c9b48c")


def arg(n, d=None):
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if n not in a:
        return d
    i = a.index(n)
    return a[i + 1] if i + 1 < len(a) and not a[i + 1].startswith("--") else True


if __name__ == "__main__":
    t = time.time()
    p = Volunteer("v", **WHO)
    made = {"v": [p.build(26000)] + ([p.build(6400)] if arg("--export") else [])}
    print("MADE", [len(m[4]) for m in made["v"]], round(time.time() - t, 1), "s")
    if arg("--look"):
        from beachfolk_lib.look import look
        look(made, arg("--look"), arg("--view", "back"), (700, 900))
        import bpy
        from mathutils import Vector
        co, sc = bpy.context.scene.camera, bpy.context.scene
        for v, (at, to, f) in dict(front=((0.0, -1.0, 1.60), (0, 0, 1.58), 85), turn=((0.62, -0.78, 1.62), (0, 0, 1.58), 85), body=((0.8, -3.4, 1.2), (0, 0, 0.88), 45), rear=((-1.0, 3.2, 1.3), (0, 0, 0.95), 45)).items():
            if v not in str(arg("--more", "")).split(","):
                continue
            co.location = at
            co.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
            co.data.lens = f
            sc.render.filepath = arg("--look").replace(".png", f"_{v}.png")
            bpy.ops.render.render(write_still=True)
    if arg("--export"):
        from beachfolk_lib.glb import GLB
        g = GLB()
        sk = g.skeleton("v", [(n, q, at * p.k) for n, q, at in p.bones])
        for m, tail in zip(made["v"], ("", "_low")):
            P, N, C, R, T = m[:5]
            g.node("v" + tail, mesh=g.mesh("v" + tail, P, N, C, R, T, *m[5:]), skin=sk)
        out = os.path.join(ROOT, "public", "assets", "models", "volunteer.glb")
        g.save(out)
        print("SAVED", out, os.path.getsize(out) // 1024, "KB")
