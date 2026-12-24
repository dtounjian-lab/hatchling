"""Group C: seagrass and algae (green turtle food). Alpha tested ribbons and cards, sway weight in R."""
import math

import numpy as np

from . import core
from .core import TAU, Item, tube, ribbon, card, merge, surf
from .noise import fbm, gnoise, worley, sstep, mix, hexc, ramp, hash01
from .sprites import Canvas

MAT = "reef_greens"


def C(r=0.0, g=0.0, b=0.0, a=1.0):
    arrs = np.broadcast_arrays(*[np.asarray(x, dtype=np.float64) for x in (r, g, b, a)])
    return np.stack(arrs, axis=-1)


# --------------------------------------------------------------------------- painters

def p_blade(kind, seed):
    """Thalassia blade, base at v = 0. kind: 0 young, 1 mature with epiphytes, 2 old and crusted, 3 grazed short, 4 browning."""
    def paint(c):
        U, V = c.U, c.V
        x = np.abs(U * 2 - 1)
        top = {0: 0.985, 1: 0.985, 2: 0.94, 3: 0.66, 4: 0.9}[kind]
        hw = 0.80 * (1.0 - 0.06 * V)
        # rounded tip, or a bitten one: turtles leave a clean crescent, parrotfish a ragged notch
        if kind in (2, 3):
            bite = top - 0.028 * np.cos(U * math.pi * (2.0 if kind == 3 else 3.0) + seed) - 0.012 * gnoise(U * 9, 0.5, seed)
            a = sstep(hw + 0.03, hw - 0.03, x) * sstep(bite + 0.004, bite - 0.004, V)
        else:
            tip = np.sqrt(np.maximum(1 - np.clip((V - (top - 0.035)) / 0.035, 0, 1) ** 2, 0))
            a = sstep(hw * tip + 0.03, hw * tip - 0.03, x) * (V < top)
        veins = 0.5 + 0.5 * np.cos(U * TAU * 6.5)
        n = fbm(U * 3, V * 40, 4, seed)
        n2 = fbm(U * 2, V * 6, 3, seed + 3)
        green = ramp(V + 0.15 * n2, [(0.0, "#dfe0b0"), (0.07, "#a3bf52"), (0.2, "#6aa832"), (0.65, "#5c9c2c"), (1.0, "#6a962e")])
        if kind == 0:
            green = ramp(V + 0.1 * n2, [(0.0, "#e6eab8"), (0.08, "#b4d45a"), (0.3, "#7cc038"), (1.0, "#6eb432")])
        if kind == 4:
            green = ramp(V + 0.3 * n2, [(0.0, "#cfcf9c"), (0.15, "#7c9440"), (0.5, "#8a8a3c"), (0.8, "#8a6a30"), (1.0, "#6e4f26")])
        col = green * (0.9 + 0.12 * veins[..., None]) * (0.93 + 0.1 * n[..., None])
        col = mix(col, col * 0.78, sstep(0.55, 0.8, x))
        # epiphytes: pale crust and fuzz that thickens toward the old tip
        load = {0: 0.0, 1: 0.55, 2: 1.0, 3: 0.2, 4: 0.8}[kind]
        if load:
            grow = sstep(0.2, 0.9, V / top + 0.25 * n2) * load
            # a pale chalky film (coralline crust and silt) that builds toward the old tip, patchy at fine scale
            frost = sstep(0.15 - 0.5 * grow, 0.75 - 0.5 * grow, 0.5 + 0.5 * fbm(U * 5, V * 150, 4, seed + 7))
            crust = frost * sstep(0.05, 0.3, grow)
            col = mix(col, hexc("#cfd2c0"), crust * 0.78)
            fuzz = sstep(0.15, 0.6, fbm(U * 3, V * 40, 3, seed + 9)) * grow
            col = mix(col, hexc("#a39a78"), fuzz * 0.4)
            tipb = sstep(0.82, 1.0, V / top) * load
            col = mix(col, hexc("#7a5c34"), tipb * 0.6)
            a = np.maximum(a, sstep(hw + 0.14, hw, x) * (fbm(U * 8, V * 120, 2, seed + 11) > 0.25 - 0.5 * grow) * (V < top) * (grow > 0.35))
        h = 0.0002 * veins + 0.0004 * (1 - x ** 2)
        return {"color": col, "alpha": a, "height": h, "rough": 0.42}
    return paint


def p_manatee(c):
    U, V = c.U, c.V
    x = np.abs(U * 2 - 1)
    w = 0.85 * (1 - sstep(0.93, 1.0, V))
    a = sstep(w + 0.1, w - 0.1, x)
    n = fbm(U * 2, V * 30, 3, 5)
    col = ramp(V + 0.1 * n, [(0.0, "#c9cfa0"), (0.1, "#6f9a3c"), (0.5, "#4f8a2f"), (0.9, "#5a8a34"), (1.0, "#8a7a3c")])
    col = col * (1.12 - 0.4 * x[..., None] ** 2)
    ep = (worley(U * 2, V * 60, 6)[0] < 0.25) * sstep(0.4, 0.9, V)
    col = mix(col, hexc("#c6c8ae"), ep * 0.6)
    return {"color": col, "alpha": a, "height": 0.0008 * np.sqrt(np.maximum(1 - x * x, 0)), "rough": 0.35}


def p_caulerpa(c):
    cv = Canvas(c, "#4c9a32")
    w, h = c.region.size
    cv.line([(w / 2, 0), (w / 2, h * 0.97)], [w * 0.07, w * 0.03], "#3f8a2a", 0.0008)
    n = 17
    for i in range(n):
        y = h * (0.06 + 0.88 * i / n)
        ln = w * 0.47 * math.sin(min(1.0, (i + 2) / n * 1.4) * math.pi * 0.62 + 0.25) * (1 - 0.3 * (i / n) ** 3)
        for sx in (-1, 1):
            cv.leaf(w / 2, y, math.pi / 2 - sx * 0.95, ln, w * 0.062, "#3f9a2c", "#86d44e", serr=0, bend=-sx * 0.16, seed=i, blunt=0.6, thick=0.0005)
    return cv.out(0.4)


def p_stolon(c):
    n = fbm(c.U * 3, c.V * 12, 3, 12, px=3)
    col = mix(hexc("#4f9a34"), hexc("#86c452"), sstep(-0.3, 0.5, n))
    return {"color": col, "alpha": 1.0, "rough": 0.4}


def p_red(seed):
    def paint(c):
        cv = Canvas(c, "#b03440")
        rng = np.random.RandomState(seed)
        w, h = c.region.size

        def grow(x, y, ang, ln, wd, depth):
            n = 5
            pts = [(x, y)]
            a = ang
            for i in range(n):
                a += rng.uniform(-0.25, 0.25)
                x, y = x + ln / n * math.cos(a), y + ln / n * math.sin(a)
                pts.append((x, y))
            base = ["#8e2434", "#a82c3c", "#c03a44", "#d45252", "#e27868"][min(depth, 4)]
            cv.line(pts, np.linspace(wd, wd * 0.78, n + 1), base, 0.0016, shade=0.45)
            if depth < 4 and wd > 0.0011:
                k = 2 if rng.rand() < 0.6 else 3
                for j in range(k):
                    da = (j - (k - 1) / 2) * rng.uniform(0.55, 0.95) + rng.uniform(-0.15, 0.15)
                    grow(x, y, a + da, ln * rng.uniform(0.6, 0.85), wd * 0.8, depth + 1)
            else:
                cv.blob(x, y, wd * 0.6, "#f0a88c")

        for k, a0 in enumerate((-0.42, 0.0, 0.38)):
            grow(w * (0.5 + 0.06 * (k - 1)), h * 0.01, math.pi / 2 + a0 + rng.uniform(-0.1, 0.1), h * 0.3, w * 0.046, 0)
        return cv.out(0.35)
    return paint


def p_halimeda(seed, lobes):
    def paint(c):
        U, V = c.U, c.V
        x = (U * 2 - 1)
        ang = np.arctan2(x, V + 0.08)
        r = np.hypot(x * 0.95, V) * (1.0 + 0.10 * np.cos(ang * lobes * 2 + seed) * (lobes > 1))
        fan = 0.92 * (np.cos(np.clip(ang * 0.82, -1.57, 1.57)) ** 0.35)
        a = sstep(fan + 0.02, fan - 0.03, r) * sstep(0.0, 0.03, V + 0.25 - np.abs(x) * 0.8)
        n = fbm(U * 5, V * 5, 3, seed)
        col = ramp(r / fan + 0.15 * n, [(0.0, "#3f7a34"), (0.5, "#5a9a3e"), (0.82, "#8ab85a"), (1.0, "#dfe6c2")])
        ribs = 0.5 + 0.5 * np.cos(ang * 14)
        col = col * (0.92 + 0.1 * ribs[..., None])
        speck = (worley(U * 9, V * 9, seed + 1)[0] < 0.2)
        col = mix(col, hexc("#e6ead2"), speck * 0.35)
        return {"color": col, "alpha": a, "height": 0.0005 * ribs * sstep(0.2, 0.8, r), "rough": 0.6}
    return paint


def p_ulva(seed):
    def paint(c):
        U, V = c.U, c.V
        x = U * 2 - 1
        ang = np.arctan2(x, V + 0.02)
        r = np.hypot(x, V)
        rim = 0.86 + 0.07 * np.cos(ang * 5 + seed) + 0.05 * gnoise(ang * 4.0, 0.3, seed) + 0.025 * gnoise(ang * 14.0, 0.7, seed + 1)
        rim = rim * np.cos(np.clip(ang * 0.7, -1.5, 1.5)) ** 0.25
        a = sstep(rim + 0.01, rim - 0.015, r)
        f1, f2, sid = worley(U * 7, V * 7, seed + 2)
        holes = sstep(0.16, 0.2, f1 + (sid < 0.78) * 1.0)
        a = a * holes
        n = fbm(U * 4, V * 4, 4, seed + 3)
        fold = fbm(U * 9 + 2.0 * n, V * 9, 3, seed + 4)
        col = ramp(0.5 + 0.6 * n + 0.35 * fold, [(0.0, "#2f8a26"), (0.4, "#57b532"), (0.75, "#8fdc4c"), (1.0, "#c8f07c")])
        col = mix(col, hexc("#e9f2c0"), sstep(rim - 0.06, rim, r) * 0.45)
        col = mix(col, hexc("#3a7a2a"), sstep(0.25, 0.0, r) * 0.6)
        return {"color": col, "alpha": a, "height": 0.0015 * fold, "rough": 0.25}
    return paint


def define(atl):
    A = atl["greens"]
    for k in range(5):
        A.add("blade%d" % k, 30, 380, p_blade(k, 20 + k), size=(0.0125, 0.31), ss=2)
    A.add("manatee", 14, 260, p_manatee, size=(0.0022, 0.3), ss=2)
    A.add("caulerpa", 100, 300, p_caulerpa, size=(0.03, 0.1), ss=2)
    A.add("stolon", 16, 48, p_stolon, size=(0.01, 0.03), wrap_u=True)
    A.add("red_a", 240, 280, p_red(3), size=(0.11, 0.13), ss=2)
    A.add("red_b", 240, 280, p_red(8), size=(0.11, 0.13), ss=2)
    A.add("hal_a", 72, 72, p_halimeda(1, 1), size=(0.013, 0.013), ss=2)
    A.add("hal_b", 72, 72, p_halimeda(4, 3), size=(0.013, 0.013), ss=2)
    A.add("ulva_a", 250, 250, p_ulva(2), size=(0.16, 0.16), ss=2)
    A.add("ulva_b", 250, 250, p_ulva(9), size=(0.16, 0.16), ss=2)
    R = lambda n: A[n]

    def blade(base, az, length, lean, kind, rng, width=0.013, segs=6, lmax=0.31, twist=0.5):
        """One ribbon blade: rises, then bows over toward azimuth az."""
        s = np.linspace(0, 1, segs + 1)
        d = np.array([math.cos(az), math.sin(az), 0.0])
        bow = lean * (s ** 2.2)
        pts = base[None] + d[None] * (length * bow[:, None]) + np.array([0, 0, 1.0])[None] * (length * (s - 0.42 * lean * s ** 2.6))[:, None]
        pts += np.cross(d, [0, 0, 1])[None] * (0.012 * np.sin(s * 3.0 + rng.uniform(0, 6)) * s)[:, None]
        # the texture region is 31 cm tall: map the blade to its lower part so short blades are young, not squashed
        vmax = min(1.0, length / lmax) if kind != 3 else 1.0
        sway = (s * length / lmax) ** 1.5
        sway = sway / max(1e-6, (length / lmax) ** 1.5) * min(1.0, length / lmax + 0.15)
        col = C(sway, 0, 0, 1)
        tw = rng.uniform(-twist, twist) * s
        return ribbon(pts, width, d, R("blade%d" % kind), col=col, across=1, twist=tw, tv=s * vmax)

    def turtle_tuft(seed, shoots, name, note):
        rng = np.random.RandomState(seed)
        parts = []
        cur = rng.uniform(0, TAU)       # the current bends everything a little one way
        for (sx, sy, nb, kinds) in shoots:
            for b in range(nb):
                az = cur + rng.uniform(-1.6, 1.6) if rng.rand() < 0.6 else rng.uniform(0, TAU)
                kind = kinds[b % len(kinds)]
                L = rng.uniform(0.24, 0.33) if b else 0.32
                if kind == 3:
                    L = rng.uniform(0.12, 0.19)
                if kind == 0:
                    L = rng.uniform(0.12, 0.22)
                base = np.array([sx + 0.007 * math.cos(b * 2.4), sy + 0.007 * math.sin(b * 2.4), -0.005])
                lean = rng.uniform(0.2, 0.7) if b else 0.15
                parts.append(blade(base, az, L, lean, kind, rng, segs=6 if L > 0.2 else 5))
        p = merge(parts)
        return Item(name, p, MAT, "C", "tuft 30 cm tall, blades 1.2 cm wide", note, "cutout", "base")

    def seagrass_turtle_a():
        return turtle_tuft(4, [(0.0, 0.0, 4, (1, 0, 2, 1)), (0.045, 0.02, 3, (2, 1, 3)), (-0.03, 0.04, 2, (1, 4))],
                           "seagrass_turtle_a", "Thalassia, 9 ribbon blades in three shoots: young, mature with epiphytes, one bitten.")

    def seagrass_turtle_b():
        return turtle_tuft(11, [(0.0, 0.0, 3, (3, 1, 3)), (0.04, -0.02, 3, (2, 3, 0))],
                           "seagrass_turtle_b", "Grazed tuft: 6 blades, half of them bitten short by turtles.")

    def seagrass_manatee():
        rng = np.random.RandomState(6)
        parts = []
        for sh in range(5):
            bx, by = (sh - 2) * 0.03 + rng.uniform(-0.006, 0.006), rng.uniform(-0.012, 0.012)
            for b in range(3 if sh % 2 == 0 else 2):
                L = rng.uniform(0.16, 0.34)
                az = rng.uniform(0, TAU)
                s = np.linspace(0, 1, 6)
                d = np.array([math.cos(az), math.sin(az), 0])
                lean = rng.uniform(0.15, 0.6)
                pts = np.array([bx, by, -0.004])[None] + d[None] * (L * lean * s[:, None] ** 2) + np.array([0, 0, 1.0])[None] * (L * (s - 0.3 * lean * s ** 2.5))[:, None]
                pts += np.cross(d, [0, 0, 1])[None] * (0.01 * np.sin(s * 4 + rng.uniform(0, 6)) * s)[:, None]
                parts.append(ribbon(pts, 0.0024, d, R("manatee"), col=C((s * L / 0.34) ** 1.4, 0, 0, 1), twist=s * rng.uniform(1.5, 4.0),
                                    tv=s * min(1.0, L / 0.3)))
        p = merge(parts)
        return Item("seagrass_manatee", p, MAT, "C", "13 thin blades to 34 cm, 2.4 mm wide",
                    "Syringodium. Twisted thin ribbons shaded round by the normal map.", "cutout", "base")

    def algae_caulerpa():
        rng = np.random.RandomState(9)
        parts = []
        n = 14
        s = np.linspace(0, 1, n)
        path = np.stack([(s - 0.5) * 0.30, 0.03 * np.sin(s * 5.0) + 0.012 * np.sin(s * 13), 0.003 + 0.002 * np.sin(s * 20)], 1)
        parts.append(tube(path, 0.0016, 3, R("stolon"), col=C(0, 0, 0, 1), tv=np.mod(s * 6, 1.0) * 0.98))
        for i in range(11):
            u = (i + 0.5) / 11
            p0 = np.array([np.interp(u, s, path[:, k]) for k in range(3)])
            L = rng.uniform(0.055, 0.105)
            az = rng.uniform(0, TAU)
            lean = rng.uniform(0.05, 0.35)
            d = np.array([math.cos(az), math.sin(az), 0])
            t = np.linspace(0, 1, 4)
            pts = p0[None] + d[None] * (L * lean * t[:, None] ** 2) + np.array([0, 0, 1.0])[None] * (L * t[:, None])
            for k in range(2):
                nrm = np.array([math.cos(az + 1.57 * k + 0.4), math.sin(az + 1.57 * k + 0.4), 0])
                parts.append(ribbon(pts, 0.028 * L / 0.1 + 0.006, nrm, R("caulerpa"), col=C(t ** 1.3, 0, 0, 1), cup=0.003))
        p = merge(parts)
        return Item("algae_caulerpa", p, MAT, "C", "runner 30 cm long, feathers 6 to 10 cm tall",
                    "Caulerpa sertularioides. A 3 sided runner on the sand with 11 crossed feather cards.", "cutout", "base")

    def algae_red():
        rng = np.random.RandomState(13)
        parts = []
        specs = [(k * TAU / 7 + rng.uniform(-0.2, 0.2), rng.uniform(0.5, 0.95)) for k in range(7)]
        specs += [(k * TAU / 5 + 0.6, rng.uniform(0.12, 0.4)) for k in range(5)]
        specs += [(k * TAU / 4 + 0.3, rng.uniform(1.15, 1.35)) for k in range(4)]
        for i, (az, tilt) in enumerate(specs):
            d = np.array([math.cos(az) * math.sin(tilt), math.sin(az) * math.sin(tilt), math.cos(tilt)])
            L = rng.uniform(0.11, 0.15)
            t = np.linspace(0, 1, 4)
            droop = np.array([0, 0, -1.0]) * 0.25 * L
            pts = np.array([0, 0, 0.002])[None] + d[None] * (L * t[:, None]) + droop[None] * t[:, None] ** 2 * math.sin(tilt)
            spin = rng.uniform(0, math.pi)
            side = core._unit(np.cross(d, [0, 0, 1]) if abs(d[2]) < 0.95 else np.array([1.0, 0, 0]))
            nrm = math.cos(spin) * side + math.sin(spin) * np.cross(d, side)
            pts[:, 2] = np.maximum(pts[:, 2], 0.004 + 0.02 * t)
            parts.append(ribbon(pts, L * 0.86, nrm, R("red_a" if i % 2 else "red_b"), col=C(t ** 1.2, 0, 0, 1), cup=0.008))
        p = merge(parts)
        p.v[:, 2] = np.maximum(p.v[:, 2], 0.0)
        return Item("algae_red", p, MAT, "C", "clump 22 cm across, 14 cm tall",
                    "Gracilaria. 16 bent branch cards fanned in all directions.", "cutout", "base")

    def algae_halimeda():
        rng = np.random.RandomState(21)
        parts = []
        count = [0]

        def chain(pos, d, side, depth, left):
            if left <= 0 or count[0] > 130:
                return
            sz = rng.uniform(0.0095, 0.013) * (1 - 0.04 * depth)
            hgt = pos[2] + sz
            sway = min(1.0, max(0.0, hgt / 0.12)) ** 1.3
            reg = R("hal_a" if rng.rand() < 0.6 else "hal_b")
            cols = [C(sway * 0.85, 0, 0, 1)] * 2 + [C(sway, 0, 0, 1)] * 2
            parts.append(card(pos + d * sz * 0.5, side * sz * 0.5, d * sz * 0.5, reg, cols4=cols))
            count[0] += 1
            top = pos + d * sz * 0.84
            nb = 2 if (rng.rand() < 0.32 and depth < 6) else 1
            for j in range(nb):
                spread = (j - (nb - 1) / 2) * rng.uniform(0.7, 1.1)
                nd = core._unit(d * math.cos(spread) + side * math.sin(spread) + rng.normal(size=3) * 0.12 + np.array([0, 0, 0.1]))
                # each new segment is turned about its own axis, so the plant is never flat
                ns = core._unit(np.cross(nd, side) * math.sin(rng.uniform(0.5, 1.4)) + side * math.cos(rng.uniform(0.5, 1.4)))
                ns = core._unit(ns - nd * (ns @ nd))
                chain(top, nd, ns, depth + (1 if nb > 1 else 0), left - 1)

        for k in range(5):
            az = k * TAU / 5 + rng.uniform(-0.3, 0.3)
            tilt = rng.uniform(0.1, 0.55)
            d = np.array([math.cos(az) * math.sin(tilt), math.sin(az) * math.sin(tilt), math.cos(tilt)])
            side = core._unit(np.cross(d, rng.normal(size=3)))
            chain(np.array([0.006 * math.cos(az), 0.006 * math.sin(az), 0.0]), d, side, 0, rng.randint(8, 12))
        p = merge(parts)
        return Item("algae_halimeda", p, MAT, "C", "bush 12 cm tall",
                    "Chains of calcified discs, each disc one card turned against the last.", "cutout", "base")

    def algae_sea_lettuce():
        rng = np.random.RandomState(31)
        parts = []
        for i in range(6):
            az = i * TAU / 6 + rng.uniform(-0.3, 0.3)
            tilt = rng.uniform(0.25, 1.15)
            d = np.array([math.cos(az) * math.sin(tilt), math.sin(az) * math.sin(tilt), math.cos(tilt)])
            side = core._unit(np.cross(d, [0, 0, 1]))
            nrm = np.cross(side, d)
            L = rng.uniform(0.11, 0.17)
            na, nb = 6, 5
            a = np.linspace(-1, 1, na + 1)
            b = np.linspace(0, 1, nb + 1)
            Aa, Bb = np.meshgrid(a, b, indexing="ij")
            ph = rng.uniform(0, 6)
            ruf = 0.022 * Bb ** 1.4 * np.sin(Aa * rng.uniform(4, 6) + ph + Bb * 3) + 0.012 * Bb * np.sin(Bb * 7 + ph)
            P = (d[None, None] * (L * Bb)[..., None] + side[None, None] * (L * 0.5 * Aa * Bb ** 0.6)[..., None]
                 + nrm[None, None] * (ruf - 0.25 * L * Bb ** 2 * math.sin(tilt))[..., None])
            P[..., 2] = np.maximum(P[..., 2], 0.002)
            parts.append(surf(P, R("ulva_a" if i % 2 else "ulva_b"), tu=(a + 1) / 2, tv=b, col=C(Bb ** 1.2, 0, 0, 1)))
        p = merge(parts)
        return Item("algae_sea_lettuce", p, MAT, "C", "25 cm across, 14 cm tall",
                    "Ulva. Six ruffled sheets with ragged, holed edges.", "cutout", "base")

    return [("seagrass_turtle_a", seagrass_turtle_a), ("seagrass_turtle_b", seagrass_turtle_b), ("seagrass_manatee", seagrass_manatee),
            ("algae_caulerpa", algae_caulerpa), ("algae_red", algae_red), ("algae_halimeda", algae_halimeda),
            ("algae_sea_lettuce", algae_sea_lettuce)]
