"""Group D: marine mammals (3k to 6k triangles). One shared 2048 atlas.
Tails are horizontal flukes: the body-wave weight in R is meant for vertical flex."""
import math
import numpy as np
from .core import Animal, Body, pchip
from .paint import hexc, sstep, mix, ramp, fbm, cells, seg_dist, path_dist, fin_paint, eye_paint, PI
from .parts import skin, sharkfin, on_back, cleft
from .species_sharks import head_rings

BLACK = hexc('#141618')


def _fluke(an, root_x, chord, span, paint, under, thick, rows=4, y=0.0, kw=None, n=9):
    kw = kw or dict(apex=1.0, free=0.0, falc=0.22, bulge=0.10, free_h=0.0)
    A, B = sharkfin(chord, span, n=n, lead_t=(0.3, 0.55, 0.8, 0.96), trail_t=(0.14, 0.4, 0.64, 0.84), **kw)
    an.paired('fluke', None, A, B, paint, sweep=0, droop=0, hint='x', rows=rows, thick=thick, g_tip=0.0,
              root3=(root_x, y, 0.0), weight=1.4, under=under)


# ------------------------------------------------------------------------------------------- bottlenose dolphin
def bottlenose(S, cell):
    an = Animal('dolphin_bottlenose', 2.6, cell, S)
    an.side_frac, an.fin_rows = 0.74, 3
    an.fine, an.root = 2, 0.9
    b = Body(top=[(0, 0.0), (0.012, 0.011), (0.038, 0.016), (0.048, 0.03), (0.07, 0.062), (0.11, 0.086), (0.18, 0.10), (0.30, 0.11), (0.44, 0.106), (0.58, 0.088), (0.70, 0.066), (0.80, 0.05), (0.88, 0.036), (0.925, 0.016), (0.94, 0.008)],
             bot=[(0, -0.004), (0.012, -0.015), (0.04, -0.024), (0.08, -0.042), (0.14, -0.068), (0.22, -0.09), (0.34, -0.098), (0.46, -0.094), (0.58, -0.08), (0.70, -0.06), (0.80, -0.046), (0.88, -0.034), (0.925, -0.015), (0.94, -0.007)],
             wid=[(0, 0.006), (0.012, 0.016), (0.04, 0.024), (0.07, 0.045), (0.12, 0.068), (0.2, 0.088), (0.32, 0.098), (0.44, 0.094), (0.56, 0.075), (0.68, 0.048), (0.78, 0.024), (0.86, 0.013), (0.91, 0.012), (0.94, 0.02)],
             shear=[(0, 0.006), (0.05, 0.0)])
    cape, flank, belly = hexc('#39424c'), hexc('#7d8a96'), hexc('#e4dcd6')
    # the smile: cut into the beak, not drawn on it
    smile = [(0.0, -0.002), (0.02, -0.006), (0.04, -0.0095), (0.058, -0.012), (0.072, -0.0125), (0.08, -0.011), (0.087, -0.007)]
    line = cleft(smile, depth=0.0042, width=0.0021, lip=0.0010, end=0.008)

    def shape(x, th, y, lat):
        d = line(x, th, y, lat)
        # eye bulge with a fold over it, the groove between beak and melon
        d = d + 0.0030 * np.exp(-((x - 0.098) / 0.013) ** 2 - ((y + 0.001) / 0.010) ** 2) * (lat > 0.01)
        d = d - 0.0016 * np.exp(-((x - 0.098) / 0.016) ** 2 - ((y - 0.0085) / 0.0022) ** 2) * (lat > 0.01)
        return d - 0.0022 * np.exp(-((x - 0.0445) / 0.0035) ** 2) * sstep(1.9, 0.9, th)
    b.disp, b.warp = shape, 0.62

    def paint(c):
        f = (c.Y - c.BOT) / np.maximum(c.TOP - c.BOT, 1e-6)
        # cape dips behind the dorsal fin; flank band; pale belly
        tn = fbm(c.X * 9, c.S * 26, 4, seed=17) - 0.5
        cape_line = 0.66 - 0.12 * np.exp(-((c.X - 0.5) / 0.14) ** 2) + 0.10 * tn
        col = mix(np.broadcast_to(flank, c.X.shape + (3,)), cape, sstep(cape_line - 0.10, cape_line + 0.08, f))
        # a pale brush stroke that sweeps up the flank behind the flipper
        blaze = np.exp(-((f - 0.40 - 0.25 * (c.X - 0.32)) / 0.10) ** 2) * sstep(0.2, 0.34, c.X) * sstep(0.66, 0.46, c.X)
        col = mix(col, flank * 1.22, 0.55 * blaze)
        col = mix(belly, col, sstep(0.16, 0.42, f + 0.12 * tn))
        col = mix(col, cape, 0.6 * sstep(0.8, 0.9, c.X))
        col = mix(col, hexc('#e3cfc9'), 0.25 * sstep(0.3, 0.0, f) * sstep(0.1, 0.3, c.X))     # pinkish belly
        # eye to flipper stripe and bridle
        d, _ = path_dist(c.X, c.Y, [(0.098, -0.002), (0.14, -0.03), (0.20, -0.065)])
        col = mix(col, cape, 0.20 * sstep(0.016, 0.002, d))
        # mouth line with the upturned corner
        dm, tm = path_dist(c.X, c.Y, [(0.0, -0.002), (0.02, -0.006), (0.04, -0.0095), (0.058, -0.012), (0.072, -0.0125), (0.08, -0.011), (0.085, -0.008)])
        ml = sstep(0.0022, 0.0008, dm)
        col = mix(col, hexc('#2a2224'), 0.80 * ml)
        col = col * (1 + 0.14 * sstep(0.008, 0.002, dm) * (1 - ml))[..., None]
        # blowhole
        bh = sstep(1.0, 0.6, np.hypot((c.X - 0.118) / 0.007, c.LAT / 0.011)) * sstep(0.7, 0.9, c.NU)
        col = col * (1 - 0.8 * bh)[..., None]
        # rake marks and scuffs
        sc = fbm(c.X * 22 + c.S * 30, c.S * 260 - c.X * 60, 3, seed=11)
        col = col * (1 + 0.07 * sstep(0.70, 0.8, sc) * sstep(0.3, 0.6, f) * sstep(0.5, 0.7, fbm(c.X * 6, c.S * 6, 2, seed=2)))[..., None]
        col = col * (1 + 0.06 * (fbm(c.X * 25, c.S * 25, 4, seed=3) - 0.5) * 2)[..., None]
        ed = np.hypot(c.X - 0.098, c.Y + 0.002)
        col = col * (1 - 0.22 * sstep(0.011, 0.006, ed))[..., None]
        H = -1.0 * ml - 1.2 * bh + 0.15 * fbm(c.X * 120, c.S * 120, 2, seed=5)
        crease = sstep(0.006, 0.0, np.abs(c.X - 0.043)) * sstep(0.2, 0.7, c.NU)
        H = H - 0.6 * crease
        col = col * (1 - 0.25 * crease)[..., None]
        return dict(col=col, h=H, nstr=2.2, rough=0.34 + 0.10 * fbm(c.X * 40, c.S * 40, 3, seed=19), metal=0.0, ao=1 - 0.4 * ml)

    an.body(b, paint, around=36, xs=head_rings(b, 0.13, 40, 44))
    fd = fin_paint(cape, cape * 0.92, fleshy=True, rough=0.32)
    A, B = on_back(b, 0.412, sharkfin(0.115, 0.10, apex=0.98, free=0.08, falc=0.3, bulge=0.10, n=9, lead_t=(0.3, 0.55, 0.8, 0.96), trail_t=(0.14, 0.4, 0.64, 0.84)))
    an.median('dorsal', A, B, fd, rows=4, thick=0.010, weight=1.2)
    A, B = sharkfin(0.062, 0.15, apex=1.5, free=0.05, falc=0.2, bulge=0.14, n=9, lead_t=(0.3, 0.55, 0.8, 0.96), trail_t=(0.14, 0.4, 0.64, 0.84))
    an.paired('flipper', (0.205, -0.068), A, B, fd, sweep=12, droop=38, hint='x', rows=4, thick=0.010, weight=1.2, sink=0.008,
              under=fin_paint(flank, flank * 0.92, fleshy=True, rough=0.32))
    _fluke(an, 0.918, 0.082, 0.125, fd, fin_paint(flank * 0.9, cape, fleshy=True, rough=0.32), 0.012)
    an.eye((0.098, -0.002), 0.0058, eye_paint(hexc('#3a2c22'), pupil=0.62, lid=hexc('#4a5058')), k=16, weight=0.4, bulge=0.5)
    return an


# ------------------------------------------------------------------------------------------- manatee
def manatee(S, cell):
    an = Animal('manatee', 3.0, cell, S)
    an.side_frac, an.fin_rows = 0.66, 3
    b = Body(top=[(0, -0.012), (0.008, 0.012), (0.03, 0.032), (0.07, 0.05), (0.11, 0.058), (0.15, 0.075), (0.22, 0.108), (0.32, 0.138), (0.42, 0.148), (0.52, 0.138), (0.62, 0.108), (0.70, 0.069), (0.76, 0.038), (0.81, 0.021), (0.86, 0.013), (0.90, 0.007)],
             bot=[(0, -0.045), (0.008, -0.058), (0.03, -0.066), (0.07, -0.068), (0.11, -0.07), (0.16, -0.085), (0.24, -0.11), (0.34, -0.125), (0.46, -0.125), (0.56, -0.105), (0.66, -0.07), (0.74, -0.04), (0.80, -0.022), (0.86, -0.012), (0.90, -0.006)],
             wid=[(0, 0.034), (0.008, 0.046), (0.03, 0.054), (0.07, 0.058), (0.11, 0.062), (0.16, 0.085), (0.24, 0.125), (0.34, 0.15), (0.44, 0.152), (0.54, 0.135), (0.64, 0.10), (0.72, 0.070), (0.77, 0.058), (0.82, 0.048), (0.86, 0.034), (0.90, 0.012)],
             etop=[(0, 2.6), (0.2, 2.1)], ebot=[(0, 2.8), (0.2, 2.5), (0.7, 2.2)])
    def folds(x, th, y, lat):
        x = np.asarray(x, float)
        w = 0.0024 * (np.exp(-((x - 0.145) / 0.05) ** 2) + 0.8 * np.exp(-((x - 0.72) / 0.06) ** 2))
        d = -w * np.maximum(np.cos(2 * PI * (x / 0.021 + 0.5 * np.sin(th * 2.3 + x * 40))), 0) ** 3
        # two pads of lip that hang over the mouth, a groove between them, a chin under them
        pad = np.exp(-((x - 0.014) / 0.017) ** 2) * np.exp(-((th - 2.15) / 0.55) ** 2)
        groove = np.exp(-(lat / 0.006) ** 2) * sstep(0.05, 0.02, x) * (th > 1.2)
        my = np.interp(x, [0.004, 0.020, 0.036, 0.050, 0.060], [-0.0535, -0.0560, -0.0555, -0.0500, -0.0425])
        fold = np.exp(-((y - my) / 0.0032) ** 2) * sstep(0.064, 0.050, x)
        eye = 0.0026 * np.exp(-((x - 0.075) / 0.012) ** 2 - ((y - 0.030) / 0.010) ** 2) * (lat > 0.01)
        return d + 0.0085 * pad - 0.0055 * groove - 0.0052 * fold + eye
    b.disp, b.warp = folds, 0.78
    an.fine, an.root = 2, 0.9
    grey, dark, pale = hexc('#746f66'), hexc('#45423d'), hexc('#9b958a')
    algae = hexc('#5c6a44')

    def paint(c):
        f = (c.Y - c.BOT) / np.maximum(c.TOP - c.BOT, 1e-6)
        col = mix(np.broadcast_to(pale, c.X.shape + (3,)), grey, sstep(0.1, 0.5, f))
        m = fbm(c.X * 10, c.S * 10, 4, seed=3)
        col = mix(col, dark, 0.50 * sstep(0.42, 0.68, m))
        col = col * (1 + 0.16 * (fbm(c.X * 90, c.S * 90, 3, seed=33) - 0.5) * 2)[..., None]
        # algae on the back
        a = fbm(c.X * 7, c.LATS * 7, 4, seed=8) + 0.25 * fbm(c.X * 40, c.LATS * 40, 3, seed=9)
        am = sstep(0.55, 0.8, a) * sstep(0.35, 0.8, c.NU) * sstep(0.12, 0.25, c.X)
        col = mix(col, algae, 0.7 * am)
        # pale scars
        sc = fbm(c.X * 150 + c.S * 40, c.S * 14 + c.X * 9, 3, seed=14)
        col = mix(col, pale * 1.15, 0.45 * sstep(0.74, 0.8, sc) * sstep(0.4, 0.9, c.NU) * sstep(0.5, 0.65, fbm(c.X * 5, c.S * 5, 2, seed=21)))
        # wrinkles: transverse folds, stronger at the neck and the tail stock
        wr = np.cos(2 * PI * (c.X / 0.014 + 3.5 * fbm(c.X * 9, c.S * 14, 3, seed=4)))
        wamp = (0.2 + 0.8 * (sstep(0.2, 0.08, c.X) + sstep(0.62, 0.78, c.X))) * (0.4 + 0.9 * fbm(c.X * 6, c.S * 6, 2, seed=12))
        fine = fbm(c.X * 150, c.S * 150, 3, seed=6)
        H = 0.45 * wr * wamp + 0.8 * fine
        col = col * (1 - 0.07 * sstep(0.2, -0.8, wr) * wamp)[..., None]
        # muzzle: bristle pads, nostrils, mouth
        cap = sstep(0.007, 0.012, c.X)             # the very end is a small dome that shares one row of skin: keep it plain
        mz = sstep(0.06, 0.015, c.X) * cap
        d, rid = cells(c.Y / 0.006, c.LAT / 0.006, seed=5, jitter=0.7)
        br = mz * sstep(0.62, 0.45, f) * sstep(0.12, 0.24, f) * (rid > 0.25)
        col = col * (1 - 0.34 * sstep(0.26, 0.12, d) * br)[..., None]
        H = H + 0.9 * sstep(0.35, 0.15, d) * br
        nos = sstep(0.006, 0.003, np.hypot(c.X - 0.012, c.LAT - 0.012)) * sstep(0.3, 0.6, c.NU)
        col = col * (1 - 0.8 * nos)[..., None]
        # the mouth: under the pads, and up at the corners, which is why everybody likes a manatee
        dm, tm = path_dist(c.X, c.Y, [(0.004, -0.0535), (0.020, -0.0560), (0.036, -0.0555), (0.050, -0.0500), (0.060, -0.0425)])
        mth = sstep(0.0030, 0.0012, dm) * sstep(0.003, 0.009, c.X)
        col = mix(col, hexc('#2b2523'), 0.72 * mth)
        col = col * (1 + 0.12 * sstep(0.010, 0.003, dm) * (1 - mth))[..., None]
        H = H - 1.2 * mth
        ed = np.hypot(c.X - 0.075, c.Y - 0.03)
        col = col * (1 - 0.4 * sstep(0.012, 0.005, ed))[..., None]
        H = H - 0.8 * sstep(0.012, 0.006, ed)
        return dict(col=col, h=H, nstr=2.4, rough=0.62 + 0.1 * am, metal=0.0)

    an.body(b, paint, rings=104, around=40, x1=0.006, mirror=False)

    def skinfn(c, out):
        n = fbm(c.Sg * 9, c.Tg * 9, 4, seed=3)
        out['col'] = out['col'] * (0.9 + 0.25 * n[..., None])
        out['h'] = fbm(c.Sg * 60, c.Tg * 60, 3, seed=6)
        out['nstr'] = 2.0

    def nails(c, out):
        skinfn(c, out)
        m = sstep(0.86, 0.93, c.Tg) * (np.cos(2 * PI * c.Sg * 4 + 0.5) > 0.55) * (c.Sg > 0.15) * (c.Sg < 0.7)
        out['col'] = mix(out['col'], hexc('#b8b2a2'), 0.7 * m)
    A, B = [(0, 0), (0.012, 0), (0.026, 0), (0.04, 0), (0.052, 0), (0.06, 0)], [(-0.008, 0.07), (0.0, 0.125), (0.022, 0.15), (0.048, 0.148), (0.066, 0.118), (0.066, 0.05)]
    an.paired('flipper', (0.215, -0.082), A, B, fin_paint(grey * 0.92, grey * 0.85, fleshy=True, rough=0.62, fn=nails), sweep=40, droop=50,
              hint='x', rows=4, thick=0.014, weight=1.0, sink=0.01)
    A = [(c, 0) for c in (0, 0.025, 0.05, 0.08, 0.11, 0.14, 0.17, 0.195, 0.215, 0.232, 0.24)]
    B = [(0.008, 0.048), (0.03, 0.082), (0.058, 0.108), (0.09, 0.124), (0.122, 0.13), (0.153, 0.126), (0.182, 0.113), (0.207, 0.09), (0.227, 0.06), (0.239, 0.03), (0.243, 0.0)]
    an.paired('paddle', None, A, B, fin_paint(grey * 0.80, grey * 0.66, fleshy=True, rough=0.62, fn=skinfn), sweep=0, droop=0, hint='x', rows=4,
              thick=0.022, g_tip=0.0, root3=(0.755, 0.0, 0.0), weight=1.6)
    an.eye((0.075, 0.03), 0.0045, eye_paint(hexc('#2a2420'), pupil=0.6), k=14, weight=0.35, bulge=0.5)
    return an


# ------------------------------------------------------------------------------------------- Rice's whale
def rices_whale(S, cell):
    an = Animal('whale_rices', 12.0, cell, S)
    an.side_frac, an.fin_rows = 0.84, 3
    b = Body(top=[(0, 0.0), (0.02, 0.008), (0.08, 0.02), (0.16, 0.036), (0.22, 0.052), (0.30, 0.064), (0.42, 0.07), (0.54, 0.068), (0.66, 0.056), (0.76, 0.04), (0.86, 0.026), (0.94, 0.01)],
             bot=[(0, -0.004), (0.02, -0.022), (0.08, -0.045), (0.16, -0.062), (0.24, -0.07), (0.34, -0.072), (0.46, -0.068), (0.58, -0.058), (0.68, -0.045), (0.78, -0.032), (0.87, -0.02), (0.94, -0.008)],
             wid=[(0, 0.004), (0.02, 0.016), (0.08, 0.036), (0.16, 0.054), (0.24, 0.064), (0.34, 0.068), (0.46, 0.064), (0.58, 0.05), (0.68, 0.034), (0.78, 0.018), (0.87, 0.011), (0.94, 0.018)],
             ymid=[(0, 0.5), (0.1, 0.36), (0.3, 0.42), (0.6, 0.5)], ebot=[(0, 2.5), (0.4, 2.2), (0.7, 2.0)], shear=[(0, 0.01), (0.1, 0)])
    back, flank, belly = hexc('#3d444b'), hexc('#59626a'), hexc('#d6cdc6')
    jaw = [(0.0, 0.0), (0.05, 0.0), (0.11, -0.004), (0.17, -0.012), (0.205, -0.022), (0.22, -0.03)]

    def paint(c):
        f = (c.Y - c.BOT) / np.maximum(c.TOP - c.BOT, 1e-6)
        col = mix(np.broadcast_to(flank, c.X.shape + (3,)), back, sstep(0.45, 0.8, f))
        col = mix(belly, col, sstep(0.18, 0.40, f + 0.08 * sstep(0.5, 0.75, c.X)))
        col = col * (1 + 0.08 * (fbm(c.X * 20, c.S * 20, 4, seed=3) - 0.5) * 2)[..., None]
        # pale chevron wash behind the head, cookie-cutter scars
        d, rid = cells(c.X / 0.03, c.S / 0.03, seed=4, jitter=1.0)
        col = mix(col, hexc('#7d858c'), 0.35 * sstep(0.09, 0.05, d) * (rid > 0.8) * sstep(0.25, 0.45, f))
        # throat grooves from the chin to the navel
        gm = sstep(0.60, 0.66, c.V) * sstep(0.015, 0.05, c.X) * sstep(0.60, 0.54, c.X)
        gr = np.cos(2 * PI * c.V / 0.0145)
        col = col * (1 - 0.22 * sstep(0.3, -0.8, gr) * gm)[..., None]
        H = 0.9 * gr * gm
        # three rostral ridges (the mark of the Bryde's whale complex) and the paired blowholes
        w = np.interp(c.X, [0.0, 0.2], [0.002, 0.03])
        rm = sstep(0.3, 0.7, c.NU) * sstep(0.005, 0.02, c.X) * sstep(0.21, 0.17, c.X)
        r3 = np.exp(-(c.LAT / 0.0035) ** 2) + np.exp(-((c.LAT - w) / 0.0035) ** 2)
        H = H + 1.6 * r3 * rm
        col = col * (1 + 0.14 * r3 * rm)[..., None]
        bh = sstep(1.0, 0.5, np.hypot((c.X - 0.212) / 0.012, (c.LAT - 0.006) / 0.004)) * sstep(0.6, 0.9, c.NU)
        col = col * (1 - 0.8 * bh)[..., None]
        H = H - 1.4 * bh + 0.8 * sstep(0.03, 0.0, np.abs(c.X - 0.195)) * np.exp(-(c.LAT / 0.02) ** 2) * sstep(0.6, 0.9, c.NU)
        # jaw line
        dm, _ = path_dist(c.X, c.Y, jaw)
        ml = sstep(0.0022, 0.0009, dm)
        col = col * (1 - 0.65 * ml)[..., None]
        col = mix(col, belly * 0.9, 0.35 * sstep(0.012, 0.003, dm) * (c.Y < np.interp(c.X, [j[0] for j in jaw], [j[1] for j in jaw])) * (c.X < 0.2))
        H = H - 1.0 * ml
        ed = np.hypot(c.X - 0.215, c.Y + 0.02)
        col = col * (1 - 0.35 * sstep(0.009, 0.004, ed))[..., None]
        H = H + 0.12 * fbm(c.X * 200, c.S * 200, 2, seed=5)
        return dict(col=col, h=H, nstr=2.4, rough=0.32 + 0.1 * sstep(0.2, 0.9, c.NU), metal=0.0, ao=1 - 0.3 * ml)

    an.body(b, paint, rings=78, around=30, x1=0.008)
    fd = fin_paint(back, back * 0.92, fleshy=True, rough=0.34)
    long_t = dict(n=9, lead_t=(0.3, 0.55, 0.8, 0.96), trail_t=(0.14, 0.4, 0.64, 0.84))
    A, B = on_back(b, 0.70, sharkfin(0.042, 0.03, apex=1.0, free=0.05, falc=0.3, bulge=0.10, **long_t))
    an.median('dorsal', A, B, fd, rows=4, thick=0.005, weight=0.8)
    A, B = sharkfin(0.03, 0.095, apex=1.6, free=0.05, falc=0.12, bulge=0.2, **long_t)
    an.paired('flipper', (0.285, -0.05), A, B, fd, sweep=18, droop=32, hint='x', rows=4, thick=0.006, weight=1.0, sink=0.006,
              under=fin_paint(belly * 0.9, flank, fleshy=True, rough=0.34))
    _fluke(an, 0.925, 0.07, 0.125, fd, fin_paint(flank * 1.1, back, fleshy=True, rough=0.34), 0.008, rows=5)
    an.eye((0.215, -0.02), 0.0042, eye_paint(hexc('#2a2420'), pupil=0.6), k=8, weight=0.3)
    return an


SPECIES = [bottlenose, manatee, rices_whale]
CELLS = [(0, 0, 2048, 560), (0, 560, 2048, 680), (0, 1240, 2048, 808)]
BUDGET = {'default': (3000, 12000)}
