"""Shared helpers for the species files: fin outlines on a body and the generic fish / shark skin painter."""
import math
import numpy as np
from .paint import (hexc, sstep, mix, ramp, fbm, vnoise, cells, scales, blur, seg_dist, path_dist, PI)


# ----------------------------------------------------------------------------------------------- fin outlines
def dfin(body, pts, sink=0.006):
    """Dorsal fin strip. pts = [(xb, xt, h)]: base x, edge x, edge height above the back at the edge's x."""
    A = [(xb, float(body.top(xb)) - sink) for xb, _, _ in pts]
    B = [(xt, float(body.top(min(xt, body.x_end))) + h) for _, xt, h in pts]
    return A, B


def afin(body, pts, sink=0.006):
    """Anal (or any ventral median) fin strip, heights measured downward from the belly line."""
    A = [(xb, float(body.bot(xb)) + sink) for xb, _, _ in pts]
    B = [(xt, float(body.bot(min(xt, body.x_end))) - h) for _, xt, h in pts]
    return A, B


def cfin(body, outline, inset=0.012, spread=0.92):
    """Caudal fin: base runs down the end of the peduncle, outline = free edge points from top to bottom."""
    n = len(outline)
    xe = body.x_end
    yt, yb = float(body.top(xe)) * spread, float(body.bot(xe)) * spread
    A = [(xe - inset, yt + (yb - yt) * k / (n - 1)) for k in range(n)]
    return A, list(outline)


def fork(tip_u, tip_l, notch, n=5, belly=0.35, xe=None):
    """Forked / lunate tail edge with n points: upper tip, notch, lower tip, with rounded lobes."""
    (xu, yu), (xl, yl), (xn, yn) = tip_u, tip_l, notch
    if n == 3:
        return [tip_u, notch, tip_l]
    # 5 points: tip, mid trailing edge (pulled toward the notch), notch, ...
    mu = (xn + (xu - xn) * belly, yn + (yu - yn) * 0.5)
    ml = (xn + (xl - xn) * belly, yn + (yl - yn) * 0.5)
    return [tip_u, mu, notch, ml, tip_l]


def fan(length, width, base, n=4, peak=0.0, rnd=0.7, skew=0.0):
    """Paired fin fan in (c, s): base centred on c = 0, rays of `length`, the longest at c position `peak` (-1..1)."""
    A = [((k / (n - 1) - 0.5) * base, 0.0) for k in range(n)]
    B = []
    for k in range(n):
        u = k / (n - 1) * 2 - 1
        B.append((u * width / 2 + skew * length, length * (1 - rnd * (u - peak) ** 2 / (1 + abs(peak)) ** 2)))
    return A, B


def _bez(p0, p1, p2, t):
    return ((1 - t) ** 2 * p0[0] + 2 * t * (1 - t) * p1[0] + t * t * p2[0],
            (1 - t) ** 2 * p0[1] + 2 * t * (1 - t) * p1[1] + t * t * p2[1])


def pec(length, width, base, n=3):
    """Pectoral fin leaf in (c, s): c runs down the fin base, s back along the rays. Longest rays near the top."""
    A = [((k / (n - 1) - 0.5) * base, 0.0) for k in range(n)]
    if n == 3:
        B = [(-0.5 * width, 0.80 * length), (0.0, length), (0.5 * width, 0.55 * length)]
    else:
        B = [(-0.5 * width, 0.70 * length), (-0.22 * width, length), (0.18 * width, 0.86 * length), (0.5 * width, 0.42 * length)]
    return A, B


def sharkfin(chord, span, apex=0.85, free=0.22, n=7, falc=0.12, bulge=0.08, lead_t=(0.42, 0.78, 0.96),
             trail_t=(0.16, 0.5, 0.8), free_h=0.04):
    """Shark / dolphin style fin in (c, s): the leading edge sweeps back (convex) to the apex at c = apex * chord,
    the trailing edge drops back (concave by `falc`) to a free rear tip `free` * chord behind the base.
    Returns base A (leading to trailing) and edge B (up the leading edge, over the apex, down the trailing edge)."""
    P = (apex * chord, span)
    F = (chord * (1 + free), free_h * span)
    C1 = (P[0] * 0.5 - bulge * chord, span * 0.58)
    C2 = (P[0] + (F[0] - P[0]) * 0.30 - falc * chord, span * 0.30)
    B = [_bez((0, 0), C1, P, t) for t in lead_t] + [_bez(P, C2, F, t) for t in trail_t] + [F]
    m = len(B)
    us = np.linspace(0, 1, m) ** 0.9
    A = [(chord * float(u), 0.0) for u in us]
    return A, B


def on_back(body, x0, AB, sink=0.008, up=True):
    """Place a (c, s) fin outline in the sagittal plane with its base on the back (or belly when up is False)."""
    A, B = AB
    prof = body.top if up else body.bot
    sg = 1.0 if up else -1.0
    xm = x0 + 0.5 * A[-1][0]
    ym = float(prof(min(xm, body.x_end)))
    A2 = [(x0 + c, float(prof(min(x0 + c, body.x_end))) - sg * sink) for c, _ in A]
    B2 = [(x0 + c, ym + sg * s) for c, s in B]
    return A2, B2


# ----------------------------------------------------------------------------------------------- skin
def skin(c, col, pitch=None, scale_h=0.35, rim_dark=0.07, var=0.05, head=0.22, gill=None, mouth=None, eye=None,
         rough=0.42, metal=0.0, nstr=2.2, noise=0.05, rim_col=None, seed=1, back_rough=0.12, scale_fade=None,
         lips=None, extra_h=None, ao=None):
    """Shared finishing pass over a species colour pattern: scales (height + rim tint), gill cover, mouth line,
    eye socket, fine mottling, roughness / metallic. `col` is (h, w, 3). Returns the dict the atlas expects."""
    X, Y = c.X, c.Y
    H = np.zeros(X.shape)
    AO = np.ones(X.shape)
    col = np.array(col, dtype=float)
    body_mask = sstep(head * 0.80, head * 1.02, X)
    if scale_fade is not None:
        body_mask = body_mask * scale_fade
    rim = 0
    if pitch:
        hh, rim, rnd = scales(X / pitch, c.S / pitch, seed=seed)
        rim = rim * body_mask
        if rim_col is not None:
            col = mix(col, np.asarray(rim_col, dtype=float), rim * rim_dark * 4.0)
        else:
            col = col * (1.0 - rim_dark * rim)[..., None]
        col = col * (1.0 + (rnd - 0.5) * 2 * var * body_mask)[..., None]
        H = H + hh * body_mask * scale_h
    # fine mottling so nothing is a flat fill
    n = fbm(X * 60, c.S * 60, 4, seed=seed + 9)
    col = col * (1.0 + (n - 0.5) * 2 * noise)[..., None]
    if gill is not None:
        xg, yc, rx, ry = gill
        e = np.sqrt(((X - (xg - rx)) / rx) ** 2 + ((Y - yc) / ry) ** 2)
        arc = sstep(xg - rx * 0.95, xg - rx * 0.45, X)      # only the rear crescent of the gill cover shows
        d = (e - 1.0) * min(rx, ry)
        w = 0.004
        line = np.exp(-(d / w) ** 2) * arc * (np.abs(Y - yc) < ry * 0.98)
        shadow = np.exp(-(np.maximum(d, 0) / (w * 4)) ** 2) * (d > 0) * arc * (np.abs(Y - yc) < ry * 0.98)
        col = col * (1.0 - 0.30 * line - 0.14 * shadow)[..., None]
        H = H + 0.8 * sstep(w, -w, d) * sstep(-rx * 0.5, -w, d) * arc * sstep(ry, ry * 0.8, np.abs(Y - yc))
        AO = AO * (1 - 0.3 * line)
    if mouth is not None:
        xm, ym, y0 = mouth
        d, t = seg_dist(X, Y, (0.0, y0), (xm, ym))
        line = np.exp(-(d / 0.0035) ** 2)
        col = col * (1.0 - 0.6 * line)[..., None]
        if lips is not None:
            lp = np.exp(-(d / 0.011) ** 2) * (1 - line)
            col = mix(col, np.asarray(lips, dtype=float), 0.6 * lp)
        H = H - 0.7 * line
        AO = AO * (1 - 0.35 * line)
    if eye is not None:
        ex, ey, er = eye
        d = np.hypot(X - ex, Y - ey)
        col = col * (1.0 - 0.22 * sstep(er * 1.35, er * 0.95, d))[..., None]
        H = H - 0.3 * sstep(er * 1.3, er * 0.9, d)
    if extra_h is not None:
        H = H + extra_h
    back = sstep(0.2, 0.95, c.NU)
    R = rough + back_rough * back + 0.10 * (rim if pitch else 0)
    M = metal * (1.0 - 0.55 * back) if np.isscalar(metal) else metal
    return dict(col=col, h=H, nstr=nstr, rough=R, metal=M, ao=AO if ao is None else AO * ao)


def countershade(c, back, flank, belly, hi=0.35, lo=-0.25, soft=0.3):
    """Back / flank / belly blend driven by which way the skin faces (so it wraps correctly on any body shape)."""
    nu = c.NU + 0.0
    t_back = sstep(hi - soft, hi + soft, nu)
    t_belly = sstep(lo + soft, lo - soft, nu)
    col = mix(mix(np.asarray(flank, dtype=float), np.asarray(back, dtype=float), t_back), np.asarray(belly, dtype=float), t_belly)
    return col


def vshade(c, stops):
    """Colour ramp down the body from the dorsal midline (0) to the ventral midline (1)."""
    return ramp(c.V, stops)


def bars(X, centers, width, soft=0.006):
    m = np.zeros(np.shape(X))
    for k, x0 in enumerate(centers):
        w = width[k] if isinstance(width, (list, tuple)) else width
        m = np.maximum(m, sstep(w / 2 + soft, w / 2 - soft, np.abs(X - x0)))
    return m


def ray_thick(body_keys, bulge_w, wing_t, half, bot=0.5, wing_pw=0.8):
    """Thickness model of a ray disc: a central body dome (keys along z) plus a thin lens-shaped wing."""
    from .core import pchip
    bt = pchip(body_keys)

    def thick(l, t, z):
        air = (4 * t * (1 - t)) ** 0.6 * (1.2 - 0.4 * t)
        wing = wing_t * max(1 - l / half, 0.0) ** wing_pw * air
        edge = min(1.0, 6 * t) * min(1.0, 6 * (1 - t))
        core = float(bt(z)) * math.exp(-(l / bulge_w) ** 2) * edge
        return wing + core, wing + core * bot
    return thick


def cleft(path, depth=0.004, width=0.003, lip=0.0012, end=0.012):
    """disp for Body: a mouth line pressed into the side of a head along (x, y) points, with a lip on both sides."""
    xs, ys = [p[0] for p in path], [p[1] for p in path]

    def f(x, th, y, lat):
        x = np.asarray(x, float)
        d = (y - np.interp(x, xs, ys)) / width
        on = sstep(xs[-1] + end, xs[-1] - end * 0.3, x) * (lat > 1e-5)
        return on * (-depth * np.exp(-d * d) + lip * np.exp(-((np.abs(d) - 2.0) / 0.9) ** 2))
    return f


def side_teeth(body, path, x0, x1, n, h, low=0.8, gap=0.0016, jitter=0.35, seed=3):
    """Needles along a jaw line: upper ones point down, lower ones up, uneven like the real thing."""
    rng = np.random.RandomState(seed)
    xs, ys = [p[0] for p in path], [p[1] for p in path]
    out = []
    for up in (True, False):
        e = np.linspace(x0, x1, n + 1)
        for k in range(n):
            if not up and k % 2:
                continue
            hh = h * (1 if up else low) * (1 - jitter * rng.rand()) * (1.25 if k in (1, 4, 7) else 1.0)
            a, b = e[k] + 0.12 * (e[1] - e[0]), e[k + 1] - 0.2 * (e[1] - e[0])
            pts = []
            for x in (a, b, 0.5 * (a + b) + 0.25 * hh):
                y = float(np.interp(x, xs, ys)) + (gap if up else -gap)
                p, _ = body.surf(x, y)
                pts.append(p)
            pts[2] = pts[2] + np.array([0, -hh if up else hh, 0.0])
            for q in pts:
                q[2] += 0.0004
            pts[2][2] += 0.0016 if up else 0.0002
            out.append(tuple(pts))
    return out
