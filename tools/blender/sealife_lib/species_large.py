"""Group B: larger fish, rays and the green moray (1.2k to 3k triangles each). One shared 2048 atlas."""
import math
import numpy as np
from . import core
from .core import Animal, Body, pchip
from .paint import hexc, sstep, mix, ramp, fbm, cells, seg_dist, path_dist, fin_paint, eye_paint, PI
from .parts import dfin, afin, cfin, fan, pec, skin, bars, sharkfin, on_back, ray_thick, cleft, side_teeth, fish_head_disp

BLACK = hexc('#131517')


def _fins(an, b, paints, dorsals=(), anals=(), tail=None, pect=None, pelv=None, rows=2):
    an.fine = 3
    for k, pts in enumerate(dorsals):
        A, B = dfin(b, pts)
        nm = 'dorsal' if k == 0 else 'dorsal%d' % (k + 1)
        an.median(nm, A, B, paints.get(nm, paints['dorsal']), rows=rows, weight=1.4)
    for k, pts in enumerate(anals):
        A, B = afin(b, pts)
        an.median('anal', A, B, paints['anal'], rows=rows, weight=1.0)
    if tail:
        A, B = cfin(b, tail)
        an.median('caudal', A, B, paints['caudal'], rows=rows + 1, g_tip=0.0, weight=1.4)
    if pect:
        root, (A, B), sweep, droop = pect
        an.paired('pectoral', root, A, B, paints['pectoral'], sweep=sweep, droop=droop, hint='y', rows=rows, weight=0.9)
    if pelv:
        root, (A, B), sweep, droop = pelv
        an.paired('pelvic', root, A, B, paints['pelvic'], sweep=sweep, droop=droop, hint='x', rows=rows, weight=0.7)


# ------------------------------------------------------------------------------------------- great barracuda
def barracuda(S, cell):
    an = Animal('fish_barracuda', 1.2, cell, S, main_frac=0.62)
    b = Body(top=[(0, -0.002), (0.025, 0.011), (0.08, 0.027), (0.16, 0.045), (0.26, 0.058), (0.40, 0.064), (0.55, 0.062), (0.68, 0.052), (0.78, 0.035), (0.84, 0.026), (0.87, 0.025)],
             bot=[(0, -0.005), (0.025, -0.016), (0.08, -0.028), (0.16, -0.043), (0.26, -0.056), (0.40, -0.062), (0.55, -0.060), (0.68, -0.048), (0.78, -0.031), (0.84, -0.023), (0.87, -0.022)],
             wid=[(0, 0.004), (0.03, 0.011), (0.10, 0.025), (0.22, 0.040), (0.40, 0.047), (0.60, 0.042), (0.76, 0.025), (0.87, 0.011)],
             shear=[(0, 0.024), (0.08, 0.009), (0.2, 0)])

    jaw = [(0.0, 0.001), (0.052, -0.006), (0.112, -0.014)]
    b.disp = fish_head_disp(jaw, eye=(0.115, 0.015, 0.0125), gill_x=(0.265, -0.002, 0.048), depth=0.0048, width=0.0026, lip=0.0013)

    def paint(c):
        col = ramp(c.V, [(0, hexc('#2a3836')), (0.18, hexc('#4f605d')), (0.34, hexc('#cfd6da')), (0.68, hexc('#eaeeef')), (1.0, hexc('#f5f7f7'))])
        ph = (c.X + 0.42 * c.Y) / 0.036
        chev = sstep(0.52, 0.90, 0.5 + 0.5 * np.cos(2 * PI * ph)) * sstep(0.54, 0.26, c.V) * sstep(0.25, 0.31, c.X) * sstep(0.84, 0.72, c.X)
        col = mix(col, hexc('#23302f'), 0.62 * chev)
        d, rid = cells(c.X / 0.046, c.S / 0.046, seed=12, jitter=1.0)
        blot = sstep(0.25, 0.13, d) * (rid > 0.60) * sstep(0.42, 0.52, c.X) * sstep(0.46, 0.56, c.V) * sstep(0.88, 0.76, c.V)
        col = mix(col, BLACK, 0.92 * blot)
        dj, _ = path_dist(c.X, c.Y, jaw)
        col = mix(col, hexc('#1e1616'), 0.88 * sstep(0.0032, 0.0014, dj))
        col = col * (1 + 0.12 * (fbm(c.X * 30, c.S * 60, 4, seed=5) - 0.5) * 2)[..., None]
        return skin(c, col, pitch=0.0068, scale_h=0.42, rim_dark=0.07, head=0.26, gill=(0.265, -0.002, 0.052, 0.050),
                    mouth=(0.112, -0.014, 0.001), eye=(0.115, 0.015, 0.012), rough=0.23, metal=0.78, cheek_metal=0.84)

    b.warp = 0.72
    an.body(b, paint, rings=56, around=24, pw=1.45)
    fd = fin_paint(hexc('#36403e'), hexc('#545e5b'), tip=hexc('#e2e5e2'), tipw=0.20, nrays=11, rough=0.34)
    fp = dict(dorsal=fin_paint(hexc('#3a4442'), hexc('#646e6b'), nrays=8, rough=0.34), dorsal2=fd, anal=fd,
              caudal=fin_paint(hexc('#2f3837'), hexc('#495352'), tip=hexc('#cfd4d2'), tipw=0.12, nrays=20, rough=0.34),
              pectoral=fin_paint(hexc('#7e8987'), hexc('#b6bfbd'), rays=0.16, nrays=13),
              pelvic=fin_paint(hexc('#a6aeac'), hexc('#d9dedc'), nrays=9))
    _fins(an, b, fp,
          dorsals=[[(0.395, 0.40, 0.006), (0.412, 0.435, 0.060), (0.44, 0.468, 0.036), (0.47, 0.485, 0.006)],
                   [(0.665, 0.67, 0.006), (0.68, 0.708, 0.064), (0.71, 0.745, 0.035), (0.748, 0.768, 0.008)]],
          anals=[[(0.682, 0.688, 0.006), (0.698, 0.728, 0.060), (0.73, 0.765, 0.030), (0.76, 0.78, 0.008)]],
          tail=[(1.0, 0.118), (0.972, 0.082), (0.946, 0.042), (0.928, 0.0), (0.946, -0.042), (0.972, -0.082), (1.0, -0.118)],
          pect=((0.285, -0.024), pec(0.102, 0.042, 0.022, n=4), 76, 30),
          pelv=((0.40, -0.056), fan(0.072, 0.036, 0.02, n=3), 72, 55))
    an.teeth(side_teeth(b, jaw, 0.008, 0.102, 13, 0.0098), lambda c: dict(col=np.broadcast_to(hexc('#f6f3e8'), (c.h, c.w, 3)), h=None, rough=0.18, metal=0.0), weight=0.2)
    an.eye((0.115, 0.015), 0.0125, eye_paint(hexc('#6a6442'), pupil=0.64, ring=hexc('#e2d48e'), dark_top=0.35), k=16)
    return an


# ------------------------------------------------------------------------------------------- tarpon
def tarpon(S, cell):
    an = Animal('fish_tarpon', 1.8, cell, S)
    b = Body(top=[(0, -0.006), (0.024, 0.008), (0.068, 0.036), (0.13, 0.058), (0.23, 0.076), (0.37, 0.086), (0.51, 0.080), (0.63, 0.060), (0.72, 0.038), (0.78, 0.028), (0.81, 0.027)],
             bot=[(0, -0.012), (0.024, -0.035), (0.068, -0.067), (0.13, -0.092), (0.23, -0.113), (0.36, -0.124), (0.50, -0.113), (0.62, -0.082), (0.72, -0.042), (0.78, -0.028), (0.81, -0.027)],
             wid=[(0, 0.010), (0.03, 0.025), (0.10, 0.044), (0.25, 0.055), (0.45, 0.051), (0.65, 0.029), (0.81, 0.012)],
             shear=[(0, 0.026), (0.075, 0.012), (0.18, 0)])
    jaw = [(0.014, -0.004), (0.046, -0.025), (0.088, -0.052)]
    b.disp = fish_head_disp(jaw, eye=(0.076, 0.006, 0.019), gill_x=(0.212, -0.030, 0.082), depth=0.0046, width=0.0032, lip=0.0015)

    def paint(c):
        col = ramp(c.V, [(0, hexc('#263a44')), (0.15, hexc('#4b6772')), (0.27, hexc('#cdd7dc')), (0.62, hexc('#e7edf0')), (1.0, hexc('#f4f6f7'))])
        # subtle bluish-emerald dorsal iridescence along upper scale shoulder
        irid = np.exp(-((c.V - 0.21) / 0.07) ** 2) * sstep(0.18, 0.28, c.X)
        col = mix(col, hexc('#96bec6'), 0.24 * irid)
        return skin(c, col, pitch=0.033, scale_h=1.05, rim_dark=0.15, var=0.09, head=0.20, gill=(0.212, -0.030, 0.076, 0.086),
                    mouth=(0.088, -0.052, -0.004), eye=(0.076, 0.006, 0.019), rough=0.20, metal=0.84, cheek_metal=0.84, nstr=4.0,
                    lips=hexc('#b8c2c6'))

    b.warp = 0.72
    an.body(b, paint, rings=56, around=24, pw=1.45)
    fd = fin_paint(hexc('#3d4e55'), hexc('#74848a'), nrays=13, rays=0.24, rough=0.30, base_col=hexc('#546870'), basew=0.22)
    fp = dict(dorsal=fd, anal=fin_paint(hexc('#79888e'), hexc('#b2bec2'), nrays=18, rays=0.22, rough=0.30),
              caudal=fin_paint(hexc('#3f5057'), hexc('#718288'), tip=hexc('#2e3b42'), tipw=0.15, nrays=24, rays=0.24, rough=0.30, base_col=hexc('#9aa8ae'), basew=0.22),
              pectoral=fin_paint(hexc('#8c989c'), hexc('#c2ccd0'), rays=0.18, nrays=14),
              pelvic=fin_paint(hexc('#acb7ba'), hexc('#dae0e2'), rays=0.18, nrays=10))
    _fins(an, b, fp,
          dorsals=[[(0.495, 0.50, 0.008), (0.512, 0.542, 0.102), (0.535, 0.566, 0.052), (0.556, 0.586, 0.028), (0.570, 0.650, 0.024), (0.578, 0.742, 0.036)]],
          anals=[[(0.618, 0.624, 0.008), (0.636, 0.668, 0.082), (0.67, 0.71, 0.036), (0.71, 0.752, 0.020), (0.745, 0.785, 0.012)]],
          tail=[(1.0, 0.155), (0.96, 0.105), (0.915, 0.050), (0.878, 0.0), (0.915, -0.050), (0.96, -0.105), (1.0, -0.155)],
          pect=((0.215, -0.082), pec(0.115, 0.046, 0.025, n=4), 76, 52),
          pelv=((0.46, -0.116), fan(0.082, 0.04, 0.02, n=3), 72, 60))
    an.eye((0.076, 0.006), 0.019, eye_paint(hexc('#5a5e52'), pupil=0.66, ring=hexc('#e4dec0'), dark_top=0.32), k=16)
    return an


# ------------------------------------------------------------------------------------------- common snook
def snook(S, cell):
    an = Animal('fish_snook', 0.9, cell, S)
    # Unmistakable Florida common snook (Centropomus undecimalis): rounded protruding lower mandible wrapping cleanly
    # ahead of the upper premaxilla, concave pike-like forehead dishing up to a muscular nape before the divided twin
    # dorsal fins, sleek caudal peduncle, and razor-sharp black lateral line running unbroken to the tail fork tip.
    b = Body(top=[(0, -0.005), (0.020, 0.002), (0.058, 0.013), (0.110, 0.022), (0.162, 0.039), (0.232, 0.074), (0.312, 0.096), (0.368, 0.098), (0.465, 0.089), (0.585, 0.067), (0.70, 0.041), (0.785, 0.031), (0.835, 0.029)],
             bot=[(0, -0.010), (0.022, -0.022), (0.066, -0.038), (0.136, -0.057), (0.245, -0.076), (0.38, -0.083), (0.52, -0.072), (0.65, -0.048), (0.755, -0.032), (0.835, -0.028)],
             wid=[(0, 0.009), (0.026, 0.020), (0.095, 0.035), (0.24, 0.049), (0.44, 0.046), (0.65, 0.027), (0.835, 0.013)],
             ymid=[(0, 0.44), (0.12, 0.48), (0.35, 0.46), (0.835, 0.50)],
             shear=[(0, 0.017), (0.065, 0.008), (0.155, 0)])
    jaw = [(0.016, -0.004), (0.064, -0.015), (0.126, -0.027)]
    b.disp = fish_head_disp(jaw, eye=(0.094, 0.005, 0.0134), gill_x=(0.246, -0.006, 0.064), depth=0.0042, width=0.0029, lip=0.0014, brow=0.0022, socket=0.0022)
    ll = pchip([(0.236, 0.024), (0.38, 0.017), (0.56, 0.008), (0.72, 0.002), (0.835, 0.0005)])

    def paint(c):
        # olive-tan / golden-olive dorsal scales grading smoothly into wet mirror-silver flanks and white belly
        col = ramp(c.V, [(0, hexc('#464e2e')), (0.16, hexc('#72794b')), (0.29, hexc('#adb498')), (0.41, hexc('#d6ddd9')), (0.68, hexc('#ebefed')), (1.0, hexc('#f6f7f4'))])
        # warm golden-champagne sheen below the olive dorsal transition and across the lower peduncle toward the tail
        gold_sh = np.exp(-((c.V - 0.30) / 0.10) ** 2) * sstep(0.08, 0.24, c.X)
        col = mix(col, hexc('#d8cfa0'), 0.25 * gold_sh)
        ped_tint = sstep(0.76, 0.835, c.X)
        col = mix(col, hexc('#b7ae74'), 0.34 * ped_tint)
        # dark olive-bronze snout crown fading down into bright silver maxilla and operculum
        head_top = sstep(0.26, 0.04, c.X) * sstep(0.38, 0.05, c.V)
        col = mix(col, hexc('#4d5234'), 0.48 * head_top)
        # razor-sharp continuous jet-black lateral line from upper gill operculum straight across peduncle
        ly = ll(c.X)
        d = np.abs(c.Y - ly)
        on_ll = sstep(0.228, 0.244, c.X)
        ll_mask = sstep(0.0048, 0.0020, d) * on_ll
        ll_hi = sstep(0.0065, 0.0030, np.abs(c.Y - (ly - 0.0040))) * on_ll * (1.0 - ll_mask)
        col = col + 0.09 * ll_hi[..., None]
        col = mix(col, hexc('#090c0e'), 0.98 * ll_mask)
        dj, _ = path_dist(c.X, c.Y, jaw)
        col = mix(col, hexc('#20221a'), 0.76 * sstep(0.0030, 0.0012, dj) * sstep(0.010, 0.022, c.X))
        return skin(c, col, pitch=0.0115, scale_h=0.68, rim_dark=0.11, var=0.06, head=0.245,
                    gill=(0.248, -0.008, 0.062, 0.066), mouth=(0.126, -0.027, -0.004),
                    eye=(0.094, 0.005, 0.0134), rough=0.22, metal=0.74, cheek_metal=0.82,
                    lips=hexc('#c8c6ae'), extra_h=-0.38 * ll_mask, nstr=2.8)

    b.warp = 0.72
    an.body(b, paint, rings=60, around=24, x1=0.007, pw=1.40)

    def d1fn(c, out):
        # crisp pale-silver spiny shafts with translucent smoky olive-amber inter-spine webbing
        sp_lead = sstep(0.11, 0.02, c.Sg) * sstep(0.95, 0.12, c.Tg)
        out['col'] = mix(out['col'], hexc('#e6e8dc'), 0.55 * sp_lead)
        out['col'] = mix(out['col'], hexc('#3b3d2b'), 0.36 * sstep(0.72, 1.0, c.Tg))

    def afn(c, out):
        # prominent stout silver-white anterior anal spine highlight along leading edge
        sp_hi = sstep(0.15, 0.03, c.Sg) * sstep(0.95, 0.12, c.Tg)
        out['col'] = mix(out['col'], hexc('#f0f2e8'), 0.76 * sp_hi)

    def tfn(c, out):
        # warm yellowish-amber lobes shading to dusky olive-charcoal tips, with unbroken black lateral line to fork margin
        out['col'] = mix(out['col'], hexc('#2f3226'), 0.48 * sstep(0.68, 1.0, c.Tg))
        ll_tail = sstep(0.0068, 0.0024, np.abs(c.Y - 0.0005)) * sstep(1.02, 0.78, c.Tg)
        out['col'] = mix(out['col'], hexc('#090c0e'), 0.96 * ll_tail)

    fy = fin_paint(hexc('#cdb84c'), hexc('#e6da88'), nrays=11, rays=0.24, rough=0.28)
    fp = dict(dorsal=fin_paint(hexc('#807d4c'), hexc('#b8b070'), nrays=8, rays=0.30, rough=0.30, fn=d1fn, base_col=hexc('#6a7048'), basew=0.18),
              dorsal2=fin_paint(hexc('#9a924a'), hexc('#ccc276'), tip=hexc('#4c4c36'), tipw=0.18, nrays=11, rays=0.26, rough=0.29, base_col=hexc('#74784c'), basew=0.18),
              anal=fin_paint(hexc('#ccb64c'), hexc('#e4d682'), nrays=9, rays=0.25, rough=0.28, fn=afn),
              caudal=fin_paint(hexc('#b8a448'), hexc('#948942'), nrays=20, rays=0.26, rough=0.28, fn=tfn, base_col=hexc('#b6b288'), basew=0.26),
              pectoral=fin_paint(hexc('#d2c26e'), hexc('#ece4aa'), rays=0.22, nrays=14, rough=0.26),
              pelvic=fy)
    _fins(an, b, fp,
          dorsals=[[(0.334, 0.337, 0.008), (0.350, 0.372, 0.095), (0.378, 0.402, 0.085), (0.410, 0.436, 0.056), (0.445, 0.466, 0.025), (0.470, 0.479, 0.005)],
                   [(0.516, 0.520, 0.008), (0.532, 0.554, 0.082), (0.568, 0.596, 0.053), (0.612, 0.640, 0.026), (0.644, 0.658, 0.006)]],
          anals=[[(0.592, 0.596, 0.008), (0.606, 0.630, 0.078), (0.638, 0.668, 0.041), (0.668, 0.696, 0.008)]],
          tail=[(0.988, 0.125), (1.0, 0.105), (0.962, 0.068), (0.922, 0.030), (0.900, 0.0), (0.922, -0.030), (0.962, -0.068), (1.0, -0.105), (0.988, -0.125)],
          pect=((0.262, -0.032), pec(0.114, 0.050, 0.025, n=4), 72, 28),
          pelv=((0.295, -0.078), fan(0.102, 0.045, 0.020, n=3), 72, 54))
    an.eye((0.094, 0.005), 0.0134, eye_paint(hexc('#594c28'), pupil=0.66, ring=hexc('#ebc85c'), dark_top=0.36), k=16)
    return an


# ------------------------------------------------------------------------------------------- goliath grouper
def goliath_grouper(S, cell):
    an = Animal('fish_goliath_grouper', 2.0, cell, S)
    b = Body(top=[(0, -0.004), (0.018, 0.030), (0.055, 0.066), (0.12, 0.106), (0.22, 0.136), (0.36, 0.150), (0.50, 0.140), (0.64, 0.115), (0.74, 0.085), (0.82, 0.066), (0.85, 0.064)],
             bot=[(0, -0.008), (0.018, -0.042), (0.055, -0.082), (0.12, -0.116), (0.22, -0.140), (0.36, -0.155), (0.50, -0.145), (0.64, -0.115), (0.74, -0.080), (0.82, -0.062), (0.85, -0.060)],
             wid=[(0, 0.010), (0.018, 0.046), (0.055, 0.086), (0.12, 0.118), (0.22, 0.130), (0.36, 0.125), (0.52, 0.100), (0.68, 0.060), (0.80, 0.034), (0.85, 0.028)],
             etop=[(0, 2.6), (0.3, 2.3), (0.6, 2.0)], ebot=2.2, shear=[(0, 0.024), (0.06, 0.01), (0.15, 0)])
    jaw = [(0.0, -0.006), (0.07, -0.032), (0.142, -0.060)]
    b.disp = fish_head_disp(jaw, eye=(0.085, 0.052, 0.0095), gill_x=(0.31, -0.02, 0.115), depth=0.0055, width=0.0038, lip=0.0020)

    def mottle(X, Yc, seed=0):
        m = fbm(X * 9, Yc * 9, 4, seed=21 + seed)
        m2 = fbm(X * 30, Yc * 30, 3, seed=5 + seed)
        return sstep(0.42, 0.62, m) * 0.7 + (m2 - 0.5) * 0.5

    def paint(c):
        base, dark, pale = hexc('#8d7b50'), hexc('#463b25'), hexc('#bdb086')
        col = ramp(c.V, [(0, base * 0.82), (0.5, base), (0.85, pale), (1.0, hexc('#cdc19e'))])
        col = mix(col, dark, np.clip(mottle(c.X, c.S), 0, 1) * 0.76)
        ob = bars(c.X - 0.48 * c.Y, [0.38, 0.50, 0.62, 0.74], 0.056, soft=0.028)
        col = mix(col, dark, 0.38 * ob * sstep(0.85, 0.48, c.V))
        d, rid = cells(c.X / 0.021, c.S / 0.021, seed=3)
        col = mix(col, BLACK, 0.88 * sstep(0.22, 0.12, d) * (rid > 0.44) * sstep(0.44, 0.25, c.X + 0.2 * c.V))
        d, rid = cells(c.X / 0.029, c.S / 0.029, seed=9)
        col = mix(col, BLACK, 0.65 * sstep(0.16, 0.08, d) * (rid > 0.58))
        return skin(c, col, pitch=0.009, scale_h=0.35, rim_dark=0.07, head=0.30, gill=(0.31, -0.02, 0.09, 0.12),
                    mouth=(0.142, -0.060, -0.006), eye=(0.085, 0.052, 0.0095), rough=0.52, metal=0.04, lips=hexc('#ad9c70'), noise=0.07)

    b.warp = 0.8
    an.body(b, paint, rings=52, around=28, mirror=False)

    def spotfn(c, out):
        d, rid = cells(c.Sg * 9, c.Tg * 3.5, seed=14)
        out['col'] = mix(out['col'], BLACK, 0.78 * sstep(0.21, 0.10, d) * (rid > 0.38))
    fb = fin_paint(hexc('#6f6040'), hexc('#8d7d56'), nrays=16, fn=spotfn, rough=0.52)
    fp = dict(dorsal=fb, anal=fb, caudal=fin_paint(hexc('#6a5b3c'), hexc('#8a7a54'), nrays=22, fn=spotfn, rough=0.52), pectoral=fb, pelvic=fb)
    _fins(an, b, fp,
          dorsals=[[(0.29, 0.295, 0.006), (0.32, 0.335, 0.032), (0.40, 0.42, 0.036), (0.48, 0.50, 0.036), (0.54, 0.56, 0.058), (0.62, 0.66, 0.068), (0.69, 0.745, 0.055), (0.735, 0.765, 0.015)]],
          anals=[[(0.60, 0.605, 0.008), (0.62, 0.645, 0.055), (0.67, 0.71, 0.065), (0.71, 0.75, 0.04), (0.73, 0.755, 0.012)]],
          tail=[(0.945, 0.10), (0.975, 0.075), (0.993, 0.04), (1.0, 0.0), (0.993, -0.04), (0.975, -0.075), (0.945, -0.10)],
          pect=((0.30, -0.06), fan(0.15, 0.13, 0.07, n=5, rnd=0.85), 60, 30),
          pelv=((0.33, -0.148), fan(0.10, 0.07, 0.04, n=3), 68, 50))
    an.eye((0.085, 0.052), 0.0095, eye_paint(hexc('#5c5030'), pupil=0.64, ring=hexc('#bfa660'), dark_top=0.32), k=16)
    return an


# ------------------------------------------------------------------------------------------- mahi-mahi (bull)
def mahi(S, cell):
    an = Animal('fish_mahi', 1.2, cell, S)
    b = Body(top=[(0, 0.0), (0.008, 0.052), (0.022, 0.098), (0.048, 0.128), (0.09, 0.142), (0.16, 0.142), (0.30, 0.122), (0.45, 0.098), (0.60, 0.070), (0.72, 0.041), (0.78, 0.025), (0.80, 0.023)],
             bot=[(0, -0.004), (0.02, -0.032), (0.06, -0.060), (0.12, -0.078), (0.20, -0.085), (0.32, -0.080), (0.46, -0.066), (0.60, -0.048), (0.72, -0.029), (0.80, -0.019)],
             wid=[(0, 0.005), (0.02, 0.021), (0.08, 0.040), (0.18, 0.048), (0.35, 0.044), (0.55, 0.032), (0.72, 0.017), (0.80, 0.009)])
    jaw = [(0.0, -0.002), (0.028, -0.012), (0.058, -0.024)]
    b.disp = fish_head_disp(jaw, eye=(0.065, 0.032, 0.014), gill_x=(0.20, -0.005, 0.082), depth=0.0040, width=0.0026, lip=0.0012)

    def paint(c):
        col = ramp(c.V, [(0, hexc('#0f5b88')), (0.12, hexc('#17949c')), (0.26, hexc('#49b858')), (0.40, hexc('#e2cc22')), (0.74, hexc('#f6dc34')), (1.0, hexc('#f7f0b4'))])
        d, rid = cells(c.X / 0.025, c.S / 0.025, seed=7, jitter=1.0)
        col = mix(col, hexc('#1458b8'), 0.88 * sstep(0.18, 0.09, d) * (rid > 0.44) * sstep(0.16, 0.28, c.V))
        d2, rid2 = cells(c.X / 0.034, c.S / 0.034, seed=19, jitter=0.9)
        col = mix(col, hexc('#1d3828'), 0.55 * sstep(0.14, 0.07, d2) * (rid2 > 0.62) * sstep(0.32, 0.48, c.V))
        return skin(c, col, pitch=0.0058, scale_h=0.30, rim_dark=0.05, head=0.20, gill=(0.20, -0.005, 0.06, 0.085),
                    mouth=(0.058, -0.024, -0.002), eye=(0.065, 0.032, 0.014), rough=0.24, metal=0.52, cheek_metal=0.60, lips=hexc('#c5bf62'))

    b.warp = 0.72
    an.body(b, paint, rings=56, around=24, pw=1.45)
    fb = fin_paint(hexc('#134c96'), hexc('#1d7ac2'), nrays=42, rough=0.32)
    fp = dict(dorsal=fb, anal=fin_paint(hexc('#d4c228'), hexc('#3694b8'), nrays=24, rough=0.32),
              caudal=fin_paint(hexc('#e4cd24'), hexc('#c9a418'), nrays=22, rough=0.30),
              pectoral=fin_paint(hexc('#489cb0'), hexc('#c0e0d4'), rays=0.16, nrays=13),
              pelvic=fin_paint(hexc('#d0be28'), hexc('#297cb8'), nrays=10))
    _fins(an, b, fp,
          dorsals=[[(0.068, 0.073, 0.022), (0.11, 0.13, 0.078), (0.18, 0.21, 0.088), (0.28, 0.31, 0.076), (0.40, 0.43, 0.064), (0.52, 0.55, 0.050), (0.64, 0.67, 0.040), (0.72, 0.755, 0.030), (0.765, 0.78, 0.006)]],
          anals=[[(0.47, 0.475, 0.008), (0.49, 0.52, 0.056), (0.54, 0.58, 0.032), (0.64, 0.68, 0.025), (0.72, 0.755, 0.022), (0.765, 0.78, 0.005)]],
          tail=[(1.0, 0.175), (0.93, 0.102), (0.875, 0.044), (0.842, 0.0), (0.875, -0.044), (0.93, -0.102), (1.0, -0.175)],
          pect=((0.21, -0.02), pec(0.16, 0.045, 0.025, n=4), 74, 25),
          pelv=((0.21, -0.082), fan(0.14, 0.04, 0.02, n=3), 76, 50))
    an.eye((0.065, 0.032), 0.014, eye_paint(hexc('#5c5828'), pupil=0.64, ring=hexc('#f0de6a'), dark_top=0.32), k=16)
    return an


# ------------------------------------------------------------------------------------------- green moray
def green_moray(S, cell):
    an = Animal('eel_green_moray', 1.6, cell, S, main_frac=0.62)
    # the fleshy dorsal and anal fins are part of the loft: the section pinches to a ridge (exponent below 2)
    b = Body(top=[(0, 0.0), (0.012, 0.010), (0.04, 0.018), (0.07, 0.026), (0.10, 0.036), (0.14, 0.046), (0.22, 0.056), (0.40, 0.058), (0.60, 0.052), (0.78, 0.042), (0.92, 0.026), (0.995, 0.004)],
             bot=[(0, 0), (0.012, -0.011), (0.04, -0.020), (0.07, -0.027), (0.10, -0.034), (0.14, -0.040), (0.22, -0.040), (0.40, -0.037), (0.50, -0.037), (0.60, -0.042), (0.78, -0.036), (0.92, -0.022), (0.995, -0.004)],
             wid=[(0, 0), (0.012, 0.010), (0.04, 0.016), (0.07, 0.022), (0.11, 0.033), (0.16, 0.037), (0.30, 0.034), (0.50, 0.027), (0.70, 0.018), (0.88, 0.009), (0.995, 0.002)],
             ymid=[(0, 0.5), (0.14, 0.48), (0.22, 0.42), (0.5, 0.40), (0.62, 0.46), (1.0, 0.5)],
             etop=[(0, 2.0), (0.11, 2.0), (0.2, 1.15), (1.0, 0.95)], ebot=[(0, 2.0), (0.46, 2.0), (0.56, 1.2), (1.0, 0.95)],
             shear=[(0, 0.006), (0.06, 0)])
    green, dark, pale = hexc('#7c8c26'), hexc('#4f5a1e'), hexc('#a8ad48')

    def paint(c):
        col = ramp(c.V, [(0, green * 0.86), (0.5, green), (1.0, pale)])
        m = fbm(c.X * 60, c.S * 60, 4, seed=3)
        col = mix(col, dark, 0.22 * sstep(0.5, 0.75, m))
        col = mix(col, pale, 0.4 * sstep(0.12, 0.03, c.X) * sstep(0.5, 0.9, c.V))
        # slightly open mouth, small round gill opening
        d, t = seg_dist(c.X, c.Y, (0.0, -0.002), (0.078, -0.007))
        gape = sstep(0.0036, 0.0016, d) * sstep(0.0, 0.15, t)
        col = mix(col, hexc('#2a2414'), 0.85 * gape)
        col = mix(col, hexc('#141208'), 0.9 * sstep(0.006, 0.0035, np.hypot(c.X - 0.145, c.Y + 0.004)))
        h = 0.4 * fbm(c.X * 90, c.S * 30, 3, seed=8) - 1.2 * gape
        return skin(c, col, pitch=None, head=0.14, eye=(0.036, 0.011, 0.0055), rough=0.28, metal=0.0, noise=0.06, extra_h=h, nstr=2.2)

    an.body(b, paint, rings=74, around=18, x1=0.008, pw=1.15)
    # thin trailing margins of the two fins carry the flutter weight
    ff = fin_paint(green * 0.9, green * 1.05, fleshy=True, rough=0.3)
    A, B = dfin(b, [(0.14, 0.145, 0.002), (0.22, 0.23, 0.010), (0.40, 0.41, 0.012), (0.60, 0.61, 0.012), (0.78, 0.79, 0.011), (0.92, 0.93, 0.009), (0.99, 1.0, 0.002)], sink=0.006)
    an.median('dorsal', A, B, ff, rows=1, weight=1.0)
    A, B = afin(b, [(0.52, 0.525, 0.002), (0.60, 0.61, 0.009), (0.78, 0.79, 0.010), (0.92, 0.93, 0.008), (0.99, 1.0, 0.002)], sink=0.006)
    an.median('anal', A, B, ff, rows=1, weight=1.0)
    an.eye((0.036, 0.011), 0.0055, eye_paint(hexc('#8aa0b8'), pupil=0.45, ring=hexc('#cfd8e0')), k=16, weight=0.3)

    def pose(P):
        x = P[:, 0]
        env = np.clip((x - 0.10) / 0.30, 0, 1)
        env = env * env * (3 - 2 * env)
        P = P.copy()
        P[:, 2] += 0.038 * np.sin(2 * PI * (x - 0.16) / 0.80) * env
        return P
    an.post = pose
    return an


# ------------------------------------------------------------------------------------------- rays
def _ray(name, width, cell, S, spec, top, bot, tail, eye, ns, nc, zc, extras=None):
    an = Animal(name, width, cell, S, main_frac=0.80)
    an.wave = lambda x: 0.0            # only the wings carry body-wave weight (set per vertex in the wing builder)
    an.ycenter, an.zcenter = 0.0, zc
    an.fine = 3
    an.wing('wing', spec, top, bot, **(dict(ns=8, nc=5) if core.FAR else dict(ns=ns + 10, nc=nc + 8)))
    z0, z1, r0, tcol = tail
    tb = Body(top=[(z0, r0 * 0.8), (z0 + 0.06, r0), (z0 + 0.3 * (z1 - z0), r0 * 0.55), (z1, 0.0012)],
              bot=[(z0, -r0 * 0.8), (z0 + 0.06, -r0), (z0 + 0.3 * (z1 - z0), -r0 * 0.55), (z1, -0.0012)],
              wid=[(z0, r0 * 1.2), (z0 + 0.06, r0 * 1.1), (z0 + 0.3 * (z1 - z0), r0 * 0.5), (z1, 0.0012)])

    def tpaint(c):
        col = np.broadcast_to(tcol, (c.h, c.w, 3)) * (0.9 + 0.2 * fbm(c.X * 60, c.V * 4, 3, seed=2)[..., None])
        return dict(col=col, h=None, rough=0.5, metal=0.0)
    an.body(tb, tpaint, rings=16, around=8, x1=0.02, main=False, weight=1.2, name='tail')
    pos, nrm, r, ep = eye
    an.eye(None, r, ep, k=16, pos3=pos, normal=nrm, weight=0.5)
    if extras:
        extras(an)
    return an


def southern_stingray(S, cell):
    half = 0.5
    spec = dict(half=half, span_pw=0.9, r_l0=0.07, r_pw=1.15,
                lead=[(0, 0.0), (0.05, 0.02), (0.15, 0.085), (0.30, 0.20), (0.42, 0.31), (0.48, 0.385), (0.5, 0.43)],
                trail=[(0, 0.92), (0.06, 0.915), (0.12, 0.88), (0.22, 0.80), (0.34, 0.68), (0.44, 0.55), (0.49, 0.47), (0.5, 0.43)],
                thick=ray_thick([(0, 0.004), (0.12, 0.035), (0.3, 0.066), (0.5, 0.07), (0.7, 0.048), (0.92, 0.02)], 0.115, 0.014, half, bot=0.35))
    base, dark, pale = hexc('#5f5b4b'), hexc('#3c3a30'), hexc('#857f68')

    def top(c):
        m = fbm(c.Z * 18, c.LAT * 18, 4, seed=4)
        col = mix(base, dark, 0.5 * sstep(0.4, 0.7, m))
        edge = np.minimum(np.minimum(c.T, 1 - c.T) * (c.ZT - c.ZL), (1 - c.Ls) * 0.5)
        col = mix(pale, col, sstep(0.0, 0.05, edge))
        col = mix(col, dark, 0.4 * np.exp(-(c.LAT / 0.03) ** 2) * sstep(0.2, 0.4, c.Z))
        tub = cells(c.Z / 0.02, c.LAT / 0.02, seed=6)[0]
        bump = sstep(0.3, 0.1, tub) * np.exp(-(c.LAT / 0.012) ** 2) * sstep(0.25, 0.35, c.Z)
        col = mix(col, pale, 0.5 * bump)
        sp = np.hypot((c.Z - 0.245) / 0.028, (c.LAT - 0.068) / 0.018)
        col = mix(col, hexc('#1c1a16'), 0.85 * sstep(1.0, 0.6, sp))
        h = 0.5 * fbm(c.Z * 70, c.LAT * 70, 3, seed=9) + bump - 0.8 * sstep(1.0, 0.5, sp)
        return dict(col=col, h=h, nstr=2.5, rough=0.5, metal=0.0)

    def bot(c):
        col = np.broadcast_to(hexc('#ece9e0'), (c.h, c.w, 3)) * (0.95 + 0.08 * fbm(c.Z * 20, c.LAT * 20, 3, seed=5)[..., None])
        edge = np.minimum(np.minimum(c.T, 1 - c.T) * (c.ZT - c.ZL), (1 - c.Ls) * 0.5)
        col = mix(hexc('#9a968a'), col, sstep(0.0, 0.07, edge))
        mouth = sstep(0.006, 0.003, np.abs(c.Z - (0.175 - 2.0 * c.LAT ** 2))) * (c.LAT < 0.05)
        col = mix(col, hexc('#5a5048'), 0.8 * mouth)
        g = np.zeros(c.Z.shape)
        for k in range(5):
            d, _ = seg_dist(c.Z, c.LAT, (0.215 + 0.03 * k, 0.062 + 0.004 * k), (0.225 + 0.03 * k, 0.092 + 0.004 * k))
            g = np.maximum(g, sstep(0.004, 0.002, d))
        col = mix(col, hexc('#6a5f58'), 0.8 * g)
        return dict(col=col, h=-(mouth + g), nstr=2.0, rough=0.45, metal=0.0)

    eye = ((0.205, 0.062, 0.062), (-0.1, 0.75, 0.65), 0.013, eye_paint(hexc('#8a8468')))
    return _ray('ray_southern_stingray', 1.2, cell, S, spec, top, bot, (0.88, 1.95, 0.02, hexc('#4a473c')), eye, 14, 10, 0.46)


def cownose_ray(S, cell):
    half = 0.5
    spec = dict(half=half, span_pw=0.9, r_l0=0.08, r_pw=1.15, lift=lambda l: 0.05 * (l / 0.5) ** 2,
                lead=[(0, 0.02), (0.028, 0.0), (0.056, 0.01), (0.074, 0.048), (0.09, 0.088), (0.14, 0.12), (0.26, 0.19), (0.40, 0.30), (0.47, 0.40), (0.5, 0.47)],
                trail=[(0, 0.62), (0.05, 0.62), (0.10, 0.57), (0.20, 0.50), (0.32, 0.455), (0.42, 0.45), (0.48, 0.46), (0.5, 0.47)],
                thick=ray_thick([(0, 0.022), (0.06, 0.055), (0.2, 0.072), (0.4, 0.055), (0.62, 0.015)], 0.085, 0.016, half, bot=0.55))
    brown, dark = hexc('#8c6c47'), hexc('#5d4630')

    def top(c):
        m = fbm(c.Z * 14, c.LAT * 14, 4, seed=4)
        col = mix(brown, dark, 0.35 * sstep(0.4, 0.75, m))
        col = mix(col, brown * 1.15, 0.35 * sstep(0.0, 0.2, c.T) * sstep(0.2, 0.6, c.Ls))
        col = mix(col, dark, 0.3 * np.exp(-(c.LAT / 0.03) ** 2))
        return dict(col=col, h=0.4 * fbm(c.Z * 80, c.LAT * 80, 3, seed=9), nstr=2.0, rough=0.42, metal=0.0)

    def bot(c):
        col = np.broadcast_to(hexc('#efece4'), (c.h, c.w, 3)) * (0.95 + 0.08 * fbm(c.Z * 20, c.LAT * 20, 3, seed=5)[..., None])
        col = mix(col, hexc('#a48a6a'), 0.6 * sstep(0.7, 1.0, c.Ls))
        mouth = sstep(0.006, 0.003, np.abs(c.Z - 0.095)) * (c.LAT < 0.045)
        g = np.zeros(c.Z.shape)
        for k in range(5):
            d, _ = seg_dist(c.Z, c.LAT, (0.15 + 0.028 * k, 0.05), (0.158 + 0.028 * k, 0.078))
            g = np.maximum(g, sstep(0.004, 0.002, d))
        col = mix(col, hexc('#6a5f58'), 0.8 * np.maximum(mouth, g))
        return dict(col=col, h=-(mouth + g), nstr=2.0, rough=0.42, metal=0.0)

    def extras(an):
        tb = an.parts[1]['body']
        A, B = on_back(tb, 0.585, sharkfin(0.05, 0.035, apex=0.8, free=0.15), sink=0.004)
        an.median('dorsal', A, B, fin_paint(brown * 0.9, brown * 0.8, fleshy=True), rows=2, thick=0.004, weight=0.5)
    eye = ((0.05, 0.016, 0.068), (-0.2, 0.45, 1.0), 0.008, eye_paint(hexc('#7a6a4a')))
    return _ray('ray_cownose', 0.9, cell, S, spec, top, bot, (0.60, 1.5, 0.012, hexc('#4f3c2a')), eye, 14, 10, 0.31, extras)


def manta(S, cell):
    half = 0.5
    spec = dict(half=half, span_pw=0.9, r_l0=0.09, r_pw=1.15, lift=lambda l: 0.045 * (l / 0.5) ** 2,
                lead=[(0, 0.055), (0.07, 0.055), (0.085, 0.075), (0.12, 0.10), (0.22, 0.145), (0.34, 0.22), (0.44, 0.31), (0.49, 0.385), (0.5, 0.42)],
                trail=[(0, 0.56), (0.04, 0.565), (0.08, 0.53), (0.18, 0.46), (0.30, 0.415), (0.42, 0.40), (0.48, 0.41), (0.5, 0.42)],
                thick=ray_thick([(0.055, 0.03), (0.12, 0.058), (0.25, 0.066), (0.4, 0.048), (0.56, 0.014)], 0.10, 0.013, half, bot=0.6))
    blk, wht = hexc('#17191e'), hexc('#e9e8e4')

    def top(c):
        col = np.broadcast_to(blk, (c.h, c.w, 3)) * (0.85 + 0.4 * fbm(c.Z * 12, c.LAT * 12, 4, seed=4)[..., None])
        D = c.Z - c.ZL
        patch = sstep(0.022, 0.035, D) * sstep(0.085, 0.065, D) * sstep(0.035, 0.06, c.LAT) * sstep(0.27, 0.17, c.LAT)
        hook = sstep(0.06, 0.075, D) * sstep(0.15, 0.12, D) * sstep(0.035, 0.05, c.LAT) * sstep(0.10, 0.075, c.LAT)
        col = mix(col, wht, 0.92 * np.maximum(patch, hook))
        col = mix(col, hexc('#8a8c90'), 0.5 * sstep(0.88, 1.0, c.Ls) * sstep(0.3, 0.7, c.T))
        return dict(col=col, h=0.3 * fbm(c.Z * 60, c.LAT * 60, 3, seed=9), nstr=2.0, rough=0.42, metal=0.0)

    def bot(c):
        col = np.broadcast_to(wht, (c.h, c.w, 3)) * (0.95 + 0.08 * fbm(c.Z * 20, c.LAT * 20, 3, seed=5)[..., None])
        col = mix(col, hexc('#4a4d54'), 0.85 * sstep(0.72, 0.98, c.T) * sstep(0.05, 0.3, c.Ls))
        col = mix(col, hexc('#4a4d54'), 0.7 * sstep(0.8, 1.0, c.Ls))
        d, rid = cells(c.Z / 0.035, c.LAT / 0.035, seed=11, jitter=1.0)
        col = mix(col, hexc('#33363c'), 0.8 * sstep(0.3, 0.18, d) * (rid > 0.6) * sstep(0.3, 0.4, c.Z) * (c.LAT < 0.13))
        g = np.zeros(c.Z.shape)
        for k in range(5):
            d, _ = seg_dist(c.Z, c.LAT, (0.165 + 0.035 * k, 0.03 + 0.004 * k), (0.185 + 0.035 * k, 0.105 - 0.008 * k))
            g = np.maximum(g, sstep(0.004, 0.002, d))
        col = mix(col, hexc('#3a3c42'), 0.85 * g)
        mouth = sstep(0.02, 0.005, c.Z - c.ZL) * (c.LAT < 0.072)
        col = mix(col, hexc('#22242a'), 0.7 * mouth)
        return dict(col=col, h=-g, nstr=2.0, rough=0.42, metal=0.0)

    def extras(an):
        fl = fin_paint(blk * 1.1, blk * 1.4, fleshy=True, base_col=blk)
        an.paired('cephalic', None, [(-0.036, 0), (-0.012, 0), (0.012, 0), (0.036, 0)],
                  [(-0.024, 0.06), (-0.009, 0.078), (0.009, 0.078), (0.024, 0.06)], fl, sweep=-78, droop=12, hint=(0.0, -0.6, 0.8),
                  rows=3, thick=0.014, g_tip=0.0, root3=(0.085, -0.004, 0.086), weight=0.6)
        tb = an.parts[1]['body']
        A, B = on_back(tb, 0.515, sharkfin(0.04, 0.028, apex=0.8, free=0.15), sink=0.004)
        an.median('dorsal', A, B, fin_paint(blk, blk * 1.3, fleshy=True), rows=2, thick=0.004, weight=0.5)
    eye = ((0.088, 0.004, 0.103), (-0.3, 0.1, 1.0), 0.007, eye_paint(hexc('#5a5a58')))
    return _ray('ray_manta', 4.0, cell, S, spec, top, bot, (0.54, 0.98, 0.012, blk), eye, 16, 10, 0.30, extras)


SPECIES = [barracuda, tarpon, snook, goliath_grouper, mahi, green_moray, southern_stingray, cownose_ray, manta]
CELLS = [(0, 0, 1366, 300), (0, 530, 1024, 500), (1024, 530, 1024, 440), (0, 1030, 1024, 560), (1024, 970, 1024, 460),
         (0, 300, 1366, 230), (1366, 0, 682, 530), (0, 1590, 1024, 458), (1024, 1430, 1024, 618)]
HAS_FAR = True      # (a squadron of rays is nearly always far off)
BUDGET = {'default': (2500, 7000)}
TOP_VIEW = ('ray_southern_stingray', 'ray_cownose', 'ray_manta')
