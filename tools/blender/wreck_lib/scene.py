"""Blender side of the wreck: objects, baked vertex colours, materials, export and check renders."""
import json
import math
import os
import random
import struct
import subprocess
import time

import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

from . import plates, props, textures
from .geo import Geo, fbm, add_blob, add_lathe, add_tube, add_disc, vadd

MESHES = ['wreck_hull', 'wreck_interior', 'wreck_machinery', 'wreck_cargo', 'wreck_debris', 'wreck_brass']
DOOR_GEOS = ['door_sealed', 'door_sealed_brass']
LIST_DEG = 9.0
# glTF material factors: name -> (texture set, base colour factor, metallic, roughness factor)
MATS = {
    'wreck_hull': ('rust', (1.0, 1.0, 1.0), 0.0, 1.0),
    'wreck_interior': ('rust', (0.80, 0.74, 0.70), 0.0, 1.0),
    'wreck_machinery': ('rust', (0.42, 0.40, 0.42), 0.0, 0.9),
    'wreck_cargo': ('wood', (1.0, 1.0, 1.0), 0.0, 1.0),
    'wreck_debris': ('rust', (0.9, 0.86, 0.78), 0.0, 1.0),
    'wreck_brass': (None, (0.22, 0.26, 0.13), 0.55, 0.6),
}
# plating materials use the pinholes in the base colour alpha (alphaMode MASK, cutoff 0.5)
MASKED = ('wreck_hull', 'wreck_interior')


def log(*a):
    print('[wreck]', *a, flush=True)


def to_b(p):
    """Ship local (+X port, +Y up, +Z bow) to Blender (Z up, -Y forward)."""
    return (p[0], -p[2], p[1])


# ------------------------------------------------------------------ geometry
def build_geos(ship):
    G = {n: Geo(n) for n in MESHES + DOOR_GEOS}
    stats = {}
    t0 = time.time()
    for i, p in enumerate(ship.patches):
        surf, fld = plates.mesh_patch(p, G, seed=100 + i * 7, stats=stats, solids=ship.solids)
        plates.frames_for(p, surf, fld, G, stats)
        plates.rims_for(p, surf, fld, G)
    done = props.build_props(ship, G, log)
    log('patches %d, plate faces %d, bars %d, props %s, %.1f s' % (
        len(ship.patches), stats.get('plate_faces', 0), stats.get('bars', 0), done, time.time() - t0))
    for n in MESHES + DOOR_GEOS:
        log('  %-18s %6d verts %6d tris' % (n, len(G[n].v), G[n].tri_count()))
    return G


def make_object(geo, name, origin=(0.0, 0.0, 0.0)):
    me = bpy.data.meshes.new(name)
    me.from_pydata([to_b(v) for v in geo.v], [], geo.f)
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    uvl = me.uv_layers.new(name='UVMap')
    li = [0] * len(me.loops)
    me.loops.foreach_get('vertex_index', li)
    flat = []
    for vi in li:
        u, v = geo.uv[vi]
        flat += [u, v]
    uvl.data.foreach_set('uv', flat)
    me.update()
    ob = bpy.data.objects.new(name, me)
    ob.location = to_b(origin)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def build_objects(ship, G):
    objs = {}
    for n in MESHES:
        objs[n] = make_object(G[n], n)
    hinge = ship.doors[0]['hinge']
    objs['door_sealed'] = make_object(G['door_sealed'], 'door_sealed', hinge)
    wheel = make_object(G['door_sealed_brass'], 'door_sealed_wheel')
    wheel.parent = objs['door_sealed']
    objs['door_sealed_wheel'] = wheel
    return objs


# ------------------------------------------------------------------ baked vertex colours
def _dirs(n):
    """Cosine weighted hemisphere directions about +Z (tangent space)."""
    out = []
    for i in range(n):
        u = (i + 0.5) / n
        phi = i * 2.399963
        r = math.sqrt(u)
        out.append((r * math.cos(phi), r * math.sin(phi), math.sqrt(max(0.0, 1.0 - u))))
    return out


def bake_colors(objs, G, rays=28):
    """R = sky occlusion (how much daylight reaches the point), G = silt, B = encrusting growth."""
    t0 = time.time()
    bpy.context.view_layer.update()
    verts, polys = [], []
    for ob in objs.values():
        base = len(verts)
        mw = ob.matrix_world
        verts += [mw @ v.co for v in ob.data.vertices]
        polys += [[base + i for i in p.vertices] for p in ob.data.polygons]
    bvh = BVHTree.FromPolygons(verts, polys, all_triangles=False, epsilon=0.0)
    dirs = _dirs(rays)
    geo_of = {'door_sealed': 'door_sealed', 'door_sealed_wheel': 'door_sealed_brass'}
    stats = {}
    for name, ob in objs.items():
        me = ob.data
        geo = G[geo_of.get(name, name)]
        mw = ob.matrix_world
        rot = mw.to_3x3()
        cols = []
        ca = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
        sum_r = 0.0
        for k, v in enumerate(me.vertices):
            n = (rot @ v.normal).normalized()
            p = mw @ v.co
            # tangent frame with a per vertex spin so neighbours do not share a pattern
            ref = Vector((0, 0, 1)) if abs(n.z) < 0.9 else Vector((1, 0, 0))
            a = n.cross(ref).normalized()
            b = n.cross(a)
            spin = (k * 0.61803398875) % 1.0 * 6.2831853
            cs, sn = math.cos(spin), math.sin(spin)
            a, b = a * cs + b * sn, b * cs - a * sn
            o = p + n * 0.06
            sky = longv = near = 0.0
            for (dx, dy, dz) in dirs:
                d = a * dx + b * dy + n * dz
                hit = bvh.ray_cast(o, d, 45.0)
                if hit[0] is None:
                    if o.z + d.z * 45.0 > 0.0 or d.z >= 0:
                        longv += 1.0
                        sky += 0.6 + 0.4 * max(0.0, d.z)
                    else:                                       # reaches the sand: pale bounce light
                        longv += 0.5
                        sky += 0.3
                elif hit[3] < 2.2:
                    near += 1.0 - hit[3] / 2.2
            longv /= rays
            sky = min(1.0, (sky / rays) / 0.80)
            near = 1.0 - min(1.0, near / (rays * 0.55))
            # occlusion with a gentle top light bias: open deck 1.0, open hull side about 0.8, deep rooms near 0
            r = sky * (0.72 + 0.28 * near)
            r = max(0.015, min(1.0, r))
            silt_m, grow_m = geo.bias[k]
            up = n.z
            nz1 = fbm(p.x * 0.35 + p.z * 0.2, p.y * 0.35, 3, 3)
            nz2 = fbm(p.x * 0.9 + 4.0, p.y * 0.9 + p.z * 0.7, 9, 3)
            shelter = 1.0 - 0.6 * sky
            silt = max(0.0, min(1.0, (up - 0.35) / 0.5)) * (0.42 + 0.4 * nz1 + 0.2 * nz2) * shelter
            silt += (1.0 - near) * 0.4 * max(0.0, up)
            silt = max(0.0, min(1.0, silt * silt_m * 1.2))
            if p.z < 1.3 and longv > 0.15:
                # sand banked against the foot of the hull and around anything lying on the seabed
                silt = max(silt, min(1.0, (1.0 - p.z / 1.3) ** 1.5 * (0.75 + 0.5 * nz2)))
            expo = 0.7 * sky + 0.3 * longv
            grow = (0.10 + 0.95 * expo) * (0.62 + 0.55 * nz1 + 0.25 * nz2) * (0.75 + 0.25 * max(0.0, up))
            grow = max(0.0, min(1.0, grow * grow_m))
            cols += [r, silt, grow, 1.0]
            sum_r += r
        ca.data.foreach_set('color', cols)
        me.color_attributes.active_color = ca
        me.color_attributes.render_color_index = 0
        stats[name] = sum_r / max(1, len(me.vertices))
    log('vertex colours baked in %.1f s, mean R per mesh: %s' % (
        time.time() - t0, ', '.join('%s %.2f' % (k, v) for k, v in stats.items())))


# ------------------------------------------------------------------ materials
_GLTF_GROUP = 'glTF Material Output'


def _img(nt, path, cs):
    im = None
    for i in bpy.data.images:
        if i.filepath == path:
            im = i
    if im is None:
        im = bpy.data.images.load(path, check_existing=False)
    im.colorspace_settings.name = cs
    node = nt.nodes.new('ShaderNodeTexImage')
    node.image = im
    return node


def make_material(name, tex, preview=False):
    """Export materials are plain glTF. Preview materials also apply the vertex colours the way the game
    is expected to: sky occlusion darkens, G blends to silt, B blends to encrusting growth."""
    key, factor, metal, rough = MATS[name]
    mat = bpy.data.materials.new(name + ('_preview' if preview else ''))
    mat.use_nodes = True
    nt = mat.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    bsdf.inputs['Metallic'].default_value = metal
    bsdf.inputs['Roughness'].default_value = rough if key is None else 0.85
    base = None
    if key is not None:
        c = _img(nt, tex[key + '_col'], 'sRGB')
        base = c.outputs['Color']
        if name in MASKED:
            cut = nt.nodes.new('ShaderNodeMath')
            cut.operation = 'GREATER_THAN'
            cut.inputs[1].default_value = 0.5
            nt.links.new(c.outputs['Alpha'], cut.inputs[0])
            nt.links.new(cut.outputs[0], bsdf.inputs['Alpha'])
            try:
                mat.surface_render_method = 'DITHERED'
            except Exception:
                pass
        o = _img(nt, tex[key + '_orm'], 'Non-Color')
        sep = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(o.outputs['Color'], sep.inputs['Color'])
        nt.links.new(sep.outputs['Green'], bsdf.inputs['Roughness'])
        nt.links.new(sep.outputs['Blue'], bsdf.inputs['Metallic'])
        grp = bpy.data.node_groups.get(_GLTF_GROUP)
        if grp is None:
            grp = bpy.data.node_groups.new(_GLTF_GROUP, 'ShaderNodeTree')
            grp.interface.new_socket(name='Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
            grp.nodes.new('NodeGroupInput')
        gn = nt.nodes.new('ShaderNodeGroup')
        gn.node_tree = grp
        nt.links.new(sep.outputs['Red'], gn.inputs['Occlusion'])
    nm = _img(nt, tex['rust_nor' if key != 'wood' else 'wood_nor'], 'Non-Color')
    nmap = nt.nodes.new('ShaderNodeNormalMap')
    nmap.inputs['Strength'].default_value = 1.0 if key is not None else 0.6
    nt.links.new(nm.outputs['Color'], nmap.inputs['Color'])
    nt.links.new(nmap.outputs['Normal'], bsdf.inputs['Normal'])
    if not preview:
        if base is not None:
            nt.links.new(base, bsdf.inputs['Base Color'])
        else:
            bsdf.inputs['Base Color'].default_value = (*factor, 1.0)
        return mat
    # ---- preview: factor, silt, growth, occlusion
    def mix(a, b, fac, mode='MIX'):
        m = nt.nodes.new('ShaderNodeMix')
        m.data_type = 'RGBA'
        m.blend_type = mode
        for sock, val in ((m.inputs[6], a), (m.inputs[7], b)):
            if isinstance(val, tuple):
                sock.default_value = (*val, 1.0)
            else:
                nt.links.new(val, sock)
        if isinstance(fac, float):
            m.inputs[0].default_value = fac
        else:
            nt.links.new(fac, m.inputs[0])
        return m.outputs[2]
    vc = nt.nodes.new('ShaderNodeVertexColor')
    vc.layer_name = 'Color'
    sepc = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(vc.outputs['Color'], sepc.inputs['Color'])
    col = mix(base, factor, 1.0, 'MULTIPLY') if base is not None else factor
    # growth: mottled olive, ochre and dull purple crust
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 1.3
    noise.inputs['Detail'].default_value = 6.0
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    el = ramp.color_ramp.elements
    el[0].position, el[0].color = 0.3, (0.05, 0.08, 0.03, 1)
    el[1].position, el[1].color = 0.7, (0.22, 0.14, 0.05, 1)
    e = el.new(0.5)
    e.color = (0.12, 0.05, 0.09, 1)
    e = el.new(0.6)
    e.color = (0.17, 0.20, 0.09, 1)
    nt.links.new(noise.outputs['Fac'], ramp.inputs['Fac'])
    n2 = nt.nodes.new('ShaderNodeTexNoise')
    n2.inputs['Scale'].default_value = 4.0
    n2.inputs['Detail'].default_value = 8.0
    gm = nt.nodes.new('ShaderNodeMath')
    gm.operation = 'MULTIPLY_ADD'
    nt.links.new(sepc.outputs['Blue'], gm.inputs[0])
    gm.inputs[1].default_value = 1.5
    gm.inputs[2].default_value = -0.8
    ga = nt.nodes.new('ShaderNodeMath')
    ga.operation = 'ADD'
    ga.use_clamp = True
    nt.links.new(gm.outputs[0], ga.inputs[0])
    nt.links.new(n2.outputs['Fac'], ga.inputs[1])
    gs = nt.nodes.new('ShaderNodeMapRange')
    gs.inputs[1].default_value = 0.45
    gs.inputs[2].default_value = 0.95
    nt.links.new(ga.outputs[0], gs.inputs[0])
    col = mix(col, ramp.outputs['Color'], gs.outputs[0])
    sm = nt.nodes.new('ShaderNodeMapRange')
    sm.inputs[1].default_value = 0.12
    sm.inputs[2].default_value = 0.7
    nt.links.new(sepc.outputs['Green'], sm.inputs[0])
    col = mix(col, (0.30, 0.29, 0.23), sm.outputs[0])
    ao = nt.nodes.new('ShaderNodeMath')
    ao.operation = 'POWER'
    nt.links.new(sepc.outputs['Red'], ao.inputs[0])
    ao.inputs[1].default_value = 0.8
    aoc = nt.nodes.new('ShaderNodeCombineColor')
    for i in range(3):
        nt.links.new(ao.outputs[0], aoc.inputs[i])
    col = mix(col, aoc.outputs[0], 1.0, 'MULTIPLY')
    nt.links.new(col, bsdf.inputs['Base Color'])
    return mat


def assign_materials(objs, tex, preview):
    mats = {n: make_material(n, tex, preview) for n in MATS}
    which = dict((n, n) for n in MESHES)
    which.update({'door_sealed': 'wreck_machinery', 'door_sealed_wheel': 'wreck_brass'})
    for name, ob in objs.items():
        ob.data.materials.clear()
        ob.data.materials.append(mats[which[name]])
    return mats


# ------------------------------------------------------------------ export
def glb_json(path):
    with open(path, 'rb') as f:
        head = f.read(20)
        clen = struct.unpack('<I', head[12:16])[0]
        return json.loads(f.read(clen).decode('utf8'))


def patch_glb(src, dst):
    """Set the material factors (the exporter writes textures only) and tidy names."""
    with open(src, 'rb') as f:
        data = f.read()
    clen = struct.unpack('<I', data[12:16])[0]
    js = json.loads(data[20:20 + clen].decode('utf8'))
    rest = data[20 + clen:]
    for m in js.get('materials', []):
        key = m['name']
        if key in MATS:
            tex, factor, metal, rough = MATS[key]
            pbr = m.setdefault('pbrMetallicRoughness', {})
            pbr['baseColorFactor'] = [factor[0], factor[1], factor[2], 1.0]
            if tex is None:
                pbr['metallicFactor'] = metal
                pbr['roughnessFactor'] = rough
                pbr.pop('baseColorTexture', None)
            m['doubleSided'] = False
            if key in MASKED:
                m['alphaMode'] = 'MASK'
                m['alphaCutoff'] = 0.5
            else:
                m.pop('alphaMode', None)
                m.pop('alphaCutoff', None)
    js['asset']['generator'] = 'Hatchling wreck.py (Blender glTF exporter)'
    js['asset']['extras'] = {'vertexColor': 'R sky occlusion, G silt, B encrusting growth (linear)'}
    out = json.dumps(js, separators=(',', ':')).encode('utf8')
    out += b' ' * ((4 - len(out) % 4) % 4)
    total = 12 + 8 + len(out) + len(rest)
    with open(dst, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, total))
        f.write(struct.pack('<II', len(out), 0x4E4F534A))
        f.write(out)
        f.write(rest)


def run(cmd, cwd=None):
    r = subprocess.run(cmd, capture_output=True, text=True, cwd=cwd)
    if r.returncode != 0:
        log(r.stdout[-1500:])
        log(r.stderr[-1500:])
        raise RuntimeError('command failed: ' + ' '.join(cmd))
    return r.stdout


def export_glb(objs, src_dir, out_path, tex_size=2048, quality=82):
    os.makedirs(src_dir, exist_ok=True)
    for o in bpy.context.scene.objects:
        o.select_set(False)
    for o in objs.values():
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs['wreck_hull']
    raw0 = os.path.join(src_dir, 'wreck_raw0.glb')
    raw = os.path.join(src_dir, 'wreck_raw.glb')
    kw = dict(filepath=raw0, export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
              export_animations=False, export_skins=False, export_morph=False, export_tangents=False,
              export_cameras=False, export_lights=False, export_extras=False, export_image_format='AUTO',
              export_texcoords=True, export_normals=True, export_materials='EXPORT',
              export_vertex_color='ACTIVE', export_all_vertex_colors=False,
              export_active_vertex_color_when_no_material=True, export_shared_accessors=False)
    known = {p.identifier for p in bpy.ops.export_scene.gltf.get_rna_type().properties}
    bpy.ops.export_scene.gltf(**{k: v for k, v in kw.items() if k in known})
    patch_glb(raw0, raw)
    os.remove(raw0)
    gt = ['npx', '--yes', '@gltf-transform/cli']
    t1 = os.path.join(src_dir, 'wreck_t1.glb')
    t2 = os.path.join(src_dir, 'wreck_t2.glb')
    run(gt + ['resize', raw, t1, '--width', str(tex_size), '--height', str(tex_size)], cwd=src_dir)
    run(gt + ['webp', t1, t2, '--quality', str(quality)], cwd=src_dir)
    run(gt + ['meshopt', t2, out_path, '--level', 'medium'], cwd=src_dir)
    for p in (t1, t2):
        os.remove(p)
    js = glb_json(out_path)
    acc = js['accessors']
    tris = 0
    rows = []
    for n in js['nodes']:
        if 'mesh' not in n:
            continue
        m = js['meshes'][n['mesh']]
        t = sum(acc[p['indices']]['count'] // 3 for p in m['primitives'])
        vcount = sum(acc[p['attributes']['POSITION']]['count'] for p in m['primitives'])
        tris += t
        rows.append((n.get('name') or m.get('name') or '?', t, vcount, sorted(m['primitives'][0]['attributes'].keys())))
    log('exported %s  %.2f MB  %d triangles' % (out_path, os.path.getsize(out_path) / 1e6, tris))
    for r in rows:
        log('  mesh %-18s %6d tris %6d verts %s' % r)
    log('  extensions %s, images %s' % (js.get('extensionsUsed'), [(i.get('name'), i.get('mimeType')) for i in js.get('images', [])]))
    return dict(bytes=os.path.getsize(out_path), tris=tris, rows=rows)


# ------------------------------------------------------------------ check renders
def proxy_growth(data):
    """Stand-ins for the reef life the game instances at the growth anchors, so the renders can be judged."""
    geo = Geo('growth_proxy')
    cols = []
    rnd = random.Random(2)
    palette = {'coral': [(0.30, 0.22, 0.09), (0.26, 0.26, 0.11), (0.33, 0.17, 0.11), (0.22, 0.27, 0.16)],
               'sponge': [(0.36, 0.09, 0.04), (0.33, 0.15, 0.03), (0.18, 0.07, 0.22), (0.34, 0.27, 0.07)],
               'fan': [(0.24, 0.09, 0.28), (0.34, 0.24, 0.07), (0.3, 0.09, 0.12)],
               'whip': [(0.3, 0.16, 0.07), (0.25, 0.1, 0.16)],
               'anemone': [(0.36, 0.32, 0.24), (0.27, 0.34, 0.27)],
               'algae': [(0.1, 0.17, 0.06), (0.16, 0.14, 0.05)]}
    for g in data['growth']:
        p, n, s, kind = g['pos'], g['normal'], g['size'] * 0.62, g['kind']
        before = len(geo.v)
        if kind == 'whip':
            pts = [vadd(p, (n[0] * s * t + 0.12 * s * math.sin(t * 3), n[1] * s * t + 0.25 * s * t * t * (0 if abs(n[1]) > 0.5 else 1),
                            n[2] * s * t + 0.1 * s * math.sin(t * 2 + 1))) for t in (0, 0.33, 0.66, 1.0)]
            add_tube(geo, pts, [0.04, 0.035, 0.03, 0.02], seg=4)
        elif kind == 'algae':
            for k in range(4):
                a = rnd.uniform(0, 6.28)
                tip = vadd(p, (n[0] * s + math.cos(a) * s * 0.35, n[1] * s + abs(math.sin(a)) * 0.1, n[2] * s + math.sin(a) * s * 0.35))
                add_tube(geo, [p, vadd(p, ((tip[0] - p[0]) * 0.5, (tip[1] - p[1]) * 0.55, (tip[2] - p[2]) * 0.5)), tip], [0.07, 0.06, 0.01], seg=3)
        else:
            # corals, sponges, fans and anemones all stand in as lumpy mounds of two or three lobes
            for k in range(rnd.choice((1, 2, 2, 3))):
                q = vadd(p, (rnd.uniform(-0.3, 0.3) * s, rnd.uniform(-0.3, 0.3) * s * (0 if abs(n[1]) > 0.5 else 1), rnd.uniform(-0.3, 0.3) * s))
                rr = s * rnd.uniform(0.3, 0.55)
                c0 = vadd(q, (n[0] * rr * 0.4, n[1] * rr * 0.4, n[2] * rr * 0.4))
                add_blob(geo, c0, (rr, rr * rnd.uniform(0.6, 1.1), rr), seg=7, rings=4, rough=0.35, seed=rnd.randint(0, 99), bottom=0.9)
        c = rnd.choice(palette[kind])
        k = 0.3 + 0.4 * g.get('lit', 0.5)
        grey = (c[0] + c[1] + c[2]) / 3.0
        c = tuple(0.55 * x + 0.45 * grey * t for x, t in zip(c, (0.9, 1.0, 0.7)))      # muted: these are stand-ins
        cols += [(c[0] * k, c[1] * k, c[2] * k, 1.0)] * (len(geo.v) - before)
    ob = make_object(geo, 'growth_proxy')
    ca = ob.data.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    ca.data.foreach_set('color', [x for c in cols for x in c])
    mat = bpy.data.materials.new('growth_proxy')
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    vc = nt.nodes.new('ShaderNodeVertexColor')
    vc.layer_name = 'Color'
    nt.links.new(vc.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.9
    ob.data.materials.append(mat)
    return ob


def setup_stage(objs, extra=()):
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_EEVEE'
    ee = sc.eevee
    for attr, val in (('taa_render_samples', 48), ('use_shadows', True), ('use_volumetric_shadows', True),
                      ('volumetric_tile_size', '4'), ('volumetric_samples', 96), ('volumetric_start', 0.3),
                      ('volumetric_end', 120.0), ('volumetric_shadow_samples', 16), ('use_raytracing', False),
                      ('shadow_ray_count', 2), ('shadow_step_count', 8)):
        try:
            setattr(ee, attr, val)
        except Exception:
            pass
    # the ship lists 9 degrees to port (+X side down)
    root = bpy.data.objects.new('wreck_root', None)
    sc.collection.objects.link(root)
    root.rotation_euler = (0.0, math.radians(LIST_DEG), 0.0)
    for name, ob in objs.items():
        if ob.parent is None:
            ob.parent = root
    for ob in extra:
        ob.parent = root
    # seabed
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=120, y_subdivisions=120, size=260)
    sand = bpy.context.active_object
    sand.name = 'seabed'
    for v in sand.data.vertices:
        v.co.z = 0.02 + 0.22 * fbm(v.co.x * 0.08, v.co.y * 0.08, 5, 3) + 0.05 * math.sin(v.co.x * 1.9 + 0.6 * math.sin(v.co.y * 0.3))
    sm = bpy.data.materials.new('seabed')
    sm.use_nodes = True
    b = sm.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (0.27, 0.26, 0.21, 1)
    b.inputs['Roughness'].default_value = 0.95
    sand.data.materials.append(sm)
    for p in sand.data.polygons:
        p.use_smooth = True
    # water: a big box of scattering medium
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 30))
    vol = bpy.context.active_object
    vol.name = 'water'
    vol.scale = (300, 300, 62)
    vm = bpy.data.materials.new('water')
    vm.use_nodes = True
    nt = vm.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    pv = nt.nodes.new('ShaderNodeVolumePrincipled')
    pv.inputs['Color'].default_value = (0.16, 0.5, 0.56, 1)
    pv.inputs['Density'].default_value = 0.0085
    pv.inputs['Anisotropy'].default_value = 0.55
    try:
        pv.inputs['Absorption Color'].default_value = (0.1, 0.55, 0.62, 1)
    except Exception:
        pass
    nt.links.new(pv.outputs['Volume'], out.inputs['Volume'])
    vol.data.materials.append(vm)
    vol.display_type = 'WIRE'
    # sun from above, a little from the west (-X)
    sun = bpy.data.lights.new('sun', 'SUN')
    sun.energy = 6.0
    sun.color = (0.72, 0.95, 1.0)
    sun.angle = math.radians(3.0)
    so = bpy.data.objects.new('sun', sun)
    sc.collection.objects.link(so)
    d = Vector((0.22, 0.0, -0.9755))       # travel direction in Blender space
    so.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    w = sc.world or bpy.data.worlds.new('world')
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes.get('Background')
    bg.inputs['Color'].default_value = (0.06, 0.27, 0.32, 1)
    bg.inputs['Strength'].default_value = 1.1
    return root


def look_at(cam, pos, target):
    cam.location = pos
    d = Vector(target) - Vector(pos)
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


def render_views(views, out_dir, res=(768, 512), only=None):
    """views: name -> dict(pos, target, lens, local). Positions are ship local unless world=True."""
    sc = bpy.context.scene
    os.makedirs(out_dir, exist_ok=True)
    camd = bpy.data.cameras.new('cam')
    cam = bpy.data.objects.new('cam', camd)
    sc.collection.objects.link(cam)
    sc.camera = cam
    camd.clip_start = 0.1
    camd.clip_end = 300
    R = Matrix.Rotation(math.radians(LIST_DEG), 4, 'Y')
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.image_settings.file_format = 'PNG'
    done = []
    for name, v in views.items():
        if only and name not in only:
            continue
        pos, tgt = Vector(to_b(v['pos'])), Vector(to_b(v['target']))
        if not v.get('world'):
            pos, tgt = R @ pos, R @ tgt
        look_at(cam, pos, tgt)
        camd.lens = v.get('lens', 20)
        sc.view_settings.exposure = v.get('ev', 0.3 if v.get('world') else 1.5)
        sc.render.filepath = os.path.join(out_dir, name + '.png')
        t0 = time.time()
        bpy.ops.render.render(write_still=True)
        done.append(name)
        log('rendered %s in %.1f s' % (name, time.time() - t0))
    return done
