"""Group A: small reef and schooling fish (250 to 500 triangles, sardine under 150). One shared 2048 atlas."""
import numpy as np
from .core import Animal, Body
from .paint import hexc, sstep, mix, ramp, fbm, cells, seg_dist, path_dist, fin_paint, eye_paint, PI
from .parts import dfin, afin, cfin, fork, fan, pec, skin, countershade, bars

BLACK = hexc('#131517')


def _std_fins(an, b, dorsal, anal, tail, pect, pelv, paints, drows=1):
    """Common bony-fish fin set. paints: dict of fin painters keyed dorsal/anal/caudal/pectoral/pelvic."""
    an.fine, drows = 3, max(drows, 2)
    if dorsal:
        A, B = dfin(b, dorsal)
        an.median('dorsal', A, B, paints['dorsal'], rows=drows, weight=1.6)
    if anal:
        A, B = afin(b, anal)
        an.median('anal', A, B, paints['anal'], rows=drows, weight=1.0)
    A, B = cfin(b, tail)
    an.median('caudal', A, B, paints['caudal'], rows=2, g_tip=0.0, weight=1.2)
    if pect:
        root, (A, B), sweep, droop = pect
        an.paired('pectoral', root, A, B, paints['pectoral'], sweep=sweep, droop=droop, hint='y', weight=0.8)
    if pelv:
        root, (A, B), sweep, droop = pelv
        an.paired('pelvic', root, A, B, paints['pelvic'], sweep=sweep, droop=droop, hint='x', weight=0.6)


# ------------------------------------------------------------------------------------------- sergeant major
def sergeant_major(S, cell):
    an = Animal('fish_sergeant_major', 0.15, cell, S)
    b = Body(top=[(0, 0), (0.03, 0.058), (0.08, 0.12), (0.16, 0.175), (0.28, 0.207), (0.40, 0.21), (0.55, 0.17), (0.68, 0.09), (0.74, 0.05), (0.78, 0.047)],
             bot=[(0, 0), (0.03, -0.035), (0.08, -0.085), (0.18, -0.16), (0.30, -0.21), (0.42, -0.215), (0.55, -0.17), (0.66, -0.09), (0.73, -0.05), (0.78, -0.045)],
             wid=[(0, 0), (0.03, 0.03), (0.10, 0.06), (0.25, 0.078), (0.45, 0.07), (0.65, 0.035), (0.78, 0.012)])
    centers = [0.265, 0.36, 0.455, 0.55, 0.64]

    def barmask(X, V):
        w = 0.046 * (1 - 0.5 * V)
        m = np.zeros(X.shape)
        for x0 in centers:
            m = np.maximum(m, sstep(w / 2 + 0.006, w / 2 - 0.004, np.abs(X - x0)))
        return m * sstep(1.0, 0.74, V)

    def paint(c):
        yellow, silver, belly = hexc('#e9d43a'), hexc('#cfd9d8'), hexc('#eef2f0')
        col = ramp(c.V, [(0, hexc('#5f6c66')), (0.07, yellow * 0.88), (0.30, yellow), (0.47, silver), (1.0, belly)])
        headm = sstep(0.22, 0.12, c.X)
        col = mix(col, ramp(c.V, [(0, hexc('#56636b')), (0.4, hexc('#9aa9ad')), (1, belly)]), headm * 0.85)
        col = mix(col, BLACK, barmask(c.X, c.V) * 0.95)
        col = mix(col, BLACK, 0.8 * sstep(0.02, 0.008, np.hypot(c.X - 0.255, c.Y + 0.02)))
        return skin(c, col, pitch=0.024, head=0.21, gill=(0.225, 0.0, 0.07, 0.125), mouth=(0.03, -0.012, 0.0),
                    eye=(0.085, 0.045, 0.024), rough=0.40, metal=0.22)

    b.warp = 0.8
    an.body(b, paint, rings=26, around=16)

    def dfn(c, out):
        out['col'] = mix(out['col'], BLACK, 0.55 * barmask(c.X, np.zeros_like(c.X)) * (1 - 0.5 * c.Tg))
    fp = dict(dorsal=fin_paint(hexc('#9a9a58'), hexc('#6f7570'), fn=dfn), anal=fin_paint(hexc('#8d9494'), hexc('#5d666a')),
              caudal=fin_paint(hexc('#8a9496'), hexc('#5b676c'), nrays=16), pectoral=fin_paint(hexc('#a9b4b0'), hexc('#c2cbc7'), rays=0.12),
              pelvic=fin_paint(hexc('#d5d9d2'), hexc('#aeb6b2')))
    _std_fins(an, b,
              dorsal=[(0.23, 0.235, 0.045), (0.30, 0.31, 0.07), (0.40, 0.42, 0.072), (0.50, 0.53, 0.075), (0.585, 0.655, 0.125), (0.65, 0.715, 0.085), (0.685, 0.715, 0.02)],
              anal=[(0.50, 0.505, 0.04), (0.555, 0.62, 0.12), (0.63, 0.70, 0.08), (0.675, 0.705, 0.02)],
              tail=fork((1.0, 0.165), (1.0, -0.165), (0.885, 0.0)),
              pect=((0.255, -0.02), pec(0.139, 0.065, 0.040, n=4), 58, 32),
              pelv=((0.29, -0.19), fan(0.13, 0.05, 0.03, n=2), 72, 55), paints=fp)
    an.eye((0.085, 0.045), 0.024, eye_paint(hexc('#d6d8c8')))
    return an


# ------------------------------------------------------------------------------------------- yellowtail snapper
def yellowtail_snapper(S, cell):
    an = Animal('fish_yellowtail_snapper', 0.40, cell, S)
    b = Body(top=[(0, 0), (0.04, 0.032), (0.10, 0.066), (0.20, 0.10), (0.32, 0.115), (0.45, 0.10), (0.60, 0.06), (0.68, 0.037), (0.72, 0.033)],
             bot=[(0, 0), (0.04, -0.028), (0.10, -0.06), (0.20, -0.095), (0.32, -0.108), (0.45, -0.093), (0.58, -0.058), (0.67, -0.035), (0.72, -0.031)],
             wid=[(0, 0), (0.03, 0.02), (0.10, 0.04), (0.25, 0.052), (0.45, 0.045), (0.62, 0.022), (0.72, 0.010)],
             shear=[(0, 0.012), (0.06, 0.004), (0.12, 0)])
    yel = hexc('#f4c81a')

    def paint(c):
        back, flank, belly = hexc('#5f7f9f'), hexc('#c7b4cc'), hexc('#efe3e6')
        col = ramp(c.V, [(0, back * 0.8), (0.28, back), (0.46, flank), (0.78, belly), (1, hexc('#f6f2f0'))])
        d, rid = cells(c.X / 0.034, c.S / 0.034, seed=4)
        spots = sstep(0.30, 0.18, d) * sstep(0.40, 0.30, c.V) * (rid > 0.3) * sstep(0.1, 0.2, c.X)
        col = mix(col, yel, spots * 0.9)
        hw = 0.010 + 0.026 * sstep(0.15, 0.72, c.X)
        st = sstep(hw + 0.006, hw - 0.004, np.abs(c.Y - 0.020))
        col = mix(col, yel, st)
        lines = (0.5 + 0.5 * np.cos(2 * PI * c.Y / 0.013)) ** 3
        col = mix(col, yel, 0.22 * lines * sstep(0.5, 0.62, c.V) * sstep(0.95, 0.8, c.V))
        return skin(c, col, pitch=0.017, head=0.20, gill=(0.215, 0.0, 0.055, 0.075), mouth=(0.05, -0.016, 0.0),
                    eye=(0.10, 0.03, 0.019), rough=0.42, metal=0.2)

    b.warp = 0.8
    an.body(b, paint, rings=26, around=16)
    fp = dict(dorsal=fin_paint(hexc('#e2c23a'), hexc('#d9c97a')), anal=fin_paint(hexc('#e6d9a8'), hexc('#efe7c8')),
              caudal=fin_paint(yel, hexc('#f0b810'), nrays=18), pectoral=fin_paint(hexc('#bdaeb9'), hexc('#d6cace'), rays=0.12),
              pelvic=fin_paint(hexc('#eee6dc'), hexc('#f4eee6')))
    _std_fins(an, b,
              dorsal=[(0.27, 0.275, 0.035), (0.33, 0.345, 0.058), (0.42, 0.44, 0.05), (0.52, 0.54, 0.042), (0.60, 0.63, 0.045), (0.63, 0.65, 0.012)],
              anal=[(0.47, 0.475, 0.02), (0.51, 0.54, 0.055), (0.58, 0.62, 0.04), (0.62, 0.64, 0.01)],
              tail=fork((1.0, 0.165), (0.985, -0.15), (0.80, 0.002), belly=0.3),
              pect=((0.215, -0.02), pec(0.139, 0.043, 0.028, n=4), 58, 32),
              pelv=((0.26, -0.095), fan(0.09, 0.04, 0.025, n=2), 72, 55), paints=fp)
    an.eye((0.10, 0.03), 0.019, eye_paint(hexc('#c9a070'), ring=hexc('#e8d8a0')))
    return an


# ------------------------------------------------------------------------------------------- french grunt
def french_grunt(S, cell):
    an = Animal('fish_french_grunt', 0.20, cell, S)
    b = Body(top=[(0, 0), (0.04, 0.05), (0.10, 0.10), (0.20, 0.15), (0.32, 0.17), (0.45, 0.155), (0.60, 0.10), (0.72, 0.048), (0.79, 0.04)],
             bot=[(0, 0), (0.04, -0.028), (0.10, -0.065), (0.22, -0.115), (0.35, -0.13), (0.50, -0.115), (0.63, -0.072), (0.72, -0.04), (0.79, -0.036)],
             wid=[(0, 0), (0.03, 0.028), (0.10, 0.055), (0.25, 0.068), (0.45, 0.058), (0.65, 0.028), (0.79, 0.011)])
    yel = hexc('#f4b90c')

    def paint(c):
        col = ramp(c.V, [(0, hexc('#8799a0')), (0.18, hexc('#bfd2d8')), (1.0, hexc('#f0f1ea'))])
        up = sstep(0.38, 0.62, 0.5 + 0.5 * np.cos(2 * PI * c.Y / 0.028))
        lo = sstep(0.38, 0.62, 0.5 + 0.5 * np.cos(2 * PI * (c.Y - 0.42 * c.X) / 0.025))
        m = sstep(0.030, 0.045, c.Y)
        st = mix(lo, up, m)
        col = mix(col, yel, st * 0.95)
        col = mix(col, yel, 0.35 * sstep(0.7, 0.9, c.V))
        return skin(c, col, pitch=0.020, head=0.22, gill=(0.235, 0.0, 0.065, 0.10), mouth=(0.045, -0.02, -0.004),
                    eye=(0.095, 0.045, 0.028), rough=0.42, metal=0.18)

    b.warp = 0.8
    an.body(b, paint, rings=26, around=16)
    fy = fin_paint(hexc('#e8bf2a'), hexc('#f0d568'))
    fp = dict(dorsal=fy, anal=fy, caudal=fin_paint(hexc('#e2b822'), hexc('#d8c060'), nrays=16), pectoral=fin_paint(hexc('#d9c46a'), hexc('#e6d898'), rays=0.12), pelvic=fy)
    _std_fins(an, b,
              dorsal=[(0.25, 0.255, 0.04), (0.31, 0.33, 0.075), (0.40, 0.42, 0.065), (0.50, 0.52, 0.05), (0.56, 0.59, 0.065), (0.66, 0.70, 0.05), (0.70, 0.72, 0.012)],
              anal=[(0.52, 0.525, 0.03), (0.56, 0.60, 0.085), (0.63, 0.68, 0.05), (0.67, 0.69, 0.012)],
              tail=fork((1.0, 0.14), (1.0, -0.13), (0.90, 0.0)),
              pect=((0.245, -0.03), pec(0.139, 0.050, 0.032, n=4), 58, 32),
              pelv=((0.29, -0.115), fan(0.11, 0.045, 0.03, n=2), 72, 55), paints=fp)
    an.eye((0.095, 0.045), 0.028, eye_paint(hexc('#d9cf9a')))
    return an


# ------------------------------------------------------------------------------------------- blue tang
def blue_tang(S, cell):
    an = Animal('fish_blue_tang', 0.25, cell, S)
    b = Body(top=[(0, 0.0), (0.02, 0.022), (0.05, 0.072), (0.09, 0.152), (0.14, 0.225), (0.24, 0.28), (0.38, 0.285), (0.54, 0.235), (0.67, 0.14), (0.76, 0.058), (0.82, 0.045)],
             bot=[(0, 0), (0.02, -0.012), (0.05, -0.034), (0.10, -0.085), (0.17, -0.145), (0.28, -0.19), (0.42, -0.20), (0.56, -0.165), (0.68, -0.10), (0.76, -0.05), (0.82, -0.042)],
             wid=[(0, 0), (0.03, 0.022), (0.10, 0.05), (0.25, 0.062), (0.45, 0.055), (0.68, 0.026), (0.82, 0.011)])
    blue, dark = hexc('#5b8fe2'), hexc('#3f6fcc')

    def paint(c):
        col = ramp(c.V, [(0, dark), (0.45, blue), (1.0, blue * 0.96)])
        w = fbm(c.X * 14, c.Y * 14, 3, seed=2)
        lines = (0.5 + 0.5 * np.cos(2 * PI * (c.Y / 0.0125 + 0.7 * w))) ** 2
        col = col * (1 - 0.22 * lines * sstep(0.14, 0.22, c.X))[..., None]
        col = mix(col, hexc('#86b2f0'), 0.5 * sstep(0.17, 0.05, c.X))
        sp = sstep(1.0, 0.55, np.hypot((c.X - 0.772) / 0.026, (c.Y - 0.003) / 0.009))
        col = mix(col, hexc('#ffe24f'), sp)
        return skin(c, col, pitch=0.009, scale_h=0.25, rim_dark=0.05, var=0.03, head=0.2, gill=(0.20, 0.03, 0.05, 0.11),
                    mouth=(0.022, -0.008, 0.0), eye=(0.115, 0.12, 0.02), rough=0.52, metal=0.0)

    b.warp = 0.8
    an.body(b, paint, rings=26, around=16)
    fb = fin_paint(hexc('#4a7edc'), hexc('#5a90e6'), tip=hexc('#9fd6ff'), tipw=0.18, nrays=22)
    fp = dict(dorsal=fb, anal=fb, caudal=fin_paint(hexc('#4a7edc'), hexc('#6096e8'), tip=hexc('#9fd6ff'), tipw=0.14, nrays=16),
              pectoral=fin_paint(hexc('#4f84dc'), hexc('#8fb6ee'), rays=0.15), pelvic=fin_paint(hexc('#4a7edc'), hexc('#6a9ee8')))
    _std_fins(an, b,
              dorsal=[(0.15, 0.155, 0.02), (0.22, 0.24, 0.055), (0.35, 0.37, 0.062), (0.50, 0.53, 0.068), (0.64, 0.69, 0.08), (0.72, 0.775, 0.065), (0.765, 0.79, 0.012)],
              anal=[(0.36, 0.365, 0.015), (0.42, 0.44, 0.055), (0.54, 0.57, 0.062), (0.65, 0.70, 0.075), (0.72, 0.775, 0.06), (0.765, 0.79, 0.012)],
              tail=fork((1.0, 0.155), (1.0, -0.155), (0.925, 0.0), belly=0.25),
              pect=((0.21, 0.0), pec(0.131, 0.058, 0.032, n=4), 58, 32),
              pelv=((0.25, -0.168), fan(0.09, 0.035, 0.02, n=2), 74, 55), paints=fp)
    an.eye((0.115, 0.12), 0.02, eye_paint(hexc('#cfc56a')))
    return an


# ------------------------------------------------------------------------------------------- stoplight parrotfish
def stoplight_parrotfish(S, cell):
    an = Animal('fish_stoplight_parrotfish', 0.40, cell, S)
    b = Body(top=[(0, 0), (0.02, 0.052), (0.06, 0.10), (0.14, 0.14), (0.28, 0.157), (0.45, 0.15), (0.62, 0.105), (0.74, 0.062), (0.80, 0.056)],
             bot=[(0, 0), (0.02, -0.042), (0.06, -0.084), (0.14, -0.12), (0.28, -0.14), (0.45, -0.135), (0.62, -0.095), (0.74, -0.058), (0.80, -0.053)],
             wid=[(0, 0), (0.02, 0.034), (0.08, 0.06), (0.22, 0.075), (0.45, 0.068), (0.66, 0.035), (0.80, 0.016)])
    yel, pink = hexc('#ffe034'), hexc('#ee7f8e')

    def paint(c):
        col = ramp(c.V, [(0, hexc('#1c7d86')), (0.35, hexc('#2fae90')), (0.8, hexc('#52c3a2')), (1, hexc('#86d6b6'))])
        # head: bluer green with salmon bands
        col = mix(col, hexc('#2a9aa8'), 0.5 * sstep(0.24, 0.14, c.X))
        d1, _ = path_dist(c.X, c.Y, [(0.012, -0.012), (0.09, 0.012), (0.17, 0.0), (0.235, -0.035)])
        col = mix(col, pink, sstep(0.014, 0.007, d1))
        d2, _ = path_dist(c.X, c.Y, [(0.02, 0.03), (0.07, 0.085), (0.13, 0.115)])
        col = mix(col, pink, 0.8 * sstep(0.011, 0.005, d2))
        col = mix(col, hexc('#f39a3c'), 0.75 * sstep(0.03, 0.012, c.X))       # beak
        col = mix(col, yel, sstep(0.018, 0.010, np.hypot(c.X - 0.262, c.Y - 0.072)))
        col = mix(col, yel, sstep(0.745, 0.765, c.X) * sstep(0.95, 0.2, np.abs(c.V - 0.5) * 2))
        return skin(c, col, pitch=0.038, scale_h=0.7, rim_dark=0.12, var=0.10, rim_col=hexc('#145f78'), head=0.235, nstr=3.0,
                    gill=(0.25, 0.0, 0.065, 0.10), mouth=(0.03, -0.014, 0.0), eye=(0.10, 0.065, 0.017), rough=0.45, metal=0.05)

    b.warp = 0.8
    an.body(b, paint, rings=26, around=16)

    def tailfn(c, out):
        out['col'] = ramp(c.Tg, [(0, yel), (0.28, hexc('#f6c22a')), (0.5, hexc('#f09a2a')), (0.68, hexc('#2ba3b0')), (1, hexc('#2060b0'))]) * (out['col'].mean(-1, keepdims=True) / 0.5).clip(0.75, 1.1)
    dcol = [(0, hexc('#ea8f72')), (0.35, hexc('#3ab59a')), (0.8, hexc('#2f8fd0')), (1, hexc('#2f7fe0'))]

    def dorsfn(c, out):
        out['col'] = ramp(c.Tg, dcol) * (out['col'].mean(-1, keepdims=True) / 0.45).clip(0.8, 1.1)
    fp = dict(dorsal=fin_paint(hexc('#3ab59a'), fn=dorsfn, nrays=20), anal=fin_paint(hexc('#3ab59a'), fn=dorsfn, nrays=14),
              caudal=fin_paint(hexc('#808080'), hexc('#808080'), fn=tailfn, nrays=16),
              pectoral=fin_paint(hexc('#3f9f90'), hexc('#7cc8b4'), rays=0.12), pelvic=fin_paint(hexc('#58c0a8'), hexc('#3f9fd0')))
    _std_fins(an, b,
              dorsal=[(0.24, 0.245, 0.03), (0.30, 0.31, 0.045), (0.42, 0.43, 0.045), (0.54, 0.55, 0.045), (0.64, 0.66, 0.05), (0.70, 0.735, 0.045), (0.73, 0.745, 0.01)],
              anal=[(0.52, 0.525, 0.02), (0.56, 0.575, 0.042), (0.64, 0.67, 0.045), (0.70, 0.73, 0.035), (0.725, 0.74, 0.008)],
              tail=fork((1.0, 0.15), (1.0, -0.15), (0.915, 0.0), belly=0.2),
              pect=((0.24, -0.01), pec(0.139, 0.058, 0.036, n=4), 58, 32),
              pelv=((0.28, -0.125), fan(0.10, 0.04, 0.025, n=2), 72, 55), paints=fp)
    an.eye((0.10, 0.065), 0.017, eye_paint(hexc('#e2783a')))
    return an


# ------------------------------------------------------------------------------------------- queen angelfish
def queen_angelfish(S, cell):
    an = Animal('fish_queen_angelfish', 0.35, cell, S)
    b = Body(top=[(0, 0), (0.025, 0.065), (0.07, 0.15), (0.15, 0.225), (0.28, 0.27), (0.43, 0.27), (0.56, 0.22), (0.67, 0.12), (0.73, 0.055), (0.77, 0.048)],
             bot=[(0, 0), (0.025, -0.045), (0.07, -0.115), (0.15, -0.195), (0.28, -0.255), (0.43, -0.26), (0.56, -0.21), (0.67, -0.115), (0.73, -0.055), (0.77, -0.048)],
             wid=[(0, 0), (0.03, 0.025), (0.10, 0.05), (0.25, 0.06), (0.45, 0.052), (0.65, 0.024), (0.77, 0.011)])
    yel, eblue = hexc('#f4c92c'), hexc('#3a9cff')
    crown = (0.118, 0.172)

    def paint(c):
        col = ramp(c.V, [(0, hexc('#2c70a8')), (0.4, hexc('#3794b6')), (1.0, hexc('#3f86c0'))])
        col = mix(col, hexc('#e6b62a'), sstep(0.24, 0.12, c.X))                       # yellow face
        col = mix(col, hexc('#2b52c8'), sstep(0.045, 0.015, c.X))                     # blue lips and chin
        col = mix(col, hexc('#2b52c8'), 0.8 * sstep(0.10, 0.03, c.X) * sstep(0.75, 0.95, c.V))
        dc = np.hypot(c.X - crown[0], c.Y - crown[1])
        col = mix(col, eblue, sstep(0.044, 0.036, dc))
        col = mix(col, hexc('#0f2478'), sstep(0.033, 0.027, dc))
        sp, _ = cells(c.X / 0.012, c.Y / 0.012, seed=8)
        col = mix(col, eblue, 0.8 * sstep(0.25, 0.12, sp) * sstep(0.027, 0.02, dc))
        col = mix(col, hexc('#2a4fd0'), sstep(0.03, 0.02, np.hypot(c.X - 0.235, c.Y + 0.04)))  # pectoral base blotch
        out = skin(c, col, pitch=0.032, scale_h=0.5, rim_dark=0.17, var=0.06, rim_col=yel, head=0.21,
                   gill=(0.215, -0.01, 0.06, 0.13), mouth=(0.02, -0.008, 0.0), eye=(0.085, 0.07, 0.02), rough=0.45, metal=0.05)
        return out

    b.warp = 0.8
    an.body(b, paint, rings=26, around=16)

    def dfn(c, out):
        shade = (out['col'].mean(-1, keepdims=True) / 0.5).clip(0.8, 1.1)
        colr = ramp(c.Tg, [(0, hexc('#3d94a8')), (0.45, hexc('#c9b838')), (0.72, hexc('#f0b82a')), (0.86, eblue), (1, hexc('#2f7fff'))])
        out['col'] = colr * shade
    fy = fin_paint(yel, hexc('#f8dc5a'), rays=0.16)
    fp = dict(dorsal=fin_paint(hexc('#808080'), hexc('#808080'), fn=dfn, nrays=24), anal=fin_paint(hexc('#808080'), hexc('#808080'), fn=dfn, nrays=20),
              caudal=fin_paint(yel, hexc('#f8d848'), nrays=16), pectoral=fy, pelvic=fy)
    _std_fins(an, b,
              dorsal=[(0.19, 0.195, 0.025), (0.30, 0.32, 0.05), (0.42, 0.46, 0.07), (0.52, 0.60, 0.11), (0.60, 0.80, 0.21), (0.66, 1.0, 0.17), (0.70, 0.80, 0.07), (0.735, 0.78, 0.02)],
              anal=[(0.40, 0.405, 0.02), (0.46, 0.49, 0.06), (0.53, 0.61, 0.11), (0.60, 0.80, 0.20), (0.66, 1.0, 0.16), (0.70, 0.80, 0.07), (0.735, 0.78, 0.02)],
              tail=[(0.925, 0.10), (0.945, 0.05), (0.95, 0.0), (0.945, -0.05), (0.925, -0.10)],
              pect=((0.235, -0.04), pec(0.123, 0.058, 0.032, n=4), 58, 32),
              pelv=((0.26, -0.238), fan(0.15, 0.035, 0.02, n=2), 76, 60), paints=fp)
    an.eye((0.085, 0.07), 0.02, eye_paint(hexc('#e8c23a'), ring=hexc('#3a8cff')))
    return an


# ------------------------------------------------------------------------------------------- atlantic spadefish
def spadefish(S, cell):
    an = Animal('fish_spadefish', 0.40, cell, S)
    b = Body(top=[(0, 0), (0.02, 0.06), (0.06, 0.15), (0.13, 0.24), (0.25, 0.30), (0.40, 0.31), (0.55, 0.25), (0.68, 0.13), (0.75, 0.06), (0.80, 0.05)],
             bot=[(0, 0), (0.02, -0.04), (0.06, -0.10), (0.14, -0.19), (0.26, -0.265), (0.40, -0.285), (0.55, -0.23), (0.68, -0.12), (0.75, -0.058), (0.80, -0.048)],
             wid=[(0, 0), (0.03, 0.03), (0.10, 0.055), (0.25, 0.068), (0.45, 0.058), (0.66, 0.026), (0.80, 0.012)])
    cs = [0.085, 0.245, 0.385, 0.525, 0.675, 0.775]
    ws = [0.035, 0.055, 0.04, 0.07, 0.05, 0.03]
    dark = hexc('#2b2f31')

    def barmask(X, V):
        m = np.zeros(X.shape)
        for k, x0 in enumerate(cs):
            v = sstep(ws[k] / 2 + 0.01, ws[k] / 2 - 0.006, np.abs(X - x0))
            if k == 2:
                v = v * sstep(0.62, 0.45, V)
            m = np.maximum(m, v)
        return m

    def paint(c):
        col = ramp(c.V, [(0, hexc('#8d928c')), (0.3, hexc('#c6cac3')), (1, hexc('#e3e5de'))])
        col = mix(col, dark, 0.82 * barmask(c.X, c.V))
        return skin(c, col, pitch=0.016, scale_h=0.45, head=0.2, gill=(0.21, -0.01, 0.06, 0.13), mouth=(0.02, -0.008, 0.0),
                    eye=(0.085, 0.07, 0.021), rough=0.40, metal=0.3)

    b.warp = 0.8
    an.body(b, paint, rings=26, around=16)

    def ffn(c, out):
        out['col'] = mix(out['col'], dark, 0.5 * barmask(c.X, np.zeros_like(c.X)))
    fd = fin_paint(hexc('#4a4e50'), hexc('#6e7374'), fn=ffn, nrays=18)
    fp = dict(dorsal=fd, anal=fd, caudal=fin_paint(hexc('#7d8281'), hexc('#4d5254'), nrays=16),
              pectoral=fin_paint(hexc('#a3a8a2'), hexc('#bfc3bb'), rays=0.12), pelvic=fin_paint(hexc('#34383a'), hexc('#4a4e50')))
    A, B = dfin(b, [(0.27, 0.275, 0.012), (0.33, 0.345, 0.04), (0.40, 0.42, 0.03), (0.45, 0.46, 0.01)])
    an.median('dorsal1', A, B, fin_paint(hexc('#5a5e5c'), hexc('#7a7e7a'), nrays=5), weight=0.6)
    _std_fins(an, b,
              dorsal=[(0.46, 0.465, 0.02), (0.49, 0.56, 0.10), (0.52, 0.69, 0.31), (0.56, 0.68, 0.11), (0.63, 0.72, 0.06), (0.72, 0.77, 0.035), (0.77, 0.79, 0.01)],
              anal=[(0.50, 0.505, 0.02), (0.52, 0.58, 0.09), (0.55, 0.69, 0.27), (0.59, 0.68, 0.10), (0.65, 0.72, 0.055), (0.73, 0.77, 0.03), (0.77, 0.79, 0.01)],
              tail=fork((1.0, 0.16), (1.0, -0.16), (0.93, 0.0), belly=0.25),
              pect=((0.23, -0.05), pec(0.082, 0.043, 0.028, n=4), 58, 32),
              pelv=((0.27, -0.258), fan(0.13, 0.04, 0.02, n=2), 76, 60), paints=fp)
    an.eye((0.085, 0.07), 0.021, eye_paint(hexc('#b9b7a0')))
    return an


# ------------------------------------------------------------------------------------------- lookdown
def lookdown(S, cell):
    an = Animal('fish_lookdown', 0.30, cell, S)
    b = Body(top=[(0, 0), (0.01, 0.07), (0.025, 0.17), (0.05, 0.27), (0.09, 0.335), (0.16, 0.365), (0.26, 0.345), (0.42, 0.26), (0.58, 0.165), (0.70, 0.085), (0.78, 0.048)],
             bot=[(0, 0), (0.02, -0.035), (0.06, -0.075), (0.12, -0.105), (0.20, -0.125), (0.30, -0.125), (0.42, -0.095), (0.56, -0.045), (0.68, 0.0), (0.78, 0.014)],
             wid=[(0, 0), (0.02, 0.018), (0.08, 0.035), (0.2, 0.042), (0.4, 0.036), (0.62, 0.018), (0.78, 0.008)])

    def paint(c):
        col = ramp(c.V, [(0, hexc('#748892')), (0.12, hexc('#bcc7cc')), (1.0, hexc('#e8ecee'))])
        tint = fbm(c.X * 5, c.Y * 9, 3, seed=6)
        col = col * (np.array([1.0, 1.0, 1.0]) + (tint[..., None] - 0.5) * np.array([0.10, 0.02, -0.10]))
        sheen = 0.5 + 0.5 * np.cos(2 * PI * (c.X - 0.3 * c.Y) / 0.11)
        col = col * (0.95 + 0.06 * sheen)[..., None]
        col = mix(col, hexc('#8b989e'), 0.35 * sstep(0.006, 0.002, np.abs(c.Y - (0.24 - 0.27 * c.X))) * sstep(0.3, 0.4, c.X))  # lateral line
        return skin(c, col, pitch=None, head=0.19, gill=(0.20, 0.10, 0.055, 0.14), mouth=(0.03, 0.02, 0.0),
                    eye=(0.075, 0.15, 0.022), rough=0.26, metal=0.75, noise=0.03)

    b.warp = 0.8
    an.body(b, paint, rings=26, around=16)
    fs = fin_paint(hexc('#aeb8bc'), hexc('#d3dadc'), nrays=16, rough=0.4)
    fl = fin_paint(hexc('#8f9aa0'), hexc('#c5cdd0'), nrays=6, rough=0.4)
    A, B = dfin(b, [(0.43, 0.44, 0.02), (0.55, 0.57, 0.016), (0.66, 0.68, 0.014), (0.76, 0.775, 0.006)])
    an.median('dorsal2', A, B, fs, weight=0.8)
    A, B = afin(b, [(0.47, 0.48, 0.016), (0.58, 0.60, 0.014), (0.68, 0.70, 0.012), (0.76, 0.775, 0.005)])
    an.median('anal2', A, B, fs, weight=0.8)
    fp = dict(dorsal=fl, anal=fl, caudal=fin_paint(hexc('#9fa9a6'), hexc('#c9cfc4'), nrays=18),
              pectoral=fin_paint(hexc('#a7b1b5'), hexc('#c3cbcd'), rays=0.12), pelvic=fs)
    _std_fins(an, b,
              dorsal=[(0.385, 0.50, 0.105), (0.40, 0.80, 0.28), (0.43, 0.52, 0.025)],
              anal=[(0.43, 0.52, 0.075), (0.445, 0.74, 0.15), (0.47, 0.54, 0.02)],
              tail=fork((1.0, 0.20), (1.0, -0.12), (0.865, 0.035), belly=0.2),
              pect=((0.22, 0.03), pec(0.26, 0.05, 0.035, n=4), 74, -6),
              pelv=((0.28, -0.122), fan(0.035, 0.018, 0.012, n=2), 72, 60), paints=fp)
    an.eye((0.075, 0.15), 0.022, eye_paint(hexc('#d7d9c2')))
    return an


# ------------------------------------------------------------------------------------------- pinfish
def pinfish(S, cell):
    an = Animal('fish_pinfish', 0.18, cell, S)
    b = Body(top=[(0, 0), (0.03, 0.04), (0.08, 0.085), (0.18, 0.14), (0.30, 0.165), (0.43, 0.155), (0.58, 0.105), (0.70, 0.052), (0.78, 0.04)],
             bot=[(0, 0), (0.03, -0.03), (0.08, -0.07), (0.18, -0.125), (0.30, -0.155), (0.43, -0.15), (0.57, -0.10), (0.69, -0.05), (0.78, -0.037)],
             wid=[(0, 0), (0.03, 0.024), (0.10, 0.048), (0.25, 0.06), (0.45, 0.052), (0.65, 0.025), (0.78, 0.011)])

    def paint(c):
        col = ramp(c.V, [(0, hexc('#6c7b4e')), (0.22, hexc('#a6ae88')), (0.6, hexc('#cdd4c6')), (1, hexc('#eef0e8'))])
        cz = np.cos(2 * PI * c.Y / 0.017)
        fl = sstep(0.06, 0.16, c.V) * sstep(0.86, 0.72, c.V)
        col = mix(col, hexc('#dcc040'), 0.6 * sstep(0.35, 0.8, cz) * fl)
        col = mix(col, hexc('#86bcd8'), 0.5 * sstep(0.35, 0.8, -cz) * fl)
        bm = bars(c.X, [0.30, 0.39, 0.48, 0.57, 0.66, 0.74], 0.036, soft=0.014) * sstep(0.9, 0.5, c.V)
        col = mix(col, hexc('#4b5638'), 0.28 * bm)
        col = mix(col, BLACK, 0.92 * sstep(0.024, 0.014, np.hypot(c.X - 0.243, c.Y - 0.058)))
        return skin(c, col, pitch=0.020, head=0.21, gill=(0.225, 0.0, 0.06, 0.10), mouth=(0.03, -0.012, 0.0),
                    eye=(0.09, 0.045, 0.023), rough=0.40, metal=0.3)

    b.warp = 0.8
    an.body(b, paint, rings=26, around=16)
    fy = fin_paint(hexc('#c9bb62'), hexc('#ddd49a'), nrays=12)
    fp = dict(dorsal=fy, anal=fy, caudal=fin_paint(hexc('#c5b860'), hexc('#a9a67c'), nrays=16), pectoral=fin_paint(hexc('#b9bca4'), hexc('#d0d3be'), rays=0.12), pelvic=fy)
    _std_fins(an, b,
              dorsal=[(0.24, 0.245, 0.03), (0.29, 0.31, 0.075), (0.38, 0.41, 0.065), (0.48, 0.51, 0.055), (0.58, 0.62, 0.06), (0.66, 0.70, 0.04), (0.70, 0.72, 0.01)],
              anal=[(0.50, 0.505, 0.02), (0.54, 0.57, 0.055), (0.62, 0.67, 0.045), (0.68, 0.70, 0.01)],
              tail=fork((1.0, 0.15), (1.0, -0.15), (0.895, 0.0)),
              pect=((0.24, -0.03), pec(0.156, 0.043, 0.028, n=4), 58, 32),
              pelv=((0.29, -0.145), fan(0.10, 0.04, 0.025, n=2), 72, 55), paints=fp)
    an.eye((0.09, 0.045), 0.023, eye_paint(hexc('#cfc890')))
    return an


# ------------------------------------------------------------------------------------------- scaled sardine
def scaled_sardine(S, cell):
    an = Animal('fish_scaled_sardine', 0.12, cell, S, main_frac=0.72)
    b = Body(top=[(0, 0), (0.04, 0.03), (0.12, 0.065), (0.28, 0.09), (0.45, 0.085), (0.62, 0.055), (0.76, 0.03), (0.82, 0.027)],
             bot=[(0, 0), (0.04, -0.035), (0.12, -0.085), (0.28, -0.13), (0.42, -0.13), (0.58, -0.09), (0.72, -0.04), (0.82, -0.027)],
             wid=[(0, 0), (0.04, 0.018), (0.12, 0.035), (0.3, 0.042), (0.5, 0.036), (0.7, 0.018), (0.82, 0.008)])

    def paint(c):
        col = ramp(c.V, [(0, hexc('#1e3b4c')), (0.14, hexc('#2f5b6e')), (0.24, hexc('#cdd7dc')), (1.0, hexc('#f3f6f7'))])
        streak = (0.5 + 0.5 * np.cos(2 * PI * c.S / 0.012)) * sstep(0.28, 0.16, c.V)
        col = col * (1 - 0.2 * streak)[..., None]
        col = mix(col, hexc('#22303a'), 0.8 * sstep(0.014, 0.007, np.hypot(c.X - 0.245, c.Y - 0.035)))
        return skin(c, col, pitch=0.036, scale_h=0.5, rim_dark=0.08, head=0.22, gill=(0.225, -0.01, 0.06, 0.09),
                    mouth=(0.04, 0.012, 0.0), eye=(0.085, 0.012, 0.026), rough=0.26, metal=0.8)

    an.body(b, paint, rings=14, around=8, x1=0.02)
    ft = fin_paint(hexc('#b9b88a'), hexc('#6d7068'), nrays=12)
    fc = fin_paint(hexc('#b4bcbc'), hexc('#d5dada'), nrays=8)
    A, B = dfin(b, [(0.40, 0.435, 0.085), (0.52, 0.535, 0.02)])
    an.median('dorsal', A, B, fc, weight=1.0)
    A, B = afin(b, [(0.66, 0.69, 0.03), (0.76, 0.77, 0.006)])
    an.median('anal', A, B, fc, weight=0.8)
    A, B = cfin(b, [(1.0, 0.13), (0.90, 0.0), (1.0, -0.13)])
    an.median('caudal', A, B, ft, g_tip=0.0, weight=1.2)
    an.paired('pectoral', (0.25, -0.085), *fan(0.12, 0.03, 0.02, n=2), fc, sweep=72, droop=40, hint='y', weight=0.6)
    an.eye((0.085, 0.012), 0.026, eye_paint(hexc('#dfe3e0')), k=4, center=False, bulge=0.0, sink=-0.2)
    return an


# ------------------------------------------------------------------------------------------- lanternfish
def lanternfish(S, cell):
    an = Animal('fish_lanternfish', 0.08, cell, S)
    b = Body(top=[(0, 0), (0.015, 0.045), (0.05, 0.085), (0.12, 0.115), (0.22, 0.12), (0.38, 0.10), (0.55, 0.07), (0.70, 0.042), (0.80, 0.03), (0.84, 0.028)],
             bot=[(0, 0), (0.015, -0.03), (0.05, -0.07), (0.12, -0.105), (0.22, -0.115), (0.38, -0.10), (0.55, -0.07), (0.70, -0.04), (0.80, -0.028), (0.84, -0.026)],
             wid=[(0, 0), (0.02, 0.03), (0.08, 0.055), (0.2, 0.062), (0.4, 0.05), (0.62, 0.028), (0.84, 0.01)])
    px = list(np.linspace(0.17, 0.78, 9))
    pts = [(float(x), float(b.bot(x)) * 0.70) for x in px]

    def paint(c):
        col = ramp(c.V, [(0, hexc('#15131a')), (0.3, hexc('#2a2a36')), (0.68, hexc('#555a6a')), (1, hexc('#30323e'))])
        for (x, y) in pts:
            d = np.hypot(c.X - x, c.Y - y)
            col = mix(col, hexc('#0c0c10'), 0.7 * sstep(0.022, 0.013, d))
        return skin(c, col, pitch=0.030, scale_h=0.5, rim_dark=0.14, head=0.26, gill=(0.27, 0.0, 0.08, 0.10),
                    mouth=(0.12, -0.035, 0.0), eye=(0.095, 0.035, 0.04), rough=0.34, metal=0.6)

    an.body(b, paint, rings=18, around=12)
    fd = fin_paint(hexc('#4a4852'), hexc('#8a8894'), nrays=10)
    fp = dict(dorsal=fd, anal=fd, caudal=fin_paint(hexc('#3c3a44'), hexc('#77757f'), nrays=14), pectoral=fd, pelvic=fd)
    _std_fins(an, b,
              dorsal=[(0.40, 0.405, 0.02), (0.44, 0.47, 0.085), (0.52, 0.56, 0.04), (0.56, 0.575, 0.008)],
              anal=[(0.52, 0.525, 0.012), (0.56, 0.59, 0.06), (0.66, 0.70, 0.03), (0.70, 0.715, 0.006)],
              tail=fork((1.0, 0.11), (1.0, -0.11), (0.915, 0.0)),
              pect=((0.25, -0.05), fan(0.16, 0.04, 0.02, n=2), 72, 30),
              pelv=((0.40, -0.098), fan(0.08, 0.03, 0.015, n=2), 72, 55), paints=fp)
    an.eye((0.095, 0.035), 0.042, eye_paint(hexc('#3a4658'), pupil=0.66, ring=hexc('#7f95ac')))

    def dot(c):
        col = mix(hexc('#cfeeff'), hexc('#2c4660'), sstep(0.25, 0.8, c.R))
        return dict(col=col, h=None, rough=0.2, metal=0.0)
    an.dots('photophore', pts, 0.010, dot)
    return an


SPECIES = [sergeant_major, yellowtail_snapper, french_grunt, blue_tang, stoplight_parrotfish, queen_angelfish,
           spadefish, lookdown, pinfish, scaled_sardine, lanternfish]
# atlas cells in 2048 space: 3 columns x 4 rows
CELLS = [(c * 682, r * 512, 682, 512) for r in range(4) for c in range(3)]
HAS_FAR = True      # every fish here also gets a cheap `<name>_far` shape
BUDGET = {'default': (600, 1500), 'fish_scaled_sardine': (120, 420)}
