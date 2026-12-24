"""Group C: sharks (2.5k to 4.5k triangles, whale shark 5k). One shared 2048 atlas.
Thick fins with their own undersides, gill slits, underslung mouth with a hint of teeth, eye with the pale lower lid."""
import math
import numpy as np
from .core import Animal, Body, pchip
from .paint import hexc, sstep, mix, ramp, fbm, cells, seg_dist, path_dist, fin_paint, eye_paint, PI
from .parts import skin, bars, sharkfin, on_back

BLACK = hexc('#141618')


def shark_paint(back, belly, f0=0.36, gills=(), gill_y=(-0.02, 0.03), mouth=None, eye=None, pattern=None, rough=0.5,
                soft=0.07, nostril=None, extra_h=None, teeth=True, flank=None):
    """Body painter: countershading split along the lower flank, gill slits, ventral mouth arc, nostrils."""
    back, belly = np.asarray(back, float), np.asarray(belly, float)
    f0c = f0 if callable(f0) else (lambda X: f0)

    def paint(c):
        f = (c.Y - c.BOT) / np.maximum(c.TOP - c.BOT, 1e-6)
        fb = f0c(c.X)
        t = sstep(fb - soft, fb + soft, f)
        top_col = mix(back * 1.12 if flank is None else np.asarray(flank, float), back * 0.86, sstep(0.0, 0.9, c.NU))
        col = mix(np.broadcast_to(belly, c.X.shape + (3,)), top_col, t)
        if pattern is not None:
            col = pattern(c, col, t, f)
        H = np.zeros(c.X.shape)
        AO = np.ones(c.X.shape)
        for xg in gills:
            y0, y1 = gill_y
            bend = 0.006 * np.sin(PI * np.clip((c.Y - y0) / (y1 - y0), 0, 1))
            d = np.abs(c.X - (xg - bend))
            m = sstep(0.0022, 0.0008, d) * sstep(y0 - 0.004, y0 + 0.004, c.Y) * sstep(y1 + 0.004, y1 - 0.004, c.Y)
            sh = sstep(0.012, 0.002, c.X - (xg - bend)) * (c.X > xg - bend) * sstep(y0, y0 + 0.006, c.Y) * sstep(y1, y1 - 0.006, c.Y)
            col = col * (1 - 0.5 * m - 0.10 * sh)[..., None]
            H = H - 1.0 * m + 0.25 * sh
            AO = AO * (1 - 0.45 * m)
        if mouth is not None:
            xm, hw, dep = mouth
            under = sstep(-0.15, -0.45, c.NU)
            arc = xm + dep * (c.LAT / hw) ** 2
            d = np.abs(c.X - arc)
            ends = sstep(hw, hw * 0.86, c.LAT)
            m = sstep(0.0030, 0.0012, d) * ends * under
            lip = sstep(0.012, 0.003, d) * ends * under
            col = col * (1 - 0.62 * m - 0.10 * lip)[..., None]
            if teeth:
                tm = sstep(0.0075, 0.0045, d) * (d > 0.0028) * (c.X > arc) * (c.LAT < hw * 0.85) * under * (np.cos(c.LAT / hw * 40) > 0.0)
                col = mix(col, hexc('#f2f0e8'), 0.7 * tm)
            H = H - 0.9 * m + 0.25 * lip
            AO = AO * (1 - 0.4 * m)
        if nostril is not None:
            xn, ln = nostril
            m = sstep(0.006, 0.003, np.hypot(c.X - xn, c.LAT - ln)) * sstep(-0.1, -0.4, c.NU)
            col = col * (1 - 0.7 * m)[..., None]
            H = H - 0.6 * m
        # faint lateral line and dermal denticle grain
        col = col * (1 + 0.05 * (fbm(c.X * 50, c.S * 50, 4, seed=3) - 0.5) * 2)[..., None]
        H = H + 0.14 * fbm(c.X * 220, c.S * 220, 2, seed=7)
        if extra_h is not None:
            H = H + extra_h(c)
        if eye is not None:
            ex, ey, er = eye
            d = np.hypot(c.X - ex, c.Y - ey)
            col = col * (1.0 - 0.3 * sstep(er * 1.7, er * 1.0, d))[..., None]
        R = rough + 0.08 * sstep(0.2, 0.9, c.NU)
        return dict(col=col, h=H, nstr=2.2, rough=R, metal=0.0, ao=AO)
    return paint


def shark_tail(body, tip, notch, fork, low, bulge=0.012, outline=None):
    """Caudal fin strip. Either the four landmarks (upper tip, subterminal notch, fork, lower lobe tip) or an explicit
    8 point outline running from the middle of the upper edge around the tip and back along the lower edge."""
    xe = body.x_end
    yt, yb = float(body.top(xe)), float(body.bot(xe))
    if outline is not None:
        B = list(outline)
    else:
        um = (xe + (tip[0] - xe) * 0.5, yt + (tip[1] - yt) * 0.5 + bulge)
        # terminal lobe: a small flag between the tip and the subterminal notch
        term = (tip[0] - 0.012, notch[1] + (tip[1] - notch[1]) * 0.42)
        tm = (notch[0] + (fork[0] - notch[0]) * 0.5 + 0.006, notch[1] + (fork[1] - notch[1]) * 0.5 - 0.004)
        lm = (xe + (low[0] - xe) * 0.45, yb + (low[1] - yb) * 0.5)
        B = [um, tip, term, notch, tm, fork, low, lm]
    n = len(B)
    A = [(xe - 0.02, yt * 0.9 + (yb * 0.9 - yt * 0.9) * k / (n - 1)) for k in range(n)]
    return A, B


def _fins(an, b, cfg, col, under, tips=None, tipw=0.22, thick=0.011, rows=3):
    """cfg: d1/d2/anal = (x0, chord, span, kwargs); pect/pelv = (root, chord, span, sweep, droop, kwargs); tail."""
    tips = tips or {}

    def fp(name, base=col):
        return fin_paint(base, base * 0.9, fleshy=True, tip=tips.get(name), tipw=tipw, rough=0.5, tip_s=(0.42, 0.22))
    for nm in ('d1', 'd2'):
        if cfg.get(nm):
            x0, ch, sp, kw = cfg[nm]
            A, B = on_back(b, x0, sharkfin(ch, sp, **kw))
            an.median(nm, A, B, fp(nm), rows=rows, thick=thick * (1.0 if nm == 'd1' else 0.4), weight=1.2 if nm == 'd1' else 0.7)
    if cfg.get('anal'):
        x0, ch, sp, kw = cfg['anal']
        A, B = on_back(b, x0, sharkfin(ch, sp, **kw), up=False)
        an.median('anal', A, B, fp('anal', under * 0.5 + col * 0.5), rows=rows, thick=thick * 0.4, weight=0.7)
    root, ch, sp, sw, dr, kw = cfg['pect']
    A, B = sharkfin(ch, sp, **kw)
    an.paired('pectoral', root, A, B, fp('pectoral'), sweep=sw, droop=dr, hint='x', rows=rows + 1, thick=thick,
              weight=1.3, sink=0.01, under=fin_paint(under, under * 0.95, fleshy=True, tip=tips.get('pectoral_under'), tipw=tipw, tip_s=(0.42, 0.22)))
    root, ch, sp, sw, dr, kw = cfg['pelv']
    A, B = sharkfin(ch, sp, **kw)
    an.paired('pelvic', root, A, B, fp('pelvic', under * 0.4 + col * 0.6), sweep=sw, droop=dr, hint='x', rows=rows, thick=thick * 0.45,
              weight=0.8, sink=0.006, under=fin_paint(under, under * 0.95, fleshy=True))
    A, B = shark_tail(b, *cfg['tail']) if not isinstance(cfg['tail'], dict) else shark_tail(b, None, None, None, None, **cfg['tail'])

    def tailfn(c, out):
        if tips.get('caudal_low') is not None:
            m = sstep(0.62, 0.78, c.Sg) * sstep(0.60, 0.85, c.Tg)
            out['col'] = mix(out['col'], tips['caudal_low'], m)
        if tips.get('caudal_edge') is not None:
            out['col'] = mix(out['col'], tips['caudal_edge'], 0.7 * sstep(0.86, 0.97, c.Tg))
    an.median('caudal', A, B, fin_paint(col, col * 0.88, fleshy=True, fn=tailfn), rows=rows + 1, thick=thick, g_tip=0.0, weight=1.6)


def _shark(name, L, cell, S, body, paint, cfg, col, under, eye, tips=None, rings=46, around=22, eye_paint_fn=None, thick=0.011, rows=3):
    an = Animal(name, L, cell, S)
    an.side_frac, an.fin_rows = 0.62, 2
    an.body(body, paint, rings=rings, around=around, x1=0.008)
    _fins(an, body, cfg, col, under, tips, thick=thick, rows=rows)
    ex, ey, er = eye
    an.eye((ex, ey), er, eye_paint_fn or eye_paint(hexc('#5e5c4a'), pupil=0.45, slit=True, lid=hexc('#5c605e')), k=8, weight=0.5)
    return an


SEC = dict(ymid=[(0, 0.42), (0.15, 0.40), (0.5, 0.46), (1.0, 0.5)], etop=2.1, ebot=[(0, 2.9), (0.3, 2.4), (0.7, 2.0)])


# ------------------------------------------------------------------------------------------- blacktip
def blacktip(S, cell):
    b = Body(top=[(0, 0.0), (0.02, 0.012), (0.06, 0.03), (0.12, 0.05), (0.20, 0.07), (0.30, 0.082), (0.40, 0.08), (0.52, 0.068), (0.64, 0.05), (0.72, 0.035), (0.76, 0.028)],
             bot=[(0, 0), (0.02, -0.008), (0.06, -0.022), (0.12, -0.045), (0.20, -0.068), (0.30, -0.08), (0.40, -0.078), (0.52, -0.064), (0.64, -0.044), (0.72, -0.03), (0.76, -0.024)],
             wid=[(0, 0), (0.02, 0.022), (0.06, 0.042), (0.12, 0.058), (0.22, 0.068), (0.32, 0.068), (0.45, 0.058), (0.58, 0.04), (0.70, 0.02), (0.76, 0.012)], **SEC)
    back, belly = hexc('#7e7f76'), hexc('#efeee8')

    def pattern(c, col, t, f):
        # the pale flank band: a white wedge running forward from the pelvic region into the grey
        band = sstep(0.36, 0.44, f) * sstep(0.56, 0.48, f) * sstep(0.34, 0.44, c.X) * sstep(0.66, 0.58, c.X)
        return mix(col, belly * 0.97, 0.75 * band)
    paint = shark_paint(back, belly, f0=0.36, gills=[0.190, 0.201, 0.212, 0.223, 0.234], gill_y=(-0.014, 0.022),
                        mouth=(0.062, 0.042, 0.035), eye=(0.075, 0.012, 0.008), pattern=pattern, nostril=(0.04, 0.022))
    cfg = dict(d1=(0.305, 0.105, 0.108, dict(apex=0.92, free=0.2, falc=0.2)), d2=(0.635, 0.036, 0.028, dict(apex=0.8, free=0.5, falc=0.05)),
               anal=(0.635, 0.036, 0.03, dict(apex=0.8, free=0.5, falc=0.12)),
               pect=((0.238, -0.052), 0.07, 0.165, 14, 28, dict(apex=1.35, free=0.12, falc=0.25)),
               pelv=((0.52, -0.056), 0.045, 0.042, 12, 38, dict(apex=0.9, free=0.3, falc=0.05)),
               tail=((1.0, 0.175), (0.972, 0.128), (0.842, 0.0), (0.872, -0.095)))
    tips = dict(d1=BLACK, d2=BLACK, pectoral=BLACK, pectoral_under=BLACK, pelvic=BLACK, caudal_low=BLACK, caudal_edge=hexc('#2a2c2c'))
    return _shark('shark_blacktip', 1.6, cell, S, b, paint, cfg, back, belly, (0.075, 0.012, 0.008), tips)


# ------------------------------------------------------------------------------------------- bull
def bull(S, cell):
    b = Body(top=[(0, 0.0), (0.008, 0.024), (0.03, 0.05), (0.08, 0.075), (0.17, 0.097), (0.27, 0.11), (0.38, 0.108), (0.50, 0.09), (0.62, 0.065), (0.70, 0.045), (0.75, 0.034)],
             bot=[(0, 0), (0.008, -0.014), (0.03, -0.032), (0.08, -0.06), (0.17, -0.09), (0.27, -0.108), (0.38, -0.106), (0.50, -0.088), (0.62, -0.058), (0.70, -0.038), (0.75, -0.028)],
             wid=[(0, 0), (0.008, 0.044), (0.03, 0.07), (0.08, 0.086), (0.18, 0.094), (0.30, 0.095), (0.42, 0.085), (0.56, 0.06), (0.68, 0.03), (0.75, 0.014)], **SEC)
    back, belly = hexc('#74777a'), hexc('#eeeeea')
    paint = shark_paint(back, belly, f0=0.34, gills=[0.176, 0.188, 0.200, 0.212, 0.224], gill_y=(-0.022, 0.022),
                        mouth=(0.045, 0.06, 0.045), eye=(0.055, 0.012, 0.006), nostril=(0.022, 0.03))
    cfg = dict(d1=(0.265, 0.118, 0.11, dict(apex=0.78, free=0.18, falc=0.06)), d2=(0.612, 0.052, 0.04, dict(apex=0.75, free=0.4, falc=0.04)),
               anal=(0.62, 0.046, 0.04, dict(apex=0.8, free=0.4, falc=0.14)),
               pect=((0.218, -0.072), 0.088, 0.185, 14, 30, dict(apex=1.25, free=0.12, falc=0.2)),
               pelv=((0.50, -0.078), 0.055, 0.05, 12, 38, dict(apex=0.9, free=0.3, falc=0.05)),
               tail=((1.0, 0.185), (0.972, 0.138), (0.838, 0.0), (0.868, -0.105)))
    dusk = hexc('#3c3f42')
    tips = dict(d1=None, pectoral_under=dusk, caudal_edge=dusk)
    return _shark('shark_bull', 2.6, cell, S, b, paint, cfg, back, belly, (0.055, 0.012, 0.006), tips,
                  eye_paint_fn=eye_paint(hexc('#6f6c58'), pupil=0.45, slit=False, lid=hexc('#6c706e')), thick=0.013)


# ------------------------------------------------------------------------------------------- tiger
def tiger(S, cell):
    b = Body(top=[(0, 0.0), (0.008, 0.02), (0.03, 0.042), (0.08, 0.064), (0.16, 0.082), (0.26, 0.092), (0.36, 0.09), (0.48, 0.072), (0.60, 0.048), (0.68, 0.03), (0.735, 0.022)],
             bot=[(0, 0), (0.008, -0.012), (0.03, -0.028), (0.08, -0.052), (0.16, -0.08), (0.26, -0.092), (0.36, -0.088), (0.48, -0.066), (0.60, -0.04), (0.68, -0.024), (0.735, -0.018)],
             wid=[(0, 0), (0.006, 0.05), (0.03, 0.076), (0.08, 0.088), (0.16, 0.09), (0.28, 0.088), (0.40, 0.072), (0.54, 0.045), (0.66, 0.028), (0.735, 0.024)],
             ymid=SEC['ymid'], etop=[(0, 2.8), (0.2, 2.2)], ebot=SEC['ebot'])
    back, belly = hexc('#6d7a7c'), hexc('#ebe9df')

    def pattern(c, col, t, f):
        n = fbm(c.X * 7, c.Y * 14, 3, seed=5)
        ph = (c.X - 0.10 * (f - 0.6) * 0.3 + 0.030 * (n - 0.5)) / 0.036
        st = sstep(0.45, 0.8, 0.5 + 0.5 * np.cos(2 * PI * ph))
        blot = sstep(0.38, 0.62, fbm(c.X * 26, c.Y * 26, 3, seed=8))
        st = st * sstep(0.22, 0.30, c.X) * sstep(0.36, 0.60, f) * (0.35 + 0.65 * blot)
        return mix(col, hexc('#394446'), 0.55 * st * t)
    paint = shark_paint(back, belly, f0=0.36, gills=[0.172, 0.183, 0.194, 0.205, 0.216], gill_y=(-0.016, 0.022),
                        mouth=(0.035, 0.066, 0.05), eye=(0.06, 0.018, 0.008), pattern=pattern, nostril=(0.015, 0.035))
    cfg = dict(d1=(0.288, 0.10, 0.085, dict(apex=0.88, free=0.22, falc=0.16)), d2=(0.61, 0.04, 0.028, dict(apex=0.8, free=0.5, falc=0.05)),
               anal=(0.615, 0.04, 0.034, dict(apex=0.8, free=0.45, falc=0.14)),
               pect=((0.218, -0.062), 0.078, 0.155, 14, 28, dict(apex=1.3, free=0.12, falc=0.22)),
               pelv=((0.50, -0.062), 0.05, 0.045, 12, 38, dict(apex=0.9, free=0.3, falc=0.05)),
               tail=((1.0, 0.185), (0.974, 0.142), (0.815, 0.0), (0.845, -0.085)))

    def tailbars(c, out):
        st = sstep(0.5, 0.85, 0.5 + 0.5 * np.cos(2 * PI * c.X / 0.034)) * sstep(0.0, 0.5, c.Tg)
        out['col'] = mix(out['col'], hexc('#394446'), 0.4 * st)
    an = _shark('shark_tiger', 3.6, cell, S, b, paint, cfg, back, belly, (0.06, 0.018, 0.008), dict(caudal_edge=hexc('#3c4446')),
                eye_paint_fn=eye_paint(hexc('#2c2e2c'), pupil=0.55, slit=False, lid=hexc('#5c605e')), thick=0.012)
    return an


# ------------------------------------------------------------------------------------------- nurse
def nurse(S, cell):
    b = Body(top=[(0, 0.0), (0.01, 0.018), (0.04, 0.036), (0.10, 0.055), (0.20, 0.072), (0.32, 0.08), (0.44, 0.074), (0.56, 0.058), (0.66, 0.042), (0.72, 0.034)],
             bot=[(0, 0), (0.01, -0.006), (0.04, -0.016), (0.10, -0.036), (0.20, -0.058), (0.32, -0.066), (0.44, -0.062), (0.56, -0.046), (0.66, -0.03), (0.72, -0.022)],
             wid=[(0, 0), (0.01, 0.04), (0.04, 0.068), (0.10, 0.082), (0.20, 0.085), (0.32, 0.08), (0.44, 0.062), (0.56, 0.04), (0.66, 0.024), (0.72, 0.013)],
             ymid=[(0, 0.34), (0.3, 0.36), (0.7, 0.45)], etop=[(0, 2.5), (0.4, 2.2)], ebot=[(0, 3.6), (0.4, 3.0), (0.7, 2.2)])
    back, belly = hexc('#9c8258'), hexc('#e6dcc2')

    def pattern(c, col, t, f):
        return mix(col, hexc('#c2aa7c'), 0.5 * sstep(0.6, 0.35, f) * t)
    paint = shark_paint(back, belly, f0=0.26, soft=0.12, gills=[0.160, 0.171, 0.182, 0.193, 0.202], gill_y=(-0.02, 0.008),
                        mouth=(0.022, 0.034, 0.012), eye=(0.065, 0.022, 0.0045), pattern=pattern, nostril=(0.012, 0.022), rough=0.55, teeth=False)
    rnd = dict(apex=0.70, free=0.14, falc=-0.04, bulge=0.14)
    cfg = dict(d1=(0.47, 0.085, 0.07, rnd), d2=(0.60, 0.07, 0.055, rnd),
               anal=(0.645, 0.05, 0.036, rnd),
               pect=((0.20, -0.048), 0.085, 0.135, 22, 22, dict(apex=1.0, free=0.1, falc=0.05, bulge=0.12)),
               pelv=((0.47, -0.052), 0.06, 0.05, 14, 35, dict(apex=0.85, free=0.3, falc=0.0)),
               tail=dict(outline=[(0.86, 0.05), (1.0, 0.062), (0.992, 0.03), (0.966, 0.012), (0.945, -0.014), (0.905, -0.034), (0.85, -0.035), (0.78, -0.028)]))
    an = _shark('shark_nurse', 2.4, cell, S, b, paint, cfg, back, belly, (0.065, 0.022, 0.0045), None,
                eye_paint_fn=eye_paint(hexc('#8a7c58'), pupil=0.4, slit=True), thick=0.008)
    # nasal barbels
    fl = fin_paint(back * 1.05, back * 0.9, fleshy=True)
    an.paired('barbel', None, [(-0.0035, 0), (0.0, 0), (0.0035, 0)], [(-0.0012, 0.023), (0.0, 0.026), (0.0012, 0.023)], fl, sweep=8, droop=82, hint='x',
              rows=2, thick=0.003, g_tip=0.4, root3=(0.013, -0.006, 0.02), weight=0.25)
    return an


# ------------------------------------------------------------------------------------------- bluntnose sixgill
def sixgill(S, cell):
    b = Body(top=[(0, 0.0), (0.01, 0.022), (0.04, 0.045), (0.10, 0.064), (0.20, 0.078), (0.32, 0.082), (0.44, 0.076), (0.56, 0.06), (0.66, 0.04), (0.71, 0.03)],
             bot=[(0, 0), (0.01, -0.012), (0.04, -0.03), (0.10, -0.052), (0.20, -0.07), (0.32, -0.078), (0.44, -0.072), (0.56, -0.052), (0.66, -0.032), (0.71, -0.024)],
             wid=[(0, 0), (0.01, 0.04), (0.04, 0.065), (0.10, 0.078), (0.20, 0.082), (0.32, 0.078), (0.44, 0.064), (0.56, 0.042), (0.66, 0.022), (0.71, 0.013)], **SEC)
    back, belly = hexc('#4c453e'), hexc('#928a80')

    def pattern(c, col, t, f):
        ll = sstep(0.012, 0.004, np.abs(f - 0.56)) * sstep(0.2, 0.3, c.X)
        return mix(col, hexc('#8d857a'), 0.6 * ll)
    paint = shark_paint(back, belly, f0=0.22, soft=0.14, gills=[0.138, 0.151, 0.164, 0.177, 0.190, 0.203], gill_y=(-0.045, 0.02),
                        mouth=(0.04, 0.062, 0.06), eye=(0.055, 0.008, 0.011), pattern=pattern, nostril=(0.014, 0.03), rough=0.55)
    cfg = dict(d1=(0.585, 0.066, 0.05, dict(apex=0.82, free=0.3, falc=0.08)), d2=None,
               anal=(0.638, 0.04, 0.03, dict(apex=0.8, free=0.4, falc=0.1)),
               pect=((0.218, -0.052), 0.076, 0.12, 18, 26, dict(apex=1.15, free=0.12, falc=0.12)),
               pelv=((0.50, -0.052), 0.06, 0.045, 12, 38, dict(apex=0.9, free=0.3, falc=0.05)),
               tail=((1.0, 0.14), (0.968, 0.10), (0.80, -0.01), (0.795, -0.055)))
    pale = hexc('#9a9288')
    return _shark('shark_sixgill', 3.5, cell, S, b, paint, cfg, back, belly, (0.055, 0.008, 0.011),
                  dict(caudal_edge=pale), eye_paint_fn=eye_paint(hexc('#3fae8a'), pupil=0.5, slit=False, glow=hexc('#49d6a6')), thick=0.012)


# ------------------------------------------------------------------------------------------- whale shark
def whale_shark(S, cell):
    b = Body(top=[(0, 0.012), (0.006, 0.03), (0.03, 0.048), (0.08, 0.066), (0.16, 0.085), (0.26, 0.098), (0.38, 0.10), (0.50, 0.085), (0.62, 0.06), (0.71, 0.038), (0.77, 0.03)],
             bot=[(0, -0.012), (0.006, -0.028), (0.03, -0.04), (0.08, -0.058), (0.16, -0.08), (0.26, -0.095), (0.38, -0.095), (0.50, -0.078), (0.62, -0.05), (0.71, -0.03), (0.77, -0.024)],
             wid=[(0, 0.07), (0.006, 0.082), (0.03, 0.095), (0.08, 0.105), (0.16, 0.108), (0.26, 0.105), (0.38, 0.09), (0.50, 0.068), (0.62, 0.044), (0.71, 0.028), (0.77, 0.024)],
             ymid=[(0, 0.5), (0.2, 0.45), (1, 0.5)], etop=[(0, 3.4), (0.15, 2.7), (0.4, 2.1)], ebot=[(0, 3.2), (0.2, 2.5), (0.6, 2.0)])
    back, belly, pale = hexc('#3b4d5d'), hexc('#eceae4'), hexc('#dfe6e4')
    ridges = (0.20, 0.31, 0.42)

    def spots(X, Sx, t):
        p = 0.027
        d, rid = cells(X / p, Sx / p, seed=2, jitter=0.6)
        rr = 0.15 + 0.14 * rid
        sp = sstep(rr + 0.05, rr - 0.04, d)
        ln = sstep(0.06, 0.025, np.abs(((X / p + 0.5) % 1.0) - 0.5)) * sstep(0.46, 0.56, fbm(X * 30, Sx * 50, 2, seed=4)) * 0.8
        d2, _ = cells(X / 0.011, Sx / 0.011, seed=6, jitter=0.9)
        head = sstep(0.30, 0.16, d2)
        hm = sstep(0.20, 0.13, X)
        return np.maximum(sp, 0.6 * ln) * (1 - hm) + head * hm

    def pattern(c, col, t, f):
        col = mix(col, pale, 0.9 * spots(c.X, c.S, t) * t)
        for v in ridges:
            col = col * (1 + 0.10 * np.exp(-((c.V - v) / 0.012) ** 2) * sstep(0.2, 0.3, c.X))[..., None]
        m = (c.X < 0.008) * (np.abs(c.Y) < 0.014)
        return mix(col, hexc('#1a1c20'), 0.9 * m)

    def ridge_h(c):
        h = np.zeros(c.X.shape)
        for v in ridges:
            h = h + 1.4 * np.exp(-((c.V - v) / 0.012) ** 2) * sstep(0.2, 0.3, c.X) * sstep(0.77, 0.7, c.X)
        return h
    paint = shark_paint(back, belly, f0=0.33, gills=[0.142, 0.160, 0.178, 0.196, 0.214], gill_y=(-0.04, 0.058),
                        mouth=None, eye=(0.035, 0.0, 0.004), pattern=pattern, extra_h=ridge_h, rough=0.5)
    cfg = dict(d1=(0.445, 0.098, 0.088, dict(apex=0.85, free=0.2, falc=0.1)), d2=(0.635, 0.04, 0.035, dict(apex=0.8, free=0.4, falc=0.05)),
               anal=(0.64, 0.036, 0.03, dict(apex=0.8, free=0.4, falc=0.12)),
               pect=((0.208, -0.058), 0.085, 0.17, 14, 24, dict(apex=1.3, free=0.1, falc=0.22)),
               pelv=((0.50, -0.058), 0.05, 0.04, 12, 38, dict(apex=0.9, free=0.3, falc=0.05)),
               tail=((1.0, 0.20), (0.975, 0.152), (0.872, 0.0), (0.905, -0.13)))
    an = Animal('shark_whale', 9.0, cell, S)
    an.side_frac, an.fin_rows = 0.66, 3
    an.body(b, paint, rings=62, around=32, x1=0.006, mirror=False)

    def spotfin(c, out):
        d, _ = cells(c.Sg * 7, c.Tg * 6, seed=3, jitter=0.6)
        out['col'] = mix(out['col'], pale, 0.85 * sstep(0.26, 0.16, d))
    # fins with the spotted upper side
    for nm in ('d1', 'd2'):
        x0, ch, sp, kw = cfg[nm]
        A, B = on_back(b, x0, sharkfin(ch, sp, n=9, lead_t=(0.3, 0.55, 0.8, 0.96), trail_t=(0.14, 0.4, 0.64, 0.84), **kw))
        an.median(nm, A, B, fin_paint(back, back * 0.9, fleshy=True, fn=spotfin), rows=4, thick=0.012 if nm == 'd1' else 0.007, weight=1.2 if nm == 'd1' else 0.7)
    x0, ch, sp, kw = cfg['anal']
    A, B = on_back(b, x0, sharkfin(ch, sp, **kw), up=False)
    an.median('anal', A, B, fin_paint(belly * 0.8, belly * 0.75, fleshy=True), rows=3, thick=0.006, weight=0.6)
    root, ch, sp, sw, dr, kw = cfg['pect']
    A, B = sharkfin(ch, sp, n=9, lead_t=(0.3, 0.55, 0.8, 0.96), trail_t=(0.14, 0.4, 0.64, 0.84), **kw)
    an.paired('pectoral', root, A, B, fin_paint(back, back * 0.9, fleshy=True, fn=spotfin), sweep=sw, droop=dr, hint='x', rows=5, thick=0.012,
              weight=1.3, sink=0.01, under=fin_paint(belly, belly * 0.92, fleshy=True))
    root, ch, sp, sw, dr, kw = cfg['pelv']
    A, B = sharkfin(ch, sp, **kw)
    an.paired('pelvic', root, A, B, fin_paint(back, back * 0.9, fleshy=True), sweep=sw, droop=dr, hint='x', rows=3, thick=0.007,
              weight=0.7, sink=0.006, under=fin_paint(belly, belly * 0.92, fleshy=True))
    A, B = shark_tail(b, *cfg['tail'])
    an.median('caudal', A, B, fin_paint(back, back * 0.88, fleshy=True, fn=spotfin), rows=5, thick=0.008, g_tip=0.0, weight=1.6)
    an.eye((0.035, 0.0), 0.0045, eye_paint(hexc('#4a4a44'), pupil=0.5), k=8, weight=0.4)
    return an


SPECIES = [blacktip, bull, tiger, nurse, sixgill, whale_shark]
CELLS = [(0, 0, 2048, 300), (0, 300, 2048, 300), (0, 600, 2048, 300), (0, 900, 2048, 300), (0, 1200, 2048, 300), (0, 1500, 2048, 548)]
BUDGET = {'default': (2500, 4500), 'shark_whale': (4000, 5000)}
