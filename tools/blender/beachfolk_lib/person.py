"""Young people of the beach: a slim body of rounded solids in a loose stance, their clothes and hair as skins of their own, and nineteen bones.
She looks along +z, her left is +x. Lengths in meters."""
import numpy as np

from .sdf import Box, Cone, Egg, Fn, Solid, V, both, noise, smax, smin
from .mesher import skin

F = np.float32


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def lin(h):
    c = np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)]) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(F)


def mix(a, b, t):
    t = np.asarray(t, F)[..., None]
    return a * (1 - t) + b * t


class Person:
    """w: 0 a young man, 1 a young woman; tall in meters"""

    def __init__(s, name, w=0.0, tall=1.8, skin_tone="c68e6c", hair_tone="4a2f1e", hair="short", wear="shorts", cloth="1f5f8b", trim="f2efe6", second="14202c", grip=False):
        s.name, s.w, s.tall, s.hair, s.wear, s.grip = name, w, tall, hair, wear, grip
        s.skin, s.hairc, s.cloth, s.trim, s.second = lin(skin_tone), lin(hair_tone), lin(cloth), lin(trim), lin(second)
        s.k = tall / 1.8
        s.joints()
        s.solids()

    def L(s, a, b):  # between a man's number and a woman's
        return a + (b - a) * s.w

    # ---- where the bones meet (for 1.80 m; everything is scaled to her height at the end)
    def joints(s):
        L = s.L
        sx = L(0.178, 0.15)
        a = np.radians(38)
        d = np.array([np.sin(a), -np.cos(a), 0.0])
        sh = np.array([sx, 1.455, -0.03])
        el = sh + d * 0.295
        wr = el + (d * 0.262 + np.array([0, 0, 0.035])) * 1.0
        hx = L(0.092, 0.096)
        s.J = dict(hips=(0, 0.985, 0), spine=(0, 1.10, 0.0), chest=(0, 1.27, -0.012), neck=(0, 1.505, -0.035), head=(0, 1.585, -0.012), tail=(0, 1.70, -0.11),
                   arm=sh, fore=el, hand=wr, thigh=(hx, 0.945, 0.0), shin=(hx + 0.008, 0.515, 0.012), foot=(hx + 0.012, 0.085, -0.028), toes=(hx + 0.022, 0.024, 0.098))
        s.J = {k: np.array(v, float) for k, v in s.J.items()}
        s.d = d
        order = [("hips", -1), ("spine", 0), ("chest", 1), ("neck", 2), ("head", 3), ("tail", 4)]
        s.bones = [(n, p, s.J[n]) for n, p in order]
        for side, m in (("L", 1), ("R", -1)):
            for n, p in (("arm", "chest"), ("fore", "arm"), ("hand", "fore"), ("thigh", "hips"), ("shin", "thigh"), ("foot", "shin"), ("toes", "foot")):
                pi = [b[0] for b in s.bones].index(p if p in ("chest", "hips") else p + side)
                s.bones.append((n + side, pi, s.J[n] * np.array([m, 1, 1])))
        s.ix = {b[0]: i for i, b in enumerate(s.bones)}

    # ---- the body
    def solids(s):
        L, J, w = s.L, s.J, s.w
        # trunk
        T = [
            Egg((0, 1.31, -0.012), (L(0.148, 0.122), 0.19, L(0.104, 0.09)), k=0.03),
            Egg((0, 1.13, 0.004), (L(0.128, 0.099), 0.16, L(0.086, 0.076)), k=0.06),
            Egg((0, 0.985, -0.006), (L(0.15, 0.158), 0.115, L(0.1, 0.1)), k=0.07),
        ] + both([
            Cone((0.105, 1.36, -0.045), (0.085, 1.15, -0.03), L(0.062, 0.045), 0.045, k=0.06),  # the wide muscle of the back
            Cone((0.03, 1.535, -0.04), (sx_(s) - 0.02, 1.475, -0.035), 0.036, L(0.046, 0.034), k=0.045),  # neck to shoulder
            Cone((0.02, 1.475, 0.028), (sx_(s) - 0.015, 1.482, -0.005), 0.012, 0.014, k=0.035),  # collar bone
            Egg((0.072, 0.93, -0.062), (L(0.083, 0.092), L(0.092, 0.095), L(0.075, 0.08)), k=0.045),  # seat
            Egg((0.022, 1.13, 0.076), (0.028, 0.12, 0.018), k=0.045),  # the stomach's two cords
        ])
        if w < 0.5:
            T += both([Egg((0.074, 1.375, 0.066), (0.078, 0.055, 0.034), (0, 0, -12), k=0.035)])
        else:
            T += both([Egg((0.058, 1.345, 0.056), (0.058, 0.062, 0.046), (-8, 10, 0), k=0.05)])
        T += [Cone((0, 1.47, -0.04), (0, 1.60, -0.016), L(0.057, 0.047), L(0.053, 0.045), k=0.04)]
        T += both([Cone((0.012, 1.485, 0.018), (0.042, 1.605, -0.02), 0.011, 0.012, k=0.025)])  # the cords of the throat
        s.trunk = Solid(T, cut=both([Egg((0.0, 1.13, -0.112), (0.012, 0.16, 0.02), k=0.03)]))
        # arm (her left)
        sh, el, wr, d = V(*J["arm"]), V(*J["fore"]), V(*J["hand"]), V(*s.d)
        r = L(1, 0.8)
        fd = (wr - el) / np.linalg.norm(wr - el)
        A = [
            Egg(sh + d * 0.02 + V(0.004, 0.0, 0), (0.056 * r + 0.004, 0.072, 0.058 * r + 0.004), (0, 0, 38), k=0.04),
            Cone(sh, el, 0.046 * r + 0.002, 0.036 * r + 0.003, k=0.04),
            Egg(sh + d * 0.165 + V(0, 0.0, 0.02), (0.03 * r, 0.075, 0.03 * r), (0, 0, 38), k=0.04),
            Egg(sh + d * 0.15 + V(0, 0, -0.02), (0.031 * r, 0.085, 0.03 * r), (0, 0, 38), k=0.04),
            Cone(el, wr, 0.035 * r + 0.003, 0.021 * r + 0.004, k=0.035),
            Egg(el + fd * 0.07 + V(0.006, 0.006, 0.004), (0.037 * r, 0.08, 0.036 * r), (0, 0, 38), k=0.035),
            Egg(el + V(-0.0, 0, -0.026), (0.016, 0.02, 0.014), k=0.025),
        ]
        A += s.hand_parts(wr, d, r)
        s.arm = Solid(both(A))
        # leg (her left)
        hp, kn, an, to = (V(*J[k]) for k in ("thigh", "shin", "foot", "toes"))
        q = L(1, 0.95)
        G = [
            Cone(hp + V(0.002, -0.02, 0.0), kn, L(0.083, 0.086), 0.046 * q, k=0.05),
            Egg((hp + kn) / 2 + V(0.004, 0.05, 0.03), (0.055 * q, 0.16, 0.045 * q), k=0.05),  # front of the thigh
            Egg((hp + kn) / 2 + V(0.002, 0.03, -0.034), (0.052 * q, 0.15, 0.042 * q), k=0.05),
            Egg(kn + V(0.024, 0.055, 0.03), (0.018, 0.035, 0.018), k=0.03),  # above the knee, both sides
            Egg(kn + V(-0.026, 0.045, 0.03), (0.02, 0.035, 0.018), k=0.03),
            Egg(kn + V(0, 0.0, 0.03), (0.031, 0.036, 0.022), k=0.022),  # knee cap
            Cone(kn, an + V(0, 0.02, 0), 0.043 * q, 0.027, k=0.04),
            Egg(kn + V(0.012, -0.13, -0.034), (0.036 * q, 0.1, 0.035 * q), k=0.03),  # calf, its two heads
            Egg(kn + V(-0.02, -0.14, -0.032), (0.034 * q, 0.11, 0.034 * q), k=0.03),
            Cone(kn + V(0, -0.05, 0.03), an + V(0, 0.05, 0.02), 0.013, 0.013, k=0.03),  # shin
            Cone(an + V(0, 0.13, -0.03), an + V(0.002, 0.0, -0.045), 0.011, 0.012, k=0.03),  # heel cord
            Egg(an + V(0.029, -0.002, 0.004), (0.011, 0.015, 0.013), k=0.018),  # ankle bones
            Egg(an + V(-0.028, 0.006, 0.01), (0.011, 0.015, 0.014), k=0.018),
        ] + s.foot_parts(an, to)
        s.leg = Solid(both(G), clip=lambda P, dd: smax(dd, 0.0015 - P[..., 1], 0.012))
        s.top = s.head_solid()
        s.hair_solid()
        s.body = Solid(s.trunk.add + s.arm.add + s.leg.add + s.top.add, cut=s.trunk.cut + s.top.cut, clip=lambda P, dd: smax(dd, 0.0015 - P[..., 1], 0.012))
        s.clothes()

    def hand_parts(s, wr, d, r):
        """palm toward the thigh, fingers a little bent. grip: closed round a bar"""
        r = 0.6 + 0.4 * r
        side, front = V(d[1] * -1, d[0], 0), V(0, 0, 1)  # (side: out of the back of the hand)
        c = wr + d * 0.052
        ang = 38
        H = [Box(c, (0.0135 * r + 0.001, 0.048, 0.04 * r), 0.012, (0, 0, ang), k=0.022), Egg(wr + d * 0.006, (0.021, 0.03, 0.026), (0, 0, ang), k=0.02)]
        bend = (0.75, 1.3, 1.1) if s.grip else (0.22, 0.34, 0.3)
        for i, (off, ln) in enumerate(((0.03, 0.074), (0.0105, 0.083), (-0.009, 0.077), (-0.0275, 0.06))):
            p = wr + d * (0.093 - abs(i - 1.2) * 0.003) + front * off * r
            t = 0.0
            for j, part in enumerate((0.45, 0.32, 0.25)):
                t += bend[j] * (1 + 0.12 * i)
                q = p + (d * np.cos(t) - side * np.sin(t)) * ln * part + front * off * 0.05
                H.append(Cone(p, q, (0.0092 - 0.0011 * j) * (0.94 + 0.06 * r), (0.0084 - 0.0012 * j) * (0.94 + 0.06 * r), k=0.006 if j else 0.012))
                p = q
        p = wr + d * 0.03 + front * 0.03 - side * 0.006
        a = p + d * 0.03 + front * 0.022 - side * 0.012
        b = a + d * 0.03 + front * 0.008 - side * (0.02 if s.grip else 0.006)
        e = b + d * 0.026 - front * 0.002 - side * (0.02 if s.grip else 0.004)
        H += [Egg(p + d * 0.012, (0.016, 0.03, 0.017), (0, 0, ang), k=0.02), Cone(p, a, 0.0135, 0.0112, k=0.014), Cone(a, b, 0.0108, 0.0098, k=0.006), Cone(b, e, 0.0098, 0.0075, k=0.005)]
        return H

    def foot_parts(s, an, to):
        k = s.L(1, 0.92)
        x = float(an[0])
        G = [
            Egg((x, 0.036, -0.066), (0.031 * k, 0.037, 0.036), k=0.025),  # heel
            Cone((x + 0.0, 0.075, -0.02), (x + 0.004, 0.036, 0.075), 0.033 * k, 0.024, k=0.03),  # instep
            Cone((x + 0.018, 0.026, -0.05), (x + 0.036 * k, 0.017, 0.07), 0.024, 0.016, k=0.025),  # outer edge
            Cone((x - 0.012, 0.045, 0.01), (x - 0.022 * k, 0.025, 0.095), 0.024, 0.023, k=0.025),  # inner, over the arch
            Egg((x + 0.006, 0.02, 0.09), (0.044 * k, 0.017, 0.03), k=0.02),  # ball
        ]
        # toes, the big one first
        for i, (tx, tz, ln, r) in enumerate(((-0.026, 0.108, 0.048, 0.0135), (-0.004, 0.114, 0.044, 0.0092), (0.0125, 0.109, 0.038, 0.0086), (0.0275, 0.1, 0.033, 0.0082), (0.0415, 0.088, 0.027, 0.0082))):
            a = V(x + tx * k, 0.021 if i else 0.02, tz - 0.018)
            m = V(x + (tx + 0.0015 * (i - 1)) * k, 0.0215 if i else 0.0185, tz + ln * 0.5)
            b = V(x + (tx + 0.002 * (i - 1)) * k, 0.0105 if i else 0.0145, tz + ln)
            G += [Cone(a, m, r * 1.05, r * 0.95, k=0.012), Cone(m, b, r * 0.95, r, k=0.004)]
        G[-1].k = 0.004
        return G

    # ---- the head. Eyes at 1.683, chin at 1.575, crown at 1.80
    def head_solid(s):
        L, w = s.L, s.w
        H = [
            Egg((0, 1.712, -0.02), (0.075, 0.087, 0.094), k=0.02),  # skull
            Egg((0, 1.695, 0.03), (L(0.063, 0.0595), 0.075, 0.052), k=0.035),  # face
            Egg((0, 1.632, 0.03), (L(0.047, 0.041), 0.05, L(0.05, 0.048)), k=0.035),
            Egg((0, 1.590, 0.063), (L(0.021, 0.014), 0.017, L(0.017, 0.014)), k=0.028),  # chin
            Cone((0, 1.734, 0.069), (0, 1.728, 0.069), 0.01, 0.01, k=0.03),
            Cone((0, 1.690, 0.081), (0, 1.658, 0.098), 0.0065, L(0.0085, 0.0075), k=0.012),  # nose
            Egg((0, 1.652, 0.097), (0.0095, 0.008, 0.0095), k=0.008),
            Egg((0, 1.6235, 0.0835), (0.021, L(0.0052, 0.006), 0.0088), k=0.006),  # lips
            Egg((0, 1.6135, 0.082), (0.0185, L(0.0058, 0.0068), 0.0088), k=0.006),
        ] + both([
            Cone((0.018, 1.598, 0.052), (L(0.054, 0.045), 1.630, -0.004), L(0.014, 0.010), L(0.013, 0.011), k=0.03),  # jaw
            Egg((0.042, 1.668, 0.052), (0.02, 0.014, 0.016), (0, 30, 20), k=0.025),  # cheek bone
            Cone((0.014, 1.7025, 0.0775), (0.047, 1.7045, 0.057), L(0.0072, 0.0045), 0.005, k=0.014),  # brow
            Egg((0.0125, 1.6525, 0.088), (0.0065, 0.0058, 0.0085), k=0.007),  # nostril wings
            Egg((0.0308, 1.6828, 0.0637), (0.0147, 0.0132, 0.0138), k=0.005),  # eye lids, the ball under them
            Egg((0.0735, 1.676, -0.012), (0.0055, 0.031, 0.018), (12, 24, 6), k=0.008),  # ear
            Egg((0.073, 1.651, -0.005), (0.0055, 0.01, 0.009), (0, 20, 0), k=0.008),
        ])
        C = both([
            Egg((0.031, 1.6825, 0.0805), (0.0165, 0.0105, 0.0095), (0, 14, 0), k=0.012),  # eye sockets
            Egg((0.0785, 1.677, -0.003), (0.0042, 0.018, 0.009), (12, 24, 6), k=0.005),
            Egg((0.0065, 1.6465, 0.0945), (0.0032, 0.0025, 0.005), k=0.002),
            Egg((0.0312, 1.6816, 0.0775), (0.0122, 0.0034, 0.0085), (0, 14, -4), k=0.0015),  # between the lids
        ]) + [Egg((0, 1.6187, 0.0935), (0.0205, 0.0013, 0.007), k=0.003)]
        return Solid(H, cut=C)

    def hair_solid(s):
        k = s.hair
        strands = lambda P: noise(P * V(1.0, 0.35, 1.0), 95, 3) * 0.0028 + noise(P * V(1, 0.6, 1), 210, 5) * 0.0011
        cap = lambda P, a: Egg((0, 1.716, -0.024), (0.08, 0.092, 0.099))(P) - a

        def edge(P):  # below this line there is no hair: forehead, temples, over the ears, the nape
            z = P[..., 2]
            x = np.abs(P[..., 0])
            front = 1.752 - 0.030 * smooth(0.02, 0.066, x)
            back = 1.612 if k != "bun" else 1.626
            line = front + (1.688 - front) * smooth(0.05, 0.005, z)
            line = line + (back - line) * smooth(-0.012, -0.05, z)
            return line - P[..., 1]
        adds = []
        if k == "short":
            def f(P):
                a = 0.004 + 0.012 * smooth(1.70, 1.80, P[..., 1]) + 0.007 * smooth(0.0, 0.08, P[..., 2]) * smooth(1.74, 1.80, P[..., 1])
                return smax(Egg((0, 1.716, -0.024), (0.079, 0.091, 0.098))(P) - a - strands(P) * 1.7, edge(P) + noise(P, 130, 1) * 0.0016, 0.006)
        elif k == "cap":  # a cap turned the right way round, short hair under its edge
            def f(P):
                return smax(cap(P, -0.001) - strands(P), np.maximum(edge(P), P[..., 1] - 1.735), 0.006)
        else:
            def f(P):
                a = 0.0045 + 0.004 * smooth(1.7, 1.79, P[..., 1])
                return smax(cap(P, a) - strands(P), edge(P) + noise(P, 130, 1) * 0.0014, 0.006)
            if k == "tail":
                adds = [Egg((0, 1.728, -0.128), (0.017, 0.017, 0.016), k=0.012), Cone((0, 1.726, -0.137), (0.004, 1.665, -0.172), 0.0165, 0.025, k=0.014), Cone((0.004, 1.665, -0.172), (0.0, 1.575, -0.168), 0.025, 0.019, k=0.02), Cone((0.0, 1.575, -0.168), (-0.004, 1.505, -0.152), 0.018, 0.005, k=0.02)]
            else:
                adds = [Egg((0, 1.772, -0.106), (0.034, 0.03, 0.032), k=0.01)]
        base = Fn(f, (-0.1, 1.55, -0.135), (0.1, 1.83, 0.1))
        s.hairs = Solid([base] + adds, clip=(lambda P, dd: dd - strands(P) * 0.8) if adds else None)

    # ---- clothes: skins a finger's breadth outside the body, ending in clean lines
    def clothes(s):
        s.layers = []
        L, J = s.L, s.J
        body = Solid(s.trunk.add + s.leg.add, cut=s.trunk.cut)
        arms = s.arm
        crease = lambda P, f, seed: noise(P * V(1, 0.45, 1), f, seed)
        if s.wear in ("shorts", "guardshorts", "rider"):
            hem, wide = (0.60, 0.030) if s.wear != "rider" else (0.575, 0.030)
            hp, kn = V(*J["thigh"]), V(*J["shin"])
            tubes = both([Cone(hp + V(0.01, -0.02, 0.002), V(kn[0] + 0.012, hem - 0.02, 0.012), 0.099, 0.083 + (0.006 if s.wear == "rider" else 0.0), k=0.03)])
            seat = [Egg((0, 0.985, -0.008), (L(0.163, 0.17), 0.13, L(0.118, 0.118)), k=0.04)] + both([Egg((0.072, 0.93, -0.066), (0.094, 0.1, 0.086), k=0.05)])
            sol = Solid(seat + tubes)

            def f(P):
                y = P[..., 1]
                d1 = sol(P) - crease(P, 34, 2) * 0.0045 * smooth(1.04, 0.9, y) - crease(P, 70, 4) * 0.0012
                d1 = smin(d1, body(P) - 0.006, 0.012)
                waist = 1.062 - 0.012 * smooth(0, 0.1, P[..., 2])
                d1 = np.maximum(d1, np.maximum(y - waist, hem + 0.010 * np.abs(P[..., 0]) - y))
                inside = smin(sol(P), body(P) - 0.004, 0.01) + 0.006  # (hollow from below, so the hem is an opening and not a plate)
                return np.maximum(d1, -np.where(y < hem + 0.055, inside, 1.0))
            s.layers.append(("shorts", Solid([Fn(f, (-0.24, hem - 0.01, -0.2), (0.24, 1.08, 0.18))]), s.paint_shorts, 0.0042, 0.85))
        if s.wear in ("guard", "guardshorts", "rider"):
            tr = Solid(s.trunk.add + arms.add, cut=s.trunk.cut)
            sh, el, wr, d = V(*J["arm"]), V(*J["fore"]), V(*J["hand"]), V(*s.d)
            cut = {"guard": 0.50, "guardshorts": 0.18, "rider": 0.17}[s.wear]
            loose = 0.011 if s.wear == "rider" else 0.0052
            low = {"guard": 1.0, "guardshorts": 0.965, "rider": 0.95}[s.wear]

            def f(P):
                x = np.abs(P[..., 0])
                Q = np.stack([x, P[..., 1], P[..., 2]], -1)
                along = (Q - sh) @ d
                off = np.linalg.norm(Q - sh - along[..., None] * d, axis=-1)
                on_arm = smooth(0.0, 0.03, x - 0.155) * (off < 0.12)
                d1 = tr(P) - loose - (crease(P, 40, 6) * 0.004 + 0.002) * (loose > 0.008) - crease(P, 60, 7) * 0.0008
                if loose > 0.008:  # a shirt hangs from the chest and stands off the arm
                    d1 = smin(d1, Egg((0, 1.13, 0.004), (0.15, 0.3, 0.115))(P), 0.03)
                    d1 = smin(d1, Solid(both([Cone(sh + d * 0.03, sh + d * 0.2, 0.062, 0.066)]))(P), 0.03)
                neck = np.linalg.norm((P - V(0, 1.535, -0.02)) * V(1, 1, 0.9), axis=-1)
                d1 = np.maximum(d1, np.maximum(L(0.072, 0.066) - neck, P[..., 1] - 1.528))
                d1 = np.maximum(d1, np.where(on_arm > 0.5, along - cut, low - P[..., 1]))
                if loose > 0.008:
                    inner = Solid(both([Cone(sh, sh + d * 0.25, 0.052, 0.057)]))(P) + 0.0
                    d1 = np.maximum(d1, -np.where(along > cut - 0.03, inner, 1.0) * (on_arm > 0.5) - 1.0 * (on_arm <= 0.5))
                return d1
            e = sh + d * (cut + 0.02)
            s.layers.append(("top", Solid([Fn(f, (-max(e[0] + 0.05, 0.27), low - 0.02, -0.19), (max(e[0] + 0.05, 0.27), 1.56, 0.17))]), s.paint_top, 0.0042, 0.8))
        if s.wear == "guard":  # the swimsuit under the rash guard: high at the hip
            def f(P):
                x, y = np.abs(P[..., 0]), P[..., 1]
                d1 = body(P) - 0.0035
                line = 0.862 + 0.105 * smooth(0.035, 0.15, x)
                line = line - 0.045 * smooth(0.0, -0.07, P[..., 2]) * smooth(0.02, 0.12, x)
                return np.maximum(d1, np.maximum(line - y, y - 1.06))
            s.layers.append(("suit", Solid([Fn(f, (-0.2, 0.80, -0.19), (0.2, 1.08, 0.16))]), s.paint_suit, 0.004, 0.75))
        if s.hair == "cap":
            crown = Egg((0, 1.722, -0.022), (0.089, 0.1, 0.106))
            bill = Egg((0, 1.752, 0.105), (0.074, 0.006, 0.072), (9, 0, 0))

            def f(P):
                d1 = np.maximum(crown(P), 1.735 - P[..., 1] - 0.10 * smooth(0.02, -0.10, P[..., 2]) * 0.35)
                b = np.maximum(np.abs(bill(P)) * 0 + bill(P), 0.05 - P[..., 2])
                return smin(d1, b, 0.006)
            s.layers.append(("cap", Solid([Fn(f, (-0.11, 1.68, -0.15), (0.11, 1.84, 0.19))]), s.paint_cap, 0.0035, 0.8))

    # ---- colors
    def paint_skin(s, P, N, sh):
        c = np.tile(s.skin, (len(P), 1))
        red, dark, pale = s.skin * V(1.12, 0.72, 0.66), s.skin * V(0.62, 0.55, 0.52), np.minimum(s.skin * V(1.12, 1.12, 1.14) + 0.03, 1)
        y, x, z = P[:, 1], np.abs(P[:, 0]), P[:, 2]
        blob = lambda c0, r: np.exp(-((np.stack([x, y, z], -1) - V(*c0)) ** 2).sum(-1) / (r * r))
        J = s.J
        c = mix(c, red, 0.5 * np.clip(blob((0.046, 1.655, 0.06), 0.022) + blob((0, 1.65, 0.1), 0.014) + blob((0.075, 1.67, -0.01), 0.022) * 0.8 + blob(J["shin"] + np.array([0, 0, 0.045]), 0.04) * 0.7 + blob(J["foot"] + np.array([0, -0.05, -0.05]), 0.035) * 0.6 + blob(J["toes"] + np.array([0, 0, 0.04]), 0.045) * 0.5 + blob(J["fore"], 0.035) * 0.5 + blob(J["hand"] + s.d * 0.12, 0.05) * 0.5, 0, 1))
        c = mix(c, pale, 0.45 * smooth(0.02, 0.0, y) * (N[:, 1] < -0.3) + 0.0 * y)
        c = mix(c, red * V(0.86, 0.7, 0.74), 0.75 * np.clip(blob((0.0, 1.6185, 0.092), 0.0105) + blob((0.012, 1.6185, 0.089), 0.008), 0, 1) * (s.w * 0.4 + 0.6))  # lips
        if s.w < 0.5:
            c = mix(c, s.hairc, 0.16 * smooth(1.645, 1.615, y) * smooth(1.565, 1.585, y) * (z > -0.0))
        c = c * (1 + 0.035 * noise(P, 26, 9) + 0.02 * noise(P, 80, 2))[:, None]
        rough = 0.56 + 0.08 * noise(P, 40, 4) - 0.1 * blob((0, 1.69, 0.08), 0.05)
        return c * (0.35 + 0.65 * sh)[:, None], rough

    def paint_hair(s, P, N, sh):
        c = np.tile(s.hairc, (len(P), 1)) * (1 + 0.38 * noise(P * V(1, 0.3, 1), 120, 3) + 0.25 * smooth(1.72, 1.8, P[:, 1]))[:, None]
        band = (s.hair == "tail") * smooth(0.012, 0.008, np.linalg.norm(P - V(0, 1.7275, -0.132), axis=-1) - 0.008)
        return mix(c, s.cloth, band) * (0.35 + 0.65 * sh)[:, None], np.full(len(P), 0.58, F)

    def paint_shorts(s, P, N, sh):
        c = np.tile(s.second if s.wear == "rider" else s.cloth, (len(P), 1))
        return c * (1 + 0.05 * noise(P, 60, 1))[:, None] * (0.3 + 0.7 * sh)[:, None], np.full(len(P), 0.86, F)

    def paint_top(s, P, N, sh):
        c = np.tile(s.cloth if s.wear != "guardshorts" else s.second, (len(P), 1))
        if s.wear == "rider":
            c = mix(np.tile(s.trim, (len(P), 1)), s.cloth, smooth(0.0, 0.006, P[:, 1] - 1.492))
        return c * (1 + 0.04 * noise(P, 50, 1))[:, None] * (0.3 + 0.7 * sh)[:, None], np.full(len(P), 0.62 if s.wear != "rider" else 0.88, F)

    def paint_suit(s, P, N, sh):
        return np.tile(s.second, (len(P), 1)) * (0.3 + 0.7 * sh)[:, None], np.full(len(P), 0.6, F)

    def paint_cap(s, P, N, sh):
        c = np.tile(s.trim, (len(P), 1))
        c = mix(c, s.cloth, smooth(0.062, 0.066, P[:, 2]) * (P[:, 1] < 1.785))
        return c * (0.35 + 0.65 * sh)[:, None], np.full(len(P), 0.85, F)

    # ---- which bone moves what
    def weigh(s, P):
        J, n = s.J, len(s.bones)
        W = np.zeros((len(P), n), F)
        x, ax = P[:, 0], np.abs(P[:, 0])
        Q = np.stack([ax, P[:, 1], P[:, 2]], -1)
        cut = lambda at, nrm, wd: smooth(-1, 1, ((Q - V(*at)) @ (V(*nrm) / np.linalg.norm(nrm))) / wd)
        y = P[:, 1]
        # up the trunk
        sp, ch, ne, he = smooth(1.03, 1.15, y), smooth(1.16, 1.33, y), smooth(1.47, 1.54, y), smooth(1.565, 1.615, y + 0.35 * (P[:, 2] + 0.02))
        tail = smooth(-0.118, -0.137, P[:, 2]) * (y > 1.48) * (s.hair == "tail")
        W[:, s.ix["hips"]] = 1 - sp
        W[:, s.ix["spine"]] = sp * (1 - ch)
        W[:, s.ix["chest"]] = ch * (1 - ne)
        W[:, s.ix["neck"]] = ne * (1 - he)
        W[:, s.ix["head"]] = he * (1 - tail)
        W[:, s.ix["tail"]] = he * tail
        d = s.d
        dt, da, dl = s.trunk(P), s.arm(P), s.leg(P)
        arm = cut(J["arm"] + np.array([-0.012, -0.0, 0]), (1.0, -0.25, 0), 0.055) * smooth(-0.022, 0.02, dt - da) * (y > 0.7) * (y < 1.56)
        leg = cut(J["thigh"] + np.array([0, -0.005, 0]), (0.22, -1.0, 0.12), 0.075) * (dl < da)
        left = smooth(-0.012, 0.012, x)
        fd = J["hand"] - J["fore"]
        fo, ha = cut(J["fore"], d, 0.036), cut(J["hand"], fd, 0.022)
        sh, ft = cut(J["shin"], (0, -1, 0.06), 0.05), cut(J["foot"] + np.array([0, 0.012, 0]), (0, -1, 0.55), 0.034)
        tt = cut(J["toes"], (0, 0.15, 1), 0.016)
        W *= (1 - np.maximum(arm, leg))[:, None]
        for side, m in (("L", left), ("R", 1 - left)):
            for n_, v in (("arm", arm * (1 - fo)), ("fore", arm * fo * (1 - ha)), ("hand", arm * fo * ha), ("thigh", leg * (1 - sh)), ("shin", leg * sh * (1 - ft)), ("foot", leg * sh * ft * (1 - tt)), ("toes", leg * sh * ft * tt)):
                W[:, s.ix[n_ + side]] += v * m
        i = np.argsort(-W, 1)[:, :4]
        w = np.take_along_axis(W, i, 1)
        w[w < 0.004] = 0
        return i, w / w.sum(1, keepdims=True)

    # ---- everything as one mesh of about `count` triangles
    def build(s, count, h=0.0045):
        out = []
        k = count / 10000
        w, f = s.J["hand"], s.J["foot"]
        hy = w[1] + 0.035
        whole = ([-0.95, 0.105, -0.3], [0.95, 1.535, 0.3])
        parts = [(s.body, h, 3700, whole, 0),
                 (s.body, 0.0024, 2500, ([-0.13, 1.525, -0.16], [0.13, 1.85, 0.16]), 0),
                 (s.arm, 0.0028, 620, ([w[0] - 0.05, 0.75, -0.16], [w[0] + 0.25, hy, 0.16]), 1),
                 (s.leg, 0.0028, 900, ([0.01, -0.01, -0.16], [0.24, 0.115, 0.22]), 1)]
        for sol, hh, n, box, twin in parts:
            P, N, T, sh = skin(sol, hh, int(n * k), box=box)
            if sol is s.body and box is whole:  # (the hands have a mesh of their own)
                T = T[~((np.abs(P[:, 0]) > w[0] - 0.05) & (P[:, 1] < hy - 0.012))[T].all(1)]
            gone = np.zeros(len(T), bool)
            for name, so, paint, _, _ in s.layers:
                hid = so(P) < -0.001
                if name == "shorts":
                    hid |= (P[:, 1] > 0.665) & (P[:, 1] < 1.045) & (np.abs(P[:, 0]) < 0.2)
                gone |= hid[T].all(1)
            gone |= (s.hairs(P) < -0.004)[T].all(1)
            T = T[~gone]
            if not len(T):
                continue
            c, r = s.paint_skin(P, N, sh)
            out.append((P, N, c, r, T, 0))
            if twin and sol is s.arm and getattr(s, "armR", None):  # (a right hand of her own: closed round what it holds)
                P, N, T, sh = skin(s.armR, hh, int(n * k), box=box)
                c, r = s.paint_skin(P, N, sh)
            if twin:
                m = V(-1, 1, 1)
                out.append((P * m, N * m, c, r, T[:, [0, 2, 1]], 0))
        share = {"shorts": 1100, "top": 1500, "suit": 500, "cap": 600, "hair": 1100, **getattr(s, "share", {})}
        for name, sol, paint, hh, _ in s.layers:
            P, N, T, sh = skin(sol, hh, int(share[name] * k), relax=0)
            c, r = paint(P, N, sh)
            out.append((P, N, c, r, T, {"shorts": 1, "top": 2, "suit": 4, "cap": 5}[name]))
        P, N, T, sh = skin(s.hairs, getattr(s, "hair_h", 0.0028), int(share["hair"] * k), relax=0)
        c, r = s.paint_hair(P, N, sh)
        out.append((P, N, c, r, T, 6))
        out.append(s.eyes(count))
        P, N, C = (np.concatenate([o[i] for o in out]) for i in (0, 1, 2))
        R = np.concatenate([np.stack([o[3], np.full(len(o[3]), o[5], F)], -1) for o in out])
        base, Ts = 0, []
        for o in out:
            Ts.append(o[4] + base)
            base += len(o[0])
        T = np.concatenate(Ts)
        used = np.unique(T)
        re = np.full(len(P), -1)
        re[used] = np.arange(len(used))
        P, N, C, R, T = P[used], N[used], C[used], R[used], re[T]
        J, W = s.weigh(P)
        return P * s.k, N, C, R, T, J, W

    def eyes(s, count):
        n, m = (10, 6) if count > 5000 else (7, 4)
        P, C, T = [], [], []
        for side in (1, -1):
            b = len(P)
            for i in range(m + 1):
                a = i / m * 1.25
                for j in range(n):
                    t = j / n * 2 * np.pi
                    q = V(np.sin(a) * np.cos(t), np.sin(a) * np.sin(t), np.cos(a))
                    P.append(V(side * 0.031, 1.6828, 0.0645) + q * 0.0119)
                    C.append(V(0.012, 0.01, 0.01) if a < 0.22 else lin("5b4128") if a < 0.62 else lin("bdb4aa"))
            for i in range(m):
                for j in range(n):
                    k, l = b + i * n + j, b + i * n + (j + 1) % n
                    T += [(k, k + n, l + n), (k, l + n, l)]
        P = np.array(P, F)
        N = P - np.where(P[:, :1] > 0, V(0.031, 1.6828, 0.0645), V(-0.031, 1.6828, 0.0645))
        return P, N / np.linalg.norm(N, axis=1, keepdims=True), np.array(C, F), np.full(len(P), 0.15, F), np.array(T), 7


def sx_(s):
    return s.L(0.178, 0.15)
