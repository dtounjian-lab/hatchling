"""Group E: the colourful ones of a Florida reef that are met close up (1k to 2.5k triangles). One shared 2048 atlas."""
import numpy as np
from .core import Animal, Body
from .paint import hexc, sstep, mix, ramp, fbm, cells, path_dist, seg_dist, fin_paint, eye_paint, PI
from .parts import dfin, afin, fork, fan, pec, skin, bars, ray_thick, sharkfin, on_back, fish_head_disp
from .species_small import _std_fins
from .species_large import _ray

BLACK = hexc('#121317')


def thread(an, name, pts, w0, paint, weight=0.25):
    """A long filament in the sagittal plane: a strip along pts (x, y), w0 wide at its root and running out to a point."""
    P = np.asarray(pts, float)
    d = np.gradient(P, axis=0)
    n = np.stack([-d[:, 1], d[:, 0]], -1) / np.maximum(np.hypot(d[:, 0], d[:, 1]), 1e-9)[:, None]
    w = w0 * 0.5 * (1 - np.linspace(0, 1, len(P)) ** 1.3 * 0.86)
    an.median(name, [tuple(p) for p in P + n * w[:, None]], [tuple(p) for p in P - n * w[:, None]], paint, rows=1, g_tip=0.25, weight=weight, fine=3)


# ------------------------------------------------------------------------------------------- hogfish
def hogfish(S, cell):
    an = Animal('fish_hogfish', 0.50, cell, S)
    b = Body(top=[(0, -0.002), (0.02, 0.020), (0.06, 0.044), (0.12, 0.088), (0.18, 0.138), (0.25, 0.182), (0.34, 0.198), (0.48, 0.174), (0.62, 0.118), (0.73, 0.070), (0.80, 0.058)],
             bot=[(0, -0.008), (0.02, -0.022), (0.06, -0.038), (0.14, -0.066), (0.24, -0.102), (0.38, -0.130), (0.52, -0.120), (0.66, -0.080), (0.75, -0.054), (0.80, -0.050)],
             wid=[(0, 0.007), (0.02, 0.020), (0.08, 0.040), (0.20, 0.066), (0.38, 0.070), (0.58, 0.046), (0.72, 0.022), (0.80, 0.013)])
    jaw = [(0.0, -0.004), (0.040, -0.016), (0.082, -0.026)]
    b.disp = fish_head_disp(jaw, eye=(0.165, 0.070, 0.019), gill_x=(0.262, 0.0, 0.098), depth=0.0042, width=0.0028, lip=0.0016)
    maroon = hexc('#6d1424')

    def paint(c):
        col = ramp(c.V, [(0, hexc('#d48c7a')), (0.35, hexc('#eaa890')), (0.7, hexc('#f2c8b2')), (1, hexc('#f8e8dc'))])
        m = fbm(c.X * 7, c.Y * 9, 4, seed=3)
        col = mix(col, hexc('#c96650'), 0.42 * sstep(0.48, 0.72, m) * sstep(0.2, 0.32, c.X))
        col = mix(col, hexc('#fcece0'), 0.36 * sstep(0.50, 0.30, m) * sstep(0.2, 0.32, c.X))
        # subtle vertical rosy-tan bands across the mid flank
        vb = bars(c.X, [0.36, 0.48, 0.60], 0.055, soft=0.024) * sstep(0.88, 0.35, c.V)
        col = mix(col, hexc('#b85e4c'), 0.25 * vb)
        edge = np.interp(c.X, [0, 0.05, 0.14, 0.20, 0.28, 0.40, 0.60, 0.75, 0.80], [-0.004, 0.022, 0.078, 0.112, 0.128, 0.150, 0.110, 0.060, 0.070])
        col = mix(col, maroon, 0.96 * sstep(-0.008, 0.010, c.Y - edge) * sstep(0.78, 0.60, c.X))
        d, _ = path_dist(c.X, c.Y, [(0.03, -0.022), (0.10, -0.030), (0.18, -0.048)])
        col = mix(col, hexc('#f4b44c'), 0.65 * sstep(0.020, 0.006, d))
        for (p0, p1) in (((0.13, 0.055), (0.06, 0.020)), ((0.14, 0.045), (0.08, 0.000)), ((0.165, 0.045), (0.14, -0.010))):
            dl, _ = seg_dist(c.X, c.Y, p0, p1)
            col = mix(col, hexc('#e08a3a'), 0.6 * sstep(0.007, 0.003, dl))
        col = mix(col, BLACK, 0.95 * sstep(0.030, 0.020, np.hypot((c.X - 0.655), (c.Y - 0.072) * 1.1)))
        return skin(c, col, pitch=0.026, scale_h=0.60, rim_dark=0.16, var=0.07, head=0.24, nstr=2.9, gill=(0.262, 0.0, 0.07, 0.10),
                    mouth=(0.082, -0.026, -0.004), eye=(0.165, 0.070, 0.019), rough=0.33, metal=0.12, lips=hexc('#d46a60'))
    b.warp = 0.8
    an.body(b, paint, rings=30, around=18)

    def dfn(c, out):
        out['col'] = mix(out['col'], maroon, 0.75 * sstep(0.55, 0.0, c.Tg) + 0.2)
    pinkf, yel = fin_paint(hexc('#d98a78'), hexc('#efc0ae'), nrays=16, tip=hexc('#8f2a35'), tipw=0.16, rough=0.30), fin_paint(hexc('#f3b21f'), hexc('#ffd457'), rays=0.2, nrays=11, rough=0.30)
    fp = dict(dorsal=fin_paint(hexc('#c9786a'), hexc('#e8a894'), nrays=18, fn=dfn, rough=0.30), anal=pinkf,
              caudal=fin_paint(hexc('#e2a08c'), hexc('#c96a60'), nrays=16, tip=hexc('#7c1f2c'), tipw=0.18, rough=0.30),
              pectoral=yel, pelvic=fin_paint(hexc('#d98a4a'), hexc('#efb070')))
    _std_fins(an, b,
              dorsal=[(0.24, 0.245, 0.02), (0.31, 0.32, 0.045), (0.42, 0.44, 0.045), (0.54, 0.57, 0.052), (0.61, 0.67, 0.095), (0.655, 0.735, 0.105), (0.69, 0.725, 0.045), (0.71, 0.73, 0.01)],
              anal=[(0.50, 0.505, 0.02), (0.55, 0.58, 0.050), (0.61, 0.68, 0.085), (0.655, 0.735, 0.090), (0.69, 0.725, 0.04), (0.71, 0.73, 0.008)],
              tail=fork((1.0, 0.150), (1.0, -0.140), (0.905, 0.004), belly=0.18),
              pect=((0.265, -0.012), pec(0.135, 0.062, 0.036, n=4), 56, 28),
              pelv=((0.30, -0.108), fan(0.11, 0.036, 0.024, n=2), 74, 55), paints=fp)
    dk = fin_paint(hexc('#7a2430'), hexc('#a8464c'), rays=0.05, nrays=3)
    for k, (x0, h, r) in enumerate(((0.250, 0.155, 0.135), (0.268, 0.140, 0.155), (0.287, 0.115, 0.155))):
        y0 = float(b.top(x0)) - 0.006
        thread(an, 'spine', [(x0, y0), (x0 + r * 0.25, y0 + h * 0.55), (x0 + r * 0.62, y0 + h * 0.90), (x0 + r, y0 + h * 1.0)], 0.017, dk)
    for sg in (1, -1):
        k = 1 if sg > 0 else 0.935
        thread(an, 'spine', [(0.93, 0.117 * sg * k), (0.985, 0.142 * sg * k), (1.03, 0.159 * sg * k), (1.08, 0.164 * sg * k)], 0.013, dk)
    an.eye((0.165, 0.070), 0.018, eye_paint(hexc('#b82818'), pupil=0.60, ring=hexc('#f67838'), dark_top=0.25))
    return an


# ------------------------------------------------------------------------------------------- blue angelfish
def blue_angelfish(S, cell):
    an = Animal('fish_blue_angelfish', 0.40, cell, S)
    b = Body(top=[(0, -0.002), (0.02, 0.046), (0.06, 0.116), (0.13, 0.190), (0.24, 0.238), (0.38, 0.250), (0.52, 0.218), (0.64, 0.136), (0.71, 0.066), (0.76, 0.052)],
             bot=[(0, -0.008), (0.02, -0.034), (0.06, -0.082), (0.13, -0.142), (0.24, -0.205), (0.38, -0.230), (0.52, -0.202), (0.64, -0.128), (0.71, -0.064), (0.76, -0.052)],
             wid=[(0, 0.006), (0.02, 0.022), (0.08, 0.046), (0.22, 0.062), (0.42, 0.055), (0.62, 0.028), (0.76, 0.012)])
    jaw = [(0.0, -0.004), (0.015, -0.008), (0.030, -0.013)]
    b.disp = fish_head_disp(jaw, eye=(0.085, 0.064, 0.020), gill_x=(0.205, -0.008, 0.115), depth=0.0035, width=0.0024)
    yel, eblue = hexc('#ffd61c'), hexc('#2a8eff')

    def paint(c):
        col = ramp(c.V, [(0, hexc('#4474c8')), (0.30, hexc('#5a96c8')), (0.65, hexc('#7ab4b2')), (1.0, hexc('#9cc08e'))])
        col = mix(col, hexc('#8c8ad0'), 0.55 * sstep(0.26, 0.14, c.X) * sstep(0.55, 0.15, c.V))
        col = mix(col, hexc('#8cae9a'), 0.55 * sstep(0.20, 0.08, c.X) * sstep(0.3, 0.6, c.V))
        col = mix(col, hexc('#ded258'), 0.72 * sstep(0.10, 0.0, c.X) * sstep(0.45, 0.8, c.V))
        d, _ = path_dist(c.X, c.Y, [(0.188, 0.080), (0.206, 0.030), (0.200, -0.045), (0.176, -0.095)])
        col = mix(col, eblue, 0.88 * sstep(0.010, 0.004, d))
        d, _ = path_dist(c.X, c.Y, [(0.222, 0.010), (0.232, -0.030), (0.222, -0.070)])
        col = mix(col, yel, 0.88 * sstep(0.013, 0.005, d))
        col = mix(col, hexc('#355cc4'), 0.82 * sstep(0.022, 0.008, c.X))
        return skin(c, col, pitch=0.026, scale_h=0.58, rim_dark=0.22, var=0.05, rim_col=hexc('#e4eab6'), head=0.20,
                    gill=(0.205, -0.008, 0.06, 0.12), mouth=(0.030, -0.013, -0.004), eye=(0.085, 0.064, 0.020), rough=0.33, metal=0.12)
    b.warp = 0.8
    an.body(b, paint, rings=28, around=16)

    def dfn(c, out):
        sh = (out['col'].mean(-1, keepdims=True) / 0.5).clip(0.8, 1.12)
        col = ramp(c.Tg, [(0, hexc('#689cc2')), (0.55, hexc('#8cb6aa')), (0.80, hexc('#cccc68')), (0.90, eblue), (1, hexc('#8cd4ff'))])
        out['col'] = mix(col, yel, sstep(0.60, 0.86, c.Sg) * sstep(0.35, 0.65, c.Tg)) * sh

    def tfn(c, out):
        sh = (out['col'].mean(-1, keepdims=True) / 0.5).clip(0.78, 1.15)
        out['col'] = ramp(c.Tg, [(0, hexc('#7ca8ba')), (0.50, hexc('#a6bd9a')), (0.64, yel), (1, hexc('#ffc400'))]) * sh

    def pfn(c, out):
        out['col'] = ramp(c.Tg, [(0, hexc('#3c7ee2')), (0.28, hexc('#6ca8da')), (0.45, yel), (1, hexc('#ffe468'))]) * (out['col'].mean(-1, keepdims=True) / 0.5).clip(0.8, 1.12)
    grey = hexc('#808080')
    fp = dict(dorsal=fin_paint(grey, grey, fn=dfn, nrays=24, rough=0.30), anal=fin_paint(grey, grey, fn=dfn, nrays=20, rough=0.30),
              caudal=fin_paint(grey, grey, fn=tfn, nrays=16, rough=0.30),
              pectoral=fin_paint(grey, grey, fn=pfn, nrays=11), pelvic=fin_paint(yel, hexc('#ffe468')))
    _std_fins(an, b,
              dorsal=[(0.18, 0.185, 0.02), (0.29, 0.31, 0.045), (0.41, 0.45, 0.060), (0.51, 0.59, 0.098), (0.59, 0.80, 0.185), (0.65, 1.04, 0.140), (0.69, 0.80, 0.055), (0.725, 0.765, 0.015)],
              anal=[(0.40, 0.405, 0.02), (0.46, 0.49, 0.055), (0.53, 0.60, 0.100), (0.59, 0.80, 0.180), (0.65, 1.02, 0.130), (0.69, 0.80, 0.055), (0.725, 0.765, 0.015)],
              tail=[(0.925, 0.115), (0.950, 0.055), (0.956, 0.0), (0.950, -0.055), (0.925, -0.115)],
              pect=((0.232, -0.030), pec(0.128, 0.062, 0.034, n=4), 56, 30),
              pelv=((0.25, -0.205), fan(0.145, 0.036, 0.022, n=2), 76, 60), paints=fp)
    an.eye((0.085, 0.064), 0.020, eye_paint(hexc('#744c22'), pupil=0.64, ring=hexc('#ffd038'), dark_top=0.25))
    return an


# ------------------------------------------------------------------------------------------- rock beauty
def rock_beauty(S, cell):
    an = Animal('fish_rock_beauty', 0.25, cell, S)
    b = Body(top=[(0, -0.002), (0.02, 0.040), (0.06, 0.098), (0.13, 0.165), (0.24, 0.218), (0.38, 0.232), (0.52, 0.215), (0.64, 0.150), (0.72, 0.072), (0.77, 0.056)],
             bot=[(0, -0.008), (0.02, -0.036), (0.06, -0.084), (0.13, -0.145), (0.24, -0.200), (0.38, -0.220), (0.52, -0.202), (0.64, -0.138), (0.72, -0.068), (0.77, -0.055)],
             wid=[(0, 0.006), (0.02, 0.022), (0.08, 0.048), (0.22, 0.066), (0.42, 0.058), (0.62, 0.030), (0.77, 0.012)])
    jaw = [(0.0, -0.004), (0.015, -0.008), (0.030, -0.013)]
    b.disp = fish_head_disp(jaw, eye=(0.092, 0.060, 0.023), gill_x=(0.215, -0.008, 0.115), depth=0.0035, width=0.0024)
    yel, blk = hexc('#ffcc08'), hexc('#0c0d12')

    def edge(Y):
        return 0.305 + 0.9 * (Y - 0.02) ** 2 - 0.10 * np.clip(Y - 0.05, 0, 1)

    def paint(c):
        col = ramp(c.V, [(0, hexc('#f2ae0a')), (0.3, yel), (1, hexc('#ffd838'))])
        col = mix(col, hexc('#f68810'), 0.55 * np.exp(-((c.X - 0.215 + 0.10 * np.abs(c.Y)) / 0.022) ** 2) * sstep(0.95, 0.6, c.V))
        jag = 0.012 * (fbm(c.Y * 60, c.X * 20, 2, seed=5) - 0.5)
        col = mix(col, blk, sstep(-0.010, 0.012, c.X - edge(c.Y) + jag) * sstep(0.755, 0.735, c.X))
        col = mix(col, hexc('#1e3688'), 0.92 * sstep(0.030, 0.014, c.X))
        return skin(c, col, pitch=0.024, scale_h=0.58, rim_dark=0.10, var=0.05, head=0.20, rim_col=None,
                    gill=(0.215, -0.008, 0.06, 0.12), mouth=(0.030, -0.013, -0.004), eye=(0.092, 0.060, 0.023), rough=0.34, metal=0.08)
    b.warp = 0.8
    an.body(b, paint, rings=28, around=16)

    def dfn(c, out):
        sh = (out['col'].mean(-1, keepdims=True) / 0.5).clip(0.8, 1.12)
        body = mix(yel, blk, sstep(0.16, 0.26, c.Sg))
        col = mix(body, hexc('#ffc418'), sstep(0.80, 0.88, c.Tg))
        col = mix(col, hexc('#f4521a'), 0.85 * sstep(0.92, 0.98, c.Tg))
        out['col'] = mix(col, yel, sstep(0.86, 0.97, c.Sg)) * sh
    grey = hexc('#808080')
    fy = fin_paint(yel, hexc('#ffde48'), nrays=14, rough=0.30)
    fp = dict(dorsal=fin_paint(grey, grey, fn=dfn, nrays=24, rough=0.30), anal=fin_paint(grey, grey, fn=dfn, nrays=20, rough=0.30),
              caudal=fin_paint(yel, hexc('#ffda36'), nrays=16, rough=0.30), pectoral=fy, pelvic=fy)
    _std_fins(an, b,
              dorsal=[(0.17, 0.175, 0.02), (0.27, 0.285, 0.045), (0.40, 0.42, 0.055), (0.52, 0.56, 0.072), (0.61, 0.69, 0.120), (0.665, 0.785, 0.125), (0.71, 0.76, 0.055), (0.735, 0.755, 0.012)],
              anal=[(0.36, 0.365, 0.02), (0.44, 0.46, 0.052), (0.53, 0.57, 0.072), (0.61, 0.69, 0.115), (0.665, 0.785, 0.120), (0.71, 0.76, 0.05), (0.735, 0.755, 0.012)],
              tail=[(0.955, 0.122), (0.960, 0.060), (0.958, 0.0), (0.960, -0.060), (0.955, -0.122)],
              pect=((0.235, -0.028), pec(0.128, 0.060, 0.034, n=4), 56, 30),
              pelv=((0.26, -0.200), fan(0.14, 0.038, 0.022, n=2), 76, 60), paints=fp)
    an.eye((0.092, 0.060), 0.023, eye_paint(hexc('#b88814'), pupil=0.64, ring=hexc('#2480ff'), dark_top=0.2))
    return an


# ------------------------------------------------------------------------------------------- queen triggerfish
def queen_triggerfish(S, cell):
    an = Animal('fish_queen_triggerfish', 0.45, cell, S)
    b = Body(top=[(0, 0.004), (0.02, 0.030), (0.08, 0.080), (0.17, 0.142), (0.28, 0.188), (0.38, 0.196), (0.50, 0.166), (0.62, 0.098), (0.70, 0.048), (0.75, 0.040)],
             bot=[(0, -0.006), (0.02, -0.032), (0.08, -0.078), (0.18, -0.142), (0.30, -0.192), (0.40, -0.202), (0.51, -0.158), (0.62, -0.090), (0.70, -0.046), (0.75, -0.040)],
             wid=[(0, 0.006), (0.02, 0.024), (0.10, 0.050), (0.26, 0.070), (0.44, 0.062), (0.62, 0.030), (0.75, 0.014)])
    blue, eye = hexc('#1c6eff'), (0.215, 0.104)
    jaw = [(0.0, -0.001), (0.018, -0.004), (0.036, -0.008)]
    b.disp = fish_head_disp(jaw, eye=(eye[0], eye[1], 0.019), gill_x=(0.272, 0.028, 0.045), depth=0.0038, width=0.0026)

    def paint(c):
        col = ramp(c.V, [(0, hexc('#4f7a3a')), (0.28, hexc('#84a44a')), (0.55, hexc('#6f90b8')), (0.8, hexc('#8b86c8')), (1.0, hexc('#deb448'))])
        rear = sstep(0.42, 0.62, c.X)
        col = mix(col, ramp(c.V, [(0, hexc('#3f6a8c')), (0.5, hexc('#5a72c8')), (1, hexc('#7a70c4'))]), 0.85 * rear)
        face = sstep(0.02, -0.05, c.Y - 0.35 * (c.X - 0.12)) * sstep(0.42, 0.24, c.X)
        col = mix(col, hexc('#ffb61c'), 0.92 * face)
        for pts, w in (([(0.045, 0.030), (0.075, 0.012), (0.125, -0.006), (0.180, -0.040), (0.235, -0.088), (0.262, -0.118)], 0.0125),
                       ([(0.055, -0.026), (0.090, -0.030), (0.130, -0.052), (0.172, -0.092), (0.195, -0.122)], 0.0105),
                       ([(0.024, 0.030), (0.034, 0.008), (0.036, -0.012), (0.026, -0.034)], 0.008)):
            d, _ = path_dist(c.X, c.Y, pts)
            col = mix(col, hexc('#dcf4ff'), 0.58 * sstep(w * 1.9, w * 1.3, d))
            col = mix(col, blue, 0.98 * sstep(w * 1.15, w * 0.7, d))
        dx, dy = c.X - eye[0], c.Y - eye[1]
        rr, an_ = np.hypot(dx, dy), np.arctan2(dy, dx)
        lines = sstep(0.45, 0.85, np.cos(an_ * 9.0 + 0.6)) * sstep(0.020, 0.030, rr) * sstep(0.095, 0.060, rr)
        col = mix(col, hexc('#142e46'), 0.86 * lines)
        col = mix(col, blue, 0.96 * sstep(0.016, 0.009, np.abs(c.X - 0.712 - 0.4 * c.Y ** 2)))
        dg = 0.5 + 0.5 * np.cos(2 * PI * (c.X * 0.8 + c.Y) / 0.050)
        col = mix(col, hexc('#2c5a9a'), 0.22 * sstep(0.55, 0.95, dg) * sstep(0.28, 0.40, c.X))
        return skin(c, col, pitch=0.030, scale_h=0.68, rim_dark=0.14, var=0.06, head=0.20, nstr=2.7, gill=(0.272, 0.028, 0.016, 0.045),
                    mouth=(0.036, -0.008, -0.001), eye=(eye[0], eye[1], 0.019), rough=0.36, metal=0.06, lips=hexc('#3f7fe8'))
    b.warp = 0.85
    an.body(b, paint, rings=30, around=18)

    def edged(base, edge):
        def fn(c, out):
            sh = (out['col'].mean(-1, keepdims=True) / 0.5).clip(0.8, 1.12)
            col = ramp(c.Tg, [(0, blue), (0.12, blue), (0.22, base), (0.62, edge), (0.76, blue), (0.86, blue), (0.94, hexc('#7fd0ff')), (1, blue)])
            out['col'] = col * sh
        return fn
    grey = hexc('#808080')
    fd = fin_paint(grey, grey, fn=edged(hexc('#7fb8c8'), hexc('#b9c86a')), nrays=20, rough=0.32)
    fp = dict(dorsal=fd, anal=fd, caudal=fin_paint(grey, grey, fn=edged(hexc('#6f9fd0'), hexc('#d8cf5a')), nrays=18, rough=0.32),
              pectoral=fin_paint(hexc('#c9c07a'), hexc('#e6e0a8'), nrays=10))
    _std_fins(an, b,
              dorsal=[(0.445, 0.455, 0.020), (0.480, 0.600, 0.155), (0.510, 0.720, 0.250), (0.550, 0.650, 0.125), (0.600, 0.690, 0.085), (0.650, 0.710, 0.045), (0.685, 0.705, 0.012)],
              anal=[(0.470, 0.480, 0.020), (0.500, 0.610, 0.140), (0.530, 0.690, 0.195), (0.565, 0.650, 0.105), (0.610, 0.690, 0.070), (0.655, 0.705, 0.040), (0.685, 0.705, 0.012)],
              tail=fork((0.985, 0.195), (0.985, -0.195), (0.850, 0.0), belly=0.12),
              pect=((0.285, 0.010), fan(0.085, 0.056, 0.030, n=4), 58, 10), pelv=None, paints=fp)
    A, B = dfin(b, [(0.275, 0.300, 0.085), (0.300, 0.322, 0.066), (0.325, 0.345, 0.040), (0.350, 0.360, 0.008)])
    an.median('trigger', A, B, fin_paint(hexc('#5f8a5a'), hexc('#3f8fd8'), nrays=3), rows=2, thick=0.008, weight=0.45)
    bl = fin_paint(blue, hexc('#4f9cff'), rays=0.05, nrays=3)
    for sg in (1, -1):
        thread(an, 'streamer', [(0.90, 0.137 * sg), (0.985, 0.189 * sg), (1.06, 0.222 * sg), (1.14, 0.234 * sg), (1.21, 0.226 * sg)], 0.014, bl)
    thread(an, 'streamer', [(0.66, 0.276), (0.72, 0.290), (0.79, 0.299), (0.87, 0.291)], 0.013, bl)
    an.eye(eye, 0.019, eye_paint(hexc('#9e7424'), pupil=0.62, ring=hexc('#f4d66e'), dark_top=0.25))
    return an


# ------------------------------------------------------------------------------------------- porkfish
def porkfish(S, cell):
    an = Animal('fish_porkfish', 0.28, cell, S)
    b = Body(top=[(0, -0.003), (0.02, 0.046), (0.06, 0.104), (0.13, 0.168), (0.23, 0.208), (0.35, 0.206), (0.50, 0.164), (0.64, 0.096), (0.73, 0.054), (0.78, 0.046)],
             bot=[(0, -0.008), (0.02, -0.032), (0.06, -0.065), (0.14, -0.104), (0.26, -0.136), (0.41, -0.136), (0.55, -0.104), (0.67, -0.060), (0.78, -0.042)],
             wid=[(0, 0.006), (0.02, 0.030), (0.08, 0.054), (0.22, 0.074), (0.42, 0.066), (0.62, 0.034), (0.78, 0.012)])
    jaw = [(0.0, -0.005), (0.024, -0.015), (0.048, -0.026)]
    b.disp = fish_head_disp(jaw, eye=(0.112, 0.072, 0.027), gill_x=(0.215, -0.01, 0.098), depth=0.0040, width=0.0028)
    yel, sil = hexc('#ffca12'), hexc('#ccdfee')

    def paint(c):
        rel = (c.Y - c.BOT) / np.maximum(c.TOP - c.BOT, 1e-6)
        st = 0.5 + 0.5 * np.cos(2 * PI * (rel * 8.5 + 0.10))
        base = ramp(c.V, [(0, hexc('#a4b6a0')), (0.25, sil), (1, hexc('#f4f6f0'))])
        col = mix(base, yel, sstep(0.36, 0.60, st) * sstep(0.27, 0.33, c.X) * sstep(1.0, 0.86, c.V))
        head = sstep(0.31, 0.27, c.X)
        col = mix(col, mix(hexc('#e2e8e8'), hexc('#ffda46'), sstep(0.05, 0.15, c.Y)), head)
        col = mix(col, hexc('#ffd438'), 0.82 * sstep(0.10, 0.02, c.X))
        d1, _ = path_dist(c.X, c.Y, [(0.165, 0.200), (0.112, 0.090), (0.070, 0.000), (0.052, -0.050)])
        col = mix(col, BLACK, 0.98 * sstep(0.024, 0.017, d1))
        d2, t2 = path_dist(c.X, c.Y, [(0.270, 0.230), (0.262, 0.100), (0.240, 0.010), (0.228, -0.045)])
        w2 = 0.030 - 0.012 * t2
        col = mix(col, BLACK, 0.98 * sstep(w2, w2 - 0.007, d2))
        return skin(c, col, pitch=0.024, scale_h=0.52, rim_dark=0.10, var=0.05, head=0.22, gill=(0.215, -0.01, 0.06, 0.10),
                    mouth=(0.048, -0.026, -0.005), eye=(0.112, 0.072, 0.027), rough=0.30, metal=0.30, cheek_metal=0.36, lips=hexc('#f0a81a'))
    b.warp = 0.8
    an.body(b, paint, rings=28, around=16)
    fy = fin_paint(hexc('#ffc414'), hexc('#ffe060'), nrays=16, rough=0.30)
    fp = dict(dorsal=fy, anal=fy, caudal=fin_paint(hexc('#ffc20e'), hexc('#ffda48'), nrays=16, rough=0.30),
              pectoral=fin_paint(hexc('#ffd040'), hexc('#ffe892'), rays=0.14), pelvic=fy)
    _std_fins(an, b,
              dorsal=[(0.24, 0.245, 0.03), (0.29, 0.31, 0.080), (0.38, 0.41, 0.072), (0.49, 0.52, 0.048), (0.57, 0.60, 0.060), (0.66, 0.70, 0.050), (0.70, 0.72, 0.012)],
              anal=[(0.50, 0.505, 0.02), (0.54, 0.575, 0.075), (0.62, 0.67, 0.055), (0.68, 0.70, 0.012)],
              tail=fork((1.0, 0.160), (1.0, -0.150), (0.900, 0.0), belly=0.3),
              pect=((0.248, -0.035), pec(0.165, 0.052, 0.032, n=4), 58, 30),
              pelv=((0.29, -0.128), fan(0.12, 0.045, 0.028, n=2), 72, 55), paints=fp)
    an.eye((0.112, 0.072), 0.027, eye_paint(hexc('#8c7020'), pupil=0.66, ring=hexc('#f6da54'), dark_top=0.25))
    return an


# ------------------------------------------------------------------------------------------- spotfin butterflyfish
def spotfin_butterflyfish(S, cell):
    an = Animal('fish_spotfin_butterflyfish', 0.18, cell, S)
    b = Body(top=[(0, -0.002), (0.03, 0.020), (0.08, 0.062), (0.14, 0.142), (0.23, 0.232), (0.35, 0.282), (0.49, 0.276), (0.62, 0.206), (0.71, 0.106), (0.76, 0.054), (0.80, 0.048)],
             bot=[(0, -0.006), (0.03, -0.019), (0.08, -0.050), (0.15, -0.122), (0.25, -0.206), (0.38, -0.258), (0.51, -0.246), (0.63, -0.180), (0.71, -0.094), (0.76, -0.052), (0.80, -0.046)],
             wid=[(0, 0.004), (0.03, 0.015), (0.10, 0.042), (0.24, 0.060), (0.44, 0.052), (0.64, 0.026), (0.80, 0.010)])
    jaw = [(0.0, -0.003), (0.015, -0.006), (0.030, -0.010)]
    b.disp = fish_head_disp(jaw, eye=(0.112, 0.044, 0.027), gill_x=(0.205, -0.008, 0.115), depth=0.0032, width=0.0022)
    yel = hexc('#ffd210')

    def paint(c):
        col = ramp(c.V, [(0, hexc('#e2e6e0')), (0.3, hexc('#f5f6f2')), (1, hexc('#ffffff'))])
        rel = (c.Y - c.BOT) / np.maximum(c.TOP - c.BOT, 1e-6)
        rim = np.maximum(sstep(0.90, 0.985, rel), sstep(0.09, 0.012, rel)) * sstep(0.24, 0.34, c.X)
        col = mix(col, yel, np.maximum(rim, sstep(0.665, 0.725, c.X)))
        col = mix(col, hexc('#f8c616'), 0.78 * sstep(0.055, 0.02, c.X))
        d, _ = path_dist(c.X, c.Y, [(0.165, 0.220), (0.128, 0.110), (0.110, 0.030), (0.108, -0.040), (0.122, -0.130)])
        col = mix(col, yel, 0.72 * sstep(0.034, 0.022, d))
        col = mix(col, BLACK, 0.98 * sstep(0.023, 0.016, d))
        d, _ = path_dist(c.X, c.Y, [(0.196, 0.050), (0.220, 0.000), (0.232, -0.045)])
        col = mix(col, yel, 0.95 * sstep(0.012, 0.006, d))
        col = mix(col, hexc('#3a4048'), 0.35 * sstep(0.075, 0.02, np.hypot(c.X - 0.615, c.Y - 0.165)))
        ln = 0.5 + 0.5 * np.cos(2 * PI * (c.X * 0.7 + np.abs(c.Y)) / 0.030)
        col = col * (1 - 0.06 * sstep(0.6, 1.0, ln) * sstep(0.24, 0.32, c.X))[..., None]
        return skin(c, col, pitch=0.026, scale_h=0.52, rim_dark=0.07, var=0.03, head=0.20, gill=(0.205, -0.008, 0.05, 0.12),
                    mouth=(0.030, -0.010, -0.003), eye=(0.112, 0.044, 0.027), rough=0.31, metal=0.14)
    b.warp = 0.8
    an.body(b, paint, rings=28, around=16)

    def dfn(c, out):
        out['col'] = mix(out['col'], BLACK, 0.97 * sstep(0.085, 0.055, np.hypot(c.Sg - 0.74, (c.Tg - 0.86) * 0.42)))
    fy = fin_paint(yel, hexc('#ffe458'), nrays=20, rough=0.30)
    fp = dict(dorsal=fin_paint(yel, hexc('#ffde3e'), nrays=22, fn=dfn, rough=0.30), anal=fy,
              caudal=fin_paint(yel, hexc('#f6f6ec'), nrays=16, rough=0.30),
              pectoral=fin_paint(hexc('#f6e9a8'), hexc('#fbf6dc'), rays=0.12), pelvic=fy)
    _std_fins(an, b,
              dorsal=[(0.20, 0.205, 0.02), (0.27, 0.275, 0.072), (0.36, 0.38, 0.078), (0.47, 0.51, 0.082), (0.56, 0.64, 0.118), (0.63, 0.745, 0.160), (0.69, 0.765, 0.075), (0.735, 0.760, 0.016)],
              anal=[(0.45, 0.455, 0.02), (0.50, 0.52, 0.070), (0.57, 0.63, 0.105), (0.64, 0.735, 0.140), (0.69, 0.760, 0.070), (0.735, 0.755, 0.014)],
              tail=[(0.955, 0.105), (0.965, 0.050), (0.962, 0.0), (0.965, -0.050), (0.955, -0.105)],
              pect=((0.232, -0.035), pec(0.140, 0.055, 0.034, n=4), 58, 30),
              pelv=((0.27, -0.215), fan(0.13, 0.045, 0.026, n=2), 74, 58), paints=fp)
    an.eye((0.112, 0.044), 0.027, eye_paint(hexc('#5e5a48'), pupil=0.66, ring=hexc('#e2dcc0'), dark_top=0.25))
    return an


# ------------------------------------------------------------------------------------------- scrawled cowfish
def scrawled_cowfish(S, cell):
    an = Animal('fish_scrawled_cowfish', 0.40, cell, S)
    b = Body(top=[(0, 0.016), (0.015, 0.036), (0.05, 0.078), (0.10, 0.132), (0.16, 0.168), (0.24, 0.196), (0.35, 0.212), (0.47, 0.186), (0.58, 0.122), (0.655, 0.058), (0.70, 0.036), (0.80, 0.036)],
             bot=[(0, -0.016), (0.015, -0.036), (0.05, -0.056), (0.12, -0.076), (0.26, -0.092), (0.44, -0.092), (0.57, -0.070), (0.65, -0.034), (0.70, -0.028), (0.80, -0.030)],
             wid=[(0, 0.014), (0.015, 0.030), (0.05, 0.054), (0.12, 0.084), (0.26, 0.120), (0.42, 0.124), (0.55, 0.092), (0.645, 0.038), (0.70, 0.021), (0.80, 0.014)],
             ymid=[(0, 0.5), (0.05, 0.36), (0.14, 0.20), (0.45, 0.16), (0.60, 0.25), (0.70, 0.5), (0.80, 0.5)],
             etop=[(0, 2.0), (0.06, 1.7), (0.16, 1.30), (0.5, 1.25), (0.62, 1.6), (0.70, 2.0), (0.80, 2.0)],
             ebot=[(0, 2.0), (0.08, 2.8), (0.2, 4.0), (0.5, 4.0), (0.64, 2.6), (0.70, 2.0), (0.80, 2.0)])
    jaw = [(0.0, 0.0), (0.014, -0.002), (0.026, -0.004)]
    b.disp = fish_head_disp(jaw, eye=(0.128, 0.094, 0.026), depth=0.0034, width=0.0028, lip=0.0018)
    blue = hexc('#1c8aff')

    def paint(c):
        col = ramp(c.V, [(0, hexc('#8fa04a')), (0.35, hexc('#dcc246')), (0.68, hexc('#ecd670')), (0.80, hexc('#f2e8bc')), (1, hexc('#f5efd6'))])
        col = mix(col, hexc('#5fb39a'), 0.30 * sstep(0.45, 0.7, fbm(c.X * 6, c.S * 6, 3, seed=8)))
        u, v = c.X / 0.040 + 1.2 * fbm(c.X * 14, c.S * 14, 2, seed=2), c.S / 0.030 + 1.2 * fbm(c.X * 14, c.S * 14, 2, seed=4)
        d, rid = cells(u * 0.78, v * 0.86, seed=12)
        spots = sstep(0.36, 0.25, d + 0.10 * (rid - 0.5))
        n = fbm(c.X * 24 + 3, c.S * 30, 2, seed=21)
        worm = sstep(0.034, 0.016, np.abs(n - 0.5)) * sstep(0.36, 0.52, fbm(c.X * 7, c.S * 7, 2, seed=15))
        pat = np.maximum(spots, worm) * sstep(0.10, 0.16, c.X) * sstep(0.84, 0.74, c.V)
        cheek = np.zeros(c.X.shape)
        for y0, y1 in ((0.030, 0.012), (0.006, -0.016), (-0.018, -0.042)):
            dl, _ = path_dist(c.X, c.Y, [(0.030, y0), (0.090, 0.5 * (y0 + y1) + 0.004), (0.165, y1)])
            cheek = np.maximum(cheek, sstep(0.0085, 0.0045, dl))
        col = mix(col, hexc('#0d4fb8'), 0.48 * np.clip(pat * 1.0, 0, 1))
        col = mix(col, blue, 0.94 * np.maximum(pat, cheek))
        col = mix(col, blue, 0.78 * sstep(0.45, 0.25, cells(c.X / 0.022, c.S / 0.018, seed=4)[0]) * sstep(0.68, 0.72, c.X))
        pl, _ = cells(c.X / 0.048, c.S / 0.048, seed=30, jitter=0.22)
        seam = sstep(0.40, 0.55, pl) * sstep(0.12, 0.18, c.X) * sstep(0.68, 0.62, c.X)
        col = col * (1.0 - 0.10 * seam)[..., None]
        H = -0.6 * seam
        return skin(c, col, pitch=None, head=0.2, gill=(0.212, -0.020, 0.012, 0.035), mouth=(0.026, -0.004, 0.0), eye=(0.128, 0.094, 0.026),
                    rough=0.34, metal=0.06, extra_h=H, nstr=2.4, noise=0.06, lips=hexc('#dda866'))
    b.warp = 0.9
    an.body(b, paint, rings=30, around=20, x1=0.010)
    f = fin_paint(hexc('#d9c97a'), hexc('#efe6b8'), nrays=11, rough=0.30)

    def tfn(c, out):
        d, _ = cells(c.Sg * 9, c.Tg * 5, seed=6)
        out['col'] = mix(out['col'], blue, 0.84 * sstep(0.40, 0.28, d))
    fp = dict(dorsal=f, anal=f, caudal=fin_paint(hexc('#cdb95a'), hexc('#d8cf8a'), nrays=12, fn=tfn, rough=0.30), pectoral=f)
    _std_fins(an, b,
              dorsal=[(0.555, 0.575, 0.030), (0.580, 0.630, 0.105), (0.605, 0.675, 0.090), (0.625, 0.660, 0.020)],
              anal=[(0.575, 0.600, 0.030), (0.600, 0.655, 0.090), (0.625, 0.690, 0.070), (0.645, 0.675, 0.015)],
              tail=[(0.985, 0.080), (1.0, 0.042), (1.0, 0.0), (1.0, -0.042), (0.985, -0.080)],
              pect=((0.232, -0.010), fan(0.095, 0.070, 0.036, n=4), 56, 8), pelv=None, paints=fp)
    horn = fin_paint(hexc('#e0cc72'), hexc('#fbf3cf'), fleshy=True)
    H = ([(-0.016, 0), (-0.005, 0), (0.005, 0), (0.016, 0)], [(-0.0025, 0.070), (-0.001, 0.078), (0.001, 0.078), (0.0025, 0.070)])
    p, _ = b.surf(0.105, 0.108)
    an.paired('horn', None, *H, horn, sweep=-62, droop=-16, hint=(0.0, 1.0, 0.3), rows=3, thick=0.026, g_tip=0.0, root3=(0.112, 0.112, float(p[2]) - 0.004), weight=0.35)
    an.paired('horn', None, *H, horn, sweep=78, droop=8, hint=(0.0, 1.0, 0.3), rows=3, thick=0.024, g_tip=0.0, root3=(0.545, -0.058, 0.086), weight=0.35)
    an.eye((0.128, 0.094), 0.026, eye_paint(hexc('#9e621c'), pupil=0.62, ring=hexc('#ffd868'), dark_top=0.25))
    return an


# ------------------------------------------------------------------------------------------- spotted eagle ray
def spotted_eagle(S, cell):
    half = 0.5
    spec = dict(half=half, span_pw=0.9, r_l0=0.07, r_pw=1.15, lift=lambda l: 0.06 * (l / 0.5) ** 2,
                lead=[(0, 0.0), (0.020, 0.004), (0.040, 0.022), (0.052, 0.055), (0.060, 0.098), (0.075, 0.132), (0.12, 0.158), (0.22, 0.218), (0.34, 0.318), (0.44, 0.428), (0.488, 0.505), (0.5, 0.545)],
                trail=[(0, 0.600), (0.05, 0.600), (0.09, 0.570), (0.18, 0.500), (0.30, 0.468), (0.41, 0.488), (0.475, 0.525), (0.5, 0.545)],
                thick=ray_thick([(0, 0.016), (0.05, 0.040), (0.13, 0.070), (0.25, 0.078), (0.42, 0.055), (0.60, 0.014)], 0.072, 0.016, half, bot=0.6))
    ink, wht = hexc('#1d2738'), hexc('#f4f7f5')

    def top(c):
        col = np.broadcast_to(ink, (c.h, c.w, 3)) * (0.85 + 0.35 * fbm(c.Z * 12, c.LAT * 12, 4, seed=4)[..., None])
        col = mix(col, hexc('#33506a'), 0.35 * sstep(0.3, 0.9, c.Ls))
        # white spots, small and close in front, wider with a dark heart toward the wing tips and the back edge
        big = sstep(0.12, 0.40, c.Z)
        for sc, seed, on in ((0.030, 7, 1 - big), (0.044, 19, big)):
            d, rid = cells(c.Z / sc, c.LAT / sc, seed=seed, jitter=0.62)
            r = 0.27 + 0.08 * rid
            sp = sstep(r, r - 0.09, d)
            ring = sp * (1 - 0.92 * sstep(r * 0.52, r * 0.34, d) * (rid > 0.45))
            col = mix(col, wht, 0.96 * (ring if sc > 0.04 else sp) * sstep(0.35, 0.65, on) * sstep(0.055, 0.075, c.Z))
        col = mix(col, ink * 0.7, 0.5 * sstep(0.95, 1.0, c.T))
        return dict(col=col, h=0.3 * fbm(c.Z * 70, c.LAT * 70, 3, seed=9), nstr=1.8, rough=0.38, metal=0.0)

    def bot(c):
        col = np.broadcast_to(hexc('#f6f5f0'), (c.h, c.w, 3)) * (0.95 + 0.08 * fbm(c.Z * 20, c.LAT * 20, 3, seed=5)[..., None])
        edge = np.minimum((1 - c.T) * (c.ZT - c.ZL), (1 - c.Ls) * 0.5)
        col = mix(hexc('#5a6672'), col, sstep(0.0, 0.035, edge))
        mouth = sstep(0.006, 0.003, np.abs(c.Z - 0.095)) * (c.LAT < 0.036)
        g = np.zeros(c.Z.shape)
        for k in range(5):
            d, _ = seg_dist(c.Z, c.LAT, (0.165 + 0.026 * k, 0.045), (0.173 + 0.026 * k, 0.072))
            g = np.maximum(g, sstep(0.004, 0.002, d))
        col = mix(col, hexc('#6a6a68'), 0.8 * np.maximum(mouth, g))
        return dict(col=col, h=-(mouth + g), nstr=2.0, rough=0.42, metal=0.0)

    def extras(an):
        tb = an.parts[1]['body']
        A, B = on_back(tb, 0.575, sharkfin(0.045, 0.030, apex=0.8, free=0.15), sink=0.004)
        an.median('dorsal', A, B, fin_paint(ink, ink * 1.4, fleshy=True), rows=2, thick=0.004, weight=0.5)
    eye = ((0.082, 0.020, 0.060), (-0.2, 0.35, 1.0), 0.0085, eye_paint(hexc('#8a9aa8')))
    return _ray('ray_spotted_eagle', 1.9, cell, S, spec, top, bot, (0.585, 2.05, 0.0125, hexc('#141a24')), eye, 10, 6, 0.32, extras)


SPECIES = [hogfish, blue_angelfish, rock_beauty, queen_triggerfish, porkfish, spotfin_butterflyfish, scrawled_cowfish, spotted_eagle]
# atlas cells in 2048 space: the ray needs a top and an underside, so it has a wide one
CELLS = [(0, 0, 1024, 500), (1024, 0, 1024, 500), (0, 500, 683, 474), (683, 500, 683, 474), (1366, 500, 682, 474),
         (0, 974, 683, 474), (683, 974, 1365, 474), (0, 1448, 2048, 600)]
HAS_FAR = True
BUDGET = {'default': (900, 3200), 'ray_spotted_eagle': (1500, 4500)}
TOP_VIEW = ('ray_spotted_eagle',)
