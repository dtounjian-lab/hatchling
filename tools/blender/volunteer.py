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
    share, hair_h = {"top": 2100, "hair": 1900}, 0.0024

    def solids(s):  # (her right hand is closed round what it holds: the lamp, the pen, the mallet)
        s.grip = True
        Person.solids(s)
        right = s.arm
        s.grip = False
        Person.solids(s)
        s.armR = right

    def head_solid(s):
        """A soft oval face: a small chin, high cheeks, a short straight nose, large eyes. (The skull and where the eyes sit are the same as the
        others', so the bones fit. Her lips, brows and lashes are only a gentle swell here: they are drawn in the game, creatures/volunteer.js)"""
        H = [
            Egg((0, 1.712, -0.02), (0.0735, 0.087, 0.093), k=0.02),  # skull
            Egg((0, 1.697, 0.028), (0.0585, 0.074, 0.052), k=0.035),  # face
            Egg((0, 1.644, 0.028), (0.0435, 0.043, 0.0465), k=0.035),
            Egg((0, 1.5985, 0.0615), (0.0120, 0.0120, 0.0115), k=0.028),  # chin
            Egg((0, 1.733, 0.055), (0.045, 0.03, 0.022), k=0.03),  # forehead
            Cone((0, 1.694, 0.0755), (0, 1.6605, 0.0890), 0.0030, 0.0040, k=0.012),  # nose
            Egg((0, 1.6560, 0.0898), (0.0054, 0.0050, 0.0062), k=0.007),
            Egg((0, 1.6262, 0.0722), (0.0170, 0.0086, 0.0086), k=0.016),  # her mouth
        ] + both([
            Cone((0.012, 1.603, 0.054), (0.0430, 1.643, -0.002), 0.0090, 0.0095, k=0.03),  # jaw
            Egg((0.0375, 1.6590, 0.050), (0.0205, 0.0175, 0.0165), (0, 30, 20), k=0.036),  # cheek
            Cone((0.014, 1.7050, 0.0735), (0.047, 1.7060, 0.0560), 0.0030, 0.0034, k=0.018),  # brow
            Egg((0.0066, 1.6540, 0.0846), (0.0036, 0.0036, 0.0052), k=0.006),  # nostril wings
            Egg((0.0308, 1.6826, 0.0636), (0.0152, 0.0136, 0.0142), k=0.005),  # lids
            Egg((0.0735, 1.676, -0.012), (0.0050, 0.028, 0.016), (12, 24, 6), k=0.008),  # ear
        ])
        C = both([
            Egg((0.031, 1.6830, 0.0872), (0.0172, 0.0110, 0.0088), (0, 14, 3), k=0.010),  # sockets
            Egg((0.0314, 1.6822, 0.0775), (0.0146, 0.0054, 0.0088), (0, 14, 6), k=0.0015),  # between the lids, a little higher outside
        ])
        return Solid(H, cut=C)

    def eyes(s, count):
        P, N, C, R, T, k = Person.eyes(s, count)
        c = np.where(P[:, :1] > 0, V(0.031, 1.6828, 0.0645), V(-0.031, 1.6828, 0.0645))
        P = c + (P - c) * 1.13 - V(0, 0, 0.0014)  # (large enough to fill the corners)
        white, iris = lin("efeae2"), lin("5d8f9c")
        old = lin("5b4128"), lin("bdb4aa")
        C = np.where((np.abs(C - old[1]).sum(-1) < 1e-4)[:, None], white, np.where((np.abs(C - old[0]).sum(-1) < 1e-4)[:, None], iris, C))
        return P, N, C.astype(np.float32), R, T, k

    KNOT = (0, 1.668, -0.118)  # where her hair is tied

    @staticmethod
    def round_knot(P):  # which way round the knot a place on her head lies: every strand runs along one such way, from her forehead back to it
        Q = P - V(*Volunteer.KNOT)
        a = V(0, 0.42, 0.9075)
        up = V(0, 0.9075, -0.42)
        return np.arctan2(Q[..., 0], Q @ up), np.linalg.norm(Q, axis=-1), a

    def hair_solid(s):
        """Blonde, drawn back from her forehead into a long low tail, with a thin strand of it at either side of her face."""
        def flow(P):
            t, r, _ = s.round_knot(P)
            u = np.stack([np.cos(t) * 0.06, np.sin(t) * 0.06, r * 0.06], -1)
            back = smooth(1.60, 1.66, P[..., 1])
            hang = noise(P * V(1.0, 0.14, 1.0), 95, 3) * 0.0026
            return back * (noise(u, 120, 3) * 0.0021 + noise(u, 260, 5) * 0.0010) + (1 - back) * hang
        cap = Egg((0, 1.7165, -0.025), (0.0775, 0.0925, 0.0985))

        head = s.head_solid()

        def edge(P):
            return s.hairline(P) - P[..., 1]

        def f(P):
            y = P[..., 1]
            a = 0.0035 + 0.0075 * smooth(1.70, 1.80, y) + 0.0035 * smooth(0.0, 0.07, P[..., 2])
            e = edge(P)
            close = head(P) - 0.0042 * smooth(0.002, -0.006, e)  # (never thinner than this: no bare skin between the hairline and the hair)
            return smax(smin(cap(P) - a * smooth(0.004, -0.022, e) - flow(P), close - flow(P) * 0.4, 0.006), e, 0.003)

        # the tail, low at the nape, falling between her shoulders in a soft bend
        pts = [((0, 1.668, -0.118), 0.019), ((0.002, 1.640, -0.150), 0.025), ((0.006, 1.575, -0.166), 0.032), ((0.012, 1.500, -0.163), 0.033), ((0.008, 1.425, -0.150), 0.029), ((-0.004, 1.355, -0.146), 0.020), ((-0.014, 1.300, -0.150), 0.007)]
        adds = [Cone(a, b, ra, rb, k=0.018) for (a, ra), (b, rb) in zip(pts, pts[1:])]
        # loose strands before her ears
        side = [((0.0660, 1.728, 0.034), 0.0046), ((0.0735, 1.698, 0.029), 0.0042), ((0.0752, 1.668, 0.024), 0.0034), ((0.0735, 1.642, 0.021), 0.0020)]
        adds += both([Cone(a, b, ra, rb, k=0.008) for (a, ra), (b, rb) in zip(side, side[1:])])
        base = Fn(f, (-0.105, 1.55, -0.14), (0.105, 1.84, 0.1))
        s.hairs = Solid([base] + adds, clip=lambda P, dd: dd - flow(P) * 0.8)

    @staticmethod
    def hairline(P):  # below this there is no hair: forehead, temples, over the ears, the nape (creatures/volunteer.js knows the front of it too)
        x, z = np.abs(P[..., 0]), P[..., 2]
        front = 1.7600 - 0.030 * smooth(0.018, 0.066, x)
        line = front + (1.680 - front) * smooth(0.050, 0.012, z)
        return line + (1.612 - line) * smooth(-0.008, -0.05, z)

    def paint_hair(s, P, N, sh):
        y = P[:, 1]
        c = np.tile(s.hairc, (len(P), 1)) * (1 - 0.25 * smooth(-0.004, 0.006, s.hairline(P) + 0.006 - y))[:, None]  # (its strands are drawn in the game)
        band = smooth(0.010, 0.006, np.abs(np.linalg.norm(P - V(0, 1.660, -0.124), axis=-1) - 0.012))
        c = mix(c, s.cloth, band * (P[:, 2] < -0.112) * (y < 1.685))
        return c * (0.38 + 0.62 * sh)[:, None], np.full(len(P), 0.5, np.float32)

    @staticmethod
    def neckline(P):  # a round neck: a tilted ring, low before her throat and high at the nape (creatures/volunteer.js draws the rim white by the same rule)
        rad = np.hypot(P[..., 0], P[..., 2] + 0.02)
        return (P[..., 1] - 1.503 + 0.45 * (P[..., 2] + 0.02)) * 0.912 - np.maximum(rad - 0.085, 0) * 1.2

    def clothes(s):
        Person.clothes(s)
        for i, (name, so, paint, hh, k) in enumerate(s.layers):
            if name == "shorts":  # (a little wider at the hem, clear of the knee)
                was, leg = so, s.leg

                def g(P, was=was, leg=leg):
                    y, l = P[..., 1], leg(P)
                    d = smin(was(P), np.maximum(np.maximum(l - 0.0125, 0.578 + 0.010 * np.abs(P[..., 0]) - y), y - 0.72), 0.006)
                    return np.maximum(d, np.where(y < 0.64, 0.0060 - l, -1.0))
                shorts = Solid([Fn(g, (-0.25, 0.565, -0.2), (0.25, 1.08, 0.18))])
                s.layers[i] = (name, shorts, paint, 0.0038, k)
            if name == "top":  # (it falls over her shorts, is taken in at the waist, and ends at her neck in a rolled rim)
                old, body = so, Solid(s.trunk.add + s.arm.add, cut=s.trunk.cut)
                sh, d_ = V(*s.J["arm"]), V(*s.d)
                sleeve = Solid(both([Cone(sh + d_ * 0.03, sh + d_ * 0.2, 0.062, 0.066)]))

                def f(P, old=old, shorts=shorts):
                    y = P[..., 1]
                    d = old(P) - 0.010 * smooth(1.12, 1.03, y)
                    over = np.maximum(np.maximum(shorts(P) - 0.0075, 0.95 - y), y - 1.055)
                    d = smin(d, over, 0.012)
                    d = np.maximum(d, 0.95 - y)
                    b, nk = body(P), s.neckline(P)
                    d = smin(d, b - 0.0110 + 0.03 * smooth(1.485, 1.435, y), 0.006)
                    d = np.maximum(d, nk)
                    rim = np.sqrt(nk ** 2 + (b - 0.0080) ** 2) - 0.0056
                    Q = np.stack([np.abs(P[..., 0]), y, P[..., 2]], -1)
                    along = (Q - V(*s.J["arm"])) @ V(*s.d)
                    cuff = np.where(Q[..., 0] > 0.18, np.sqrt((along - 0.166) ** 2 + (sleeve(P) + 0.0015) ** 2) - 0.0048, 1.0)
                    return smin(smin(d, rim, 0.004), cuff, 0.004)
                s.layers[i] = (name, Solid([Fn(f, (-0.40, 0.92, -0.20), (0.40, 1.585, 0.18))]), paint, 0.0038, k)

    def paint_shorts(s, P, N, sh):  # (dark inside: one looks up into them when she kneels)
        c, r = Person.paint_shorts(s, P, N, sh)
        J = s.J
        hp, kn = V(*J["thigh"]), V(*J["shin"])
        axis = Solid([Cone(hp + V(0.01, -0.02, 0.002), V(kn[0] + 0.012, 0.555, 0.012), 0.004, 0.004)])
        Q = np.stack([np.abs(P[:, 0]), P[:, 1], P[:, 2]], -1).astype(np.float32)
        inward = np.einsum("ij,ij->i", axis.normal(Q) * np.where(P[:, :1] < 0, V(-1, 1, 1), V(1, 1, 1)), N) < -0.2
        return c * np.where(inward & (P[:, 1] < 0.66), 0.22, 1.0)[:, None], r

    def paint_top(s, P, N, sh):
        c = np.tile(s.cloth, (len(P), 1))
        return c * (1 + 0.04 * noise(P, 50, 1))[:, None] * (0.34 + 0.66 * sh)[:, None], np.full(len(P), 0.86, np.float32)

    def paint_skin(s, P, N, sh):
        c, r = Person.paint_skin(s, P, N, sh)
        # (her lips, brows, lashes and hairline are drawn in the game, creatures/volunteer.js: they are finer than the mesh)
        head, light = smooth(1.575, 1.60, P[:, 1]), (0.42 + 0.58 * sh)[:, None]
        c = mix(c, s.skin * light, 0.8 * head)
        q = np.stack([np.abs(P[:, 0]), P[:, 1], P[:, 2]], -1)
        spot = lambda at, r: np.exp(-((q - V(*at)) ** 2).sum(-1) / r ** 2)
        return mix(c, c * V(1.08, 0.80, 0.76), np.clip(0.42 * spot((0.043, 1.657, 0.066), 0.017) + 0.22 * spot((0, 1.658, 0.095), 0.010) + 0.3 * spot((0.075, 1.67, -0.01), 0.02), 0, 1)), r


WHO = dict(w=1.22, tall=1.70, skin_tone="dcab8a", hair_tone="d8b26a", hair="tail", wear="rider", cloth="2f7f86", trim="f3efe2", second="333d4c")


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
