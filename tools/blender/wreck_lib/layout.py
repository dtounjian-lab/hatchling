"""Layout of the wreck, pure Python (no Blender).

Ship local space: +Z toward the bow, +Y up, +X to port, origin on the seabed under the midship break.
The ship is built level. The game applies the 9 degree list to port.

Everything solid is an axis aligned box. Plates (hull, decks, bulkheads, house walls) are described once as
"slabs" with rectangular openings. The slab is decomposed into collision boxes here, and the same description
(the "patch") drives the visual mesh in mesh.py, so a visual hole is always a real gap and a wall is always solid.

Two halves: the stern half is built in place, the bow half is built in its own coordinates and shifted by
BOW_OFF (it sits 2 units to starboard and half a unit lower, a few units forward of the tear).
"""
import math

R_TURTLE = 1.3          # collision sphere the validator uses
T = 0.3                 # slab thickness: decks, bulkheads, house walls
HT = 0.4                # hull shell thickness (plate plus frames)
BOW_OFF = (-2.0, -0.5, 0.0)
SUN = (0.22, -0.9755, 0.0)   # direction sunlight travels: from above, slightly from the west (-X)


# ------------------------------------------------------------------ hull plans (half breadth at station z)
def hb_stern_upper(z):
    """Counter stern, main body. Used for y >= 4.7 in the stern half."""
    if z >= -24.5:
        return 6.0
    t = (-24.5 - z) / 9.0
    return 6.0 * math.sqrt(max(0.0, 1.0 - t * t)) if t < 1.0 else 0.0


hb_stern_upper.knots = (-24.5,)
hb_stern_upper.fine = (-32.4, -24.5, 0.5)


def hb_stern_lower(z):
    """The run below the counter: narrows to the sternpost at z = -30.6."""
    if z >= -25.5:
        return 6.0
    if z >= -29.2:
        return 6.0 - (-25.5 - z) * (3.7 / 3.7)
    t = (-29.2 - z) / 1.4
    return max(0.35, 2.3 * math.sqrt(max(0.0, 1.0 - t * t)))


hb_stern_lower.knots = (-29.2, -25.5)


def hb_bow(z):
    if z <= 21.0:
        return 6.0
    t = (z - 21.0) / 11.0
    return 6.0 * (1.0 - t ** 1.8) if t < 1.0 else 0.0


hb_bow.knots = (21.0,)
hb_bow.fine = (21.0, 28.5, 0.5)


# The stem rakes forward: above the seabed the last few units of the bow lean out, 0.12 per unit of height.
RAKE_K, RAKE_Z0, RAKE_Z1 = 0.12, 27.5, 30.0


def bow_shift(zp, y):
    t = max(0.0, min(1.0, (zp - RAKE_Z0) / (RAKE_Z1 - RAKE_Z0)))
    return RAKE_K * max(0.0, y) * t * t * (3.0 - 2.0 * t)


def hb_bow_at(y):
    """Half breadth of the raked bow at height y, as a function of true z."""
    def f(z):
        lo, hi = z - RAKE_K * max(0.0, y) - 0.01, z
        for _ in range(28):
            mid = 0.5 * (lo + hi)
            if mid + bow_shift(mid, y) < z:
                lo = mid
            else:
                hi = mid
        return hb_bow(0.5 * (lo + hi))
    f.knots = hb_bow.knots
    f.fine = hb_bow.fine
    f.end = 32.0 + RAKE_K * max(0.0, y)
    return f


def hrange(hb, za, zb):
    vals = [hb(za + (zb - za) * i / 8.0) for i in range(9)]
    return min(vals), max(vals)


def zbreaks(hb, z0, z1, tol=1.2, extra=()):
    """Stations where the stepped collision hull changes width. hb.fine = (za, zb, tol) marks the stretch
    with rooms inside, where the steps are kept small so the boxes hug the plating."""
    fine = getattr(hb, 'fine', None)
    out = set()
    knots = tuple(getattr(hb, 'knots', ())) + tuple(extra) + (tuple(fine[:2]) if fine else ())
    for k in knots:
        if z0 + 1e-6 < k < z1 - 1e-6:
            out.add(round(k, 3))
    pts = [z0] + sorted(out) + [z1]
    for a, b in zip(pts[:-1], pts[1:]):
        t = fine[2] if fine and fine[0] - 1e-6 <= a and b <= fine[1] + 1e-6 else tol
        n = max(1, int(round((b - a) / 0.05)))
        # walk from the wide end so the steps are even where the plan curves fastest
        rev = hb(a) < hb(b)
        ref = hb(b if rev else a)
        for i in range(1, n):
            z = (b - (b - a) * i / n) if rev else (a + (b - a) * i / n)
            if abs(hb(z) - ref) > t:
                out.add(round(z, 2))
                ref = hb(z)
    return sorted(out)


# ------------------------------------------------------------------ rectangle minus holes
def _bands(rect, holes):
    u0, u1, v0, v1 = rect
    vs = {v0, v1}
    for (a, b, c, d) in holes:
        if c > v0 + 1e-6 and c < v1 - 1e-6:
            vs.add(c)
        if d > v0 + 1e-6 and d < v1 - 1e-6:
            vs.add(d)
    vs = sorted(vs)
    done, live = [], {}
    for va, vb in zip(vs[:-1], vs[1:]):
        iv = [(u0, u1)]
        for (a, b, c, d) in holes:
            if c < vb - 1e-6 and d > va + 1e-6:
                nxt = []
                for (p, q) in iv:
                    if b <= p + 1e-6 or a >= q - 1e-6:
                        nxt.append((p, q))
                        continue
                    if a > p + 1e-6:
                        nxt.append((p, a))
                    if b < q - 1e-6:
                        nxt.append((b, q))
                iv = nxt
        keys = set((round(p, 4), round(q, 4)) for p, q in iv)
        for k in list(live):
            if k not in keys:
                done.append((k[0], k[1], live.pop(k), va))
        for k in keys:
            if k not in live:
                live[k] = va
    for k, vstart in live.items():
        done.append((k[0], k[1], vstart, vs[-1]))
    return [r for r in done if r[1] - r[0] > 1e-4 and r[3] - r[2] > 1e-4]


def decompose(rect, holes):
    """Rect (u0,u1,v0,v1) minus hole rects, as a small list of rects."""
    holes = [h for h in holes if h[0] < rect[1] and h[1] > rect[0] and h[2] < rect[3] and h[3] > rect[2]]
    a = _bands(rect, holes)
    sw = _bands((rect[2], rect[3], rect[0], rect[1]), [(h[2], h[3], h[0], h[1]) for h in holes])
    b = [(r[2], r[3], r[0], r[1]) for r in sw]
    return a if len(a) <= len(b) else b


def H(u0, u1, v0, v1, style='rust', name=None, ext=False, n=1):
    """An opening in a slab. style: door | hatch | window | rust | tear | edge."""
    return {'r': (u0, u1, v0, v1), 'style': style, 'name': name, 'ext': ext, 'n': n}


# ------------------------------------------------------------------ the builder
class Ship:
    def __init__(self):
        self.solids = []
        self.patches = []
        self.props = []
        self.rooms = []
        self.air = []
        self.openings = []
        self.doors = []
        self.treasure = []
        self.extra_shafts = []
        self.off = (0.0, 0.0, 0.0)

    # -- coordinates
    def P(self, x, y, z):
        ox, oy, oz = self.off
        return [round(x + ox, 3), round(y + oy, 3), round(z + oz, 3)]

    def box(self, x0, x1, y0, y1, z0, z1, tag, name=''):
        assert x1 > x0 and y1 > y0 and z1 > z0, (name, x0, x1, y0, y1, z0, z1)
        self.solids.append({'min': self.P(x0, y0, z0), 'max': self.P(x1, y1, z1), 'tag': tag, 'name': name})

    def _slab_box(self, axis, a0, a1, u0, u1, v0, v1, tag, name):
        if axis == 'x':
            self.box(a0, a1, v0, v1, u0, u1, tag, name)
        elif axis == 'y':
            self.box(u0, u1, a0, a1, v0, v1, tag, name)
        else:
            self.box(u0, u1, v0, v1, a0, a1, tag, name)

    def _opening(self, name, pos, normal, size, ext, depth, style):
        self.openings.append({'name': name, 'pos': self.P(*pos), 'normal': list(normal),
                              'size': [round(size[0], 3), round(size[1], 3)], 'exterior': bool(ext),
                              '_depth': depth, '_style': style})

    def opening(self, name, pos, normal, size, ext=True, depth=0.0, style='tear'):
        self._opening(name, pos, normal, size, ext, depth, style)

    def _open_from_hole(self, axis, a0, a1, h):
        u0, u1, v0, v1 = h['r']
        c = 0.5 * (a0 + a1)
        um, vm = 0.5 * (u0 + u1), 0.5 * (v0 + v1)
        n = h.get('n', 1)
        if axis == 'x':
            pos, nrm = (c, vm, um), (n, 0, 0)
        elif axis == 'y':
            pos, nrm = (um, c, vm), (0, n, 0)
        else:
            pos, nrm = (um, vm, c), (0, 0, n)
        self._opening(h['name'], pos, nrm, (u1 - u0, v1 - v0), h.get('ext', False), a1 - a0, h['style'])

    # -- plates
    def slab(self, axis, a0, a1, rect, tag='bulkhead', mesh='wreck_interior', holes=(), lattice=(), norust=(),
             ports=(), face=1, name='', clip=None, tear=None, frames='auto', rust=1.0, collide=True, cell=None,
             two_sided=True):
        """A plate. axis is its normal. rect = (u0,u1,v0,v1) with (u,v) = (z,y) for axis x, (x,z) for axis y,
        (x,y) for axis z. face=+1 puts the visible plating on the a1 side and the stiffeners toward a0."""
        holes = list(holes)
        if collide:
            for (u0, u1, v0, v1) in decompose(rect, [h['r'] for h in holes]):
                self._slab_box(axis, a0, a1, u0, u1, v0, v1, tag, name)
        for h in holes:
            if h.get('name'):
                self._open_from_hole(axis, a0, a1, h)
        self.patches.append(dict(kind='plane', axis=axis, a0=a0, a1=a1, rect=rect, holes=holes,
                                 lattice=list(lattice), norust=list(norust), ports=list(ports), face=face,
                                 name=name, clip=clip, tear=tear or {}, frames=frames, rust=rust, mesh=mesh,
                                 off=self.off, tag=tag, cell=cell, two_sided=two_sided))

    def deck(self, y0, y1, zr, hb, holes=(), tag='deck', mesh='wreck_interior', xlim=None, visual=True,
             extra=(), **kw):
        """A deck (or any block) that follows the hull plan. Boxes step in with the hull."""
        z0, z1 = zr
        holes = list(holes)
        hr = [h['r'] for h in holes]
        brk = [z0] + zbreaks(hb, z0, z1, extra=extra) + [z1]
        wmax = 0.0
        for za, zb in zip(brk[:-1], brk[1:]):
            hmin, hmax = hrange(hb, za, zb)
            w = hmin - HT + 0.05
            if xlim is not None:
                w = min(w, xlim)
            wmax = max(wmax, (hmax + 0.05) if xlim is None else min(hmax, xlim))
            if w < 0.3:
                continue
            for (u0, u1, v0, v1) in decompose((-w, w, za, zb), hr):
                self.box(u0, u1, y0, y1, v0, v1, tag, kw.get('name', ''))
        for h in holes:
            if h.get('name'):
                self._open_from_hole('y', y0, y1, h)
        if visual:
            self.patches.append(dict(kind='plane', axis='y', a0=y0, a1=y1, rect=(-wmax, wmax, z0, z1), holes=holes,
                                     lattice=list(kw.get('lattice', ())), norust=list(kw.get('norust', ())),
                                     ports=[], face=kw.get('face', 1), name=kw.get('name', ''),
                                     clip=(None if xlim is not None else
                                           (lambda x, z, hb=hb: hb(z) + 0.02 - abs(x))), clip_hb=hb,
                                     two_sided=kw.get('two_sided', True),
                                     tear=kw.get('tear') or {}, frames=kw.get('frames', 'auto'),
                                     rust=kw.get('rust', 1.0), mesh=mesh, off=self.off, tag=tag,
                                     cell=kw.get('cell')))

    def bulk(self, z0, z1, yr, hb, **kw):
        """A transverse bulkhead across the hull at station z0..z1."""
        w = min(hb(z0), hb(z1)) - HT
        self.slab('z', z0, z1, (-w, w, yr[0], yr[1]), **kw)

    def hull_side(self, side, hb, zr, yr, holes=(), lattice=(), norust=(), ports=(), name='', extra=(),
                  inner=None, rust=1.0, rake=None):
        """One side of the shell. (u,v) = (z,y). Collision is a row of boxes stepped along the plan curve."""
        z0, z1 = zr
        y0, y1 = yr
        holes = list(holes)
        hr = [h['r'] for h in holes]
        # plain stretch first, then (for the raked bow) one set of stepped boxes per height band
        runs = [(hb, z0, z1 if rake is None else RAKE_Z0, y0, y1)]
        if rake is not None:
            for ya, yb in zip(rake[:-1], rake[1:]):
                hbb = hb_bow_at(0.5 * (ya + yb))
                runs.append((hbb, RAKE_Z0, hbb.end, ya, yb))
        for (hbr, ra, rb, rya, ryb) in runs:
            brk = [ra] + zbreaks(hbr, ra, rb, extra=extra) + [rb]
            for a, b in zip(brk[:-1], brk[1:]):
                hmin, hmax = hrange(hbr, a, b)
                xin = hmin - HT
                if inner is not None:
                    v = inner(a, b, y0, y1)
                    if v is not None:
                        xin = min(xin, v)
                if xin < 0.6:
                    xin = 0.0
                if hmax - xin < 1e-3:
                    continue
                for (za, zb, ya, yb) in decompose((a, b, rya, ryb), hr):
                    if side > 0:
                        self.box(xin, hmax, ya, yb, za, zb, 'hull', name)
                    else:
                        self.box(-hmax, -xin, ya, yb, za, zb, 'hull', name)
        for h in holes:
            if h.get('name'):
                u0, u1, v0, v1 = h['r']
                zm = 0.5 * (u0 + u1)
                self._opening(h['name'], (side * (hb(zm) - HT / 2), 0.5 * (v0 + v1), zm), (side, 0, 0),
                              (u1 - u0, v1 - v0), h.get('ext', True), HT, h['style'])
        self.patches.append(dict(kind='hull', side=side, hb=hb, rect=(z0, z1, y0, y1), holes=holes,
                                 lattice=list(lattice), norust=list(norust), ports=list(ports), name=name,
                                 rust=rust, mesh='wreck_hull', off=self.off, tag='hull', frames='auto', tear={},
                                 rake=bow_shift if rake is not None else None))

    # -- objects
    def prop(self, kind, x0, x1, y0, y1, z0, z1, tag=None, name='', **kw):
        """A machine, cargo item or piece of debris: one collision box (if tag) and a visual builder."""
        if tag:
            self.box(x0, x1, y0, y1, z0, z1, tag, name or kind)
        d = dict(kind=kind, box=(self.P(x0, y0, z0), self.P(x1, y1, z1)), name=name or kind, tag=tag)
        d.update(kw)
        self.props.append(d)

    def detail(self, kind, **kw):
        """Visual only. Must hug a solid or be thinner than a flipper."""
        d = dict(kind=kind, tag=None, off=self.off)
        d.update(kw)
        self.props.append(d)

    def room(self, name, x0, x1, y0, y1, z0, z1, dark, fish='none'):
        self.rooms.append({'name': name, 'min': self.P(x0, y0, z0), 'max': self.P(x1, y1, z1),
                           'dark': dark, 'fish': fish})

    def airpocket(self, name, x0, x1, y0, y1, z0, z1):
        self.air.append({'name': name, 'min': self.P(x0, y0, z0), 'max': self.P(x1, y1, z1)})

    def treasure_spot(self, name, x, y, z, room, hint):
        self.treasure.append({'name': name, 'pos': self.P(x, y, z), 'room': room, 'hint': hint})


# ------------------------------------------------------------------ stern half
def build_stern(s):
    s.off = (0.0, 0.0, 0.0)
    U, L = hb_stern_upper, hb_stern_lower

    # ---- shell
    def lower_inner(a, b, ya, yb):
        if b <= -29.4 + 1e-6:
            return 0.0          # solid deadwood aft of the shaft well
        if b <= -25.5 + 1e-6:
            return 1.8          # solid around the shaft well
        if b <= -22.8 + 1e-6:
            return 1.35         # solid around the shaft tunnel
        return None

    tear_lo_p = [H(-3.1, -2.5, 0.5, 1.9, 'tear'), H(-4.0, -2.5, 1.9, 3.3, 'tear'), H(-2.9, -2.5, 3.3, 4.7, 'tear')]
    tear_lo_s = [H(-3.6, -2.5, 0.5, 1.9, 'tear'), H(-2.8, -2.5, 1.9, 3.3, 'tear'), H(-3.9, -2.5, 3.3, 4.7, 'tear')]
    s.hull_side(+1, L, (-30.6, -2.5), (-1.5, 4.7), holes=tear_lo_p, name='stern_lower_port',
                lattice=[(-7.2, -4.2, 1.2, 4.2)], extra=(-22.8, -29.4), inner=lower_inner)
    s.hull_side(-1, L, (-30.6, -2.5), (-1.5, 4.7), name='stern_lower_stbd', extra=(-22.8, -29.4), inner=lower_inner,
                holes=tear_lo_s + [H(-20.3, -16.7, 0.9, 4.3, 'rust', 'engine_room_breach_stbd', True, -1)])
    notch = [H(-33.5, -13.5, 9.5, 14.0, 'edge'), H(-3.0, -2.5, 9.5, 14.0, 'edge')]
    tear_up_p = [H(-3.4, -2.5, 4.7, 6.2, 'tear'), H(-4.3, -2.5, 6.2, 7.8, 'tear'), H(-3.0, -2.5, 7.8, 9.5, 'tear')]
    tear_up_s = [H(-3.0, -2.5, 4.7, 6.2, 'tear'), H(-3.3, -2.5, 6.2, 7.8, 'tear'), H(-3.8, -2.5, 7.8, 9.5, 'tear')]
    s.hull_side(+1, U, (-33.5, -2.5), (4.7, 14.0), name='stern_upper_port',
                holes=notch + tear_up_p + [
                    H(-13.8, -10.4, 5.3, 8.5, 'rust', 'cabin_c_breach', True, 1),
                    H(-20.3, -16.7, 5.3, 8.5, 'rust', 'engine_room_breach_port', True, 1),
                    H(-28.8, -25.2, 5.3, 8.5, 'rust', 'steering_flat_breach', True, 1)],
                norust=[(-10.3, -6.1, 7.6, 9.5), (-8.3, -3.0, 9.5, 14.0)],
                ports=[(-8.2, 7.0, 0.3), (-4.5, 11.4, 0.32), (-6.6, 11.4, 0.32), (-10.6, 11.4, 0.32),
                       (-15.6, 7.2, 0.3), (-21.6, 7.2, 0.3), (-31.0, 7.2, 0.3)])
    s.hull_side(-1, U, (-33.5, -2.5), (4.7, 14.0), name='stern_upper_stbd',
                holes=notch + tear_up_s,
                lattice=[(-21.8, -15.4, 5.4, 8.9)],
                ports=[(-5.0, 11.4, 0.32), (-7.0, 11.4, 0.32), (-10.6, 11.4, 0.32), (-12.0, 7.2, 0.3),
                       (-26.5, 7.2, 0.3), (-29.0, 7.2, 0.3), (-31.2, 7.2, 0.3)])

    # ---- bulwarks: the runs that survive (kept clear of every door so nothing blocks an exit)
    s.hull_side(+1, U, (-32.6, -25.0), (9.5, 10.55), name='bulwark_stern_port', lattice=[(-29.6, -27.4, 9.6, 10.3)])
    s.hull_side(+1, U, (-16.4, -13.5), (9.5, 10.55), name='bulwark_waist_port')
    s.hull_side(-1, U, (-17.2, -13.5), (9.5, 10.55), name='bulwark_waist_stbd', lattice=[(-16.6, -15.4, 9.6, 10.3)])

    # ---- decks
    s.deck(-1.5, 0.5, (-30.6, -2.5), L, tag='deck', frames=None, name='stern_floor', tear={'v1': 0.5},
           two_sided=False, mesh='wreck_debris', rust=0.0)
    s.deck(4.7, 5.0, (-33.5, -2.5), U, name='stern_tween', tear={'v1': 0.45}, holes=[
        H(-5.7, 5.7, -22.5, -14.5, 'rust'),                                     # engine room is open through
        H(-2.3, 1.3, -12.3, -8.7, 'hatch', 'lightwell_boiler_room', False, 1),   # fidley light well
        H(-1.8, 1.8, -29.1, -25.5, 'hatch', 'shaft_well_top', False, 1)],
        norust=[(1.3, 5.7, -10.3, -6.1)])
    s.patches.append(dict(kind='plane', axis='y', a0=4.7, a1=5.0, rect=(-6.0, 6.0, -33.5, -25.5), holes=[],
                          lattice=[], norust=[(-6.0, 6.0, -33.5, -25.5)], ports=[], face=-1, name='counter_bottom',
                          clip=lambda x, z: min(U(z) - 0.06 - abs(x), abs(x) - L(z) + 0.2) if z > -30.6
                          else U(z) - 0.06 - abs(x),
                          tear={}, frames=None, rust=0.0, mesh='wreck_hull', off=s.off, tag='hull', cell=None,
                          two_sided=False))
    s.deck(9.2, 9.5, (-33.5, -3.0), U, name='stern_main', tear={'v1': 0.45}, holes=[
        H(-2.3, 1.3, -12.3, -8.7, 'hatch', 'lightwell_corridor', False, 1),
        H(-3.2, 3.2, -22.2, -16.8, 'hatch'),                                     # under the engine casing
        H(-1.8, 1.8, -30.4, -26.8, 'hatch', 'deckhouse_hatch', False, 1)],
        lattice=[(-3.0, 3.0, -16.3, -14.7), (-5.6, -3.8, -16.2, -13.8), (3.8, 5.6, -22.4, -17.0),
                 (-5.6, -3.6, -22.4, -18.8)],
        norust=[(-0.2, 5.7, -10.3, -3.0), (-3.2, 3.2, -31.0, -26.0)])
    s.slab('y', 13.7, 14.0, (-5.65, 5.65, -13.5, -3.0), tag='deck', name='bridge_deck', holes=[
        H(-4.2, -0.8, -7.3, -3.7, 'hatch', 'wheelhouse_floor_hatch', False, 1),
        H(-2.3, 1.3, -12.3, -8.7, 'rust', 'funnel_hole', True, 1)],
        norust=[(-0.2, 5.65, -8.3, -3.0)], mesh='wreck_hull')

    # ---- bridge island, level 1 (chart room, captain's cabin, fidley top)
    s.slab('z', -3.3, -3.0, (-5.6, 5.6, 9.5, 13.7), name='island_front', face=1, mesh='wreck_hull', holes=[
        H(-5.0, -1.0, 9.5, 13.0, 'tear', 'chart_room_tear', True, 1)],
        norust=[(-0.2, 5.6, 9.5, 13.7)], ports=[(2.0, 11.6, 0.32), (4.0, 11.6, 0.32)])
    s.slab('x', -0.15, 0.15, (-8.0, -3.3, 9.5, 13.7), name='cabin_partition', face=-1, holes=[
        H(-7.2, -3.8, 9.5, 12.5, 'door')], norust=[(-8.0, -3.3, 9.5, 13.7)])
    # Swings into the cabin about +Y. At 1.75 rad it stands clear of the doorway and of the bulkhead behind it.
    s.doors.append({'name': 'door_sealed', 'hinge': s.P(0.0, 9.5, -7.2), 'axis': [0, 1, 0],
                    'closed': {'min': s.P(-0.15, 9.5, -7.2), 'max': s.P(0.15, 12.5, -3.8)}, 'openAngle': 1.75,
                    'open': {'min': s.P(0.0, 9.5, -7.9), 'max': s.P(3.4, 12.5, -7.1)}})
    s.opening('captains_door', (0.0, 11.0, -5.5), (1, 0, 0), (3.4, 3.0), ext=False, depth=0.3, style='door')
    s.slab('z', -8.3, -8.0, (-5.6, 5.6, 9.5, 13.7), name='island_mid', face=-1, holes=[
        H(-4.8, -1.2, 9.5, 12.5, 'door', 'chart_room_door', False, -1)], norust=[(-0.2, 5.6, 9.5, 13.7)])
    s.slab('z', -13.5, -13.2, (-5.6, 5.6, 9.5, 13.7), name='island_aft', face=-1, mesh='wreck_hull', holes=[
        H(1.9, 5.5, 9.5, 12.5, 'door', 'island_aft_door', True, -1)], ports=[(-3.5, 11.6, 0.32)])

    # ---- wheelhouse
    s.slab('z', -3.3, -3.0, (-4.5, 4.5, 14.0, 18.7), name='wheelhouse_front', face=1, mesh='wreck_hull', holes=[
        H(-3.9, -0.4, 14.5, 17.5, 'window', 'wheelhouse_window_fwd_stbd', True, 1),
        H(0.4, 3.9, 14.5, 17.5, 'window', 'wheelhouse_window_fwd_port', True, 1)],
        norust=[(-4.5, 4.5, 17.3, 18.7)])
    s.slab('z', -8.3, -8.0, (-4.5, 4.5, 14.0, 18.7), name='wheelhouse_aft', face=-1, mesh='wreck_hull', holes=[
        H(0.2, 3.8, 14.0, 17.0, 'door', 'wheelhouse_door', True, -1)], norust=[(-4.5, 4.5, 17.3, 18.7)])
    s.slab('x', 4.2, 4.5, (-8.0, -3.3, 14.0, 18.7), name='wheelhouse_port', face=1, mesh='wreck_hull', holes=[
        H(-7.3, -3.7, 14.5, 17.5, 'window', 'wheelhouse_window_port', True, 1)], norust=[(-8, -3.3, 17.3, 18.7)])
    s.slab('x', -4.5, -4.2, (-8.0, -3.3, 14.0, 18.7), name='wheelhouse_stbd', face=-1, mesh='wreck_hull', holes=[
        H(-7.3, -3.7, 14.5, 17.5, 'window', 'wheelhouse_window_stbd', True, -1)], norust=[(-8, -3.3, 17.3, 18.7)])
    s.slab('y', 18.7, 19.0, (-4.8, 4.8, -8.6, -2.7), tag='deck', name='wheelhouse_roof', mesh='wreck_hull',
           norust=[(-4.8, 4.8, -8.6, -2.7)])
    s.prop('wheel_pedestal', -0.3, 0.3, 14.0, 15.7, -4.7, -4.1, 'machinery')
    # what is left of the funnel: a torn collar round the uptake (the hole itself stays 3.6 square)
    s.slab('x', -2.6, -2.3, (-12.6, -8.4, 14.0, 15.9), name='funnel_stub_stbd', face=-1, mesh='wreck_hull', tag='deck',
           frames=None, tear={'v1': 0.55}, cell=0.42)
    s.slab('z', -8.7, -8.4, (-2.3, -0.6, 14.0, 15.2), name='funnel_stub_fwd', face=1, mesh='wreck_hull', tag='deck',
           frames=None, tear={'v1': 0.4, 'u1': 0.3}, cell=0.42)
    s.slab('z', -12.6, -12.3, (-2.3, 1.3, 14.0, 16.1), name='funnel_stub_aft', face=-1, mesh='wreck_hull', tag='deck',
           frames=None, tear={'v1': 0.6, 'u1': 0.4}, cell=0.42)
    for sx in (1, -1):
        for z in (-9.6, -12.4):
            s.detail('boat_davit', pos=(sx * 5.75, 14.0, z), out=(sx, 0, 0))

    # ---- engine casing with the skylight (air pocket in its top)
    s.slab('x', 3.2, 3.5, (-22.5, -16.5, 9.5, 13.7), name='casing_port', face=1, mesh='wreck_hull', holes=[
        H(-21.3, -17.7, 9.5, 12.5, 'door', 'engine_casing_door_port', True, 1)], norust=[(-22.5, -16.5, 12.3, 13.7)])
    s.slab('x', -3.5, -3.2, (-22.5, -16.5, 9.5, 13.7), name='casing_stbd', face=-1, mesh='wreck_hull', holes=[
        H(-21.3, -17.7, 9.5, 12.5, 'door', 'engine_casing_door_stbd', True, -1)],
        norust=[(-22.5, -16.5, 12.3, 13.7)])
    s.slab('z', -16.8, -16.5, (-3.2, 3.2, 9.5, 13.7), name='casing_fwd', face=1, mesh='wreck_hull',
           norust=[(-3.2, 3.2, 12.3, 13.7)], ports=[(-1.5, 11.2, 0.3), (1.5, 11.2, 0.3)])
    s.slab('z', -22.5, -22.2, (-3.2, 3.2, 9.5, 13.7), name='casing_aft', face=-1, mesh='wreck_hull',
           norust=[(-3.2, 3.2, 12.3, 13.7)], ports=[(0.0, 11.2, 0.3)])
    s.slab('y', 13.7, 14.0, (-3.5, 3.5, -22.5, -16.5), tag='deck', name='casing_top', mesh='wreck_hull',
           norust=[(-3.5, 3.5, -22.5, -16.5)])
    s.detail('skylight', box=(s.P(-2.4, 14.0, -21.6), s.P(2.4, 14.7, -17.4)))

    # ---- stern deckhouse (air pocket), hatch in its floor down to the steering flat
    s.slab('x', 2.7, 3.0, (-31.0, -26.0, 9.5, 13.7), name='deckhouse_port', face=1, mesh='wreck_hull',
           norust=[(-31, -26, 12.3, 13.7)], ports=[(-28.5, 11.3, 0.3), (-30.0, 11.3, 0.3), (-27.0, 11.3, 0.3)])
    s.slab('x', -3.0, -2.7, (-31.0, -26.0, 9.5, 13.7), name='deckhouse_stbd', face=-1, mesh='wreck_hull', holes=[
        H(-30.3, -26.7, 9.5, 12.5, 'door', 'deckhouse_door', True, -1)], norust=[(-31, -26, 12.3, 13.7)])
    s.slab('z', -26.3, -26.0, (-2.7, 2.7, 9.5, 13.7), name='deckhouse_fwd', face=1, mesh='wreck_hull',
           norust=[(-2.7, 2.7, 12.3, 13.7)], ports=[(0.0, 11.3, 0.3)])
    s.slab('z', -31.0, -30.7, (-2.7, 2.7, 9.5, 13.7), name='deckhouse_aft', face=-1, mesh='wreck_hull',
           norust=[(-2.7, 2.7, 12.3, 13.7)], ports=[(-1.2, 11.3, 0.3), (1.2, 11.3, 0.3)])
    s.slab('y', 13.7, 14.0, (-3.2, 3.2, -31.2, -25.8), tag='deck', name='deckhouse_roof', mesh='wreck_hull',
           norust=[(-3.2, 3.2, -31.2, -25.8)])

    # ---- bulkheads
    s.bulk(-14.5, -14.2, (0.5, 9.2), U, name='bulkhead_a', face=1, holes=[
        H(-5.2, -1.6, 0.5, 3.7, 'door', 'boiler_to_engine_door', False, -1)],
        lattice=[(-2.0, 1.0, 5.7, 8.5)])
    s.slab('z', -22.8, -22.5, (-5.6, 5.6, 0.5, 9.2), name='bulkhead_b', face=1, holes=[
        H(-1.35, 1.35, 0.65, 3.35, 'door'),
        H(1.2, 4.8, 5.0, 8.2, 'door', 'engine_to_steering_door', False, -1)])

    # ---- crew quarters ('tween deck under the bridge island)
    s.slab('x', 1.3, 1.6, (-14.2, -3.0, 5.0, 9.2), name='cabin_wall', face=-1, tear={'u1': 0.5}, holes=[
        H(-5.85, -3.15, 5.0, 8.0, 'door', 'cabin_a_door', False, 1),
        H(-9.35, -6.65, 5.0, 8.0, 'door', 'cabin_b_door', False, 1),
        H(-13.35, -10.65, 5.0, 8.0, 'door', 'cabin_c_door', False, 1)],
        norust=[(-10.3, -6.1, 7.8, 9.2)])
    s.slab('z', -6.4, -6.1, (1.6, 5.6, 5.0, 9.2), name='cabin_ab', face=1, holes=[
        H(2.0, 5.4, 5.0, 8.0, 'rust', 'cabin_ab_gap', False, 1)], norust=[(1.6, 5.6, 7.9, 9.2)])
    s.slab('z', -10.3, -10.0, (1.6, 5.6, 5.0, 9.2), name='cabin_bc', face=1, norust=[(1.6, 5.6, 7.6, 9.2)],
           ports=[(3.6, 6.9, 0.28)])
    s.slab('x', -2.6, -2.3, (-14.2, -3.0, 5.0, 9.2), name='bunker_wall', face=1, tear={'u1': 0.4})
    s.box(-5.65, -2.6, 5.0, 9.2, -14.2, -3.3, 'cargo', 'side_bunker')
    s.slab('z', -3.3, -3.0, (-5.6, -2.3, 5.0, 9.2), name='bunker_front', face=1, mesh='wreck_hull')
    s.detail('bunker_doors', wall_x=-2.3, y=5.0, zs=[-5.0, -9.0, -13.0])

    # ---- shaft tunnel (tight squeeze) and the well that rises into the steering flat
    s.slab('x', 1.35, 1.65, (-25.2, -22.8, 0.5, 3.65), name='tunnel_port', face=-1, collide=False, frames=0.75)
    s.slab('x', -1.65, -1.35, (-25.2, -22.8, 0.5, 3.65), name='tunnel_stbd', face=1, collide=False, frames=0.75)
    s.slab('y', 3.35, 3.65, (-1.35, 1.35, -25.2, -22.8), name='tunnel_top', face=-1, tag='bulkhead', frames=0.75)
    s.box(-1.35, 1.35, 3.65, 4.7, -25.5, -22.8, 'bulkhead', 'tunnel_fill')
    s.box(-1.35, 1.35, 0.5, 0.65, -25.5, -22.5, 'debris', 'tunnel_silt')
    s.slab('z', -25.5, -25.2, (-1.8, 1.8, 0.5, 4.7), name='well_fwd', face=-1, holes=[
        H(-1.35, 1.35, 0.65, 3.35, 'door')])
    s.slab('x', 1.8, 2.1, (-29.1, -25.5, 0.5, 4.7), name='well_port', face=-1, collide=False)
    s.slab('x', -2.1, -1.8, (-29.1, -25.5, 0.5, 4.7), name='well_stbd', face=1, collide=False)
    s.slab('z', -29.4, -29.1, (-2.1, 2.1, 0.5, 4.7), name='well_aft', face=1)
    s.opening('shaft_tunnel', (0.0, 2.0, -24.0), (0, 0, -1), (2.7, 2.7), ext=False, depth=3.0, style='door')

    # ---- machinery
    s.prop('boiler', 1.4, 5.6, 1.1, 4.1, -13.6, -8.8, 'machinery', 'boiler_port', axis='z', center=(3.5, 2.6),
           radius=2.1, part='wide')
    s.box(2.0, 5.0, 0.5, 4.7, -13.6, -8.8, 'machinery', 'boiler_port_tall')
    s.prop('engine', -1.3, 1.3, 0.5, 7.2, -19.1, -15.6, 'machinery', 'engine')
    s.prop('steering_gear', -1.5, 1.5, 5.0, 6.6, -32.4, -30.6, 'machinery')
    s.prop('coal', 2.0, 5.6, 0.5, 1.7, -7.2, -3.4, 'cargo', 'coal_pile')
    s.slab('y', 4.8, 5.0, (4.75, 5.65, -22.5, -15.0), tag='machinery', name='catwalk_port', frames=0.55,
           lattice=[(4.75, 5.65, -22.5, -15.0)], mesh='wreck_machinery')
    s.slab('y', 4.8, 5.0, (-5.65, -4.2, -22.5, -20.9), tag='machinery', name='catwalk_stbd', frames=0.55,
           lattice=[(-5.65, -4.2, -22.5, -20.9)], mesh='wreck_machinery')
    s.prop('propeller', -2.2, 2.2, 0.0, 3.1, -31.7, -30.8, 'machinery', hub=(0.0, 0.9, -31.25), radius=2.2)
    s.prop('rudder', -0.25, 0.25, 0.0, 4.7, -33.3, -31.9, 'machinery')
    s.prop('sternpost', -0.36, 0.36, -1.0, 4.7, -30.75, -30.55)
    s.prop('vent', 3.95, 4.85, 14.0, 16.4, -13.05, -12.15, 'machinery', 'vent_port', face=(0, 0, 1))
    s.prop('vent', -4.85, -3.95, 14.0, 16.4, -13.05, -12.15, 'machinery', 'vent_stbd', face=(0, 0, 1))
    s.prop('vent', 4.25, 5.15, 9.5, 11.9, -24.7, -23.8, 'machinery', 'vent_aft_port', face=(0, 0, -1))
    s.prop('vent', -5.15, -4.25, 9.5, 11.9, -24.7, -23.8, 'machinery', 'vent_aft_stbd', face=(0, 0, -1))

    # ---- fittings (visual only: thin, or tight against a solid)
    s.detail('sealed_door', w=3.4, h=3.0)
    s.detail('pipe', pts=[(3.5, 4.5, -13.3), (3.5, 4.5, -15.0), (2.6, 5.4, -15.7), (0.75, 7.25, -16.1)], r=0.14,
             valves=[(1, (0, -1, 0))])
    s.detail('pipe', pts=[(1.5, 0.7, -14.62), (1.5, 3.0, -14.62), (4.9, 3.0, -14.62), (5.4, 3.0, -15.6)], r=0.11,
             valves=[(1, (0, 0, -1)), (2, (0, 0, -1))])
    s.detail('pipe', pts=[(5.42, 4.3, -8.6), (5.42, 4.3, -5.6), (5.42, 3.4, -4.4)], r=0.12, valves=[(1, (-1, 0, 0))])
    s.detail('pipe', pts=[(-5.42, 1.3, -14.7), (-5.42, 1.3, -16.4)], r=0.1, valves=[(1, (1, 0, 0))])
    s.detail('pipe', pts=[(-5.42, 8.6, -22.3), (-5.42, 8.6, -15.0), (-5.42, 8.6, -14.6)], r=0.1)
    s.detail('ladder', p0=(-0.5, 0.5, -12.27), p1=(-0.5, 9.45, -12.27), side=(1, 0, 0), normal=(0, 0, 1), out=0.06)
    s.detail('ladder', p0=(-3.6, 0.5, -22.5), p1=(-3.6, 9.2, -22.5), side=(1, 0, 0), normal=(0, 0, 1))
    s.detail('ladder', p0=(1.2, 0.5, -29.1), p1=(1.2, 9.4, -29.1), side=(1, 0, 0), normal=(0, 0, 1))
    s.detail('ladder', p0=(4.2, 14.0, -8.3), p1=(4.2, 19.0, -8.3), side=(1, 0, 0), normal=(0, 0, -1))
    for sx in (1, -1):
        s.detail('rail', pts=[(sx * 5.9, 14.0, -13.4), (sx * 5.9, 14.0, -3.2)], seed=3 + sx, gone=0.3)
        s.detail('rail', pts=[(sx * 5.9, 9.5, -24.0), (sx * 5.9, 9.5, -13.7)], seed=7 + sx, gone=0.45)
        s.detail('rail', pts=[(sx * (U(z) - 0.12), 9.5, z) for z in (-24.5, -26.5, -28.5, -30.0, -31.3, -32.3, -33.0)],
                 seed=11 + sx, gone=0.3)
    s.detail('rail', pts=[(-5.9, 14.0, -13.4), (-2.6, 14.0, -13.4)], seed=5, gone=0.2)
    s.detail('rail', pts=[(1.6, 14.0, -13.4), (5.9, 14.0, -13.4)], seed=6, gone=0.2)

    # ---- rooms
    s.room('stokehold', -5.6, 5.6, 0.5, 4.85, -7.8, -2.5, 0.45, 'glass_minnows')
    s.room('boiler_room', -5.6, 5.6, 0.5, 4.85, -14.35, -7.8, 0.65, 'snapper')
    s.room('engine_room', -5.6, 5.6, 0.5, 9.35, -22.65, -14.35, 0.55, 'grouper')
    s.room('engine_room_casing', -3.2, 3.2, 9.35, 13.7, -22.2, -16.8, 0.4, 'glass_minnows')
    s.room('shaft_tunnel', -1.35, 1.35, 0.5, 3.35, -25.5, -22.65, 0.95, 'none')
    s.room('shaft_well', -1.8, 1.8, 0.5, 4.85, -29.1, -25.5, 0.85, 'none')
    s.room('steering_flat', -4.6, 4.6, 4.85, 9.35, -31.0, -22.65, 0.6, 'nurse_shark')
    s.room('crew_corridor', -2.3, 1.45, 4.85, 9.35, -14.35, -3.0, 0.7, 'glass_minnows')
    s.room('crew_cabin_a', 1.45, 5.6, 4.85, 9.35, -6.25, -3.0, 0.5, 'none')
    s.room('crew_cabin_b', 1.45, 5.6, 4.85, 9.35, -10.15, -6.25, 0.8, 'none')
    s.room('crew_cabin_c', 1.45, 5.6, 4.85, 9.35, -14.35, -10.15, 0.55, 'snapper')
    s.room('chart_room', -5.6, 0.0, 9.35, 13.85, -8.15, -3.3, 0.3, 'glass_minnows')
    s.room('captains_cabin', 0.0, 5.6, 9.35, 13.85, -8.15, -3.3, 0.8, 'none')
    s.room('fidley_top', -5.6, 5.6, 9.35, 13.85, -13.2, -8.15, 0.35, 'snapper')
    s.room('wheelhouse', -4.2, 4.2, 13.85, 18.7, -8.0, -3.3, 0.1, 'glass_minnows')
    s.room('stern_deckhouse', -2.7, 2.7, 9.35, 13.7, -30.7, -26.3, 0.45, 'none')

    # ---- air pockets (bottom face = the water surface inside)
    s.airpocket('engine_room_top', -3.2, 3.2, 12.5, 13.7, -22.2, -16.8)
    s.airpocket('wheelhouse', -4.2, 4.2, 17.5, 18.7, -8.0, -3.3)
    s.airpocket('captains_cabin', 0.3, 5.5, 12.5, 13.7, -7.9, -3.4)
    s.airpocket('stern_deckhouse', -2.7, 2.7, 12.5, 13.7, -30.7, -26.3)
    s.airpocket('crew_cabin_b', 1.7, 5.5, 8.0, 9.2, -9.95, -6.45)

    # ---- manual openings (the tear has no frame)
    s.opening('tear_stern_stokehold', (0.0, 2.6, -2.5), (0, 0, 1), (11.2, 4.2))
    s.opening('tear_stern_corridor', (-0.5, 7.1, -3.0), (0, 0, 1), (3.6, 4.2))
    s.opening('tear_stern_cabin_a', (3.6, 7.1, -3.0), (0, 0, 1), (4.0, 4.2))

    # ---- treasure
    s.treasure_spot('behind_the_boiler', -0.2, 0.7, -13.2, 'boiler_room', 'behind the boiler')
    s.treasure_spot('engine_flywheel', 0.0, 0.7, -20.3, 'engine_room', 'at the foot of the great engine')
    s.treasure_spot('shaft_well', 0.9, 0.7, -28.3, 'shaft_well', 'where the propeller shaft ends')
    s.treasure_spot('steering_gear', 0.0, 5.2, -29.9, 'steering_flat', 'beside the steering gear')
    s.treasure_spot('last_cabin', 4.6, 5.2, -13.3, 'crew_cabin_c', 'in the last cabin')
    s.treasure_spot('chart_table', -4.6, 9.7, -7.2, 'chart_room', 'under the chart table')
    s.treasure_spot('captains_desk', 4.4, 9.7, -4.4, 'captains_cabin', "on the captain's desk")
    s.treasure_spot('ships_wheel', 0.0, 14.2, -5.6, 'wheelhouse', "at the foot of the ship's wheel")
    s.treasure_spot('deckhouse_locker', 1.9, 9.7, -27.0, 'stern_deckhouse', 'in the little house at the stern')
    s.treasure_spot('coal_pile', 1.2, 0.7, -5.0, 'stokehold', 'in the spilled coal')


# ------------------------------------------------------------------ bow half (own coordinates, shifted by BOW_OFF)
def build_bow(s):
    s.off = BOW_OFF
    B = hb_bow
    notch = [H(2.5, 22.0, 9.5, 14.0, 'edge')]
    tear_p = [H(2.5, 3.3, 0.5, 2.2, 'tear'), H(2.5, 4.4, 2.2, 4.0, 'tear'), H(2.5, 3.0, 4.0, 5.8, 'tear'),
              H(2.5, 3.9, 5.8, 7.6, 'tear'), H(2.5, 3.2, 7.6, 9.5, 'tear')]
    tear_s = [H(2.5, 3.9, 0.5, 2.2, 'tear'), H(2.5, 3.0, 2.2, 4.0, 'tear'), H(2.5, 4.2, 4.0, 5.8, 'tear'),
              H(2.5, 3.1, 5.8, 7.6, 'tear'), H(2.5, 3.7, 7.6, 9.5, 'tear')]
    bands = (-1.5, 5.0, 9.5, 14.0)
    s.hull_side(+1, B, (2.5, 32.0), (-1.5, 14.0), name='bow_port', rake=bands,
                holes=notch + tear_p + [H(23.7, 27.3, 5.3, 8.5, 'rust', 'chain_locker_breach', True, 1)],
                lattice=[(4.6, 8.4, 1.2, 4.0), (28.9, 31.3, 5.6, 12.9)], norust=[(22.0, 28.5, 12.2, 14.0)],
                ports=[(24.5, 11.5, 0.3), (26.3, 11.5, 0.3), (10.0, 7.0, 0.3), (16.0, 7.0, 0.3), (20.0, 7.0, 0.3)])
    s.hull_side(-1, B, (2.5, 32.0), (-1.5, 14.0), name='bow_stbd', rake=bands,
                holes=notch + tear_s + [H(16.2, 19.8, 0.9, 4.3, 'rust', 'hold_1_breach', True, -1)],
                lattice=[(14.4, 21.2, 5.6, 8.8), (5.0, 11.4, 5.6, 8.8), (29.2, 31.5, 6.6, 13.2)],
                norust=[(22.0, 28.5, 12.2, 14.0)],
                ports=[(24.5, 11.5, 0.3), (26.3, 11.5, 0.3), (25.0, 7.0, 0.3)])

    s.hull_side(+1, B, (3.8, 12.6), (9.5, 10.55), name='bulwark_bow_port', lattice=[(6.4, 8.2, 9.6, 10.3)])
    s.hull_side(-1, B, (5.6, 21.9), (9.5, 10.55), name='bulwark_bow_stbd',
                lattice=[(8.8, 10.6, 9.6, 10.3), (13.5, 17.5, 9.5, 10.6)])

    # ---- decks and solid ends
    s.deck(-1.5, 0.5, (2.5, 23.6), B, frames=None, name='bow_floor', tear={'v0': 0.5}, two_sided=False,
           mesh='wreck_debris', rust=0.0)
    B5, B10, B14 = hb_bow_at(5.0), hb_bow_at(9.5), hb_bow_at(14.0)
    s.deck(-1.5, 5.0, (23.6, B5.end), B5, frames=None, name='forepeak_fill', tag='debris', two_sided=False,
           mesh='wreck_debris', rust=0.0)
    s.deck(5.0, 13.7, (28.5, B10.end), B10, visual=False, name='stem_fill', tag='hull')
    s.deck(4.7, 5.0, (13.3, 23.6), B, name='hold_1_tween', holes=[
        H(-3.0, 3.0, 13.8, 18.8, 'hatch', 'gallery_well', False, 1)])
    s.deck(9.2, 9.5, (3.0, B10.end), B10, name='bow_main', tear={'v0': 0.45}, holes=[
        H(-2.7, 2.7, 5.3, 10.7, 'hatch'),
        H(-3.0, 3.0, 13.8, 18.8, 'hatch', 'hold_1_hatch', True, 1),
        H(-1.8, 1.8, 23.7, 27.3, 'hatch', 'chain_locker_hatch', False, 1)],
        lattice=[(3.6, 5.6, 13.8, 19.6), (-5.6, -3.4, 3.4, 4.8), (-2.4, 2.4, 19.6, 21.4),
                 (-5.6, -3.3, 5.6, 12.6), (-2.6, 5.4, 11.3, 12.8)])
    s.deck(13.7, 14.0, (22.0, B14.end), B14, name='forecastle_deck', mesh='wreck_hull',
           norust=[(-6, 6, 22.0, 28.6)], lattice=[(-1.9, 1.9, 29.0, 32.8)])

    # ---- hatch 2: the cover survives and traps air inside the coaming
    s.slab('x', 2.7, 3.0, (5.0, 11.0, 9.5, 10.9), name='hatch2_port', face=1, mesh='wreck_hull', tag='deck',
           norust=[(5, 11, 9.5, 10.9)], frames=None)
    s.slab('x', -3.0, -2.7, (5.0, 11.0, 9.5, 10.9), name='hatch2_stbd', face=-1, mesh='wreck_hull', tag='deck',
           norust=[(5, 11, 9.5, 10.9)], frames=None)
    s.slab('z', 5.0, 5.3, (-2.7, 2.7, 9.5, 10.9), name='hatch2_aft', face=-1, mesh='wreck_hull', tag='deck',
           norust=[(-2.7, 2.7, 9.5, 10.9)], frames=None)
    s.slab('z', 10.7, 11.0, (-2.7, 2.7, 9.5, 10.9), name='hatch2_fwd', face=1, mesh='wreck_hull', tag='deck',
           norust=[(-2.7, 2.7, 9.5, 10.9)], frames=None)
    s.slab('y', 10.9, 11.2, (-3.1, 3.1, 4.9, 11.1), name='hatch2_cover', mesh='wreck_hull', tag='deck',
           norust=[(-3.1, 3.1, 4.9, 11.1)])
    # ---- hatch 1: open, sunlight pours into hold 1
    s.slab('x', 3.0, 3.3, (13.5, 19.1, 9.5, 10.7), name='hatch1_port', face=1, mesh='wreck_hull', tag='deck',
           frames=None)
    s.slab('x', -3.3, -3.0, (13.5, 19.1, 9.5, 10.7), name='hatch1_stbd', face=-1, mesh='wreck_hull', tag='deck',
           frames=None)
    s.slab('z', 13.5, 13.8, (-3.0, 3.0, 9.5, 10.7), name='hatch1_aft', face=-1, mesh='wreck_hull', tag='deck',
           frames=None)
    s.slab('z', 18.8, 19.1, (-3.0, 3.0, 9.5, 10.7), name='hatch1_fwd', face=1, mesh='wreck_hull', tag='deck',
           frames=None)

    # ---- bulkheads
    s.bulk(13.0, 13.3, (0.5, 9.2), B, name='bulkhead_c', face=-1, holes=[
        H(-4.8, -1.2, 0.5, 3.9, 'rust', 'hold_2_to_hold_1', False, 1),
        H(0.2, 5.0, 5.2, 8.8, 'rust', 'hold_2_to_gallery', False, 1)])
    s.bulk(23.3, 23.6, (5.0, 9.2), B, name='collision_bulkhead', face=-1, holes=[
        H(-1.35, 1.35, 5.15, 7.85, 'door', 'chain_locker_squeeze', False, 1)])
    s.bulk(23.3, 23.6, (0.5, 5.0), B, name='collision_bulkhead_low', face=-1)
    s.slab('z', 28.2, 28.5, (-2.8, 2.8, 5.0, 13.7), name='forepeak_bulkhead', face=-1, norust=[(-2.8, 2.8, 12.2, 13.7)])
    s.slab('z', 22.0, 22.3, (-5.5, 5.5, 9.5, 13.7), name='forecastle_break', face=-1, mesh='wreck_hull', holes=[
        H(1.2, 4.8, 9.5, 12.5, 'door', 'forecastle_door_port', True, -1),
        H(-4.8, -1.2, 9.5, 12.5, 'door', 'forecastle_door_stbd', True, -1)],
        norust=[(-5.5, 5.5, 12.3, 13.7)])

    # ---- deck gear
    s.prop('mast', -0.45, 0.45, 9.5, 16.5, 12.55, 13.45, 'debris', 'foremast_stump')
    s.prop('winch', 1.0, 3.0, 9.5, 11.0, 11.4, 12.5, 'machinery', 'winch_port')
    s.prop('winch', -3.0, -1.0, 9.5, 11.0, 11.4, 12.5, 'machinery', 'winch_stbd')
    s.prop('boom', 1.9, 2.5, 10.7, 11.3, 13.3, 19.2, 'debris', 'boom_over_hatch_1', axis='z')
    s.prop('boom', -9.5, 1.5, 11.2, 11.8, 7.7, 8.3, 'debris', 'boom_over_side', axis='x')
    s.prop('windlass', -2.2, 2.2, 14.0, 15.5, 25.0, 27.0, 'machinery')
    s.detail('bell', pos=s.P(0.0, 14.0, 22.9))
    s.detail('pipe', pts=[s.P(0.0, y, 32.0 + bow_shift(32.0, y)) for y in (-1.0, 2.0, 5.0, 8.0, 11.0, 14.15)], r=0.2,
             flanges=[])
    for sx in (1, -1):
        s.detail('hawse', pos=s.P(sx * (B14(31.2) + 0.02), 12.4, 31.2), normal=(sx, 0.0, 0.25))
    s.detail('ladder', p0=s.P(-0.6, 0.5, 13.3), p1=s.P(-0.6, 10.6, 13.3), side=(1, 0, 0), normal=(0, 0, 1))
    s.detail('ladder', p0=s.P(0.0, 0.5, 13.0), p1=s.P(0.0, 9.2, 13.0), side=(1, 0, 0), normal=(0, 0, -1))
    for sx in (1, -1):
        s.detail('rail', pts=[s.P(sx * (B14(z) - 0.12), 14.0, z) for z in (22.1, 24.0, 26.0, 28.0, 30.0, 31.6, 32.9, 33.6)],
                 seed=20 + sx, gone=0.25)
        s.detail('rail', pts=[s.P(sx * 5.9, 9.5, 3.4), s.P(sx * 5.9, 9.5, 21.9)], seed=24 + sx, gone=0.5)
    s.detail('rail', pts=[s.P(-5.7, 14.0, 22.1), s.P(5.7, 14.0, 22.1)], seed=30, gone=0.2)
    s.detail('bollards', pts=[s.P(-3.6, 14.0, 23.4), s.P(3.6, 14.0, 23.4), s.P(-2.4, 14.0, 28.4), s.P(2.4, 14.0, 28.4)])

    # ---- cargo
    s.prop('barrels', 2.6, 5.6, 0.5, 2.3, 19.9, 23.3, 'cargo', 'barrels_hold_1', upright=True)
    s.prop('barrels', 3.7, 5.6, 2.3, 4.0, 21.5, 23.3, 'cargo', 'barrels_hold_1_top', upright=True)
    s.prop('crates', -5.6, -3.2, 0.5, 2.7, 20.6, 23.3, 'cargo', 'crates_hold_1')
    s.prop('coil', 2.6, 5.4, 0.5, 1.5, 13.7, 16.5, 'cargo', 'cable_coil')
    s.prop('crates', -5.6, -3.6, 5.0, 6.7, 21.5, 23.3, 'cargo', 'crates_gallery')
    s.prop('lumber', 1.4, 5.6, 0.5, 2.4, 8.6, 13.0, 'cargo', 'lumber_hold_2')
    s.prop('lumber', 3.2, 5.6, 2.4, 3.7, 9.8, 13.0, 'cargo', 'lumber_hold_2_top')
    s.prop('barrels', -5.6, -3.2, 0.5, 1.8, 4.2, 8.0, 'cargo', 'barrels_hold_2', upright=False)
    s.prop('crates', 2.6, 5.6, 0.5, 2.5, 4.0, 6.6, 'cargo', 'crates_hold_2')
    s.prop('chain_pile', -2.8, 0.6, 5.0, 6.2, 26.6, 28.2, 'cargo', 'chain_pile')

    # ---- rooms
    s.room('hold_2', -5.6, 5.6, 0.5, 9.35, 3.0, 13.15, 0.35, 'snapper')
    s.room('hold_2_hatch', -2.7, 2.7, 9.35, 10.9, 5.3, 10.7, 0.6, 'none')
    s.room('hold_1', -5.6, 5.6, 0.5, 4.85, 13.15, 23.3, 0.25, 'grouper')
    s.room('tween_gallery', -5.6, 5.6, 4.85, 9.35, 13.15, 23.45, 0.2, 'glass_minnows')
    s.room('chain_locker', -4.2, 4.2, 4.85, 9.35, 23.45, 28.2, 0.75, 'nurse_shark')
    s.room('forecastle', -4.4, 4.4, 9.35, 13.7, 22.3, 28.2, 0.5, 'glass_minnows')

    s.airpocket('hold_2_hatch_cover', -2.7, 2.7, 9.5, 10.9, 5.3, 10.7)
    s.airpocket('forecastle', -2.5, 2.5, 12.5, 13.7, 23.0, 27.5)

    s.opening('tear_bow_hold_2', (0.0, 4.85, 3.0), (0, 0, -1), (11.2, 8.7))

    s.treasure_spot('barrel_hold_1', 1.6, 0.7, 21.6, 'hold_1', 'among the barrels in the forward hold')
    s.treasure_spot('cable_coil', 4.0, 1.6, 15.1, 'hold_1', 'inside the coil of cable')
    s.treasure_spot('gallery_ledge', 4.3, 5.2, 21.8, 'tween_gallery', 'on the gallery above the forward hold')
    s.treasure_spot('lumber_tangle', 0.6, 0.7, 10.8, 'hold_2', 'under the tangle of lumber')
    s.treasure_spot('chain_locker', -1.6, 5.2, 26.0, 'chain_locker', 'beside the heap of anchor chain')
    s.treasure_spot('forecastle_bunk', 2.6, 9.7, 24.0, 'forecastle', 'in the forecastle, under the bow')
    s.treasure_spot('ships_bell', 0.0, 14.4, 22.9, 'outside', "under the ship's bell")


# ------------------------------------------------------------------ debris field between and around the halves
def build_debris(s):
    s.off = (0.0, 0.0, 0.0)
    # the boiler that rolled out of the stokehold, lying at the port end of the gap
    s.prop('boiler', 6.1, 10.3, 0.6, 3.6, -2.3, 2.3, 'debris', 'boiler_rolled', axis='z', center=(8.2, 2.1),
           radius=2.1, part='wide')
    s.box(6.7, 9.7, 0.0, 4.2, -2.3, 2.3, 'debris', 'boiler_rolled_tall')
    s.prop('plate', -5.2, -2.0, 0.0, 0.4, -1.9, 1.5, 'debris', 'plate_a', tilt=0.06)
    s.prop('plate', 0.2, 3.0, 0.0, 0.5, -0.8, 2.0, 'debris', 'plate_b', tilt=-0.1)
    s.prop('plate', -9.6, -7.4, 0.0, 0.4, 3.4, 6.6, 'debris', 'plate_c', tilt=0.08)
    s.prop('davit', -11.5, -7.6, 0.0, 0.7, -1.6, -0.9, 'debris', 'lifeboat_davit')
    # the funnel, toppled off the port side
    s.prop('funnel', 6.8, 10.0, 0.5, 2.7, -20.0, -11.0, 'debris', 'funnel', axis='z', center=(8.4, 1.6),
           radius=1.6, part='wide')
    s.box(7.3, 9.5, 0.0, 3.2, -20.0, -11.0, 'debris', 'funnel_tall')
    s.prop('mast', -9.0, -8.2, 0.0, 0.8, -29.0, -13.0, 'debris', 'mainmast_fallen', lying=True)
    s.prop('anchor', -10.6, -8.6, 0.0, 0.7, 36.0, 39.0, 'debris', 'anchor')
    s.detail('anchor_chain', pts=[(-2.9, 11.6, 31.2), (-3.6, 6.0, 32.6), (-5.0, 0.3, 33.6), (-7.5, 0.2, 35.6),
                                  (-9.6, 0.25, 37.4)])
    s.treasure_spot('rolled_boiler', 5.4, 0.3, 0.0, 'outside', 'beside the boiler that rolled out')


def build():
    s = Ship()
    build_stern(s)
    build_bow(s)
    build_debris(s)
    s.off = (0.0, 0.0, 0.0)
    return s


if __name__ == '__main__':
    s = build()
    tags = {}
    for b in s.solids:
        tags[b['tag']] = tags.get(b['tag'], 0) + 1
    print(len(s.solids), 'boxes', tags)
