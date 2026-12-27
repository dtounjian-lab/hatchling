"""The four wheeler of the beach patrol: 2.05 m long, 1.2 m wide, tires of 62 cm and 25 cm wide. It stands on y = 0, drives along +z.
Three pieces: the machine, the bars with the front fork's top, one wheel (drawn four times). uv: (roughness, what it is)."""
import numpy as np

from .sdf import Box, Cone, Egg, Fn, Solid, V, both, noise, smax
from .mesher import skin, simplify, smooth_normals
from .person import lin, mix, smooth

F = np.float32
HALF_BASE, HALF_TRACK, R_TIRE, W_TIRE = 0.64, 0.47, 0.31, 0.25
PAINT, DARK, METAL, LAMP, TAIL, SEAT, RUBBER = 10, 11, 12, 13, 14, 15, 16
RED, BLACK, GREY, STEEL = lin("a3251d"), lin("17181a"), lin("3a3d40"), lin("8d9296")


class Kit:
    def __init__(s):
        s.o = []

    def add(s, P, N, T, color, rough, kind, shade=None):
        c = np.tile(np.asarray(color, F), (len(P), 1)) if np.ndim(color) == 1 else color
        if shade is not None:
            c = c * (0.3 + 0.7 * shade)[:, None]
        s.o.append((P.astype(F), N.astype(F), c, np.stack([np.full(len(P), rough, F), np.full(len(P), kind, F)], -1), np.asarray(T)))

    def solid(s, sol, h, count, color, rough, kind, box=None):
        P, N, T, sh = skin(sol, h, count, relax=0, box=box)
        s.add(P, N, T, color, rough, kind, sh)

    def tube(s, pts, r, n=8, color=BLACK, rough=0.5, kind=METAL, closed=False, bend=3):
        """a bent pipe through the points"""
        q = np.array(pts, float)
        if bend > 1 and len(q) > 2:  # (corners rounded)
            out = [q[0]]
            for i in range(1, len(q) - 1):
                a, b, c = q[i - 1], q[i], q[i + 1]
                k = min(0.06, np.linalg.norm(a - b) * 0.45, np.linalg.norm(c - b) * 0.45)
                p0, p1 = b + (a - b) / np.linalg.norm(a - b) * k, b + (c - b) / np.linalg.norm(c - b) * k
                out += [(1 - t) ** 2 * p0 + 2 * t * (1 - t) * b + t * t * p1 for t in np.linspace(0, 1, bend + 1)]
            q = np.array(out + [q[-1]])
        d = np.gradient(q, axis=0)
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        up = np.array([0, 1, 0.0]) if abs(d[0][1]) < 0.9 else np.array([1, 0, 0.0])
        P, N = [], []
        for i in range(len(q)):
            x = np.cross(up, d[i])
            x /= np.linalg.norm(x)
            y = np.cross(d[i], x)
            up = y
            for j in range(n):
                a = j / n * 2 * np.pi
                m = x * np.cos(a) + y * np.sin(a)
                P.append(q[i] + m * r)
                N.append(m)
        T = []
        for i in range(len(q) - 1):
            for j in range(n):
                a, b = i * n + j, i * n + (j + 1) % n
                T += [(a, b, b + n), (a, b + n, a + n)]
        T += [(0, j + 1, j) for j in range(1, n - 1)] + [((len(q) - 1) * n, (len(q) - 1) * n + j, (len(q) - 1) * n + j + 1) for j in range(1, n - 1)]
        s.add(np.array(P), np.array(N), T, color, rough, kind)

    def mirror_last(s, k=1):
        for P, N, c, r, T in list(s.o[-k:]):
            m = V(-1, 1, 1)
            s.o.append((P * m, N * m, c, r, np.asarray(T)[:, [0, 2, 1]]))

    def done(s):
        P, N, C, R = (np.concatenate([o[i] for o in s.o]) for i in range(4))
        b, T = 0, []
        for o in s.o:
            T.append(o[4] + b)
            b += len(o[0])
        return P, N, C, R, np.concatenate(T)


def cyl(y, z, r):  # distance to a cylinder along x
    return lambda P: np.hypot(P[..., 1] - y, P[..., 2] - z) - r


def machine(k=1.0):
    K = Kit()
    n = lambda c: max(60, int(c * k))
    seg = 8 if k > 0.6 else 5
    # ---- plastic: two pairs of fenders, the nose, the tank
    arch = [cyl(R_TIRE + 0.02, z, 0.385) for z in (HALF_BASE, -HALF_BASE)]

    def shell(z0, sgn):
        def f(P):
            x, y, z = np.abs(P[..., 0]), P[..., 1], P[..., 2]
            r = np.hypot(y - R_TIRE - 0.02, (z - z0) * 0.94)
            d = np.maximum(np.abs(r - 0.415) - 0.018, np.maximum(x - 0.605, 0.18 - x))
            d = np.maximum(d, 0.50 + 0.10 * smooth(0.0, 0.3, (z - z0) * sgn * -1) - y)  # (longer in the wheel's lee)
            return d + 0.010 * smooth(0.52, 0.6, x) * 0
        return f
    nose = [Box((0, 0.80, 0.60), (0.20, 0.10, 0.36), 0.05, (9, 0, 0), k=0.08, taper=(0.2, 0.05)), Box((0, 0.68, 0.86), (0.27, 0.115, 0.10), 0.05, (-14, 0, 0), k=0.07),
            Fn(shell(HALF_BASE, 1), (-0.62, 0.45, 0.18), (0.62, 0.80, 1.10), k=0.05), Box((0, 0.745, 0.64), (0.40, 0.028, 0.32), 0.025, (4, 0, 0), k=0.06), Box((0, 0.83, 0.16), (0.125, 0.09, 0.26), 0.06, (-10, 0, 0), k=0.10, taper=(0.3, 0.0))]
    side = both([Box((0.17, 0.66, 0.12), (0.055, 0.12, 0.25), 0.04, (0, 0, -8), k=0.05)])
    K.solid(Solid(nose + side, cut=[Fn(arch[0], (-0.7, 0, 0.2), (0.7, 0.75, 1.1), k=0.015)] + both([Egg((0.165, 0.735, 0.965), (0.088, 0.062, 0.05), (-10, 12, 0), k=0.012)]) + [Box((0, 0.665, 0.985), (0.10, 0.045, 0.05), 0.01, (-14, 0, 0), k=0.01)]), 0.0075, n(2600), RED, 0.32, PAINT)
    tail = [Fn(shell(-HALF_BASE, -1), (-0.62, 0.45, -1.10), (0.62, 0.80, -0.18), k=0.05), Box((0, 0.755, -0.66), (0.42, 0.03, 0.34), 0.025, (-3, 0, 0), k=0.06), Box((0, 0.70, -0.92), (0.24, 0.07, 0.08), 0.04, k=0.06)]
    K.solid(Solid(tail, cut=[Fn(arch[1], (-0.7, 0, -1.1), (0.7, 0.75, -0.2), k=0.015)]), 0.0075, n(1500), RED, 0.32, PAINT)
    # ---- the seat, long enough for two
    K.solid(Solid([Box((0, 0.835, -0.30), (0.150, 0.055, 0.40), 0.05, (0, 0, 0), k=0.05, taper=(0.12, 0)), Box((0, 0.87, 0.03), (0.105, 0.045, 0.11), 0.04, (-22, 0, 0), k=0.09), Box((0, 0.872, -0.58), (0.14, 0.03, 0.12), 0.03, (6, 0, 0), k=0.05)]), 0.008, n(500), BLACK * 1.3, 0.78, SEAT)
    # ---- engine, frame, floor for the feet
    eng = [Box((0, 0.40, 0.04), (0.125, 0.12, 0.22), 0.03, k=0.03), Box((0, 0.56, 0.0), (0.095, 0.10, 0.12), 0.02, (8, 0, 0), k=0.03), Box((0, 0.44, -0.45), (0.11, 0.09, 0.26), 0.03, k=0.04), Box((0, 0.46, 0.56), (0.11, 0.10, 0.20), 0.03, k=0.04), Box((0, 0.56, -0.62), (0.13, 0.13, 0.22), 0.04, k=0.05), Box((0, 0.62, 0.52), (0.14, 0.10, 0.22), 0.04, k=0.05)]
    eng += both([Cone((0.13, 0.42, 0.10), (0.155, 0.42, 0.10), 0.085, 0.075, k=0.01), Cone((0.135, 0.45, -0.12), (0.15, 0.45, -0.12), 0.06, 0.05, k=0.01)])
    fins = Fn(lambda P: np.abs(np.mod(P[..., 1], 0.026) - 0.013) - 0.006, (-0.14, 0.50, -0.14), (0.14, 0.645, 0.15), k=0.0)
    del fins
    K.solid(Solid(eng), 0.009, n(800), GREY, 0.5, DARK)
    for sg in (1, -1):
        w = [Box((sg * 0.325, 0.315, 0.02), (0.125, 0.012, 0.27), 0.01, k=0.02), Box((sg * 0.30, 0.40, 0.29), (0.145, 0.095, 0.012), 0.01, (-28, 0, 0), k=0.03), Box((sg * 0.30, 0.42, -0.265), (0.145, 0.11, 0.012), 0.01, (24, 0, 0), k=0.03)]
        K.solid(Solid(w), 0.009, n(170), BLACK * 1.5, 0.8, DARK)
    # ---- arms, shocks and hubs
    for z0 in (HALF_BASE, -HALF_BASE):
        for sg in (1, -1):
            for dz in (0.13, -0.13):
                K.tube([(sg * 0.10, 0.355, z0 + dz), (sg * 0.345, 0.285, z0 + dz * 0.15)], 0.013, seg - 2, BLACK, 0.5, DARK)
            K.tube([(sg * 0.10, 0.46, z0), (sg * 0.345, 0.385, z0)], 0.012, seg - 2, BLACK, 0.5, DARK)
            K.tube([(sg * 0.12, 0.32, z0), (sg * 0.38, 0.31, z0)], 0.02, seg, STEEL * 0.6, 0.4, METAL)  # drive shaft
            a, b = np.array([sg * 0.285, 0.34, z0 + 0.035]), np.array([sg * 0.165, 0.69, z0 - 0.0])
            K.tube([a, b], 0.017, seg, STEEL, 0.35, METAL)
            if k > 0.6:  # its spring
                t = np.linspace(0.18, 0.95, 34)
                d = (b - a) / np.linalg.norm(b - a)
                x = np.cross(d, [0, 0, 1.0])
                x /= np.linalg.norm(x)
                y = np.cross(d, x)
                K.tube([a + (b - a) * u + (x * np.cos(u * 34) + y * np.sin(u * 34)) * 0.031 for u in t], 0.0055, 4, RED * 0.9, 0.4, DARK, bend=1)
            else:
                K.tube([a + (b - a) * 0.2, a + (b - a) * 0.95], 0.032, 6, RED * 0.6, 0.6, DARK)
            K.tube([(sg * 0.335, 0.31, z0), (sg * 0.385, 0.31, z0)], 0.055, seg + 2, GREY, 0.5, METAL)
    # ---- racks, bull bar, muffler
    r = 0.0125
    for z0, z1, y in ((0.36, 0.98, 0.915), (-0.50, -1.06, 0.915)):
        K.tube([(-0.40, y, z0), (-0.42, y, z1), (0.42, y, z1), (0.40, y, z0), (-0.40, y, z0)], r, seg, BLACK, 0.45, METAL)
        for i in range(5 if k > 0.6 else 3):
            x = np.linspace(-0.28, 0.28, 5 if k > 0.6 else 3)[i]
            K.tube([(x, y, z0), (x, y, z1)], r * 0.8, seg - 2, BLACK, 0.45, METAL)
        for sg in (1, -1):
            for z in (z0 + (z1 - z0) * 0.12, z0 + (z1 - z0) * 0.85):
                K.tube([(sg * 0.33, y, z), (sg * 0.27, 0.74, z - 0.02 * np.sign(z1))], r * 0.9, seg - 2, BLACK, 0.45, METAL)
    K.tube([(-0.22, 0.42, 0.80), (-0.25, 0.44, 1.07), (-0.25, 0.80, 1.09), (0.25, 0.80, 1.09), (0.25, 0.44, 1.07), (0.22, 0.42, 0.80)], 0.016, seg, BLACK, 0.45, METAL)
    K.tube([(-0.25, 0.60, 1.08), (0.25, 0.60, 1.08)], 0.013, seg, BLACK, 0.45, METAL)
    K.tube([(0.20, 0.55, -0.55), (0.20, 0.57, -1.00)], 0.058, seg + 4, STEEL * 0.55, 0.35, METAL)
    K.tube([(0.20, 0.57, -1.00), (0.20, 0.572, -1.045)], 0.02, seg, BLACK, 0.7, DARK)
    # ---- lamps: a clear eye each side, two red ones behind
    for sg in (1, -1):
        K.solid(Solid([Egg((sg * 0.165, 0.735, 0.952), (0.080, 0.054, 0.030), (-10, sg * 12, 0))]), 0.006, n(120), V(0.9, 0.88, 0.8), 0.12, LAMP)
        K.solid(Solid([Box((sg * 0.40, 0.715, -1.03), (0.055, 0.026, 0.016), 0.012)]), 0.006, n(80), V(0.45, 0.02, 0.015), 0.25, TAIL)
    # ---- on the rear rack: a strapped cooler, the rake of the patrol
    K.solid(Solid([Box((-0.05, 1.035, -0.79), (0.235, 0.10, 0.155), 0.018)]), 0.009, n(110), lin("e9e6dc"), 0.55, DARK)
    K.solid(Solid([Box((-0.05, 1.158, -0.79), (0.245, 0.028, 0.165), 0.018)]), 0.009, n(90), lin("2f6f86"), 0.5, DARK)
    for x in (-0.18, 0.08):
        K.tube([(x, 0.92, -0.625), (x, 1.19, -0.622), (x, 1.19, -0.958), (x, 0.92, -0.955)], 0.009, 4, BLACK, 0.8, DARK, bend=1)
    # ---- the number plate of the patrol on the nose is drawn by the game (place at rest)
    return K.done()


def bars(k=1.0):
    """turns about the stem, which leans back: origin at (0, 0.88, 0.36)"""
    K = Kit()
    seg = 8 if k > 0.6 else 5
    K.tube([(0, 0.80, 0.385), (0, 1.045, 0.30)], 0.028, seg, BLACK, 0.5, DARK)
    K.tube([(-0.385, 1.085, 0.215), (-0.17, 1.10, 0.28), (-0.10, 1.05, 0.30), (0.10, 1.05, 0.30), (0.17, 1.10, 0.28), (0.385, 1.085, 0.215)], 0.0125, seg, BLACK, 0.4, METAL)
    for sg in (1, -1):
        K.tube([(sg * 0.27, 1.0925, 0.248), (sg * 0.39, 1.085, 0.214)], 0.0185, seg, BLACK * 0.8, 0.9, RUBBER)
        K.tube([(sg * 0.255, 1.095, 0.262), (sg * 0.30, 1.088, 0.305), (sg * 0.40, 1.075, 0.285)], 0.0065, 4, STEEL, 0.35, METAL, bend=2)
    K.solid(Solid([Box((0, 1.085, 0.30), (0.075, 0.045, 0.05), 0.025, (-30, 0, 0))]), 0.008, max(60, int(260 * k)), BLACK * 1.4, 0.5, DARK)
    P, N, C, R, T = K.done()
    return P - V(0, 0.88, 0.36), N, C, R, T


def wheel(k=1.0):
    """axle along x, its outside at +x. A balloon tire with chevrons of rubber, a steel rim with holes"""
    K = Kit()
    n = 28 if k > 0.6 else 16
    prof = [(0.085, 0.150), (0.112, 0.165), (0.122, 0.200), (0.125, 0.240), (0.116, 0.272), (0.095, 0.287), (0.05, 0.292), (0.0, 0.293)]
    prof = prof + [(-x, r) for x, r in prof[-2::-1]]
    if k <= 0.6:
        prof = prof[::2]
    P, T = [], []
    for i in range(n):
        a = i / n * 2 * np.pi
        for x, r in prof:
            P.append((x, r * np.cos(a), r * np.sin(a)))
    m = len(prof)
    for i in range(n):
        for j in range(m - 1):
            a, b = i * m + j, (i + 1) % n * m + j
            T += [(a, a + 1, b + 1), (a, b + 1, b)]
    P, T = np.array(P, F), np.array(T)
    N = smooth_normals(P, T)
    if (N * P * V(0.3, 1, 1)).sum() < 0:
        T = T[:, [0, 2, 1]]
        N = -N
    K.add(P, N, T, BLACK * 1.1, 0.92, RUBBER)
    # knobs: chevrons, and lugs over the shoulder
    kn = 16 if k > 0.6 else 12
    for i in range(kn):
        for sg in (1, -1):
            a0 = (i + (0.5 if sg < 0 else 0)) / kn * 2 * np.pi
            for x0, x1, da, w, h in ((0.006, 0.066, 0.075, 0.017, 0.020), (0.072, 0.121, 0.085, 0.020, 0.018)):
                Q = []
                for up in (0, 1):
                    for (x, ang) in ((x0, 0), (x1, da)):
                        for s2 in (-1, 1):
                            drop = 0.0 if x < 0.07 else 0.032 * ((x - 0.07) / 0.05) ** 2
                            r = 0.288 - drop + up * h
                            a = a0 + ang + s2 * w * (0.8 if up else 1.0) / 0.3
                            Q.append((sg * (x + 0.004 * up * (x > 0.1)), r * np.cos(a), r * np.sin(a)))
                Q = np.array(Q, F)
                f = [(4, 5, 7, 6), (0, 4, 6, 2), (1, 3, 7, 5), (0, 1, 5, 4), (2, 6, 7, 3)]
                p, t = [], []
                for q in f:
                    b = len(p)
                    p += [Q[z] for z in q]
                    t += [(b, b + 1, b + 2), (b, b + 2, b + 3)]
                p, t = np.array(p, F), np.array(t)
                nn = np.zeros_like(p)
                for tr in t:
                    v = np.cross(p[tr[1]] - p[tr[0]], p[tr[2]] - p[tr[0]])
                    c = p[tr].mean(0) - Q.mean(0)
                    if (v * c).sum() < 0:
                        v = -v
                    nn[tr] = v / max(np.linalg.norm(v), 1e-9)
                g = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
                fl = (g * nn[t[:, 0]]).sum(1) < 0
                t[fl] = t[fl][:, [0, 2, 1]]
                K.add(p, nn, t, BLACK * 1.35, 0.95, RUBBER)
    # the rim: a dish with a hub, seen from outside; dark inside
    pr = [(0.0, 0.078), (0.032, 0.080), (0.045, 0.074), (0.050, 0.045), (0.060, 0.030), (0.120, 0.028), (0.128, 0.040), (0.139, 0.058), (0.151, 0.088), (0.156, 0.098)]
    P, T = [], []
    for i in range(n):
        a = i / n * 2 * np.pi
        for r, x in pr:
            P.append((x, r * np.cos(a), r * np.sin(a)))
    m = len(pr)
    for i in range(n):
        for j in range(m - 1):
            a, b = i * m + j, (i + 1) % n * m + j
            T += [(a, b + 1, a + 1), (a, b, b + 1)]
    P, T = np.array(P, F), np.array(T)
    N = smooth_normals(P, T)
    if N[:, 0].sum() < 0:
        T, N = T[:, [0, 2, 1]], -N
    r = np.hypot(P[:, 1], P[:, 2])
    K.add(P, N, T, mix(np.tile(STEEL * 0.75, (len(P), 1)), STEEL * 0.35, (r > 0.055) & (r < 0.125)), 0.42, METAL)
    P2, T2 = P * V(-1, 1, 1), T[:, [0, 2, 1]]
    K.add(P2, N * V(-1, 1, 1), T2, GREY * 0.6, 0.7, DARK)
    return K.done()


__all__ = ["machine", "bars", "wheel", "Egg", "smax", "simplify", "noise"]
