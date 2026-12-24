"""Group F: plastic and fishing debris (hazards). The drifting bag is shaped and weighted like a jellyfish on purpose."""
import math

import numpy as np

from . import core
from .core import TAU, Item, tube, ribbon, card, merge, surf, lathe, ellipsoid
from .noise import fbm, gnoise, worley, sstep, mix, hexc, ramp, hash01

FILM = "reef_debris_film"
SOLID = "reef_debris"


def C(r=0.0, g=0.0, b=0.0, a=1.0):
    arrs = np.broadcast_arrays(*[np.asarray(x, dtype=np.float64) for x in (r, g, b, a)])
    return np.stack(arrs, axis=-1)


# --------------------------------------------------------------------------- painters

def film(c, seed, torn=False, px=0):
    U, V = c.U, c.V
    w1 = fbm(U * 5, V * 2.0, 4, seed, px=px and 5)
    crease = np.abs(np.sin((U * 9 + 1.8 * w1) * math.pi)) ** 6
    crease2 = np.abs(np.sin((V * 5 + U * 2 + 2.2 * fbm(U * 3, V * 3, 3, seed + 1, px=px and 3)) * math.pi)) ** 10
    cr = np.clip(crease + 0.7 * crease2, 0, 1)
    col = mix(hexc("#eef1f2"), hexc("#ffffff"), cr)
    alpha = 0.16 + 0.34 * cr + 0.05 * w1
    h = 0.002 * crease + 0.0015 * crease2
    return U, V, col, alpha, h, w1


def p_bag(c):
    U, V, col, alpha, h, w1 = film(c, 501, px=1)
    # faded red print: two bars and a block, like any grocery bag
    bar = (sstep(0.02, 0.012, np.abs(V - 0.58)) + sstep(0.02, 0.012, np.abs(V - 0.5))) * sstep(0.3, 0.25, np.abs(np.mod(U * 2, 1.0) - 0.5))
    blk = sstep(0.07, 0.06, np.abs(V - 0.4)) * sstep(0.16, 0.15, np.abs(np.mod(U * 2, 1.0) - 0.5))
    ink = np.clip(bar + blk * 0.8, 0, 1) * (0.6 + 0.4 * sstep(-0.3, 0.3, fbm(U * 20, V * 20, 2, 503, px=20)))
    ink = ink * sstep(0.1, 0.5, fbm(U * 3, V * 3, 3, 504, px=3) + 0.35)
    col = mix(col, hexc("#e0786c"), ink * 0.55)
    alpha = np.maximum(alpha, ink * 0.38)
    # the gathered seam at the closed end and the rolled rim at the mouth
    alpha = alpha + 0.3 * sstep(0.08, 0.0, V) + 0.25 * sstep(0.96, 1.0, V)
    return {"color": col, "alpha": alpha, "height": h, "rough": 0.2}


def p_handle(c):
    U, V, col, alpha, h, w1 = film(c, 505)
    alpha = alpha + 0.2 + 0.2 * sstep(0.7, 1.0, np.abs(U * 2 - 1))
    return {"color": col, "alpha": alpha, "height": h, "rough": 0.2}


def p_bag_torn(c):
    U, V, col, alpha, h, w1 = film(c, 507)
    n = fbm(U * 4, V * 4, 4, 508)
    hole = sstep(0.18, 0.24, n + 0.25 * fbm(U * 14, V * 14, 2, 509))
    edge = np.minimum(np.minimum(U, 1 - U), np.minimum(V, 1 - V))
    rag = sstep(0.02, 0.1, edge + 0.07 * fbm(U * 9, V * 9, 3, 510))
    keep = (1 - hole) * rag
    rim = sstep(0.1, 0.0, np.abs(n + 0.25 * fbm(U * 14, V * 14, 2, 509) - 0.18)) * 0.35
    bar = sstep(0.03, 0.02, np.abs(V - 0.62)) * sstep(0.3, 0.25, np.abs(U - 0.5))
    col = mix(col, hexc("#3f6ec2"), bar * 0.7)
    alpha = (np.maximum(alpha, bar * 0.5) + rim) * keep
    return {"color": col, "alpha": alpha, "height": h, "rough": 0.2}


def p_mylar(c):
    U, V = c.U, c.V
    f1, f2, sid = worley(U * 9, V * 9, 511)
    crink = sstep(0.12, 0.0, f2 - f1)
    facet = sid
    n = fbm(U * 4, V * 4, 3, 512)
    col = ramp(0.35 + 0.5 * facet + 0.2 * n, [(0.0, "#b8587a"), (0.4, "#e27aa0"), (0.75, "#f2a8c0"), (1.0, "#fde0ea")])
    stars = worley(U * 5, V * 5, 513)
    star = sstep(0.16, 0.12, stars[0]) * (stars[2] > 0.5)
    col = mix(col, hexc("#f6e9b0"), star * 0.9)
    col = mix(col, hexc("#e9e9ee"), sstep(0.93, 0.97, np.hypot(U * 2 - 1, V * 2 - 1)) * 0.8)
    h = 0.004 * (facet - 0.5) - 0.003 * crink
    return {"color": col, "alpha": 1.0, "height": h, "rough": 0.2 + 0.15 * crink, "metal": 0.9}


def p_ribbon(c):
    U, V = c.U, c.V
    stripes = 0.5 + 0.5 * np.cos(U * TAU * 4)
    col = mix(hexc("#c22a5c"), hexc("#f07a9c"), stripes * 0.5)
    return {"color": col, "alpha": 1.0, "height": 0.0002 * stripes, "rough": 0.3, "metal": 0.3}


def p_sixpack(c):
    U, V = c.U, c.V
    X, Y = c.X, c.Y
    w, h = c.region.size
    # 2 x 3 rings with rounded square holes, finger holes between the rows
    cx = (np.floor(X / (w / 3)) + 0.5) * (w / 3)
    cy = (np.floor(Y / (h / 2)) + 0.5) * (h / 2)
    dx, dy = np.abs(X - cx), np.abs(Y - cy)
    p = 4.0
    d = (dx ** p + dy ** p) ** (1 / p)
    hole = sstep(0.0275, 0.0265, d)
    ring_thick = sstep(0.0275, 0.03, d) * sstep(0.034, 0.031, d)
    outer = sstep(0.0, 0.002, np.minimum(np.minimum(X, w - X), np.minimum(Y, h - Y)))
    body = (1 - hole) * outer
    # small holes on the center line
    fx = (np.floor(X / (w / 3) - 0.5) + 1.0) * (w / 3)
    fing = sstep(0.008, 0.007, np.hypot(X - fx, (Y - h / 2) * 1.6)) * (fx > 0.01) * (fx < w - 0.01)
    body = body * (1 - fing)
    web = 1 - sstep(0.03, 0.034, d)          # the thin web outside the rings is clearer
    col = mix(hexc("#dfe6e6"), hexc("#f6f8f8"), ring_thick)
    alpha = body * (0.2 + 0.25 * web + 0.3 * ring_thick)
    return {"color": col, "alpha": alpha, "height": 0.0008 * ring_thick, "rough": 0.15}


def p_bottle(c):
    U, V = c.U, c.V             # U around, V base (0) to the neck (1)
    n = fbm(U * 6, V * 6, 3, 521, px=6)
    col = np.broadcast_to(hexc("#dcecf2"), U.shape + (3,)).copy()
    alpha = 0.14 + 0.05 * n
    ribs = sstep(0.6, 0.95, np.cos(V * TAU * 16)) * sstep(0.12, 0.2, V) * sstep(0.7, 0.62, V)
    alpha = alpha + 0.16 * ribs
    hl = sstep(0.05, 0.0, np.abs(np.mod(U * 2, 1.0) - 0.3))
    alpha = alpha + 0.22 * hl
    col = mix(col, hexc("#ffffff"), hl)
    # half peeled paper label, algae film growing on the lower half
    lab = sstep(0.34, 0.36, V) * sstep(0.58, 0.56, V) * sstep(0.62 + 0.08 * fbm(V * 30, U * 2, 2, 522), 0.6 + 0.08 * fbm(V * 30, U * 2, 2, 522), U)
    lc = mix(hexc("#f2f4f6"), hexc("#2c6fc2"), sstep(0.42, 0.44, V) * sstep(0.52, 0.5, V))
    col = mix(col, lc, lab)
    alpha = np.maximum(alpha, lab * 0.92)
    slime = sstep(0.1, 0.5, fbm(U * 5 + 3, V * 5, 4, 523, px=5)) * sstep(0.6, 0.1, V)
    col = mix(col, hexc("#7a9450"), slime * 0.6)
    alpha = alpha + slime * 0.3
    alpha = alpha + 0.25 * sstep(0.04, 0.0, V) + 0.35 * sstep(0.9, 0.96, V)
    return {"color": col, "alpha": alpha, "height": 0.0008 * ribs, "rough": 0.1}


def p_cap(c):
    U, V = c.U, c.V
    knurl = 0.5 + 0.5 * np.cos(U * TAU * 40)
    col = mix(hexc("#1f58b0"), hexc("#3f7ad2"), knurl * 0.6 * sstep(0.1, 0.2, V) * sstep(0.85, 0.75, V))
    return {"color": col, "alpha": 1.0, "height": 0.0005 * knurl, "rough": 0.4}


def p_line(c):
    U, V = c.U, c.V
    col = mix(hexc("#cfe6c8"), hexc("#f4fbf0"), sstep(0.3, 0.0, np.abs(U - 0.3)))
    return {"color": col, "alpha": 0.9, "rough": 0.12}


def p_metal(base, rust, rough, metal, seed):
    def paint(c):
        n = fbm(c.U * 5, c.V * 5, 4, seed)
        r = sstep(0.1, 0.45, n)
        col = mix(hexc(base), hexc(rust), r * 0.8)
        return {"color": col, "alpha": 1.0, "height": 0.0003 * n, "rough": rough + 0.3 * r, "metal": metal * (1 - 0.7 * r)}
    return paint


def p_net(c):
    U, V = c.U, c.V
    n = 8
    a = (U + V) * n
    b = (U - V) * n
    da = np.abs(a - np.round(a))
    db = np.abs(b - np.round(b))
    w = 0.036
    la = sstep(w + 0.012, w - 0.012, da)
    lb = sstep(w + 0.012, w - 0.012, db)
    knot = sstep(0.11, 0.07, np.hypot(da, db))
    twist_a = 0.5 + 0.5 * np.cos(b * TAU * 9)
    twist_b = 0.5 + 0.5 * np.cos(a * TAU * 9)
    col = mix(hexc("#1f6a5c"), hexc("#4fae96"), np.maximum(la * twist_a, lb * twist_b))
    col = mix(col, hexc("#184f46"), knot * 0.6)
    foul = sstep(0.25, 0.6, fbm(U * 6, V * 6, 3, 531, px=6, py=6))
    col = mix(col, hexc("#6e7a4c"), foul * 0.6)
    alpha = np.clip(np.maximum(np.maximum(la, lb), knot), 0, 1)
    h = 0.002 * alpha + 0.002 * knot
    return {"color": col, "alpha": alpha, "height": h, "rough": 0.7}


def p_float(c):
    U, V = c.U, c.V
    n = fbm(U * 6, V * 6, 4, 533, px=6)
    col = ramp(0.5 + 0.6 * n, [(0.0, "#c9762c"), (0.5, "#f08a2c"), (1.0, "#f6b46a")])
    col = mix(col, hexc("#6e7a4c"), sstep(0.1, 0.5, fbm(U * 4 + 2, V * 4, 3, 534, px=4)) * sstep(0.6, 0.2, V) * 0.6)
    pits = worley(U * 30, V * 30, 535, px=30)[0]
    return {"color": col, "alpha": 1.0, "height": -0.0008 * sstep(0.3, 0.1, pits), "rough": 0.85}


def p_rope(c):
    U, V = c.U, c.V
    strand = 0.5 + 0.5 * np.cos((U * 3 + V * 6) * TAU)
    n = fbm(U * 3, V * 12, 3, 537, px=3, py=12)
    col = mix(hexc("#8a7a52"), hexc("#d9c89a"), strand * 0.7 + 0.2 * n)
    col = mix(col, hexc("#5f6a3c"), sstep(0.1, 0.5, n) * 0.4)
    return {"color": col, "alpha": 1.0, "height": 0.0015 * strand, "rough": 0.9}


def p_wire(c):
    U, V = c.U, c.V
    n = 8
    da = np.abs(U * n - np.round(U * n))
    db = np.abs(V * n - np.round(V * n))
    w = 0.055
    la = sstep(w + 0.02, w - 0.02, da)
    lb = sstep(w + 0.02, w - 0.02, db)
    alpha = np.maximum(la, lb)
    f = fbm(U * 6, V * 6, 4, 541, px=6, py=6)
    col = mix(hexc("#1c2a24"), hexc("#2f5a48"), 0.5 + 0.5 * f)
    rust = sstep(0.15, 0.5, fbm(U * 9 + 3, V * 9, 3, 542, px=9, py=9))
    col = mix(col, hexc("#8a4a24"), rust * 0.7)
    grow = sstep(0.2, 0.6, fbm(U * 5 + 7, V * 5, 3, 543, px=5, py=5))
    col = mix(col, hexc("#7a8458"), grow * 0.5)
    alpha = np.maximum(alpha, grow * sstep(0.2, 0.1, np.minimum(da, db)) * 0.9)
    return {"color": col, "alpha": alpha, "height": 0.0015 * alpha, "rough": 0.6 + 0.3 * rust, "metal": 0.4 * (1 - rust)}


def define(atl):
    A = atl["debris"]
    A.add("bag", 300, 300, p_bag, size=(0.9, 0.5), wrap_u=True)
    A.add("handle", 32, 128, p_handle, size=(0.04, 0.3))
    A.add("bag_torn", 230, 280, p_bag_torn, size=(0.36, 0.46), ss=2)
    A.add("mylar", 220, 220, p_mylar, size=(0.4, 0.4))
    A.add("ribbon", 12, 64, p_ribbon, size=(0.005, 0.05), wrap_v=True)
    A.add("sixpack", 300, 200, p_sixpack, size=(0.21, 0.14), ss=2)
    A.add("bottle", 200, 220, p_bottle, size=(0.2, 0.2), wrap_u=True)
    A.add("cap", 64, 24, p_cap, size=(0.09, 0.015), wrap_u=True)
    A.add("line", 8, 32, p_line, size=(0.002, 0.05))
    A.add("hook", 32, 32, p_metal("#9aa0a4", "#7a3c1c", 0.3, 1.0, 551), size=(0.01, 0.04))
    A.add("lead", 32, 32, p_metal("#6e7276", "#b8bcc0", 0.55, 0.7, 553), size=(0.03, 0.03))
    A.add("net", 360, 360, p_net, size=(0.75, 0.75), wrap_u=True, wrap_v=True, ss=2)
    A.add("float", 64, 64, p_float, size=(0.25, 0.14), wrap_u=True)
    A.add("rope", 32, 96, p_rope, size=(0.04, 0.12), wrap_u=True, wrap_v=True)
    A.add("wire", 200, 200, p_wire, size=(0.3, 0.3), wrap_u=True, wrap_v=True, ss=2)
    A.add("frame", 16, 48, p_metal("#22332c", "#8a4a24", 0.6, 0.5, 555), size=(0.03, 0.1), wrap_u=True)
    R = lambda n: A[n]

    def plastic_bag_drifting():
        nth, nv = 32, 14
        t = np.linspace(0, 1, nv + 1)
        r = np.interp(t, [0, 0.08, 0.22, 0.4, 0.58, 0.74, 0.87, 1.0], [0.0, 0.075, 0.13, 0.158, 0.155, 0.128, 0.122, 0.158])
        z = np.interp(t, [0, 0.08, 0.22, 0.4, 0.58, 0.74, 0.87, 1.0], [0.155, 0.148, 0.118, 0.06, -0.01, -0.07, -0.115, -0.15])

        def rmod(TH, T):
            w = fbm(TH / TAU * 4, T * 3, 3, 7, px=4)
            pleat = 0.07 * np.sin(TH * 5 + 3.0 * w) * sstep(0.15, 0.7, T) + 0.10 * np.sin(TH * 11 + 5.0 * w + 2.0) * sstep(0.5, 1.0, T) ** 1.5
            gather = 0.035 * np.sin(TH * 9 + 1.0) * sstep(0.3, 0.05, T)
            return 1.0 + pleat + gather + 0.05 * w

        def col(TH, T):
            return C(T ** 1.6, T ** 1.3, sstep(0.7, 1.0, T) * 0.8, 0.10 + 0.08 * sstep(0.9, 1.0, T))

        body = lathe(r, z, nth, R("bag"), rmod=rmod, col=col, flip=True)
        parts = [body]
        # handles: two long loops trailing from the mouth like oral arms
        for sx in (-1, 1):
            n = 14
            s = np.linspace(0, 1, n)
            a = s * math.pi
            pts = np.stack([sx * (0.085 - 0.05 * np.sin(a)) + 0.02 * np.sin(a * 3 + sx), 0.06 * np.cos(a) + 0.015 * sx * np.sin(a * 2),
                            -0.145 - 0.26 * np.sin(a) ** 0.7], 1)
            parts.append(ribbon(pts, 0.026, (sx, 0, 0.2), R("handle"), col=C(1.0, 1.0, 0.5, 0.2), twist=1.6 * np.sin(a * 2) + sx * a * 0.5, cup=0.005))
        p = merge(parts)
        return Item("plastic_bag_drifting", p, FILM, "F", "32 cm across, 56 cm tall with the handles",
                    "Grocery bag billowed mouth down, so it reads as a jellyfish: G runs 0 at the closed top to 1 at the mouth like a bell, handles trail like oral arms. A about 0.1 (thin film).",
                    "translucent", "center")

    def plastic_bag_torn():
        nu, nv = 13, 16
        u = np.linspace(0, 1, nu + 1)
        v = np.linspace(0, 1, nv + 1)
        Uu, Vv = np.meshgrid(u, v, indexing="ij")
        x0 = (Uu - 0.5) * 0.36
        z0 = (Vv - 0.5) * 0.46
        tw = 1.6 * (Vv - 0.5) + 0.6 * np.sin(Vv * 4.0)
        fold = 0.05 * np.sin(Uu * 9 + 3 * Vv) + 0.03 * np.sin(Uu * 17 + 5 * Vv + 1.0)
        X = x0 * np.cos(tw) - fold * np.sin(tw)
        Y = x0 * np.sin(tw) + fold * np.cos(tw) + 0.04 * np.sin(Vv * 6.0)
        Z = z0 + 0.03 * np.sin(Uu * 5.0 + 1.0)
        edge = np.clip(np.hypot((Uu - 0.5) * 2, (Vv - 0.5) * 2), 0, 1)
        p = surf(np.stack([X, Y, Z], -1), R("bag_torn"), tu=u, tv=v, col=C(edge ** 1.3, 0.5 * edge, 0.3 * edge, 0.1))
        return Item("plastic_bag_torn", p, FILM, "F", "torn sheet 36 cm x 46 cm, twisted",
                    "A shredded bag: twisted film with holes and ragged edges in the alpha.", "translucent", "center")

    def balloon_with_ribbon():
        parts = []
        nth, nr = 22, 6
        th = np.linspace(0, TAU, nth + 1)
        rr = np.linspace(0, 1, nr + 1)
        TH, RR = np.meshgrid(th, rr, indexing="ij")
        Rb = 0.19
        X = Rb * RR * np.cos(TH)
        Zl = Rb * RR * np.sin(TH)
        cr = fbm(X * 22, Zl * 22, 3, 3)
        for sgn in (-1, 1):
            puff = 0.02 * (1 - RR ** 2) ** 0.8 * (1 + 0.6 * np.sin(TH * 2 + 1.0))
            Y = sgn * (puff + 0.002) + 0.014 * cr * (1 - RR ** 3) + 0.03 * np.sin(X * 9.0) * (Zl / Rb + 0.3)
            Z = Zl - 0.04 * (X / Rb) ** 2
            face = surf(np.stack([X * (1 - 0.06 * np.sin(Zl * 14)), Y, Z], -1), R("mylar"), tu=0.5 + 0.49 * RR * np.cos(TH), tv=0.5 + 0.49 * RR * np.sin(TH),
                        col=C(0.2 + 0.35 * RR, 0, 1.0, 1))
            face.orient(center=(0, -sgn * 1.0, 0))
            parts.append(face)
        neck = np.array([[0, 0, -Rb * 0.97], [0, 0.004, -Rb - 0.02], [0.004, 0.0, -Rb - 0.035]])
        parts.append(tube(neck, [0.012, 0.006, 0.008], 6, R("mylar"), rect=(0.4, 0.0, 0.6, 0.1), col=C(0.5, 0, 0.6, 1), caps=(False, True)))
        n = 46
        s = np.linspace(0, 1, n)
        L = 1.15
        curl = sstep(0.1, 0.4, s) * 0.022 * (1 + 0.5 * np.sin(s * 9))
        ph = s * TAU * 7.5
        pts = np.stack([0.004 + curl * np.cos(ph) + 0.12 * s ** 2, curl * np.sin(ph) + 0.05 * np.sin(s * 5), -Rb - 0.035 - L * s], 1)
        parts.append(ribbon(pts, 0.0048, (0, 1, 0), R("ribbon"), col=C(0.5 + 0.5 * s, 0, 0.3, 1), twist=ph * 0.5, tv=np.mod(s * 8, 1.0) * 0.999))
        p = merge(parts)
        return Item("balloon_with_ribbon", p, SOLID, "F", "foil balloon 38 cm across on a 1.15 m ribbon",
                    "Deflated crinkled mylar balloon (metallic in the ORM map), neck down, with a curling ribbon. B = 1 on the foil for glints. Origin at the balloon center.",
                    "cutout", "center")

    def six_pack_ring():
        nu, nv = 12, 8
        u = np.linspace(0, 1, nu + 1)
        v = np.linspace(0, 1, nv + 1)
        Uu, Vv = np.meshgrid(u, v, indexing="ij")
        x = (Uu - 0.5) * 0.21
        y = (Vv - 0.5) * 0.14
        tw = 0.9 * (Uu - 0.5)
        Z = 0.02 * np.sin(Uu * 5.0 + 0.5) + 0.012 * np.sin(Vv * 7.0 + Uu * 3) - 0.04 * (Uu - 0.5) ** 2
        Y = y * np.cos(tw) - 0.0 * np.sin(tw)
        Z = Z + y * np.sin(tw)
        edge = np.clip(np.hypot((Uu - 0.5) * 2, (Vv - 0.5) * 2), 0, 1)
        p = surf(np.stack([x, Y, Z], -1), R("sixpack"), tu=u, tv=v, col=C(edge, 0, 0.3, 0.25))
        return Item("six_pack_ring", p, FILM, "F", "21 cm x 14 cm yoke, six 5.5 cm rings",
                    "Six pack yoke: the ring shapes are alpha on a warped sheet.", "translucent", "center")

    def bottle_plastic():
        zr = [(0.0, 0.012), (0.0, 0.026), (0.004, 0.031), (0.02, 0.0325), (0.05, 0.0315), (0.07, 0.0325), (0.10, 0.0325), (0.115, 0.031),
              (0.13, 0.0325), (0.145, 0.031), (0.165, 0.022), (0.178, 0.0135), (0.186, 0.0125), (0.192, 0.0125)]
        z = np.array([a for a, b in zr])
        r = np.array([b for a, b in zr])

        def rmod(TH, T):
            dent = 0.22 * np.exp(-((np.mod(TH + 2.0, TAU) - math.pi) / 0.55) ** 2) * np.exp(-((T - 0.42) / 0.14) ** 2)
            petal = 0.05 * np.cos(TH * 5) * sstep(0.12, 0.0, T)
            return 1.0 - dent + petal

        body = lathe(r, z, 16, R("bottle"), rmod=rmod, col=C(0, 0, 0.3, 0.14))
        base = lathe([0.012, 0.0], [0.0, 0.004], 16, R("bottle"), col=C(0, 0, 0.3, 0.2), tv=[0.02, 0.0])
        base.orient(center=(0, 0, 0.05))
        cap = lathe([0.0128, 0.0152, 0.0152, 0.014, 0.0], [0.187, 0.188, 0.203, 0.206, 0.206], 16, R("cap"), col=C(0, 0, 0, 1), tv=[0.0, 0.1, 0.8, 0.9, 1.0])
        p = merge([body, base, cap])
        return Item("bottle_plastic", core.centered(p), FILM, "F", "half liter bottle, 20.6 cm tall, 6.5 cm across",
                    "Dented PET bottle with a blue cap and half a label. Wall A = 0.14, cap A = 1. Stands along Y, origin at the center.",
                    "translucent", "center")

    def fishing_line_tangle():
        rng = np.random.RandomState(61)
        n = 150
        s = np.linspace(0, 1, n)
        fr = rng.uniform(1.5, 6.5, (3, 4))
        ph = rng.uniform(0, TAU, (3, 4))
        amp = np.array([0.15, 0.12, 0.09])
        P = np.zeros((n, 3))
        for k in range(3):
            for j in range(4):
                P[:, k] += amp[k] / (j + 1.5) * np.sin(s * TAU * fr[k, j] + ph[k, j])
        # the two loose ends trail away
        end = sstep(0.86, 1.0, s)[:, None]
        P = P + end * np.array([0.1, 0.05, -0.22]) * end
        beg = sstep(0.1, 0.0, s)[:, None]
        P = P + beg * np.array([-0.08, 0.02, 0.1])
        cen = P.mean(0)
        dist = np.linalg.norm(P - cen, axis=1)
        sw = np.clip(dist / dist.max(), 0, 1) ** 1.5
        sw = np.maximum(sw, end[:, 0])
        parts = [tube(P, 0.0008, 3, R("line"), col=C(sw, 0, 0.6, 1), caps=(False, False))]
        # hook on the trailing end, lead sinker a little up the line
        tip = P[-1]
        d = core._unit(P[-1] - P[-3])
        side = core._unit(np.cross(d, [0, 1, 0]))
        a = np.linspace(0, 1, 11)
        bend = np.clip((a - 0.5) / 0.5, 0, 1) * math.pi * 1.05
        hk = tip[None] + d[None] * (0.026 * np.minimum(a, 0.5)[:, None] * 2) + (d[None] * np.sin(bend)[:, None] + side[None] * (1 - np.cos(bend))[:, None]) * 0.0075
        parts.append(tube(hk, np.concatenate([np.full(10, 0.00095), [0.0002]]), 4, R("hook"), col=C(1.0, 0, 1.0, 1), caps=(False, True)))
        barb = hk[-1]
        parts.append(tube(np.stack([barb + (hk[-2] - hk[-1]) * 0.6, barb + (hk[-2] - hk[-1]) * 2.2 + side * (-0.0022)]), [0.0007, 0.0001], 3, R("hook"), col=C(1.0, 0, 1.0, 1), caps=(False, True)))
        i = n - 14
        M = core.basis_from(P[i + 1] - P[i - 1])
        parts.append(ellipsoid((0, 0, 0), (0.0065, 0.0065, 0.012), 8, 4, R("lead"), col=C(float(sw[i]), 0, 0.2, 1)).xf(M, P[i]))
        p = merge(parts)
        return Item("fishing_line_tangle", core.centered(p), SOLID, "F", "tangle 35 cm across, hook 3.5 cm",
                    "Monofilament bird's nest with a hook and an egg sinker on the trailing end. R rises toward the loose ends.",
                    "cutout", "center")

    def ghost_net_panel():
        S = 3.0
        parts = []

        def pos(Uu, Vv):
            x = (Uu - 0.5) * S + 0.05 * np.sin(TAU * 2 * Uu + 0.7) * np.sin(math.pi * Vv)
            y = 0.22 * np.sin(TAU * Uu) * np.sin(math.pi * Vv) ** 0.8 + 0.10 * np.sin(TAU * 2 * Uu + 1.3) * Vv + 0.06 * np.sin(TAU * 3 * Uu + 4 * Vv) * Vv
            z = S / 2 - S * Vv - 0.07 * (0.5 - 0.5 * np.cos(TAU * 4 * Uu)) * (1 - Vv) ** 3
            return np.stack([x, y, z], -1)

        reps, sub = 4, 4
        for i in range(reps):
            for j in range(reps):
                u = (i + np.linspace(0, 1, sub + 1)) / reps
                v = (j + np.linspace(0, 1, sub + 1)) / reps
                Uu, Vv = np.meshgrid(u, v, indexing="ij")
                parts.append(surf(pos(Uu, Vv), R("net"), tu=np.linspace(0, 1, sub + 1), tv=np.linspace(1, 0, sub + 1), col=C(Vv ** 1.2, 0, 0, 1)))
        net = merge(parts)
        net.calc_normals()
        parts = [net]
        u = np.linspace(0, 1, 17)
        top = pos(u, np.zeros_like(u))
        bot = pos(u, np.ones_like(u))
        for k in range(4):
            sl = slice(k * 4, k * 4 + 5)
            parts.append(tube(top[sl], 0.007, 4, R("rope"), col=C(0, 0, 0, 1), caps=(False, False)))
            parts.append(tube(bot[sl], 0.006, 3, R("rope"), col=C(1.0, 0, 0, 1), caps=(False, False)))
            c0 = pos(np.array([0.125 + 0.25 * k]), np.array([0.0]))[0] + np.array([0, 0, 0.012])
            parts.append(ellipsoid(c0, (0.075, 0.042, 0.042), 8, 4, R("float"), col=C(0, 0, 0.4, 1)))
        p = merge(parts)
        return Item("ghost_net_panel", p, SOLID, "F", "3 m x 3 m panel, 8 cm mesh, four floats on the top edge",
                    "Slack gill net hanging from a float line. Alpha lattice. Tiles side by side along X (the slack is periodic). R = 0 on the float line, 1 on the lead line. Origin at the panel center.",
                    "cutout", "center")

    def crab_trap():
        W, H = 0.60, 0.45
        parts = []
        wire = R("wire")

        def panel(o, ax, ay, nx, ny, sub=1):
            """Wire panel from corner o along ax and ay; nx, ny = number of texture repeats (may be fractional)."""
            out = []
            ix = 0.0
            while ix < nx - 1e-6:
                fx = min(1.0, nx - ix)
                iy = 0.0
                while iy < ny - 1e-6:
                    fy = min(1.0, ny - iy)
                    P = np.array([[o + ax * ix + ay * iy, o + ax * ix + ay * (iy + fy)], [o + ax * (ix + fx) + ay * iy, o + ax * (ix + fx) + ay * (iy + fy)]])
                    out.append(surf(P, wire, rect=(0, 0, fx, fy), col=C(0, 0, 0, 1)))
                    iy += 1.0
                ix += 1.0
            return out

        ex, ey, ez = np.array([0.3, 0, 0]), np.array([0, 0.3, 0]), np.array([0, 0, 0.3])
        o = np.array([-W / 2, -W / 2, 0.0])
        parts += panel(o, ex, ey, 2, 2)                                   # floor
        parts += panel(o + np.array([0, 0, H]), ex, ey, 2, 2)             # top
        parts += panel(o + np.array([0, 0, H * 0.52]), ex, ey, 2, 2)      # parlor floor
        parts += panel(o, ex, ez, 2, 1.5)
        parts += panel(o + np.array([0, W, 0]), ex, ez, 2, 1.5)
        parts += panel(o, ey, ez, 2, 1.5)
        parts += panel(o + np.array([W, 0, 0]), ey, ez, 2, 1.5)
        fr = R("frame")
        c = [np.array([sx * W / 2, sy * W / 2, z]) for z in (0.0, H) for sx in (-1, 1) for sy in (-1, 1)]
        edges = [(0, 1), (2, 3), (0, 2), (1, 3), (4, 5), (6, 7), (4, 6), (5, 7), (0, 4), (1, 5), (2, 6), (3, 7)]
        for a, b in edges:
            parts.append(tube(np.stack([c[a], c[b]]), 0.005, 4, fr, col=C(0, 0, 0, 1), caps=(False, False)))
        # two entrance funnels and the bait well
        for sx in (-1, 1):
            f = lathe([0.13, 0.085, 0.05], [0.0, 0.1, 0.19], 10, wire, col=C(0, 0, 0, 1), tu_rep=1.0, rmod=lambda TH, T: 1 - 0.45 * np.abs(np.sin(TH)) * 0.5)
            M = core.rot_y(-sx * math.pi / 2)
            parts.append(f.xf(M, (sx * W / 2, 0.0, H * 0.26)))
        parts.append(lathe([0.055, 0.055], [0.0, 0.2], 10, wire, col=C(0, 0, 0, 1), rect=(0, 0, 1, 0.66)))
        # float line going up
        n = 17
        s = np.linspace(0, 1, n)
        L = 3.0
        rp = np.stack([W / 2 - 0.02 + 0.25 * np.sin(s * 2.6) * s, -W / 2 + 0.02 + 0.18 * np.sin(s * 3.4 + 1.0) * s, H + L * s], 1)
        rope = []
        for a in range(0, n - 1, 2):
            sl = slice(a, a + 3)
            rope.append(tube(rp[sl], 0.006, 5, R("rope"), col=C(s[sl] ** 1.2, 0, 0, 1), caps=(False, False), tv=[0.0, 0.5, 1.0]))
        rope = merge(rope)
        rope.calc_normals()
        parts.append(rope)
        p = merge(parts)
        return Item("crab_trap", p, SOLID, "F", "wire trap 60 x 60 x 45 cm with 3 m of rope",
                    "Blue crab trap: wire mesh box (alpha lattice), frame bars, two entrance funnels, bait well, and a rope rising 3 m (R from 0 to 1 up the rope).",
                    "cutout", "base")

    return [("plastic_bag_drifting", plastic_bag_drifting), ("plastic_bag_torn", plastic_bag_torn), ("balloon_with_ribbon", balloon_with_ribbon),
            ("six_pack_ring", six_pack_ring), ("bottle_plastic", bottle_plastic), ("fishing_line_tangle", fishing_line_tangle),
            ("ghost_net_panel", ghost_net_panel), ("crab_trap", crab_trap)]
