#!/usr/bin/env python3
"""Validate public/assets/models/wreck.json. Plain Python, no Blender, no third-party modules.

    python3 tools/blender/wreck_check.py [path/to/wreck.json] [--quiet]

The game collides a sphere against the boxes in "solids". This script floods a 0.5 unit grid of sphere
centres (radius 1.3) from open water and proves:
  1. every room, air pocket, treasure spot and nav node is reachable from open water
  2. the sealed room is reachable only when the door box is removed
  3. the longest swim from any interior cell to an air pocket (limit 18) and to open water (limit 12)
  4. every nav link is a clear straight swim for the sphere
  5. there is no dead-end pocket too small to turn in (a 3.2 unit cube) deeper than a nose length
  6. every tight squeeze is short and optional: with all of them blocked every room is still reachable
It also checks the box budget, pocket sizes and headroom, and that no enclosed space lacks a room name.
Exit status is 0 only when everything passes.
"""
import heapq
import json
import math
import os
import sys
import time
from collections import deque

R = 1.3            # sphere radius
STEP = 0.5         # grid pitch
HALF_TURN = 1.6    # half of the 3.2 cube a turtle needs to turn around
EPS = 1e-6
LIM_AIR = 18.0
LIM_EXIT = 12.0
MAX_BOXES = 450
NOSE = 1.5         # a dead end shallower than this is a nook, not a trap
MARGIN = 4.0       # open water kept around the bounds


class Grid:
    def __init__(self, data, door_closed=True):
        self.data = data
        bmin, bmax = data['bounds']['min'], data['bounds']['max']
        self.x0 = math.floor((bmin[0] - MARGIN) / STEP) * STEP
        self.y0 = 0.0
        self.z0 = math.floor((bmin[2] - MARGIN) / STEP) * STEP
        self.nx = int(round((math.ceil((bmax[0] + MARGIN) / STEP) * STEP - self.x0) / STEP)) + 1
        self.ny = int(round((math.ceil((bmax[1] + MARGIN) / STEP) * STEP - self.y0) / STEP)) + 1
        self.nz = int(round((math.ceil((bmax[2] + MARGIN) / STEP) * STEP - self.z0) / STEP)) + 1
        # one padded layer on every side so neighbour offsets never need bounds checks
        self.sx, self.sy, self.sz = self.nx + 2, self.ny + 2, self.nz + 2
        self.n = self.sx * self.sy * self.sz
        self.boxes = [(b['min'], b['max']) for b in data['solids']]
        if door_closed:
            self.boxes += [(d['closed']['min'], d['closed']['max']) for d in data.get('doors', [])]
        else:
            # the swung door still takes up room: its box when open, if the data gives one
            self.boxes += [(d['open']['min'], d['open']['max']) for d in data.get('doors', []) if 'open' in d]
        self.blocked = bytearray(self.n)
        self.noturn = bytearray(self.n)
        self._pad()
        self._fill(self.blocked, R, sphere=True)
        self._fill(self.noturn, HALF_TURN, sphere=False)

    def idx(self, ix, iy, iz):
        return ((ix + 1) * self.sy + (iy + 1)) * self.sz + (iz + 1)

    def pos(self, i):
        iz = i % self.sz - 1
        iy = (i // self.sz) % self.sy - 1
        ix = i // (self.sz * self.sy) - 1
        return (self.x0 + ix * STEP, self.y0 + iy * STEP, self.z0 + iz * STEP)

    def cell(self, p):
        return (int(round((p[0] - self.x0) / STEP)), int(round((p[1] - self.y0) / STEP)),
                int(round((p[2] - self.z0) / STEP)))

    def _pad(self):
        sx, sy, sz = self.sx, self.sy, self.sz
        for arr in (self.blocked, self.noturn):
            for ix in range(sx):
                for iy in range(sy):
                    base = (ix * sy + iy) * sz
                    if ix in (0, sx - 1) or iy in (0, sy - 1):
                        arr[base:base + sz] = b'\x01' * sz
                    else:
                        arr[base] = 1
                        arr[base + sz - 1] = 1

    def _fill(self, arr, r, sphere):
        x0, y0, z0, nx, ny, nz, sy, sz = self.x0, self.y0, self.z0, self.nx, self.ny, self.nz, self.sy, self.sz
        rr = (r - EPS) * (r - EPS)
        # the seabed is the plane y = 0
        iy_floor = int(math.ceil((r - EPS) / STEP - 1e-9))
        for ix in range(nx):
            for iy in range(min(iy_floor, ny)):
                base = ((ix + 1) * sy + (iy + 1)) * sz + 1
                arr[base:base + nz] = b'\x01' * nz
        for (mn, mx) in self.boxes:
            ia = max(0, int(math.ceil((mn[0] - r - x0) / STEP - 1e-9)))
            ib = min(nx - 1, int(math.floor((mx[0] + r - x0) / STEP + 1e-9)))
            ja = max(0, int(math.ceil((mn[1] - r - y0) / STEP - 1e-9)))
            jb = min(ny - 1, int(math.floor((mx[1] + r - y0) / STEP + 1e-9)))
            ka = max(0, int(math.ceil((mn[2] - r - z0) / STEP - 1e-9)))
            kb = min(nz - 1, int(math.floor((mx[2] + r - z0) / STEP + 1e-9)))
            if ia > ib or ja > jb or ka > kb:
                continue
            dxs = [max(mn[0] - (x0 + i * STEP), 0.0, (x0 + i * STEP) - mx[0]) for i in range(ia, ib + 1)]
            dys = [max(mn[1] - (y0 + j * STEP), 0.0, (y0 + j * STEP) - mx[1]) for j in range(ja, jb + 1)]
            dzs = [max(mn[2] - (z0 + k * STEP), 0.0, (z0 + k * STEP) - mx[2]) for k in range(ka, kb + 1)]
            if sphere:
                for a, dx in enumerate(dxs):
                    dx2 = dx * dx
                    if dx2 >= rr:
                        continue
                    for b, dy in enumerate(dys):
                        d2 = dx2 + dy * dy
                        if d2 >= rr:
                            continue
                        base = ((ia + a + 1) * sy + (ja + b + 1)) * sz + ka + 1
                        lim = rr - d2
                        for c, dz in enumerate(dzs):
                            if dz * dz < lim:
                                arr[base + c] = 1
            else:
                lim = r - EPS
                ks = [c for c, dz in enumerate(dzs) if dz < lim]
                if not ks:
                    continue
                for a, dx in enumerate(dxs):
                    if dx >= lim:
                        continue
                    for b, dy in enumerate(dys):
                        if dy >= lim:
                            continue
                        base = ((ia + a + 1) * sy + (ja + b + 1)) * sz + ka + 1
                        for c in ks:
                            arr[base + c] = 1

    def flood(self, start, allow=None):
        """6-connected flood over free cells (optionally only where allow[i] is true)."""
        blocked, sz, sy = self.blocked, self.sz, self.sy
        seen = bytearray(self.n)
        seen[start] = 1
        dq = deque([start])
        offs = (1, -1, sz, -sz, sz * sy, -sz * sy)
        while dq:
            i = dq.popleft()
            for o in offs:
                j = i + o
                if not seen[j] and not blocked[j] and (allow is None or allow[j]):
                    seen[j] = 1
                    dq.append(j)
        return seen

    def neighbours26(self):
        sz, sy = self.sz, self.sy
        out = []
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for dz in (-1, 0, 1):
                    if dx == dy == dz == 0:
                        continue
                    off = (dx * sy + dy) * sz + dz
                    cost = STEP * math.sqrt(dx * dx + dy * dy + dz * dz)
                    mids = []
                    comps = [(dx, 0, 0), (0, dy, 0), (0, 0, dz), (dx, dy, 0), (dx, 0, dz), (0, dy, dz)]
                    for (a, b, c) in comps:
                        if (a, b, c) != (0, 0, 0) and (a, b, c) != (dx, dy, dz):
                            m = (a * sy + b) * sz + c
                            if m not in mids:
                                mids.append(m)
                    out.append((off, cost, tuple(mids)))
        return out

    def dijkstra(self, sources, passable, cutoff=1e9):
        """Multi-source shortest swim over 26-connected cells without cutting corners."""
        dist = {}
        heap = []
        for i in sources:
            dist[i] = 0.0
            heap.append((0.0, i))
        heapq.heapify(heap)
        nb = self.neighbours26()
        push, pop = heapq.heappush, heapq.heappop
        while heap:
            d, i = pop(heap)
            if d > dist.get(i, 1e18) + 1e-12:
                continue
            for off, cost, mids in nb:
                j = i + off
                if not passable[j]:
                    continue
                nd = d + cost
                if nd > cutoff or nd >= dist.get(j, 1e18):
                    continue
                ok = True
                for m in mids:
                    if not passable[i + m]:
                        ok = False
                        break
                if ok:
                    dist[j] = nd
                    push(heap, (nd, j))
        return dist

    def range_cells(self, mn, mx):
        """Indices of cells whose centre lies inside the box."""
        ia = max(0, int(math.ceil((mn[0] - self.x0) / STEP - 1e-9)))
        ib = min(self.nx - 1, int(math.floor((mx[0] - self.x0) / STEP + 1e-9)))
        ja = max(0, int(math.ceil((mn[1] - self.y0) / STEP - 1e-9)))
        jb = min(self.ny - 1, int(math.floor((mx[1] - self.y0) / STEP + 1e-9)))
        ka = max(0, int(math.ceil((mn[2] - self.z0) / STEP - 1e-9)))
        kb = min(self.nz - 1, int(math.floor((mx[2] - self.z0) / STEP + 1e-9)))
        for ix in range(ia, ib + 1):
            for iy in range(ja, jb + 1):
                base = ((ix + 1) * self.sy + (iy + 1)) * self.sz + 1
                for iz in range(ka, kb + 1):
                    yield base + iz


def box_dist(p, mn, mx):
    dx = max(mn[0] - p[0], 0.0, p[0] - mx[0])
    dy = max(mn[1] - p[1], 0.0, p[1] - mx[1])
    dz = max(mn[2] - p[2], 0.0, p[2] - mx[2])
    return math.sqrt(dx * dx + dy * dy + dz * dz)


def clearance(p, boxes):
    d = p[1]
    for mn, mx in boxes:
        if (mn[0] - p[0] < d and p[0] - mx[0] < d and mn[1] - p[1] < d and p[1] - mx[1] < d
                and mn[2] - p[2] < d and p[2] - mx[2] < d):
            d = min(d, box_dist(p, mn, mx))
    return d


def segment_clearance(a, b, boxes, r=R):
    """Smallest clearance along the straight swim a to b (sampled every 0.05)."""
    lo = [min(a[i], b[i]) - r - 0.1 for i in range(3)]
    hi = [max(a[i], b[i]) + r + 0.1 for i in range(3)]
    near = [(mn, mx) for mn, mx in boxes
            if mn[0] < hi[0] and mx[0] > lo[0] and mn[1] < hi[1] and mx[1] > lo[1] and mn[2] < hi[2] and mx[2] > lo[2]]
    n = max(1, int(math.ceil(math.dist(a, b) / 0.05)))
    worst = 1e9
    for i in range(n + 1):
        t = i / n
        p = (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)
        worst = min(worst, clearance(p, near) if near else p[1])
        if worst < r - 1e-4:
            return worst
    return worst


def inside(p, mn, mx, pad=0.0):
    return all(mn[i] - pad <= p[i] <= mx[i] + pad for i in range(3))


def fmt(p):
    return '(%.1f, %.1f, %.1f)' % (p[0], p[1], p[2])


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    here = os.path.dirname(os.path.abspath(__file__))
    path = args[0] if args else os.path.join(here, '..', '..', 'public', 'assets', 'models', 'wreck.json')
    data = json.load(open(path))
    t0 = time.time()
    out = []
    fails = []

    def say(s=''):
        out.append(s)

    def check(ok, label, detail=''):
        say('  [%s] %s%s' % ('PASS' if ok else 'FAIL', label, (': ' + detail) if detail else ''))
        if not ok:
            fails.append(label)

    solids = data['solids']
    rooms = data['rooms']
    say('WRECK CHECK  %s' % os.path.relpath(path))
    say('grid %.1f, sphere radius %.1f, limits: air %.0f, open water %.0f' % (STEP, R, LIM_AIR, LIM_EXIT))
    say()
    say('0. Data')
    tags = {}
    for b in solids:
        tags[b['tag']] = tags.get(b['tag'], 0) + 1
    check(len(solids) < MAX_BOXES, 'box budget', '%d boxes (limit %d): %s' % (
        len(solids), MAX_BOXES, ', '.join('%s %d' % kv for kv in sorted(tags.items()))))
    bad = [b for b in solids if any(b['max'][i] - b['min'][i] <= 0 for i in range(3))]
    check(not bad, 'every box has positive size')
    bmin, bmax = data['bounds']['min'], data['bounds']['max']
    say('  bounds %s to %s, size %.1f x %.1f x %.1f' % (fmt(bmin), fmt(bmax), bmax[0] - bmin[0], bmax[1] - bmin[1],
                                                       bmax[2] - bmin[2]))
    ext = [o for o in data['openings'] if o['exterior']]
    check(len(ext) >= 14, 'at least 14 ways in or out', '%d exterior openings, %d interior' % (
        len(ext), len(data['openings']) - len(ext)))
    check(len(data['air']) >= 6, 'at least 6 air pockets', str(len(data['air'])))
    check(len(data['treasure']) >= 10, 'at least 10 treasure spots', str(len(data['treasure'])))
    check(250 <= len(data['growth']) <= 400, 'growth anchors between 250 and 400', str(len(data['growth'])))

    g = Grid(data, door_closed=True)
    go = Grid(data, door_closed=False)
    start = g.idx(0, g.ny - 1, 0)
    reach = g.flood(start)
    reach_open = go.flood(start)
    n_free = sum(reach)
    say('  cells %d x %d x %d, reachable %d (door closed), %d (door open)' % (g.nx, g.ny, g.nz, n_free, sum(reach_open)))

    # Open water is everything the sphere reaches without passing through a listed exterior opening.
    # Each exterior opening is plugged with a thin slab of cells; what the flood cannot reach is interior.
    plug = bytearray(g.n)
    for o in ext:
        ax = max(range(3), key=lambda i: abs(o['normal'][i]))
        w, h = o['size']
        half = {0: [0.51, h / 2, w / 2], 1: [w / 2, 0.51, h / 2], 2: [w / 2, h / 2, 0.51]}[ax]
        for i in g.range_cells([o['pos'][k] - half[k] - 0.01 for k in range(3)],
                               [o['pos'][k] + half[k] + 0.01 for k in range(3)]):
            plug[i] = 1
    allow = bytearray(0 if plug[i] else 1 for i in range(g.n))
    openw = g.flood(start, allow)
    openw_open = go.flood(start, allow)
    # room membership (first room in the list wins)
    room_of = [0] * g.n
    for ri, r in enumerate(rooms):
        for i in g.range_cells(r['min'], r['max']):
            if room_of[i] == 0:
                room_of[i] = ri + 1
    interior = [i for i in range(g.n) if reach[i] and not openw[i]]
    orphan = []
    for i in interior:
        if not room_of[i] and not plug[i]:
            p = g.pos(i)
            if min(box_dist(p, r['min'], r['max']) for r in rooms) > 1.0:
                orphan.append(i)
    check(not orphan, 'no interior water without a room name',
          '%d cells, e.g. %s' % (len(orphan), ', '.join(fmt(g.pos(i)) for i in orphan[:4])) if orphan else
          '%d interior cells, %d rooms, %d open water cells' % (len(interior), len(rooms), sum(openw)))

    # ---------------------------------------------------------------- 1 and 2: reachability
    say()
    say('1. Reachable from open water (door closed unless noted)')
    sealed_rooms = []
    for ri, r in enumerate(rooms):
        cells = [i for i in g.range_cells(r['min'], r['max']) if room_of[i] == ri + 1]
        nc = sum(1 for i in cells if reach[i] and not openw[i])
        no = sum(1 for i in cells if reach_open[i] and not openw_open[i])
        if nc == 0 and no > 0:
            sealed_rooms.append(r['name'])
        check(no > 0, 'room %s' % r['name'], '%d interior cells%s' % (no, ' (only with the door open)' if nc == 0 and no
                                                               else '' if no else ' (unreachable, or it leaks to open '
                                                               'water through an opening that is not listed)'))

    def pocket_cells(a, rmask):
        mn = [a['min'][0], a['min'][1] - 1.0, a['min'][2]]
        mx = [a['max'][0], a['max'][1], a['max'][2]]
        return [i for i in g.range_cells(mn, mx) if rmask[i]]

    air_ok_closed = {}
    for a in data['air']:
        sx, sy_, sz_ = (a['max'][i] - a['min'][i] for i in range(3))
        c = pocket_cells(a, reach)
        co = pocket_cells(a, reach_open)
        air_ok_closed[a['name']] = bool(c)
        # nothing in the way: no solid may intrude into the pocket box itself
        clash = [b for b in solids if all(b['min'][i] < a['max'][i] - 1e-6 and b['max'][i] > a['min'][i] + 1e-6
                                          for i in range(3))]
        size_ok = sx >= 3.5 - 1e-6 and sz_ >= 3.5 - 1e-6 and sy_ >= 1.0 - 1e-6
        check(bool(co) and size_ok and not clash, 'air pocket %s' % a['name'],
              '%.1f x %.1f plan, %.1f high, %d surfacing cells%s%s%s' % (
                  sx, sz_, sy_, len(co), '' if c else ' (only with the door open)',
                  '' if size_ok else ' TOO SMALL', '' if not clash else ' BLOCKED by %s' % clash[0].get('name', '?')))

    def near_reach(p, rmask, grid, rad):
        ix, iy, iz = grid.cell(p)
        k = int(math.ceil(rad / STEP)) + 1
        best = 1e9
        for a in range(max(0, ix - k), min(grid.nx, ix + k + 1)):
            for b in range(max(0, iy - k), min(grid.ny, iy + k + 1)):
                for c in range(max(0, iz - k), min(grid.nz, iz + k + 1)):
                    i = grid.idx(a, b, c)
                    if rmask[i]:
                        d = math.dist(p, grid.pos(i))
                        if d < best:
                            best = d
        return best

    plain = [(b['min'], b['max']) for b in solids]
    sealed_treasure = []
    for t in data['treasure']:
        inbox = any(inside(t['pos'], mn, mx, -1e-6) for mn, mx in plain)
        dc = near_reach(t['pos'], reach, g, 1.8)
        do = near_reach(t['pos'], reach_open, go, 1.8)
        if dc > 1.8 and do <= 1.8:
            sealed_treasure.append(t['name'])
        check(do <= 1.8 and not inbox, 'treasure %s' % t['name'], '%s in %s, sphere centre %.2f away%s%s' % (
            fmt(t['pos']), t['room'], do, ' (only with the door open)' if dc > 1.8 else '',
            ' INSIDE A SOLID' if inbox else ''))

    nav = data.get('nav', {'nodes': [], 'links': []})
    nodes = nav['nodes']
    bad_nodes, behind = [], 0
    for nd in nodes:
        cl = clearance(nd['pos'], plain)
        do = near_reach(nd['pos'], reach_open, go, 0.75)
        dc = near_reach(nd['pos'], reach, g, 0.75)
        if cl < R - 1e-4 or do > 0.75:
            bad_nodes.append(nd)
        elif dc > 0.75:
            behind += 1
    check(not bad_nodes, 'nav nodes', '%d nodes, %d only with the door open%s' % (
        len(nodes), behind, '' if not bad_nodes else ', BAD: ' + ', '.join(
            '%d %s' % (n['id'], fmt(n['pos'])) for n in bad_nodes[:6])))

    say()
    say('2. The sealed room')
    doors = data.get('doors', [])
    check(len(doors) == 1 and doors[0]['name'] == 'door_sealed', 'one door named door_sealed')
    check(sealed_rooms == ['captains_cabin'], 'only the captain\'s cabin is behind the door',
          'rooms that open with the door: %s' % (', '.join(sealed_rooms) or 'none'))
    sealed_idx = [ri for ri, r in enumerate(rooms) if r['name'] in sealed_rooms]
    leak = sum(1 for i in range(g.n) if reach[i] and not openw[i] and room_of[i] and (room_of[i] - 1) in sealed_idx)
    check(leak == 0, 'no sphere centre gets in while the door is closed', '%d cells' % leak)
    say('  behind the door: treasure %s, air pocket %s' % (
        ', '.join(sealed_treasure) or 'none', ', '.join(k for k, v in air_ok_closed.items() if not v) or 'none'))

    # ---------------------------------------------------------------- 3: swim distances
    say()
    say('3. Longest swims (26-connected grid paths, so slightly longer than the true swim)')

    def worst_by_room(dist, cells):
        per = {}
        worst = (-1.0, None)
        for i in cells:
            d = dist.get(i, 1e9)
            rn = rooms[room_of[i] - 1]['name'] if room_of[i] else 'unnamed'
            if d > per.get(rn, (-1, None))[0]:
                per[rn] = (d, i)
            if d > worst[0]:
                worst = (d, i)
        return worst, per

    def room_name(i):
        return rooms[room_of[i] - 1]['name'] if room_of[i] else 'unnamed'

    def run(grid, rmask, ow, label, air_names):
        inter = [i for i in range(grid.n) if rmask[i] and not ow[i]]
        passable = bytearray(grid.n)
        for i in inter:
            passable[i] = 1
        src = set()
        offs = [o for o, c, m in grid.neighbours26()]
        for i in inter:
            for o in offs:
                j = i + o
                if ow[j]:
                    src.add(j)
        for j in src:
            passable[j] = 1
        dexit = grid.dijkstra(src, passable)
        (wd, wi), per_exit = worst_by_room(dexit, inter)
        check(wd <= LIM_EXIT, 'open water within %.0f (%s)' % (LIM_EXIT, label),
              'worst %.1f at %s in %s' % (wd, fmt(grid.pos(wi)), room_name(wi)))
        asrc = []
        for a in data['air']:
            if a['name'] in air_names:
                asrc += pocket_cells(a, rmask)
        dair = grid.dijkstra(set(asrc), rmask, cutoff=60.0)
        (wd2, wi2), per_air = worst_by_room(dair, inter)
        check(wd2 <= LIM_AIR, 'air within %.0f (%s)' % (LIM_AIR, label),
              'worst %.1f at %s in %s' % (wd2, fmt(grid.pos(wi2)), room_name(wi2)))
        return per_exit, per_air

    closed_air = [a['name'] for a in data['air'] if air_ok_closed[a['name']]]
    pe, pa = run(g, reach, openw, 'door closed', closed_air)
    peo, pao = run(go, reach_open, openw_open, 'door open, all pockets', [a['name'] for a in data['air']])
    say('  per room, worst cell: to open water / to air')
    for r in rooms:
        nm = r['name']
        e, ei = pe.get(nm, peo.get(nm, (float('nan'), None)))
        a, ai = pa.get(nm, pao.get(nm, (float('nan'), None)))
        say('    %-20s %5.1f at %-20s %5.1f at %-20s%s' % (nm, e, fmt(g.pos(ei)) if ei is not None else '-', a,
                                                        fmt(g.pos(ai)) if ai is not None else '-',
                                                        '   (door open)' if nm in sealed_rooms else ''))

    # ---------------------------------------------------------------- 4: nav graph
    say()
    say('4. Nav graph')
    links = nav['links']
    gated = [tuple(x['link']) for x in nav.get('gated', [])]
    worst = (1e9, None)
    blocked = []
    for a, b in links:
        c = segment_clearance(nodes[a]['pos'], nodes[b]['pos'], plain + [(d['closed']['min'], d['closed']['max'])
                                                                        for d in doors])
        if c < worst[0]:
            worst = (c, (a, b))
        if c < R - 1e-4:
            blocked.append((a, b, c))
    check(not blocked, 'every link is a clear straight swim (door closed)',
          '%d links, tightest clearance %.3f%s' % (len(links), worst[0], '' if not blocked else ', BLOCKED: ' + ', '.join(
              '%d-%d (%.2f)' % x for x in blocked[:6])))
    gblocked = [(a, b) for a, b in gated if segment_clearance(nodes[a]['pos'], nodes[b]['pos'], plain) < R - 1e-4]
    check(not gblocked, 'gated links are clear once the door is open', '%d gated links' % len(gated))
    ids_ok = all(n['id'] == i for i, n in enumerate(nodes))
    check(ids_ok, 'node ids are their index')

    def components(edge_list):
        par = list(range(len(nodes)))

        def find(x):
            while par[x] != x:
                par[x] = par[par[x]]
                x = par[x]
            return x
        for a, b in edge_list:
            par[find(a)] = find(b)
        groups = {}
        for i in range(len(nodes)):
            groups.setdefault(find(i), []).append(i)
        return sorted(groups.values(), key=len, reverse=True)

    comp_all = components(list(links) + gated)
    check(len(comp_all) == 1, 'graph is connected with the door open', '%d parts%s' % (
        len(comp_all), '' if len(comp_all) == 1 else ', stray nodes: ' + ', '.join(
            '%d %s %s' % (i, nodes[i]['room'], fmt(nodes[i]['pos'])) for c in comp_all[1:] for i in c[:3])))
    comp_closed = components(links)
    stray = [i for c in comp_closed[1:] for i in c]
    stray_rooms = sorted(set(nodes[i]['room'] for i in stray))
    check(all(r in sealed_rooms for r in stray_rooms), 'with the door closed only the sealed room is cut off',
          '%d nodes cut off in: %s' % (len(stray), ', '.join(stray_rooms) or 'none'))
    rooms_with = set(n['room'] for n in nodes)
    missing = [r['name'] for r in rooms if r['name'] not in rooms_with]
    check(not missing, 'every room has a node', ', '.join(missing))
    air_nodes = [n for n in nodes if n.get('air')]
    miss_air = [a['name'] for a in data['air'] if not any(
        a['min'][0] <= n['pos'][0] <= a['max'][0] and a['min'][2] <= n['pos'][2] <= a['max'][2]
        and a['min'][1] - 1.6 <= n['pos'][1] <= a['max'][1] for n in air_nodes)]
    check(not miss_air, 'every air pocket has an air node under it', ', '.join(miss_air) or '%d air nodes' % len(air_nodes))
    n_exit = sum(1 for n in nodes if n.get('exit'))
    check(n_exit >= len(ext), 'every exterior opening has an exit node', '%d exit nodes' % n_exit)

    # ---------------------------------------------------------------- 5: dead ends
    say()
    say('5. Dead ends too small to turn in (3.2 cube)')
    for grid, rmask, label in ((g, reach, 'door closed'), (go, reach_open, 'door open')):
        # only inside and just around the wreck
        lo = [bmin[0] - 1.0, 0.0, bmin[2] - 1.0]
        hi = [bmax[0] + 1.0, bmax[1] + 1.0, bmax[2] + 1.0]
        region = bytearray(grid.n)
        for i in grid.range_cells(lo, hi):
            region[i] = 1
        turn = bytearray(1 if (rmask[i] and not grid.noturn[i]) else 0 for i in range(grid.n))
        narrow = bytearray(1 if (rmask[i] and grid.noturn[i] and region[i]) else 0 for i in range(grid.n))
        offs = [o for o, c, m in grid.neighbours26()]
        src = set()
        for i in range(grid.n):
            if narrow[i]:
                for o in offs:
                    if turn[i + o]:
                        src.add(i + o)
        passable = bytearray(narrow)
        for j in src:
            passable[j] = 1
        dturn = grid.dijkstra(src, passable)
        deep = [i for i in range(grid.n) if narrow[i] and dturn.get(i, 1e9) > 1.0 + 1e-6]
        unreached = [i for i in deep if i not in dturn]
        deepset = set(deep)
        seen = set()
        dead, through = [], []
        for i0 in deep:
            if i0 in seen:
                continue
            comp = [i0]
            seen.add(i0)
            dq = deque([i0])
            while dq:
                i = dq.popleft()
                for o in offs:
                    j = i + o
                    if j in deepset and j not in seen:
                        seen.add(j)
                        comp.append(j)
                        dq.append(j)
            cset = set(comp)
            depth = max(dturn.get(i, 99.0) for i in comp)
            # walk downhill from the core to the turnable cells at its mouths
            mouth = set()
            dq = deque(comp)
            vis = set(comp)
            while dq:
                i = dq.popleft()
                di = dturn.get(i, 99.0)
                for o in offs:
                    j = i + o
                    if turn[j]:
                        mouth.add(j)
                    elif narrow[j] and j not in vis and dturn.get(j, 99.0) < di - 1e-9:
                        vis.add(j)
                        dq.append(j)
            # one mouth or two? flood from one mouth cell, without the core, for 3 units
            ends = 0
            left = set(mouth)
            while left:
                ends += 1
                e0 = next(iter(left))
                dq = deque([(e0, 0)])
                got = {e0}
                while dq:
                    i, h = dq.popleft()
                    if h >= 6:
                        continue
                    for o in (1, -1, grid.sz, -grid.sz, grid.sz * grid.sy, -grid.sz * grid.sy):
                        j = i + o
                        if rmask[j] and j not in cset and j not in got:
                            got.add(j)
                            dq.append((j, h + 1))
                left -= got
            deepest = max(comp, key=lambda i: dturn.get(i, 99.0))
            rn = rooms[room_of[deepest] - 1]['name'] if room_of[deepest] else 'outside'
            if ends <= 1:
                dead.append((depth, grid.pos(deepest), rn, len(comp)))
            else:
                through.append((depth, grid.pos(deepest), rn, ends))
        traps = [d for d in dead if d[0] > NOSE + 1e-6]
        check(not traps, 'no dead-end pocket deeper than %.1f (%s)' % (NOSE, label),
              '%d narrow dead ends, deepest %.1f; %d narrow through-passages%s' % (
                  len(dead), max([d[0] for d in dead] or [0.0]), len(through),
                  '' if not traps else '; TRAPS: ' + '; '.join('%s in %s depth %.1f' % (fmt(p), rn, d)
                                                              for d, p, rn, n in sorted(traps, reverse=True)[:8])))
        if label == 'door closed':
            say('  narrow dead ends (depth): ' + '; '.join('%s %s %.1f' % (rn, fmt(p), d)
                                                         for d, p, rn, n in sorted(dead, reverse=True)[:12]))
            say('  narrow through-passages (not turnable inside; distance from the middle to turning room):')
            for d, p, rn, ends in sorted(through, reverse=True)[:14]:
                say('    %-18s at %s  %.1f  (%d mouths)' % (rn, fmt(p), d, ends))

    # ---------------------------------------------------------------- 6: nobody ever needs a squeeze
    say()
    say('6. Tight squeezes (under 3.0 across) are short and optional')
    squeezes = [o for o in data['openings'] if min(o['size']) < 3.0 - 1e-6]
    plugs = []
    for o in squeezes:
        ax = max(range(3), key=lambda i: abs(o['normal'][i]))
        w, h = o['size']
        dep = o.get('depth', 0.3) / 2 + 0.05
        half = {0: [dep, h / 2 + 0.2, w / 2 + 0.2], 1: [w / 2 + 0.2, dep, h / 2 + 0.2], 2: [w / 2 + 0.2, h / 2 + 0.2, dep]}[ax]
        plugs.append(([o['pos'][k] - half[k] for k in range(3)], [o['pos'][k] + half[k] for k in range(3)]))
        say('  %-22s %.1f x %.1f, %.1f long' % (o['name'], w, h, o.get('depth', 0.3)))
    check(all(o.get('depth', 0.3) < 4.0 for o in squeezes), 'every squeeze is under 4 units long',
          '%d squeezes' % len(squeezes))
    gs = Grid(dict(data, solids=solids + [{'min': a, 'max': b, 'tag': 'plug'} for a, b in plugs]), door_closed=False)
    reach_s = gs.flood(start)
    cut = []
    for ri, r in enumerate(rooms):
        if any(all(a[k] - 0.3 <= r['min'][k] and r['max'][k] <= b[k] + 0.3 for k in range(3)) for a, b in plugs):
            continue        # the squeeze itself (the shaft tunnel is a room)
        cells = [i for i in g.range_cells(r['min'], r['max']) if room_of[i] == ri + 1 and reach_open[i] and not openw_open[i]]
        lost = [i for i in cells if not reach_s[i] and gs.blocked[i] == 0]
        if cells and (not any(reach_s[i] for i in cells) or len(lost) > 0):
            cut.append('%s (%d cells)' % (r['name'], len(lost) or len(cells)))
    check(not cut, 'with every squeeze blocked, every room is still reachable by wide routes',
          ', '.join(cut) or 'all %d rooms' % len(rooms))

    say()
    say('RESULT: %s  (%d checks failed, %.0f s)' % ('PASS' if not fails else 'FAIL', len(fails), time.time() - t0))
    if fails:
        for f in fails:
            say('  failed: ' + f)
    print('\n'.join(out))
    return 0 if not fails else 1


if __name__ == '__main__':
    sys.exit(main())
