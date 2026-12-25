# Several pictures in one: python3 tools/shots/sheet.py out.jpg columns width label=file ...   (a row of before pictures, then the same row after, reads best)
import sys
from PIL import Image, ImageDraw, ImageFont
out, cols, W, items = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4:]
w = W // cols
ims = []
for it in items:
    label, f = it.split('=', 1) if '=' in it else ('', it)
    try: im = Image.open(f).convert('RGB')
    except OSError: im = Image.new('RGB', (w, w * 10 // 16), (40, 40, 40))
    im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
    if label:
        d = ImageDraw.Draw(im); font = ImageFont.load_default(size=max(12, w // 32)); d.text((9, 7), label, font=font, fill=(0, 0, 0)); d.text((8, 6), label, font=font, fill=(255, 255, 255))
    ims.append(im)
rows = [ims[i:i + cols] for i in range(0, len(ims), cols)]
H = sum(max(i.height for i in r) for r in rows)
sheet = Image.new('RGB', (w * cols, H)); y = 0
for r in rows:
    for k, im in enumerate(r): sheet.paste(im, (k * w, y))
    y += max(i.height for i in r)
sheet.save(out, quality=88); print(out, sheet.size)
