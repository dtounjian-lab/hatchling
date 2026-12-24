#!/usr/bin/env python3
"""Draw tools/notes/wreck-map.png from public/assets/models/wreck.json: a side cutaway and four deck plans
with room names, air pockets, openings, squeezes and treasure spots. Plain Python with Pillow.

    python3 tools/blender/wreck_map.py
"""
import json
import os

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
SRC = os.path.join(ROOT, 'public', 'assets', 'models', 'wreck.json')
OUT = os.path.join(ROOT, 'tools', 'notes', 'wreck-map.png')
S = 15                      # pixels per unit
Z0, Z1 = -36.0, 41.0        # horizontal extent of every panel (ship local z, bow to the right)
BG = (14, 30, 44)
WATER = (22, 52, 70)
COL = {'hull': (96, 62, 44), 'deck': (120, 84, 58), 'bulkhead': (140, 100, 66), 'machinery': (70, 84, 96),
       'cargo': (150, 120, 70), 'debris': (96, 96, 84)}
FLOOR = (42, 74, 88)
AIR = (120, 230, 255)
EXT = (255, 214, 90)
INT = (235, 235, 235)
SQUEEZE = (255, 110, 90)
GOLD = (255, 190, 40)


def font(size, bold=False):
    for path in ('/System/Library/Fonts/Supplemental/Arial Bold.ttf' if bold else '/System/Library/Fonts/Supplemental/Arial.ttf',
                 '/System/Library/Fonts/Helvetica.ttc', '/Library/Fonts/Arial.ttf'):
        try:
            return ImageFont.truetype(path, size)
        except Exception:
            pass
    return ImageFont.load_default()


def main():
    d = json.load(open(SRC))
    solids = d['solids']
    plans = [('Lower level: holds, stokehold, boilers, engine room, shaft tunnel (slice at y = 2.2)', 2.2, -1.6),
             ("'Tween deck: crew quarters, gallery, chain locker, steering flat (slice at y = 7.0)", 7.0, 4.6),
             ('Main deck: bridge island, engine casing, deckhouse, forecastle (slice at y = 11.3)', 11.3, 9.1),
             ('Bridge deck: wheelhouse, forecastle deck (slice at y = 16.0)', 16.0, 13.6)]
    W = int((Z1 - Z0) * S) + 60
    side_h = int(22.5 * S)
    plan_h = int(24 * S)
    Himg = 70 + side_h + 40 + len(plans) * (plan_h + 40) + 90
    img = Image.new('RGB', (W, Himg), BG)
    dr = ImageDraw.Draw(img)
    f_t, f_s, f_l, f_x = font(22, True), font(15, True), font(12), font(11)
    dr.text((30, 16), 'Hatchling wreck: layout map (ship local space, +Z bow to the right, units = game meters)', font=f_t, fill=(240, 240, 240))

    def zx(z):
        return 30 + (z - Z0) * S

    # ---------------------------------------------------------------- side cutaway
    top = 60
    def sy(y):
        return top + side_h - 20 - (y + 2.0) * S
    dr.rectangle([zx(Z0), top, zx(Z1), top + side_h], fill=WATER)
    dr.rectangle([zx(Z0), sy(0), zx(Z1), top + side_h], fill=(110, 100, 78))
    dr.text((zx(Z0) + 2, top - 19), 'Side cutaway on each half\'s centre line (stern half x = 0, bow half x = -2). Rooms off the centre line are dashed.', font=f_s, fill=(230, 230, 230))
    for b in solids:
        cx = -2.0 if b['min'][2] >= 2.0 and b['max'][2] <= 34 else 0.0
        if b['min'][0] < cx + 0.01 and b['max'][0] > cx - 0.01:
            dr.rectangle([zx(b['min'][2]), sy(b['max'][1]), zx(b['max'][2]), sy(max(b['min'][1], -2.0))], fill=COL[b['tag']])
    for a in d['air']:
        dr.rectangle([zx(a['min'][2]), sy(a['max'][1]), zx(a['max'][2]), sy(a['min'][1])], fill=AIR)
        dr.text((zx(a['min'][2]) + 2, sy(a['max'][1]) - 13), 'AIR ' + a['name'], font=f_x, fill=AIR)
    for dd in d['doors']:
        c = dd['closed']
        dr.rectangle([zx(c['min'][2]), sy(c['max'][1]), zx(c['max'][2]), sy(c['min'][1])], outline=SQUEEZE, width=3)
        dr.text((zx(c['min'][2]) - 4, sy(c['max'][1]) + 3), 'door_sealed', font=f_x, fill=SQUEEZE)
    for r in d['rooms']:
        cx = -2.0 if r['min'][2] >= 2.0 else 0.0
        on = r['min'][0] <= cx <= r['max'][0]
        box = [zx(r['min'][2]), sy(r['max'][1]), zx(r['max'][2]), sy(r['min'][1])]
        if not on:
            for k in range(int(box[0]), int(box[2]), 8):
                dr.line([k, box[1], k + 4, box[1]], fill=(200, 200, 200))
                dr.line([k, box[3], k + 4, box[3]], fill=(200, 200, 200))
        label = r['name'].replace('_', ' ')
        tw = dr.textlength(label, font=f_l)
        cxp, cyp = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2
        if tw > box[2] - box[0] - 4:
            label = label.replace(' ', '\n')
            dr.multiline_text((cxp, cyp), label, font=f_x, fill=(255, 255, 255), anchor='mm', align='center', spacing=1)
        else:
            dr.text((cxp, cyp), label, font=f_l, fill=(255, 255, 255), anchor='mm')
    for o in d['openings']:
        col = EXT if o['exterior'] else INT
        z, y = o['pos'][2], o['pos'][1]
        n = o['normal']
        if abs(n[1]) > 0.5:
            w = o['size'][1] / 2
            dr.line([zx(z - w), sy(y), zx(z + w), sy(y)], fill=col, width=3)
        elif abs(n[2]) > 0.5:
            h = o['size'][1] / 2
            dr.line([zx(z), sy(y - h), zx(z), sy(y + h)], fill=col, width=3)
    for t in d['treasure']:
        x, y = zx(t['pos'][2]), sy(t['pos'][1])
        dr.regular_polygon((x, y - 5, 5), 4, rotation=45, fill=GOLD)
    dr.line([zx(Z0), sy(0), zx(Z1), sy(0)], fill=(200, 190, 150), width=1)
    dr.text((zx(Z1) - 70, sy(0) + 3), 'seabed y = 0', font=f_x, fill=(30, 30, 20))

    # ---------------------------------------------------------------- deck plans
    for k, (title, yv, yfloor) in enumerate(plans):
        py = 60 + side_h + 40 + k * (plan_h + 40)
        def px(x):
            return py + plan_h / 2 - x * S          # port (+X) up
        dr.rectangle([zx(Z0), py, zx(Z1), py + plan_h], fill=WATER)
        dr.text((zx(Z0) + 2, py - 19), title + '.  Port (+X) is up.', font=f_s, fill=(230, 230, 230))
        for b in solids:      # the floor under this level (the bow half sits half a unit lower)
            if b['max'][1] > yfloor - 0.6 and b['min'][1] < yv - 1.0 and b['max'][1] < yv - 0.8:
                dr.rectangle([zx(b['min'][2]), px(b['max'][0]), zx(b['max'][2]), px(b['min'][0])], fill=FLOOR)
        for b in solids:      # what the slice cuts
            if b['min'][1] < yv < b['max'][1]:
                dr.rectangle([zx(b['min'][2]), px(b['max'][0]), zx(b['max'][2]), px(b['min'][0])], fill=COL[b['tag']])
        for a in d['air']:
            if a['min'][1] - 3.2 < yv < a['max'][1] + 0.5:
                box = [zx(a['min'][2]), px(a['max'][0]), zx(a['max'][2]), px(a['min'][0])]
                dr.rectangle(box, outline=AIR, width=2)
                for q in range(int(box[0]) + 6, int(box[2]), 9):
                    dr.line([q, box[1], q, box[3]], fill=(60, 140, 170))
                dr.text(((box[0] + box[2]) / 2, box[3] - 8), 'AIR', font=f_x, fill=AIR, anchor='mm')
        for dd in d['doors']:
            c = dd['closed']
            if c['min'][1] < yv < c['max'][1]:
                dr.rectangle([zx(c['min'][2]), px(c['max'][0]) - 2, zx(c['max'][2]), px(c['min'][0]) + 2], fill=SQUEEZE)
        for r in d['rooms']:
            if r['min'][1] < yv < r['max'][1]:
                label = r['name'].replace('_', ' ')
                cxp, cyp = (zx(r['min'][2]) + zx(r['max'][2])) / 2, (px(r['min'][0]) + px(r['max'][0])) / 2
                if dr.textlength(label, font=f_l) > (r['max'][2] - r['min'][2]) * S - 4:
                    dr.multiline_text((cxp, cyp), label.replace(' ', '\n'), font=f_x, fill=(255, 255, 255), anchor='mm', align='center', spacing=1)
                else:
                    dr.text((cxp, cyp), label, font=f_l, fill=(255, 255, 255), anchor='mm')
        for o in d['openings']:
            n, p, sz = o['normal'], o['pos'], o['size']
            col = EXT if o['exterior'] else INT
            squeeze = min(sz) < 3.0
            if squeeze:
                col = SQUEEZE
            if abs(n[1]) > 0.5:
                if abs(p[1] - yfloor) < 1.2 or abs(p[1] - (yfloor + 4.5)) < 1.2:
                    box = [zx(p[2] - sz[1] / 2), px(p[0] + sz[0] / 2), zx(p[2] + sz[1] / 2), px(p[0] - sz[0] / 2)]
                    dr.rectangle(box, outline=col, width=2)
                    dr.line([box[0], box[1], box[2], box[3]], fill=col)
                    up = abs(p[1] - (yfloor + 4.5)) < 1.2
                    dr.text((box[0] + 3, box[1] + 2 if up else box[3] - 13), 'UP' if up else 'DOWN', font=f_x, fill=col)
                continue
            if not (p[1] - sz[1] / 2 - 0.6 < yv < p[1] + sz[1] / 2 + 0.6):
                continue
            if abs(n[0]) > 0.5:
                a, b = (zx(p[2] - sz[0] / 2), px(p[0])), (zx(p[2] + sz[0] / 2), px(p[0]))
            else:
                a, b = (zx(p[2]), px(p[0] - sz[0] / 2)), (zx(p[2]), px(p[0] + sz[0] / 2))
            dr.line([a, b], fill=col, width=4)
            mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
            if o['exterior']:
                ax, ay = mx + n[2] * 14, my - n[0] * 14
                dr.line([mx, my, ax, ay], fill=col, width=2)
                dr.ellipse([ax - 3, ay - 3, ax + 3, ay + 3], fill=col)
            name = o['name'].replace('_', ' ')
            tx, ty = mx + n[2] * 20 + (4 if abs(n[0]) > 0.5 else 0), my - n[0] * 22
            dr.text((tx, ty), name, font=f_x, fill=col, anchor='lm' if abs(n[2]) > 0.5 and n[2] > 0 else ('rm' if abs(n[2]) > 0.5 else 'mm'))
        for t in d['treasure']:
            if yfloor - 0.5 < t['pos'][1] < yfloor + 4.4:
                x, y = zx(t['pos'][2]), px(t['pos'][0])
                dr.regular_polygon((x, y, 5), 4, rotation=45, fill=GOLD)
    # ---------------------------------------------------------------- legend
    ly = Himg - 98
    items = [(COL['hull'], 'hull'), (COL['deck'], 'deck'), (COL['bulkhead'], 'bulkhead or wall'), (COL['machinery'], 'machinery'),
             (COL['cargo'], 'cargo'), (COL['debris'], 'debris or silt'), (FLOOR, 'floor below the slice'), (AIR, 'air pocket'),
             (EXT, 'opening to open water'), (INT, 'interior opening'), (SQUEEZE, 'tight squeeze or sealed door'), (GOLD, 'treasure spot')]
    x = 30
    for k, (col, name) in enumerate(items):
        if k == 7:
            x, ly = 30, ly + 24
        dr.rectangle([x, ly, x + 16, ly + 16], fill=col)
        dr.text((x + 22, ly + 1), name, font=f_l, fill=(235, 235, 235))
        x += 34 + dr.textlength(name, font=f_l) + 16
    dr.text((30, ly + 28), 'UP and DOWN mark hatches and wells to the next level.\n%d collision boxes, %d rooms, %d air pockets, %d openings (%d to open water), %d treasure spots, %d nav nodes. '
            'Solids are exactly the boxes the game collides with.' % (
                len(solids), len(d['rooms']), len(d['air']), len(d['openings']), sum(1 for o in d['openings'] if o['exterior']),
                len(d['treasure']), len(d['nav']['nodes'])), font=f_l, fill=(200, 210, 220))
    img.save(OUT, optimize=True)
    print('[map]', OUT, img.size, '%.0f KB' % (os.path.getsize(OUT) / 1024.0))


if __name__ == '__main__':
    main()
