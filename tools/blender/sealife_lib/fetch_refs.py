"""Fetch a few reference photos per species from Wikimedia Commons into assets_src/refs/sealife/
(for the artist's eyes only, never shipped) and build contact sheets.
Run with the system python:  python3 -I tools/blender/sealife_lib/fetch_refs.py
"""
import json, os, sys, time, urllib.parse, urllib.request, urllib.error

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
OUT = os.path.join(ROOT, 'assets_src', 'refs', 'sealife')
UA = 'sealife-ref-fetch/1.0 (generic asset pipeline script)'

SPECIES = {
    'fish_sergeant_major': 'Abudefduf saxatilis',
    'fish_yellowtail_snapper': 'Ocyurus chrysurus',
    'fish_french_grunt': 'Haemulon flavolineatum',
    'fish_blue_tang': 'Acanthurus coeruleus',
    'fish_stoplight_parrotfish': 'Sparisoma viride',
    'fish_queen_angelfish': 'Holacanthus ciliaris',
    'fish_spadefish': 'Chaetodipterus faber',
    'fish_lookdown': 'Selene vomer',
    'fish_pinfish': 'Lagodon rhomboides',
    'fish_scaled_sardine': 'Harengula jaguana',
    'fish_lanternfish': 'Myctophidae lanternfish',
    'fish_barracuda': 'Sphyraena barracuda',
    'fish_tarpon': 'Megalops atlanticus',
    'fish_snook': 'Centropomus undecimalis',
    'fish_goliath_grouper': 'Epinephelus itajara',
    'fish_mahi': 'Coryphaena hippurus',
    'ray_southern_stingray': 'Hypanus americanus stingray',
    'ray_cownose': 'Rhinoptera bonasus',
    'ray_manta': 'Mobula birostris manta',
    'eel_green_moray': 'Gymnothorax funebris',
    'shark_blacktip': 'Carcharhinus limbatus',
    'shark_bull': 'Carcharhinus leucas',
    'shark_tiger': 'Galeocerdo cuvier',
    'shark_nurse': 'Ginglymostoma cirratum',
    'shark_sixgill': 'Hexanchus griseus',
    'shark_whale': 'Rhincodon typus',
    'dolphin_bottlenose': 'Tursiops truncatus',
    'manatee': 'Trichechus manatus',
    'whale_rices': "Balaenoptera edeni Bryde's whale",
    'fish_hogfish': 'Lachnolaimus maximus',
    'fish_blue_angelfish': 'Holacanthus bermudensis',
    'fish_rock_beauty': 'Holacanthus tricolor',
    'fish_queen_triggerfish': 'Balistes vetula',
    'fish_porkfish': 'Anisotremus virginicus',
    'fish_spotfin_butterflyfish': 'Chaetodon ocellatus',
    'fish_scrawled_cowfish': 'Acanthostracion quadricornis',
    'ray_spotted_eagle': 'Aetobatus narinari',
}


CATS = {'fish_lanternfish': 'Myctophidae', 'ray_southern_stingray': 'Hypanus americanus', 'ray_manta': 'Mobula birostris',
        'whale_rices': 'Balaenoptera edeni', 'fish_scaled_sardine': 'Harengula jaguana'}


def get(url, tries=5):
    for k in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=40) as r:
                data = r.read()
            time.sleep(1.5)
            return data
        except urllib.error.HTTPError as e:
            if e.code == 429 and k < tries - 1:
                time.sleep(25 * (k + 1))
                continue
            raise


def fetch(name, term, n=3):
    if len([f for f in os.listdir(OUT) if f.startswith(name + '_')]) >= n:
        print(name, 'cached'); return
    cat = CATS.get(name, ' '.join(term.split()[:2]))
    q = urllib.parse.urlencode({
        'action': 'query', 'format': 'json', 'generator': 'categorymembers', 'gcmtitle': 'Category:' + cat,
        'gcmtype': 'file', 'gcmlimit': 30, 'prop': 'imageinfo', 'iiprop': 'url|size', 'iiurlwidth': 640})
    try:
        data = json.loads(get('https://commons.wikimedia.org/w/api.php?' + q))
    except Exception as e:
        print('query failed', name, e); return
    pages = sorted(data.get('query', {}).get('pages', {}).values(), key=lambda p: p.get('title', ''))
    pages = [p for p in pages if (p.get('imageinfo') or [{}])[0].get('width', 0) >= (p.get('imageinfo') or [{}])[0].get('height', 1) * 1.2] or pages
    got = 0
    for p in pages:
        if got >= n:
            break
        ii = (p.get('imageinfo') or [{}])[0]
        url = ii.get('thumburl')
        if not url or ii.get('width', 0) < 500:
            continue
        ext = os.path.splitext(urllib.parse.urlparse(url).path)[1].lower()
        if ext not in ('.jpg', '.jpeg', '.png'):
            continue
        dst = os.path.join(OUT, f'{name}_{got}{ext}')
        if not os.path.exists(dst):
            try:
                open(dst, 'wb').write(get(url))
            except Exception as e:
                print('  download failed', url, e); continue
        got += 1
    print(name, got)


def sheets():
    import site
    sys.path.append(site.getusersitepackages())
    from PIL import Image
    files = sorted(f for f in os.listdir(OUT) if f.lower().endswith(('.jpg', '.jpeg', '.png')) and not f.startswith('sheet'))
    names = list(SPECIES)
    per = 4  # species per sheet
    for si in range(0, len(names), per):
        chunk = names[si:si + per]
        W, H = 300, 200
        sheet = Image.new('RGB', (W * 3, H * len(chunk)), (20, 30, 40))
        for r, nm in enumerate(chunk):
            fs = [f for f in files if f.startswith(nm + '_')][:3]
            for c, f in enumerate(fs):
                try:
                    im = Image.open(os.path.join(OUT, f)).convert('RGB')
                except Exception:
                    continue
                im.thumbnail((W, H))
                sheet.paste(im, (c * W + (W - im.width) // 2, r * H + (H - im.height) // 2))
        sheet.save(os.path.join(OUT, f'sheet_{si // per:02d}.jpg'), quality=82)
    print('sheets done')


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    if 'sheets' not in sys.argv:
        for k, v in SPECIES.items():
            fetch(k, v)
    sheets()
