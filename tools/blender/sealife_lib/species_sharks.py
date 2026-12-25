"""Group C: sharks (2.5k to 4.5k triangles, whale shark 5k). One shared 2048 atlas.
Thick fins with their own undersides, gill slits, underslung mouth with a hint of teeth, eye with the pale lower lid."""
import math
import numpy as np
from .core import Animal, Body, pchip
from .paint import hexc, sstep, mix, ramp, fbm, cells, seg_dist, path_dist, fin_paint, eye_paint, PI
from .parts import skin, bars, sharkfin, on_back

BLACK = hexc('#141618')


class Mouth:
    """The mouth of a shark, cut into the body: an arch under the snout whose corners run back along the side of the head.
    xm: where it crosses the belly line, xc / thc: station and section angle of the corners, w: half of how far it stands open."""

    def __init__(self, xm, xc, thc=0.60, w=0.0055, p=2.0, deep=0.016, jaw=0.003):
        self.xm, self.xc, self.thc, self.w, self.p, self.deep, self.jaw = xm, xc, thc * PI, w, p, deep, jaw

    def at(self, th):
        s = np.clip((PI - np.asarray(th, float)) / (PI - self.thc), 0, 2)
        return s, self.xm + (self.xc - self.xm) * np.minimum(s, 1.15) ** self.p

    def field(self, x, th):
        """(distance behind the middle of the gap, half width of the gap here, 1 inside the arch fading out at the corners)"""
        s, xa = self.at(th)
        return x - xa, self.w * (0.30 + 0.70 * np.sqrt(np.clip(1 - s * s * 0.96, 0, 1))), sstep(1.0, 0.90, s)

    def disp(self, x, th):
        d, w, f = self.field(x, th)
        gap = sstep(w + 0.0035, w * 0.6, np.abs(d))
        lip = np.exp(-((d + w + 0.007) / 0.006) ** 2)
        jaw = np.exp(-((d - w - 0.012) / 0.012) ** 2)
        # (the cut runs shallow well before the corner: there it lies along the rings of the loft, which would saw it into steps)
        s, _ = self.at(th)
        cut = sstep(0.90, 0.52, s)
        return f * (-self.deep * gap * cut + 0.0018 * lip * (0.35 + 0.65 * cut) + self.jaw * jaw)

    def teeth(self, body, n=17, h=0.007, low=0.7, lean=0.3):
        """Blades along both edges of the gap, on the +z side (mirrored by the builder)."""
        out = []
        for up in (True, False):
            ss = np.linspace(0.02, 0.76, n + 1)
            pts = []
            for q in ss:
                th = PI - q * (PI - self.thc)
                _, xa = self.at(th)
                _, w, _ = self.field(xa, th)
                x = float(xa + (-1 if up else 1) * (w + 0.0012))
                X, Y, Z = body.section(np.array([x]), np.array([th]))
                pts.append(np.array([float(X[0]), float(Y[0]), float(Z[0])]))
            for k in range(n):
                a, b = pts[k], pts[k + 1]
                hh = h * (1.0 if up else low) * (1 - 0.55 * (k / n) ** 1.5)
                m = 0.5 * (a + b)
                side = 0.35 * m[2] / max(pts[-1][2], 1e-6)
                if up:
                    d = np.array([lean, -1.0, -side])
                else:
                    d = np.array([-0.55, 0.75, -side * 0.4])
                g = 0.04 * (b - a)
                out.append((a + g, b - g, m + d / np.linalg.norm(d) * hh))
        return out


def shark_disp(mouth, eye, keel=None):
    """What the loft cannot do: the cut of the mouth, a brow over the eye, a hollow round it, keels before the tail."""
    ex, ey, er = eye

    def f(x, th, y, lat):
        d = np.zeros(np.broadcast(np.asarray(x, float), np.asarray(th, float)).shape)
        if mouth is not None:
            d = d + mouth.disp(x, th)
        r2 = ((x - ex) / (er * 1.9)) ** 2 + ((y - ey) / (er * 1.5)) ** 2
        d = d - 0.30 * er * np.exp(-r2) * (lat > 0.004)
        d = d + 0.32 * er * np.exp(-((x - ex) / (er * 3.2)) ** 2 - ((y - ey - er * 1.7) / (er * 0.9)) ** 2) * (lat > 0.004)
        if keel is not None:
            d = d + keel[2] * sstep(keel[0], keel[1], x) * np.exp(-((th - PI * 0.5) / 0.22) ** 2)
        return d
    return f


def shark_paint(back, belly, f0=0.36, gills=(), gill_y=(-0.02, 0.03), mouth=None, eye=None, pattern=None, rough=0.42,
                soft=0.07, nostril=None, extra_h=None, flank=None, torn=0.10, gill_w=1.0, scars=0.0):
    """Body painter: a torn edge between the dark back and the pale belly, gill flaps, the inside of the mouth, nostrils,
    skin that is mottled and worn instead of one flat grey."""
    back, belly = np.asarray(back, float), np.asarray(belly, float)
    f0c = f0 if callable(f0) else (lambda X: f0)

    def paint(c):
        f = (c.Y - c.BOT) / np.maximum(c.TOP - c.BOT, 1e-6)
        n1 = fbm(c.X * 22, c.S * 30, 4, seed=21)
        n2 = fbm(c.X * 70, c.S * 80, 3, seed=22)
        fb = f0c(c.X) + torn * (n1 - 0.5) * 2 + torn * 0.5 * (n2 - 0.5) * 2
        t = sstep(fb - soft, fb + soft, f)
        side = back * 1.30 if flank is None else np.asarray(flank, float)
        top_col = mix(side, back * 0.74, sstep(-0.10, 0.80, c.NU))
        col = mix(np.broadcast_to(belly, c.X.shape + (3,)), top_col, t)
        # the belly is not paper white: a little warmer and dirtier low down and toward the tail
        col = col * (1 - 0.16 * (1 - t) * fbm(c.X * 16, c.S * 40, 3, seed=31))[..., None]
        if pattern is not None:
            col = pattern(c, col, t, f)
        H = np.zeros(c.X.shape)
        AO = np.ones(c.X.shape)
        for k, xg in enumerate(gills):
            y0, y1 = gill_y
            hh = y1 - y0
            y0, y1 = y0 + hh * (0.10, 0.02, 0.0, 0.05, 0.16, 0.2)[k], y1 - hh * (0.0, 0.03, 0.05, 0.10, 0.20, 0.26)[k]
            q = np.clip((c.Y - y0) / (y1 - y0), 0, 1)
            bend = (0.010 - 0.0012 * k) * np.sin(PI * q) + (0.004 - 0.003 * k) * (q - 0.5) + 0.0025 * (fbm(c.Y * 60, c.Y * 0 + k * 3.7, 2, seed=61) - 0.5)
            dg = c.X - (xg - bend)
            on = sstep(y0 - 0.004, y0 + 0.007, c.Y) * sstep(y1 + 0.004, y1 - 0.007, c.Y)
            ww = 0.0010 * gill_w * (0.3 + 0.7 * np.sin(PI * np.clip(q * 1.1, 0, 1)))
            m = sstep(ww + 0.0010, ww * 0.4, np.abs(dg)) * on
            flap = sstep(-0.0105, -0.001, dg) * (dg < 0) * on          # the flap in front of the slit swells and catches light
            sh = sstep(0.008, 0.0, dg) * (dg > 0) * on
            col = col * (1 + 0.10 * flap - 0.30 * sh)[..., None]
            col = mix(col, hexc('#241f20'), 0.80 * m)
            H = H - 1.6 * m + 1.0 * flap - 0.5 * sh
            AO = AO * (1 - 0.5 * m - 0.12 * sh)
        if mouth is not None:
            d, w, inn = mouth.field(c.X, c.TH)
            sg = np.clip((PI - c.TH) / (PI - mouth.thc), 0, 1.2)
            w = w * (1 - 0.62 * sstep(0.62, 0.98, sg))                # the gap closes to a line toward the corner
            gap = sstep(w + 0.0011, w - 0.0011, np.abs(d)) * inn
            gum = sstep(w + 0.0040, w + 0.001, np.abs(d)) * inn * (1 - gap) * sstep(0.95, 0.75, sg)
            white = sstep(0.055, 0.02, np.abs(d - 0.01)) * inn
            col = mix(col, belly * 1.02, 0.55 * white)
            col = mix(col, hexc('#a98785'), 0.60 * gum)
            col = mix(col, mix(hexc('#1c0c0e'), mix(hexc('#5c2c2c'), hexc('#2a1c1e'), sstep(0.6, 0.9, sg)), sstep(0.2, 1.0, np.abs(d) / np.maximum(w, 1e-6))), gap)
            fold = np.exp(-((d - w - 0.022) / 0.0022) ** 2) * inn
            # the furrow that runs on past the corner of the mouth
            s, _ = mouth.at(c.TH)
            fur = np.exp(-((c.X - mouth.xc - 0.003) / 0.007) ** 2) * np.exp(-((s - 1.02) / 0.045) ** 2)
            col = col * (1 - 0.13 * fold - 0.22 * fur)[..., None]
            H = H - 0.8 * fold - 0.5 * fur
            AO = AO * (1 - 0.55 * gap)
        if nostril is not None:
            xn, thn = nostril
            r = np.hypot((c.X - xn) / 0.0060, (c.TH - thn * PI) / 0.10)
            m = sstep(1.0, 0.55, r)
            rimn = np.exp(-((r - 1.25) / 0.3) ** 2)
            col = col * (1 - 0.78 * m + 0.05 * rimn)[..., None]
            H = H - 1.4 * m + 0.5 * rimn
        # sensory pores on the snout, a lateral line, worn and mottled skin, the grain of the denticles
        if gills:
            pore, pid = cells(c.X * 210, c.S * 210, seed=12, jitter=0.95)
            snout = sstep(gills[0] * 0.42, gills[0] * 0.15, c.X) * sstep(0.10, -0.35, c.NU) * (pid > 0.55)
            col = col * (1 - 0.20 * sstep(0.18, 0.10, pore) * snout)[..., None]
            H = H - 0.12 * sstep(0.20, 0.10, pore) * snout
            ll = np.exp(-((f - 0.60) / 0.012) ** 2) * sstep(gills[-1], gills[-1] + 0.05, c.X)
            col = col * (1 - 0.10 * ll)[..., None]
            H = H - 0.35 * ll
        big = fbm(c.X * 9, c.S * 14, 4, seed=3)
        fine = fbm(c.X * 90, c.S * 90, 3, seed=4)
        col = col * (1 + (0.20 * (big - 0.5) + 0.13 * (fine - 0.5)) * 2 * (0.45 + 0.55 * t))[..., None]
        if scars > 0:
            sc = fbm(c.X * 5 + 3, c.S * 220, 2, seed=41)
            pale = sstep(0.80, 0.90, sc) * sstep(0.52, 0.66, fbm(c.X * 12, c.S * 18, 2, seed=42)) * t
            col = mix(col, belly * 0.92, scars * pale)
        H = H + 0.22 * fbm(c.X * 260, c.S * 260, 2, seed=7) + 0.25 * fine
        if extra_h is not None:
            H = H + extra_h(c)
        if eye is not None:
            ex, ey, er = eye
            de = np.hypot(c.X - ex, (c.Y - ey) * 1.15)
            col = col * (1.0 - 0.50 * sstep(er * 2.0, er * 0.95, de))[..., None]
            AO = AO * (1 - 0.35 * sstep(er * 1.7, er * 0.9, de))
        R = rough + 0.10 * (fine - 0.5) + 0.06 * (1 - t)
        return dict(col=col, h=H, nstr=2.4, rough=R, metal=0.0, ao=AO)
    return paint


def tooth_paint(c):
    return dict(col=mix(hexc('#cfc3a8'), hexc('#fbf8f0'), sstep(0.0, 0.45, c.Q * 0.5 + 0.5)), h=None, rough=0.22, metal=0.0)


def run_up(top, bot, wid, tip, x1, thin=0.004):
    """Body profiles whose last stretch climbs into the upper lobe of the tail (the spine of a shark does) and thins to nothing."""
    (x0, yt), (_, yb) = top[-1], bot[-1]
    k = (x1 - x0) / (tip[0] - x0)
    y1 = 0.5 * (yt + yb) * (1 - k) + tip[1] * k * 0.93 + 0.004
    xm = 0.5 * (x0 + x1)
    ym = 0.5 * (0.5 * (yt + yb) + y1) - 0.12 * (y1 - 0.5 * (yt + yb))
    ht = yt - yb
    top += [(xm, ym + ht * 0.34), (x1, y1 + ht * 0.10)]
    bot += [(xm, ym - ht * 0.34), (x1, y1 - ht * 0.10)]
    wid += [(xm, wid[-1][1] * 0.45), (x1, thin)]
    return x0


def shark_tail(body, tip, notch, fork, low, bulge=0.016, outline=None, x0=None):
    """Caudal fin strip. Either the four landmarks (upper tip, subterminal notch, fork, lower lobe tip) or an explicit
    8 point outline running from the middle of the upper edge around the tip and back along the lower edge."""
    xe = body.x_end if x0 is None else x0
    yt, yb = float(body.top(xe)), float(body.bot(xe))
    if outline is not None:
        B = list(outline)
        n = len(B)
        A = [(xe - 0.02, yt * 0.9 + (yb * 0.9 - yt * 0.9) * k / (n - 1)) for k in range(n)]
        return A, B, None
    P = lambda t, b: (xe + (tip[0] - xe) * t, yt + (tip[1] - yt) * (t ** 1.12) + b)
    # up the leading edge (a long low bow), round the tip, the flag behind the notch, down into the fork, out to the lower lobe
    term = (tip[0] - 0.004, notch[1] + (tip[1] - notch[1]) * 0.40)
    tm1 = (fork[0] + (notch[0] - fork[0]) * 0.58, fork[1] + (notch[1] - fork[1]) * 0.66)
    tm2 = (fork[0] + (notch[0] - fork[0]) * 0.18, fork[1] + (notch[1] - fork[1]) * 0.30)
    lt = (fork[0] + (low[0] - fork[0]) * 0.42 - 0.004, fork[1] + (low[1] - fork[1]) * 0.46)
    ll = (xe + (low[0] - xe) * 0.62, yb + (low[1] - yb) * 0.70)
    B = [P(0.14, bulge * 0.55), P(0.45, bulge), P(0.78, bulge * 0.7), tip, term, notch, tm1, tm2, fork, lt, low, ll, (xe + 0.004, yb - 0.003)]
    ax = [0.10, 0.34, 0.55, 0.72, 0.78, 0.74, 0.55, 0.36, 0.22, 0.14, 0.08, 0.03, 0.0]
    A = []
    for q in ax:
        x = xe - 0.012 + (body.x_end - xe) * q * 0.95
        A.append((x, 0.5 * (float(body.top(min(x, body.x_end))) + float(body.bot(min(x, body.x_end))))))
    return A, B, [3, 4, 5, 10]


def worn(paint):
    """A shark's fin is skin over a plate of cartilage: mottled, a little ribbed, thin and dark toward the edge behind."""
    def f(c):
        out = paint(c)
        n = fbm(c.Sg * 9, c.Tg * 7, 4, seed=51)
        g = fbm(c.Sg * 70, c.Tg * 60, 2, seed=52)
        rear = sstep(0.62, 1.0, c.Sg) * sstep(0.1, 0.5, c.Tg)
        lead = sstep(0.10, 0.0, c.Sg)
        out['col'] = np.asarray(out['col']) * (1 + 0.34 * (n - 0.5) + 0.14 * (g - 0.5) - 0.20 * rear + 0.10 * lead)[..., None]
        out['h'] = 0.5 * g + 0.25 * np.sin(c.Sg * 46 + 3 * n) * sstep(0.35, 1.0, c.Tg)
        out['nstr'] = 1.6
        return out
    return f


def _fins(an, b, cfg, col, under, tips=None, tipw=0.22, thick=0.011, rows=3):
    """cfg: d1/d2/anal = (x0, chord, span, kwargs); pect/pelv = (root, chord, span, sweep, droop, kwargs); tail."""
    tips = tips or {}

    def fp(name, base=col):
        return worn(fin_paint(base * 0.82, base * 0.86, fleshy=True, tip=tips.get(name), tipw=tipw, rough=0.44, tip_s=(0.42, 0.22)))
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
    A, B, cor = shark_tail(b, *cfg['tail'], x0=cfg.get('tail_x0')) if not isinstance(cfg['tail'], dict) else shark_tail(b, None, None, None, None, **cfg['tail'])

    def tailfn(c, out):
        if tips.get('caudal_low') is not None:
            m = np.exp(-((c.Sg - 0.84) / 0.10) ** 2) * sstep(0.55, 0.85, c.Tg)
            out['col'] = mix(out['col'], tips['caudal_low'], m)
        if tips.get('caudal_edge') is not None:
            out['col'] = mix(out['col'], tips['caudal_edge'], 0.7 * sstep(0.86, 0.97, c.Tg))
    an.median('caudal', A, B, worn(fin_paint(col * 0.9, col * 0.8, fleshy=True, fn=tailfn)), rows=rows + 2, thick=thick * 0.8, g_tip=0.0, weight=1.6, corners=cor)


def head_rings(body, xhead, n_head, n_rest, x1=0.0025):
    """Stations close together where the mouth and the eyes are, wider apart behind."""
    a = x1 + (xhead - x1) * np.linspace(0, 1, n_head) ** 1.15
    b = xhead + (body.x_end - xhead) * np.linspace(0, 1, n_rest + 1)[1:] ** 1.12
    return [body.x0] + list(a) + list(b)


def _shark(name, L, cell, S, body, paint, cfg, col, under, eye, tips=None, rings=52, around=44, eye_paint_fn=None, thick=0.011, rows=5,
           mouth=None, teeth=None, keel=None, head=38):
    an = Animal(name, L, cell, S)
    an.side_frac, an.fin_rows = 0.70, 3
    an.fine, an.root = 3, 0.8
    body.warp = 0.62
    body.disp = shark_disp(mouth, eye, keel)
    xh = (mouth.xc if mouth is not None else 0.08) + 0.035
    an.body(body, paint, around=around, xs=head_rings(body, xh, head, rings))
    _fins(an, body, cfg, col, under, tips, thick=thick, rows=rows)
    ex, ey, er = eye
    an.eye((ex, ey), er, eye_paint_fn or eye_paint(hexc('#5e5c4a'), pupil=0.45, slit=True, lid=hexc('#5c605e')), k=16, weight=0.5, bulge=0.55, sink=0.25)
    if teeth is not None and mouth is not None:
        an.teeth(mouth.teeth(body, **teeth), tooth_paint)
    return an


SEC = dict(ymid=[(0, 0.42), (0.15, 0.40), (0.5, 0.46), (1.0, 0.5)], etop=2.1, ebot=[(0, 2.9), (0.3, 2.4), (0.7, 2.0)])


# ------------------------------------------------------------------------------------------- blacktip
def blacktip(S, cell):
    top = [(0, 0.0), (0.02, 0.012), (0.06, 0.03), (0.12, 0.05), (0.20, 0.07), (0.30, 0.082), (0.40, 0.08), (0.52, 0.068), (0.64, 0.05), (0.72, 0.035), (0.76, 0.028)]
    bot = [(0, 0), (0.02, -0.008), (0.06, -0.022), (0.12, -0.045), (0.20, -0.068), (0.30, -0.08), (0.40, -0.078), (0.52, -0.064), (0.64, -0.044), (0.72, -0.03), (0.76, -0.024)]
    wid = [(0, 0), (0.02, 0.022), (0.06, 0.042), (0.12, 0.058), (0.22, 0.068), (0.32, 0.068), (0.45, 0.058), (0.58, 0.04), (0.70, 0.02), (0.76, 0.012)]
    tx = run_up(top, bot, wid, (1.0, 0.175), 0.86)
    b = Body(top=top, bot=bot, wid=wid, **SEC)
    back, belly = hexc('#7e7f76'), hexc('#efeee8')

    def pattern(c, col, t, f):
        # the pale flank band: a white wedge running forward from the pelvic region into the grey
        band = sstep(0.36, 0.44, f) * sstep(0.56, 0.48, f) * sstep(0.34, 0.44, c.X) * sstep(0.66, 0.58, c.X)
        return mix(col, belly * 0.97, 0.75 * band)
    eye = (0.078, 0.014, 0.0078)
    mouth = Mouth(0.062, 0.112, 0.615, w=0.0042, deep=0.013)
    paint = shark_paint(back, belly, f0=0.38, gills=[0.186, 0.199, 0.212, 0.224, 0.235], gill_y=(-0.034, 0.030),
                        mouth=mouth, eye=eye, pattern=pattern, nostril=(0.040, 0.70))
    cfg = dict(tail_x0=tx, d1=(0.305, 0.105, 0.108, dict(apex=0.92, free=0.2, falc=0.2)), d2=(0.635, 0.036, 0.028, dict(apex=0.8, free=0.5, falc=0.05)),
               anal=(0.635, 0.036, 0.03, dict(apex=0.8, free=0.5, falc=0.12)),
               pect=((0.236, -0.050), 0.074, 0.180, 16, 24, dict(apex=1.35, free=0.12, falc=0.25)),
               pelv=((0.52, -0.056), 0.045, 0.042, 12, 38, dict(apex=0.9, free=0.3, falc=0.05)),
               tail=((1.0, 0.175), (0.972, 0.128), (0.842, 0.0), (0.872, -0.095)))
    tips = dict(d1=BLACK, d2=BLACK, pectoral=BLACK, pectoral_under=BLACK, pelvic=BLACK, caudal_low=BLACK, caudal_edge=hexc('#2a2c2c'))
    return _shark('shark_blacktip', 1.6, cell, S, b, paint, cfg, back, belly, eye, tips, mouth=mouth, teeth=dict(n=16, h=0.006),
                  eye_paint_fn=eye_paint(hexc('#8d8a63'), pupil=0.42, slit=True, lid=hexc('#8d9190')))


# ------------------------------------------------------------------------------------------- bull
def bull(S, cell):
    top = [(0, 0.0), (0.008, 0.024), (0.03, 0.05), (0.08, 0.075), (0.17, 0.097), (0.27, 0.11), (0.38, 0.108), (0.50, 0.09), (0.62, 0.065), (0.70, 0.045), (0.75, 0.034)]
    bot = [(0, 0), (0.008, -0.014), (0.03, -0.032), (0.08, -0.06), (0.17, -0.09), (0.27, -0.108), (0.38, -0.106), (0.50, -0.088), (0.62, -0.058), (0.70, -0.038), (0.75, -0.028)]
    wid = [(0, 0), (0.008, 0.044), (0.03, 0.07), (0.08, 0.086), (0.18, 0.094), (0.30, 0.095), (0.42, 0.085), (0.56, 0.06), (0.68, 0.03), (0.75, 0.014)]
    tx = run_up(top, bot, wid, (1.0, 0.185), 0.86)
    b = Body(top=top, bot=bot, wid=wid, **SEC)
    back, belly = hexc('#74777a'), hexc('#eeeeea')
    eye = (0.056, 0.016, 0.0056)
    mouth = Mouth(0.044, 0.104, 0.60, w=0.0052, deep=0.017)
    paint = shark_paint(back, belly, f0=0.36, gills=[0.170, 0.184, 0.198, 0.211, 0.223], gill_y=(-0.048, 0.036),
                        mouth=mouth, eye=eye, nostril=(0.022, 0.72), scars=0.35)
    cfg = dict(tail_x0=tx, d1=(0.265, 0.118, 0.11, dict(apex=0.78, free=0.18, falc=0.06)), d2=(0.612, 0.052, 0.04, dict(apex=0.75, free=0.4, falc=0.04)),
               anal=(0.62, 0.046, 0.04, dict(apex=0.8, free=0.4, falc=0.14)),
               pect=((0.218, -0.070), 0.092, 0.200, 16, 26, dict(apex=1.25, free=0.12, falc=0.2)),
               pelv=((0.50, -0.078), 0.055, 0.05, 12, 38, dict(apex=0.9, free=0.3, falc=0.05)),
               tail=((1.0, 0.185), (0.972, 0.138), (0.838, 0.0), (0.868, -0.105)))
    dusk = hexc('#3c3f42')
    tips = dict(d1=None, pectoral_under=dusk, caudal_edge=dusk)
    return _shark('shark_bull', 2.6, cell, S, b, paint, cfg, back, belly, eye, tips, mouth=mouth, teeth=dict(n=17, h=0.0072),
                  eye_paint_fn=eye_paint(hexc('#7d7758'), pupil=0.45, slit=False, lid=hexc('#7c807e')), thick=0.013)


# ------------------------------------------------------------------------------------------- tiger
def tiger(S, cell):
    top = [(0, 0.0), (0.008, 0.02), (0.03, 0.042), (0.08, 0.064), (0.16, 0.082), (0.26, 0.092), (0.36, 0.088), (0.48, 0.066), (0.60, 0.041), (0.68, 0.026), (0.735, 0.021)]
    bot = [(0, 0), (0.008, -0.012), (0.03, -0.028), (0.08, -0.052), (0.16, -0.08), (0.26, -0.092), (0.36, -0.086), (0.48, -0.060), (0.60, -0.034), (0.68, -0.021), (0.735, -0.017)]
    wid = [(0, 0), (0.006, 0.05), (0.03, 0.076), (0.08, 0.088), (0.16, 0.09), (0.28, 0.088), (0.40, 0.072), (0.54, 0.045), (0.66, 0.028), (0.735, 0.024)]
    tx = run_up(top, bot, wid, (1.0, 0.185), 0.85)
    b = Body(top=top, bot=bot, wid=wid, ymid=SEC['ymid'], etop=[(0, 2.8), (0.2, 2.2)], ebot=SEC['ebot'])
    back, belly = hexc('#6d7a7c'), hexc('#ebe9df')

    eye = (0.066, 0.020, 0.0092)
    mouth = Mouth(0.036, 0.108, 0.585, w=0.0060, deep=0.018, p=2.2)

    def pattern(c, col, t, f):
        # broken bars that lean and split, darkest high on the flank, spots between them; faint in front of the gills
        n = fbm(c.X * 7, c.Y * 14, 3, seed=5)
        n2 = fbm(c.X * 24, c.Y * 30, 3, seed=6)
        ph = (c.X - 0.10 * (f - 0.6) * 0.42 + 0.040 * (n - 0.5) + 0.012 * (n2 - 0.5)) / 0.031
        st = sstep(0.50, 0.74, 0.5 + 0.5 * np.cos(2 * PI * ph))
        blot = sstep(0.40, 0.56, fbm(c.X * 30, c.Y * 22, 3, seed=8))
        st = st * (0.25 + 0.75 * blot)
        d, rid = cells(c.X / 0.017, c.S / 0.015, seed=9, jitter=0.9)
        sp = sstep(0.34, 0.22, d) * (rid > 0.45) * 0.8
        m = np.maximum(st, sp) * sstep(0.20, 0.29, c.X) * sstep(0.34, 0.52, f) * (1 - 0.35 * sstep(0.45, 0.95, c.NU))
        return mix(col, hexc('#2b3436'), 0.66 * m * t)
    paint = shark_paint(back, belly, f0=0.37, gills=[0.166, 0.179, 0.192, 0.204, 0.215], gill_y=(-0.042, 0.032),
                        mouth=mouth, eye=eye, pattern=pattern, nostril=(0.014, 0.735), scars=0.45, torn=0.13)
    cfg = dict(tail_x0=tx, d1=(0.288, 0.10, 0.085, dict(apex=0.88, free=0.22, falc=0.16)), d2=(0.61, 0.04, 0.028, dict(apex=0.8, free=0.5, falc=0.05)),
               anal=(0.615, 0.04, 0.034, dict(apex=0.8, free=0.45, falc=0.14)),
               pect=((0.216, -0.060), 0.086, 0.180, 16, 24, dict(apex=1.3, free=0.12, falc=0.22)),
               pelv=((0.50, -0.062), 0.05, 0.045, 12, 38, dict(apex=0.9, free=0.3, falc=0.05)),
               tail=((1.0, 0.185), (0.972, 0.136), (0.806, 0.004), (0.832, -0.088)))

    def tailbars(c, out):
        st = sstep(0.5, 0.85, 0.5 + 0.5 * np.cos(2 * PI * c.X / 0.034)) * sstep(0.0, 0.5, c.Tg)
        out['col'] = mix(out['col'], hexc('#394446'), 0.4 * st)
    an = _shark('shark_tiger', 3.6, cell, S, b, paint, cfg, back, belly, eye, dict(caudal_edge=hexc('#3c4446')),
                eye_paint_fn=eye_paint(hexc('#34362f'), pupil=0.62, slit=False), thick=0.012, mouth=mouth, teeth=dict(n=16, h=0.0085, lean=0.5),
                keel=(0.60, 0.70, 0.006))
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
    mouth = Mouth(0.022, 0.036, 0.76, w=0.0022, deep=0.008, jaw=0.002)
    paint = shark_paint(back, belly, f0=0.26, soft=0.12, gills=[0.160, 0.171, 0.182, 0.193, 0.202], gill_y=(-0.02, 0.008),
                        mouth=mouth, eye=(0.065, 0.022, 0.0045), pattern=pattern, nostril=(0.012, 0.78), rough=0.5)
    rnd = dict(apex=0.70, free=0.14, falc=-0.04, bulge=0.14)
    cfg = dict(d1=(0.47, 0.085, 0.07, rnd), d2=(0.60, 0.07, 0.055, rnd),
               anal=(0.645, 0.05, 0.036, rnd),
               pect=((0.20, -0.048), 0.085, 0.135, 22, 22, dict(apex=1.0, free=0.1, falc=0.05, bulge=0.12)),
               pelv=((0.47, -0.052), 0.06, 0.05, 14, 35, dict(apex=0.85, free=0.3, falc=0.0)),
               tail=dict(outline=[(0.86, 0.05), (1.0, 0.062), (0.992, 0.03), (0.966, 0.012), (0.945, -0.014), (0.905, -0.034), (0.85, -0.035), (0.78, -0.028)]))
    an = _shark('shark_nurse', 2.4, cell, S, b, paint, cfg, back, belly, (0.065, 0.022, 0.0045), None,
                eye_paint_fn=eye_paint(hexc('#8a7c58'), pupil=0.4, slit=True), thick=0.008, mouth=mouth)
    # nasal barbels
    fl = fin_paint(back * 1.05, back * 0.9, fleshy=True)
    an.paired('barbel', None, [(-0.0035, 0), (0.0, 0), (0.0035, 0)], [(-0.0012, 0.023), (0.0, 0.026), (0.0012, 0.023)], fl, sweep=8, droop=82, hint='x',
              rows=2, thick=0.003, g_tip=0.4, root3=(0.013, -0.006, 0.02), weight=0.25)
    return an


# ------------------------------------------------------------------------------------------- bluntnose sixgill
def sixgill(S, cell):
    top = [(0, 0.0), (0.01, 0.022), (0.04, 0.045), (0.10, 0.064), (0.20, 0.078), (0.32, 0.082), (0.44, 0.076), (0.56, 0.06), (0.66, 0.04), (0.71, 0.03)]
    bot = [(0, 0), (0.01, -0.012), (0.04, -0.03), (0.10, -0.052), (0.20, -0.07), (0.32, -0.078), (0.44, -0.072), (0.56, -0.052), (0.66, -0.032), (0.71, -0.024)]
    wid = [(0, 0), (0.01, 0.04), (0.04, 0.065), (0.10, 0.078), (0.20, 0.082), (0.32, 0.078), (0.44, 0.064), (0.56, 0.042), (0.66, 0.022), (0.71, 0.013)]
    tx = run_up(top, bot, wid, (1.0, 0.14), 0.86)
    b = Body(top=top, bot=bot, wid=wid, **SEC)
    back, belly = hexc('#4c453e'), hexc('#928a80')

    def pattern(c, col, t, f):
        ll = sstep(0.012, 0.004, np.abs(f - 0.56)) * sstep(0.2, 0.3, c.X)
        return mix(col, hexc('#8d857a'), 0.6 * ll)
    mouth = Mouth(0.040, 0.112, 0.60, w=0.0045, deep=0.014)
    paint = shark_paint(back, belly, f0=0.22, soft=0.14, gills=[0.138, 0.151, 0.164, 0.177, 0.190, 0.203], gill_y=(-0.045, 0.02),
                        mouth=mouth, eye=(0.055, 0.008, 0.011), pattern=pattern, nostril=(0.014, 0.74), rough=0.5)
    cfg = dict(tail_x0=tx, d1=(0.585, 0.066, 0.05, dict(apex=0.82, free=0.3, falc=0.08)), d2=None,
               anal=(0.638, 0.04, 0.03, dict(apex=0.8, free=0.4, falc=0.1)),
               pect=((0.218, -0.052), 0.076, 0.12, 18, 26, dict(apex=1.15, free=0.12, falc=0.12)),
               pelv=((0.50, -0.052), 0.06, 0.045, 12, 38, dict(apex=0.9, free=0.3, falc=0.05)),
               tail=((1.0, 0.14), (0.968, 0.10), (0.80, -0.01), (0.795, -0.055)))
    pale = hexc('#9a9288')
    return _shark('shark_sixgill', 3.5, cell, S, b, paint, cfg, back, belly, (0.055, 0.008, 0.011),
                  dict(caudal_edge=pale), eye_paint_fn=eye_paint(hexc('#3fae8a'), pupil=0.5, slit=False, glow=hexc('#49d6a6')), thick=0.012,
                  mouth=mouth, teeth=dict(n=14, h=0.006))


# ------------------------------------------------------------------------------------------- whale shark
def whale_shark(S, cell):
    top = [(0, 0.012), (0.006, 0.03), (0.03, 0.048), (0.08, 0.066), (0.16, 0.085), (0.26, 0.098), (0.38, 0.10), (0.50, 0.085), (0.62, 0.06), (0.71, 0.038), (0.77, 0.03)]
    bot = [(0, -0.012), (0.006, -0.028), (0.03, -0.04), (0.08, -0.058), (0.16, -0.08), (0.26, -0.095), (0.38, -0.095), (0.50, -0.078), (0.62, -0.05), (0.71, -0.03), (0.77, -0.024)]
    wid = [(0, 0.07), (0.006, 0.082), (0.03, 0.095), (0.08, 0.105), (0.16, 0.108), (0.26, 0.105), (0.38, 0.09), (0.50, 0.068), (0.62, 0.044), (0.71, 0.028), (0.77, 0.024)]
    tx = run_up(top, bot, wid, (1.0, 0.2), 0.87)
    b = Body(top=top, bot=bot, wid=wid, ymid=[(0, 0.5), (0.2, 0.45), (1, 0.5)], etop=[(0, 3.4), (0.15, 2.7), (0.4, 2.1)], ebot=[(0, 3.2), (0.2, 2.5), (0.6, 2.0)])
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
    cfg = dict(tail_x0=tx, d1=(0.445, 0.098, 0.088, dict(apex=0.85, free=0.2, falc=0.1)), d2=(0.635, 0.04, 0.035, dict(apex=0.8, free=0.4, falc=0.05)),
               anal=(0.64, 0.036, 0.03, dict(apex=0.8, free=0.4, falc=0.12)),
               pect=((0.208, -0.058), 0.085, 0.17, 14, 24, dict(apex=1.3, free=0.1, falc=0.22)),
               pelv=((0.50, -0.058), 0.05, 0.04, 12, 38, dict(apex=0.9, free=0.3, falc=0.05)),
               tail=((1.0, 0.20), (0.975, 0.152), (0.872, 0.0), (0.905, -0.13)))
    an = Animal('shark_whale', 9.0, cell, S)
    an.side_frac, an.fin_rows = 0.66, 3
    an.fine, an.root = 2, 0.8
    an.body(b, paint, rings=74, around=40, x1=0.006, mirror=False)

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
    A, B, cor = shark_tail(b, *cfg['tail'], x0=cfg.get('tail_x0'))
    an.median('caudal', A, B, fin_paint(back, back * 0.88, fleshy=True, fn=spotfin), rows=6, thick=0.008, g_tip=0.0, weight=1.6, corners=cor)
    an.eye((0.035, 0.0), 0.0045, eye_paint(hexc('#4a4a44'), pupil=0.5), k=8, weight=0.4)
    return an


SPECIES = [blacktip, bull, tiger, nurse, sixgill, whale_shark]
CELLS = [(0, 0, 2048, 300), (0, 300, 2048, 300), (0, 600, 2048, 300), (0, 900, 2048, 300), (0, 1200, 2048, 300), (0, 1500, 2048, 548)]
BUDGET = {'default': (4000, 13000), 'shark_whale': (4000, 9000)}
