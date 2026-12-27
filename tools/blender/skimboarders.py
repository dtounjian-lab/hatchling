# Four distinct Florida skimboarders + four teardrop skimboards (High and Low LODs).
# Built in real-world meters, exported with +Y up and +Z forward (glTF convention).
#   blender -b --python tools/blender/skimboarders.py -- [--out r0] [--no-render]
import bpy
import sys
import os
import math
import time
import json
import struct
import subprocess
import numpy as np
from mathutils import Vector, Matrix, Quaternion

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def arg(name, default=None):
    if name in ARGS:
        i = ARGS.index(name)
        return ARGS[i + 1] if i + 1 < len(ARGS) and not ARGS[i + 1].startswith('--') else True
    return default


TAG = arg('--out', 'r0')
OUT = os.path.join(ROOT, 'tools', 'blender', 'out', 'skimboarders', TAG)
SRC = os.path.join(ROOT, 'assets_src', 'skimboarders')
RAW_GLB = os.path.join(SRC, 'skimboarders_raw.glb')
FINAL_GLB = os.path.join(ROOT, 'public', 'assets', 'models', 'skimboarders.glb')
TEX_SIZE = 1024


def log(*a):
    print('[skimboarders]', *a, flush=True)


# Coordinate map: author directly in glTF meters (+X left, +Y up, +Z forward).
# Blender's glTF exporter (export_yup=True) maps Blender (bx, by, bz) -> glTF (bx, bz, -by).
# Setting (bx, by, bz) = (x, -z, y) yields glTF (x, y, z) with det = +1 (winding preserved).
def V(x, y, z):
    return Vector((float(x), -float(z), float(y)))


def clamp(v, a, b):
    return a if v < a else (b if v > b else v)


def fsstep(a, b, x):
    t = clamp((x - a) / (b - a + 1e-12), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def sstep(a, b, x):
    t = np.clip((x - a) / (b - a + 1e-12), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def lerp(a, b, t):
    return a + (b - a) * t


# ----------------------------------------------------------------------------- UV Atlas Rectangles
class Rect:
    def __init__(self, x, y, w, h, S=TEX_SIZE, pad=4):
        self.x, self.y, self.w, self.h, self.S, self.pad = x, y, w, h, S, pad

    def uv(self, u, v):
        # u in [0,1] left->right, v in [0,1] bottom->top in glTF V-up UV space
        px = self.x + self.pad + clamp(u, 0.0, 1.0) * (self.w - 2 * self.pad)
        py = self.y + self.pad + (1.0 - clamp(v, 0.0, 1.0)) * (self.h - 2 * self.pad)
        return (px / self.S, 1.0 - py / self.S)


# Layout of 1024x1024 shared atlas:
# Top band y=0..256: 4 faces (192x256 each = 768w) + 4 eyes/mouth/hair-tie detail (256x256)
# Band 2 y=256..512: 4 skin tones (limbs/torso/hands/feet, 256x256 each)
# Band 3 y=512..768: 4 beachwear fabrics (tops + boardshorts, 256x256 each)
# Band 4 y=768..1024: 4 skimboard decks/rails (192x256 each = 768w) + hair & EVA traction pad (256x256)
R_FACE = [Rect(i * 192, 0, 192, 256) for i in range(4)]
R_EYE = [Rect(768 + (i % 2) * 128, (i // 2) * 128, 128, 128) for i in range(4)]
R_SKIN = [Rect(i * 256, 256, 256, 256) for i in range(4)]
R_TOP = [Rect(i * 256, 512, 256, 128) for i in range(4)]
R_SHORT = [Rect(i * 256, 640, 256, 128) for i in range(4)]
R_BOARD = [Rect(i * 192, 768, 192, 256) for i in range(4)]
R_HAIR = [Rect(768 + (i % 2) * 128, 768 + (i // 2) * 64, 128, 64) for i in range(4)]
R_EVA = Rect(768, 896, 256, 128)


# ----------------------------------------------------------------------------- Four Distinct Individuals
RIDERS = [
    {
        'name': 'rider_0',
        'age': 19,
        'sex': 'M',
        'height': 1.83,
        'build': 1.02,          # lean athletic swimmer/skimmer
        'shoulder_w': 0.232,
        'chest_w': 0.172,
        'chest_d': 0.118,
        'waist_w': 0.146,
        'hip_w': 0.162,
        'bust': 0.0,
        'top_type': 'short_rash',   # heather warm-gray short-sleeve UV rash guard
        'short_len': 0.44,          # muted navy boardshorts above knee
        'hair_type': 'curls',       # wet dark-brown surf curls
        'skin_rgb': (0.73, 0.52, 0.38),
        'skin_tan': (0.64, 0.43, 0.30),
        'iris_rgb': (0.30, 0.22, 0.13),
        'hair_rgb': (0.13, 0.09, 0.06),
        'top_rgb': (0.48, 0.50, 0.52),
        'short_rgb': (0.14, 0.21, 0.31),
        'short_stripe': None,
        'board_len': 1.36,
        'board_w': 0.525,
        'board_style': 'wood',
        'board_rgb': (0.74, 0.55, 0.34),
        'board_rgb2': (0.61, 0.42, 0.24),
    },
    {
        'name': 'rider_1',
        'age': 18,
        'sex': 'F',
        'height': 1.64,
        'build': 0.94,          # agile athletic coastal teen
        'shoulder_w': 0.194,
        'chest_w': 0.148,
        'chest_d': 0.104,
        'waist_w': 0.124,
        'hip_w': 0.164,
        'bust': 0.024,
        'top_type': 'short_rash',   # olive-sage short-sleeve UV rash guard
        'short_len': 0.27,          # faded coral athletic swim shorts
        'hair_type': 'ponytail',    # tied-back sun-bleached honey-blonde ponytail
        'skin_rgb': (0.81, 0.60, 0.46),
        'skin_tan': (0.73, 0.50, 0.37),
        'iris_rgb': (0.26, 0.42, 0.36),
        'hair_rgb': (0.66, 0.52, 0.31),
        'top_rgb': (0.29, 0.35, 0.25),
        'short_rgb': (0.79, 0.40, 0.35),
        'short_stripe': None,
        'board_len': 1.28,
        'board_w': 0.495,
        'board_style': 'seafoam',
        'board_rgb': (0.56, 0.77, 0.71),
        'board_rgb2': (0.76, 0.84, 0.79),
    },
    {
        'name': 'rider_2',
        'age': 24,
        'sex': 'M',
        'height': 1.78,
        'build': 1.08,          # muscular young adult surfer
        'shoulder_w': 0.238,
        'chest_w': 0.180,
        'chest_d': 0.124,
        'waist_w': 0.148,
        'hip_w': 0.164,
        'bust': 0.0,
        'top_type': 'bare',         # shirtless coastal surfer
        'short_len': 0.43,          # olive boardshorts
        'hair_type': 'crop',        # short textured dark crop
        'skin_rgb': (0.51, 0.34, 0.23),
        'skin_tan': (0.43, 0.28, 0.18),
        'iris_rgb': (0.18, 0.11, 0.07),
        'hair_rgb': (0.07, 0.06, 0.05),
        'top_rgb': (0.51, 0.34, 0.23),
        'short_rgb': (0.27, 0.31, 0.21),
        'short_stripe': None,
        'board_len': 1.34,
        'board_w': 0.520,
        'board_style': 'sand_stringer',
        'board_rgb': (0.76, 0.70, 0.54),
        'board_rgb2': (0.46, 0.35, 0.22),
    },
    {
        'name': 'rider_3',
        'age': 23,
        'sex': 'F',
        'height': 1.70,
        'build': 0.97,          # fit young adult coastal athlete
        'shoulder_w': 0.202,
        'chest_w': 0.154,
        'chest_d': 0.108,
        'waist_w': 0.130,
        'hip_w': 0.168,
        'bust': 0.025,
        'top_type': 'long_rash',    # long-sleeve slate-blue UV rash guard
        'short_len': 0.36,          # charcoal-striped boardshorts
        'hair_type': 'waves',       # shoulder-length damp dark waves
        'skin_rgb': (0.75, 0.55, 0.41),
        'skin_tan': (0.66, 0.46, 0.33),
        'iris_rgb': (0.28, 0.20, 0.13),
        'hair_rgb': (0.15, 0.10, 0.08),
        'top_rgb': (0.27, 0.34, 0.42),
        'short_rgb': (0.20, 0.22, 0.25),
        'short_stripe': (0.34, 0.37, 0.40),
        'board_len': 1.31,
        'board_w': 0.505,
        'board_style': 'slate',
        'board_rgb': (0.42, 0.49, 0.55),
        'board_rgb2': (0.64, 0.67, 0.69),
    },
]


# ----------------------------------------------------------------------------- Mesh Builder
class SkinnedBuilder:
    def __init__(self):
        self.P = []     # Blender Vector positions
        self.W = []     # dict bone -> weight
        self.C = []     # per-vertex RGBA COLOR_0: (clothFlutter, hairFlutter, wetness, eyeCatch)
        self.F = []     # face tuples
        self.UV = []    # per-face list of (u, v)

    def vert(self, p, w, col=(0.0, 0.0, 0.0, 0.0)):
        self.P.append(p)
        if isinstance(w, str):
            w = {w: 1.0}
        else:
            tot = sum(w.values()) or 1.0
            w = {k: v / tot for k, v in w.items() if v > 1e-4}
        self.W.append(w)
        self.C.append(tuple(float(clamp(x, 0.0, 1.0)) for x in col))
        return len(self.P) - 1

    def face(self, idx, uvs):
        self.F.append(tuple(idx))
        self.UV.append([tuple(u) for u in uvs])

    def grid(self, P, UVg, Wg, Cg=None, closed=True, flip=False, weld_start=False, weld_end=False):
        ni = len(P)
        nj = len(P[0])
        ids = []
        for i in range(ni):
            row = []
            collapse = (i == 0 and weld_start) or (i == ni - 1 and weld_end)
            if collapse:
                c_pt = sum((P[i][k] for k in range(nj)), Vector()) / max(1, nj)
                if isinstance(Wg, (str, dict)):
                    w_cap = Wg
                elif isinstance(Wg[i], (str, dict)):
                    w_cap = Wg[i]
                else:
                    w_acc = {}
                    for k in range(nj):
                        wk = Wg[i][k]
                        if isinstance(wk, str):
                            w_acc[wk] = w_acc.get(wk, 0.0) + 1.0
                        else:
                            for bk, vk in wk.items():
                                w_acc[bk] = w_acc.get(bk, 0.0) + vk
                    w_cap = w_acc
                c_col = (0.0, 0.0, 0.0, 0.0) if Cg is None else (
                    Cg if isinstance(Cg, tuple) and len(Cg) == 4 and isinstance(Cg[0], (int, float))
                    else (Cg[i] if isinstance(Cg[i], tuple) and len(Cg[i]) == 4 and isinstance(Cg[i][0], (int, float)) else Cg[i][0])
                )
                cap_vid = self.vert(c_pt, w_cap, c_col)
                row = [cap_vid] * nj
            else:
                for j in range(nj):
                    w = Wg if isinstance(Wg, (str, dict)) else (Wg[i] if isinstance(Wg[i], (str, dict)) else Wg[i][j])
                    c = (0.0, 0.0, 0.0, 0.0) if Cg is None else (
                        Cg if isinstance(Cg, tuple) and len(Cg) == 4 and isinstance(Cg[0], (int, float))
                        else (Cg[i] if isinstance(Cg[i], tuple) and len(Cg[i]) == 4 and isinstance(Cg[i][0], (int, float)) else Cg[i][j])
                    )
                    row.append(self.vert(P[i][j], w, c))
            ids.append(row)

        nj_faces = nj if closed else nj - 1
        # Automatic outward winding check against row centroids
        auto_flip = flip
        if closed and ni >= 2 and nj >= 3:
            c0 = sum((P[0][j] for j in range(nj)), Vector()) / nj
            c1 = sum((P[min(1, ni - 1)][j] for j in range(nj)), Vector()) / nj
            mid_i = ni // 2
            cm = sum((P[mid_i][j] for j in range(nj)), Vector()) / nj
            p00 = P[mid_i - 1][0]
            p01 = P[mid_i - 1][1]
            p11 = P[mid_i][1]
            nrm = (p01 - p00).cross(p11 - p00)
            out_vec = ((p00 + p01 + p11) / 3.0) - cm
            if nrm.dot(out_vec) < 0:
                auto_flip = True

        for i in range(ni - 1):
            for j in range(nj_faces):
                jn = (j + 1) % nj if closed else j + 1
                uv_jn = j + 1
                a, b, c, d = ids[i][j], ids[i][jn], ids[i + 1][jn], ids[i + 1][j]
                uva, uvb, uvc, uvd = UVg[i][j], UVg[i][uv_jn], UVg[i + 1][uv_jn], UVg[i + 1][j]
                if a == b and c == d:
                    continue
                if a == b:
                    f_idx = (a, d, c) if auto_flip else (a, c, d)
                    f_uv = (uva, uvd, uvc) if auto_flip else (uva, uvc, uvd)
                    self.face(f_idx, f_uv)
                elif c == d:
                    f_idx = (a, d, b) if auto_flip else (a, b, d)
                    f_uv = (uva, uvd, uvb) if auto_flip else (uva, uvb, uvd)
                    self.face(f_idx, f_uv)
                else:
                    f_idx = (a, d, c, b) if auto_flip else (a, b, c, d)
                    f_uv = (uva, uvd, uvc, uvb) if auto_flip else (uva, uvb, uvc, uvd)
                    self.face(f_idx, f_uv)
        return ids

    def to_object(self, name, mat, skinned=True):
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(p) for p in self.P], [], self.F)
        me.update()
        for poly in me.polygons:
            poly.use_smooth = True

        uv_layer = me.uv_layers.new(name='UVMap')
        flat_uv = []
        for f_uv in self.UV:
            for u in f_uv:
                flat_uv.extend((u[0], u[1]))
        uv_layer.data.foreach_set('uv', flat_uv)

        col_attr = me.color_attributes.new(name='COLOR_0', type='BYTE_COLOR', domain='CORNER')
        flat_col = []
        for f in self.F:
            for vid in f:
                flat_col.extend(self.C[vid])
        col_attr.data.foreach_set('color', flat_col)

        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        if mat is not None:
            me.materials.append(mat)

        if skinned:
            bnames = sorted({bn for w in self.W for bn in w.keys()})
            groups = {bn: ob.vertex_groups.new(name=bn) for bn in bnames}
            for vid, w in enumerate(self.W):
                for bn, val in w.items():
                    if val > 1e-4:
                        groups[bn].add([vid], float(val), 'REPLACE')
        return ob

    def tri_count(self):
        return sum(len(f) - 2 for f in self.F)


# ----------------------------------------------------------------------------- Rig Proportions & Armature
def rider_joints(cfg):
    H = cfg['height']
    # Glenohumeral ball center sits 0.032*H beneath the acromion roof (0.812*H) so deltoids never pop above collarbones
    sh_x = cfg['chest_w'] + 0.002 * H
    hip_x = cfg['hip_w'] * 0.54
    return {
        'H': H,
        'sh_x': sh_x,
        'hip_x': hip_x,
        'y_ankle': 0.046 * H,
        'y_knee': 0.276 * H,
        'y_crotch': 0.475 * H,
        'y_hip': 0.520 * H,
        'y_waist': 0.595 * H,
        'y_chest': 0.695 * H,
        'y_sh': 0.780 * H,
        'y_neck': 0.838 * H,
        'y_head': 0.868 * H,
        'y_eye': 0.935 * H,
        'y_elb': 0.618 * H,
        'y_wrist': 0.476 * H,
        'y_knuckle': 0.434 * H,
        'y_ftip': 0.388 * H,
    }


def build_rider_armature(idx, cfg):
    J = rider_joints(cfg)
    H = J['H']
    bones = [
        {'name': 'pelvis', 'parent': None, 'head': V(0, J['y_hip'], 0), 'tail': V(0, J['y_waist'], 0)},
        {'name': 'spine', 'parent': 'pelvis', 'head': V(0, J['y_waist'], 0), 'tail': V(0, J['y_chest'], -0.004 * H)},
        {'name': 'chest', 'parent': 'spine', 'head': V(0, J['y_chest'], -0.004 * H), 'tail': V(0, J['y_neck'], 0.002 * H)},
        {'name': 'neck', 'parent': 'chest', 'head': V(0, J['y_neck'], 0.002 * H), 'tail': V(0, J['y_head'], 0.008 * H)},
        {'name': 'head', 'parent': 'neck', 'head': V(0, J['y_head'], 0.008 * H), 'tail': V(0, H, 0.008 * H)},
        {'name': 'hair_a', 'parent': 'head', 'head': V(0, 0.932 * H, -0.054 * H), 'tail': V(0, 0.876 * H, -0.088 * H)},
        {'name': 'hair_b', 'parent': 'hair_a', 'head': V(0, 0.876 * H, -0.088 * H), 'tail': V(0, 0.800 * H, -0.102 * H)},
    ]
    for side, s in (('L', 1.0), ('R', -1.0)):
        sh_x = s * J['sh_x']
        el_x = s * (J['sh_x'] + 0.026 * H)
        wr_x = s * (J['sh_x'] + 0.043 * H)
        kn_x = s * (J['sh_x'] + 0.045 * H)
        ft_x = s * (J['sh_x'] + 0.046 * H)
        bones.extend([
            {'name': f'clavicle_{side}', 'parent': 'chest', 'head': V(s * 0.018 * H, J['y_sh'] + 0.032 * H, 0.010 * H), 'tail': V(sh_x, J['y_sh'], -0.004 * H)},
            {'name': f'upper_arm_{side}', 'parent': f'clavicle_{side}', 'head': V(sh_x, J['y_sh'], -0.004 * H), 'tail': V(el_x, J['y_elb'], -0.010 * H)},
            {'name': f'forearm_{side}', 'parent': f'upper_arm_{side}', 'head': V(el_x, J['y_elb'], -0.010 * H), 'tail': V(wr_x, J['y_wrist'], 0.006 * H)},
            {'name': f'hand_{side}', 'parent': f'forearm_{side}', 'head': V(wr_x, J['y_wrist'], 0.006 * H), 'tail': V(kn_x, J['y_knuckle'], 0.008 * H)},
            {'name': f'fingers_{side}', 'parent': f'hand_{side}', 'head': V(kn_x, J['y_knuckle'], 0.008 * H), 'tail': V(ft_x, J['y_ftip'], 0.010 * H)},
        ])
        hx = s * J['hip_x']
        bones.extend([
            {'name': f'thigh_{side}', 'parent': 'pelvis', 'head': V(hx, J['y_hip'], 0), 'tail': V(hx * 0.96, J['y_knee'], 0.006 * H)},
            {'name': f'hem_{side}', 'parent': f'thigh_{side}', 'head': V(hx, J['y_crotch'], 0), 'tail': V(hx * 0.97, J['y_knee'] + 0.045 * H, 0.006 * H)},
            {'name': f'shin_{side}', 'parent': f'thigh_{side}', 'head': V(hx * 0.96, J['y_knee'], 0.006 * H), 'tail': V(hx * 0.92, J['y_ankle'], -0.012 * H)},
            {'name': f'foot_{side}', 'parent': f'shin_{side}', 'head': V(hx * 0.92, J['y_ankle'], -0.012 * H), 'tail': V(hx * 0.94, 0.014 * H, 0.068 * H)},
            {'name': f'toes_{side}', 'parent': f'foot_{side}', 'head': V(hx * 0.94, 0.014 * H, 0.068 * H), 'tail': V(hx * 0.95, 0.007 * H, 0.114 * H)},
        ])

    name = f'rig_{idx}'
    arm = bpy.data.armatures.new(name)
    ob = bpy.data.objects.new(name, arm)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT')
    for b in bones:
        eb = arm.edit_bones.new(b['name'])
        eb.head = b['head']
        eb.tail = b['tail']
        eb.roll = 0.0
        if b['parent']:
            eb.parent = arm.edit_bones[b['parent']]
            eb.use_connect = False
    bpy.ops.object.mode_set(mode='OBJECT')
    for pb in ob.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    return ob


# ----------------------------------------------------------------------------- Procedural Anatomical Human Mesh
def blend_weights(*pairs):
    out = {}
    for b, w in pairs:
        if w > 1e-4:
            out[b] = out.get(b, 0.0) + w
    return out


def head_height_and_dome(v_el, hy0, hh):
    # Smooth C1 oval cranium + rounded jaw/chin bottom (v_el=0) to spherical crown (v_el=1), zero harsh chin shelf
    if v_el <= 0.22:
        ang = (v_el / 0.22) * 0.5 * math.pi
        y = hy0 + hh * 0.135 * (1.0 - math.cos(ang))
        dome = math.sin(ang) ** 0.86
    elif v_el <= 0.60:
        u = (v_el - 0.22) / 0.38
        y = hy0 + hh * (0.135 + 0.455 * u)
        dome = 1.0
    else:
        ang = ((v_el - 0.60) / 0.40) * 0.5 * math.pi
        y = hy0 + hh * (0.590 + 0.410 * math.sin(ang))
        dome = math.cos(ang)
    return y, dome


def head_azimuth_u(j, nj):
    # Concentrate slightly denser columns across the front face (u around 0.5) while staying 1-to-1 with texture u
    t = j / nj
    if j == 0 or j == nj:
        return float(j) / nj
    return clamp(t - 0.075 * math.sin(2.0 * math.pi * t), 0.0, 1.0)


def build_rider_mesh(idx, cfg, lod='hi'):
    is_hi = (lod == 'hi')
    mb = SkinnedBuilder()
    J = rider_joints(cfg)
    H = J['H']

    r_face = R_FACE[idx]
    r_eye = R_EYE[idx]
    r_skin = R_SKIN[idx]
    r_top = R_TOP[idx]
    r_short = R_SHORT[idx]
    r_hair = R_HAIR[idx]

    # 1. TORSO + SMOOTH ACROMION/TRAPEZIUS ROOF FLUSH OVER GLENOHUMERAL DELTOID SOCKET
    nj_torso = 24 if is_hi else 12
    cw, cd, ww, hw = cfg['chest_w'], cfg['chest_d'], cfg['waist_w'], cfg['hip_w']
    bust = cfg['bust']
    nr = 0.029 * H * (0.92 if cfg['sex'] == 'F' else 1.03)
    sh_torso = J['sh_x'] + 0.016 * H
    torso_stations = [
        (0.470, hw * 0.42, 0.045 * H, 0.052 * H, -0.002 * H, 'short'),
        (0.495, hw * 0.94, 0.058 * H, 0.072 * H, -0.004 * H, 'short'),
        (0.525, hw * 1.00, 0.060 * H, 0.076 * H, -0.005 * H, 'short'),
        (0.555, lerp(hw, ww, 0.55), 0.057 * H, 0.066 * H, -0.003 * H, 'waistband'),
        (0.595, ww * 1.00, 0.055 * H, 0.060 * H, -0.002 * H, 'top'),
        (0.648, lerp(ww, cw, 0.52), 0.060 * H, 0.065 * H, -0.002 * H, 'top'),
        (0.706, cw * 0.99, cd * 0.55 + bust, cd * 0.54, 0.001 * H, 'top'),
        (0.752, lerp(cw, sh_torso, 0.52), cd * 0.52 + bust * 0.36, cd * 0.53, -0.002 * H, 'top'),
        (0.786, sh_torso * 0.98, 0.046 * H, 0.050 * H, -0.004 * H, 'top'),
        (0.810, sh_torso * 0.92, 0.042 * H, 0.046 * H, -0.004 * H, 'top'),
        (0.828, lerp(sh_torso * 0.86, nr, 0.62), 0.038 * H, 0.041 * H, -0.004 * H, 'top'),
        (0.841, nr * 1.12, 0.034 * H, 0.037 * H, -0.004 * H, 'collar'),
        (0.860, nr * 0.98, nr * 0.94, nr * 1.00, -0.004 * H, 'neck'),
        (0.882, nr * 0.93, nr * 0.90, nr * 0.96, -0.004 * H, 'neck'),
        (0.902, nr * 0.60, nr * 0.58, nr * 0.62, -0.004 * H, 'neck_top'),
    ]
    if not is_hi:
        torso_stations = [torso_stations[k] for k in (0, 2, 3, 4, 6, 8, 9, 11, 12, 14)]

    def add_torso_band(st_list, rect, is_cloth_top=False, is_shorts=False, cap_top=False):
        P, UVg, Wg, Cg = [], [], [], []
        for idx_s, (yf, rx, rz_f, rz_b, zc, kind) in enumerate(st_list):
            y = yf * H
            v_param = idx_s / max(1, len(st_list) - 1)
            row_p, row_uv, row_w, row_c = [], [], [], []
            w_pel = fsstep(0.58, 0.50, yf)
            w_hd = fsstep(0.868, 0.900, yf) * 0.85
            w_nk = fsstep(0.830, 0.858, yf) * (1.0 - w_hd)
            w_ch = fsstep(0.63, 0.72, yf) * max(0.0, 1.0 - w_nk - w_hd)
            w_sp = max(0.0, 1.0 - w_pel - w_ch - w_nk - w_hd)

            for j in range(nj_torso + 1):
                phi = -math.pi + 2.0 * math.pi * (j / nj_torso)
                u_param = j / nj_torso
                if j < nj_torso:
                    sn, cs = math.sin(phi), math.cos(phi)
                    ex = math.copysign(abs(sn) ** 0.90, sn)
                    ez = math.copysign(abs(cs) ** 0.92, cs)
                    rz = rz_f if cs >= 0 else rz_b
                    x = rx * ex
                    z = zc + rz * ez
                    y_loc = y
                    if cs > 0.2 and 0.67 < yf < 0.77:
                        pec = math.sin((yf - 0.67) / 0.10 * math.pi) * (abs(sn) ** 0.6) * (1.0 - abs(sn) * 0.45)
                        z += pec * (0.011 * H + bust * 0.45)
                    if cs < -0.5 and 0.56 < yf < 0.80:
                        z += 0.005 * H * math.exp(-((sn / 0.22) ** 2))
                    if cs < -0.2 and 0.48 < yf < 0.55:
                        gl = math.sin((yf - 0.47) / 0.08 * math.pi) * max(0.0, -cs) * (0.4 + 0.6 * abs(sn))
                        z -= gl * 0.016 * H

                    sh_band = fsstep(0.725, 0.790, yf) * (1.0 - fsstep(0.822, 0.846, yf))
                    ax_band = fsstep(0.735, 0.785, yf) * (1.0 - fsstep(0.808, 0.832, yf))
                    w_clav_l = sh_band * fsstep(0.28, 0.90, sn) * 0.50
                    w_clav_r = sh_band * fsstep(0.28, 0.90, -sn) * 0.50
                    w_ua_l = ax_band * fsstep(0.68, 0.98, sn) * 0.22
                    w_ua_r = ax_band * fsstep(0.68, 0.98, -sn) * 0.22
                    k_core = max(0.01, 1.0 - w_clav_l - w_clav_r - w_ua_l - w_ua_r)
                    w = blend_weights(
                        ('pelvis', w_pel * k_core),
                        ('spine', w_sp * k_core),
                        ('chest', w_ch * k_core),
                        ('neck', w_nk * k_core),
                        ('head', w_hd * k_core),
                        ('clavicle_L', w_clav_l),
                        ('clavicle_R', w_clav_r),
                        ('upper_arm_L', w_ua_l),
                        ('upper_arm_R', w_ua_r),
                    )
                    cloth_f = 0.14 if (is_cloth_top and 0.55 < yf < 0.62) else 0.0
                    wet_f = 0.28 if is_cloth_top else (0.35 if is_shorts else 0.08)
                    row_p.append(V(x, y_loc, z))
                    row_w.append(w)
                    row_c.append((cloth_f, 0.0, wet_f, 0.0))
                row_uv.append(rect.uv(u_param, v_param))
            P.append(row_p)
            UVg.append(row_uv)
            Wg.append(row_w)
            Cg.append(row_c)
        mb.grid(P, UVg, Wg, Cg, closed=True, weld_start=(st_list[0][0] < 0.48), weld_end=cap_top)

    i_wb = next(i for i, s in enumerate(torso_stations) if s[5] == 'waistband')
    i_col = next(i for i, s in enumerate(torso_stations) if s[5] == 'collar')
    add_torso_band(torso_stations[:i_wb + 1], r_short, is_shorts=True)
    top_rect = r_skin if cfg['top_type'] == 'bare' else r_top
    add_torso_band(torso_stations[i_wb:i_col + 1], top_rect, is_cloth_top=(cfg['top_type'] != 'bare'))
    add_torso_band(torso_stations[i_col:], r_skin, cap_top=True)

    # 2. CLOSED ANATOMICAL CRANIUM + SOFT OVAL MANDIBLE/CHIN (smooth profile, zero Pinocchio nose spike or chin shelf!)
    nj_head = 32 if is_hi else 16
    ni_head = 25 if is_hi else 14
    head_y0 = 0.868 * H
    head_y1 = 1.000 * H
    head_h = head_y1 - head_y0
    head_w = 0.0435 * H * (0.96 if cfg['sex'] == 'F' else 1.01)
    head_d = 0.0545 * H
    head_zc = 0.008 * H
    eye_u_off = 0.064
    eye_v = 13.0 / 24.0  # 0.5417: lands dead-center on row i=13 so rows 12 & 14 form crisp lower/upper eyelids!

    P_hd, UV_hd, W_hd, C_hd = [], [], [], []
    for i in range(ni_head):
        v_el = i / (ni_head - 1)
        y_base, dome = head_height_and_dome(v_el, head_y0, head_h)

        row_p, row_uv, row_w, row_c = [], [], [], []
        w_nk_back = fsstep(0.18, 0.0, v_el) * 0.28

        for j in range(nj_head + 1):
            u_az = head_azimuth_u(j, nj_head)
            phi = -math.pi + 2.0 * math.pi * u_az
            if j < nj_head:
                sn, cs = math.sin(phi), math.cos(phi)
                # Smooth oval taper from rounded chin through mandible angle into parietal breadth
                jaw_taper = (0.64 if cfg['sex'] == 'F' else 0.70) + (0.36 if cfg['sex'] == 'F' else 0.30) * fsstep(0.08, 0.50, v_el)
                depth_k = 0.88 + 0.12 * fsstep(0.10, 0.52, v_el)
                rx = head_w * jaw_taper * dome
                rz = head_d * depth_k * dome

                x = rx * sn
                z = head_zc + rz * cs
                occ_lift = 0.013 * H * max(0.0, -cs) * (1.0 - fsstep(0.08, 0.46, v_el))
                y = y_base + occ_lift

                # Smooth lower-face & mentalis contour aligned with maxillary lip support (no jutting chin shelf!)
                if cs > -0.10 and v_el < 0.42:
                    chin_lat = math.exp(-((sn / 0.42) ** 2))
                    chin_prof = math.exp(-(((v_el - 0.165) / 0.085) ** 2))
                    maxilla_prof = math.exp(-(((v_el - 0.305) / 0.080) ** 2))
                    z += (chin_prof * 0.0056 + maxilla_prof * 0.0044) * H * (max(0.0, cs + 0.10) ** 1.15) * (0.45 + 0.55 * chin_lat)

                # Zygomatic cheekbones
                if cs > 0.12:
                    cheek = math.exp(-((v_el - 0.450) / 0.095) ** 2) * math.exp(-((abs(sn) - 0.48) / 0.21) ** 2)
                    z += cheek * 0.0040 * H
                    x += math.copysign(cheek * 0.0026 * H, sn)

                # Supraorbital brow ridge, orbital socket recess, and almond eyelid folds
                if cs > 0.30:
                    brow = math.exp(-((v_el - 0.616) / 0.036) ** 2) * math.exp(-((sn / 0.54) ** 4))
                    z += brow * (0.0036 * H if cfg['sex'] == 'M' else 0.0022 * H)
                    for es in (-1.0, 1.0):
                        uc = 0.5 + es * eye_u_off
                        du = (u_az - uc) / 0.044
                        dv = (v_el - eye_v) / 0.034
                        orb = math.exp(-(du * du + dv * dv))
                        z -= orb * 0.0076 * H
                        if is_hi:
                            lid_lat = math.exp(-(((u_az - uc) / 0.034) ** 2))
                            u_lid = math.exp(-(((v_el - (eye_v + 0.038)) / 0.014) ** 2)) * lid_lat
                            l_lid = math.exp(-(((v_el - (eye_v - 0.038)) / 0.013) ** 2)) * lid_lat
                            z += (u_lid * 0.0022 + l_lid * 0.0015) * H

                # Smooth multi-column rounded nose dorsum, soft rounded tip, and alar wings (no 1-vertex spike!)
                if cs > 0.45:
                    nose_scale = 0.86 if cfg['sex'] == 'F' else 1.00
                    n_lat = (u_az - 0.5) / 0.036
                    n_dorsum = math.exp(-(n_lat * n_lat)) * fsstep(0.39, 0.46, v_el) * fsstep(0.61, 0.53, v_el)
                    n_tip = math.exp(-(((u_az - 0.5) / 0.034) ** 2 + ((v_el - 0.422) / 0.042) ** 2))
                    n_ala = 0.0
                    for asgn in (-1.0, 1.0):
                        n_ala += math.exp(-(((u_az - (0.5 + asgn * 0.024)) / 0.016) ** 2 + ((v_el - 0.412) / 0.026) ** 2))
                    nose_proj = max(n_dorsum * 0.0068, n_tip * 0.0104) + n_ala * 0.0030
                    z += nose_proj * nose_scale * H

                # Upper & lower lips + subtle mouth commissure
                if cs > 0.50 and is_hi:
                    m_lat = math.exp(-(((u_az - 0.5) / 0.048) ** 2))
                    u_lip = math.exp(-(((v_el - 0.320) / 0.018) ** 2)) * m_lat
                    l_lip = math.exp(-(((v_el - 0.285) / 0.020) ** 2)) * m_lat
                    cleft = math.exp(-(((v_el - 0.303) / 0.008) ** 2)) * m_lat
                    z += (u_lip * 0.0032 + l_lip * 0.0030 - cleft * 0.0020) * H

                w_n_loc = w_nk_back * fsstep(0.4, -0.4, cs)
                row_p.append(V(x, y, z))
                row_w.append(blend_weights(('head', 1.0 - w_n_loc), ('neck', w_n_loc)))
                row_c.append((0.0, 0.0, 0.06, 0.0))
            row_uv.append(r_face.uv(u_az, v_el))
        P_hd.append(row_p)
        UV_hd.append(row_uv)
        W_hd.append(row_w)
        C_hd.append(row_c)
    mb.grid(P_hd, UV_hd, W_hd, C_hd, closed=True, weld_start=True, weld_end=True)

    # Recessed anatomical eyeballs aligned to exact socket centers (u_az = 0.5 +- 0.064, v_el = 0.5417)
    eye_y, eye_dome = head_height_and_dome(eye_v, head_y0, head_h)
    eye_r = 0.0063 * H
    n_eu = 10 if is_hi else 6
    n_ev = 6 if is_hi else 4
    for es in (-1.0, 1.0):
        phi_e = 2.0 * math.pi * (es * eye_u_off)
        ex_c = head_w * eye_dome * 0.95 * math.sin(phi_e)
        ez_c = head_zc + head_d * eye_dome * 0.94 * math.cos(phi_e) - 0.0022 * H
        Pe, UVe = [], []
        for iv in range(n_ev):
            fv = iv / (n_ev - 1)
            ang_r = fv * 0.46 * math.pi
            sr, cr = math.sin(ang_r), math.cos(ang_r)
            rp, ruv = [], []
            for iu in range(n_eu + 1):
                ang_a = 2.0 * math.pi * (iu / n_eu)
                ca, sa = math.cos(ang_a), math.sin(ang_a)
                if iu < n_eu:
                    rp.append(V(ex_c + eye_r * sr * ca, eye_y + eye_r * 0.88 * sr * sa, ez_c + eye_r * cr))
                ruv.append(r_eye.uv(0.5 + 0.46 * fv * ca, 0.5 + 0.46 * fv * sa))
            Pe.append(rp)
            UVe.append(ruv)
        mb.grid(Pe, UVe, 'head', (0.0, 0.0, 1.0, 1.0), closed=True, weld_start=True)

    # Sculpted ears aligned naturally between eye level and nose base
    for es in (-1.0, 1.0):
        ear_y = eye_y - 0.007 * H
        ear_x = es * (head_w * 0.95)
        ear_z = head_zc - 0.004 * H
        ne_i = 6 if is_hi else 4
        ne_j = 6 if is_hi else 4
        Pea, UVea = [], []
        for ie in range(ne_i):
            ve = ie / (ne_i - 1)
            ang_v = (ve - 0.5) * math.pi
            cv = math.cos(ang_v)
            ey = ear_y + 0.0165 * H * math.sin(ang_v)
            rp, ruv = [], []
            for je in range(ne_j + 1):
                ue = je / ne_j
                ang_u = ue * 2.0 * math.pi
                if je < ne_j:
                    out_w = (0.0064 * H) * (0.5 + 0.5 * math.cos(ang_u)) * (0.25 + 0.75 * cv)
                    back_z = (-0.0055 * H * math.cos(ang_u) + 0.0042 * H * math.sin(ang_u)) * cv
                    rp.append(V(ear_x + es * out_w, ey, ear_z + back_z))
                ruv.append(r_skin.uv(0.15 + 0.1 * ue, 0.75 + 0.1 * ve))
            Pea.append(rp)
            UVea.append(ruv)
        mb.grid(Pea, UVea, 'head', (0.0, 0.0, 0.06, 0.0), closed=True, weld_start=True, weld_end=True)

    build_hair(mb, cfg, H, head_y0, head_h, head_w, head_d, head_zc, r_hair, is_hi)

    for side, s in (('L', 1.0), ('R', -1.0)):
        build_arm_and_hand(mb, cfg, J, side, s, r_skin, r_top, is_hi)

    for side, s in (('L', 1.0), ('R', -1.0)):
        build_leg_and_foot(mb, cfg, J, side, s, r_skin, r_short, is_hi)

    return mb


def build_hair(mb, cfg, H, hy0, hh, hw, hd, hzc, r_hair, is_hi):
    ht = cfg['hair_type']
    nj = 28 if is_hi else 14
    ni = 13 if is_hi else 7
    Pc, UVc, Wc, Cc = [], [], [], []
    for i in range(ni):
        vf = i / (ni - 1)
        v_el = 0.24 + 0.76 * vf
        y_h, crown_dome = head_height_and_dome(v_el, hy0, hh)
        jaw_taper = (0.64 if cfg['sex'] == 'F' else 0.70) + (0.36 if cfg['sex'] == 'F' else 0.30) * fsstep(0.08, 0.50, v_el)
        depth_k = 0.88 + 0.12 * fsstep(0.10, 0.52, v_el)
        loft_thick = (0.0034 if ht == 'crop' else (0.0078 if ht == 'curls' else 0.0052)) * H
        y = y_h + loft_thick * (0.22 + 0.78 * vf)
        rp, ruv, rw, rc = [], [], [], []
        for j in range(nj + 1):
            uf = j / nj
            phi = -math.pi + 2.0 * math.pi * uf
            if j < nj:
                sn, cs = math.sin(phi), math.cos(phi)
                abs_phi = abs(phi)
                # Natural youthful forehead & temple hairline (sweeps down from trichion v~0.72 to sideburns v~0.50 in front of ears)
                fh_center = 0.735 if ht in ('ponytail', 'crop') else 0.710
                hairline_v = fh_center - 0.22 * fsstep(0.38, 1.24, abs_phi)
                face_zone = 1.0 - fsstep(1.18, 1.52, abs_phi)
                ear_cutout = math.exp(-(((abs_phi - 1.56) / 0.22) ** 2)) * fsstep(0.56, 0.44, v_el)
                front_mask = clamp(face_zone * fsstep(hairline_v + 0.045, hairline_v - 0.055, v_el) + ear_cutout * 0.85, 0.0, 1.0)

                if ht == 'curls':
                    # Organic multi-harmonic wet surf curls sculpted directly into cohesive scalp volume (zero detached forehead tubes!)
                    c1 = math.sin(phi * 8.0 + vf * 10.0) * math.cos(phi * 5.0 - vf * 6.0)
                    c2 = math.sin(phi * 13.0 - vf * 9.0 + 1.1)
                    curl_env = fsstep(hairline_v - 0.02, hairline_v + 0.10, v_el) if abs_phi < 1.35 else 1.0
                    bump = 0.0040 * H * (0.5 + 0.32 * c1 + 0.18 * c2) * curl_env
                elif ht == 'crop':
                    bump = 0.0013 * H * fsstep(0.55, 0.80, v_el) * (0.5 + 0.5 * math.sin(phi * 14.0) * math.sin(vf * 14.0))
                elif ht == 'waves':
                    bump = 0.0018 * H * (0.5 + 0.5 * math.sin(phi * 6.0 + vf * 8.0))
                else:
                    bump = 0.0010 * H * (0.5 + 0.5 * math.sin(phi * 9.0))

                rad_off = (loft_thick + bump) * (1.0 - front_mask) - 0.0065 * H * front_mask
                tuck_z = -0.010 * H * front_mask
                occ_lift = 0.013 * H * max(0.0, -cs) * (1.0 - fsstep(0.08, 0.46, v_el))
                rx = max(0.002 * H, (hw * jaw_taper + rad_off) * crown_dome)
                rz = max(0.002 * H, (hd * depth_k + rad_off) * crown_dome)
                rp.append(V(rx * sn, y + occ_lift, hzc + rz * cs + tuck_z))
                rw.append('head')
                rc.append((0.0, 0.14 if ht == 'curls' else 0.04, 0.38, 0.0))
            ruv.append(r_hair.uv(uf, 0.24 + 0.74 * vf))
        Pc.append(rp)
        UVc.append(ruv)
        Wc.append(rw)
        Cc.append(rc)
    mb.grid(Pc, UVc, Wc, Cc, closed=True, weld_end=True)

    if ht == 'ponytail':
        n_st = 11 if is_hi else 6
        n_seg = 10 if is_hi else 6
        Pp, UVp, Wp, Cp = [], [], [], []
        for i in range(n_st):
            t = i / (n_st - 1)
            cy = (0.930 - 0.138 * t) * H
            cz = hzc - hd * 0.96 - (0.014 + 0.046 * math.sin(t * 1.30)) * H
            rad = (0.0105 if i < 2 else (0.0175 * math.sin(min(1.0, (t - 0.05) * 1.25) * math.pi * 0.88) + 0.004 * (1.0 - t))) * H
            w_hd = fsstep(0.24, 0.0, t)
            w_hb = fsstep(0.42, 0.90, t)
            w_ha = max(0.0, 1.0 - w_hd - w_hb)
            rp, ruv, rw, rc = [], [], [], []
            for j in range(n_seg + 1):
                ang = 2.0 * math.pi * (j / n_seg)
                if j < n_seg:
                    ridge = 1.0 + (0.10 * math.sin(ang * 4.0 + t * 5.0) if is_hi and i >= 2 else 0.0)
                    rp.append(V(rad * ridge * math.cos(ang), cy + rad * 0.30 * math.sin(ang), cz + rad * 0.82 * ridge * math.sin(ang)))
                    rw.append(blend_weights(('head', w_hd), ('hair_a', w_ha), ('hair_b', w_hb)))
                    rc.append((0.0, clamp(t * 0.85, 0.0, 0.85), 0.28, 0.0))
                ruv.append(r_hair.uv(j / n_seg, t))
            Pp.append(rp)
            UVp.append(ruv)
            Wp.append(rw)
            Cp.append(rc)
        mb.grid(Pp, UVp, Wp, Cp, closed=True, weld_end=True)

    elif ht == 'waves':
        # Continuous gap-free double-sided wavy shoulder-length hair mantle hugging skull, behind ears, and over shoulders!
        n_arc = 15 if is_hi else 9
        n_st = 10 if is_hi else 6
        nj_ring = 2 * n_arc - 2
        Pm, UVm, Wm, Cm = [], [], [], []
        for i in range(n_st):
            t = i / (n_st - 1)
            cy_base = (0.944 - 0.140 * t) * H
            w_hd = fsstep(0.36, 0.06, t)
            w_hb = fsstep(0.48, 0.94, t)
            w_ha = max(0.0, 1.0 - w_hd - w_hb)
            w_row = blend_weights(('head', w_hd), ('hair_a', w_ha), ('hair_b', w_hb))

            outer_pts, inner_pts, outer_uvs, inner_uvs = [], [], [], []
            for k in range(n_arc):
                u_arc = k / (n_arc - 1)
                az = math.pi + (u_arc - 0.5) * 1.18 * math.pi
                sn_a, cs_a = math.sin(az), math.cos(az)
                edge_taper = math.sin(u_arc * math.pi) ** 0.45
                s_wave = 0.0042 * H * math.sin(t * 7.5 + u_arc * 6.0) * t
                flare = 1.02 + 0.22 * (t ** 1.35)
                thick = (0.0045 + 0.0055 * edge_taper * math.sin(min(1.0, t * 1.3 + 0.15) * math.pi * 0.85)) * H

                r_in_x = hw * 0.94 * flare
                r_in_z = hd * 0.94 * (1.0 + 0.14 * t)
                back_drift = -0.012 * H * (t ** 1.2)
                ix = r_in_x * sn_a
                iz = hzc + r_in_z * cs_a + back_drift
                ox = (r_in_x + thick) * sn_a + cs_a * s_wave * 0.45
                oz = hzc + (r_in_z + thick) * cs_a + back_drift + s_wave
                hem_curve = -0.008 * H * math.sin(u_arc * math.pi) * t
                outer_pts.append(V(ox, cy_base + hem_curve, oz))
                inner_pts.append(V(ix, cy_base + hem_curve, iz))
                outer_uvs.append(r_hair.uv(0.08 + 0.84 * u_arc, 0.22 + 0.76 * t))
                inner_uvs.append(r_hair.uv(0.92 - 0.84 * u_arc, 0.22 + 0.76 * t))

            # Closed cross-section loop: outer[0..n_arc-1] -> inner[n_arc-2..1]
            rp = outer_pts + list(reversed(inner_pts[1:-1]))
            ruv = outer_uvs + list(reversed(inner_uvs[1:-1])) + [outer_uvs[0]]
            Pm.append(rp)
            UVm.append(ruv)
            Wm.append([w_row] * nj_ring)
            Cm.append([(0.0, t * 0.65, 0.44, 0.0)] * nj_ring)
        mb.grid(Pm, UVm, Wm, Cm, closed=True, weld_start=True, weld_end=False)

    elif ht == 'curls':
        # Cohesive nape & post-auricular surf curls rooted inside the rear hair cap (NEVER on forehead or front temples!)
        curl_specs = [
            (1.78, 0.48, 0.036), (-1.78, 0.48, 0.036),
            (2.18, 0.44, 0.044), (-2.18, 0.44, 0.044),
            (2.60, 0.41, 0.048), (-2.60, 0.41, 0.048),
            (2.94, 0.40, 0.050), (-2.94, 0.40, 0.050),
        ]
        if not is_hi:
            curl_specs = curl_specs[::2]
        n_st = 5 if is_hi else 4
        n_seg = 6 if is_hi else 4
        for phi_c, vel_c, len_c in curl_specs:
            y0, crown_dome = head_height_and_dome(vel_c, hy0, hh)
            # Rooted slightly INSIDE the cap surface so curls merge seamlessly into the hair mass
            x0 = (hw * 0.96) * crown_dome * math.sin(phi_c)
            z0 = hzc + (hd * 0.97) * crown_dome * math.cos(phi_c)
            Pc2, UVc2, Wc2, Cc2 = [], [], [], []
            for i in range(n_st):
                t = i / (n_st - 1)
                rad = (0.0076 * math.sin(0.25 + t * 2.45) + 0.0018) * H
                curl_wob = 0.0022 * H * math.sin(t * 4.6 + phi_c)
                cx = x0 + math.sin(phi_c) * (0.005 * H * t) + math.cos(phi_c) * curl_wob
                cz = z0 + math.cos(phi_c) * (0.005 * H * t) - math.sin(phi_c) * curl_wob
                cy = y0 + 0.010 * H - len_c * H * t
                w_ha = t * 0.48 * fsstep(0.0, -0.5, math.cos(phi_c))
                rp, ruv, rw, rc = [], [], [], []
                for j in range(n_seg + 1):
                    ang = 2.0 * math.pi * (j / n_seg)
                    if j < n_seg:
                        rp.append(V(cx + rad * math.cos(ang), cy, cz + rad * math.sin(ang)))
                        rw.append(blend_weights(('head', 1.0 - w_ha), ('hair_a', w_ha)))
                        rc.append((0.0, t * 0.50, 0.52, 0.0))
                    ruv.append(r_hair.uv(j / n_seg, 0.24 + 0.74 * t))
                Pc2.append(rp)
                UVc2.append(ruv)
                Wc2.append(rw)
                Cc2.append(rc)
            mb.grid(Pc2, UVc2, Wc2, Cc2, closed=True, weld_start=True, weld_end=True)


def build_arm_and_hand(mb, cfg, J, side, s, r_skin, r_top, is_hi):
    H = J['H']
    bld = cfg['build']
    nj = 14 if is_hi else 8

    # Glenohumeral socket seated beneath acromion roof (0.812*H) so upper deltoid blends smoothly into trapezius
    sh = Vector((s * J['sh_x'], J['y_sh'], -0.004 * H))
    el = Vector((s * (J['sh_x'] + 0.026 * H), J['y_elb'], -0.010 * H))
    wr = Vector((s * (J['sh_x'] + 0.043 * H), J['y_wrist'], 0.006 * H))
    palm_len = J['y_wrist'] - J['y_knuckle']
    kn_end = Vector((wr.x + s * 0.002 * H, wr.y - palm_len, wr.z + 0.002 * H))

    u_upper = (el - sh).normalized()

    top_t = cfg['top_type']
    sleeve_end = 0.0 if top_t == 'bare' else (0.36 if top_t == 'short_rash' else 0.96)

    palm_z_w = 0.0195 * H
    palm_x_t = 0.0080 * H

    # Stations t: [-0.18..0.00] upward-medial clavicle/trapezius ramp -> [0.02..0.52] rounded deltoid, upper arm & elbow -> [0.63..0.96] forearm & wrist -> [1.04..1.26] arched palm
    arm_prof = [
        (-0.18, 0.012, 0.018),              # deep medial trapezius/clavicle anchor inside upper chest
        (-0.10, 0.024, 0.026),              # acromion-collar transition sloping smoothly upward
        (-0.03, 0.029, 0.030),              # upper rounded deltoid cap
        (0.03, 0.030, 0.031),               # lateral deltoid fullness
        (0.12, 0.028, 0.029),               # distal deltoid taper
        (0.23, 0.026, 0.027),               # biceps / triceps belly
        (0.36, 0.024, 0.025),               # mid-distal upper arm / short-sleeve cuff
        (0.48, 0.022, 0.023),               # above elbow
        (0.53, 0.023, 0.022),               # elbow + olecranon
        (0.63, 0.024, 0.023),               # forearm brachioradialis fullness
        (0.80, 0.018, 0.017),               # mid-distal forearm
        (0.96, 0.014, 0.016),               # wrist carpus
        (1.04, 0.011, 0.018),               # proximal palm base
        (1.13, palm_x_t / (H * bld) * 1.02, palm_z_w / (H * bld) * 0.96),
        (1.21, palm_x_t / (H * bld) * 0.92, palm_z_w / (H * bld) * 1.00),
        (1.26, palm_x_t / (H * bld) * 0.78, palm_z_w / (H * bld) * 0.94),
    ]
    if not is_hi:
        arm_prof = [arm_prof[k] for k in (0, 2, 3, 5, 6, 8, 9, 11, 13, 15)]

    def eval_arm_center(t):
        if t < 0.0:
            u_cap = clamp(-t / 0.18, 0.0, 1.0)
            # Curve smoothly UPWARD and MEDIALLY along the clavicle into the trapezius (eliminates 90-deg shoulder stair-step!)
            return sh + Vector((-s * 0.044 * H * u_cap, 0.017 * H * math.sin(u_cap * 0.5 * math.pi), 0.0))
        if t <= 0.52:
            return sh.lerp(el, clamp(t / 0.52, 0.0, 1.0))
        if t <= 0.98:
            return el.lerp(wr, clamp((t - 0.52) / 0.46, 0.0, 1.0))
        return wr.lerp(kn_end, clamp((t - 0.98) / 0.28, 0.0, 1.0))

    def add_arm_segment(st_sub, rect, is_sleeve, cap_start=False, cap_end=False):
        Pa, UVa, Wa, Ca = [], [], [], []
        for idx_a, (t, rx0, rz0) in enumerate(st_sub):
            c = eval_arm_center(t)
            sl_mul = 1.035 if is_sleeve else 1.0
            rx = rx0 * H * bld * sl_mul
            rz = rz0 * H * bld * sl_mul

            d_axis = (
                eval_arm_center(min(1.26, t + 0.05)) - eval_arm_center(max(-0.18, t - 0.05))
            ).normalized()
            fwd_axis = Vector((0.0, 0.0, 1.0))
            lat_axis = d_axis.cross(fwd_axis).normalized()
            if lat_axis.x * s < 0:
                lat_axis = -lat_axis
            ant_axis = lat_axis.cross(d_axis).normalized()
            if ant_axis.z < 0:
                ant_axis = -ant_axis

            # Progressive chest -> clavicle -> upper_arm skinning across shoulder so raised arms never form peg ledges!
            w_ch = fsstep(0.02, -0.18, t) * 0.68
            w_cl = fsstep(0.20, -0.06, t) * (1.0 - w_ch) * 0.70
            w_fg = fsstep(1.16, 1.26, t) * 0.26
            w_hd = fsstep(0.91, 1.04, t) * (1.0 - w_fg)
            w_fa = fsstep(0.46, 0.58, t) * max(0.0, 1.0 - w_hd - w_fg)
            w_ua = max(0.0, 1.0 - w_ch - w_cl - w_fa - w_hd - w_fg)
            w = blend_weights(
                ('chest', w_ch),
                (f'clavicle_{side}', w_cl),
                (f'upper_arm_{side}', w_ua),
                (f'forearm_{side}', w_fa),
                (f'hand_{side}', w_hd),
                (f'fingers_{side}', w_fg),
            )
            cuff_flutter = 0.16 if (is_sleeve and idx_a == len(st_sub) - 1 and top_t == 'short_rash') else 0.0
            wet_v = 0.32 if is_sleeve else (0.18 if t > 0.95 else 0.14)
            is_palm = (t > 0.98)
            rp, ruv = [], []
            v_uv = (0.15 + 0.20 * clamp((t - 0.98) / 0.28, 0.0, 1.0)) if is_palm else (0.35 + 0.55 * (idx_a / max(1, len(st_sub) - 1)))
            if is_sleeve:
                v_uv = idx_a / max(1, len(st_sub) - 1)
            for j in range(nj + 1):
                ang = 2.0 * math.pi * (j / nj)
                if j < nj:
                    ca, sa = math.cos(ang), math.sin(ang)
                    if is_palm:
                        ex = math.copysign(abs(ca) ** 0.80, ca)
                        ez = math.copysign(abs(sa) ** 0.84, sa)
                        arch_x = s * 0.0020 * H * (1.0 - sa * sa)
                        pt = c + lat_axis * (rx * ex + arch_x) + ant_axis * (rz * ez)
                    else:
                        olec = (-0.004 * H * math.exp(-((t - 0.52) / 0.05) ** 2)) if sa < -0.3 else 0.0
                        pt = c + lat_axis * (rx * ca) + ant_axis * (rz * sa + olec)
                    rp.append(V(pt.x, pt.y, pt.z))
                ruv.append(rect.uv(j / nj, v_uv))
            Pa.append(rp)
            UVa.append(ruv)
            Wa.append(w)
            Ca.append((cuff_flutter, 0.0, wet_v, 0.0))
        mb.grid(Pa, UVa, Wa, Ca, closed=True, weld_start=cap_start, weld_end=cap_end)

    if sleeve_end > 0.01:
        sl_list = [st for st in arm_prof if st[0] <= sleeve_end + 0.02]
        t_last = sl_list[-1][0]
        tuck_ring = (t_last - 0.03, sl_list[-1][1] * 0.86, sl_list[-1][2] * 0.86)
        sk_list = [tuck_ring] + [st for st in arm_prof if st[0] >= t_last - 0.005]
        add_arm_segment(sl_list, r_top, True, cap_start=True, cap_end=False)
        add_arm_segment(sk_list, r_skin, False, cap_start=True, cap_end=True)
    else:
        add_arm_segment(arm_prof, r_skin, False, cap_start=True, cap_end=True)

    kn_base = kn_end
    finger_len = J['y_knuckle'] - J['y_ftip']

    # Contiguous-knuckle oval-section relaxed curved fingers with soft rounded fingertips (zero fork/claw gaps!)
    if is_hi:
        f_specs = [
            (0.68, 0.93, 0.0052, 0.0061, -0.05),   # index
            (0.22, 1.03, 0.0054, 0.0063, -0.01),   # middle
            (-0.23, 0.96, 0.0052, 0.0060, 0.02),   # ring
            (-0.67, 0.78, 0.0046, 0.0054, 0.06),   # pinky
        ]
        for z_frac, l_mul, rx_f, rz_f, z_conv in f_specs:
            fz0 = kn_base.z + z_frac * palm_z_w * 0.80
            Pf, UVf, Wf = [], [], []
            for tf, rx_mul, rz_mul, curl_x in (
                (-0.14, 1.05, 1.12, 0.0005),
                (0.32, 0.96, 0.96, -0.0026),
                (0.68, 0.88, 0.86, -0.0074),
                (1.00, 0.74, 0.74, -0.0132),
            ):
                fy = kn_base.y - finger_len * l_mul * tf
                fx = kn_base.x + s * curl_x * H
                fz = fz0 + z_conv * palm_z_w * max(0.0, tf)
                rad_x = rx_f * H * rx_mul
                rad_z = rz_f * H * rz_mul
                wf_k = fsstep(0.0, 0.45, tf)
                w = blend_weights((f'hand_{side}', 1.0 - wf_k), (f'fingers_{side}', wf_k))
                rp, ruv = [], []
                for j in range(7):
                    ang = 2.0 * math.pi * (j / 6)
                    if j < 6:
                        rp.append(V(fx + rad_x * math.cos(ang), fy, fz + rad_z * math.sin(ang)))
                    ruv.append(r_skin.uv(0.3 + 0.4 * (j / 6), 0.05 + 0.1 * max(0.0, tf)))
                Pf.append(rp)
                UVf.append(ruv)
                Wf.append(w)
            mb.grid(Pf, UVf, Wf, (0.0, 0.0, 0.22, 0.0), closed=True, weld_start=True, weld_end=True)
    else:
        for z_frac, zw_m, l_mul in ((0.44, 0.46, 0.98), (-0.44, 0.44, 0.86)):
            fz0 = kn_base.z + z_frac * palm_z_w * 0.80
            Pf, UVf, Wf = [], [], []
            for tf, r_mul, curl_x in ((-0.12, 1.04, 0.0), (0.55, 0.90, -0.0055), (1.0, 0.74, -0.0125)):
                fy = kn_base.y - finger_len * l_mul * tf
                fx = kn_base.x + s * curl_x * H
                rx_g = 0.0054 * H * r_mul
                rz_g = palm_z_w * zw_m * r_mul
                wf_k = fsstep(0.0, 0.45, tf)
                rp, ruv = [], []
                for j in range(7):
                    ang = 2.0 * math.pi * (j / 6)
                    if j < 6:
                        rp.append(V(fx + rx_g * math.cos(ang), fy, fz0 + rz_g * math.sin(ang)))
                    ruv.append(r_skin.uv(0.3 + 0.4 * (j / 6), 0.05 + 0.1 * max(0.0, tf)))
                Pf.append(rp)
                UVf.append(ruv)
                Wf.append(blend_weights((f'hand_{side}', 1.0 - wf_k), (f'fingers_{side}', wf_k)))
            mb.grid(Pf, UVf, Wf, (0.0, 0.0, 0.22, 0.0), closed=True, weld_start=True, weld_end=True)

    # Opposable Thumb with smooth thenar web anchored into radial palm border
    th_base = Vector((wr.x, wr.y - palm_len * 0.34, wr.z + palm_z_w * 0.44))
    th_tip = Vector((wr.x - s * 0.004 * H, wr.y - palm_len * 1.04, wr.z + palm_z_w * 1.06))
    Pt, UVt, Wt = [], [], []
    n_tseg = 6 if is_hi else 5
    t_steps = ((0.0, 0.0080), (0.42, 0.0064), (0.78, 0.0054), (1.0, 0.0044)) if is_hi else ((0.0, 0.0078), (0.55, 0.0058), (1.0, 0.0044))
    for tt, tr0 in t_steps:
        tc = th_base.lerp(th_tip, tt)
        trad = tr0 * H
        rp, ruv = [], []
        for j in range(n_tseg + 1):
            ang = 2.0 * math.pi * (j / n_tseg)
            if j < n_tseg:
                rp.append(V(tc.x + trad * 0.88 * math.cos(ang), tc.y + trad * 0.55 * math.sin(ang), tc.z + trad * 0.92 * math.sin(ang)))
            ruv.append(r_skin.uv(0.2 + 0.3 * (j / n_tseg), 0.1 + 0.1 * tt))
        Pt.append(rp)
        UVt.append(ruv)
        Wt.append(blend_weights((f'hand_{side}', 1.0 - 0.45 * tt), (f'fingers_{side}', 0.45 * tt)))
    mb.grid(Pt, UVt, Wt, (0.0, 0.0, 0.22, 0.0), closed=True, weld_start=True, weld_end=True)


def build_leg_and_foot(mb, cfg, J, side, s, r_skin, r_short, is_hi):
    H = J['H']
    bld = cfg['build']
    nj = 16 if is_hi else 8
    hip = Vector((s * J['hip_x'], J['y_hip'], -0.004 * H))
    kn = Vector((s * J['hip_x'] * 0.96, J['y_knee'], 0.006 * H))
    ank = Vector((s * J['hip_x'] * 0.92, J['y_ankle'], -0.012 * H))
    fx_c = ank.x + s * 0.002 * H

    # 1. Concentric Boardshorts / Swim Shorts Leg Sleeve with generous radial drape clearance & thigh-aligned weights!
    sh_len = cfg['short_len']
    nj_sh = nj
    short_st = [
        (-0.07, 0.038, 0.042, 0.00),
        (0.02, 0.052, 0.058, 0.02),
        (sh_len * 0.42, 0.053, 0.058, 0.14),
        (sh_len * 0.78, 0.053, 0.057, 0.45),
        (sh_len, 0.052, 0.056, 1.00),
        (sh_len - 0.026, 0.033, 0.035, 0.35),
    ]
    if not is_hi:
        short_st = [short_st[0], short_st[1], short_st[3], short_st[4], short_st[5]]

    Psh, UVsh, Wsh, Csh = [], [], [], []
    for idx_s, (tl, rx0, rz0, hem_k) in enumerate(short_st):
        c = hip + (kn - hip) * (tl / 0.50)
        rx = rx0 * H * bld
        rz = rz0 * H * bld
        w_pel = fsstep(0.15, -0.05, tl) * 0.86
        w_hem = hem_k * 0.16 * (1.0 - w_pel)
        w_th = max(0.0, 1.0 - w_pel - w_hem)
        w = blend_weights(('pelvis', w_pel), (f'thigh_{side}', w_th), (f'hem_{side}', w_hem))
        rp, ruv = [], []
        for j in range(nj_sh + 1):
            ang = 2.0 * math.pi * (j / nj_sh)
            if j < nj_sh:
                ca, sa = math.cos(ang), math.sin(ang)
                hem_lift = (0.007 * H * hem_k * max(0.0, s * ca)) if sh_len < 0.30 else 0.0
                rp.append(V(c.x + rx * ca, c.y + hem_lift, c.z + rz * sa))
            ruv.append(r_short.uv(j / nj_sh, idx_s / max(1, len(short_st) - 1)))
        Psh.append(rp)
        UVsh.append(ruv)
        Wsh.append(w)
        Csh.append((hem_k * 0.55, 0.0, 0.38 + 0.25 * hem_k, 0.0))
    mb.grid(Psh, UVsh, Wsh, Csh, closed=True, weld_start=True, weld_end=True)

    # 2. ONE Seamless Continuous Anatomical Leg -> Ankle -> Sculpted Heel -> Arched Sole -> Forefoot Loft!
    # Bare leg starts tucked & tapered JUST INSIDE the shorts cuff (tl_root = sh_len - 0.065) so thigh skin can NEVER poke through shorts!
    tl_root = max(0.10, sh_len - 0.065)
    tl_cuff = sh_len - 0.010
    tl_below = min(0.45, sh_len + 0.045)
    thigh_rx_below = lerp(0.041, 0.034, clamp((tl_below - 0.22) / 0.24, 0.0, 1.0))
    thigh_ra_below = thigh_rx_below + 0.002
    thigh_rp_below = thigh_rx_below + 0.003

    leg_foot_st = [
        ('leg', tl_root, 0.026, 0.027, 0.028, 0.0, 0.000, 0.0, 0.0),                        # tapered root tucked inside shorts
        ('leg', tl_cuff, 0.036, 0.038, 0.039, 0.0, 0.001, 0.0, 0.0),                        # emerging cleanly inside 0.052 cuff
        ('leg', tl_below, thigh_rx_below, thigh_ra_below, thigh_rp_below, 0.0, 0.002, 0.0, 0.0),
    ]
    if tl_below < 0.41:
        leg_foot_st.append(('leg', 0.43, 0.034, 0.036, 0.036, 0.0, 0.0025, 0.0, 0.0))
    leg_foot_st.extend([
        ('leg', 0.48, 0.032, 0.034, 0.033, 0.0, 0.003, 0.0, 0.0),   # above knee
        ('leg', 0.51, 0.032, 0.035, 0.033, 0.0, 0.004, 0.0, 0.0),   # patella / knee joint
        ('leg', 0.58, 0.029, 0.030, 0.032, 0.0, 0.001, 0.0, 0.0),   # upper shin
        ('leg', 0.67, 0.034, 0.032, 0.042, 0.0, -0.004, 0.0, 0.0),  # gastrocnemius calf belly
        ('leg', 0.79, 0.029, 0.028, 0.036, 0.0, -0.004, 0.0, 0.0),  # lower calf taper
        ('leg', 0.91, 0.021, 0.022, 0.025, 0.0, -0.003, 0.0, 0.0),  # Achilles tendon
        ('leg', 0.98, 0.022, 0.023, 0.025, 0.0, -0.001, 0.14, 0.0), # ankle malleoli
        ('foot', 1.04, 0.021, 0.024, 0.031, 0.031, -0.002, 0.62, 0.00),  # ankle-to-heel bend (calcaneus)
        ('foot', 1.10, 0.021, 0.023, 0.024, 0.019, 0.014, 1.18, 0.00),   # talus instep & plantar heel pad
        ('foot', 1.16, 0.023, 0.019, 0.019, 0.016, 0.038, 1.50, 0.06),   # medial arch / midfoot
        ('foot', 1.22, 0.027, 0.013, 0.013, 0.012, 0.068, 1.5708, 0.32), # forefoot widen
        ('foot', 1.28, 0.027, 0.010, 0.010, 0.009, 0.090, 1.5708, 0.68), # metatarsal ball
        ('foot', 1.32, 0.024, 0.007, 0.007, 0.007, 0.098, 1.5708, 0.88), # toe base cap
    ])
    if not is_hi:
        n_all = len(leg_foot_st)
        leg_foot_st = [leg_foot_st[0], leg_foot_st[1], leg_foot_st[2]] + [
            leg_foot_st[n_all - k] for k in (12, 10, 8, 7, 6, 4, 2, 1)
        ]

    Pl, UVl, Wl, Cl = [], [], [], []
    n_lf = len(leg_foot_st)
    for idx_l, (mode, tl, rx0, r_ant0, r_post0, yf0, zf0, pitch, w_toe) in enumerate(leg_foot_st):
        if mode == 'leg':
            if tl <= 0.50:
                c = hip.lerp(kn, clamp(tl / 0.50, 0.0, 1.0))
            else:
                c = kn.lerp(ank, clamp((tl - 0.50) / 0.50, 0.0, 1.0))
            cx, cy, cz = c.x, c.y, c.z + zf0 * H
            rx = rx0 * H * bld
            r_ant = r_ant0 * H * bld
            r_post = r_post0 * H * bld
        else:
            cx = fx_c
            cy = yf0 * H
            cz = ank.z + zf0 * H
            rx = rx0 * H * (0.95 + 0.05 * bld)
            r_ant = r_ant0 * H
            r_post = r_post0 * H

        sp, cp = math.sin(pitch), math.cos(pitch)
        w_to = w_toe
        w_fo = fsstep(0.95, 1.08, tl) * (1.0 - w_to)
        w_shn = fsstep(0.45, 0.56, tl) * max(0.0, 1.0 - w_fo - w_to)
        w_thg = max(0.0, 1.0 - w_shn - w_fo - w_to)
        wet_leg = clamp(fsstep(0.54, 0.92, tl), 0.0, 1.0)

        rp, ruv = [], []
        v_uv = 0.35 + 0.62 * (idx_l / max(1, n_lf - 1))
        for j in range(nj + 1):
            ang = 2.0 * math.pi * (j / nj)
            if j < nj:
                ca, sa = math.cos(ang), math.sin(ang)
                rad_s = r_ant if sa >= 0.0 else r_post
                patella = (0.0035 * H * math.exp(-((tl - 0.51) / 0.035) ** 2)) if (mode == 'leg' and sa > 0.35) else 0.0
                heel_bulge = (-0.009 * H * (-sa) ** 1.4) if (1.00 < tl < 1.13 and sa < -0.1) else 0.0
                px = cx + rx * ca
                py = cy + (rad_s * sa) * sp
                pz = cz + (rad_s * sa + patella) * cp + heel_bulge
                if mode == 'foot' and sa < 0.0:
                    arch = (0.0045 * H * max(0.0, -s * ca)) if (1.12 < tl < 1.23) else 0.0
                    py = max(0.001 * H + arch, py)
                rp.append(V(px, py, pz))
            ruv.append(r_skin.uv(j / nj, v_uv))
        Pl.append(rp)
        UVl.append(ruv)
        Wl.append(blend_weights((f'thigh_{side}', w_thg), (f'shin_{side}', w_shn), (f'foot_{side}', w_fo), (f'toes_{side}', w_to)))
        Cl.append((0.0, 0.0, wet_leg, 0.0))
    mb.grid(Pl, UVl, Wl, Cl, closed=True, weld_start=True, weld_end=True)

    # 3. Five Articulated Bare Toes (High) / Two Grouped Toe Clusters (Low)
    z_t0 = ank.z + 0.094 * H
    if is_hi:
        toe_specs = [
            (-0.68, 0.028, 0.0072, 0.0062),
            (-0.24, 0.026, 0.0048, 0.0050),
            (0.10, 0.023, 0.0046, 0.0048),
            (0.42, 0.019, 0.0044, 0.0045),
            (0.72, 0.015, 0.0042, 0.0042),
        ]
        for lat_f, t_len, tr_x, tr_y in toe_specs:
            tx0 = fx_c + s * lat_f * (0.024 * H)
            Pto, UVto = [], []
            for tt, rm in ((-0.10, 1.0), (0.50, 0.92), (1.0, 0.62)):
                tz = z_t0 + t_len * H * tt
                ty = 0.0062 * H * (1.0 - 0.18 * max(0.0, tt))
                rp, ruv = [], []
                for j in range(7):
                    ang = 2.0 * math.pi * (j / 6)
                    if j < 6:
                        py = max(0.0008 * H, ty + tr_y * H * rm * math.sin(ang))
                        rp.append(V(tx0 + tr_x * H * rm * math.cos(ang), py, tz))
                    ruv.append(r_skin.uv(0.3 + 0.3 * (j / 6), 0.92 + 0.06 * max(0.0, tt)))
                Pto.append(rp)
                UVto.append(ruv)
            mb.grid(Pto, UVto, f'toes_{side}', (0.0, 0.0, 1.0, 0.0), closed=True, weld_start=True, weld_end=True)
    else:
        for lat_f, t_len, tr_x, tr_y in ((-0.62, 0.027, 0.0076, 0.0062), (0.28, 0.021, 0.0145, 0.0052)):
            tx0 = fx_c + s * lat_f * (0.023 * H)
            Pto, UVto = [], []
            for tt, rm in ((-0.10, 1.0), (1.0, 0.65)):
                tz = z_t0 + t_len * H * tt
                ty = 0.006 * H
                rp, ruv = [], []
                for j in range(7):
                    ang = 2.0 * math.pi * (j / 6)
                    if j < 6:
                        py = max(0.0008 * H, ty + tr_y * H * rm * math.sin(ang))
                        rp.append(V(tx0 + tr_x * H * rm * math.cos(ang), py, tz))
                    ruv.append(r_skin.uv(0.3 + 0.3 * (j / 6), 0.92 + 0.06 * max(0.0, tt)))
                Pto.append(rp)
                UVto.append(ruv)
            mb.grid(Pto, UVto, f'toes_{side}', (0.0, 0.0, 1.0, 0.0), closed=True, weld_start=True, weld_end=True)


# ----------------------------------------------------------------------------- Four Distinct Teardrop Skimboards
def board_half_width(u):
    if u >= 0.999 or u <= 0.001:
        return 0.0
    nose_taper = (1.0 - u) ** 0.64
    tail_taper = (u ** 0.42) * (0.82 + 0.18 * fsstep(0.0, 0.25, u))
    bulge = 1.0 + 0.06 * math.sin(u * math.pi)
    raw = nose_taper * tail_taper * bulge
    return min(1.0, raw / 0.548)


def board_rocker(u):
    nose = 0.048 * (max(0.0, (u - 0.54) / 0.46) ** 2.15)
    tail = 0.010 * (max(0.0, (0.24 - u) / 0.24) ** 2.0)
    return nose + tail


def build_skimboard_mesh(idx, cfg, mat, lod='hi'):
    is_hi = (lod == 'hi')
    mb = SkinnedBuilder()
    L = cfg['board_len']
    W = cfg['board_w']
    T = 0.018
    r_bd = R_BOARD[idx]

    ni = 34 if is_hi else 16
    ring_angles = (
        [k * (2.0 * math.pi / 16) for k in range(16)]
        if is_hi else
        [k * (2.0 * math.pi / 8) for k in range(8)]
    )
    nj = len(ring_angles)

    Pb, UVb = [], []
    for i in range(ni):
        u = i / (ni - 1)
        z = (u - 0.5) * L
        hw = 0.5 * W * board_half_width(u)
        rock = board_rocker(u)
        thick = T * (0.35 + 0.65 * math.sin(clamp(u, 0.02, 0.98) * math.pi) ** 0.35)
        rp, ruv = [], []
        for j in range(nj + 1):
            ang = ring_angles[j % nj]
            ca, sa = math.cos(ang), math.sin(ang)
            if j < nj:
                x = hw * math.copysign(abs(ca) ** 0.86, ca)
                if sa >= 0:
                    y_local = 0.5 * thick * (1.0 + 0.92 * (sa ** 0.65))
                else:
                    y_local = 0.5 * thick * (1.0 - 1.0 * ((-sa) ** 0.55))
                rp.append(V(x, rock + y_local, z))
            u_tex = clamp(0.5 - 0.46 * (hw / (0.5 * W + 1e-6)) * ca, 0.02, 0.98)
            ruv.append(r_bd.uv(u_tex, u))
        Pb.append(rp)
        UVb.append(ruv)
    mb.grid(Pb, UVb, 'board', (0.0, 0.0, 0.85, 0.0), closed=True, weld_start=True, weld_end=True)

    # Symmetric 3D dark EVA rear traction pad + tail kick wedge (open sheet skirted cleanly onto top deck!)
    def add_deck_pad(u0, u1, w_scale, ni_p, nj_p, has_kick=True):
        Pp, UVp = [], []
        for i in range(ni_p):
            tp = i / (ni_p - 1)
            u = lerp(u0, u1, tp)
            z = (u - 0.5) * L
            rock = board_rocker(u)
            thick = T * (0.35 + 0.65 * math.sin(u * math.pi) ** 0.35)
            deck_y = rock + thick * 0.96
            edge_v = (i == 0 or i == ni_p - 1)
            kick = (0.015 * max(0.0, (0.22 - tp) / 0.22) ** 1.4) if (has_kick and not edge_v) else 0.0
            pw = 0.5 * W * board_half_width(u) * w_scale * (0.82 + 0.18 * math.sin(tp * math.pi * 0.85))
            rp, ruv = [], []
            for j in range(nj_p):
                uf = j / (nj_p - 1)  # 0 = right edge (-X), 1 = left edge (+X), 100% symmetric!
                lat = (uf - 0.5) * 2.0
                edge_u = (j == 0 or j == nj_p - 1)
                bevel = 0.0 if (edge_v or edge_u) else 1.0
                arch = (0.004 * math.exp(-((lat / 0.24) ** 2)) * bevel) if (is_hi and has_kick) else 0.0
                py = deck_y + bevel * (0.0038 + kick) + arch
                rp.append(V(lat * pw, py, z))
                ruv.append(R_EVA.uv(uf, tp))
            Pp.append(rp)
            UVp.append(ruv)
        # Note: open grid (closed=False), ensure +Y upward normal!
        mb.grid(Pp, UVp, 'board', (0.0, 0.0, 0.12, 0.0), closed=False, flip=True)

    add_deck_pad(0.075, 0.355, 0.74, 9 if is_hi else 5, 9 if is_hi else 5, has_kick=True)
    if idx in (0, 2) and is_hi:
        add_deck_pad(0.41, 0.61, 0.18, 5, 5, has_kick=False)

    return mb.to_object(f'board_{idx}_{lod}', mat, skinned=False), mb.tri_count()


# ----------------------------------------------------------------------------- Vectorized NumPy PBR Atlas Painter
def hash_noise(u, v, freq_u, freq_v, seed=1.0):
    # Smooth tileable multi-harmonic procedural detail for fabric weaves, wood grain, skin pores
    a = np.sin(u * freq_u + seed * 3.17) * np.cos(v * freq_v - seed * 1.91)
    b = np.sin((u * 0.7 + v * 0.6) * freq_u * 1.73 + seed * 5.1)
    c = np.cos((u * 0.5 - v * 0.8) * freq_v * 2.41 - seed * 2.7)
    return 0.5 + 0.22 * a + 0.16 * b + 0.12 * c


def paint_rect(base, height, rough, ao, rect, fn):
    x0, y0, w, h = rect.x, rect.y, rect.w, rect.h
    # Pixel coords within rect including padding bleed!
    yy, xx = np.mgrid[0:h, 0:w]
    pad = rect.pad
    u = np.clip((xx - pad) / max(1.0, w - 2 * pad), 0.0, 1.0)
    v = np.clip(1.0 - (yy - pad) / max(1.0, h - 2 * pad), 0.0, 1.0)
    c_rgb, h_val, r_val, ao_val = fn(u, v)
    base[y0:y0 + h, x0:x0 + w] = np.clip(c_rgb, 0.0, 1.0)
    height[y0:y0 + h, x0:x0 + w] = h_val
    rough[y0:y0 + h, x0:x0 + w] = np.clip(r_val, 0.04, 1.0)
    ao[y0:y0 + h, x0:x0 + w] = np.clip(ao_val, 0.1, 1.0)


def build_pbr_atlas():
    S = TEX_SIZE
    base = np.full((S, S, 3), 0.5, dtype=np.float32)
    height = np.full((S, S), 0.5, dtype=np.float32)
    rough = np.full((S, S), 0.65, dtype=np.float32)
    ao = np.ones((S, S), dtype=np.float32)

    for idx, cfg in enumerate(RIDERS):
        sk = np.array(cfg['skin_rgb'], dtype=np.float32)
        tn = np.array(cfg['skin_tan'], dtype=np.float32)
        hr = np.array(cfg['hair_rgb'], dtype=np.float32)
        ir = np.array(cfg['iris_rgb'], dtype=np.float32)
        tp = np.array(cfg['top_rgb'], dtype=np.float32)
        sh = np.array(cfg['short_rgb'], dtype=np.float32)
        bd1 = np.array(cfg['board_rgb'], dtype=np.float32)
        bd2 = np.array(cfg['board_rgb2'], dtype=np.float32)

        # 1. Face Atlas (exact registration with 3D head u_az, v_el!)
        def fn_face(u, v, sk=sk, tn=tn, hr=hr, sex=cfg['sex'], idx=idx):
            c = np.broadcast_to(sk, u.shape + (3,)).copy()
            # Natural coastal sun warmth across nose bridge, cheekbones, and forehead
            sun_mask = np.exp(-(((v - 0.54) / 0.16) ** 2)) * np.exp(-(((u - 0.5) / 0.24) ** 2))
            warm = np.array([1.05, 0.87, 0.78], dtype=np.float32)
            c = c * (1.0 - 0.22 * sun_mask[..., None]) + (tn * warm)[None, None, :] * (0.22 * sun_mask[..., None])

            # Subtle pore / skin micro-variation
            pore = hash_noise(u, v, 95.0, 110.0, idx + 1.0)
            c *= (0.96 + 0.08 * pore)[..., None]

            # Orbital eye-socket, upper lid crease, dark lash line & arched brows registered to u = 0.5 +- 0.064, v = 0.535
            orb = np.zeros_like(u)
            lash = np.zeros_like(u)
            crease = np.zeros_like(u)
            brow_m = np.zeros_like(u)
            for es in (-1.0, 1.0):
                uc = 0.5 + es * 0.064
                du = (u - uc) / 0.038
                dv = (v - 0.542) / 0.040
                orb += np.exp(-(du * du + dv * dv))
                lash += np.exp(-(((u - uc) / 0.032) ** 2 + ((v - 0.565) / 0.009) ** 2))
                lash += 0.42 * np.exp(-(((u - uc) / 0.028) ** 2 + ((v - 0.518) / 0.008) ** 2))
                crease += np.exp(-(((u - uc) / 0.034) ** 2 + ((v - 0.580) / 0.007) ** 2))
                arch_v = 0.614 + 0.011 * np.sin((u - uc) * es * 30.0)
                bw_thick = 0.014 if sex == 'M' else 0.0115
                brow_m += np.exp(-(((u - uc) / 0.041) ** 2 + ((v - arch_v) / bw_thick) ** 2))

            c *= (1.0 - 0.21 * np.clip(orb, 0.0, 1.0) - 0.22 * np.clip(crease, 0.0, 1.0))[..., None]
            # Natural brow pigment: even sun-bleached blonde surfers retain readable taupe-chestnut brows!
            brow_col = np.minimum(hr * 0.62 + np.array([0.04, 0.03, 0.02], dtype=np.float32), sk * 0.44)
            bm = np.clip(brow_m, 0.0, 1.0)[..., None]
            c = c * (1.0 - 0.88 * bm) + brow_col[None, None, :] * (0.88 * bm)
            lash_col = np.array([0.10, 0.07, 0.055], dtype=np.float32)
            lm = np.clip(lash, 0.0, 1.0)[..., None]
            c = c * (1.0 - 0.84 * lm) + lash_col[None, None, :] * (0.84 * lm)

            # Nostril shading, alar crease & soft nose bridge highlight
            nost = np.exp(-(((u - 0.482) / 0.010) ** 2 + ((v - 0.405) / 0.011) ** 2)) + \
                   np.exp(-(((u - 0.518) / 0.010) ** 2 + ((v - 0.405) / 0.011) ** 2))
            alar_sh = np.exp(-(((np.abs(u - 0.5) - 0.034) / 0.010) ** 2 + ((v - 0.412) / 0.020) ** 2))
            bridge_hi = np.exp(-(((u - 0.5) / 0.018) ** 2)) * sstep(0.41, 0.47, v) * sstep(0.60, 0.53, v)
            c *= (1.0 - 0.52 * np.clip(nost, 0.0, 1.0) - 0.14 * alar_sh + 0.06 * bridge_hi)[..., None]

            # Natural coastal lips + mouth commissure & corners (v ~ 0.285..0.325)
            m_lat = np.exp(-(((u - 0.5) / 0.048) ** 2))
            lips = np.exp(-(((v - 0.304) / 0.024) ** 2)) * m_lat
            cleft = np.exp(-(((v - 0.303) / 0.0065) ** 2)) * np.exp(-(((u - 0.5) / 0.043) ** 2))
            corners = np.exp(-(((np.abs(u - 0.5) - 0.038) / 0.009) ** 2 + ((v - 0.304) / 0.010) ** 2))
            lip_rgb = sk * np.array([0.86, 0.54, 0.52], dtype=np.float32)
            lk = np.clip(lips * 0.78, 0.0, 1.0)[..., None]
            c = c * (1.0 - lk) + lip_rgb[None, None, :] * lk
            c *= (1.0 - 0.50 * np.clip(cleft, 0.0, 1.0) - 0.28 * corners)[..., None]

            # Soft submental under-chin shadow so rounded jawline separates cleanly from throat
            submental = sstep(0.13, 0.02, v) * np.exp(-(((u - 0.5) / 0.24) ** 2))
            c *= (1.0 - 0.16 * submental)[..., None]

            # Subtle stubble shadow on Rider 2 (24yo male)
            if idx == 2:
                jaw_st = sstep(0.35, 0.16, v) * sstep(0.06, 0.14, v) * np.exp(-(((u - 0.5) / 0.15) ** 2)) * pore
                c *= (1.0 - 0.12 * jaw_st)[..., None]

            h_map = 0.5 + 0.05 * pore + 0.10 * brow_m - 0.12 * cleft - 0.14 * nost - 0.06 * crease
            r_map = 0.44 - 0.08 * bridge_hi - 0.12 * lips + 0.16 * brow_m
            ao_map = 1.0 - 0.22 * orb - 0.45 * nost - 0.32 * cleft - 0.20 * submental - 0.16 * corners
            return c, h_map, r_map, ao_map

        paint_rect(base, height, rough, ao, R_FACE[idx], fn_face)

        # 2. Eyeball Atlas (warm sclera, limbal ring, radial iris fibers, dark pupil, almond eyelid AO)
        def fn_eye(u, v, ir=ir, sk=sk):
            dx = (u - 0.5) / 0.46
            dy = (v - 0.5) / 0.46
            r = np.sqrt(dx * dx + dy * dy)
            ang = np.arctan2(dy, dx)
            sclera = np.array([0.90, 0.87, 0.84], dtype=np.float32)[None, None, :] * (0.90 + 0.10 * (1.0 - np.clip(r, 0.0, 1.0)))[..., None]
            fib = 0.82 + 0.28 * np.sin(ang * 22.0 + r * 8.0) * np.cos(ang * 13.0)
            iris_c = ir[None, None, :] * fib[..., None]
            limbal = sstep(0.38, 0.49, r) * sstep(0.56, 0.47, r)
            iris_c *= (1.0 - 0.55 * limbal)[..., None]
            iris_mask = sstep(0.53, 0.46, r)[..., None]
            pupil_mask = sstep(0.23, 0.17, r)[..., None]
            c = sclera * (1.0 - iris_mask) + iris_c * iris_mask
            c = c * (1.0 - pupil_mask) + np.array([0.02, 0.02, 0.025], dtype=np.float32) * pupil_mask
            # Almond palpebral shadow at top & outer rim so sclera never reads as a round white disc
            lid_ao = (1.0 - 0.36 * sstep(0.10, 0.72, dy)) * (1.0 - 0.24 * sstep(0.68, 1.0, r))
            c *= lid_ao[..., None]
            rim_skin = sstep(0.84, 1.02, r)[..., None]
            c = c * (1.0 - rim_skin) + (sk * 0.72)[None, None, :] * rim_skin
            return c, np.full_like(u, 0.5), np.full_like(u, 0.08), lid_ao

        paint_rect(base, height, rough, ao, R_EYE[idx], fn_eye)

        # 3. Body Skin Atlas (tan gradient, muscle definition, lighter palms/soles, wet lower-leg sheen)
        def fn_skin(u, v, sk=sk, tn=tn, sex=cfg['sex'], top_t=cfg['top_type'], idx=idx):
            pore = hash_noise(u, v, 80.0, 80.0, idx + 4.0)
            # Outer/dorsal side slightly more sun-tanned than inner arm/palm/sole
            sun = 0.5 + 0.5 * np.cos((u - 0.5) * 2.0 * math.pi)
            c = (sk[None, None, :] * (1.0 - 0.35 * sun[..., None]) + tn[None, None, :] * (0.35 * sun[..., None]))
            c *= (0.95 + 0.09 * pore)[..., None]
            # Lighter palm (v < 0.22) and sole/toes (v > 0.88)
            palm_sole = sstep(0.22, 0.08, v) * 0.16 + sstep(0.88, 0.98, v) * 0.12
            c = c + palm_sole[..., None] * np.array([0.14, 0.11, 0.09], dtype=np.float32)
            # Bare torso anatomical shading for shirtless Rider 2 (pectoral & linea alba subtle relief)
            h_map = 0.5 + 0.05 * pore
            ao_map = np.ones_like(u)
            if top_t == 'bare':
                front = np.exp(-(((u - 0.5) / 0.18) ** 2))
                linea = np.exp(-(((u - 0.5) / 0.018) ** 2)) * sstep(0.15, 0.35, v) * sstep(0.85, 0.65, v)
                pec_under = np.exp(-(((v - 0.56) / 0.04) ** 2)) * front * (1.0 - np.exp(-(((u - 0.5) / 0.03) ** 2)))
                ao_map -= 0.16 * linea + 0.18 * pec_under
                h_map -= 0.08 * linea + 0.08 * pec_under
                c *= ao_map[..., None]
            # Wet lower legs & bare feet (v > 0.65 in leg UV space): lower roughness & richer wet skin tone!
            wet_k = sstep(0.62, 0.86, v)
            c *= (1.0 - 0.10 * wet_k)[..., None]
            r_map = 0.48 - 0.28 * wet_k + 0.04 * pore
            return c, h_map, r_map, ao_map

        paint_rect(base, height, rough, ao, R_SKIN[idx], fn_skin)

        # 4. Rash Guard Top Fabric (NO logos, brands, or text! Pure knit weave, raglan seam & wet fold relief)
        def fn_top(u, v, tp=tp, idx=idx):
            knit = hash_noise(u, v, 190.0, 190.0, idx + 10.0)
            heather = hash_noise(u, v, 420.0, 120.0, idx + 15.0)
            folds = np.sin(u * 12.0 * math.pi + np.sin(v * 7.0) * 1.8) * np.exp(-(((v - 0.35) / 0.28) ** 2))
            # Raglan shoulder seam & collar rib
            collar = sstep(0.88, 0.96, v)
            seam = np.exp(-(((u - 0.26) / 0.009) ** 2)) + np.exp(-(((u - 0.74) / 0.009) ** 2))
            c = tp[None, None, :] * (0.90 + 0.12 * knit + 0.07 * heather + 0.04 * folds)[..., None]
            c *= (1.0 - 0.12 * collar - 0.10 * np.clip(seam, 0.0, 1.0))[..., None]
            # Damp lower hem darkening from sea spray
            damp_hem = sstep(0.28, 0.02, v)
            c *= (1.0 - 0.18 * damp_hem)[..., None]
            h_map = 0.5 + 0.12 * knit + 0.16 * folds - 0.14 * seam + 0.10 * collar
            r_map = 0.52 - 0.18 * damp_hem + 0.06 * knit
            ao_map = 1.0 - 0.15 * np.clip(-folds, 0.0, 1.0) - 0.12 * np.clip(seam, 0.0, 1.0)
            return c, h_map, r_map, ao_map

        paint_rect(base, height, rough, ao, R_TOP[idx], fn_top)

        # 5. Boardshorts / Athletic Swim Shorts (woven micro-ripstop, optional coastal stripes, hem stitching, wet hem)
        def fn_short(u, v, sh=sh, stripe=cfg['short_stripe'], idx=idx):
            weave = hash_noise(u, v, 210.0, 210.0, idx + 21.0)
            creases = np.sin(u * 10.0 * math.pi + v * 3.0) * 0.5 + np.cos(u * 16.0 * math.pi - v * 4.0) * 0.5
            c = sh[None, None, :] * (0.92 + 0.12 * weave + 0.05 * creases)[..., None]
            if stripe is not None:
                st_col = np.array(stripe, dtype=np.float32)[None, None, :]
                band = sstep(0.35, 0.38, np.mod(v * 3.5, 1.0)) * sstep(0.66, 0.63, np.mod(v * 3.5, 1.0))
                c = c * (1.0 - 0.75 * band[..., None]) + st_col * (0.75 * band[..., None])
            # Waistband at v < 0.14, side outseam at u = 0.25/0.75, wet lower hem at v > 0.68
            wb = sstep(0.14, 0.10, v)
            outseam = np.exp(-(((u - 0.25) / 0.008) ** 2)) + np.exp(-(((u - 0.75) / 0.008) ** 2))
            wet_hem = sstep(0.58, 0.88, v)
            c *= (1.0 - 0.15 * wb - 0.12 * np.clip(outseam, 0.0, 1.0) - 0.24 * wet_hem)[..., None]
            h_map = 0.5 + 0.10 * weave + 0.16 * creases - 0.15 * outseam + 0.12 * wb
            r_map = 0.66 - 0.32 * wet_hem + 0.05 * weave
            ao_map = 1.0 - 0.16 * np.clip(-creases, 0.0, 1.0) - 0.14 * np.clip(outseam, 0.0, 1.0)
            return c, h_map, r_map, ao_map

        paint_rect(base, height, rough, ao, R_SHORT[idx], fn_short)

        # 6. Hair Strand Texture (wet surf sheen + strand directional normal relief + hair tie for ponytail)
        def fn_hair(u, v, hr=hr, ht=cfg['hair_type'], idx=idx):
            strands = np.sin(u * 150.0 + np.sin(v * 18.0) * 1.5) * 0.5 + np.cos(u * 290.0 - v * 12.0) * 0.5
            hi_sun = sstep(0.25, 0.85, v) * (0.14 if ht == 'ponytail' else 0.06)
            c = hr[None, None, :] * (0.82 + 0.26 * (0.5 + 0.5 * strands) + hi_sun)[..., None]
            if ht == 'ponytail':
                # Dark elastic hair tie near root v in [0.06, 0.16]
                tie = sstep(0.05, 0.07, v) * sstep(0.17, 0.15, v)
                c = c * (1.0 - tie[..., None]) + np.array([0.08, 0.08, 0.09], dtype=np.float32) * tie[..., None]
            h_map = 0.5 + 0.24 * strands
            r_map = 0.34 + 0.14 * (0.5 + 0.5 * strands)  # damp coastal hair sheen
            ao_map = 0.82 + 0.18 * (0.5 + 0.5 * strands)
            return c, h_map, r_map, ao_map

        paint_rect(base, height, rough, ao, R_HAIR[idx], fn_hair)

        # 7. Four Distinct Skimboards (natural wood-grain planks, seafoam resin, sand stringer, slate swirl; NO text/logos!)
        def fn_board(u, v, style=cfg['board_style'], c1=bd1, c2=bd2, idx=idx):
            if style == 'wood':
                # Multi-plank longitudinal wood grain + annual ring cathedral waves
                plank_id = np.floor(u * 7.0)
                plank_seam = np.exp(-(((np.mod(u * 7.0, 1.0) - 0.5) ** 2) / 0.22))
                grain = np.sin(u * 185.0 + np.sin(v * 11.0 + plank_id * 1.7) * 2.8) * 0.5 + 0.5
                plank_tint = 0.5 + 0.5 * np.sin(plank_id * 2.3 + 0.7)
                mix_k = np.clip(0.35 * grain + 0.45 * plank_tint, 0.0, 1.0)[..., None]
                c = c1[None, None, :] * (1.0 - mix_k) + c2[None, None, :] * mix_k
                c *= (0.94 + 0.06 * plank_seam)[..., None]
                h_map = 0.5 + 0.07 * grain
                r_map = 0.20 + 0.05 * grain
            elif style == 'sand_stringer':
                # Warm sand fiberglass with dark hardwood center stringer & rail pinline
                swirl = hash_noise(u, v, 24.0, 16.0, idx + 30.0)
                stringer = np.exp(-(((u - 0.5) / 0.014) ** 2))
                c = c1[None, None, :] * (0.94 + 0.12 * swirl)[..., None]
                c = c * (1.0 - 0.88 * stringer[..., None]) + c2[None, None, :] * (0.88 * stringer[..., None])
                h_map = 0.5 + 0.03 * swirl
                r_map = np.full_like(u, 0.18)
            else:
                # Seafoam or coastal slate resin tint with subtle pale rail lap band
                resin = hash_noise(u, v, 18.0, 22.0, idx + 40.0)
                edge_dist = np.minimum(u, 1.0 - u)
                lap = sstep(0.11, 0.04, edge_dist)
                mix_k = np.clip(0.28 * resin + 0.55 * lap, 0.0, 1.0)[..., None]
                c = c1[None, None, :] * (1.0 - mix_k) + c2[None, None, :] * mix_k
                h_map = 0.5 + 0.03 * resin
                r_map = np.full_like(u, 0.19)
            return c, h_map, r_map, np.ones_like(u)

        paint_rect(base, height, rough, ao, R_BOARD[idx], fn_board)

    # 8. Diamond-Grooved Dark Charcoal EVA Rear Traction Pad
    def fn_eva(u, v):
        # Crisp diamond CNC traction grooves + 3-piece pad longitudinal channels
        d1 = np.abs(np.sin((u * 26.0 + v * 34.0) * math.pi))
        d2 = np.abs(np.sin((u * 26.0 - v * 34.0) * math.pi))
        diamond = sstep(0.18, 0.36, np.minimum(d1, d2))
        split_ch = 1.0 - 0.85 * (np.exp(-(((u - 0.34) / 0.014) ** 2)) + np.exp(-(((u - 0.66) / 0.014) ** 2)))
        pad_mask = diamond * split_ch
        c = np.array([0.075, 0.080, 0.088], dtype=np.float32)[None, None, :] * (0.68 + 0.42 * pad_mask)[..., None]
        h_map = 0.32 + 0.36 * pad_mask
        r_map = 0.82 - 0.10 * pad_mask
        ao_map = 0.62 + 0.38 * pad_mask
        return c, h_map, r_map, ao_map

    paint_rect(base, height, rough, ao, R_EVA, fn_eva)

    # Convert height map to tangent-space normal map (OpenGL +Y green up)
    strength = 2.4
    dx = np.zeros_like(height)
    dy = np.zeros_like(height)
    dx[:, 1:-1] = (height[:, 2:] - height[:, :-2]) * 0.5
    dy[1:-1, :] = (height[2:, :] - height[:-2, :]) * 0.5
    nx = -dx * strength
    ny = dy * strength  # height array row 0 is top of image; V goes bottom->top so +dH/dV = -dy
    nz = np.ones_like(height)
    inv_l = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    nrm = np.stack([0.5 + 0.5 * nx * inv_l, 0.5 + 0.5 * ny * inv_l, 0.5 + 0.5 * nz * inv_l], axis=-1)

    # glTF ORM packing: R = Occlusion, G = Roughness, B = Metallic (0.0)
    orm = np.stack([ao, rough, np.zeros_like(rough)], axis=-1)

    os.makedirs(SRC, exist_ok=True)
    img_base = save_image('skim_base', base, srgb=True)
    img_nrm = save_image('skim_normal', nrm, srgb=False)
    img_orm = save_image('skim_orm', orm, srgb=False)
    return img_base, img_nrm, img_orm


def save_image(name, rgb, srgb=True):
    h, w = rgb.shape[:2]
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[..., :3] = np.clip(rgb, 0.0, 1.0)
    img = bpy.data.images.new(name, width=w, height=h, alpha=False)
    img.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
    # Blender image pixels are bottom-to-top
    img.pixels.foreach_set(np.flipud(rgba).ravel())
    path = os.path.join(SRC, f'{name}.png')
    img.filepath_raw = path
    img.file_format = 'PNG'
    img.save()
    img.pack()
    return img


def make_gltf_material(name, img_base, img_nrm, img_orm):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    tb = nt.nodes.new('ShaderNodeTexImage')
    tb.image = img_base
    nt.links.new(tb.outputs['Color'], bsdf.inputs['Base Color'])

    tn = nt.nodes.new('ShaderNodeTexImage')
    tn.image = img_nrm
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(tn.outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])

    to = nt.nodes.new('ShaderNodeTexImage')
    to.image = img_orm
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(to.outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], bsdf.inputs['Roughness'])
    nt.links.new(sep.outputs['Blue'], bsdf.inputs['Metallic'])

    g = bpy.data.node_groups.get('glTF Material Output')
    if g is None:
        g = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        g.interface.new_socket(name='Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
        g.nodes.new('NodeGroupInput')
    grp = nt.nodes.new('ShaderNodeGroup')
    grp.node_tree = g
    nt.links.new(sep.outputs['Red'], grp.inputs['Occlusion'])
    mat.use_backface_culling = True
    return mat


# ----------------------------------------------------------------------------- Pose Helper for Blender Check Renders
def gltf_euler_to_blender_mat(rx, ry, rz):
    # Apply rotations in glTF character frame (+X left, +Y up, +Z fwd) mapped via B = Rx(+90) * G * Rx(-90)
    # Note V(x,y,z) = (x, -z, y) = Rx(-90) * (x,y,z)? Check: Rx(-90)*(0,1,0) = (0, 0, -1)? Wait:
    # M_v = [[1, 0, 0], [0, 0, -1], [0, 1, 0]].
    Mv = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))
    Gx = Matrix.Rotation(rx, 3, 'X')
    Gy = Matrix.Rotation(ry, 3, 'Y')
    Gz = Matrix.Rotation(rz, 3, 'Z')
    G = Gy @ Gx @ Gz
    return Mv @ G @ Mv.transposed()


def apply_check_pose(arm_ob, board_ob, phase_name, stance=1.0):
    # Reset pose
    for pb in arm_ob.pose.bones:
        pb.rotation_quaternion = Quaternion()
        pb.location = Vector((0, 0, 0))

    R_rest = {b.name: b.matrix_local.to_3x3() for b in arm_ob.data.bones}
    P_parent = {b.name: (b.parent.matrix_local.to_3x3() if b.parent else Matrix.Identity(3)) for b in arm_ob.data.bones}

    deltas = {}
    def set_b(bname, rx=0.0, ry=0.0, rz=0.0):
        deltas[bname] = gltf_euler_to_blender_mat(rx, ry, rz)

    if phase_name == 'run':
        set_b('pelvis', rx=0.14, ry=-0.18 * stance)
        set_b('spine', rx=0.14, ry=-0.10 * stance)
        set_b('chest', rx=0.10, ry=-0.08 * stance)
        set_b('head', rx=-0.22, ry=0.30 * stance)
        set_b('hair_a', rx=0.18)
        set_b('hair_b', rx=0.14)
        set_b('thigh_L', rx=-0.75)
        set_b('shin_L', rx=0.85)
        set_b('foot_L', rx=0.15)
        set_b('thigh_R', rx=0.52)
        set_b('shin_R', rx=0.45)
        set_b('foot_R', rx=0.35)
        set_b('clavicle_R', rx=0.04, rz=-0.08)
        set_b('upper_arm_R', rx=0.22, rz=-0.42)
        set_b('forearm_R', rx=-0.68, rz=0.20)
        set_b('fingers_R', rz=0.85)
        set_b('clavicle_L', rx=-0.14, rz=-0.06)
        set_b('upper_arm_L', rx=-0.76, ry=0.34, rz=-0.46)
        set_b('forearm_L', rx=-0.64, ry=0.22, rz=-0.30)
        set_b('fingers_L', rz=-0.82)
        if board_ob:
            board_ob.location = arm_ob.location + V(-0.465, 0.895, 0.40)
            board_ob.rotation_euler = gltf_euler_to_blender_mat(-0.14, 0.14, 0.70).to_euler()

    elif phase_name == 'glide':
        sy = 1.16 * stance
        set_b('pelvis', rx=0.12, ry=sy, rz=-0.05 * stance)
        set_b('spine', rx=0.16, ry=-0.18 * stance)
        set_b('chest', rx=0.14, ry=-0.22 * stance)
        set_b('head', rx=-0.22, ry=-0.56 * stance)
        set_b('hair_a', rx=0.14, rz=0.12 * stance)
        set_b('hair_b', rx=0.12, rz=0.10 * stance)
        set_b('thigh_L', rx=-0.62, rz=0.22)
        set_b('shin_L', rx=0.74)
        set_b('foot_L', rx=-0.12)
        set_b('thigh_R', rx=-0.58, rz=-0.22)
        set_b('shin_R', rx=0.70)
        set_b('foot_R', rx=-0.12)
        arm_ob.pose.bones['pelvis'].location = R_rest['pelvis'].inverted() @ V(0, -0.062, 0)
        set_b('clavicle_L', rx=-0.08, rz=0.18)
        set_b('upper_arm_L', rx=-0.35, rz=0.68)
        set_b('forearm_L', rx=-0.40, rz=0.14)
        set_b('clavicle_R', rx=0.05, rz=-0.17)
        set_b('upper_arm_R', rx=0.24, rz=-0.64)
        set_b('forearm_R', rx=-0.36, rz=-0.14)
        if board_ob:
            board_ob.location = arm_ob.location + V(0, 0.0, 0.03)
            board_ob.rotation_euler = (0, 0, 0)

    elif phase_name == 'carve':
        sy = 1.12 * stance
        set_b('pelvis', rx=0.14, ry=sy, rz=-0.22 * stance)
        set_b('spine', rx=0.18, ry=-0.24 * stance, rz=-0.08 * stance)
        set_b('chest', rx=0.15, ry=-0.26 * stance)
        set_b('head', rx=-0.24, ry=-0.52 * stance, rz=0.15 * stance)
        set_b('hair_a', rx=0.18, rz=0.14 * stance)
        set_b('hair_b', rx=0.14, rz=0.12 * stance)
        set_b('thigh_L', rx=-0.72, rz=0.23)
        set_b('shin_L', rx=0.86)
        set_b('foot_L', rx=-0.14)
        set_b('thigh_R', rx=-0.68, rz=-0.23)
        set_b('shin_R', rx=0.82)
        set_b('foot_R', rx=-0.14)
        arm_ob.pose.bones['pelvis'].location = R_rest['pelvis'].inverted() @ V(-0.03 * stance, -0.082, 0)
        set_b('clavicle_L', rx=-0.12, rz=0.22)
        set_b('upper_arm_L', rx=-0.48, rz=0.80)
        set_b('forearm_L', rx=-0.35)
        set_b('clavicle_R', rx=0.08, rz=-0.20)
        set_b('upper_arm_R', rx=0.30, rz=-0.72)
        set_b('forearm_R', rx=-0.42)
        if board_ob:
            board_ob.location = arm_ob.location + V(0.0, 0.015, 0.02)
            board_ob.rotation_euler = gltf_euler_to_blender_mat(-0.04, 0.0, -0.22 * stance).to_euler()

    elif phase_name == 'walk':
        set_b('pelvis', ry=0.05)
        set_b('spine', rx=0.03)
        set_b('head', ry=-0.08)
        set_b('hair_a', rx=0.08)
        set_b('thigh_L', rx=-0.32)
        set_b('shin_L', rx=0.24)
        set_b('thigh_R', rx=0.24)
        set_b('shin_R', rx=0.18)
        set_b('clavicle_R', rz=-0.08)
        set_b('upper_arm_R', rx=-0.02, rz=-0.45)
        set_b('forearm_R', rx=-0.14, rz=0.46)
        set_b('hand_R', rz=0.34)
        set_b('fingers_R', rz=1.05)
        set_b('upper_arm_L', rx=0.22, rz=0.10)
        set_b('forearm_L', rx=-0.22)
        if board_ob:
            board_ob.location = arm_ob.location + V(-0.262, 1.023, 0.051)
            board_ob.rotation_euler = gltf_euler_to_blender_mat(0.14, -0.05, 1.44).to_euler()

    for pb in arm_ob.pose.bones:
        D = deltas.get(pb.name)
        if D is not None:
            Rc = R_rest[pb.name]
            q = (Rc.inverted() @ D @ Rc).to_quaternion()
            pb.rotation_quaternion = q


# ----------------------------------------------------------------------------- Check Sheet Renderer (Cycles CPU fast)
def render_check_sheets(rigs, riders_hi, riders_lo, boards_hi, boards_lo):
    os.makedirs(OUT, exist_ok=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 28
    sc.cycles.use_denoising = False
    sc.cycles.max_bounces = 3
    sc.render.resolution_x = 960
    sc.render.resolution_y = 540
    sc.render.image_settings.file_format = 'JPEG'
    sc.render.image_settings.quality = 92
    sc.view_settings.view_transform = 'AgX'

    w = bpy.data.worlds.new('beach_sky')
    sc.world = w
    w.use_nodes = True
    nt = w.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputWorld')
    bg = nt.nodes.new('ShaderNodeBackground')
    sky = nt.nodes.new('ShaderNodeTexSky')
    sky.sun_disc = False
    sky.sun_elevation = math.radians(34.0)
    sky.sun_rotation = math.radians(145.0)
    bg.inputs['Strength'].default_value = 0.42
    nt.links.new(sky.outputs[0], bg.inputs['Color'])
    nt.links.new(bg.outputs[0], out.inputs['Surface'])

    sun_d = bpy.data.lights.new('sun', 'SUN')
    sun_d.energy = 3.4
    sun_d.angle = math.radians(1.5)
    sun_d.color = (1.0, 0.94, 0.86)
    sun_ob = bpy.data.objects.new('sun', sun_d)
    sc.collection.objects.link(sun_ob)
    sun_dir = V(0.55, 0.72, 0.65).normalized()
    sun_ob.rotation_euler = sun_dir.to_track_quat('Z', 'Y').to_euler()

    me_g = bpy.data.meshes.new('sand_ground')
    me_g.from_pydata([V(-12, 0, -12), V(12, 0, -12), V(12, 0, 12), V(-12, 0, 12)], [], [(0, 1, 2, 3)])
    ob_g = bpy.data.objects.new('sand_ground', me_g)
    sc.collection.objects.link(ob_g)
    mat_g = bpy.data.materials.new('sand_ground_mat')
    mat_g.use_nodes = True
    bsdf_g = mat_g.node_tree.nodes.get('Principled BSDF')
    bsdf_g.inputs['Base Color'].default_value = (0.44, 0.39, 0.32, 1.0)
    bsdf_g.inputs['Roughness'].default_value = 0.16
    me_g.materials.append(mat_g)

    cam_d = bpy.data.cameras.new('check_cam')
    cam_d.lens = 50.0
    cam_ob = bpy.data.objects.new('check_cam', cam_d)
    sc.collection.objects.link(cam_ob)
    sc.camera = cam_ob

    def aim_cam(pos_g, tgt_g, lens=50.0):
        p = V(*pos_g)
        t = V(*tgt_g)
        cam_ob.location = p
        cam_ob.rotation_euler = (t - p).to_track_quat('-Z', 'Y').to_euler()
        cam_d.lens = lens

    def set_vis(hi=True, lo=False):
        for i in range(4):
            riders_hi[i].hide_render = not hi
            riders_lo[i].hide_render = not lo
            boards_hi[i].hide_render = not hi
            boards_lo[i].hide_render = not lo

    set_vis(hi=True, lo=False)
    xs = (-1.75, -0.58, 0.58, 1.75)
    for i in range(4):
        rigs[i].location = V(xs[i], 0, 0)
        apply_check_pose(rigs[i], None, 'rest')
        boards_hi[i].location = V(xs[i] + 0.38, 0.66, 0.08)
        boards_hi[i].rotation_euler = gltf_euler_to_blender_mat(1.48, 0.08, 0.0).to_euler()
    aim_cam((0.18, 1.18, 4.95), (0.12, 0.90, 0.0), lens=36.0)
    sc.render.filepath = os.path.join(OUT, 'check_lineup_front.jpg')
    bpy.ops.render.render(write_still=True)

    for i in range(4):
        rigs[i].location = V((-0.96, -0.32, 0.32, 0.96)[i], 0, 0)
        boards_hi[i].hide_render = True
    aim_cam((0.06, 1.56, 2.25), (0.0, 1.50, 0.0), lens=38.0)
    sc.render.filepath = os.path.join(OUT, 'check_faces_close.jpg')
    bpy.ops.render.render(write_still=True)
    for i in range(4):
        boards_hi[i].hide_render = False

    # Sheet 3: Action poses check (0: run carrying board, 1: goofy glide crouch, 2: regular deep carve, 3: walk tucked board)
    poses = [('run', 1.0), ('glide', -1.0), ('carve', 1.0), ('walk', -1.0)]
    for i, (pname, st) in enumerate(poses):
        rigs[i].location = V(xs[i] * 1.10, 0, 0)
        apply_check_pose(rigs[i], boards_hi[i], pname, stance=st)
    aim_cam((0.65, 1.25, 5.15), (-0.05, 0.85, 0.0), lens=36.0)
    sc.render.filepath = os.path.join(OUT, 'check_action_poses.jpg')
    bpy.ops.render.render(write_still=True)

    # Sheet 4: Low LOD comparison in exact same action poses
    for i in range(4):
        boards_lo[i].location = boards_hi[i].location.copy()
        boards_lo[i].rotation_euler = boards_hi[i].rotation_euler.copy()
    set_vis(hi=False, lo=True)
    sc.render.filepath = os.path.join(OUT, 'check_low_lod.jpg')
    bpy.ops.render.render(write_still=True)

    # Clean up temporary render objects and reset transforms to exact origin rest pose for GLB export!
    for i in range(4):
        apply_check_pose(rigs[i], None, 'rest')
        rigs[i].location = Vector((0, 0, 0))
        rigs[i].rotation_euler = (0, 0, 0)
        for bd in (boards_hi[i], boards_lo[i]):
            bd.location = Vector((0, 0, 0))
            bd.rotation_euler = (0, 0, 0)
        riders_hi[i].hide_render = False
        riders_lo[i].hide_render = False
        boards_hi[i].hide_render = False
        boards_lo[i].hide_render = False

    for tmp in (cam_ob, ob_g, sun_ob):
        bpy.data.objects.remove(tmp, do_unlink=True)
    log('Rendered check sheets to', OUT)


# ----------------------------------------------------------------------------- Export & meshopt+WebP Compression
COMPRESS_JS = r"""
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');
function cliRequire() {
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    const bin = path.join(dir, 'gltf-transform');
    if (fs.existsSync(bin)) return createRequire(fs.realpathSync(bin));
  }
  throw new Error('gltf-transform not on PATH');
}
(async () => {
  const [src, dst] = process.env.SKIM_ARGS.split('|');
  const req = cliRequire();
  const { NodeIO } = req('@gltf-transform/core');
  const { ALL_EXTENSIONS, EXTMeshoptCompression } = req('@gltf-transform/extensions');
  const { dedup, reorder, quantize, textureCompress } = req('@gltf-transform/functions');
  const { MeshoptEncoder, MeshoptDecoder } = req('meshoptimizer');
  const sharp = req('sharp');
  await MeshoptEncoder.ready;
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.read(src);
  await doc.transform(
    dedup(),
    reorder({ encoder: MeshoptEncoder, target: 'size' }),
    quantize({
      pattern: /^(NORMAL|TEXCOORD_\d+|COLOR_\d+|WEIGHTS_\d+)$/,
      quantizeNormal: 10,
      quantizeTexcoord: 14,
      quantizeColor: 8,
      quantizeWeight: 8,
    }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 88, slots: /^(baseColor|occlusion|metallicRoughness)Texture$/ }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 90, slots: /^normalTexture$/ })
  );
  doc.createExtension(EXTMeshoptCompression).setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  await io.write(dst, doc);
  const stat = fs.statSync(dst);
  console.log('[compress] wrote', dst, (stat.size / 1024).toFixed(1), 'KB');
})().catch((e) => { console.error(e); process.exit(1); });
"""


def export_and_compress(export_objs):
    os.makedirs(SRC, exist_ok=True)
    for o in bpy.context.scene.objects:
        o.select_set(False)
    for o in export_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = export_objs[0]

    # Blender 4.0.2 glTF exporter flags (uses export_colors=True, raw GLB then gltf-transform meshopt + webp)
    bpy.ops.export_scene.gltf(
        filepath=RAW_GLB,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_animations=False,
        export_skins=True,
        export_all_influences=False,
        export_morph=False,
        export_tangents=False,
        export_cameras=False,
        export_lights=False,
        export_texcoords=True,
        export_normals=True,
        export_colors=True,
        export_materials='EXPORT',
        export_rest_position_armature=True,
    )
    log('Raw GLB size:', round(os.path.getsize(RAW_GLB) / 1024, 1), 'KB')

    env = os.environ.copy()
    env['SKIM_ARGS'] = f'{RAW_GLB}|{FINAL_GLB}'
    subprocess.run(
        ['npx', '--yes', '-p', '@gltf-transform/cli@4.5.1', 'node', '-e', COMPRESS_JS],
        cwd=ROOT,
        env=env,
        check=True,
    )


def main():
    t0 = time.time()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = 'METRIC'

    imgs = build_pbr_atlas()
    mat = make_gltf_material('skimboarders_mat', *imgs)

    rigs, riders_hi, riders_lo, boards_hi, boards_lo = [], [], [], [], []
    tri_hi_total = 0
    tri_lo_total = 0

    for i, cfg in enumerate(RIDERS):
        arm = build_rider_armature(i, cfg)
        rigs.append(arm)

        mb_hi = build_rider_mesh(i, cfg, lod='hi')
        ob_hi = mb_hi.to_object(f'rider_{i}_hi', mat, skinned=True)
        ob_hi.parent = arm
        mod_hi = ob_hi.modifiers.new('Armature', 'ARMATURE')
        mod_hi.object = arm
        riders_hi.append(ob_hi)

        mb_lo = build_rider_mesh(i, cfg, lod='lo')
        ob_lo = mb_lo.to_object(f'rider_{i}_lo', mat, skinned=True)
        ob_lo.parent = arm
        mod_lo = ob_lo.modifiers.new('Armature', 'ARMATURE')
        mod_lo.object = arm
        riders_lo.append(ob_lo)

        bd_hi, btri_hi = build_skimboard_mesh(i, cfg, mat, lod='hi')
        bd_lo, btri_lo = build_skimboard_mesh(i, cfg, mat, lod='lo')
        boards_hi.append(bd_hi)
        boards_lo.append(bd_lo)

        r_hi_t = mb_hi.tri_count()
        r_lo_t = mb_lo.tri_count()
        tri_hi_total += r_hi_t + btri_hi
        tri_lo_total += r_lo_t + btri_lo
        log(f'Rider {i} ({cfg["sex"]}, {cfg["height"]:.2f}m, {cfg["hair_type"]}): '
            f'HI={r_hi_t}+{btri_hi} tris, LO={r_lo_t}+{btri_lo} tris')

    reduction = 100.0 * (1.0 - tri_lo_total / max(1, tri_hi_total))
    log(f'TOTAL TRIS: High={tri_hi_total}, Low={tri_lo_total} ({reduction:.1f}% reduction)')

    if not arg('--no-render'):
        render_check_sheets(rigs, riders_hi, riders_lo, boards_hi, boards_lo)

    export_objs = rigs + riders_hi + riders_lo + boards_hi + boards_lo
    export_and_compress(export_objs)
    log(f'Finished in {time.time() - t0:.1f}s')


if __name__ == '__main__':
    main()
