"""Sea life for Hatchling: reef and schooling fish, larger fish and rays, sharks, marine mammals.

Run:  blender -b --python tools/blender/sealife.py            (everything: all groups, check renders, export)
      blender -b --python tools/blender/sealife.py -- [options]
  --groups A,B,C,D,E     which groups to build (default all)
  --render side,below,top,weights   check renders into tools/blender/out/sealife/
  --export             write public/assets/models/<group>.glb (meshopt + WebP, float positions, vertex colours kept)
  --render portrait --views quarter,front,low,side,whole,behind   close looks, one picture each
  --only name,name     only these species (check renders; do not combine with --export)
  --tex 1024           atlas size for quick look renders (shipping size is 2048)
  --res 1500x1000 --samples 40 --cols 4 --tag r1
Groups: A fish_small, B fish_large, C sharks, D mammals, E fish_reef. Species live in sealife_lib/species_*.py.
Static meshes, no bones: the game bends them in the vertex shader using COLOR_0
(R body wave, G fin flutter, B eye / photophore mask). See tools/notes/sealife.md.
"""
import bpy, sys, os, time, subprocess, importlib

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, HERE)
from sealife_lib import core, paint, parts, scene  # noqa: E402

_orig_setup_render = scene.setup_render


def _safe_setup_render(res, samples):
    _orig_setup_render(res, samples)
    if not getattr(bpy.app.build_options, 'openimagedenoise', False):
        bpy.context.scene.cycles.use_denoising = False


scene.setup_render = _safe_setup_render

GROUPS = {
    'A': dict(file='fish_small', module='species_small', cols=4),
    'B': dict(file='fish_large', module='species_large', cols=3),
    'C': dict(file='sharks', module='species_sharks', cols=2),
    'D': dict(file='mammals', module='species_mammals', cols=1),
    'E': dict(file='fish_reef', module='species_reef', cols=3),
}


def parse():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    o = dict(groups='A,B,C,D,E', render='', export=False, only='', tex=2048, res='1500x1000', samples=40, cols=0, tag='', views='quarter,front,low,whole')
    if not argv:                       # plain run rebuilds every deliverable
        o.update(render='side,below,weights', export=True)
    i = 0
    while i < len(argv):
        k = argv[i].lstrip('-')
        if k == 'export':
            o['export'] = True
            i += 1
        else:
            o[k] = argv[i + 1]
            i += 2
    return o


def build_group(key, o):
    g = GROUPS[key]
    mod = importlib.import_module('sealife_lib.' + g['module'])
    S = int(o['tex'])
    k = S / 2048.0
    only = [s for s in o['only'].split(',') if s]
    atlas = paint.Atlas(S)
    animals = []
    t0 = time.time()
    for fn, cell in zip(mod.SPECIES, mod.CELLS):
        an = fn(S, tuple(int(round(v * k)) for v in cell))
        if only and an.name not in only:
            continue
        an.build()
        atlas.paint_animal(an)
        animals.append(an)
    src = os.path.join(ROOT, 'assets_src', 'sealife')
    ib = scene.save_image(g['file'] + '_base', atlas.base, os.path.join(src, g['file'] + '_base.png'), 'sRGB')
    inr = scene.save_image(g['file'] + '_normal', atlas.nrm, os.path.join(src, g['file'] + '_normal.png'), 'Non-Color')
    io = scene.save_image(g['file'] + '_orm', atlas.orm, os.path.join(src, g['file'] + '_orm.png'), 'Non-Color')
    mat = scene.make_material(g['file'], ib, inr, io)
    objs, far = [], []
    for an in animals:
        ob, tris = scene.make_object(an, mat)
        lo, hi = mod.BUDGET.get(an.name, mod.BUDGET['default'])
        flag = '' if lo <= tris <= hi else '   <-- outside budget %d..%d' % (lo, hi)
        d = ob.dimensions
        scene.log('%-28s %5d tris  %.3f x %.3f x %.3f m (w, len, h)%s' % (an.name, tris, d.x, d.y, d.z, flag))
        ob.hide_render = True
        objs.append(ob)
    # the cheap shape of every schooling fish, for all but the few right at the lens
    if getattr(mod, 'HAS_FAR', False) and not only:
        core.FAR = True
        for fn, cell in zip(mod.SPECIES, mod.CELLS):
            an = fn(S, tuple(int(round(v * k)) for v in cell))
            an.name += '_far'
            an.build()
            ob, tris = scene.make_object(an, mat)
            scene.log('%-32s %5d tris' % (an.name, tris))
            ob.hide_render = True
            far.append(ob)
        core.FAR = False
    scene.log('group %s built in %.1fs' % (key, time.time() - t0))
    return g, mod, objs, far


def compress(src, dst, S):
    cmd = ['npx', '--yes', '-p', '@gltf-transform/cli@4.5.1', 'node', os.path.join(HERE, 'sealife_lib', 'compress.cjs'), src, dst, str(S)]
    scene.log(' '.join(cmd))
    r = subprocess.run(cmd, capture_output=True, text=True)
    scene.log(r.stdout.strip()[-1500:])
    if r.returncode != 0:
        scene.log('COMPRESS FAILED', r.stderr[-2000:])


def main():
    o = parse()
    scene.reset()
    res = tuple(int(v) for v in o['res'].split('x'))
    views = [v for v in o['render'].split(',') if v]
    out = os.path.join(ROOT, 'tools', 'blender', 'out', 'sealife')
    os.makedirs(out, exist_ok=True)
    wmat = None
    for key in o['groups'].split(','):
        g, mod, objs, far = build_group(key, o)
        cols = int(o['cols']) or g['cols']
        tag = ('_' + o['tag']) if o['tag'] else ''
        topv = getattr(mod, 'TOP_VIEW', ())
        for v in views:
            path = os.path.join(out, '%s_%s%s.png' % (g['file'], v, tag))
            if v == 'portrait':
                scene.portraits(objs, out, tag, samples=int(o['samples']), views=[q for q in o['views'].split(',')])
            elif v == 'weights':
                wmat = wmat or scene.weights_material()
                scene.lineup(objs, path, 'side', cols, res, 4, top_view=topv, mat_override=wmat, flat_bg=(0.02, 0.02, 0.02))
            else:
                scene.lineup(objs, path, v, cols, res, int(o['samples']), top_view=topv)
        if o['export'] and not o['only']:
            raw = os.path.join(ROOT, 'assets_src', 'sealife', g['file'] + '_raw.glb')
            scene.export_glb(objs + far, raw)
            compress(raw, os.path.join(ROOT, 'public', 'assets', 'models', g['file'] + '.glb'), 2048)
        for ob in objs + far:
            ob.hide_viewport = True


if __name__ == '__main__':
    main()
