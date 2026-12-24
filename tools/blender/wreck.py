"""Build the Hatchling shipwreck: collision and gameplay JSON, the GLB, and check renders.

    blender -b --factory-startup --python tools/blender/wreck.py -- [options]

    --no-export        skip the GLB (JSON is always written)
    --no-render        skip the check renders
    --views a,b        render only these views (names in VIEWS below)
    --res 768x512      render size
    --tex              regenerate the procedural textures
    --quality 86       WebP quality of the textures in the GLB
    --texsize 2048     largest texture size in the GLB
    --no-growth        leave the stand-in reef life out of the renders
    --blend            also save assets_src/wreck/wreck.blend

Writes public/assets/models/wreck.json, public/assets/models/wreck.glb, tools/blender/out/wreck/*.png.
The layout itself lives in wreck_lib/layout.py and is checked by tools/blender/wreck_check.py.
"""
import os
import subprocess
import sys
import time

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, HERE)

from wreck_lib import data as wdata  # noqa: E402
from wreck_lib import scene, textures  # noqa: E402

SRC = os.path.join(ROOT, 'assets_src', 'wreck')
OUT = os.path.join(HERE, 'out', 'wreck')
GLB = os.path.join(ROOT, 'public', 'assets', 'models', 'wreck.glb')

# Camera positions are ship local (+X port, +Y up, +Z bow). world=True means the position is given in the
# listed world frame (for level exterior shots); otherwise the camera rides with the 9 degree list.
VIEWS = {
    'ext_port_bow': dict(pos=(27, 2.4, 44), target=(-1, 6.5, 6), lens=17, world=True),
    'ext_stbd_stern': dict(pos=(-27, 2.2, -45), target=(1, 6.5, -8), lens=17, world=True),
    'ext_above': dict(pos=(-17, 33, 18), target=(0, 4, -1), lens=20, world=True),
    'ext_break': dict(pos=(-17, 6, 1.5), target=(0, 6.5, -0.5), lens=20, world=True),
    'ext_break_stern_face': dict(pos=(-6.5, 5.5, 5.5), target=(0.5, 7.0, -5), lens=16, world=True),
    'ext_stern_low': dict(pos=(6, 1.6, -44), target=(0, 5, -31), lens=22, world=True),
    'ext_bow_close': dict(pos=(11, 4.5, 43), target=(-2.5, 7.5, 29), lens=20, world=True),
    'ext_bridge': dict(pos=(-11, 17, 6), target=(0, 14.5, -7), lens=22, world=True),
    'int_wheelhouse': dict(pos=(2.6, 16.3, -7.5), target=(-1.5, 15.9, 0), lens=13),
    'int_hold1_up': dict(pos=(-1.2, 1.2, 19.6), target=(-2.4, 11.5, 15.4), lens=12),
    'int_hold1_gallery': dict(pos=(1.4, 6.3, 21.5), target=(-3.5, 3.5, 14.5), lens=13),
    'int_hold2': dict(pos=(1.2, 1.6, 11.6), target=(-3.0, 5.5, 3.0), lens=13),
    'int_engine': dict(pos=(4.0, 2.0, -21.4), target=(-1.5, 6.5, -16.5), lens=12),
    'int_engine_top': dict(pos=(-2.2, 11.6, -21.6), target=(0.5, 5.0, -16.8), lens=13),
    'int_corridor': dict(pos=(-1.2, 7.2, -8.4), target=(0.6, 6.4, -2.5), lens=12),
    'int_lightwell': dict(pos=(-1.6, 6.9, -13.6), target=(0.0, 6.0, -9.0), lens=12),
    'int_cabin_b': dict(pos=(2.3, 6.6, -9.3), target=(4.6, 6.8, -4.5), lens=13),
    'int_squeeze': dict(pos=(0.0, 2.0, -20.7), target=(0, 2.0, -27), lens=15),
    'int_stokehold': dict(pos=(-3.6, 2.1, -4.0), target=(1.5, 2.8, -11.5), lens=13),
    'int_chart_room': dict(pos=(-4.7, 11.3, -4.3), target=(0.0, 11.0, -6.0), lens=13),
    'int_steering_flat': dict(pos=(-3.0, 6.6, -24.2), target=(1.5, 6.5, -30), lens=13),
    'int_forecastle': dict(pos=(-2.0, 10.8, 27.3), target=(-2.0, 10.8, 20), lens=13),
    'int_chain_locker': dict(pos=(-2.0, 6.0, 20.5), target=(-2.0, 6.0, 26), lens=14),
}


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []

    def opt(name):
        return name in argv

    def val(name, default=None):
        return argv[argv.index(name) + 1] if name in argv else default

    t0 = time.time()
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    ship, data = wdata.make(log=scene.log)
    size = wdata.write(data)
    scene.log('json %s %.0f KB, %d solids' % (wdata.JSON_PATH, size / 1024.0, len(data['solids'])))
    try:
        r = subprocess.run(['python3', os.path.join(HERE, 'wreck_check.py')], capture_output=True, text=True)
        tail = [ln for ln in r.stdout.splitlines() if 'FAIL' in ln or ln.startswith('RESULT')]
        scene.log('validator: ' + ' | '.join(tail))
    except Exception as e:
        scene.log('validator not run:', e)

    tex = textures.ensure(os.path.join(SRC, 'tex'), force=opt('--tex'), log=scene.log)
    G = scene.build_geos(ship)
    objs = scene.build_objects(ship, G)
    scene.bake_colors(objs, G)
    total = sum(len(o.data.polygons) for o in objs.values())
    scene.log('scene built in %.1f s' % (time.time() - t0))

    if not opt('--no-export'):
        scene.assign_materials(objs, tex, preview=False)
        info = scene.export_glb(objs, SRC, GLB, tex_size=int(val('--texsize', '2048')), quality=int(val('--quality', '86')))
        scene.log('glb %.2f MB, %d triangles' % (info['bytes'] / 1e6, info['tris']))

    if not opt('--no-render'):
        scene.assign_materials(objs, tex, preview=True)
        extra = [] if opt('--no-growth') else [scene.proxy_growth(data)]
        scene.setup_stage(objs, extra)
        res = tuple(int(x) for x in val('--res', '768x512').split('x'))
        only = val('--views')
        scene.render_views(VIEWS, OUT, res, only.split(',') if only else None)
    if opt('--blend'):
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SRC, 'wreck.blend'))
    scene.log('done in %.1f s' % (time.time() - t0))


if __name__ == '__main__':
    main()
