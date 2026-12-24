"""Gameplay data for the wreck: nav graph, growth anchors, light shafts, and the JSON writer.
Pure Python. Run directly to rebuild public/assets/models/wreck.json without Blender:

    python3 tools/blender/wreck_lib/data.py
"""
import json
import math
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))

from wreck_lib import layout  # noqa: E402
from wreck_check import clearance, segment_clearance, box_dist  # noqa: E402

R = layout.R_TURTLE
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
JSON_PATH = os.path.join(ROOT, 'public', 'assets', 'models', 'wreck.json')


def norm(v):
    n = math.sqrt(sum(c * c for c in v)) or 1.0
    return [c / n for c in v]


def inside(p, mn, mx, pad=0.0):
    return all(mn[i] - pad <= p[i] <= mx[i] + pad for i in range(3))


def ray_hit(o, d, boxes, tmax=60.0, skip=None):
    """Distance along the ray to the first box, or None."""
    best = None
    for k, (mn, mx) in enumerate(boxes):
        if k == skip:
            continue
        t0, t1 = 1e-6, tmax
        ok = True
        for i in range(3):
            if abs(d[i]) < 1e-9:
                if o[i] < mn[i] or o[i] > mx[i]:
                    ok = False
                    break
            else:
                a = (mn[i] - o[i]) / d[i]
                b = (mx[i] - o[i]) / d[i]
                if a > b:
                    a, b = b, a
                if a > t0:
                    t0 = a
                if b < t1:
                    t1 = b
                if t0 > t1:
                    ok = False
                    break
        if ok and (best is None or t0 < best):
            best = t0
    return best


# ------------------------------------------------------------------ rust holes (visual only, never passable)
def add_rust_holes(ship, seed=11):
    rnd = random.Random(seed)
    for p in ship.patches:
        u0, u1, v0, v1 = p['rect']
        area = (u1 - u0) * (v1 - v0)
        dens = 0.022 if p['kind'] == 'hull' else 0.018
        n = int(area * dens * p.get('rust', 1.0) + rnd.random())
        out = []
        tries = 0
        while len(out) < n and tries < n * 12:
            tries += 1
            r = rnd.choice((0.2, 0.24, 0.28, 0.32, 0.4, 0.5, 0.62))
            u = rnd.uniform(u0 + 0.5, u1 - 0.5) if u1 - u0 > 1.2 else None
            v = rnd.uniform(v0 + 0.5, v1 - 0.5) if v1 - v0 > 1.2 else None
            if u is None or v is None:
                break
            if p['kind'] == 'hull' and v < 0.9:
                continue                      # buried strakes stay whole
            if any(a - r - 0.35 < u < b + r + 0.35 and c - r - 0.35 < v < d + r + 0.35 for (a, b, c, d) in p['norust']):
                continue
            if any(math.hypot(u - a, v - b) < r + c + 0.5 for (a, b, c) in out):
                continue
            if any(math.hypot(u - a, v - b) < r + c + 0.4 for (a, b, c) in p['ports']):
                continue
            out.append((round(u, 2), round(v, 2), round(r, 2)))
        p['rustholes'] = out


# ------------------------------------------------------------------ nav graph
def build_nav(ship, data, log=print):
    boxes = [(b['min'], b['max']) for b in data['solids']]
    doorboxes = [(d['closed']['min'], d['closed']['max']) for d in data['doors']]
    rooms = data['rooms']
    nodes = []

    def room_at(p):
        for r in rooms:
            if inside(p, r['min'], r['max']):
                return r['name']
        return 'outside'

    def add(p, **kw):
        nd = {'id': len(nodes), 'pos': [round(c, 2) for c in p], 'room': room_at(p), 'air': False, 'exit': False}
        for d in data['doors']:
            if inside(p, d['closed']['min'], d['closed']['max'], 0.01):
                nd['room'] = d['room']
        nd.update(kw)
        nodes.append(nd)
        return nd['id']

    forced = []
    for o in ship.openings:
        c, n, half = o['pos'], o['normal'], o['_depth'] / 2.0
        cid = None
        if clearance(c, boxes) >= R - 1e-6:
            cid = add(c, opening=o['name'])
        if cid is None:
            log('[nav] WARNING opening centre is not clear:', o['name'], c, round(clearance(c, boxes), 2))
        for sign in (1, -1):
            done = False
            for d in (1.45, 1.6, 1.8, 2.1, 2.5, 3.0, 3.6):
                p = [c[i] + sign * n[i] * (half + d) for i in range(3)]
                if clearance(p, boxes) >= R + 0.04 and segment_clearance(c, p, boxes, R) >= R - 1e-4:
                    pid = add(p, exit=bool(o['exterior'] and sign == 1))
                    if cid is not None:
                        forced.append((cid, pid))
                    done = True
                    break
            if not done:
                log('[nav] WARNING no approach node for', o['name'], 'side', sign)
    for r in rooms:
        mn, mx = r['min'], r['max']
        cand = []
        for step, need in ((1.0, R + 0.04), (0.5, R)):
            xs = [math.ceil(mn[0] / 0.5) * 0.5 + i * step for i in range(int((mx[0] - mn[0]) / step) + 2)]
            ys = [math.ceil(mn[1] / 0.5) * 0.5 + i * step for i in range(int((mx[1] - mn[1]) / step) + 2)]
            zs = [math.ceil(mn[2] / 0.5) * 0.5 + i * step for i in range(int((mx[2] - mn[2]) / step) + 2)]
            for x in xs:
                for y in ys:
                    for z in zs:
                        p = (x, y, z)
                        if inside(p, mn, mx) and room_at(p) == r['name'] and clearance(p, boxes) >= need - 1e-6:
                            cand.append(p)
            if cand:
                break
        if not cand:
            log('[nav] WARNING no clear point in room', r['name'])
            continue
        ctr = [(mn[i] + mx[i]) / 2 for i in range(3)]
        chosen = [min(cand, key=lambda p: math.dist(p, ctr))]
        while len(chosen) < 6:
            far = max(cand, key=lambda p: min(math.dist(p, q) for q in chosen))
            if min(math.dist(far, q) for q in chosen) <= 4.5:
                break
            chosen.append(far)
        for p in chosen:
            add(p)
    for a in data['air']:
        cx, cz = (a['min'][0] + a['max'][0]) / 2, (a['min'][2] + a['max'][2]) / 2
        y = a['min'][1] - 0.2
        while y > a['min'][1] - 3.0 and clearance((cx, y, cz), boxes) < R - 1e-6:
            y -= 0.05
        add((cx, y, cz), air=True, pocket=a['name'])

    links, gated = set(), set()
    lens = {}
    forced = set((min(a, b), max(a, b)) for a, b in forced)
    for i in range(len(nodes)):
        for j in range(i + 1, len(nodes)):
            a, b = nodes[i]['pos'], nodes[j]['pos']
            d = math.dist(a, b)
            if d > 8.5 or d < 1e-6:
                continue
            need = R if (i, j) in forced else R + 0.02
            if segment_clearance(a, b, boxes, need) < need - 1e-4:
                continue
            lens[(i, j)] = d
            if doorboxes and segment_clearance(a, b, doorboxes, R) < R - 1e-4:
                gated.add((i, j))
            else:
                links.add((i, j))
    # drop a link when a two-hop route along the same line already exists
    def has(a, b):
        return (min(a, b), max(a, b)) in links
    for (i, j) in sorted(links, key=lambda k: -lens[k]):
        if (i, j) in forced:
            continue
        for k in range(len(nodes)):
            if k in (i, j) or not has(i, k) or not has(k, j):
                continue
            if lens[(min(i, k), max(i, k))] + lens[(min(k, j), max(k, j))] <= 1.04 * lens[(i, j)]:
                links.discard((i, j))
                break
    nav = {'nodes': nodes, 'links': [list(l) for l in sorted(links)],
           'gated': [{'link': list(l), 'door': data['doors'][0]['name']} for l in sorted(gated)]}
    log('[nav] %d nodes, %d links, %d gated' % (len(nodes), len(links), len(gated)))
    return nav


# ------------------------------------------------------------------ growth anchors
def point_seg_dist(p, a, b):
    ab = [b[i] - a[i] for i in range(3)]
    ap = [p[i] - a[i] for i in range(3)]
    l2 = sum(c * c for c in ab) or 1e-9
    t = max(0.0, min(1.0, sum(ap[i] * ab[i] for i in range(3)) / l2))
    return math.dist(p, [a[i] + ab[i] * t for i in range(3)])


def build_growth(ship, data, target=340, seed=5, log=print):
    rnd = random.Random(seed)
    solids = data['solids']
    boxes = [(b['min'], b['max']) for b in solids]
    patches = {p['name']: p for p in ship.patches if p.get('name')}
    air = [(a['min'], a['max']) for a in data['air']]
    doorb = [(d['closed']['min'], d['closed']['max']) for d in data['doors']]
    sun_back = [-c for c in layout.SUN]
    sky_dirs = [norm(v) for v in ([0, 1, 0], sun_back, [0.35, 1, 0.2], [-0.35, 1, -0.2], [0.1, 1, -0.4], [-0.2, 1, 0.4])]
    cands = []

    def in_any(p, lst, pad=0.0):
        return any(inside(p, mn, mx, pad) for mn, mx in lst)

    def lit_at(p, n):
        o = [p[i] + n[i] * 0.15 for i in range(3)]
        hit = sum(1 for d in sky_dirs if ray_hit(o, d, boxes) is None)
        return hit / float(len(sky_dirs))

    for bi, b in enumerate(solids):
        mn, mx = b['min'], b['max']
        pt = patches.get(b.get('name'))
        if b['tag'] == 'hull' and pt is not None and pt['kind'] == 'hull':
            # outer face of the shell, snapped onto the true plan curve
            side, hb, off = pt['side'], pt['hb'], pt['off']
            for z in frange(mn[2] + 0.3, mx[2] - 0.2, 1.25, rnd):
                for y in frange(max(mn[1], 0.4) + 0.3, mx[1] - 0.2, 1.25, rnd):
                    zo, yo = z - off[2], y - off[1]
                    if any(a - 0.3 < zo < c + 0.3 and e - 0.3 < yo < f + 0.3 for (a, c, e, f) in pt['lattice']):
                        continue
                    if any(h['r'][0] - 0.3 < zo < h['r'][1] + 0.3 and h['r'][2] - 0.3 < yo < h['r'][3] + 0.3
                           for h in pt['holes']):
                        continue
                    h0 = hb(zo)
                    if h0 < 0.5:
                        continue
                    slope = (hb(zo + 0.05) - hb(zo - 0.05)) / 0.1
                    n = norm([side, 0.0, -slope])
                    p = [off[0] + side * (h0 + 0.03), y, z]
                    probe = [p[i] + n[i] * 0.5 for i in range(3)]
                    if in_any(probe, boxes) or ray_hit(probe, n, boxes, 1.2) is not None:
                        continue
                    cands.append((p, n, 'side'))
            continue
        if b['tag'] == 'hull':
            continue
        # top face
        if mx[1] > 0.25:
            for x in frange(mn[0] + 0.25, mx[0] - 0.25, 1.15, rnd):
                for z in frange(mn[2] + 0.25, mx[2] - 0.25, 1.15, rnd):
                    p = [x, mx[1] + 0.02, z]
                    probe = [x, mx[1] + 0.3, z]
                    if in_any(probe, boxes) or ray_hit(probe, [0, 1, 0], boxes, 0.9) is not None:
                        continue
                    if pt is not None and pt['kind'] == 'plane' and pt['axis'] == 'y':
                        off = pt['off']
                        xo, zo = x - off[0], z - off[2]
                        if any(a - 0.3 < xo < c + 0.3 and e - 0.3 < zo < f + 0.3 for (a, c, e, f) in pt['lattice']):
                            continue
                        chb = pt.get('clip_hb')
                        if chb and pt.get('clip') and chb(zo) - abs(xo) < 0.5:
                            continue
                    cands.append((p, [0.0, 1.0, 0.0], 'top'))
        # outward faces of deck houses, coamings and exposed machinery or debris
        outward = []
        if pt is not None and pt['kind'] == 'plane' and pt['mesh'] == 'wreck_hull' and pt['axis'] in ('x', 'z'):
            ax = 0 if pt['axis'] == 'x' else 2
            outward.append((ax, 1 if pt['face'] > 0 else -1))
        elif b['tag'] in ('debris', 'machinery') and mx[1] - mn[1] > 1.2:
            outward += [(0, 1), (0, -1), (2, 1), (2, -1)]
        for ax, sgn in outward:
            oth = 2 if ax == 0 else 0
            for h in frange(mn[oth] + 0.3, mx[oth] - 0.3, 1.3, rnd):
                for y in frange(max(mn[1], 0.3) + 0.3, mx[1] - 0.25, 1.3, rnd):
                    p = [0.0, y, 0.0]
                    p[ax] = (mx[ax] if sgn > 0 else mn[ax]) + sgn * 0.02
                    p[oth] = h
                    n = [0.0, 0.0, 0.0]
                    n[ax] = float(sgn)
                    probe = [p[i] + n[i] * 0.4 for i in range(3)]
                    if in_any(probe, boxes) or ray_hit(probe, n, boxes, 1.0) is not None:
                        continue
                    if pt is not None and pt['kind'] == 'plane':
                        off = pt['off']
                        uo = (p[2] - off[2]) if pt['axis'] == 'x' else (p[0] - off[0])
                        vo = y - off[1]
                        if any(hh['r'][0] - 0.3 < uo < hh['r'][1] + 0.3 and hh['r'][2] - 0.3 < vo < hh['r'][3] + 0.3
                               for hh in pt['holes']):
                            continue
                    cands.append((p, n, 'side'))

    scored = []
    for p, n, where in cands:
        if in_any(p, air, 0.1) or in_any(p, doorb, 0.6):
            continue
        lit = lit_at(p, n) * (1.0 if where == 'top' else 0.85)
        w = 0.05 + lit ** 1.3
        scored.append((rnd.random() ** (1.0 / w), p, n, where, lit))
    scored.sort(key=lambda s: -s[0])
    chosen = []
    cell = {}
    for _, p, n, where, lit in scored:
        key = (int(p[0] // 1.0), int(p[1] // 1.0), int(p[2] // 1.0))
        close = False
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for dz in (-1, 0, 1):
                    for q in cell.get((key[0] + dx, key[1] + dy, key[2] + dz), ()):
                        if math.dist(p, q) < 0.95:
                            close = True
        if close:
            continue
        cell.setdefault(key, []).append(p)
        chosen.append((p, n, where, lit))
        if len(chosen) >= target:
            break
    out = []
    for p, n, where, lit in chosen:
        o = [p[i] + n[i] * 0.1 for i in range(3)]
        free = ray_hit(o, n, boxes, 8.0)
        free = 8.0 if free is None else free
        u = rnd.random()
        if where == 'top':
            if lit > 0.45:
                kind = pick(u, (('coral', 0.38), ('sponge', 0.14), ('algae', 0.2), ('anemone', 0.1), ('fan', 0.1), ('whip', 0.08)))
            elif lit > 0.1:
                kind = pick(u, (('sponge', 0.4), ('anemone', 0.2), ('algae', 0.15), ('coral', 0.15), ('whip', 0.1)))
            else:
                kind = pick(u, (('sponge', 0.6), ('anemone', 0.3), ('whip', 0.1)))
        else:
            if lit > 0.3:
                kind = pick(u, (('fan', 0.36), ('whip', 0.18), ('sponge', 0.24), ('coral', 0.14), ('algae', 0.08)))
            else:
                kind = pick(u, (('sponge', 0.6), ('fan', 0.2), ('anemone', 0.2)))
        base = {'coral': (0.5, 1.2), 'sponge': (0.4, 0.9), 'fan': (0.8, 1.6), 'whip': (0.8, 1.5),
                'anemone': (0.3, 0.6), 'algae': (0.4, 0.9)}[kind]
        size = rnd.uniform(*base)
        cap = max(0.15, (free - 2.6) * 0.5)
        size = min(size, cap)
        out.append({'pos': [round(c, 2) for c in p], 'normal': [round(c, 3) for c in n], 'kind': kind,
                    'size': round(size, 2), 'lit': round(lit, 2)})
    log('[growth] %d candidates, %d scored, %d anchors' % (len(cands), len(scored), len(out)))
    return out


def frange(a, b, step, rnd):
    if b <= a:
        return []
    n = max(1, int(round((b - a) / step)))
    return [a + (b - a) * (i + 0.5 + rnd.uniform(-0.3, 0.3)) / n for i in range(n)]


def pick(u, table):
    acc = 0.0
    for k, w in table:
        acc += w
        if u <= acc:
            return k
    return table[-1][0]


# ------------------------------------------------------------------ light shafts
def build_shafts(ship, data, log=print):
    boxes = [(b['min'], b['max']) for b in data['solids']]
    sun = norm(layout.SUN)
    back = [-c for c in sun]
    side_dir = norm([0.5, -0.86, 0.0])
    out = []

    def add(pos, d, radius, kind, skip=0.05):
        # skip: how far the beam travels inside the plate it comes through before it is in open water
        o = [pos[i] + d[i] * skip for i in range(3)]
        hit = ray_hit(o, d, boxes, 40.0)
        if hit is None:
            hit = min(40.0, (o[1] / -d[1]) if d[1] < 0 else 40.0)
        hit += skip
        if hit < 1.8:
            return
        out.append({'pos': [round(c, 2) for c in pos], 'dir': [round(c, 4) for c in d], 'radius': round(radius, 2),
                    'length': round(hit, 1), 'kind': kind})

    def sky(p):
        return ray_hit(p, back, boxes, 60.0) is None

    for o in ship.openings:
        if not o['exterior']:
            continue
        n = o['normal']
        if n[1] > 0.5:
            add(o['pos'], sun, 0.45 * min(o['size']), 'hatch')
        elif n[0] < -0.5:
            p = [o['pos'][0] - 0.4, o['pos'][1] + 0.25 * o['size'][1], o['pos'][2]]
            if sky(p):
                add(p, side_dir, 0.3 * min(o['size']), 'side')
    rnd = random.Random(3)
    for p in ship.patches:
        off = p['off']
        if p['kind'] == 'plane' and p['axis'] == 'y':
            y = p['a1'] + off[1]
            for (a, b, c, d) in p['lattice']:
                n = max(2, int((b - a) * (d - c) / 2.2))
                for k in range(n):
                    pos = [rnd.uniform(a + 0.3, b - 0.3) + off[0], y, rnd.uniform(c + 0.3, d - 0.3) + off[2]]
                    if sky([pos[0], pos[1] + 0.3, pos[2]]):
                        add(pos, sun, 0.28, 'lattice', 0.42)
            for (u, v, r) in p.get('rustholes', ()):
                pos = [u + off[0], y, v + off[2]]
                if r >= 0.28 and sky([pos[0], pos[1] + 0.3, pos[2]]):
                    add(pos, sun, r * 0.8, 'pinhole', 0.42)
        elif p['kind'] == 'hull' and p['side'] < 0:
            hb = p['hb']
            for (a, b, c, d) in p['lattice']:
                n = max(2, int((b - a) * (d - c) / 3.0))
                for k in range(n):
                    z = rnd.uniform(a + 0.3, b - 0.3)
                    pos = [off[0] - hb(z) - 0.1, rnd.uniform(c + 0.4, d - 0.2) + off[1], z + off[2]]
                    if sky(pos):
                        add(pos, side_dir, 0.3, 'lattice', 1.2)
            for (u, v, r) in p.get('rustholes', ()):
                pos = [off[0] - hb(u) - 0.1, v + off[1], u + off[2]]
                if r >= 0.32 and v > 1.5 and sky(pos):
                    add(pos, side_dir, r * 0.8, 'pinhole', 1.2)
    log('[shafts] %d' % len(out))
    return out


# ------------------------------------------------------------------ assemble
def make(log=print):
    ship = layout.build()
    add_rust_holes(ship)
    solids = [{'min': b['min'], 'max': b['max'], 'tag': b['tag'], 'name': b['name']} for b in ship.solids]
    mn = [min(b['min'][i] for b in solids) for i in range(3)]
    mx = [max(b['max'][i] for b in solids) for i in range(3)]
    doors = [dict(d) for d in ship.doors]
    for d in doors:
        d['room'] = 'captains_cabin'
    data = {
        'units': 'meters, ship local, +Z bow, +Y up, origin on seabed at the break',
        'notes': '+X is port. Built level: apply the 9 degree list to port in the game. Seabed is y = 0. '
                 'nav.links are always clear; nav.gated links pass through door_sealed. '
                 'Extra fields (name, length, lit, kind, room, pocket, opening) are optional helpers.',
        'bounds': {'min': [round(c, 3) for c in mn], 'max': [round(c, 3) for c in mx]},
        'sun': [round(c, 4) for c in norm(layout.SUN)],
        'solids': solids,
        'doors': doors,
        'air': ship.air,
        'rooms': ship.rooms,
        'openings': [dict({k: v for k, v in o.items() if not k.startswith('_')}, depth=round(o['_depth'], 2),
                          squeeze=bool(min(o['size']) < 3.0)) for o in ship.openings],
    }
    data['shafts'] = build_shafts(ship, data, log)
    data['nav'] = build_nav(ship, data, log)
    data['treasure'] = ship.treasure
    nearest_air(data)
    data['growth'] = build_growth(ship, data, log=log)
    return ship, data


def nearest_air(data):
    """For hints: the closest air pocket to each room along the nav graph (door closed)."""
    import heapq
    nodes, links = data['nav']['nodes'], data['nav']['links']
    adj = {}
    for a, b in links:
        d = math.dist(nodes[a]['pos'], nodes[b]['pos'])
        adj.setdefault(a, []).append((b, d))
        adj.setdefault(b, []).append((a, d))
    best = {}
    heap = [(0.0, n['id'], n['pocket']) for n in nodes if n.get('air')]
    heapq.heapify(heap)
    while heap:
        d, i, pocket = heapq.heappop(heap)
        if i in best:
            continue
        best[i] = (d, pocket)
        for j, w in adj.get(i, ()):
            if j not in best:
                heapq.heappush(heap, (d + w, j, pocket))
    for r in data['rooms']:
        cand = [best[n['id']] for n in nodes if n['room'] == r['name'] and n['id'] in best]
        if cand:
            d, pocket = min(cand)
            r['nearest_air'] = pocket
        else:
            sealed = [a['name'] for a in data['air'] if inside([(a['min'][i] + a['max'][i]) / 2 for i in (0, 1, 2)],
                                                               r['min'], r['max'], 0.5)]
            r['nearest_air'] = sealed[0] if sealed else None


def write(data, path=JSON_PATH):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    txt = json.dumps(data, separators=(',', ':'))
    # one record per line keeps diffs readable without bloating the file
    txt = txt.replace('},{', '},\n{').replace('"solids":[', '"solids":[\n').replace('"growth":[', '"growth":[\n')
    with open(path, 'w') as f:
        f.write(txt + '\n')
    return os.path.getsize(path)


if __name__ == '__main__':
    ship, data = make()
    size = write(data)
    print('[json] %s  %.0f KB, %d solids' % (JSON_PATH, size / 1024.0, len(data['solids'])))
