#!/usr/bin/env python3
"""Download every CC0 source listed in tools/assets/sources.json into assets_src/ (gitignored).

Run:  python3 tools/assets/fetch_sources.py
Then: python3 tools/assets/pack_textures.py
      blender -b --python tools/blender/assets_bake.py
      python3 tools/assets/build_models.py
"""
import json, os, subprocess, zipfile, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, 'assets_src')
UA = 'asset-fetcher/1.0'


def get(url, dst):
    if os.path.exists(dst) and os.path.getsize(dst) > 100:
        return
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    subprocess.run(['curl', '-sL', '-A', UA, url, '-o', dst], check=True)
    print('got', os.path.relpath(dst, ROOT))


def api(url):
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    return json.load(urllib.request.urlopen(req))


def main():
    s = json.load(open(os.path.join(ROOT, 'tools', 'assets', 'sources.json')))
    for a in s['textures']['ambientcg']:
        for attr in a['files']:
            d = os.path.join(SRC, 'tex', 'acg_' + a['id'], attr)
            if os.path.isdir(d) and os.listdir(d):
                continue
            z = d + '.zip'
            get('https://ambientcg.com/get?file=%s_%s.zip' % (a['id'], attr), z)
            zipfile.ZipFile(z).extractall(d)
            os.remove(z)
    for a in s['textures']['polyhaven']:
        files = api('https://api.polyhaven.com/files/' + a['id'])
        d = os.path.join(SRC, 'tex', 'ph_' + a['id'])
        for m, fmt in (('Diffuse', 'jpg'), ('nor_gl', 'jpg'), ('AO', 'jpg'), ('Rough', 'jpg'), ('Displacement', 'png')):
            if m in files:
                url = files[m][a['res']][fmt]['url']
                get(url, os.path.join(d, os.path.basename(url)))
    for a in s['models']['polyhaven']:
        g = api('https://api.polyhaven.com/files/' + a['id'])['gltf'][a['res']]['gltf']
        d = os.path.join(SRC, 'models', 'ph', a['id'])
        get(g['url'], os.path.join(d, os.path.basename(g['url'])))
        for rel, inc in g.get('include', {}).items():
            get(inc['url'], os.path.join(d, rel))
    for a in s['models']['smithsonian']:
        get(a['url'], os.path.join(ROOT, a['dest']))


if __name__ == '__main__':
    main()
