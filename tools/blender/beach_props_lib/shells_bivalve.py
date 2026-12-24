"""Bivalve halves and worn fragments: calico scallop, cockle, coquina pairs, jingle shell, broken pieces.

A valve is a polar patch around the umbo (beak): U runs around the fan, V from the umbo out to the margin.
Radial ribs are therefore functions of U and growth lines functions of V."""
import math

import numpy as np

from .core import (Region, Prop, Part, grid_part, strip_part, merge_parts, settle, ground, fd_normals, rot_x, rot_y,
                   rot_z)
from .noise import F, fbm, fbm1, perlin, ridged, worley, smoothstep, mix
from .eggs import sand_grains, grain_color

TAU = 2 * math.pi


def ray_table(inside, rmax, phi_a, phi_b, n=2048, iters=30):
    """Outline radius from the origin for each direction (x = r sin phi, y = -r cos phi)."""
    phi = np.linspace(phi_a, phi_b, n)
    lo = np.zeros(n)
    hi = np.full(n, rmax)
    for _ in range(iters):
        mid = 0.5 * (lo + hi)
        ins = inside(mid * np.sin(phi), -mid * np.cos(phi))
        lo = np.where(ins, mid, lo)
        hi = np.where(ins, hi, mid)
    return phi, lo


class Valve:
    def __init__(self, phi_a, phi_b, inside, rmax, H, prof, shear=0.0, table=None):
        self.phi_a, self.phi_b = phi_a, phi_b
        self.H, self.prof, self.shear = H, prof, shear
        if table is None:
            self.tphi, self.tR = ray_table(inside, rmax, phi_a, phi_b)
        else:
            self.tphi, self.tR = table

    def phi(self, U):
        return self.phi_a + np.asarray(U, dtype=np.float64) * (self.phi_b - self.phi_a)

    def u_of(self, phi):
        return (phi - self.phi_a) / (self.phi_b - self.phi_a)

    def R(self, phi):
        return np.interp(phi, self.tphi, self.tR)

    def base(self, U, V):
        ph = self.phi(U)
        V = np.asarray(V, dtype=np.float64)
        r = self.R(ph) * V
        z = self.H * self.prof(V, ph)
        return np.stack([r * np.sin(ph), -r * np.cos(ph) + self.shear * z, z], axis=-1)


def rib_wave(t, sharp=0.0):
    """0 in the groove, 1 on the crest; crest at t = k + 0.5."""
    w = 0.5 - 0.5 * np.cos(TAU * t)
    if sharp > 0:
        w = smoothstep(0.5 * sharp, 1.0 - 0.3 * sharp, w)
    return w


def concentric(V, n, seed, P=None):
    """Concentric growth lines as a function of V. -1..1."""
    wob = 0.0 if P is None else 0.012 * fbm(P * 90.0, 2, seed=seed + 3)
    a = fbm1((V + wob) * n, 3, seed=seed, gain=0.6)
    b = fbm1((V + wob) * n * 0.21, 2, seed=seed + 5)
    return (0.65 * a + 0.55 * b).astype(F)


def valve_parts(v, r_out, r_in, us, vs, thick, keep=None, inner_disp=-1.0, taper=0.8):
    def off(U, V):
        return thick * (1.0 - taper * smoothstep(0.70, 1.0, V)) * smoothstep(0.0, 0.06, V) * (1 - smoothstep(0.985, 1.0, V))

    # with U running counter-clockwise and V outward, dP/du x dP/dv points into the shell, so the outer
    # face is the flipped one
    outer = grid_part(r_out, v.base, us, vs, flip=True, keep=keep)
    inner = grid_part(r_in, v.base, us, vs, flip=False, offset=off, keep=keep)
    return [outer, inner]


# --------------------------------------------------------------------------- calico scallop

def scallop(atlas):
    a = 0.0235
    c = 0.965 * a
    x_e = 0.50 * a
    kslope = 0.80
    phi_e = math.atan(1.0 / kslope)
    phi_f = phi_e - math.radians(2.5)
    nrib = 20

    def inside(x, y):
        disc = x * x + (y + c) ** 2 < a * a
        ear = (np.abs(x) < x_e) & (y <= 0.0002) & (y > -kslope * np.abs(x)) & (np.abs(x) > 1e-9)
        return disc | ear

    def prof(V, ph):
        f = np.sin(math.pi * np.clip(V, 0, 1) ** 0.72) ** 0.85
        w = 1.0 - smoothstep(phi_e - math.radians(16), phi_e - math.radians(1), np.abs(ph))
        return f * w + 0.012 * (1 - w)

    v = Valve(-math.pi / 2, math.pi / 2, inside, 3 * a, 0.0092, prof)

    def rib_t(ph):
        return (ph + phi_f) / (2 * phi_f) * nrib

    def rib_disp(U, V):
        ph = v.phi(U)
        fan = (np.abs(ph) < phi_f).astype(np.float64)
        return 0.00115 * np.clip(V, 0, 1) ** 0.85 * rib_wave(rib_t(ph), 0.25) * fan * smoothstep(0.02, 0.2, V)

    def paint_out(ctx):
        U, V, P = ctx.U, ctx.V, ctx.P
        ph = v.phi(U)
        fan = (np.abs(ph) < phi_f).astype(F)
        ribs = rib_disp(U, V).astype(F)
        crest = (rib_wave(rib_t(ph), 0.25) * fan).astype(F)
        gl = concentric(V, 150, 51, P)
        cream = np.array([0.935, 0.895, 0.820], dtype=F)
        maroon = np.array([0.560, 0.250, 0.270], dtype=F)
        rose = np.array([0.820, 0.470, 0.420], dtype=F)
        plum = np.array([0.470, 0.300, 0.360], dtype=F)
        # calico blotches: patches that follow growth bands in a zigzag
        band = np.sin(V * 17.0 + 3.5 * fbm1(U * 7.0, 3, seed=52) + 0.5 * np.sin(rib_t(ph) * math.pi))
        n = fbm(P * 85.0, 4, seed=53)
        m = smoothstep(-0.05, 0.35, 0.45 * band + 1.1 * n)
        m2 = smoothstep(0.1, 0.5, fbm(P * 60.0 + 9.0, 3, seed=54))
        blot = mix(mix(rose, maroon, m2), plum, smoothstep(0.2, 0.7, fbm(P * 40.0 + 3.0, 2, seed=55)) * 0.5)
        color = mix(cream, blot, 0.85 * m)
        # sun bleaching: crests rub pale first
        w = smoothstep(0.0, 0.6, fbm(P * 50.0 + 4.0, 3, seed=56))
        bleach = np.clip(0.10 + 0.25 * w + 0.16 * crest, 0, 0.9)
        color = mix(color, np.array([0.94, 0.92, 0.88], dtype=F), bleach)
        ear = (1 - fan)
        earrib = np.sin(V * 60.0) * ear
        scale = np.clip(gl, 0, 1) * crest
        height = (ribs + 0.00003 * gl + 0.00004 * scale + 0.00003 * earrib).astype(F)
        color = color * (1.0 + 0.05 * gl[..., None]) * (0.88 + 0.12 * crest + 0.12 * ear)[..., None]
        # sand caught in the grooves
        gm, gh, gid = sand_grains(P, 0.55 * (1 - crest) * fan * smoothstep(-0.1, 0.5, n), seed=59)
        color = mix(color, grain_color(gid), gm)
        height = height + gh
        ao = 0.72 + 0.28 * np.maximum(crest, ear)
        rough = 0.62 + 0.2 * bleach
        return {"color": color, "height": height, "disp": ribs, "rough": rough, "ao": ao}

    def paint_in(ctx):
        U, V, P = ctx.U, ctx.V, ctx.P
        ph = v.phi(U)
        fan = (np.abs(ph) < phi_f).astype(F)
        ribs = rib_disp(U, V).astype(F)
        white = np.array([0.955, 0.940, 0.905], dtype=F)
        color = np.empty(P.shape, dtype=F)
        color[...] = white
        n = fbm(P * 70.0, 3, seed=57)
        stain = smoothstep(0.35, 0.0, V) * 0.6 + 0.25 * smoothstep(0.2, 0.6, n) * smoothstep(0.75, 1.0, V)
        color = mix(color, np.array([0.80, 0.62, 0.56], dtype=F), stain)
        # muscle scar
        d = np.hypot((ph - 0.25) / 0.33, (V - 0.52) / 0.17)
        scar = smoothstep(1.0, 0.8, d)
        color = mix(color, np.array([0.90, 0.88, 0.86], dtype=F), 0.5 * scar)
        height = (-ribs * 0.9 * smoothstep(0.25, 0.8, V) + 0.00001 * concentric(V, 90, 58)).astype(F)
        rough = 0.34 - 0.10 * scar + 0.1 * n
        ao = 0.55 + 0.45 * smoothstep(0.1, 1.0, V)
        return {"color": color, "height": height, "disp": -ribs, "rough": rough, "ao": ao}

    r_out = atlas.add(Region("shell_scallop_out", 448, 448, paint_out, func=v.base))
    r_in = atlas.add(Region("shell_scallop_in", 320, 320, paint_in, func=v.base))

    def build():
        e = math.radians(0.4)
        phis = [-math.pi / 2, -math.radians(76), -math.radians(63), -phi_e - e, -phi_e + e, -phi_f]
        tt = np.arange(0.5, nrib, 0.5)
        phis += list(-phi_f + tt / nrib * 2 * phi_f)
        phis += [phi_f, phi_e - e, phi_e + e, math.radians(63), math.radians(76), math.pi / 2]
        us = v.u_of(np.array(phis))
        vs = np.array([0.0, 0.07, 0.17, 0.31, 0.47, 0.63, 0.78, 0.90, 1.0])
        keep = np.ones((len(us) - 1, len(vs) - 1), dtype=bool)
        keep[3, :] = False
        keep[len(us) - 5, :] = False
        parts = valve_parts(v, r_out, r_in, us, vs, 0.0008, keep=keep)
        part = settle(merge_parts(parts), rot_x(math.radians(-4)), search=0.2, steps=21)
        return Prop("shell_scallop", part, "shells", size_note="4.7 cm fan, one valve, ribs up")

    return build


# --------------------------------------------------------------------------- cockle

def cockle(atlas):
    ax, ay = 0.0305, 0.0325
    cx, cy = 0.0015, -0.0285
    nrib = 28
    phi_r = math.radians(114)

    def trap(t):
        x = np.abs(np.mod(t, 1.0) - 0.5)
        return smoothstep(0.0, 1.0, np.clip((0.5 - x) / 0.26, 0, 1))

    def inside(x, y):
        return ((x - cx) / ax) ** 2 + ((y - cy) / ay) ** 2 < 1.0

    def prof(V, ph):
        Vc = np.clip(V, 0, 1)
        return np.clip(1 - Vc ** 2.0, 0, 1) ** 0.66 * (0.74 + 0.26 * smoothstep(0.0, 0.32, Vc))

    v = Valve(-math.pi, math.pi, inside, 0.1, 0.0200, prof, shear=0.22)

    def rib_t(ph):
        return (ph + phi_r) / (2 * phi_r) * nrib

    def ribbed(ph):
        return smoothstep(phi_r + 0.02, phi_r - 0.06, np.abs(ph))

    def rib_disp(U, V):
        ph = v.phi(U)
        return 0.00105 * np.clip(V, 0, 1) ** 0.8 * trap(rib_t(ph)) * ribbed(ph) * smoothstep(0.03, 0.2, V)

    def paint_out(ctx):
        U, V, P = ctx.U, ctx.V, ctx.P
        ph = v.phi(U)
        ribs = rib_disp(U, V).astype(F)
        crest = (trap(rib_t(ph)) * ribbed(ph)).astype(F)
        gl = concentric(V, 120, 61, P)
        straw = np.array([0.900, 0.820, 0.660], dtype=F)
        brown = np.array([0.560, 0.330, 0.220], dtype=F)
        mahog = np.array([0.420, 0.230, 0.200], dtype=F)
        n = fbm(P * 55.0, 4, seed=62)
        rows = np.sin(V * 26.0 + 2.0 * fbm1(U * 14.0, 2, seed=63))
        m = smoothstep(0.15, 0.6, 0.6 * rows + 0.9 * n) * crest
        color = mix(straw, brown, 0.8 * m)
        post = smoothstep(math.radians(55), math.radians(105), ph).astype(F)
        color = mix(color, mahog, 0.6 * post * (0.5 + 0.5 * crest))
        w = smoothstep(0.0, 0.6, fbm(P * 45.0 + 4.0, 3, seed=64))
        bleach = np.clip(0.25 + 0.35 * w + 0.25 * smoothstep(0.4, 0.0, V), 0, 0.9)
        color = mix(color, np.array([0.93, 0.91, 0.86], dtype=F), bleach)
        height = (ribs + 0.000035 * gl * (0.4 + 0.6 * crest)).astype(F)
        color = color * (1.0 + 0.05 * gl[..., None]) * (0.80 + 0.20 * crest)[..., None]
        ao = 0.68 + 0.32 * np.maximum(crest, 1 - ribbed(ph).astype(F))
        return {"color": color, "height": height, "disp": ribs, "rough": 0.60 + 0.22 * bleach, "ao": ao}

    def paint_in(ctx):
        U, V, P = ctx.U, ctx.V, ctx.P
        ph = v.phi(U)
        ribs = rib_disp(U, V).astype(F)
        cream = np.array([0.950, 0.900, 0.800], dtype=F)
        salmon = np.array([0.900, 0.640, 0.540], dtype=F)
        purple = np.array([0.520, 0.330, 0.340], dtype=F)
        n = fbm(P * 45.0, 3, seed=65)
        color = mix(cream, salmon, smoothstep(0.95, 0.25, V)[..., None] * (0.75 + 0.2 * n[..., None]))
        post = smoothstep(math.radians(50), math.radians(110), ph) * smoothstep(0.25, 0.8, V)
        color = mix(color, purple, 0.65 * post)
        flute = smoothstep(0.84, 0.99, V)
        gm, gh, gid = sand_grains(P, 0.9 * smoothstep(0.42, 0.12, V) * smoothstep(-0.4, 0.3, n) + 0.04, seed=66)
        color = mix(color, grain_color(gid), gm)
        height = (-ribs * 0.9 * flute + gh).astype(F)
        ao = 0.45 + 0.55 * smoothstep(0.0, 1.0, V)
        return {"color": color, "height": height, "disp": -ribs * flute, "rough": mix(0.27 + 0.08 * n, 0.7, gm), "ao": ao}

    r_out = atlas.add(Region("shell_cockle_out", 640, 400, paint_out, func=v.base, wrap_u=True))
    r_in = atlas.add(Region("shell_cockle_in", 512, 320, paint_in, func=v.base, wrap_u=True))

    def build():
        tt = np.sort(np.concatenate([np.arange(0, nrib + 1) * 1.0, np.arange(nrib) + 0.27, np.arange(nrib) + 0.73]))
        phis = list(-phi_r + tt / nrib * 2 * phi_r)
        hinge = [math.radians(d) for d in (128, 148, 180)]
        phis = [-math.pi, -hinge[1], -hinge[0]] + phis + [hinge[0], hinge[1], math.pi]
        us = np.clip(v.u_of(np.array(phis)), 0, 1)
        vs = np.array([0.0, 0.12, 0.30, 0.52, 0.74, 0.90, 1.0])
        parts = valve_parts(v, r_out, r_in, us, vs, 0.0021, taper=0.70)
        # bowl up, rocked back on the beak
        part = settle(merge_parts(parts), rot_x(math.radians(196)), search=0.35, steps=29)
        return Prop("shell_cockle", part, "shells", size_note="6.5 cm across, one valve, bowl up")

    return build


# --------------------------------------------------------------------------- coquina butterflies

def coquina(atlas, name, variant):
    ax, ay = 0.0080, 0.0047
    cx, cy = -0.0020, -0.0044
    seed = 70 + variant * 10

    def inside(x, y):
        return np.abs((x - cx) / ax) ** 2.3 + np.abs((y - cy) / ay) ** 2.3 < 1.0

    def prof(V, ph):
        Vc = np.clip(V, 0, 1)
        return (1 - Vc ** 2.2) ** 0.7 * (0.55 + 0.45 * smoothstep(0.0, 0.3, Vc))

    v = Valve(-math.pi, math.pi, inside, 0.03, 0.0027, prof, shear=0.15)
    palettes = [
        dict(base=(0.95, 0.88, 0.66), ray=(0.86, 0.50, 0.56), band=(0.93, 0.74, 0.44), inner=(0.93, 0.80, 0.62), deep=(0.66, 0.44, 0.62)),
        dict(base=(0.90, 0.86, 0.90), ray=(0.52, 0.42, 0.68), band=(0.74, 0.66, 0.84), inner=(0.86, 0.80, 0.90), deep=(0.44, 0.32, 0.58)),
    ]
    pal = {k: np.array(c, dtype=F) for k, c in palettes[variant].items()}

    def paint_out(ctx):
        U, V, P = ctx.U, ctx.V, ctx.P
        ph = v.phi(U)
        color = np.empty(P.shape, dtype=F)
        color[...] = pal["base"]
        bands = smoothstep(0.1, 0.7, fbm1(V * 9.0 + seed, 3, seed=seed))
        color = mix(color, pal["band"], 0.75 * bands)
        # rays fanning from the umbo
        rays = smoothstep(0.25, 0.75, fbm1(ph * 5.5 + seed, 2, seed=seed + 1) + 0.25 * np.sin(ph * 17.0))
        color = mix(color, pal["ray"], 0.70 * rays * smoothstep(0.05, 0.45, V))
        gl = concentric(V, 60, seed + 2)
        striae = np.sin(ph * 150.0) * smoothstep(0.1, 0.6, V)
        height = (0.000010 * gl + 0.000006 * striae).astype(F)
        color = color * (1 + 0.04 * gl[..., None])
        color = mix(color, np.array([0.95, 0.94, 0.92], dtype=F), 0.18)
        return {"color": color, "height": height, "rough": 0.30}

    def paint_in(ctx):
        U, V, P = ctx.U, ctx.V, ctx.P
        color = mix(pal["deep"], pal["inner"], smoothstep(0.25, 0.95, V)[..., None])
        color = mix(color, np.array([0.96, 0.95, 0.93], dtype=F), 0.25 * smoothstep(0.85, 1.0, V))
        ao = 0.6 + 0.4 * smoothstep(0.0, 1.0, V)
        return {"color": color, "rough": 0.22, "ao": ao}

    r_out = atlas.add(Region(name + "_out", 176, 128, paint_out, func=v.base, wrap_u=True))
    r_in = atlas.add(Region(name + "_in", 144, 104, paint_in, func=v.base, wrap_u=True))

    def build():
        us = np.linspace(0, 1, 15)
        vs = np.array([0.0, 0.16, 0.36, 0.58, 0.80, 1.0])
        one = merge_parts(valve_parts(v, r_out, r_in, us, vs, 0.00035, taper=0.8))
        gap = np.array([0.0, 0.00025, 0.0])
        if variant == 0:  # outside up
            d = math.radians(13)
            p1 = one.transformed(rot_x(-d), -gap)
            p2 = one.transformed(rot_x(d) @ np.diag([1.0, -1.0, 1.0]), gap)
            note = "1.6 cm valves, open pair, outside up"
        else:  # inside up
            d = math.radians(20)
            p1 = one.transformed(rot_x(-d) @ np.diag([-1.0, 1.0, -1.0]), -gap)
            p2 = one.transformed(rot_x(d) @ np.diag([-1.0, -1.0, -1.0]), gap)
            note = "1.6 cm valves, open pair, inside up"
        part = ground(merge_parts([p1, p2]).transformed(rot_z(math.radians(variant * 35.0))))
        return Prop(name, part, "shells", size_note=note)

    return build


# --------------------------------------------------------------------------- jingle

def jingle(atlas):
    a = 0.0165
    seed = 91

    def inside(x, y):
        ang = np.arctan2(y + 0.92 * a, x)
        rr = a * (1.0 + 0.10 * np.sin(ang * 3 + 1.0) + 0.06 * np.sin(ang * 5 + 2.0) + 0.04 * np.sin(ang * 9))
        return x * x + (y + 0.92 * a) ** 2 < rr * rr

    def prof(V, ph):
        Vc = np.clip(V, 0, 1)
        return (1 - Vc ** 2.6) ** 0.8 * (0.6 + 0.4 * smoothstep(0, 0.3, Vc))

    v = Valve(-math.pi, math.pi, inside, 0.06, 0.0052, prof)

    def lump(U, V, P):
        return (0.00045 * fbm(P * 95.0 + 2.0, 3, seed=seed) * smoothstep(0.05, 0.4, V)
                + 0.00010 * np.sin(V * 23.0 + 5.0 * fbm(P * 60.0, 2, seed=seed + 1)) * smoothstep(0.2, 0.6, V)).astype(F)

    def paint_out(ctx):
        U, V, P = ctx.U, ctx.V, ctx.P
        d = lump(U, V, P)
        orange = np.array([0.930, 0.640, 0.300], dtype=F)
        gold = np.array([0.960, 0.800, 0.480], dtype=F)
        pale = np.array([0.960, 0.900, 0.780], dtype=F)
        z = fbm1(V * 7.0 + 2.0, 3, seed=seed + 2)
        color = mix(orange, gold, smoothstep(-0.3, 0.4, z)[..., None])
        color = mix(color, pale, 0.3 * smoothstep(0.1, 0.6, fbm(P * 70.0, 3, seed=seed + 3)))
        gl = concentric(V, 80, seed + 4, P)
        height = (d + 0.00002 * gl).astype(F)
        color = color * (1 + 0.05 * gl[..., None])
        return {"color": color, "height": height, "disp": d, "rough": 0.26 + 0.1 * smoothstep(0.2, 0.7, z)}

    def paint_in(ctx):
        U, V, P = ctx.U, ctx.V, ctx.P
        d = lump(U, V, P)
        color = mix(np.array([0.950, 0.760, 0.480], dtype=F), np.array([0.970, 0.920, 0.820], dtype=F),
                    smoothstep(-0.3, 0.5, fbm(P * 50.0, 3, seed=seed + 6))[..., None])
        return {"color": color, "height": -d, "disp": -d, "rough": 0.18, "ao": 0.7 + 0.3 * smoothstep(0, 1, V)}

    r_out = atlas.add(Region("shell_jingle_out", 256, 256, paint_out, func=v.base, wrap_u=True))
    r_in = atlas.add(Region("shell_jingle_in", 192, 192, paint_in, func=v.base, wrap_u=True))

    def build():
        us = np.linspace(0, 1, 29)
        vs = np.array([0.0, 0.10, 0.24, 0.40, 0.56, 0.72, 0.87, 1.0])
        parts = valve_parts(v, r_out, r_in, us, vs, 0.00035, taper=0.7)
        part = settle(merge_parts(parts), rot_x(math.radians(6)) @ rot_y(math.radians(-5)), search=0.25, steps=21)
        return Prop("shell_jingle", part, "shells", size_note="3.3 cm, paper thin",
                    notes="thin and translucent in life: a good candidate for the game's translucency")

    return build


# --------------------------------------------------------------------------- worn fragments

def polar_window(center, radii, seed, sides=5, na=18, nb=5, jag=0.05):
    """A polygonal window in a parent surface's (u, v) space: the outline of a broken piece.
    Returns (pmap, As, Bs, loop)."""
    rng = np.random.default_rng(seed)
    ang = np.sort((np.arange(sides) + rng.uniform(-0.3, 0.3, sides)) / sides * TAU)
    dist = rng.uniform(0.62, 1.0, sides)

    def rad(aa):
        th = TAU * np.asarray(aa, dtype=np.float64)
        r = np.full(th.shape, 9.0)
        for a_k, d_k in zip(ang, dist):
            r = np.minimum(r, d_k / np.maximum(np.cos(th - a_k), 0.08))
        return np.minimum(r, 1.25) * (1.0 + jag * fbm1(np.asarray(aa) * 9.0 + seed, 2, seed=seed, period=9).astype(np.float64))

    def pmap(A, B):
        A = np.asarray(A, dtype=np.float64)
        B = np.asarray(B, dtype=np.float64)
        r = rad(A) * B
        return center[0] + radii[0] * r * np.cos(TAU * A), center[1] + radii[1] * r * np.sin(TAU * A)

    # put a column of vertices on every corner of the polygon
    fine = np.linspace(0, 1, 2001)
    th = TAU * fine
    which = np.argmin(np.stack([d_k / np.maximum(np.cos(th - a_k), 0.08) for a_k, d_k in zip(ang, dist)]), axis=0)
    corners = fine[1:][which[1:] != which[:-1]]
    As = np.concatenate([np.linspace(0, 1, na + 1), corners])
    As = np.unique(np.round(As, 4))
    keep = [As[0]]
    for a_ in As[1:]:
        if a_ - keep[-1] > 0.012 or np.any(np.abs(corners - a_) < 1e-4):
            keep.append(a_)
    As = np.array(keep)
    As[-1] = 1.0
    Bs = np.linspace(0, 1, nb + 1) ** 0.8
    loop = np.stack([As, np.ones_like(As)], axis=1)
    return pmap, As, Bs, loop


def shard_prop(atlas, name, surf, window, thick, paint_out, paint_in, tex=(224, 224), seed=0, pose=None,
               size_note="", rim_col=(0.93, 0.91, 0.86), wrap_u=True, search=0.7):
    """A broken piece cut out of a parent surface surf(u, v), with real thickness and a worn broken edge.
    window = (pmap, As, Bs, loop): the grid in piece space, its map into the parent's (u, v), and the
    boundary loop in piece space."""
    pmap, As, Bs, loop = window

    def f(A, B):
        u, w = pmap(A, B)
        return surf(u, w)

    def wrap(paint):
        def p(ctx):
            u, w = pmap(ctx.U, ctx.V)
            return paint(ctx, u, w)
        return p

    r_out = atlas.add(Region(name + "_out", tex[0], tex[1], wrap(paint_out), func=f, wrap_u=wrap_u))
    r_in = atlas.add(Region(name + "_in", int(tex[0] * 0.8), int(tex[1] * 0.8), wrap(paint_in), func=f, wrap_u=wrap_u))

    def paint_rim(ctx):
        n = fbm(np.stack([ctx.U * 40.0, ctx.V * 4.0, np.zeros_like(ctx.U)], -1), 3, seed=seed + 5)
        lay = np.sin(ctx.V * 14.0 + 2.0 * n)
        color = np.empty(ctx.U.shape + (3,), dtype=F)
        color[...] = rim_col
        color = color * (0.93 + 0.07 * lay[..., None] + 0.05 * n[..., None])
        return {"color": color, "height": 0.00003 * lay + 0.00003 * n, "rough": 0.75}

    r_rim = atlas.add(Region(name + "_rim", 160, 16, paint_rim, size=(0.08, 0.002), wrap_u=True))

    def build():
        from .core import fix_winding

        def off(A, B):
            return np.full(np.shape(A), thick)

        outer = grid_part(r_out, f, As, Bs)
        inner = grid_part(r_in, f, As, Bs, flip=True, offset=off)
        A1, B1 = loop[:, 0][:, None], loop[:, 1][:, None]
        N = fd_normals(f, A1, B1).reshape(-1, 3)
        Po = f(A1, B1).reshape(-1, 3)
        if "disp" in r_out.maps:
            Po = Po + N * r_out.sample("disp", A1, B1).reshape(-1, 1)
        Pi = f(A1, B1).reshape(-1, 3) - N * thick
        if "disp" in r_in.maps:
            Pi = Pi - N * r_in.sample("disp", A1, B1).reshape(-1, 1)
        tang = np.roll(Po, -1, axis=0) - np.roll(Po, 1, axis=0)
        tang[0] = Po[1] - Po[-2]
        tang[-1] = tang[0]
        outw = np.cross(tang, N)
        outw /= np.maximum(np.linalg.norm(outw, axis=1, keepdims=True), 1e-12)
        cen = Po.mean(axis=0)
        sgn = np.sign(((Po - cen) * outw).sum(axis=1).mean())
        outw = outw * (sgn if sgn != 0 else 1.0)
        nA = N * 0.7 + outw
        nA /= np.linalg.norm(nA, axis=1, keepdims=True)
        nB = -N * 0.7 + outw
        nB /= np.linalg.norm(nB, axis=1, keepdims=True)
        t = np.linspace(0, 1, len(loop))
        rim = fix_winding(strip_part(r_rim, Po, Pi, nA, nB, np.stack([t, np.full_like(t, 0.95)], 1),
                                     np.stack([t, np.full_like(t, 0.05)], 1)))
        part = settle(merge_parts([outer, inner, rim]), pose, search=search, steps=29)
        return Prop(name, part, "shells", size_note=size_note, notes="worn broken edge")

    return build


def broken_pieces(atlas):
    builders = []

    # a: a wedge of ribbed scallop fan, snapped along its grooves, rubbed pale
    a = 0.030
    nrib = 20
    r0, nr = 6, 7           # which ribs the piece keeps
    u0, du = r0 / nrib, nr / nrib
    rng = np.random.default_rng(5)
    lo_k = rng.uniform(0.30, 0.48, nr + 2)
    hi_k = rng.uniform(0.74, 0.98, nr + 2)
    hi_k[[0, -1]] *= 0.9

    def edge_lo(A):
        x = np.asarray(A, dtype=np.float64) * nr + 0.5
        return np.interp(x, np.arange(nr + 2), lo_k)

    def edge_hi(A):
        x = np.asarray(A, dtype=np.float64) * nr + 0.5
        return np.interp(x, np.arange(nr + 2), hi_k)

    def pmap_a(A, B):
        A = np.asarray(A, dtype=np.float64)
        B = np.asarray(B, dtype=np.float64)
        return u0 + A * du, edge_lo(A) + B * (edge_hi(A) - edge_lo(A))

    As_a = np.linspace(0, 1, 2 * nr + 1)
    Bs_a = np.linspace(0, 1, 6)
    loop_a = np.concatenate([np.stack([As_a, np.zeros_like(As_a)], 1), np.stack([np.ones(5), Bs_a[1:]], 1),
                             np.stack([As_a[::-1][1:], np.ones(len(As_a) - 1)], 1), np.stack([np.zeros(5), Bs_a[::-1][1:]], 1)])

    def surf_a(U, V):
        ph = (0.5 - np.asarray(U, dtype=np.float64)) * 1.7  # reversed so the normal points out of the shell
        r = a * 2.0 * np.asarray(V, dtype=np.float64)
        z = 0.011 * np.sin(math.pi * np.clip(V, 0, 1) ** 0.72) ** 0.85 * np.cos(ph * 0.9)
        return np.stack([r * np.sin(ph), -r * np.cos(ph), z], axis=-1)

    def ribs_a(u, w):
        return (0.0010 * np.clip(w, 0, 1) ** 0.85 * rib_wave(u * nrib, 0.2)).astype(F)

    def po_a(ctx, u, w):
        P = ctx.P
        d = ribs_a(u, w)
        crest = rib_wave(u * nrib, 0.2).astype(F)
        n = fbm(P * 70.0, 4, seed=101)
        color = mix(np.array([0.93, 0.89, 0.82], dtype=F), np.array([0.80, 0.50, 0.42], dtype=F),
                    smoothstep(0.0, 0.45, n + 0.45 * np.sin(w * 30.0)) * 0.75)
        color = mix(color, np.array([0.95, 0.93, 0.89], dtype=F), 0.20 + 0.30 * crest)
        gl = concentric(w, 150, 102, P)
        gm, gh, gid = sand_grains(P, 0.5 * (1 - crest) * smoothstep(0.0, 0.5, n), seed=104)
        color = mix(color * (0.90 + 0.10 * crest)[..., None], grain_color(gid), gm)
        return {"color": color, "height": d + 0.00002 * gl + gh, "disp": d, "rough": 0.72, "ao": 0.80 + 0.20 * crest}

    def pi_a(ctx, u, w):
        d = ribs_a(u, w)
        n = fbm(ctx.P * 70.0, 3, seed=103)
        color = np.empty(ctx.P.shape, dtype=F)
        color[...] = (0.95, 0.94, 0.91)
        color = mix(color, np.array([0.85, 0.74, 0.68], dtype=F), 0.3 * smoothstep(0.0, 0.5, n))
        return {"color": color, "height": -0.9 * d, "disp": -d, "rough": 0.45}

    builders.append(shard_prop(atlas, "shell_broken_a", surf_a, (pmap_a, As_a, Bs_a, loop_a), 0.0010, po_a, pi_a,
                               seed=3, pose=rot_x(math.radians(0)), size_note="3.5 cm ribbed scallop wedge, snapped along the grooves",
                               wrap_u=False, search=0.3))

    # b: thick clam shard with concentric ridges and the purple stain of a quahog
    def surf_b(U, V):
        ph = (0.5 - np.asarray(U, dtype=np.float64)) * 1.6
        r = 0.075 * np.asarray(V, dtype=np.float64)
        z = 0.026 * np.sqrt(np.clip(1 - np.clip(V, 0, 1) ** 2.2, 0, 1)) * np.cos(ph * 0.8)
        return np.stack([r * np.sin(ph), -r * np.cos(ph), z], axis=-1)

    def po_b(ctx, u, w):
        P = ctx.P
        gl = concentric(w, 110, 111, P)
        ridg = np.sin(w * 210.0 + 2.0 * fbm(P * 40.0, 2, seed=112))
        n = fbm(P * 60.0, 4, seed=113)
        color = mix(np.array([0.88, 0.86, 0.80], dtype=F), np.array([0.70, 0.68, 0.66], dtype=F),
                    smoothstep(-0.2, 0.5, n))
        color = mix(color, np.array([0.78, 0.70, 0.56], dtype=F), 0.3 * smoothstep(0.2, 0.7, fbm(P * 25.0, 2, seed=114)))
        pits = (worley(P / 0.0014, seed=115)[0] < 0.22).astype(F) * smoothstep(0.1, 0.5, n)
        h = 0.00007 * ridg + 0.00003 * gl - 0.00010 * pits
        return {"color": color * (1 + 0.05 * ridg[..., None]) * (1 - 0.4 * pits[..., None]), "height": h, "rough": 0.8}

    def pi_b(ctx, u, w):
        P = ctx.P
        n = fbm(P * 50.0, 3, seed=116)
        n2 = fbm(P * 160.0, 3, seed=117)
        white = np.array([0.94, 0.93, 0.90], dtype=F)
        purple = np.array([0.34, 0.22, 0.44], dtype=F)
        lilac = np.array([0.66, 0.56, 0.74], dtype=F)
        m = smoothstep(0.50, 0.80, w + 0.18 * n)
        color = mix(white, lilac, smoothstep(0.35, 0.6, w + 0.2 * n) * 0.6)
        color = mix(color, purple, 0.9 * m)
        gm, gh, gid = sand_grains(P, 0.04 + 0.35 * smoothstep(0.2, 0.6, n) * smoothstep(0.62, 0.40, w), seed=118)
        color = mix(color * (1 + 0.03 * n2[..., None]), grain_color(gid), gm)
        return {"color": color, "height": 0.00001 * n + gh, "rough": 0.30 + 0.3 * gm}

    builders.append(shard_prop(atlas, "shell_broken_b", surf_b, polar_window((0.55, 0.66), (0.26, 0.21), 7, sides=5), 0.0030, po_b, pi_b,
                               tex=(400, 150), seed=7, pose=rot_x(math.radians(180)), size_note="4 cm thick clam shard, purple inside",
                               rim_col=(0.90, 0.88, 0.86)))
    return builders
