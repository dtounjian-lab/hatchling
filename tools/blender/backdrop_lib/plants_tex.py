"""Atlas regions for the dune vegetation: palm fronds, trunks, sea grape leaves, grass. All painted with numpy."""
import math

import numpy as np

from .core import F, fbm, vnoise, hash1, smoothstep, mixc, rng

# fan frond layout shared by painter and mesh builder (local uv units)
FAN = {
    "sabal": dict(hast=(0.5, 0.14), d=0.38, rb=0.46, span=math.radians(122), nseg=54, split=0.30),
    "palmetto": dict(hast=(0.5, 0.30), d=0.16, rb=0.47, span=math.radians(128), nseg=26, split=0.42),
    "dead": dict(hast=(0.5, 0.04), d=0.47, rb=0.48, span=math.radians(30), nseg=30, split=0.25),
}


def fan_len(theta, lay):
    """Segment length (local uv units) at angle theta from the costa direction."""
    d, rb = lay["d"], lay["rb"]
    s = np.sin(theta)
    return d * np.cos(theta) + np.sqrt(np.maximum(rb * rb - d * d * s * s, 1e-6))


def paint_fan(kind, pal, seed, ragged=0.0, costa=True):
    lay = FAN[kind]

    def paint(U, V, R):
        hx, hy = lay["hast"]
        dx, dy = U - hx, V - hy
        r = np.sqrt(dx * dx + dy * dy) + 1e-6
        th = np.arctan2(dx, dy)
        span, nseg = lay["span"], lay["nseg"]
        dth = 2 * span / nseg
        fi = (th + span) / dth
        i0 = np.floor(fi).astype(np.int64)
        alpha = np.zeros_like(U)
        cross = np.zeros_like(U)  # -1..1 across the owning segment
        tpar = np.zeros_like(U)  # 0 at split .. 1 at tip
        segid = np.zeros_like(U)
        for k in (-1, 0, 1):
            j = i0 + k
            valid = (j >= 0) & (j < nseg)
            jc = np.clip(j, 0, nseg - 1)
            thc = -span + (jc + 0.5) * dth
            jit = hash1(jc, seed) - 0.5
            jit2 = hash1(jc, seed + 5) - 0.5
            L = fan_len(thc, lay) * (0.93 + 0.1 * hash1(jc, seed + 1)) * (1.0 - ragged * (hash1(jc, seed + 9) ** 3))
            rs = L * (lay["split"] + 0.10 * jit2)
            t = np.clip((r - rs) / np.maximum(L - rs, 1e-4), 0, 1.2)
            # free tips drift sideways a little
            thc2 = thc + (jit * lay.get('drift', 1.7) * dth) * t * t
            wfree = rs * dth * 0.5 * (1.0 + 0.9 * np.minimum(t, 0.5)) * np.clip(1.0 - t ** 1.7, 0, 1) ** 0.85
            dlin = np.abs(th - thc2) * r
            fused = r <= rs
            w = np.where(fused, r * dth * 0.5 + 0.002, wfree)
            a = np.clip((w - dlin) / 0.0015 + 0.5, 0, 1) * (r < L) * valid
            if k != 0:
                a = a * (~fused)
            take = a > alpha
            alpha = np.where(take, a, alpha)
            cross = np.where(take, np.clip((th - thc2) * r / np.maximum(w, 1e-5), -1, 1), cross)
            tpar = np.where(take, t, tpar)
            segid = np.where(take, jc, segid)
        inside = (th > -span) & (th < span)
        alpha = alpha * inside
        # shading
        n1 = fbm(U * 9, V * 9, 4, seed + 20)
        segj = hash1(segid.astype(np.int64), seed + 30)
        base = mixc(pal["a"], pal["b"], np.clip(0.5 * n1 + 0.6 * segj - 0.05, 0, 1))
        rib = np.exp(-(cross / 0.16) ** 2)
        edge = np.abs(cross) ** 2
        col = base * (0.80 + 0.28 * (1 - edge))[..., None]
        col = mixc(col, pal["rib"], 0.55 * rib)
        # fine streaks along the segment
        st = vnoise(fi * 9.0, r * 6.0, seed + 40)
        col = col * (0.9 + 0.2 * st)[..., None]
        # dry tips and random damaged segments
        tipw = smoothstep(0.72, 1.0, tpar + 0.25 * (segj - 0.5))
        col = mixc(col, pal["tip"], tipw * pal.get("tipamt", 0.8))
        dmg = smoothstep(0.86, 0.97, hash1(segid.astype(np.int64), seed + 50)) * smoothstep(0.1, 0.6, tpar)
        col = mixc(col, pal["tip"], dmg)
        height = (1 - np.abs(cross)) * 0.006 * np.clip(r / 0.3, 0.2, 1)
        if costa:
            cw = 0.022 * np.clip(1 - dy / 0.42, 0, 1) + 0.004
            cm = np.clip((cw - np.abs(dx)) / 0.004, 0, 1) * (dy > -0.02) * (dy < 0.42)
            col = mixc(col, pal["rib"], cm * 0.9)
            height = height + cm * 0.008
            alpha = np.maximum(alpha, cm)
        hub = np.clip((0.05 - r) / 0.01, 0, 1)
        col = mixc(col, pal["rib"], hub * 0.8)
        alpha = np.maximum(alpha, hub)
        return dict(color=col, alpha=alpha, height=height, rough=pal.get("rough", 0.55) + 0.15 * n1, ao=0.75 + 0.25 * (1 - edge))

    return paint


PAL_SABAL = dict(a=(0.18, 0.29, 0.11), b=(0.30, 0.41, 0.15), rib=(0.56, 0.60, 0.26), tip=(0.60, 0.54, 0.30), tipamt=0.6,
                 rough=0.62)
PAL_SABAL_OLD = dict(a=(0.24, 0.30, 0.10), b=(0.44, 0.44, 0.16), rib=(0.60, 0.56, 0.28), tip=(0.56, 0.44, 0.24), tipamt=0.95)
PAL_DEAD = dict(a=(0.34, 0.26, 0.16), b=(0.56, 0.46, 0.30), rib=(0.50, 0.42, 0.28), tip=(0.40, 0.31, 0.20), tipamt=0.6,
                rough=0.8)
PAL_PALMETTO = dict(a=(0.22, 0.33, 0.14), b=(0.38, 0.46, 0.22), rib=(0.56, 0.58, 0.30), tip=(0.60, 0.52, 0.32), tipamt=0.6)


# --------------------------------------------------------------------------- coconut frond strip

def paint_coco(pal, seed, missing=0.0, length_m=4.2, width_m=0.95):
    def paint(U, V, R):
        h, w = U.shape
        x = U * length_m
        y = V * width_m
        alpha = np.zeros_like(U)
        col = np.zeros(U.shape + (3,), dtype=F)
        height = np.zeros_like(U)
        r = rng(seed)
        pitch = 0.054
        n = int(length_m / pitch)
        n1 = fbm(U * 30, V * 6, 3, seed + 3)
        for j in range(n):
            s = (j + 0.5) / n
            if r.rand() < missing * (0.4 + s):
                r.rand(4)
                continue
            x0 = s * length_m + (r.rand() - 0.5) * 0.02
            ang = math.radians(68 - 36 * s ** 1.3 + (r.rand() - 0.5) * 12)
            env = (0.42 + 0.58 * smoothstep(0.0, 0.28, s)) * (1.0 - 0.72 * smoothstep(0.45, 1.0, s) ** 1.2)
            L = width_m * 0.98 * env * (0.9 + 0.12 * r.rand()) / max(math.sin(ang), 0.45) * math.sin(ang)
            L = min(L, width_m * 0.98 / math.sin(ang))
            bend = (r.rand() - 0.5) * 0.10
            w0 = 0.024 * (0.85 + 0.3 * r.rand()) * (1 - 0.35 * s)
            ca, sa = math.cos(ang), math.sin(ang)
            # bounding box in pixels
            xe = x0 + ca * L
            xa, xb = min(x0, xe) - 0.05, max(x0, xe) + 0.05
            ia, ib = max(int(xa / length_m * w), 0), min(int(xb / length_m * w) + 1, w)
            jb = min(int((sa * L + 0.04) / width_m * h) + 1, h)
            if ib <= ia:
                continue
            xs, ys = x[:jb, ia:ib] - x0, y[:jb, ia:ib]
            t = (xs * ca + ys * sa) / L
            dperp = -xs * sa + ys * ca - bend * L * (t * t)
            tt = np.clip(t, 0, 1)
            wd = w0 * (np.minimum(tt / 0.12, 1.0) ** 0.6) * np.clip(1 - tt ** 2.2, 0, 1) ** 0.8 + 0.0015
            a = np.clip((wd - np.abs(dperp)) / 0.0025 + 0.5, 0, 1) * (t > -0.01) * (t < 1.0)
            cr = np.clip(dperp / np.maximum(wd, 1e-4), -1, 1)
            shade = 0.72 + 0.4 * r.rand()
            c = mixc(pal["a"], pal["b"], np.clip(0.3 + 0.5 * tt + 0.4 * (n1[:jb, ia:ib] - 0.5), 0, 1)) * shade
            c = mixc(c, pal["rib"], 0.6 * np.exp(-(cr / 0.2) ** 2))
            c = mixc(c, pal["tip"], smoothstep(0.8, 1.0, tt) * 0.7)
            if r.rand() < pal.get("brown", 0.05):
                c = mixc(c, pal["tip"], 0.85)
            sub = (slice(0, jb), slice(ia, ib))
            m = a > alpha[sub]
            alpha[sub] = np.where(m, a, alpha[sub])
            col[sub] = np.where(m[..., None], c, col[sub])
            height[sub] = np.where(m, (1 - np.abs(cr)) * 0.004, height[sub])
        # rachis band
        rb = np.clip((0.022 - y) / 0.004, 0, 1)
        col = mixc(col, pal["rib"], rb)
        alpha = np.maximum(alpha, rb)
        return dict(color=col, alpha=alpha, height=height, rough=0.42 + 0.2 * n1, ao=1.0)

    return paint


PAL_COCO = dict(a=(0.17, 0.30, 0.07), b=(0.33, 0.44, 0.11), rib=(0.56, 0.58, 0.22), tip=(0.56, 0.48, 0.22), brown=0.04)
PAL_COCO_OLD = dict(a=(0.36, 0.38, 0.10), b=(0.58, 0.50, 0.18), rib=(0.60, 0.52, 0.26), tip=(0.50, 0.36, 0.18), brown=0.3)


# --------------------------------------------------------------------------- trunks and woody bits

def paint_sabal_trunk(U, V, R):
    """Wraps in U. Lower half: bare ringed trunk. Upper half: criss-cross leaf bases (boots)."""
    circ, hm = R.size_m
    x = U * circ
    y = V * hm
    n = fbm(U * 6, V * 40, 5, 11, px=6)
    n2 = fbm(U * 24, V * 160, 4, 12, px=24)
    # bare trunk: gray brown with fine rings and vertical fissures
    rings = 0.5 + 0.5 * np.sin((y * 2 * math.pi / 0.035) + 6 * n)
    fiss = smoothstep(0.62, 0.8, vnoise(U * 44, V * 30 + n * 2, 13, px=44))
    bare = mixc((0.36, 0.32, 0.27), (0.56, 0.52, 0.46), np.clip(0.2 + 0.8 * n + 0.2 * (rings - 0.5), 0, 1))
    bare = bare * (1 - 0.45 * fiss)[..., None]
    lich = smoothstep(0.62, 0.75, fbm(U * 4, V * 22, 4, 14, px=4))
    bare = mixc(bare, (0.60, 0.62, 0.54), 0.5 * lich)
    hb = 0.004 * rings + 0.01 * n - 0.012 * fiss
    # boots: staggered lattice of shield shaped stubs
    cols = 7
    rowh = 0.16
    row = np.floor(y / rowh)
    fx = U * cols + 0.5 * np.mod(row, 2)
    cx = fx - np.floor(fx) - 0.5
    cy = y / rowh - row
    cid = (np.floor(fx) + row * 31).astype(np.int64)
    hj = hash1(cid, 21)
    shield = np.clip(1.0 - np.abs(cx) * 2.3 - np.clip(cy - 0.55, 0, 1) * 0.6, 0, 1)
    split = np.clip(1 - np.abs(cx) / 0.05, 0, 1) * smoothstep(0.55, 0.95, cy)
    body = smoothstep(0.02, 0.22, shield) * (1 - 0.8 * split) * smoothstep(0.0, 0.08, cy)
    fib = vnoise(U * 160, V * 60 + cx * 3, 22, px=160)
    boots = mixc((0.34, 0.28, 0.21), (0.60, 0.52, 0.40), np.clip(0.25 + 0.7 * hj + 0.3 * (fib - 0.5) + 0.3 * cy, 0, 1))
    boots = mixc(boots, (0.36, 0.36, 0.33), 0.5 * smoothstep(0.5, 0.9, hash1(cid, 23)))
    boots = mixc((0.20, 0.17, 0.13), boots, body)
    hbt = body * (0.03 + 0.03 * cy) + 0.004 * fib
    m = smoothstep(0.46, 0.54, V + 0.05 * (n - 0.5))
    col = mixc(bare, boots, m)
    height = hb * (1 - m) + hbt * m
    base = smoothstep(0.06, 0.0, V)
    col = col * (1 - 0.35 * base)[..., None]
    ao = np.clip(0.6 + 0.4 * (body * m + (1 - m) * (1 - fiss)), 0, 1)
    return dict(color=col, height=height, rough=0.82 + 0.12 * n2, ao=ao)


def paint_coco_trunk(U, V, R):
    circ, hm = R.size_m
    y = V * hm
    n = fbm(U * 5, V * 30, 5, 31, px=5)
    ring = np.sin(y * 2 * math.pi / 0.09 + 3.0 * (n - 0.5)) * 0.5 + 0.5
    scar = smoothstep(0.82, 0.97, ring)
    crack = smoothstep(0.66, 0.8, vnoise(U * 50, V * 22 + n * 3, 32, px=50))
    col = mixc((0.42, 0.39, 0.34), (0.66, 0.63, 0.57), np.clip(0.15 + 0.9 * n, 0, 1))
    col = col * (1 - 0.16 * scar - 0.22 * crack)[..., None]
    lich = smoothstep(0.66, 0.78, fbm(U * 3, V * 16, 4, 33, px=3))
    col = mixc(col, (0.62, 0.44, 0.26), 0.35 * lich)
    base = smoothstep(0.10, 0.0, V)
    col = mixc(col, (0.30, 0.25, 0.20), 0.6 * base)
    return dict(color=col, height=-0.006 * scar - 0.006 * crack + 0.006 * n, rough=0.85, ao=1 - 0.3 * scar)


def paint_boot(U, V, R):
    n = fbm(U * 4, V * 30, 4, 41)
    fib = vnoise(U * 40, V * 6, 42)
    col = mixc((0.30, 0.24, 0.18), (0.62, 0.54, 0.42), np.clip(0.2 + 0.6 * n + 0.4 * (fib - 0.5) + 0.25 * V, 0, 1))
    col = mixc(col, (0.40, 0.40, 0.37), 0.4 * smoothstep(0.5, 0.8, fbm(U * 2, V * 5, 3, 43)))
    return dict(color=col, height=0.003 * fib, rough=0.9, ao=0.6 + 0.4 * V)


def paint_petiole(U, V, R):
    n = fbm(U * 2, V * 20, 3, 51)
    col = mixc((0.30, 0.38, 0.14), (0.52, 0.55, 0.24), np.clip(0.3 + 0.7 * n, 0, 1))
    col = mixc(col, (0.50, 0.42, 0.26), smoothstep(0.25, 0.0, V) * 0.7)
    col = col * (0.8 + 0.2 * np.sin(U * math.pi))[..., None]
    return dict(color=col, rough=0.5, ao=1.0)


def paint_grape_bark(U, V, R):
    n = fbm(U * 3, V * 14, 5, 61, px=3)
    patch = smoothstep(0.45, 0.6, fbm(U * 3, V * 9, 3, 62, px=3))
    col = mixc((0.34, 0.27, 0.22), (0.62, 0.56, 0.48), np.clip(0.3 * n + 0.7 * patch, 0, 1))
    col = mixc(col, (0.50, 0.36, 0.26), 0.4 * smoothstep(0.55, 0.7, fbm(U * 3, V * 12, 3, 63, px=3)))
    return dict(color=col, height=0.004 * patch + 0.003 * n, rough=0.85, ao=1.0)


def paint_coconut(U, V, R):
    n = fbm(U * 5, V * 5, 4, 71)
    col = mixc((0.30, 0.40, 0.12), (0.56, 0.50, 0.20), np.clip(0.2 + 0.9 * n, 0, 1))
    col = mixc(col, (0.36, 0.26, 0.15), smoothstep(0.6, 0.85, fbm(U * 3, V * 3, 3, 72)) * 0.8)
    return dict(color=col, rough=0.6, ao=0.7 + 0.3 * V)


# --------------------------------------------------------------------------- sea grape leaves

def _grape_leaf(X, Y, cx, cy, rad, rot, squash, pal, seed):
    """Returns alpha, color, height for one round leaf. X, Y in meters."""
    c, s = math.cos(rot), math.sin(rot)
    lx = ((X - cx) * c + (Y - cy) * s) / rad
    ly = (-(X - cx) * s + (Y - cy) * c) / (rad * squash)
    # nearly round blade, heart-shaped notch at the stalk (ly = -1 side), slightly wider than long
    ang = np.arctan2(lx, ly)
    rr = np.sqrt(lx * lx + ly * ly)
    notch = np.exp(-((np.abs(ang) - math.pi) / 0.22) ** 2)
    edge = 1.0 + 0.05 * np.cos(2 * ang) - 0.22 * notch + 0.012 * np.sin(ang * 5 + seed) + 0.006 * np.sin(ang * 11 + 2 * seed)
    a = np.clip((edge - rr) / 0.03 + 0.5, 0, 1)
    # veins radiate from the stalk point (0, -0.8)
    vx, vy = lx, ly + 0.78
    va = np.arctan2(vx, vy)
    vr = np.sqrt(vx * vx + vy * vy)
    mid = np.exp(-(vx / 0.035) ** 2) * (vy > -0.05)
    k = 7
    side = np.abs(np.sin(va * k / 2.0 * 1.0))
    veins = np.exp(-(side * vr / 0.045) ** 2) * (np.abs(va) < 1.9) * smoothstep(0.0, 0.25, vr)
    vein = np.clip(mid + 0.8 * veins, 0, 1)
    n = fbm(lx * 3 + seed, ly * 3, 3, seed)
    col = mixc(pal["a"], pal["b"], np.clip(0.2 + 0.9 * n + 0.15 * ly, 0, 1))
    col = mixc(col, pal["vein"], 0.75 * vein)
    col = mixc(col, pal["rim"], smoothstep(0.82, 1.0, rr / np.maximum(edge, 1e-3)) * pal.get("rimamt", 0.3))
    spot = smoothstep(0.72, 0.8, vnoise(lx * 7 + seed, ly * 7, seed + 2)) * pal.get("spot", 0.2)
    col = mixc(col, (0.36, 0.22, 0.12), spot)
    hgt = 0.004 * (1 - rr * rr) + 0.003 * vein
    return a, col, hgt


GRAPE_GREEN = dict(a=(0.13, 0.26, 0.11), b=(0.26, 0.41, 0.19), vein=(0.66, 0.42, 0.30), rim=(0.46, 0.44, 0.20))
GRAPE_YOUNG = dict(a=(0.30, 0.40, 0.12), b=(0.46, 0.50, 0.16), vein=(0.72, 0.44, 0.30), rim=(0.62, 0.36, 0.16), rimamt=0.5)
GRAPE_RED = dict(a=(0.42, 0.13, 0.08), b=(0.62, 0.27, 0.11), vein=(0.78, 0.58, 0.30), rim=(0.36, 0.14, 0.08), spot=0.4)
GRAPE_YELLOW = dict(a=(0.58, 0.46, 0.12), b=(0.72, 0.56, 0.16), vein=(0.80, 0.40, 0.22), rim=(0.60, 0.26, 0.10), spot=0.4,
                    rimamt=0.6)


def paint_grape_cluster(seed, n_leaves, red_frac, size_m=0.62):
    def paint(U, V, R):
        X, Y = U * size_m, V * size_m
        r = rng(seed)
        alpha = np.zeros_like(U)
        col = np.zeros(U.shape + (3,), dtype=F)
        hgt = np.zeros_like(U)
        # twig from the bottom center, zigzag upward
        pts = [(size_m * 0.5, 0.0)]
        for i in range(5):
            pts.append((size_m * (0.5 + (r.rand() - 0.5) * 0.34), size_m * (0.16 + 0.17 * i)))
        for (ax, ay), (bx, by) in zip(pts[:-1], pts[1:]):
            dx, dy = bx - ax, by - ay
            t = np.clip(((X - ax) * dx + (Y - ay) * dy) / (dx * dx + dy * dy), 0, 1)
            d = np.hypot(X - ax - t * dx, Y - ay - t * dy)
            a = np.clip((0.008 - d) / 0.003 + 0.5, 0, 1)
            m = a > alpha
            alpha = np.where(m, a, alpha)
            col = np.where(m[..., None], np.asarray((0.42, 0.34, 0.24), dtype=F), col)
        # leaves, larger ones later so they sit on top
        leaves = []
        for i in range(n_leaves):
            k = r.randint(1, len(pts))
            px, py = pts[k]
            ang = r.rand() * 2 * math.pi
            rad = 0.075 + 0.035 * r.rand()
            off = rad * (0.9 + 0.5 * r.rand())
            cx = np.clip(px + math.cos(ang) * off, rad * 0.9, size_m - rad * 0.9)
            cy = np.clip(py + math.sin(ang) * off, rad * 0.9, size_m - rad * 0.9)
            leaves.append((cx, cy, rad, ang - math.pi / 2, 0.6 + 0.4 * r.rand(), r.rand(), r.randint(1000)))
        for (cx, cy, rad, rot, sq, pick, ls) in leaves:
            if pick < red_frac * 0.6:
                pal = GRAPE_RED
            elif pick < red_frac:
                pal = GRAPE_YELLOW
            elif pick < red_frac + 0.18:
                pal = GRAPE_YOUNG
            else:
                pal = GRAPE_GREEN
            a, c, hh = _grape_leaf(X, Y, cx, cy, rad, rot, sq, pal, ls)
            sh = 0.75 + 0.3 * (ls % 97) / 97.0
            # soft contact shadow on what is below
            shadow = np.clip(1.0 - 0.35 * np.clip((np.hypot(X - cx, Y - cy + 0.01) < rad * 1.12), 0, 1), 0, 1)
            col = col * np.where(a > 0.5, 1.0, shadow)[..., None]
            m = a > 0.5
            col = np.where(m[..., None], c * sh, col)
            hgt = np.where(m, hh + 0.002, hgt)
            alpha = np.maximum(alpha, a)
        return dict(color=col, alpha=alpha, height=hgt, rough=0.5 + 0.2 * fbm(U * 20, V * 20, 2, seed), ao=1.0)

    return paint


def paint_grape_dense(seed, size_m=0.9):
    """Opaque wall of overlapping leaves in shade, for the inner shell of the shrub."""
    def paint(U, V, R):
        X, Y = U * size_m, V * size_m
        r = rng(seed)
        col = np.zeros(U.shape + (3,), dtype=F) + np.asarray((0.035, 0.06, 0.03), dtype=F)
        hgt = np.zeros_like(U)
        for i in range(70):
            cx, cy = r.rand() * size_m, r.rand() * size_m
            rad = 0.07 + 0.04 * r.rand()
            pal = GRAPE_GREEN if r.rand() > 0.06 else GRAPE_YELLOW
            sh = 0.30 + 0.5 * (i / 70.0) ** 1.5
            for ox in (-size_m, 0, size_m):
                for oy in (-size_m, 0, size_m):
                    if not (-rad < cx + ox < size_m + rad and -rad < cy + oy < size_m + rad):
                        continue
                    a, c, hh = _grape_leaf(X, Y, cx + ox, cy + oy, rad, r.rand() * 6.28, 0.55 + 0.45 * r.rand(), pal, i)
                    m = a > 0.5
                    col = np.where(m[..., None], c * sh, col)
                    hgt = np.where(m, hh + 0.002 * i / 70.0, hgt)
        return dict(color=col, alpha=1.0, height=hgt, rough=0.6, ao=0.7)

    return paint


def paint_grape_single(pal, seed):
    def paint(U, V, R):
        a, c, hh = _grape_leaf(U, V, 0.5, 0.5, 0.44, 0.0, 1.0, pal, seed)
        stalk = np.clip((0.03 - np.abs(U - 0.5)) / 0.02, 0, 1) * (V < 0.12)
        c = mixc(c, (0.5, 0.36, 0.22), stalk * (a < 0.5))
        return dict(color=c, alpha=np.maximum(a, stalk), height=hh * 4, rough=0.55, ao=1.0)

    return paint


# --------------------------------------------------------------------------- grass

def paint_grass(seed, n_blades, seeds=0, w_m=0.26, h_m=0.56):
    """Tuft of dune grass blades; with seeds > 0 a few sea oat stalks with drooping straw panicles."""
    def paint(U, V, R):
        X, Y = U * w_m, V * h_m
        r = rng(seed)
        alpha = np.zeros_like(U)
        col = np.zeros(U.shape + (3,), dtype=F)
        hgt = np.zeros_like(U)
        blades = []
        for i in range(n_blades):
            x0 = w_m * (0.5 + (r.rand() - 0.5) * 0.20)
            lean = (r.rand() - 0.5) * 0.34
            L = h_m * (0.45 + 0.5 * r.rand())
            curl = (r.rand() - 0.5) * 0.26
            wd = 0.0020 + 0.0018 * r.rand()
            blades.append((x0, lean, L, curl, wd, r.rand(), False))
        for i in range(seeds):
            x0 = w_m * (0.5 + (r.rand() - 0.5) * 0.10)
            blades.append((x0, (r.rand() - 0.5) * 0.10, h_m * (0.80 + 0.1 * r.rand()), (r.rand() - 0.5) * 0.10, 0.0013, 0.9, True))
        for (x0, lean, L, curl, wd, tone, stalk) in blades:
            t = np.clip(Y / L, 0, 1)
            cx = x0 + lean * t * L / h_m * 0.6 + curl * t * t * 0.5
            cx = np.clip(cx, 0.012, w_m - 0.012)
            w = wd * np.clip(1 - t ** 3, 0, 1) ** 0.7 * (0.6 + 0.4 * np.minimum(t / 0.2, 1)) + 0.0005
            a = np.clip((w - np.abs(X - cx)) / 0.0011 + 0.5, 0, 1) * (Y < L)
            g = mixc((0.40, 0.47, 0.22), (0.62, 0.64, 0.34), tone)
            g = mixc(g, (0.80, 0.73, 0.48), smoothstep(0.45, 1.0, t) * (0.35 + 0.6 * tone))
            if tone > 0.7 or stalk:
                g = mixc(g, (0.78, 0.70, 0.46), 0.85)
            g = g * (0.72 + 0.28 * np.minimum(t / 0.3, 1))[..., None]
            m = a > alpha
            alpha = np.where(m, a, alpha)
            col = np.where(m[..., None], g, col)
            hgt = np.where(m, 0.001 * (1 - np.abs(X - cx) / np.maximum(w, 1e-5)), hgt)
            if stalk:
                # sea oat panicle: the top arches over and carries flat straw spikelets
                sgn = 1.0 if curl >= 0 else -1.0
                for k in range(15):
                    f = k / 14.0
                    px_ = x0 + lean * 0.6 * L / h_m + curl * 0.5 + sgn * (0.012 + 0.045 * f ** 1.4)
                    py_ = L * (0.98 - 0.02 * f) - 0.075 * f ** 1.7 + 0.004 * math.sin(k * 2.4)
                    px_ = min(max(px_ + 0.006 * math.sin(k * 1.7), 0.014), w_m - 0.014)
                    dx, dy = (X - px_) / 0.0058, (Y - py_) / 0.0095
                    aa = np.clip((1 - (dx * dx + dy * dy)) / 0.3 + 0.5, 0, 1)
                    m = aa > alpha
                    alpha = np.where(m, aa, alpha)
                    sc = mixc((0.84, 0.74, 0.48), (0.66, 0.54, 0.32), 0.5 + 0.5 * np.sin(dy * 8))
                    col = np.where(m[..., None], sc, col)
                # thin arching rachis joining the spikelets
                for k in range(14):
                    f0, f1 = k / 14.0, (k + 1) / 14.0
                    ax_ = x0 + lean * 0.6 * L / h_m + curl * 0.5 + sgn * (0.045 * f0 ** 1.4)
                    bx_ = x0 + lean * 0.6 * L / h_m + curl * 0.5 + sgn * (0.045 * f1 ** 1.4)
                    ay_, by_ = L * 0.99 - 0.075 * f0 ** 1.7, L * 0.99 - 0.075 * f1 ** 1.7
                    ddx, ddy = bx_ - ax_, by_ - ay_
                    tt = np.clip(((X - ax_) * ddx + (Y - ay_) * ddy) / (ddx * ddx + ddy * ddy + 1e-9), 0, 1)
                    d = np.hypot(X - ax_ - tt * ddx, Y - ay_ - tt * ddy)
                    aa = np.clip((0.0011 - d) / 0.0009 + 0.5, 0, 1)
                    m = aa > alpha
                    alpha = np.where(m, aa, alpha)
                    col = np.where(m[..., None], np.asarray((0.74, 0.66, 0.42), dtype=F), col)
        return dict(color=col, alpha=alpha, height=hgt, rough=0.7, ao=0.6 + 0.4 * smoothstep(0.0, 0.4, V))

    return paint


def paint_inflorescence(U, V, R):
    """Arching flower and fruit stalk of the cabbage palm: a main stem with fine side branches."""
    w_m, h_m = R.size_m
    X, Y = U * w_m, V * h_m
    r = rng(81)
    alpha = np.zeros_like(U)
    col = np.zeros(U.shape + (3,), dtype=F)

    def seg(ax, ay, bx, by, wd, c):
        nonlocal alpha, col
        dx, dy = bx - ax, by - ay
        t = np.clip(((X - ax) * dx + (Y - ay) * dy) / (dx * dx + dy * dy), 0, 1)
        d = np.hypot(X - ax - t * dx, Y - ay - t * dy)
        a = np.clip((wd - d) / 0.003 + 0.5, 0, 1)
        m = a > alpha
        alpha = np.where(m, a, alpha)
        col = np.where(m[..., None], np.asarray(c, dtype=F), col)

    stem = (0.52, 0.50, 0.26)
    twig = (0.62, 0.56, 0.34)
    seg(w_m * 0.5, 0, w_m * 0.5, h_m * 0.98, 0.012, stem)
    for i in range(13):
        y0 = h_m * (0.30 + 0.05 * i)
        for sgn in (-1, 1):
            L = w_m * (0.44 - 0.022 * i) * (0.8 + 0.3 * r.rand())
            x1 = w_m * 0.5 + sgn * L
            y1 = y0 + L * (0.5 + 0.3 * r.rand())
            seg(w_m * 0.5, y0, x1, y1, 0.006, twig)
            for k in range(5):
                f = (k + 1) / 6.0
                bx, by = w_m * 0.5 + sgn * L * f, y0 + (y1 - y0) * f
                seg(bx, by, bx + sgn * 0.03 * (r.rand() + 0.3), by + 0.07 * (r.rand() + 0.4), 0.0045, twig)
    fruit = smoothstep(0.72, 0.8, vnoise(U * 70, V * 100, 82)) * (alpha > 0.3) * (V > 0.4)
    col = mixc(col, (0.08, 0.07, 0.06), fruit)
    return dict(color=col, alpha=alpha, rough=0.7)


def define(atlas):
    A = atlas.add
    A("sabal_fan", 640, 640, paint_fan("sabal", PAL_SABAL, 101), size_m=(1.5, 1.5), ss=2)
    A("sabal_fan_old", 448, 448, paint_fan("sabal", PAL_SABAL_OLD, 202, ragged=0.35), size_m=(1.5, 1.5), ss=2)
    A("sabal_dead", 224, 512, paint_fan("dead", PAL_DEAD, 303, ragged=0.5, costa=False), size_m=(0.6, 1.4), ss=2)
    A("palmetto_fan", 448, 448, paint_fan("palmetto", PAL_PALMETTO, 404, costa=False), size_m=(0.8, 0.8), ss=2)
    A("coco_frond", 1024, 272, paint_coco(PAL_COCO, 505), size_m=(4.2, 0.95), ss=2)
    A("coco_frond_old", 1024, 224, paint_coco(PAL_COCO_OLD, 606, missing=0.3), size_m=(4.2, 0.95), ss=2)
    A("sabal_trunk", 256, 1024, paint_sabal_trunk, size_m=(1.1, 5.0), wrap_u=True)
    A("coco_trunk", 192, 1024, paint_coco_trunk, size_m=(0.8, 7.0), wrap_u=True)
    A("grape_cluster_a", 384, 384, paint_grape_cluster(701, 9, 0.10), size_m=(0.62, 0.62), ss=2)
    A("grape_cluster_b", 384, 384, paint_grape_cluster(702, 8, 0.22), size_m=(0.62, 0.62), ss=2)
    A("grape_dense", 320, 320, paint_grape_dense(705), size_m=(0.9, 0.9), wrap_u=True, wrap_v=True)
    A("grape_cluster_c", 384, 384, paint_grape_cluster(703, 10, 0.04), size_m=(0.62, 0.62), ss=2)
    A("grape_leaf_green", 160, 160, paint_grape_single(GRAPE_GREEN, 711), size_m=(0.2, 0.2), ss=2)
    A("grape_leaf_red", 160, 160, paint_grape_single(GRAPE_RED, 712), size_m=(0.2, 0.2), ss=2)
    A("grape_bark", 96, 512, paint_grape_bark, size_m=(0.3, 2.0), wrap_u=True)
    A("grass_a", 192, 448, paint_grass(801, 20), size_m=(0.26, 0.56), ss=3)
    A("grass_b", 192, 448, paint_grass(802, 12, seeds=3), size_m=(0.26, 0.56), ss=3)
    A("boot", 128, 192, paint_boot, size_m=(0.12, 0.35))
    A("petiole", 48, 512, paint_petiole, size_m=(0.06, 1.2))
    A("inflorescence", 256, 448, paint_inflorescence, size_m=(0.9, 1.7), ss=2)
    A("coconut", 128, 128, paint_coconut, size_m=(0.25, 0.25))
