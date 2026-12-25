"""Group B: larger fish, rays and the green moray (1.2k to 3k triangles each). One shared 2048 atlas."""
import math
import numpy as np
from . import core
from .core import Animal, Body, pchip
from .paint import hexc, sstep, mix, ramp, fbm, cells, seg_dist, path_dist, fin_paint, eye_paint, PI
from .parts import dfin, afin, cfin, fan, pec, skin, bars, sharkfin, on_back, ray_thick, cleft, side_teeth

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
    b = Body(top=[(0, 0), (0.03, 0.012), (0.08, 0.028), (0.16, 0.045), (0.26, 0.058), (0.40, 0.064), (0.55, 0.062), (0.68, 0.052), (0.78, 0.036), (0.84, 0.027), (0.87, 0.026)],
             bot=[(0, 0), (0.03, -0.014), (0.08, -0.026), (0.16, -0.042), (0.26, -0.056), (0.40, -0.062), (0.55, -0.060), (0.68, -0.048), (0.78, -0.032), (0.84, -0.024), (0.87, -0.023)],
             wid=[(0, 0), (0.03, 0.010), (0.10, 0.024), (0.22, 0.04), (0.40, 0.047), (0.60, 0.042), (0.76, 0.026), (0.87, 0.012)],
             shear=[(0, 0.022), (0.08, 0.008), (0.2, 0)])

    jaw = [(0.0, 0.004), (0.05, -0.004), (0.105, -0.012)]
    b.disp = cleft(jaw, depth=0.0045, width=0.0026, lip=0.0012)

    def paint(c):
        col = ramp(c.V, [(0, hexc('#35423f')), (0.22, hexc('#56645f')), (0.40, hexc('#c2cacd')), (1.0, hexc('#f0f2f2'))])
        ph = (c.X + 0.45 * c.Y) / 0.037
        chev = sstep(0.55, 0.9, 0.5 + 0.5 * np.cos(2 * PI * ph)) * sstep(0.56, 0.30, c.V) * sstep(0.26, 0.32, c.X)
        col = mix(col, hexc('#2c3836'), 0.55 * chev)
        d, rid = cells(c.X / 0.05, c.S / 0.05, seed=12, jitter=1.0)
        blot = sstep(0.26, 0.14, d) * (rid > 0.62) * sstep(0.45, 0.55, c.X) * sstep(0.50, 0.58, c.V) * sstep(0.9, 0.8, c.V)
        col = mix(col, BLACK, 0.9 * blot)
        dj, _ = path_dist(c.X, c.Y, jaw)
        col = mix(col, hexc('#241a1a'), 0.85 * sstep(0.0030, 0.0014, dj))
        col = col * (1 + 0.16 * (fbm(c.X * 30, c.S * 60, 4, seed=5) - 0.5) * 2)[..., None]
        return skin(c, col, pitch=0.0065, scale_h=0.35, rim_dark=0.07, head=0.26, gill=(0.265, 0.0, 0.05, 0.05),
                    mouth=(0.105, -0.012, 0.004), eye=(0.115, 0.022, 0.0115), rough=0.30, metal=0.6)

    b.warp = 0.72
    an.body(b, paint, rings=56, around=24, pw=1.45)
    fd = fin_paint(hexc('#3a4442'), hexc('#59625f'), tip=hexc('#d9dcd8'), tipw=0.18, nrays=10)
    fp = dict(dorsal=fd, anal=fd, caudal=fin_paint(hexc('#333c3b'), hexc('#4e5857'), tip=hexc('#b9bfbc'), tipw=0.1, nrays=20),
              pectoral=fin_paint(hexc('#7f8a88'), hexc('#aab3b1'), rays=0.15), pelvic=fin_paint(hexc('#aab2b0'), hexc('#d5dad8')))
    _fins(an, b, fp,
          dorsals=[[(0.40, 0.405, 0.006), (0.415, 0.44, 0.058), (0.44, 0.47, 0.035), (0.47, 0.485, 0.006)],
                   [(0.665, 0.67, 0.006), (0.68, 0.71, 0.062), (0.71, 0.745, 0.035), (0.745, 0.765, 0.008)]],
          anals=[[(0.685, 0.69, 0.006), (0.70, 0.73, 0.058), (0.73, 0.765, 0.03), (0.76, 0.78, 0.008)]],
          tail=[(1.0, 0.115), (0.952, 0.050), (0.930, 0.0), (0.952, -0.050), (1.0, -0.115)],
          pect=((0.29, -0.025), pec(0.10, 0.04, 0.022, n=4), 76, 30),
          pelv=((0.40, -0.058), fan(0.07, 0.035, 0.02, n=3), 72, 55))
    an.teeth(side_teeth(b, jaw, 0.006, 0.098, 13, 0.0105), lambda c: dict(col=np.broadcast_to(hexc('#f6f3e8'), (c.h, c.w, 3)), h=None, rough=0.2, metal=0.0), weight=0.2)
    an.eye((0.115, 0.022), 0.0125, eye_paint(hexc('#d9d2a0'), pupil=0.5), k=16)
    return an


# ------------------------------------------------------------------------------------------- tarpon
def tarpon(S, cell):
    an = Animal('fish_tarpon', 1.8, cell, S)
    b = Body(top=[(0, 0.0), (0.02, 0.018), (0.06, 0.04), (0.12, 0.058), (0.22, 0.075), (0.36, 0.085), (0.50, 0.08), (0.62, 0.062), (0.72, 0.04), (0.78, 0.03), (0.80, 0.03)],
             bot=[(0, 0), (0.02, -0.034), (0.06, -0.066), (0.12, -0.09), (0.22, -0.112), (0.36, -0.125), (0.50, -0.115), (0.62, -0.085), (0.72, -0.045), (0.78, -0.03), (0.80, -0.03)],
             wid=[(0, 0), (0.03, 0.022), (0.10, 0.042), (0.25, 0.055), (0.45, 0.052), (0.65, 0.03), (0.80, 0.013)],
             shear=[(0, 0.036), (0.08, 0.014), (0.18, 0)])

    def paint(c):
        col = ramp(c.V, [(0, hexc('#33474f')), (0.14, hexc('#55707a')), (0.26, hexc('#cdd6da')), (1.0, hexc('#eef1f2'))])
        return skin(c, col, pitch=0.034, scale_h=1.0, rim_dark=0.13, var=0.10, head=0.2, gill=(0.21, -0.03, 0.075, 0.085),
                    mouth=(0.075, -0.05, 0.0), eye=(0.075, 0.012, 0.02), rough=0.22, metal=0.88, nstr=4.0,
                    lips=hexc('#b9c2c4'))

    b.warp = 0.72
    an.body(b, paint, rings=56, around=24, pw=1.45)
    fd = fin_paint(hexc('#3f4f55'), hexc('#6d7c82'), nrays=12)
    fp = dict(dorsal=fd, anal=fin_paint(hexc('#7d8b90'), hexc('#aab5b8'), nrays=18), caudal=fin_paint(hexc('#44545a'), hexc('#6f7f85'), nrays=24),
              pectoral=fin_paint(hexc('#8f9a9e'), hexc('#b9c3c6'), rays=0.15), pelvic=fin_paint(hexc('#aeb8ba'), hexc('#d5dbdc')))
    _fins(an, b, fp,
          dorsals=[[(0.50, 0.505, 0.01), (0.515, 0.545, 0.095), (0.54, 0.575, 0.045), (0.56, 0.60, 0.028), (0.57, 0.71, 0.03), (0.578, 0.60, 0.008)]],
          anals=[[(0.625, 0.63, 0.008), (0.64, 0.67, 0.08), (0.67, 0.71, 0.035), (0.71, 0.75, 0.022), (0.74, 0.80, 0.03), (0.745, 0.77, 0.006)]],
          tail=[(1.0, 0.15), (0.94, 0.09), (0.895, 0.04), (0.87, 0.0), (0.895, -0.04), (0.94, -0.09), (1.0, -0.15)],
          pect=((0.215, -0.082), pec(0.11, 0.045, 0.025, n=4), 76, 55),
          pelv=((0.46, -0.118), fan(0.08, 0.04, 0.02, n=3), 72, 60))
    an.eye((0.075, 0.012), 0.02, eye_paint(hexc('#d9d8c0')), k=16)
    return an


# ------------------------------------------------------------------------------------------- common snook
def snook(S, cell):
    an = Animal('fish_snook', 0.9, cell, S)
    b = Body(top=[(0, 0.0), (0.03, 0.008), (0.08, 0.02), (0.15, 0.042), (0.24, 0.078), (0.32, 0.098), (0.45, 0.092), (0.58, 0.07), (0.70, 0.045), (0.78, 0.034), (0.82, 0.033)],
             bot=[(0, 0), (0.03, -0.02), (0.08, -0.04), (0.15, -0.06), (0.25, -0.078), (0.38, -0.085), (0.52, -0.075), (0.65, -0.052), (0.75, -0.035), (0.82, -0.031)],
             wid=[(0, 0), (0.03, 0.016), (0.10, 0.034), (0.25, 0.048), (0.45, 0.045), (0.65, 0.028), (0.82, 0.012)],
             shear=[(0, 0.024), (0.08, 0.008), (0.16, 0)])
    ll = pchip([(0.22, 0.038), (0.4, 0.026), (0.6, 0.012), (0.82, 0.002)])

    def paint(c):
        col = ramp(c.V, [(0, hexc('#5c6040')), (0.2, hexc('#8a8c62')), (0.36, hexc('#c8ccc2')), (1.0, hexc('#f1f2ee'))])
        d = np.abs(c.Y - ll(c.X))
        col = mix(col, BLACK, 0.95 * sstep(0.0065, 0.0035, d) * sstep(0.215, 0.235, c.X))
        return skin(c, col, pitch=0.012, scale_h=0.6, rim_dark=0.09, head=0.24, gill=(0.25, -0.005, 0.06, 0.065),
                    mouth=(0.09, -0.022, 0.0), eye=(0.105, 0.022, 0.014), rough=0.30, metal=0.6, lips=hexc('#b5b6a0'))

    b.warp = 0.72
    an.body(b, paint, rings=56, around=24, pw=1.45)
    fy = fin_paint(hexc('#b9ae62'), hexc('#d6cf98'), nrays=12)

    def tfn(c, out):
        out['col'] = mix(out['col'], BLACK, 0.8 * sstep(0.012, 0.004, np.abs(c.Y - 0.002)) * sstep(0.6, 0.2, c.Tg))
    fp = dict(dorsal=fin_paint(hexc('#6f7252'), hexc('#a5a57c'), nrays=9), dorsal2=fin_paint(hexc('#8a8a5e'), hexc('#bdb98a'), nrays=12), anal=fy,
              caudal=fin_paint(hexc('#8f8a52'), hexc('#6f6d4a'), nrays=22, fn=tfn), pectoral=fin_paint(hexc('#c9c08a'), hexc('#e1dcb8'), rays=0.15), pelvic=fy)
    _fins(an, b, fp,
          dorsals=[[(0.33, 0.335, 0.008), (0.345, 0.365, 0.085), (0.38, 0.41, 0.062), (0.42, 0.45, 0.03), (0.455, 0.47, 0.006)],
                   [(0.50, 0.505, 0.008), (0.515, 0.535, 0.075), (0.56, 0.59, 0.04), (0.61, 0.64, 0.022), (0.635, 0.65, 0.005)]],
          anals=[[(0.59, 0.595, 0.008), (0.60, 0.625, 0.07), (0.63, 0.67, 0.03), (0.66, 0.69, 0.006)]],
          tail=[(1.0, 0.125), (0.95, 0.075), (0.915, 0.035), (0.895, 0.0), (0.915, -0.035), (0.95, -0.075), (1.0, -0.125)],
          pect=((0.265, -0.03), pec(0.11, 0.05, 0.025, n=4), 74, 30),
          pelv=((0.30, -0.08), fan(0.10, 0.045, 0.02, n=3), 72, 55))
    an.eye((0.105, 0.022), 0.014, eye_paint(hexc('#c9b97a')), k=16)
    return an


# ------------------------------------------------------------------------------------------- goliath grouper
def goliath_grouper(S, cell):
    an = Animal('fish_goliath_grouper', 2.0, cell, S)
    b = Body(top=[(0, 0.0), (0.015, 0.03), (0.05, 0.065), (0.12, 0.105), (0.22, 0.135), (0.36, 0.15), (0.50, 0.14), (0.64, 0.115), (0.74, 0.085), (0.82, 0.066), (0.85, 0.064)],
             bot=[(0, 0), (0.015, -0.04), (0.05, -0.08), (0.12, -0.115), (0.22, -0.14), (0.36, -0.155), (0.50, -0.145), (0.64, -0.115), (0.74, -0.08), (0.82, -0.062), (0.85, -0.06)],
             wid=[(0, 0), (0.015, 0.045), (0.05, 0.085), (0.12, 0.118), (0.22, 0.13), (0.36, 0.125), (0.52, 0.10), (0.68, 0.06), (0.80, 0.034), (0.85, 0.028)],
             etop=[(0, 2.6), (0.3, 2.3), (0.6, 2.0)], ebot=2.2, shear=[(0, 0.022), (0.06, 0.01), (0.15, 0)])

    def mottle(X, Yc, seed=0):
        m = fbm(X * 9, Yc * 9, 4, seed=21 + seed)
        m2 = fbm(X * 30, Yc * 30, 3, seed=5 + seed)
        return sstep(0.42, 0.62, m) * 0.7 + (m2 - 0.5) * 0.5

    def paint(c):
        base, dark, pale = hexc('#8d7b50'), hexc('#4a3f29'), hexc('#b9aa80')
        col = ramp(c.V, [(0, base * 0.85), (0.5, base), (0.85, pale), (1.0, hexc('#c9bd98'))])
        col = mix(col, dark, np.clip(mottle(c.X, c.S), 0, 1) * 0.75)
        ob = bars(c.X - 0.5 * c.Y, [0.38, 0.50, 0.62, 0.74], 0.055, soft=0.03)
        col = mix(col, dark, 0.35 * ob * sstep(0.85, 0.5, c.V))
        d, rid = cells(c.X / 0.022, c.S / 0.022, seed=3)
        col = mix(col, BLACK, 0.85 * sstep(0.22, 0.12, d) * (rid > 0.45) * sstep(0.42, 0.25, c.X + 0.2 * c.V))
        d, rid = cells(c.X / 0.03, c.S / 0.03, seed=9)
        col = mix(col, BLACK, 0.6 * sstep(0.16, 0.08, d) * (rid > 0.6))
        return skin(c, col, pitch=0.009, scale_h=0.3, rim_dark=0.06, head=0.30, gill=(0.31, -0.02, 0.09, 0.12),
                    mouth=(0.14, -0.06, -0.006), eye=(0.085, 0.06, 0.009), rough=0.62, metal=0.0, lips=hexc('#a8986c'), noise=0.07)

    b.warp = 0.8
    an.body(b, paint, rings=52, around=28, mirror=False)

    def spotfn(c, out):
        d, rid = cells(c.Sg * 9, c.Tg * 3.5, seed=14)
        out['col'] = mix(out['col'], BLACK, 0.75 * sstep(0.2, 0.1, d) * (rid > 0.4))
    fb = fin_paint(hexc('#6f6040'), hexc('#8d7d56'), nrays=16, fn=spotfn, rough=0.6)
    fp = dict(dorsal=fb, anal=fb, caudal=fin_paint(hexc('#6a5b3c'), hexc('#8a7a54'), nrays=22, fn=spotfn, rough=0.6), pectoral=fb, pelvic=fb)
    _fins(an, b, fp,
          dorsals=[[(0.29, 0.295, 0.006), (0.32, 0.335, 0.032), (0.40, 0.42, 0.036), (0.48, 0.50, 0.036), (0.54, 0.56, 0.058), (0.62, 0.66, 0.068), (0.69, 0.745, 0.055), (0.735, 0.765, 0.015)]],
          anals=[[(0.60, 0.605, 0.008), (0.62, 0.645, 0.055), (0.67, 0.71, 0.065), (0.71, 0.75, 0.04), (0.73, 0.755, 0.012)]],
          tail=[(0.945, 0.10), (0.975, 0.075), (0.993, 0.04), (1.0, 0.0), (0.993, -0.04), (0.975, -0.075), (0.945, -0.10)],
          pect=((0.30, -0.06), fan(0.15, 0.13, 0.07, n=5, rnd=0.85), 60, 30),
          pelv=((0.33, -0.148), fan(0.10, 0.07, 0.04, n=3), 68, 50))
    an.eye((0.085, 0.06), 0.009, eye_paint(hexc('#8a7a4a')), k=16)
    return an


# ------------------------------------------------------------------------------------------- mahi-mahi (bull)
def mahi(S, cell):
    an = Animal('fish_mahi', 1.2, cell, S)
    b = Body(top=[(0, 0.0), (0.008, 0.05), (0.02, 0.095), (0.045, 0.125), (0.09, 0.14), (0.16, 0.14), (0.30, 0.122), (0.45, 0.098), (0.60, 0.07), (0.72, 0.042), (0.78, 0.026), (0.80, 0.024)],
             bot=[(0, 0), (0.02, -0.03), (0.06, -0.058), (0.12, -0.078), (0.20, -0.085), (0.32, -0.08), (0.46, -0.066), (0.60, -0.048), (0.72, -0.03), (0.80, -0.02)],
             wid=[(0, 0), (0.02, 0.02), (0.08, 0.04), (0.18, 0.048), (0.35, 0.044), (0.55, 0.032), (0.72, 0.018), (0.80, 0.009)])

    def paint(c):
        col = ramp(c.V, [(0, hexc('#16607a')), (0.12, hexc('#1f8a8a')), (0.26, hexc('#4fae5a')), (0.40, hexc('#d7c82a')), (0.75, hexc('#f0d83a')), (1.0, hexc('#f3ecb0'))])
        d, rid = cells(c.X / 0.026, c.S / 0.026, seed=7, jitter=1.0)
        col = mix(col, hexc('#1d58a6'), 0.85 * sstep(0.17, 0.09, d) * (rid > 0.45) * sstep(0.2, 0.3, c.V))
        return skin(c, col, pitch=0.006, scale_h=0.25, rim_dark=0.05, head=0.2, gill=(0.20, -0.005, 0.06, 0.085),
                    mouth=(0.05, -0.02, 0.0), eye=(0.065, 0.035, 0.014), rough=0.32, metal=0.4)

    b.warp = 0.72
    an.body(b, paint, rings=56, around=24, pw=1.45)
    fb = fin_paint(hexc('#17508f'), hexc('#1f6fb0'), nrays=40, rough=0.4)
    fy = fin_paint(hexc('#d9c62c'), hexc('#e8dc70'), nrays=14)
    fp = dict(dorsal=fb, anal=fin_paint(hexc('#c9b92c'), hexc('#3f8fb0'), nrays=24), caudal=fin_paint(hexc('#d8c52a'), hexc('#c9a81e'), nrays=22),
              pectoral=fin_paint(hexc('#5aa0a8'), hexc('#bcd8c8'), rays=0.15), pelvic=fin_paint(hexc('#c9b92c'), hexc('#2f7fb0')))
    _fins(an, b, fp,
          dorsals=[[(0.07, 0.075, 0.02), (0.11, 0.13, 0.075), (0.18, 0.21, 0.085), (0.28, 0.31, 0.075), (0.40, 0.43, 0.062), (0.52, 0.55, 0.05), (0.64, 0.67, 0.04), (0.72, 0.755, 0.03), (0.765, 0.78, 0.006)]],
          anals=[[(0.47, 0.475, 0.008), (0.49, 0.52, 0.055), (0.54, 0.58, 0.03), (0.64, 0.68, 0.025), (0.72, 0.755, 0.022), (0.765, 0.78, 0.005)]],
          tail=[(1.0, 0.17), (0.93, 0.10), (0.875, 0.045), (0.845, 0.0), (0.875, -0.045), (0.93, -0.10), (1.0, -0.17)],
          pect=((0.21, -0.02), pec(0.16, 0.045, 0.025, n=4), 74, 25),
          pelv=((0.21, -0.082), fan(0.14, 0.04, 0.02, n=3), 76, 50))
    an.eye((0.065, 0.035), 0.014, eye_paint(hexc('#d9cf70')), k=16)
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
