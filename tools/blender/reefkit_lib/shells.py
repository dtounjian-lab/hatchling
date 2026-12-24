"""Spiral shells with the living animal: queen conch, fighting conch, lightning whelk (group E)."""
import math

import numpy as np

from . import core
from .core import TAU, Item, tube, merge, surf, ellipsoid, loft
from .noise import fbm, gnoise, worley, sstep, mix, hexc, ramp, hash01

MAT = "reef_animals"


def C(r=0.0, g=0.0, b=0.0, a=1.0):
    arrs = np.broadcast_arrays(*[np.asarray(x, dtype=np.float64) for x in (r, g, b, a)])
    return np.stack(arrs, axis=-1)


def spiral_shell(prof, W, whorls, spw, region, lip_region, knob=None, flare=None, thick=0.02, mirror=True,
                 lip_span=2.0, spw_last=None, cut=5, tex_knob=None):
    """Self similar spiral about Z with the apex at the origin, in units of shell length (the profile reaches z = -1).

    prof: (m, 2) generating curve (rho, z) from the suture over the shoulder to the base, at aperture scale.
    W: whorl expansion rate. knob = (per whorl, amplitude, profile index, sharpness, lift).
    flare = (span rad, amount, lift, weights (m,)). Returns (outer part, lip part).
    """
    prof = np.asarray(prof, dtype=np.float64)
    m = len(prof)
    k = math.log(W) / TAU
    Theta = whorls * TAU
    seg = np.hypot(np.diff(prof[:, 0]), np.diff(prof[:, 1]))
    tvj = np.concatenate([[0], np.cumsum(seg)])
    tvj /= tvj[-1]
    outer, lip = [], []
    nwh = int(math.ceil(whorls))
    for wi in range(nwh):
        th0 = max(Theta - (wi + 1) * TAU, 0.0)
        th1 = Theta - wi * TAU
        if th1 - th0 < 1e-6:
            continue
        n = (spw_last or spw) if wi == 0 else max(6, int(spw * (0.85 ** (wi - 1))))
        if knob is not None:
            # sample on the knob rhythm so every knob keeps its peak: 4 steps per knob on the last whorl, 2 before it
            n = int(knob[0]) * (4 if wi == 0 else 2)
        n = max(4, int(round(n * (th1 - th0) / TAU)))
        th = np.linspace(th0, th1, n + 1)
        s = np.exp(k * (th - Theta))
        jm = m if wi <= 1 else cut
        rho = np.repeat(prof[None, :jm, 0], n + 1, 0)
        z = np.repeat(prof[None, :jm, 1], n + 1, 0)
        if knob is not None:
            cnt, amp, js, sharp, lift = knob
            kn = np.maximum(0.0, np.cos(cnt * (th - Theta) + math.pi)) ** sharp
            grow = 0.55 + 0.45 * np.clip((th - (Theta - 2 * TAU)) / (2 * TAU), 0, 1)     # spines get bigger with age
            for dj, wgt in ((-1, 0.35), (0, 1.0), (1, 0.4)):
                j = js + dj
                if 0 <= j < jm:
                    rho[:, j] += amp * kn * wgt * grow
                    z[:, j] += lift * amp * kn * wgt * grow
        if flare is not None and wi == 0:
            span, amt, flift, wts = flare
            fl = sstep(Theta - span, Theta, th) ** 1.6
            wts = np.asarray(wts, dtype=np.float64)[:jm]
            rho = rho * (1 + fl[:, None] * amt * wts[None, :])
            z = z + fl[:, None] * flift * wts[None, :]
        # turned so the lip always ends on +X and the opening faces +Y
        P = s[:, None, None] * np.stack([rho * np.cos(th - Theta)[:, None], rho * np.sin(th - Theta)[:, None], z], -1)
        tu = (th - th0) / TAU
        age = np.clip((th - (Theta - 2 * TAU)) / (2 * TAU), 0, 1)
        outer.append(surf(P, region, tu=tu, tv=tvj[:jm], flip=True, col=C(0, 0, 0, 1)))
        if wi == 0:
            # inner face of the lip: the last stretch of the whorl, pushed in by the wall thickness
            i0 = int(np.argmax(th >= Theta - lip_span))
            Pl = P[i0:]
            dth = np.gradient(Pl, axis=0)
            dj = np.gradient(Pl, axis=1)
            nrm = core._unit(np.cross(dj, dth))           # outward
            tk = thick * sstep(0.0, 0.35, np.linspace(0, 1, len(Pl)))[:, None, None]
            Pin = Pl - nrm * tk
            tul = np.linspace(0, 1, len(Pl))
            lip.append(surf(Pin, lip_region, tu=tul, tv=tvj[:jm] * 0.9, col=C(0, 0, 0, 1)))
            rim = np.stack([Pl[-1], Pin[-1]], 0)
            lip.append(surf(rim, lip_region, tu=[0.97, 1.0], tv=tvj[:jm] * 0.9, flip=True, col=C(0, 0, 0, 1)))
    o = merge(outer)
    o.calc_normals()
    l = merge(lip)
    l.calc_normals()
    if mirror:
        M = np.diag([-1.0, 1.0, 1.0])
        o, l = o.xf(M), l.xf(M)
    return o, l


def lay(part, L, tilt=0.3, roll=0.0, yaw=0.0):
    """Scale to length L and lay the shell aperture down: anterior end toward -Y, apex back and raised by tilt."""
    # build +Z (apex) -> world +Y, build +Y (aperture side) -> world -Z, build X stays
    M = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], dtype=np.float64)
    M = core.rot_z(yaw) @ core.rot_x(tilt) @ core.rot_y(roll) @ M
    return part.xf(M, s=L)


# --------------------------------------------------------------------------- painters

def p_conch_shell(c):
    U, V = c.U, c.V           # U along the whorl, V from the suture to the base
    n = fbm(U * 6, V * 5, 4, 201, px=6)
    grow = 0.5 + 0.5 * np.cos(U * TAU * 60 + 3.0 * fbm(U * 8, V * 3, 2, 202, px=8))
    cords = 0.5 + 0.5 * np.cos(V * TAU * 22 + 1.5 * n)
    col = ramp(0.5 + 0.55 * n + 0.02 * cords, [(0.0, "#a8805a"), (0.35, "#cfa884"), (0.7, "#e6c8a6"), (1.0, "#f3dcc4")])
    col = col * (0.93 + 0.07 * grow[..., None])
    # periostracum and algal turf: olive brown felt that hides most of the shell
    turf = sstep(-0.25, 0.3, fbm(U * 5 + 3, V * 4, 4, 203, px=5))
    fuzz = fbm(U * 60, V * 50, 2, 204, px=60)
    tc = ramp(0.5 + 0.8 * fuzz, [(0.0, "#4a4a22"), (0.5, "#6e6a34"), (1.0, "#8f8a4c")])
    col = mix(col, tc, turf * 0.8)
    pinkish = sstep(0.3, 0.7, fbm(U * 3 + 9, V * 3, 3, 205, px=3)) * (1 - turf)
    col = mix(col, hexc("#e9a88a"), pinkish * 0.6)
    col = mix(col, hexc("#f0a898"), sstep(0.9, 1.0, U) * 0.5)
    h = 0.0008 * grow + 0.0002 * cords + 0.0015 * fuzz * turf
    return {"color": col, "alpha": 1.0, "height": h, "rough": mix(0.55, 0.95, turf)}


def p_conch_pink(c):
    U, V = c.U, c.V           # U from deep inside (0) to the lip edge (1), V along the lip
    n = fbm(U * 3, V * 4, 3, 207)
    col = ramp(U + 0.08 * n, [(0.0, "#d9486a"), (0.35, "#f0708a"), (0.65, "#f7a3a0"), (0.88, "#f8cdb4"), (1.0, "#f3dcc2")])
    col = mix(col, hexc("#f6b77a"), sstep(0.2, 0.6, fbm(U * 2 + 5, V * 2, 2, 208)) * 0.35)
    ripple = 0.5 + 0.5 * np.cos(V * TAU * 9 + 2 * n)
    return {"color": col, "alpha": 1.0, "height": 0.0015 * ripple * sstep(0.5, 1.0, U), "rough": 0.18}


def p_fight_shell(c):
    U, V = c.U, c.V
    n = fbm(U * 6, V * 5, 4, 211, px=6)
    zig = 0.5 + 0.5 * np.cos(U * TAU * 14 + 5.0 * np.abs(np.mod(V * 6, 1.0) - 0.5) + 2 * n)
    cords = 0.5 + 0.5 * np.cos(V * TAU * 18)
    col = ramp(0.45 + 0.5 * n + 0.25 * zig, [(0.0, "#5e2c12"), (0.35, "#9a4c1c"), (0.7, "#c9782c"), (1.0, "#e9b068")])
    col = mix(col, hexc("#f0d9a8"), sstep(0.75, 0.95, zig) * 0.35)
    grow = 0.5 + 0.5 * np.cos(U * TAU * 70)
    turf = sstep(0.1, 0.5, fbm(U * 4 + 2, V * 4, 3, 212, px=4)) * 0.45
    col = mix(col, hexc("#6a6234"), turf)
    return {"color": col, "alpha": 1.0, "height": 0.0008 * grow + 0.0008 * cords, "rough": mix(0.4, 0.85, turf)}


def p_fight_lip(c):
    U, V = c.U, c.V
    n = fbm(U * 3, V * 4, 3, 214)
    col = ramp(U + 0.1 * n, [(0.0, "#4a1420"), (0.4, "#8a2a24"), (0.75, "#c9562a"), (1.0, "#e9a05a")])
    return {"color": col, "alpha": 1.0, "rough": 0.15}


def p_whelk_shell(c):
    U, V = c.U, c.V
    n = fbm(U * 5, V * 4, 4, 221, px=5)
    col = ramp(0.5 + 0.5 * n, [(0.0, "#cdbf9f"), (0.5, "#e6dcc2"), (1.0, "#f4eedc")])
    # lightning: brown purple streaks along the growth lines, kinked where they cross the spiral cords
    a = U * 11 + 0.25 * np.sin(V * TAU * 3.0) + 0.5 * fbm(U * 3, V * 6, 2, 222, px=3)
    d = np.abs(a - np.round(a))
    streak = sstep(0.16, 0.06, d) * sstep(0.02, 0.1, V) * sstep(1.0, 0.75, V) * (0.6 + 0.4 * sstep(-0.2, 0.3, fbm(U * 2, V * 9, 2, 223, px=2)))
    col = mix(col, hexc("#5a3626"), streak * 0.85)
    cords = 0.5 + 0.5 * np.cos(V * TAU * 30)
    grow = 0.5 + 0.5 * np.cos(U * TAU * 80)
    turf = sstep(0.25, 0.6, fbm(U * 4 + 6, V * 3, 3, 224, px=4)) * 0.3
    col = mix(col, hexc("#7c7a52"), turf)
    return {"color": col, "alpha": 1.0, "height": 0.0007 * cords + 0.0007 * grow, "rough": 0.5 + 0.3 * turf}


def p_whelk_lip(c):
    U, V = c.U, c.V
    n = fbm(U * 3, V * 4, 3, 226)
    col = ramp(U + 0.1 * n, [(0.0, "#c9925e"), (0.5, "#e9c9a0"), (1.0, "#f6ecd8")])
    lines = 0.5 + 0.5 * np.cos(V * TAU * 26)
    col = mix(col, hexc("#b9825a"), lines * sstep(0.3, 0.0, U) * 0.3)
    return {"color": col, "alpha": 1.0, "rough": 0.2}


def p_snail_skin(base, dark, spot, seed):
    def paint(c):
        U, V = c.U, c.V
        n = fbm(U * 4, V * 8, 4, seed, px=4)
        f1, _, sid = worley(U * 8, V * 16, seed + 1, px=8)
        col = mix(hexc(base), hexc(dark), sstep(-0.1, 0.4, n))
        col = mix(col, hexc(spot), sstep(0.3, 0.15, f1) * (sid > 0.45) * 0.85)
        band = 0.5 + 0.5 * np.cos(V * TAU * 7)
        col = col * (0.88 + 0.14 * band[..., None])
        return {"color": col, "alpha": 1.0, "height": 0.0006 * (0.4 - f1), "rough": 0.3}
    return paint


def p_conch_eye(c):
    x, y = c.U * 2 - 1, c.V * 2 - 1
    r = np.hypot(x, y)
    col = ramp(r, [(0.0, "#050505"), (0.22, "#0a0a0a"), (0.26, "#f2c230"), (0.4, "#e9a21c"), (0.46, "#2a1a08"), (0.56, "#f6e6a0"),
                   (0.66, "#3a2a10"), (0.8, "#c9a45c"), (1.0, "#6e5a3a")])
    hl = sstep(0.12, 0.04, np.hypot(x + 0.12, y - 0.14))
    col = mix(col, hexc("#ffffff"), hl)
    return {"color": col, "alpha": 1.0, "rough": 0.08}


def p_operculum(c):
    U, V = c.U, c.V
    lines = 0.5 + 0.5 * np.cos(V * TAU * 14)
    col = mix(hexc("#3a2412"), hexc("#7a4f24"), lines * 0.6 + 0.3 * U)
    return {"color": col, "alpha": 1.0, "height": 0.0005 * lines, "rough": 0.35}


def define_shells(A):
    A.add("conch_shell", 420, 300, p_conch_shell, size=(0.5, 0.3), wrap_u=True)
    A.add("conch_pink", 200, 220, p_conch_pink, size=(0.15, 0.25))
    A.add("fight_shell", 250, 180, p_fight_shell, size=(0.2, 0.12), wrap_u=True)
    A.add("fight_lip", 96, 110, p_fight_lip, size=(0.05, 0.09))
    A.add("whelk_shell", 400, 280, p_whelk_shell, size=(0.5, 0.3), wrap_u=True)
    A.add("whelk_lip", 128, 180, p_whelk_lip, size=(0.08, 0.2))
    A.add("conch_skin", 96, 180, p_snail_skin("#8a8a6a", "#3a3a2c", "#e9e2c0", 231), size=(0.04, 0.08), wrap_u=True)
    A.add("fight_skin", 80, 140, p_snail_skin("#8a4a2a", "#3a1c12", "#f0c890", 235), size=(0.03, 0.06), wrap_u=True)
    A.add("whelk_skin", 96, 140, p_snail_skin("#2a2a2e", "#0e0e12", "#5a5a66", 239), size=(0.06, 0.1), wrap_u=True)
    A.add("conch_eye", 64, 64, p_conch_eye, size=(0.012, 0.012))
    A.add("operculum", 32, 96, p_operculum, size=(0.015, 0.05))
    R = lambda n: A[n]

    def eye_stalk(base, direction, length, rad, skin, eye_r, rng, droop=0.25):
        """Stalk with a ringed eye at the tip and a tiny tentacle beside it. Returns parts."""
        n = 6
        t = np.linspace(0, 1, n)
        d = core._unit(np.asarray(direction, dtype=float))
        side = core._unit(np.cross(d, [0, 0, 1]))
        pts = np.asarray(base)[None] + d[None] * (length * t[:, None]) + np.array([0, 0, 1.0])[None] * (droop * length * np.sin(t[:, None] * math.pi) * 0.5) \
            + side[None] * (0.08 * length * np.sin(t[:, None] * 4 + rng.uniform(0, 6)))
        rr = rad * (1.0 - 0.3 * t)
        parts = [tube(pts, rr, 6, skin, col=C(t ** 1.3, 0, 0, 1), caps=(False, False))]
        tip = pts[-1]
        fwd = core._unit(pts[-1] - pts[-2])
        M = core.basis_from(fwd)
        # eye ball: the ring pattern is centered on the pole that looks forward
        th = np.linspace(0, TAU, 9)
        ph = np.linspace(0.15, math.pi / 2, 4)[::-1] if False else np.linspace(-0.6, math.pi / 2, 5)
        TH, PH = np.meshgrid(th, ph, indexing="ij")
        P = np.stack([np.cos(PH) * np.cos(TH) * eye_r, np.cos(PH) * np.sin(TH) * eye_r, np.sin(PH) * eye_r * 0.9], -1)
        rad_uv = (math.pi / 2 - PH) / (math.pi / 2 + 0.6)
        eye = surf(P, R("conch_eye"), tu=0.5 + 0.5 * rad_uv * np.cos(TH), tv=0.5 + 0.5 * rad_uv * np.sin(TH), col=C(1.0, 0, 1.0, 1))
        eye.orient(center=(0, 0, -eye_r))
        parts.append(eye.xf(M, tip + fwd * eye_r * 0.3))
        # sensory tentacle branching off just below the eye
        tb = pts[-2]
        td = core._unit(fwd + side * 0.9 + np.array([0, 0, 0.3]))
        tp = np.stack([tb, tb + td * length * 0.12, tb + td * length * 0.22 + fwd * length * 0.05])
        parts.append(tube(tp, [rad * 0.3, rad * 0.22, rad * 0.08], 4, skin, col=C(1.0, 0, 0, 1), caps=(False, True)))
        return parts

    def conch(name, L, prof, W, whorls, knob, flare, shell_reg, lip_reg, skin_reg, thick, tilt, roll, eye_r, eye_len, note, size_note,
              spw=16, spw_last=26):
        o, l = spiral_shell(prof, W, whorls, spw, R(shell_reg), R(lip_reg), knob=knob, flare=flare, thick=thick, mirror=True, spw_last=spw_last)
        sh = merge([o, l])
        sh = lay(sh, L, tilt=tilt, roll=roll)
        lo, hi = sh.bounds()
        sh = sh.xf(t=(-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2]))
        lo, hi = sh.bounds()
        rng = np.random.RandomState(len(name))
        skin = R(skin_reg)
        parts = [sh]
        yf = lo[1]
        # foot: a low muscular lump under the front of the shell
        fc = np.stack([[-0.10 * L, yf + 0.03 * L, 0.012 * L], [-0.10 * L, yf + 0.16 * L, 0.03 * L], [-0.08 * L, yf + 0.34 * L, 0.035 * L],
                       [-0.05 * L, yf + 0.52 * L, 0.02 * L]])
        fc = core.spline(fc, 7)
        parts.append(loft(fc, L * np.array([0.02, 0.07, 0.095, 0.10, 0.09, 0.06, 0.01]), L * np.array([0.01, 0.035, 0.05, 0.055, 0.05, 0.03, 0.005]),
                          L * np.array([0.01, 0.012, 0.014, 0.014, 0.012, 0.01, 0.004]), 8, skin, col=C(0.05, 0, 0, 1)))
        # sickle operculum at the back of the foot, digging into the sand
        op = np.stack([[-0.16 * L, yf + 0.10 * L, 0.012 * L], [-0.19 * L, yf + 0.03 * L, 0.006 * L], [-0.20 * L, yf - 0.05 * L, 0.002 * L]])
        parts.append(tube(core.spline(op, 5), L * np.array([0.02, 0.022, 0.018, 0.012, 0.002]), 5, R("operculum"), squash=0.3, col=C(0.1, 0, 0, 1)))
        # proboscis reaching to the sand, and the two eye stalks: one through the notch in the lip, one from the canal
        pb = np.stack([[-0.06 * L, yf + 0.10 * L, 0.03 * L], [-0.04 * L, yf - 0.02 * L, 0.035 * L], [-0.03 * L, yf - 0.12 * L, 0.012 * L]])
        parts.append(tube(core.spline(pb, 6), L * 0.028 * np.array([1.0, 0.95, 0.85, 0.75, 0.7, 0.55]), 6, skin, col=C(np.linspace(0.1, 0.8, 6), 0, 0, 1)))
        parts += eye_stalk((-0.13 * L, yf + 0.10 * L, 0.035 * L), (-0.45, -1.0, 0.35), eye_len, L * 0.017, skin, eye_r, rng)
        parts += eye_stalk((0.0 * L, yf + 0.07 * L, 0.035 * L), (0.3, -1.0, 0.5), eye_len * 0.9, L * 0.016, skin, eye_r, rng)
        p = merge(parts)
        return Item(name, core.ground(p, center_xy=False), MAT, "E", size_note, note, "opaque", "base")

    def conch_queen():
        prof = [(0.185, -0.30), (0.26, -0.305), (0.345, -0.335), (0.37, -0.41), (0.355, -0.52), (0.30, -0.66), (0.21, -0.80), (0.11, -0.92), (0.04, -1.0)]
        flare = (1.25, 0.55, 0.12, [0.0, 0.7, 1.0, 1.0, 0.9, 0.75, 0.5, 0.25, 0.0])
        return conch("conch_queen", 0.23, prof, 1.72, 5.0, (8, 0.10, 2, 2.2, 0.5), flare, "conch_shell", "conch_pink", "conch_skin",
                     0.03, 0.30, 0.16, 0.0048, 0.055,
                     "Queen conch, alive: flared pink lip, stalked ringed eyes (B = 1) and proboscis out front, sickle operculum. R waves the eye stalks.",
                     "shell 23 cm long, 19 cm wide across the lip")

    def conch_fighting():
        prof = [(0.20, -0.36), (0.27, -0.365), (0.33, -0.40), (0.345, -0.47), (0.32, -0.60), (0.25, -0.74), (0.16, -0.87), (0.09, -0.95), (0.04, -1.0)]
        flare = (1.3, 0.22, 0.03, [0.0, 0.5, 1.0, 1.0, 0.9, 0.8, 0.5, 0.2, 0.0])
        return conch("conch_fighting", 0.095, prof, 1.62, 5.0, (9, 0.035, 2, 2.0, 0.4), flare, "fight_shell", "fight_lip", "fight_skin",
                     0.03, 0.25, 0.14, 0.0026, 0.028,
                     "Florida fighting conch, alive: thick dark orange shell, short shoulder knobs, eyes on stalks.",
                     "shell 9.5 cm long")

    def whelk_lightning():
        prof = [(0.22, -0.155), (0.33, -0.165), (0.415, -0.20), (0.41, -0.29), (0.31, -0.46), (0.19, -0.62), (0.115, -0.78), (0.075, -0.9), (0.045, -1.0)]
        o, l = spiral_shell(prof, 2.05, 4.5, 16, R("whelk_shell"), R("whelk_lip"), knob=(9, 0.055, 2, 2.2, 0.5), flare=(1.0, 0.08, 0.0, [0, 0.5, 1, 1, 1, 0.8, 0.5, 0.2, 0]),
                            thick=0.018, mirror=False, spw_last=26)
        L = 0.22
        sh = lay(merge([o, l]), L, tilt=0.16, roll=-0.3)
        lo, hi = sh.bounds()
        sh = sh.xf(t=(-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2]))
        lo, hi = sh.bounds()
        yf = lo[1]
        skin = R("whelk_skin")
        parts = [sh]
        fc = core.spline(np.stack([[0.06 * L, yf + 0.20 * L, 0.012 * L], [0.07 * L, yf + 0.36 * L, 0.03 * L], [0.07 * L, yf + 0.58 * L, 0.035 * L],
                                   [0.04 * L, yf + 0.78 * L, 0.02 * L]]), 8)
        parts.append(loft(fc, L * np.array([0.03, 0.10, 0.14, 0.15, 0.15, 0.13, 0.08, 0.01]), L * np.array([0.01, 0.03, 0.045, 0.05, 0.05, 0.04, 0.03, 0.005]),
                          L * 0.012, 8, skin, col=C(0.05, 0, 0, 1)))
        # siphon along the canal and two short tentacles
        sp = core.spline(np.stack([[0.03 * L, yf + 0.24 * L, 0.03 * L], [0.01 * L, yf + 0.08 * L, 0.03 * L], [0.0, yf - 0.03 * L, 0.04 * L]]), 5)
        parts.append(tube(sp, L * 0.022 * np.array([1, 0.95, 0.85, 0.75, 0.6]), 5, skin, col=C(np.linspace(0.1, 0.7, 5), 0, 0, 1), caps=(False, False)))
        for sx in (-1, 1):
            b = np.array([0.07 * L + sx * 0.035 * L, yf + 0.2 * L, 0.03 * L])
            tp = np.stack([b, b + np.array([sx * 0.02 * L, -0.07 * L, 0.012 * L]), b + np.array([sx * 0.035 * L, -0.13 * L, 0.0])])
            parts.append(tube(tp, L * np.array([0.012, 0.008, 0.002]), 4, skin, col=C([0.2, 0.6, 1.0], 0, 0, 1), caps=(False, True)))
        p = merge(parts)
        return Item("whelk_lightning", core.ground(p, center_xy=False), MAT, "E", "shell 22 cm long",
                    "Lightning whelk, left handed (opening on the animal's left), with its dark foot, siphon and tentacles out.", "opaque", "base")

    return [("conch_queen", conch_queen), ("conch_fighting", conch_fighting), ("whelk_lightning", whelk_lightning)]
