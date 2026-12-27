"""Group A: small reef and schooling fish (250 to 500 triangles, sardine under 150). One shared 2048 atlas."""
import numpy as np
from .core import Animal, Body
from .paint import hexc, sstep, mix, ramp, fbm, cells, seg_dist, path_dist, fin_paint, eye_paint, PI
from .parts import dfin, afin, cfin, fork, fan, pec, skin, countershade, bars, fish_head_disp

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
    b = Body(top=[(0, -0.004), (0.03, 0.058), (0.08, 0.122), (0.16, 0.176), (0.28, 0.208), (0.40, 0.210), (0.55, 0.170), (0.68, 0.088), (0.74, 0.048), (0.78, 0.045)],
             bot=[(0, -0.010), (0.03, -0.038), (0.08, -0.088), (0.18, -0.162), (0.30, -0.210), (0.42, -0.214), (0.55, -0.170), (0.66, -0.088), (0.73, -0.048), (0.78, -0.043)],
             wid=[(0, 0.008), (0.03, 0.030), (0.10, 0.060), (0.25, 0.078), (0.45, 0.070), (0.65, 0.034), (0.78, 0.012)])
    jaw = [(0.0, -0.006), (0.022, -0.012), (0.044, -0.020)]
    b.disp = fish_head_disp(jaw, eye=(0.085, 0.042, 0.025), gill_x=(0.225, 0.0, 0.12), depth=0.0040, width=0.0030)
    centers = [0.265, 0.36, 0.455, 0.55, 0.64]

    def barmask(X, V):
        w = 0.045 * (1 - 0.46 * V)
        m = np.zeros(X.shape)
        for x0 in centers:
            m = np.maximum(m, sstep(w / 2 + 0.006, w / 2 - 0.004, np.abs(X - x0)))
        return m * sstep(0.98, 0.70, V)

    def paint(c):
        yellow, silver, belly = hexc('#f2da2e'), hexc('#d6e0e2'), hexc('#f2f5f4')
        col = ramp(c.V, [(0, hexc('#52605c')), (0.07, yellow * 0.92), (0.32, yellow), (0.48, silver), (1.0, belly)])
        headm = sstep(0.22, 0.11, c.X)
        col = mix(col, ramp(c.V, [(0, hexc('#4d5b64')), (0.4, hexc('#9aaab0')), (1, belly)]), headm * 0.85)
        col = mix(col, BLACK, barmask(c.X, c.V) * 0.96)
        col = mix(col, BLACK, 0.85 * sstep(0.02, 0.008, np.hypot(c.X - 0.255, c.Y + 0.02)))
        return skin(c, col, pitch=0.024, scale_h=0.48, head=0.21, gill=(0.225, 0.0, 0.07, 0.125), mouth=(0.044, -0.020, -0.006),
                    eye=(0.085, 0.042, 0.025), rough=0.30, metal=0.36, cheek_metal=0.45)

    b.warp = 0.8
    an.body(b, paint, rings=26, around=16)

    def dfn(c, out):
        out['col'] = mix(out['col'], BLACK, 0.55 * barmask(c.X, np.zeros_like(c.X)) * (1 - 0.5 * c.Tg))
    fp = dict(dorsal=fin_paint(hexc('#9a9c56'), hexc('#68706c'), fn=dfn, nrays=15), anal=fin_paint(hexc('#8c9496'), hexc('#586268'), nrays=12),
              caudal=fin_paint(hexc('#8a9698'), hexc('#525e64'), nrays=16), pectoral=fin_paint(hexc('#aeb9b6'), hexc('#d0d8d5'), rays=0.14),
              pelvic=fin_paint(hexc('#d5d9d2'), hexc('#aeb6b2')))
    _std_fins(an, b,
              dorsal=[(0.23, 0.235, 0.045), (0.30, 0.31, 0.07), (0.40, 0.42, 0.072), (0.50, 0.53, 0.075), (0.585, 0.655, 0.125), (0.65, 0.715, 0.085), (0.685, 0.715, 0.02)],
              anal=[(0.50, 0.505, 0.04), (0.555, 0.62, 0.12), (0.63, 0.70, 0.08), (0.675, 0.705, 0.02)],
              tail=fork((1.0, 0.165), (1.0, -0.165), (0.885, 0.0)),
              pect=((0.255, -0.02), pec(0.139, 0.065, 0.040, n=4), 58, 32),
              pelv=((0.29, -0.19), fan(0.13, 0.05, 0.03, n=2), 72, 55), paints=fp)
    an.eye((0.085, 0.042), 0.025, eye_paint(hexc('#545850'), pupil=0.66, ring=hexc('#d8dac8'), dark_top=0.3))
    return an


# ------------------------------------------------------------------------------------------- yellowtail snapper
def yellowtail_snapper(S, cell):
    an = Animal('fish_yellowtail_snapper', 0.40, cell, S)
    b = Body(top=[(0, -0.003), (0.04, 0.030), (0.10, 0.064), (0.20, 0.098), (0.32, 0.114), (0.45, 0.098), (0.60, 0.056), (0.68, 0.033), (0.72, 0.029)],
             bot=[(0, -0.007), (0.04, -0.030), (0.10, -0.060), (0.20, -0.094), (0.32, -0.106), (0.45, -0.091), (0.58, -0.055), (0.67, 0.032 * -1), (0.72, -0.028)],
             wid=[(0, 0.006), (0.03, 0.020), (0.10, 0.040), (0.25, 0.052), (0.45, 0.044), (0.62, 0.021), (0.72, 0.010)],
             shear=[(0, 0.014), (0.06, 0.005), (0.12, 0)])
    jaw = [(0.0, -0.004), (0.032, -0.012), (0.068, -0.022)]
    b.disp = fish_head_disp(jaw, eye=(0.098, 0.024, 0.020), gill_x=(0.215, 0.0, 0.072), depth=0.0040, width=0.0028)
    yel = hexc('#fad014')

    def paint(c):
        back, flank, belly = hexc('#4f78a4'), hexc('#d0c6d8'), hexc('#f2eaec')
        col = ramp(c.V, [(0, back * 0.78), (0.26, back), (0.44, flank), (0.76, belly), (1, hexc('#f8f5f4'))])
        d, rid = cells(c.X / 0.031, c.S / 0.031, seed=4)
        spots = sstep(0.30, 0.17, d) * sstep(0.42, 0.26, c.V) * (rid > 0.28) * sstep(0.14, 0.24, c.X)
        col = mix(col, yel, spots * 0.92)
        # luminous mid-lateral yellow stripe starting behind eye and flaring seamlessly across the entire caudal peduncle
        hw = 0.008 + 0.032 * sstep(0.12, 0.72, c.X) ** 1.25
        sy = 0.020 * (1.0 - sstep(0.40, 0.72, c.X))
        st = sstep(hw + 0.005, hw - 0.003, np.abs(c.Y - sy)) * sstep(0.06, 0.12, c.X)
        col = mix(col, yel, st)
        lines = (0.5 + 0.5 * np.cos(2 * PI * c.Y / 0.012)) ** 3
        col = mix(col, yel, 0.28 * lines * sstep(0.48, 0.60, c.V) * sstep(0.94, 0.78, c.V) * sstep(0.18, 0.28, c.X))
        return skin(c, col, pitch=0.016, scale_h=0.45, head=0.20, gill=(0.215, 0.0, 0.055, 0.075), mouth=(0.068, -0.022, -0.004),
                    eye=(0.098, 0.024, 0.020), rough=0.27, metal=0.48, cheek_metal=0.58, lips=hexc('#dfd0d4'))

    b.warp = 0.8
    an.body(b, paint, rings=26, around=16)
    fp = dict(dorsal=fin_paint(hexc('#ebd032'), hexc('#f5e488'), nrays=16, rough=0.30),
              anal=fin_paint(hexc('#ede0a4'), hexc('#f6efd0'), nrays=12, rough=0.30),
              caudal=fin_paint(yel, hexc('#f2b60c'), nrays=20, rough=0.28),
              pectoral=fin_paint(hexc('#ccbEC6'), hexc('#e6dce0'), rays=0.14, nrays=13),
              pelvic=fin_paint(hexc('#f0e8be'), hexc('#f7f2dc')))
    _std_fins(an, b,
              dorsal=[(0.26, 0.265, 0.032), (0.32, 0.34, 0.060), (0.42, 0.44, 0.050), (0.52, 0.54, 0.042), (0.60, 0.635, 0.044), (0.635, 0.655, 0.012)],
              anal=[(0.47, 0.475, 0.02), (0.51, 0.54, 0.056), (0.58, 0.62, 0.040), (0.62, 0.645, 0.01)],
              tail=fork((1.0, 0.178), (0.99, -0.168), (0.795, 0.0), belly=0.26),
              pect=((0.215, -0.02), pec(0.142, 0.043, 0.028, n=4), 58, 32),
              pelv=((0.26, -0.095), fan(0.092, 0.04, 0.025, n=2), 72, 55), paints=fp)
    an.eye((0.098, 0.024), 0.020, eye_paint(hexc('#7a4e32'), pupil=0.66, ring=hexc('#f5d878'), dark_top=0.3))
    return an


# ------------------------------------------------------------------------------------------- french grunt
def french_grunt(S, cell):
    an = Animal('fish_french_grunt', 0.20, cell, S)
    b = Body(top=[(0, -0.004), (0.04, 0.048), (0.10, 0.100), (0.20, 0.152), (0.32, 0.172), (0.45, 0.155), (0.60, 0.098), (0.72, 0.046), (0.79, 0.038)],
             bot=[(0, -0.009), (0.04, -0.030), (0.10, -0.066), (0.22, -0.115), (0.35, -0.130), (0.50, -0.115), (0.63, -0.070), (0.72, -0.039), (0.79, -0.035)],
             wid=[(0, 0.007), (0.03, 0.028), (0.10, 0.055), (0.25, 0.068), (0.45, 0.058), (0.65, 0.028), (0.79, 0.011)])
    jaw = [(0.0, -0.006), (0.03, -0.016), (0.062, -0.026)]
    b.disp = fish_head_disp(jaw, eye=(0.095, 0.040, 0.029), gill_x=(0.235, 0.0, 0.098), depth=0.0042, width=0.0030)
    yel = hexc('#f8be0c')

    def paint(c):
        col = ramp(c.V, [(0, hexc('#7b94a8')), (0.20, hexc('#c4d8e4')), (0.72, hexc('#e4eef4')), (1.0, hexc('#f4f5ef'))])
        up = sstep(0.36, 0.64, 0.5 + 0.5 * np.cos(2 * PI * c.Y / 0.025))
        lo = sstep(0.36, 0.64, 0.5 + 0.5 * np.cos(2 * PI * (c.Y - 0.44 * c.X) / 0.023))
        m = sstep(0.022, 0.042, c.Y)
        st = mix(lo, up, m)
        col = mix(col, yel, st * 0.94 * sstep(0.95, 0.78, c.V))
        col = mix(col, yel, 0.32 * sstep(0.72, 0.92, c.V))
        return skin(c, col, pitch=0.019, scale_h=0.46, head=0.22, gill=(0.235, 0.0, 0.065, 0.10), mouth=(0.062, -0.026, -0.006),
                    eye=(0.095, 0.040, 0.029), rough=0.29, metal=0.38, cheek_metal=0.46, lips=hexc('#e8a438'))

    b.warp = 0.8
    an.body(b, paint, rings=26, around=16)
    fy = fin_paint(hexc('#eec424'), hexc('#f6dc6c'), nrays=15, rough=0.30)
    fp = dict(dorsal=fy, anal=fy, caudal=fin_paint(hexc('#e8bc1e'), hexc('#dfc658'), nrays=17, rough=0.30),
              pectoral=fin_paint(hexc('#dec868'), hexc('#eee0a0'), rays=0.14), pelvic=fy)
    _std_fins(an, b,
              dorsal=[(0.25, 0.255, 0.04), (0.31, 0.33, 0.075), (0.40, 0.42, 0.065), (0.50, 0.52, 0.05), (0.56, 0.59, 0.065), (0.66, 0.70, 0.05), (0.70, 0.72, 0.012)],
              anal=[(0.52, 0.525, 0.03), (0.56, 0.60, 0.085), (0.63, 0.68, 0.05), (0.67, 0.69, 0.012)],
              tail=fork((1.0, 0.145), (1.0, -0.135), (0.892, 0.0)),
              pect=((0.245, -0.03), pec(0.139, 0.050, 0.032, n=4), 58, 32),
              pelv=((0.29, -0.115), fan(0.11, 0.045, 0.03, n=2), 72, 55), paints=fp)
    an.eye((0.095, 0.040), 0.029, eye_paint(hexc('#5c5844'), pupil=0.68, ring=hexc('#ece09e'), dark_top=0.3))
    return an


# ------------------------------------------------------------------------------------------- blue tang
def blue_tang(S, cell):
    an = Animal('fish_blue_tang', 0.25, cell, S)
    b = Body(top=[(0, -0.002), (0.02, 0.024), (0.05, 0.074), (0.09, 0.152), (0.14, 0.225), (0.24, 0.280), (0.38, 0.285), (0.54, 0.235), (0.67, 0.140), (0.76, 0.056), (0.82, 0.044)],
             bot=[(0, -0.006), (0.02, -0.016), (0.05, -0.036), (0.10, -0.086), (0.17, -0.146), (0.28, -0.190), (0.42, -0.200), (0.56, -0.165), (0.68, -0.100), (0.76, -0.049), (0.82, -0.041)],
             wid=[(0, 0.006), (0.03, 0.022), (0.10, 0.050), (0.25, 0.062), (0.45, 0.055), (0.68, 0.026), (0.82, 0.011)])
    jaw = [(0.0, -0.004), (0.016, -0.008), (0.032, -0.013)]
    b.disp = fish_head_disp(jaw, eye=(0.115, 0.116, 0.021), gill_x=(0.20, 0.03, 0.105), depth=0.0034, width=0.0024)
    blue, dark = hexc('#3b76e6'), hexc('#244cb8')

    def paint(c):
        col = ramp(c.V, [(0, dark), (0.42, blue), (0.85, hexc('#4984eb')), (1.0, hexc('#5892f0'))])
        w = fbm(c.X * 14, c.Y * 14, 3, seed=2)
        lines = (0.5 + 0.5 * np.cos(2 * PI * (c.Y / 0.0115 + 0.65 * w))) ** 2
        col = col * (1 - 0.24 * lines * sstep(0.14, 0.22, c.X))[..., None]
        col = mix(col, hexc('#72a8f6'), 0.42 * sstep(0.17, 0.05, c.X))
        sp = sstep(1.0, 0.50, np.hypot((c.X - 0.772) / 0.026, (c.Y - 0.003) / 0.009))
        col = mix(col, hexc('#ffe848'), sp)
        return skin(c, col, pitch=0.009, scale_h=0.28, rim_dark=0.05, var=0.03, head=0.20, gill=(0.20, 0.03, 0.05, 0.11),
                    mouth=(0.032, -0.013, -0.004), eye=(0.115, 0.116, 0.021), rough=0.36, metal=0.14, lips=hexc('#2346a8'))

    b.warp = 0.8
    an.body(b, paint, rings=26, around=16)
    fb = fin_paint(hexc('#2f66d8'), hexc('#4884ec'), tip=hexc('#8ce0ff'), tipw=0.16, nrays=24, rough=0.32)
    fp = dict(dorsal=fb, anal=fb, caudal=fin_paint(hexc('#326ad8'), hexc('#4e88ec'), tip=hexc('#8ce0ff'), tipw=0.13, nrays=18, rough=0.32),
              pectoral=fin_paint(hexc('#467ee2'), hexc('#8ebaf4'), rays=0.15), pelvic=fin_paint(hexc('#366ed8'), hexc('#689ef0')))
    _std_fins(an, b,
              dorsal=[(0.15, 0.155, 0.02), (0.22, 0.24, 0.055), (0.35, 0.37, 0.062), (0.50, 0.53, 0.068), (0.64, 0.69, 0.08), (0.72, 0.775, 0.065), (0.765, 0.79, 0.012)],
              anal=[(0.36, 0.365, 0.015), (0.42, 0.44, 0.055), (0.54, 0.57, 0.062), (0.65, 0.70, 0.075), (0.72, 0.775, 0.06), (0.765, 0.79, 0.012)],
              tail=fork((1.0, 0.160), (1.0, -0.160), (0.918, 0.0), belly=0.24),
              pect=((0.21, 0.0), pec(0.131, 0.058, 0.032, n=4), 58, 32),
              pelv=((0.25, -0.168), fan(0.09, 0.035, 0.02, n=2), 74, 55), paints=fp)
    an.eye((0.115, 0.116), 0.021, eye_paint(hexc('#6a6234'), pupil=0.64, ring=hexc('#e6d86c'), dark_top=0.3))
    return an


# ------------------------------------------------------------------------------------------- stoplight parrotfish
def stoplight_parrotfish(S, cell):
    an = Animal('fish_stoplight_parrotfish', 0.40, cell, S)
    b = Body(top=[(0, -0.002), (0.02, 0.054), (0.06, 0.102), (0.14, 0.142), (0.28, 0.158), (0.45, 0.150), (0.62, 0.105), (0.74, 0.060), (0.80, 0.054)],
             bot=[(0, -0.010), (0.02, -0.044), (0.06, -0.085), (0.14, -0.120), (0.28, -0.140), (0.45, -0.135), (0.62, -0.095), (0.74, -0.056), (0.80, -0.051)],
             wid=[(0, 0.010), (0.02, 0.035), (0.08, 0.060), (0.22, 0.075), (0.45, 0.068), (0.66, 0.035), (0.80, 0.016)])
    jaw = [(0.0, -0.006), (0.018, -0.011), (0.036, -0.016)]
    b.disp = fish_head_disp(jaw, eye=(0.10, 0.062, 0.018), gill_x=(0.25, 0.0, 0.098), depth=0.0040, width=0.0028)
    yel, pink = hexc('#ffe428'), hexc('#f47c88')

    def paint(c):
        col = ramp(c.V, [(0, hexc('#137882')), (0.35, hexc('#26ad8e')), (0.78, hexc('#4cc6a4')), (1, hexc('#8adbc0'))])
        col = mix(col, hexc('#2298a8'), 0.52 * sstep(0.24, 0.14, c.X))
        d1, _ = path_dist(c.X, c.Y, [(0.012, -0.012), (0.09, 0.012), (0.17, 0.0), (0.235, -0.035)])
        col = mix(col, pink, sstep(0.014, 0.007, d1))
        d2, _ = path_dist(c.X, c.Y, [(0.02, 0.03), (0.07, 0.085), (0.13, 0.115)])
        col = mix(col, pink, 0.82 * sstep(0.011, 0.005, d2))
        # fused white-ivory parrotfish dental beak tip
        col = mix(col, hexc('#f6efe0'), 0.88 * sstep(0.024, 0.009, c.X) * sstep(0.024, 0.008, np.abs(c.Y + 0.006)))
        col = mix(col, yel, sstep(0.019, 0.010, np.hypot(c.X - 0.258, c.Y - 0.068)))
        col = mix(col, yel, sstep(0.742, 0.764, c.X) * sstep(0.95, 0.2, np.abs(c.V - 0.5) * 2))
        return skin(c, col, pitch=0.038, scale_h=0.75, rim_dark=0.14, var=0.09, rim_col=hexc('#8c3c48'), head=0.235, nstr=3.1,
                    gill=(0.25, 0.0, 0.065, 0.10), mouth=(0.036, -0.016, -0.006), eye=(0.10, 0.062, 0.018), rough=0.33, metal=0.14)

    b.warp = 0.8
    an.body(b, paint, rings=26, around=16)

    def tailfn(c, out):
        out['col'] = ramp(c.Tg, [(0, yel), (0.28, hexc('#f8c224')), (0.50, hexc('#f48828')), (0.70, hexc('#22a4b4')), (1, hexc('#1c60c0'))]) * (out['col'].mean(-1, keepdims=True) / 0.5).clip(0.78, 1.12)
    dcol = [(0, hexc('#ee886c')), (0.35, hexc('#34b89c')), (0.8, hexc('#288ed4')), (1, hexc('#247ce4'))]

    def dorsfn(c, out):
        out['col'] = ramp(c.Tg, dcol) * (out['col'].mean(-1, keepdims=True) / 0.45).clip(0.8, 1.12)
    fp = dict(dorsal=fin_paint(hexc('#3ab59a'), fn=dorsfn, nrays=20, rough=0.32), anal=fin_paint(hexc('#3ab59a'), fn=dorsfn, nrays=14, rough=0.32),
              caudal=fin_paint(hexc('#808080'), hexc('#808080'), fn=tailfn, nrays=16, rough=0.30),
              pectoral=fin_paint(hexc('#38a294'), hexc('#82d0be'), rays=0.14), pelvic=fin_paint(hexc('#54c2aa'), hexc('#389ed4')))
    _std_fins(an, b,
              dorsal=[(0.24, 0.245, 0.03), (0.30, 0.31, 0.045), (0.42, 0.43, 0.045), (0.54, 0.55, 0.045), (0.64, 0.66, 0.05), (0.70, 0.735, 0.045), (0.73, 0.745, 0.01)],
              anal=[(0.52, 0.525, 0.02), (0.56, 0.575, 0.042), (0.64, 0.67, 0.045), (0.70, 0.73, 0.035), (0.725, 0.74, 0.008)],
              tail=fork((1.0, 0.155), (1.0, -0.155), (0.910, 0.0), belly=0.2),
              pect=((0.24, -0.01), pec(0.139, 0.058, 0.036, n=4), 58, 32),
              pelv=((0.28, -0.125), fan(0.10, 0.04, 0.025, n=2), 72, 55), paints=fp)
    an.eye((0.10, 0.062), 0.018, eye_paint(hexc('#a84e24'), pupil=0.62, ring=hexc('#f4983c'), dark_top=0.25))
    return an


# ------------------------------------------------------------------------------------------- queen angelfish
def queen_angelfish(S, cell):
    an = Animal('fish_queen_angelfish', 0.35, cell, S)
    b = Body(top=[(0, -0.002), (0.025, 0.066), (0.07, 0.152), (0.15, 0.226), (0.28, 0.272), (0.43, 0.270), (0.56, 0.220), (0.67, 0.118), (0.73, 0.054), (0.77, 0.047)],
             bot=[(0, -0.008), (0.025, -0.046), (0.07, -0.116), (0.15, -0.196), (0.28, -0.255), (0.43, -0.260), (0.56, -0.210), (0.67, -0.114), (0.73, -0.054), (0.77, -0.047)],
             wid=[(0, 0.007), (0.03, 0.025), (0.10, 0.050), (0.25, 0.060), (0.45, 0.052), (0.65, 0.024), (0.77, 0.011)])
    jaw = [(0.0, -0.004), (0.015, -0.008), (0.030, -0.013)]
    b.disp = fish_head_disp(jaw, eye=(0.085, 0.068, 0.021), gill_x=(0.215, -0.01, 0.125), depth=0.0035, width=0.0024)
    yel, eblue = hexc('#f8ce24'), hexc('#2ea0ff')
    crown = (0.116, 0.172)

    def paint(c):
        col = ramp(c.V, [(0, hexc('#226aa8')), (0.4, hexc('#3098be')), (1.0, hexc('#3886c6'))])
        col = mix(col, hexc('#ecb824'), sstep(0.24, 0.12, c.X))                       # golden-yellow face
        col = mix(col, hexc('#2454d4'), sstep(0.045, 0.015, c.X))                     # electric-blue lips and chin
        col = mix(col, hexc('#2454d4'), 0.82 * sstep(0.10, 0.03, c.X) * sstep(0.75, 0.95, c.V))
        dc = np.hypot(c.X - crown[0], c.Y - crown[1])
        col = mix(col, eblue, sstep(0.046, 0.037, dc))
        col = mix(col, hexc('#0b1c68'), sstep(0.034, 0.027, dc))
        sp, _ = cells(c.X / 0.011, c.Y / 0.011, seed=8)
        col = mix(col, eblue, 0.88 * sstep(0.26, 0.12, sp) * sstep(0.028, 0.020, dc))
        col = mix(col, hexc('#2250d8'), sstep(0.03, 0.02, np.hypot(c.X - 0.235, c.Y + 0.04)))  # pectoral base blotch
        out = skin(c, col, pitch=0.031, scale_h=0.55, rim_dark=0.18, var=0.06, rim_col=yel, head=0.21,
                   gill=(0.215, -0.01, 0.06, 0.13), mouth=(0.030, -0.013, -0.004), eye=(0.085, 0.068, 0.021), rough=0.33, metal=0.12)
        return out

    b.warp = 0.8
    an.body(b, paint, rings=26, around=16)

    def dfn(c, out):
        shade = (out['col'].mean(-1, keepdims=True) / 0.5).clip(0.8, 1.12)
        colr = ramp(c.Tg, [(0, hexc('#3696ac')), (0.45, hexc('#d2be32')), (0.74, hexc('#f6bc22')), (0.87, eblue), (1, hexc('#2682ff'))])
        out['col'] = colr * shade
    fy = fin_paint(yel, hexc('#fae052'), rays=0.16, rough=0.30)
    fp = dict(dorsal=fin_paint(hexc('#808080'), hexc('#808080'), fn=dfn, nrays=24, rough=0.30),
              anal=fin_paint(hexc('#808080'), hexc('#808080'), fn=dfn, nrays=20, rough=0.30),
              caudal=fin_paint(yel, hexc('#fadc42'), nrays=16, rough=0.30), pectoral=fy, pelvic=fy)
    _std_fins(an, b,
              dorsal=[(0.19, 0.195, 0.025), (0.30, 0.32, 0.05), (0.42, 0.46, 0.07), (0.52, 0.60, 0.11), (0.60, 0.80, 0.21), (0.66, 1.02, 0.17), (0.70, 0.80, 0.07), (0.735, 0.78, 0.02)],
              anal=[(0.40, 0.405, 0.02), (0.46, 0.49, 0.06), (0.53, 0.61, 0.11), (0.60, 0.80, 0.20), (0.66, 1.01, 0.16), (0.70, 0.80, 0.07), (0.735, 0.78, 0.02)],
              tail=[(0.925, 0.105), (0.948, 0.052), (0.954, 0.0), (0.948, -0.052), (0.925, -0.105)],
              pect=((0.235, -0.04), pec(0.125, 0.058, 0.032, n=4), 58, 32),
              pelv=((0.26, -0.238), fan(0.15, 0.035, 0.02, n=2), 76, 60), paints=fp)
    an.eye((0.085, 0.068), 0.021, eye_paint(hexc('#a67c22'), pupil=0.64, ring=hexc('#3692ff'), dark_top=0.25))
    return an


# ------------------------------------------------------------------------------------------- atlantic spadefish
def spadefish(S, cell):
    an = Animal('fish_spadefish', 0.40, cell, S)
    b = Body(top=[(0, -0.002), (0.02, 0.060), (0.06, 0.150), (0.13, 0.240), (0.25, 0.300), (0.40, 0.310), (0.55, 0.250), (0.68, 0.128), (0.75, 0.058), (0.80, 0.048)],
             bot=[(0, -0.008), (0.02, -0.042), (0.06, -0.102), (0.14, -0.190), (0.26, -0.265), (0.40, -0.285), (0.55, -0.230), (0.68, -0.118), (0.75, -0.056), (0.80, -0.046)],
             wid=[(0, 0.006), (0.03, 0.030), (0.10, 0.055), (0.25, 0.066), (0.45, 0.056), (0.66, 0.026), (0.80, 0.012)])
    jaw = [(0.0, -0.004), (0.016, -0.008), (0.032, -0.014)]
    b.disp = fish_head_disp(jaw, eye=(0.085, 0.068, 0.021), gill_x=(0.21, -0.01, 0.125), depth=0.0034, width=0.0024)
    cs = [0.085, 0.245, 0.385, 0.525, 0.675, 0.775]
    ws = [0.035, 0.055, 0.04, 0.07, 0.05, 0.03]
    dark = hexc('#222628')

    def barmask(X, V):
        m = np.zeros(X.shape)
        for k, x0 in enumerate(cs):
            v = sstep(ws[k] / 2 + 0.01, ws[k] / 2 - 0.006, np.abs(X - x0))
            if k == 2:
                v = v * sstep(0.62, 0.45, V)
            m = np.maximum(m, v)
        return m

    def paint(c):
        col = ramp(c.V, [(0, hexc('#858b88')), (0.28, hexc('#ced3cf')), (0.75, hexc('#e6eae6')), (1, hexc('#f0f2ee'))])
        col = mix(col, dark, 0.85 * barmask(c.X, c.V))
        return skin(c, col, pitch=0.016, scale_h=0.48, head=0.20, gill=(0.21, -0.01, 0.06, 0.13), mouth=(0.032, -0.014, -0.004),
                    eye=(0.085, 0.068, 0.021), rough=0.28, metal=0.48, cheek_metal=0.55)

    b.warp = 0.8
    an.body(b, paint, rings=26, around=16)

    def ffn(c, out):
        out['col'] = mix(out['col'], dark, 0.55 * barmask(c.X, np.zeros_like(c.X)))
    fd = fin_paint(hexc('#44484a'), hexc('#6c7274'), fn=ffn, nrays=18, rough=0.32)
    fp = dict(dorsal=fd, anal=fd, caudal=fin_paint(hexc('#7c8282'), hexc('#484e50'), nrays=16, rough=0.32),
              pectoral=fin_paint(hexc('#a6aca8'), hexc('#c6cbc4'), rays=0.14), pelvic=fin_paint(hexc('#2e3234'), hexc('#484c4e')))
    A, B = dfin(b, [(0.27, 0.275, 0.012), (0.33, 0.345, 0.04), (0.40, 0.42, 0.03), (0.45, 0.46, 0.01)])
    an.median('dorsal1', A, B, fin_paint(hexc('#5a5e5c'), hexc('#7a7e7a'), nrays=5), weight=0.6)
    _std_fins(an, b,
              dorsal=[(0.46, 0.465, 0.02), (0.49, 0.56, 0.10), (0.52, 0.69, 0.31), (0.56, 0.68, 0.11), (0.63, 0.72, 0.06), (0.72, 0.77, 0.035), (0.77, 0.79, 0.01)],
              anal=[(0.50, 0.505, 0.02), (0.52, 0.58, 0.09), (0.55, 0.69, 0.27), (0.59, 0.68, 0.10), (0.65, 0.72, 0.055), (0.73, 0.77, 0.03), (0.77, 0.79, 0.01)],
              tail=fork((1.0, 0.165), (1.0, -0.165), (0.925, 0.0), belly=0.25),
              pect=((0.23, -0.05), pec(0.085, 0.043, 0.028, n=4), 58, 32),
              pelv=((0.27, -0.258), fan(0.13, 0.04, 0.02, n=2), 76, 60), paints=fp)
    an.eye((0.085, 0.068), 0.021, eye_paint(hexc('#5e5c4c'), pupil=0.64, ring=hexc('#cccab4'), dark_top=0.3))
    return an


# ------------------------------------------------------------------------------------------- lookdown
def lookdown(S, cell):
    an = Animal('fish_lookdown', 0.30, cell, S)
    # Selene vomer: razor-thin mirror-silver rhomboid disc, low underslung chin rising up a steep straight/concave
    # forehead slope to a high sharp crown, flat chest keel, and long sweeping dorsal & anal filament lobes
    b = Body(top=[(0, -0.072), (0.022, -0.010), (0.055, 0.088), (0.095, 0.205), (0.145, 0.316), (0.205, 0.364), (0.29, 0.346), (0.44, 0.245), (0.60, 0.125), (0.72, 0.044), (0.79, 0.020)],
             bot=[(0, -0.082), (0.025, -0.105), (0.08, -0.132), (0.18, -0.156), (0.29, -0.162), (0.42, -0.126), (0.56, -0.070), (0.70, -0.022), (0.79, -0.014)],
             wid=[(0, 0.005), (0.025, 0.013), (0.10, 0.023), (0.24, 0.027), (0.44, 0.022), (0.64, 0.012), (0.79, 0.006)],
             etop=[(0, 1.8), (0.18, 1.62), (0.6, 1.60), (0.79, 1.9)],
             ebot=[(0, 1.8), (0.20, 1.52), (0.6, 1.58), (0.79, 1.9)],
             shear=[(0, 0.012), (0.08, 0.004), (0.16, 0)])
    jaw = [(0.0, -0.076), (0.028, -0.086), (0.056, -0.098)]
    b.disp = fish_head_disp(jaw, eye=(0.098, 0.068, 0.023), gill_x=(0.205, 0.02, 0.145), depth=0.0030, width=0.0024, brow=0.0014, socket=0.0016)

    def paint(c):
        col = ramp(c.V, [(0, hexc('#465f70')), (0.13, hexc('#aebfc8')), (0.36, hexc('#dce6ec')), (0.76, hexc('#edf3f5')), (1.0, hexc('#f4f7f8'))])
        # subtle pearlescent aqua-champagne interference bands down the mirror flank
        tint = fbm(c.X * 5, c.Y * 9, 3, seed=6)
        col = col * (np.array([1.0, 1.0, 1.0]) + (tint[..., None] - 0.5) * np.array([0.09, 0.04, -0.08]))
        sheen = 0.5 + 0.5 * np.cos(2 * PI * (c.X * 1.3 - 0.15 * c.Y) / 0.12)
        col = col * (0.93 + 0.08 * sheen)[..., None]
        # subtle smoky-olive forehead slope shading so crown never clips white
        crown_sh = sstep(0.24, 0.05, c.X) * sstep(0.26, 0.0, c.V)
        col = mix(col, hexc('#516874'), 0.35 * crown_sh)
        # high-arched anterior lateral line straightening along mid-posterior flank
        ll_y = np.where(c.X < 0.44, 0.09 + 0.095 * np.sin(np.clip((c.X - 0.18) / 0.26, 0, 1) * PI), 0.09 - 0.26 * (c.X - 0.44))
        ll_m = sstep(0.0058, 0.0019, np.abs(c.Y - ll_y)) * sstep(0.19, 0.24, c.X)
        col = mix(col, hexc('#768892'), 0.50 * ll_m)
        return skin(c, col, pitch=None, head=0.20, gill=(0.205, 0.02, 0.056, 0.15), mouth=(0.056, -0.098, -0.076),
                    eye=(0.098, 0.068, 0.023), rough=0.19, metal=0.78, cheek_metal=0.82, noise=0.025, extra_h=-0.28 * ll_m)

    b.warp = 0.8
    an.body(b, paint, rings=26, around=16)
    fs = fin_paint(hexc('#98a8b2'), hexc('#cfd9df'), nrays=16, rays=0.26, rough=0.26)
    fl = fin_paint(hexc('#7e8e98'), hexc('#ccd6dc'), tip=hexc('#485660'), tipw=0.25, nrays=7, rough=0.28)
    A, B = dfin(b, [(0.42, 0.43, 0.020), (0.55, 0.57, 0.016), (0.67, 0.69, 0.013), (0.77, 0.785, 0.006)])
    an.median('dorsal2', A, B, fs, weight=0.8)
    A, B = afin(b, [(0.45, 0.46, 0.018), (0.57, 0.59, 0.015), (0.68, 0.70, 0.012), (0.77, 0.785, 0.005)])
    an.median('anal2', A, B, fs, weight=0.8)
    fp = dict(dorsal=fl, anal=fl, caudal=fin_paint(hexc('#9eadb2'), hexc('#d2dce0'), nrays=18, rough=0.28),
              pectoral=fin_paint(hexc('#aebbc0'), hexc('#d4dfe2'), rays=0.12), pelvic=fs)
    _std_fins(an, b,
              dorsal=[(0.355, 0.46, 0.115), (0.375, 0.79, 0.30), (0.415, 0.49, 0.025)],
              anal=[(0.395, 0.49, 0.085), (0.415, 0.74, 0.21), (0.450, 0.52, 0.020)],
              tail=fork((1.0, 0.185), (1.0, -0.175), (0.855, 0.002), belly=0.18),
              pect=((0.22, -0.02), pec(0.25, 0.048, 0.034, n=4), 72, -4),
              pelv=((0.24, -0.156), fan(0.040, 0.018, 0.012, n=2), 72, 60), paints=fp)
    an.eye((0.098, 0.068), 0.023, eye_paint(hexc('#5e6870'), pupil=0.66, ring=hexc('#e4eaec'), dark_top=0.28))
    return an


# ------------------------------------------------------------------------------------------- pinfish
def pinfish(S, cell):
    an = Animal('fish_pinfish', 0.18, cell, S)
    b = Body(top=[(0, -0.003), (0.03, 0.040), (0.08, 0.086), (0.18, 0.142), (0.30, 0.166), (0.43, 0.155), (0.58, 0.105), (0.70, 0.051), (0.78, 0.039)],
             bot=[(0, -0.008), (0.03, -0.032), (0.08, -0.072), (0.18, -0.125), (0.30, -0.155), (0.43, -0.150), (0.57, -0.100), (0.69, -0.049), (0.78, -0.036)],
             wid=[(0, 0.006), (0.03, 0.024), (0.10, 0.048), (0.25, 0.060), (0.45, 0.052), (0.65, 0.025), (0.78, 0.011)])
    jaw = [(0.0, -0.005), (0.022, -0.011), (0.044, -0.018)]
    b.disp = fish_head_disp(jaw, eye=(0.09, 0.042, 0.023), gill_x=(0.225, 0.0, 0.098), depth=0.0038, width=0.0028)

    def paint(c):
        col = ramp(c.V, [(0, hexc('#647648')), (0.22, hexc('#a8b492')), (0.58, hexc('#d6ded4')), (1, hexc('#f2f4ee'))])
        cz = np.cos(2 * PI * c.Y / 0.016)
        fl = sstep(0.06, 0.16, c.V) * sstep(0.86, 0.72, c.V)
        col = mix(col, hexc('#ebd034'), 0.65 * sstep(0.32, 0.80, cz) * fl)
        col = mix(col, hexc('#7ec0e4'), 0.55 * sstep(0.32, 0.80, -cz) * fl)
        bm = bars(c.X, [0.30, 0.39, 0.48, 0.57, 0.66, 0.74], 0.036, soft=0.014) * sstep(0.9, 0.5, c.V)
        col = mix(col, hexc('#465234'), 0.30 * bm)
        col = mix(col, BLACK, 0.94 * sstep(0.024, 0.014, np.hypot(c.X - 0.243, c.Y - 0.058)))
        return skin(c, col, pitch=0.019, scale_h=0.46, head=0.21, gill=(0.225, 0.0, 0.06, 0.10), mouth=(0.044, -0.018, -0.005),
                    eye=(0.09, 0.042, 0.023), rough=0.27, metal=0.48, cheek_metal=0.56)

    b.warp = 0.8
    an.body(b, paint, rings=26, around=16)
    fy = fin_paint(hexc('#d2c25e'), hexc('#e6dea0'), nrays=14, rough=0.30)
    fp = dict(dorsal=fy, anal=fy, caudal=fin_paint(hexc('#ccbE5c'), hexc('#a8a678'), nrays=16, rough=0.30),
              pectoral=fin_paint(hexc('#c0c4ac'), hexc('#dadcc8'), rays=0.14), pelvic=fy)
    _std_fins(an, b,
              dorsal=[(0.24, 0.245, 0.03), (0.29, 0.31, 0.075), (0.38, 0.41, 0.065), (0.48, 0.51, 0.055), (0.58, 0.62, 0.06), (0.66, 0.70, 0.04), (0.70, 0.72, 0.01)],
              anal=[(0.50, 0.505, 0.02), (0.54, 0.57, 0.055), (0.62, 0.67, 0.045), (0.68, 0.70, 0.01)],
              tail=fork((1.0, 0.15), (1.0, -0.15), (0.892, 0.0)),
              pect=((0.24, -0.03), pec(0.156, 0.043, 0.028, n=4), 58, 32),
              pelv=((0.29, -0.145), fan(0.10, 0.04, 0.025, n=2), 72, 55), paints=fp)
    an.eye((0.09, 0.042), 0.023, eye_paint(hexc('#5c583c'), pupil=0.66, ring=hexc('#ded698'), dark_top=0.3))
    return an


# ------------------------------------------------------------------------------------------- scaled sardine
def scaled_sardine(S, cell):
    an = Animal('fish_scaled_sardine', 0.12, cell, S, main_frac=0.72)
    b = Body(top=[(0, -0.002), (0.04, 0.028), (0.12, 0.064), (0.28, 0.090), (0.45, 0.085), (0.62, 0.054), (0.76, 0.028), (0.82, 0.025)],
             bot=[(0, -0.006), (0.04, -0.036), (0.12, -0.086), (0.28, -0.128), (0.42, -0.128), (0.58, -0.088), (0.72, -0.038), (0.82, -0.025)],
             wid=[(0, 0.005), (0.04, 0.018), (0.12, 0.035), (0.3, 0.042), (0.5, 0.036), (0.7, 0.018), (0.82, 0.008)],
             shear=[(0, 0.012), (0.08, 0.0)])

    def paint(c):
        col = ramp(c.V, [(0, hexc('#17384c')), (0.15, hexc('#2a5c72')), (0.25, hexc('#d4e0e6')), (0.65, hexc('#edf2f4')), (1.0, hexc('#f7f9fa'))])
        streak = (0.5 + 0.5 * np.cos(2 * PI * c.S / 0.012)) * sstep(0.28, 0.16, c.V)
        col = col * (1 - 0.2 * streak)[..., None]
        col = mix(col, hexc('#d8cfa0'), 0.22 * np.exp(-((c.V - 0.23) / 0.05) ** 2) * sstep(0.10, 0.24, c.X))
        col = mix(col, hexc('#1c2a34'), 0.85 * sstep(0.014, 0.007, np.hypot(c.X - 0.245, c.Y - 0.035)))
        return skin(c, col, pitch=0.035, scale_h=0.58, rim_dark=0.09, head=0.22, gill=(0.225, -0.01, 0.06, 0.09),
                    mouth=(0.048, -0.010, -0.002), eye=(0.085, 0.010, 0.026), rough=0.19, metal=0.88, cheek_metal=0.88)

    an.body(b, paint, rings=14, around=8, x1=0.02)
    ft = fin_paint(hexc('#bab88c'), hexc('#686c66'), nrays=12, rough=0.28)
    fc = fin_paint(hexc('#b8c2c4'), hexc('#dce2e2'), nrays=9, rough=0.28)
    A, B = dfin(b, [(0.40, 0.435, 0.085), (0.52, 0.535, 0.02)])
    an.median('dorsal', A, B, fc, weight=1.0)
    A, B = afin(b, [(0.66, 0.69, 0.03), (0.76, 0.77, 0.006)])
    an.median('anal', A, B, fc, weight=0.8)
    A, B = cfin(b, [(1.0, 0.132), (0.895, 0.0), (1.0, -0.132)])
    an.median('caudal', A, B, ft, g_tip=0.0, weight=1.2)
    an.paired('pectoral', (0.25, -0.085), *fan(0.12, 0.03, 0.02, n=2), fc, sweep=72, droop=40, hint='y', weight=0.6)
    an.eye((0.085, 0.010), 0.026, eye_paint(hexc('#5c666c'), pupil=0.66, ring=hexc('#e4eaec'), dark_top=0.25), k=4, center=False, bulge=0.0, sink=-0.2)
    return an


# ------------------------------------------------------------------------------------------- lanternfish
def lanternfish(S, cell):
    an = Animal('fish_lanternfish', 0.08, cell, S)
    b = Body(top=[(0, -0.002), (0.015, 0.045), (0.05, 0.085), (0.12, 0.115), (0.22, 0.120), (0.38, 0.100), (0.55, 0.070), (0.70, 0.042), (0.80, 0.030), (0.84, 0.028)],
             bot=[(0, -0.006), (0.015, -0.032), (0.05, -0.072), (0.12, -0.105), (0.22, -0.115), (0.38, -0.100), (0.55, -0.070), (0.70, -0.040), (0.80, -0.028), (0.84, -0.026)],
             wid=[(0, 0.006), (0.02, 0.030), (0.08, 0.055), (0.2, 0.062), (0.4, 0.050), (0.62, 0.028), (0.84, 0.010)])
    jaw = [(0.0, -0.004), (0.06, -0.020), (0.125, -0.038)]
    b.disp = fish_head_disp(jaw, eye=(0.095, 0.032, 0.041), gill_x=(0.27, 0.0, 0.098), depth=0.0045, width=0.0032)
    px = list(np.linspace(0.17, 0.78, 9))
    pts = [(float(x), float(b.bot(x)) * 0.70) for x in px]

    def paint(c):
        col = ramp(c.V, [(0, hexc('#131218')), (0.3, hexc('#2c2e3c')), (0.66, hexc('#646c80')), (1, hexc('#323644'))])
        for (x, y) in pts:
            d = np.hypot(c.X - x, c.Y - y)
            col = mix(col, hexc('#0a0a0e'), 0.75 * sstep(0.022, 0.013, d))
        return skin(c, col, pitch=0.030, scale_h=0.55, rim_dark=0.14, head=0.26, gill=(0.27, 0.0, 0.08, 0.10),
                    mouth=(0.125, -0.038, -0.004), eye=(0.095, 0.032, 0.041), rough=0.26, metal=0.68, cheek_metal=0.72)

    an.body(b, paint, rings=18, around=12)
    fd = fin_paint(hexc('#4a4854'), hexc('#9290a0'), nrays=11, rough=0.32)
    fp = dict(dorsal=fd, anal=fd, caudal=fin_paint(hexc('#3c3a46'), hexc('#807e8c'), nrays=15, rough=0.32), pectoral=fd, pelvic=fd)
    _std_fins(an, b,
              dorsal=[(0.40, 0.405, 0.02), (0.44, 0.47, 0.085), (0.52, 0.56, 0.04), (0.56, 0.575, 0.008)],
              anal=[(0.52, 0.525, 0.012), (0.56, 0.59, 0.06), (0.66, 0.70, 0.03), (0.70, 0.715, 0.006)],
              tail=fork((1.0, 0.115), (1.0, -0.115), (0.910, 0.0)),
              pect=((0.25, -0.05), fan(0.16, 0.04, 0.02, n=2), 72, 30),
              pelv=((0.40, -0.098), fan(0.08, 0.03, 0.015, n=2), 72, 55), paints=fp)
    an.eye((0.095, 0.032), 0.041, eye_paint(hexc('#2e3c50'), pupil=0.70, ring=hexc('#8aa6c2'), dark_top=0.25))

    def dot(c):
        col = mix(hexc('#d8f4ff'), hexc('#2c4660'), sstep(0.25, 0.8, c.R))
        return dict(col=col, h=None, rough=0.14, metal=0.0)
    an.dots('photophore', pts, 0.010, dot)
    return an


SPECIES = [sergeant_major, yellowtail_snapper, french_grunt, blue_tang, stoplight_parrotfish, queen_angelfish,
           spadefish, lookdown, pinfish, scaled_sardine, lanternfish]
# atlas cells in 2048 space: 3 columns x 4 rows
CELLS = [(c * 682, r * 512, 682, 512) for r in range(4) for c in range(3)]
HAS_FAR = True      # every fish here also gets a cheap `<name>_far` shape
BUDGET = {'default': (600, 1500), 'fish_scaled_sardine': (120, 420)}
