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
            for j in range(nj):
                w = Wg if isinstance(Wg, (str, dict)) else (Wg[i] if isinstance(Wg[i], (str, dict)) else Wg[i][j])
                c = (0.0, 0.0, 0.0, 0.0) if Cg is None else (
                    Cg if isinstance(Cg, tuple) and len(Cg) == 4 and isinstance(Cg[0], (int, float))
                    else (Cg[i] if isinstance(Cg[i], tuple) and len(Cg[i]) == 4 and isinstance(Cg[i][0], (int, float)) else Cg[i][j])
                )
                if collapse and j > 0:
                    row.append(row[0])
                else:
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
    sh_x = cfg['shoulder_w'] * 0.455
    hip_x = cfg['hip_w'] * 0.32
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
        'y_sh': 0.812 * H,
        'y_neck': 0.838 * H,
        'y_head': 0.875 * H,
        'y_eye': 0.936 * H,
        'y_elb': 0.632 * H,
        'y_wrist': 0.488 * H,
        'y_knuckle': 0.444 * H,
        'y_ftip': 0.396 * H,
    }


def build_rider_armature(idx, cfg):
    J = rider_joints(cfg)
    H = J['H']
    bones = [
        {'name': 'pelvis', 'parent': None, 'head': V(0, J['y_hip'], 0), 'tail': V(0, J['y_waist'], 0)},
        {'name': 'spine', 'parent': 'pelvis', 'head': V(0, J['y_waist'], 0), 'tail': V(0, J['y_chest'], -0.004 * H)},
        {'name': 'chest', 'parent': 'spine', 'head': V(0, J['y_chest'], -0.004 * H), 'tail': V(0, J['y_neck'], 0.002 * H)},
        {'name': 'neck', 'parent': 'chest', 'head': V(0, J['y_neck'], 0.002 * H), 'tail': V(0, J['y_head'], 0.010 * H)},
        {'name': 'head', 'parent': 'neck', 'head': V(0, J['y_head'], 0.010 * H), 'tail': V(0, H, 0.010 * H)},
        {'name': 'hair_a', 'parent': 'head', 'head': V(0, 0.935 * H, -0.052 * H), 'tail': V(0, 0.880 * H, -0.088 * H)},
        {'name': 'hair_b', 'parent': 'hair_a', 'head': V(0, 0.880 * H, -0.088 * H), 'tail': V(0, 0.805 * H, -0.105 * H)},
    ]
    for side, s in (('L', 1.0), ('R', -1.0)):
        sh_x = s * J['sh_x']
        el_x = s * (J['sh_x'] + 0.030 * H)
        wr_x = s * (J['sh_x'] + 0.052 * H)
        kn_x = s * (J['sh_x'] + 0.060 * H)
        ft_x = s * (J['sh_x'] + 0.066 * H)
        bones.extend([
            {'name': f'clavicle_{side}', 'parent': 'chest', 'head': V(s * 0.022 * H, J['y_sh'] + 0.006 * H, 0.010 * H), 'tail': V(sh_x, J['y_sh'], -0.004 * H)},
            {'name': f'upper_arm_{side}', 'parent': f'clavicle_{side}', 'head': V(sh_x, J['y_sh'], -0.004 * H), 'tail': V(el_x, J['y_elb'], -0.010 * H)},
            {'name': f'forearm_{side}', 'parent': f'upper_arm_{side}', 'head': V(el_x, J['y_elb'], -0.010 * H), 'tail': V(wr_x, J['y_wrist'], 0.006 * H)},
            {'name': f'hand_{side}', 'parent': f'forearm_{side}', 'head': V(wr_x, J['y_wrist'], 0.006 * H), 'tail': V(kn_x, J['y_knuckle'], 0.012 * H)},
            {'name': f'fingers_{side}', 'parent': f'hand_{side}', 'head': V(kn_x, J['y_knuckle'], 0.012 * H), 'tail': V(ft_x, J['y_ftip'], 0.016 * H)},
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


def build_rider_mesh(idx, cfg, lod='hi'):
    is_hi = (lod == 'hi')
    mb = SkinnedBuilder()
    J = rider_joints(cfg)
    H = J['H']
    bld = cfg['build']

    r_face = R_FACE[idx]
    r_eye = R_EYE[idx]
    r_skin = R_SKIN[idx]
    r_top = R_TOP[idx]
    r_short = R_SHORT[idx]
    r_hair = R_HAIR[idx]

    # 1. TORSO + TRAPEZIUS + NECK (smooth anatomical shoulder slope, zero flat shelf)
    nj_torso = 24 if is_hi else 12
    cw, cd, ww, hw = cfg['chest_w'], cfg['chest_d'], cfg['waist_w'], cfg['hip_w']
    shw = cfg['shoulder_w']
    bust = cfg['bust']
    nr = 0.030 * H * (0.96 if cfg['sex'] == 'F' else 1.03)
    torso_stations = [
        (0.470, hw * 0.42, 0.045 * H, 0.052 * H, -0.002 * H, 'short'),
        (0.495, hw * 0.92, 0.058 * H, 0.072 * H, -0.004 * H, 'short'),
        (0.525, hw * 1.00, 0.060 * H, 0.076 * H, -0.005 * H, 'short'),
        (0.555, lerp(hw, ww, 0.55), 0.057 * H, 0.066 * H, -0.003 * H, 'waistband'),
        (0.595, ww * 1.00, 0.055 * H, 0.060 * H, -0.002 * H, 'top'),
        (0.645, lerp(ww, cw, 0.50), 0.060 * H, 0.065 * H, -0.002 * H, 'top'),
        (0.700, cw * 0.97, cd * 0.55 + bust, cd * 0.54, 0.001 * H, 'top'),
        (0.750, cw * 1.03, cd * 0.55 + bust * 0.50, cd * 0.56, -0.001 * H, 'top'),
        (0.792, shw * 0.49, 0.052 * H, 0.056 * H, -0.003 * H, 'top'),
        (0.812, shw * 0.39, 0.044 * H, 0.047 * H, -0.002 * H, 'top'),
        (0.828, lerp(shw * 0.39, nr, 0.62), 0.036 * H, 0.038 * H, 0.001 * H, 'collar'),
        (0.848, nr * 1.02, nr * 0.98, nr * 1.04, 0.005 * H, 'neck'),
        (0.872, nr * 0.97, nr * 0.95, nr * 1.00, 0.008 * H, 'neck'),
    ]
    if not is_hi:
        torso_stations = [torso_stations[k] for k in (0, 2, 3, 4, 6, 8, 10, 11, 12)]

    def add_torso_band(st_list, rect, is_cloth_top=False, is_shorts=False):
        P, UVg, Wg, Cg = [], [], [], []
        for idx_s, (yf, rx, rz_f, rz_b, zc, kind) in enumerate(st_list):
            y = yf * H
            v_param = idx_s / max(1, len(st_list) - 1)
            row_p, row_uv, row_w, row_c = [], [], [], []
            w_pel = fsstep(0.58, 0.50, yf)
            w_nk = fsstep(0.815, 0.86, yf)
            w_ch = fsstep(0.63, 0.72, yf) * (1.0 - w_nk)
            w_sp = max(0.0, 1.0 - w_pel - w_ch - w_nk)

            for j in range(nj_torso + 1):
                phi = -math.pi + 2.0 * math.pi * (j / nj_torso)
                u_param = j / nj_torso
                if j < nj_torso:
                    sn, cs = math.sin(phi), math.cos(phi)
                    ex = math.copysign(abs(sn) ** 0.88, sn)
                    ez = math.copysign(abs(cs) ** 0.92, cs)
                    rz = rz_f if cs >= 0 else rz_b
                    x = rx * ex
                    z = zc + rz * ez
                    # Natural trapezius shoulder slope (lateral sides dip slightly relative to neck root)
                    y_loc = y
                    if 0.77 < yf < 0.83:
                        y_loc -= 0.008 * H * (abs(sn) ** 1.6) * math.sin((yf - 0.77) / 0.06 * math.pi)
                    if cs > 0.2 and 0.67 < yf < 0.77:
                        pec = math.sin((yf - 0.67) / 0.10 * math.pi) * (abs(sn) ** 0.6) * (1.0 - abs(sn) * 0.45)
                        z += pec * (0.011 * H + bust * 0.45)
                    if cs < -0.5 and 0.56 < yf < 0.80:
                        z += 0.005 * H * math.exp(-((sn / 0.22) ** 2))
                    if cs < -0.2 and 0.48 < yf < 0.55:
                        gl = math.sin((yf - 0.47) / 0.08 * math.pi) * max(0.0, -cs) * (0.4 + 0.6 * abs(sn))
                        z -= gl * 0.016 * H

                    w_clav_l = fsstep(0.75, 0.82, yf) * fsstep(0.35, 0.95, sn) * 0.38
                    w_clav_r = fsstep(0.75, 0.82, yf) * fsstep(0.35, 0.95, -sn) * 0.38
                    k_core = max(0.01, 1.0 - w_clav_l - w_clav_r)
                    w = blend_weights(
                        ('pelvis', w_pel * k_core),
                        ('spine', w_sp * k_core),
                        ('chest', w_ch * k_core),
                        ('neck', w_nk * k_core),
                        ('clavicle_L', w_clav_l),
                        ('clavicle_R', w_clav_r),
                    )
                    cloth_f = 0.18 if (is_cloth_top and 0.55 < yf < 0.62) else 0.0
                    wet_f = 0.28 if is_cloth_top else (0.35 if is_shorts else 0.08)
                    row_p.append(V(x, y_loc, z))
                    row_w.append(w)
                    row_c.append((cloth_f, 0.0, wet_f, 0.0))
                row_uv.append(rect.uv(u_param, v_param))
            P.append(row_p)
            UVg.append(row_uv)
            Wg.append(row_w)
            Cg.append(row_c)
        mb.grid(P, UVg, Wg, Cg, closed=True, weld_start=(st_list[0][0] < 0.48))

    i_wb = next(i for i, s in enumerate(torso_stations) if s[5] == 'waistband')
    i_col = next(i for i, s in enumerate(torso_stations) if s[5] == 'collar')
    add_torso_band(torso_stations[:i_wb + 1], r_short, is_shorts=True)
    top_rect = r_skin if cfg['top_type'] == 'bare' else r_top
    add_torso_band(torso_stations[i_wb:i_col + 1], top_rect, is_cloth_top=(cfg['top_type'] != 'bare'))
    add_torso_band(torso_stations[i_col:], r_skin)

    # 2. SEAMLESS ANATOMICAL HEAD + FACE + EARS + EYEBALLS (lofted continuously from upper neck ring!)
    nj_head = 28 if is_hi else 16
    ni_head = 22 if is_hi else 12
    head_y0 = 0.868 * H   # overlaps 4 mm into upper neck cylinder (0.872*H) so zero gap ever!
    head_y1 = 1.000 * H
    head_h = head_y1 - head_y0
    head_w = 0.043 * H * (0.97 if cfg['sex'] == 'F' else 1.02)
    head_d = 0.054 * H
    head_zc = 0.008 * H

    P_hd, UV_hd, W_hd, C_hd = [], [], [], []
    for i in range(ni_head):
        v_el = i / (ni_head - 1)  # 0 = neck join, 0.16 = chin/jaw, 0.31 = mouth, 0.43 = nose, 0.54 = eyes, 1.0 = crown
        # Smooth anatomical profile curve: starts at neck radius at v_el=0, full cranium breadth across 0.35..0.78, rounded dome at 1.0
        neck_blend = fsstep(0.0, 0.16, v_el)
        crown_dome = math.sqrt(max(0.0, 1.0 - max(0.0, (v_el - 0.56) / 0.44) ** 2.1))
        y_base = head_y0 + head_h * (v_el * 0.94 + 0.06 * fsstep(0.0, 0.22, v_el))
        if v_el > 0.82:
            y_base = lerp(y_base, head_y1, fsstep(0.82, 1.0, v_el))

        row_p, row_uv, row_w, row_c = [], [], [], []
        w_nk = fsstep(0.18, 0.0, v_el) * 0.75
        w_hd = 1.0 - w_nk

        for j in range(nj_head + 1):
            u_az = j / nj_head
            phi = -math.pi + 2.0 * math.pi * u_az  # 0 = +Z face center
            if j < nj_head:
                sn, cs = math.sin(phi), math.cos(phi)
                jaw_w = 0.74 + 0.26 * fsstep(0.12, 0.46, v_el)
                rx_full = head_w * jaw_w * crown_dome
                rz_full = head_d * (0.86 + 0.14 * fsstep(0.14, 0.55, v_el)) * crown_dome
                rx = lerp(nr * 0.96, rx_full, neck_blend)
                rz = lerp(nr * 0.96, rz_full, neck_blend)

                x = rx * sn
                z = head_zc + rz * cs
                y = y_base

                # Chin & mandible definition (front face expands forward cleanly above neck_blend)
                if cs > -0.1 and 0.06 < v_el < 0.34:
                    jaw_proj = math.sin(clamp((v_el - 0.06) / 0.26, 0.0, 1.0) * math.pi) * max(0.0, cs) ** 1.3
                    z += jaw_proj * 0.012 * H
                    # Under-chin angle so jaw sits above front neck
                    if v_el < 0.16 and cs > 0.2:
                        y += 0.009 * H * (cs ** 1.4) * fsstep(0.04, 0.15, v_el)

                # Cheekbones (zygomatic arch)
                if cs > 0.15:
                    cheek = math.exp(-((v_el - 0.45) / 0.10) ** 2) * math.exp(-((abs(sn) - 0.48) / 0.20) ** 2)
                    z += cheek * 0.0042 * H
                    x += math.copysign(cheek * 0.0028 * H, sn)

                # Realistic human eye spacing: u_az = 0.5 +- 0.052 (~+-18.7 deg), v_el = 0.545
                if cs > 0.35:
                    brow = math.exp(-((v_el - 0.615) / 0.040) ** 2) * math.exp(-((sn / 0.48) ** 4))
                    z += brow * (0.0045 * H if cfg['sex'] == 'M' else 0.0028 * H)
                    for es in (-1.0, 1.0):
                        du = (u_az - (0.5 + es * 0.052)) / 0.036
                        dv = (v_el - 0.545) / 0.044
                        orb = math.exp(-(du * du + dv * dv))
                        z -= orb * 0.0062 * H

                # Nose bridge, dorsum, tip, and nostrils (v_el = 0.40..0.60, u_az = 0.5)
                if cs > 0.45:
                    n_lat = (u_az - 0.5) / 0.028
                    n_bridge = math.exp(-(n_lat * n_lat)) * fsstep(0.38, 0.44, v_el) * fsstep(0.63, 0.54, v_el)
                    n_tip = math.exp(-(((u_az - 0.5) / 0.026) ** 2 + ((v_el - 0.425) / 0.040) ** 2))
                    n_ala = 0.0
                    for asgn in (-1.0, 1.0):
                        n_ala += math.exp(-(((u_az - (0.5 + asgn * 0.021)) / 0.015) ** 2 + ((v_el - 0.415) / 0.026) ** 2))
                    z += (n_bridge * 0.0085 + n_tip * 0.0125 + n_ala * 0.0042) * H

                # Upper & lower lips + philtrum (v_el ~ 0.28..0.35)
                if cs > 0.50 and is_hi:
                    m_lat = math.exp(-(((u_az - 0.5) / 0.046) ** 2))
                    u_lip = math.exp(-(((v_el - 0.328) / 0.018) ** 2)) * m_lat
                    l_lip = math.exp(-(((v_el - 0.292) / 0.020) ** 2)) * m_lat
                    cleft = math.exp(-(((v_el - 0.311) / 0.008) ** 2)) * m_lat
                    z += (u_lip * 0.0042 + l_lip * 0.0040 - cleft * 0.0026) * H

                row_p.append(V(x, y, z))
                row_w.append(blend_weights(('head', w_hd), ('neck', w_nk)))
                row_c.append((0.0, 0.0, 0.06, 0.0))
            row_uv.append(r_face.uv(u_az, v_el))
        P_hd.append(row_p)
        UV_hd.append(row_uv)
        W_hd.append(row_w)
        C_hd.append(row_c)
    mb.grid(P_hd, UV_hd, W_hd, C_hd, closed=True, weld_end=True)

    # Eyeballs aligned to exact socket centers (u_az = 0.5 +- 0.052, v_el = 0.545)
    eye_v = 0.545
    eye_y = head_y0 + head_h * (eye_v * 0.94 + 0.06)
    eye_r = 0.0068 * H
    n_eu = 10 if is_hi else 6
    n_ev = 7 if is_hi else 4
    for es in (-1.0, 1.0):
        phi_e = 2.0 * math.pi * (es * 0.052)
        ex_c = head_w * 0.96 * math.sin(phi_e)
        ez_c = head_zc + head_d * 0.94 * math.cos(phi_e) - 0.0032 * H
        Pe, UVe = [], []
        for iv in range(n_ev):
            fv = iv / (n_ev - 1)
            ang_r = fv * 0.52 * math.pi
            sr, cr = math.sin(ang_r), math.cos(ang_r)
            rp, ruv = [], []
            for iu in range(n_eu + 1):
                ang_a = 2.0 * math.pi * (iu / n_eu)
                ca, sa = math.cos(ang_a), math.sin(ang_a)
                if iu < n_eu:
                    rp.append(V(ex_c + eye_r * sr * ca, eye_y + eye_r * sr * sa, ez_c + eye_r * cr))
                ruv.append(r_eye.uv(0.5 + 0.46 * fv * ca, 0.5 + 0.46 * fv * sa))
            Pe.append(rp)
            UVe.append(ruv)
        mb.grid(Pe, UVe, 'head', (0.0, 0.0, 1.0, 1.0), closed=True, weld_start=True)

    # Sculpted Left & Right Ears
    for es in (-1.0, 1.0):
        ear_y = eye_y - 0.007 * H
        ear_x = es * (head_w * 0.95)
        ear_z = head_zc - 0.003 * H
        ne_i = 6 if is_hi else 4
        ne_j = 6 if is_hi else 4
        Pea, UVea = [], []
        for ie in range(ne_i):
            ve = ie / (ne_i - 1)
            ang_v = (ve - 0.5) * math.pi
            eh = 0.016 * H * math.cos(ang_v)
            ey = ear_y + 0.017 * H * math.sin(ang_v)
            rp, ruv = [], []
            for je in range(ne_j + 1):
                ue = je / ne_j
                ang_u = ue * 2.0 * math.pi
                if je < ne_j:
                    out_w = (0.0062 * H) * (0.5 + 0.5 * math.cos(ang_u))
                    back_z = -0.0055 * H * math.cos(ang_u) + 0.0045 * H * math.sin(ang_u)
                    rp.append(V(ear_x + es * out_w * (0.4 + 0.6 * math.cos(ang_v)), ey, ear_z + back_z * (eh / (0.016 * H + 1e-6))))
                ruv.append(r_skin.uv(0.15 + 0.1 * ue, 0.75 + 0.1 * ve))
            Pea.append(rp)
            UVea.append(ruv)
        mb.grid(Pea, UVea, 'head', (0.0, 0.0, 0.06, 0.0), closed=True, weld_start=True, weld_end=True)

    # 3. FOUR DISTINCT HAIRSTYLES
    build_hair(mb, cfg, H, head_y0, head_h, head_w, head_d, head_zc, r_hair, is_hi)

    # 4. ARMS, SMOOTH DELTOIDS, FOREARMS & REAL HANDS WITH ARTICULATED FINGERS
    for side, s in (('L', 1.0), ('R', -1.0)):
        build_arm_and_hand(mb, cfg, J, side, s, r_skin, r_top, is_hi)

    # 5. SHORTS LEGS, SEAMLESS THIGHS, KNEES, CALVES, ANKLES & BARE FEET WITH TOES
    for side, s in (('L', 1.0), ('R', -1.0)):
        build_leg_and_foot(mb, cfg, J, side, s, r_skin, r_short, is_hi)

    return mb


def build_hair(mb, cfg, H, hy0, hh, hw, hd, hzc, r_hair, is_hi):
    ht = cfg['hair_type']
    nj = 22 if is_hi else 12
    ni = 10 if is_hi else 6
    # Base scalp hair cap uses upper UV band v in [0.22, 0.98] (avoids ponytail tie band at v < 0.18!)
    Pc, UVc, Wc, Cc = [], [], [], []
    for i in range(ni):
        vf = i / (ni - 1)
        v_el = 0.28 + 0.72 * vf
        crown_dome = math.sqrt(max(0.0, 1.0 - max(0.0, (v_el - 0.56) / 0.44) ** 2.1))
        jaw_w = 0.74 + 0.26 * fsstep(0.12, 0.46, v_el)
        y = lerp(hy0 + hh * (v_el * 0.94 + 0.06), hy0 + hh, fsstep(0.82, 1.0, v_el)) + 0.003 * H * vf
        rp, ruv, rw, rc = [], [], [], []
        for j in range(nj + 1):
            uf = j / nj
            phi = -math.pi + 2.0 * math.pi * uf
            if j < nj:
                sn, cs = math.sin(phi), math.cos(phi)
                forehead = 0.77 if ht in ('ponytail', 'crop') else 0.72
                front_mask = fsstep(0.18, 0.68, cs) * fsstep(forehead + 0.07, forehead - 0.10, v_el)
                loft_thick = (0.0040 if ht == 'crop' else (0.0080 if ht == 'curls' else 0.0055)) * H
                if ht == 'curls':
                    bump = 0.0035 * H * (0.5 + 0.5 * math.sin(phi * 9.0 + vf * 11.0) * math.cos(phi * 5.0 - vf * 7.0))
                elif ht == 'crop':
                    bump = 0.0016 * H * fsstep(0.55, 0.82, v_el) * (0.5 + 0.5 * math.sin(phi * 14.0) * math.sin(vf * 14.0))
                else:
                    bump = 0.0010 * H * math.sin(phi * 8.0)
                rad_off = (loft_thick + bump) * (1.0 - 0.96 * front_mask)
                tuck_z = -0.013 * H * front_mask
                rx = hw * jaw_w * crown_dome + rad_off
                rz = hd * (0.86 + 0.14 * fsstep(0.14, 0.55, v_el)) * crown_dome + rad_off
                rp.append(V(rx * sn, y, hzc + rz * cs + tuck_z))
                rw.append('head')
                rc.append((0.0, 0.15 if ht == 'curls' else 0.04, 0.35, 0.0))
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
            cy = (0.935 - 0.142 * t) * H
            cz = hzc - hd * 0.96 - (0.012 + 0.056 * math.sin(t * 1.35)) * H
            rad = (0.011 if i < 2 else (0.018 * math.sin(min(1.0, (t - 0.05) * 1.25) * math.pi * 0.88) + 0.004 * (1.0 - t))) * H
            w_hd = fsstep(0.22, 0.0, t)
            w_hb = fsstep(0.40, 0.90, t)
            w_ha = max(0.0, 1.0 - w_hd - w_hb)
            rp, ruv, rw, rc = [], [], [], []
            for j in range(n_seg + 1):
                ang = 2.0 * math.pi * (j / n_seg)
                if j < n_seg:
                    ridge = 1.0 + (0.12 * math.sin(ang * 4.0 + t * 5.0) if is_hi and i >= 2 else 0.0)
                    rp.append(V(rad * ridge * math.cos(ang), cy + rad * 0.35 * math.sin(ang), cz + rad * 0.85 * ridge * math.sin(ang)))
                    rw.append(blend_weights(('head', w_hd), ('hair_a', w_ha), ('hair_b', w_hb)))
                    rc.append((0.0, clamp(t * 1.1, 0.0, 1.0), 0.25, 0.0))
                ruv.append(r_hair.uv(j / n_seg, t))
            Pp.append(rp)
            UVp.append(ruv)
            Wp.append(rw)
            Cp.append(rc)
        mb.grid(Pp, UVp, Wp, Cp, closed=True, weld_end=True)

    elif ht == 'waves':
        n_locks = 9 if is_hi else 5
        n_st = 9 if is_hi else 5
        n_seg = 6 if is_hi else 4
        for lk in range(n_locks):
            u_lk = lk / (n_locks - 1)
            az = math.pi + (u_lk - 0.5) * 1.34 * math.pi
            sn_a, cs_a = math.sin(az), math.cos(az)
            Pl, UVl, Wl, Cl = [], [], [], []
            for i in range(n_st):
                t = i / (n_st - 1)
                flare = 1.0 + 0.30 * (t ** 1.4) + 0.05 * math.sin(t * 9.0 + lk)
                cx = hw * 0.94 * sn_a * flare
                cz = hzc + hd * 0.94 * cs_a * (1.0 + 0.15 * t) - 0.010 * H * t
                cy = (0.942 - 0.148 * t) * H
                rx_l = (0.0135 * (1.0 - 0.65 * (t ** 1.6)) + 0.002) * H
                rz_l = rx_l * 0.48
                w_hd = fsstep(0.32, 0.05, t)
                w_hb = fsstep(0.45, 0.92, t)
                w_ha = max(0.0, 1.0 - w_hd - w_hb)
                rp, ruv, rw, rc = [], [], [], []
                tx, tz = cs_a, -sn_a
                for j in range(n_seg + 1):
                    ang = 2.0 * math.pi * (j / n_seg)
                    if j < n_seg:
                        ca, sa = math.cos(ang), math.sin(ang)
                        px = cx + tx * (rx_l * ca) + sn_a * (rz_l * sa)
                        pz = cz + tz * (rx_l * ca) + cs_a * (rz_l * sa)
                        rp.append(V(px, cy, pz))
                        rw.append(blend_weights(('head', w_hd), ('hair_a', w_ha), ('hair_b', w_hb)))
                        rc.append((0.0, t * 0.95, 0.48, 0.0))
                    ruv.append(r_hair.uv((j / n_seg) * 0.5 + 0.25, 0.24 + 0.74 * t))
                Pl.append(rp)
                UVl.append(ruv)
                Wl.append(rw)
                Cl.append(rc)
            mb.grid(Pl, UVl, Wl, Cl, closed=True, weld_start=True, weld_end=True)

    elif ht == 'curls':
        curl_specs = [
            (0.0, 0.76, 0.036), (0.22, 0.74, 0.040), (-0.22, 0.74, 0.040),
            (0.58, 0.66, 0.046), (-0.58, 0.66, 0.046),
            (1.12, 0.54, 0.052), (-1.12, 0.54, 0.052),
            (2.55, 0.44, 0.058), (-2.55, 0.44, 0.058), (3.14, 0.42, 0.060),
        ]
        if not is_hi:
            curl_specs = curl_specs[::2]
        n_st = 6 if is_hi else 4
        n_seg = 5 if is_hi else 4
        for phi_c, vel_c, len_c in curl_specs:
            crown_dome = math.sqrt(max(0.0, 1.0 - max(0.0, (vel_c - 0.56) / 0.44) ** 2.1))
            y0 = hy0 + hh * (vel_c * 0.94 + 0.06)
            x0 = hw * 0.98 * crown_dome * math.sin(phi_c)
            z0 = hzc + hd * 0.98 * crown_dome * math.cos(phi_c)
            Pc2, UVc2, Wc2, Cc2 = [], [], [], []
            for i in range(n_st):
                t = i / (n_st - 1)
                rad = (0.0080 * math.sin(0.15 + t * 2.6) + 0.0015) * H
                curl_wob = 0.0035 * H * math.sin(t * 5.2 + phi_c)
                cx = x0 + math.sin(phi_c) * (0.006 * H * t) + math.cos(phi_c) * curl_wob
                cz = z0 + math.cos(phi_c) * (0.005 * H * t) - math.sin(phi_c) * curl_wob
                cy = y0 - len_c * H * t
                back_k = fsstep(0.2, -0.5, math.cos(phi_c))
                w_ha = t * 0.65 * back_k
                rp, ruv, rw, rc = [], [], [], []
                for j in range(n_seg + 1):
                    ang = 2.0 * math.pi * (j / n_seg)
                    if j < n_seg:
                        rp.append(V(cx + rad * math.cos(ang), cy, cz + rad * math.sin(ang)))
                        rw.append(blend_weights(('head', 1.0 - w_ha), ('hair_a', w_ha)))
                        rc.append((0.0, t * 0.65, 0.55, 0.0))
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
    # Root socket tucked cleanly INSIDE upper ribcage below shoulder slope (eliminates shoulder spikes!)
    sock = Vector((s * (J['sh_x'] - 0.038 * H), J['y_sh'] - 0.014 * H, -0.003 * H))
    sh = Vector((s * (J['sh_x'] + 0.002 * H), J['y_sh'] - 0.004 * H, -0.004 * H))
    el = Vector((s * (J['sh_x'] + 0.030 * H), J['y_elb'], -0.010 * H))
    wr = Vector((s * (J['sh_x'] + 0.052 * H), J['y_wrist'], 0.006 * H))

    top_t = cfg['top_type']
    sleeve_end = 0.0 if top_t == 'bare' else (0.36 if top_t == 'short_rash' else 0.96)

    arm_prof = [
        (-0.10, 0.032, 0.034),  # internal axillary root tucked inside torso
        (0.00, 0.035, 0.036),   # rounded deltoid shoulder cap
        (0.08, 0.033, 0.034),   # lateral deltoid sweep
        (0.20, 0.027, 0.029),   # biceps / triceps belly
        (0.35, 0.025, 0.027),   # mid upper arm / short-sleeve cuff
        (0.48, 0.023, 0.024),   # distal upper arm
        (0.53, 0.024, 0.023),   # elbow joint + olecranon
        (0.63, 0.025, 0.024),   # forearm brachioradialis fullness
        (0.80, 0.020, 0.018),   # mid-distal forearm
        (0.96, 0.017, 0.013),   # wrist oval
        (1.03, 0.016, 0.012),   # overlaps cleanly into proximal palm carpus!
    ]
    if not is_hi:
        arm_prof = [arm_prof[k] for k in (0, 1, 3, 4, 6, 7, 9, 10)]

    def eval_arm_center(t):
        if t < 0.0:
            return sock.lerp(sh, clamp((t + 0.10) / 0.10, 0.0, 1.0))
        if t <= 0.52:
            return sh.lerp(el, clamp(t / 0.52, 0.0, 1.0))
        return el.lerp(wr, clamp((t - 0.52) / 0.48, 0.0, 1.08))

    def add_arm_segment(st_sub, rect, is_sleeve):
        Pa, UVa, Wa, Ca = [], [], [], []
        for idx_a, (t, rx0, rz0) in enumerate(st_sub):
            c = eval_arm_center(t)
            rx = rx0 * H * bld * (1.05 if is_sleeve else 1.0)
            rz = rz0 * H * bld * (1.05 if is_sleeve else 1.0)
            # Smooth downward tangent for tube rings (never flips vertical on inward socket!)
            d_axis = (el - sh).normalized() if t < 0.05 else (eval_arm_center(min(1.03, t + 0.05)) - eval_arm_center(max(0.0, t - 0.05))).normalized()
            fwd_axis = Vector((0.0, 0.0, 1.0))
            lat_axis = d_axis.cross(fwd_axis).normalized()
            if lat_axis.x * s < 0:
                lat_axis = -lat_axis
            ant_axis = lat_axis.cross(d_axis).normalized()
            if ant_axis.z < 0:
                ant_axis = -ant_axis

            w_cl = fsstep(0.12, -0.10, t) * 0.52
            w_ch = fsstep(0.02, -0.10, t) * 0.30
            w_wr = fsstep(0.90, 1.03, t) * 0.45
            w_fa = fsstep(0.45, 0.58, t) * (1.0 - w_wr)
            w_ua = max(0.0, 1.0 - w_cl - w_ch - w_fa - w_wr)
            w = blend_weights(
                ('chest', w_ch),
                (f'clavicle_{side}', w_cl),
                (f'upper_arm_{side}', w_ua),
                (f'forearm_{side}', w_fa),
                (f'hand_{side}', w_wr),
            )
            cuff_flutter = 0.22 if (is_sleeve and idx_a == len(st_sub) - 1 and top_t == 'short_rash') else 0.0
            wet_v = 0.32 if is_sleeve else 0.14
            rp, ruv = [], []
            v_uv = idx_a / max(1, len(st_sub) - 1)
            for j in range(nj + 1):
                ang = 2.0 * math.pi * (j / nj)
                if j < nj:
                    ca, sa = math.cos(ang), math.sin(ang)
                    olec = (-0.004 * H * math.exp(-((t - 0.52) / 0.05) ** 2)) if sa < -0.3 else 0.0
                    # Round deltoid dome smoothly over shoulder cap
                    delt_dome = (0.007 * H * math.exp(-((t - 0.01) / 0.07) ** 2) * max(0.0, ca)) if t < 0.14 else 0.0
                    pt = c + lat_axis * (rx * ca) + ant_axis * (rz * sa + olec) + Vector((0.0, delt_dome, 0.0))
                    rp.append(V(pt.x, pt.y, pt.z))
                ruv.append(rect.uv(j / nj, v_uv))
            Pa.append(rp)
            UVa.append(ruv)
            Wa.append(w)
            Ca.append((cuff_flutter, 0.0, wet_v, 0.0))
        mb.grid(Pa, UVa, Wa, Ca, closed=True, weld_start=(st_sub[0][0] < -0.05))

    if sleeve_end > 0.01:
        sl_list = [st for st in arm_prof if st[0] <= sleeve_end + 0.02]
        sk_list = [sl_list[-1]] + [st for st in arm_prof if st[0] > sleeve_end - 0.01]
        add_arm_segment(sl_list, r_top, True)
        if len(sk_list) >= 2:
            add_arm_segment(sk_list, r_skin, False)
    else:
        add_arm_segment(arm_prof, r_skin, False)

    # REAL HAND: Seamless overlap at wrist (tp = -0.15) into palm + thumb + 4 fingers!
    palm_len = (J['y_wrist'] - J['y_knuckle'])
    palm_z_w = 0.023 * H
    palm_x_t = 0.0085 * H
    nj_p = 12 if is_hi else 8
    palm_st = [
        (-0.16, 0.013 * H, 0.014 * H, -0.001 * H),  # tucked inside distal wrist!
        (0.04, 0.014 * H, 0.017 * H, 0.0),
        (0.40, palm_x_t * 1.05, palm_z_w * 0.94, 0.002 * H),
        (0.78, palm_x_t * 0.95, palm_z_w * 1.02, 0.003 * H),
        (1.00, palm_x_t * 0.82, palm_z_w * 0.98, 0.003 * H),
    ]
    Pp, UVp, Wp = [], [], []
    for ip, (tp, tx, tz, z_off) in enumerate(palm_st):
        cy = wr.y - palm_len * tp
        cx = wr.x + s * 0.007 * H * max(0.0, tp)
        cz = wr.z + z_off
        w_fa = fsstep(0.05, -0.16, tp) * 0.55
        w_fg = 0.25 * fsstep(0.75, 1.0, tp)
        w_hd = max(0.0, 1.0 - w_fa - w_fg)
        w = blend_weights((f'forearm_{side}', w_fa), (f'hand_{side}', w_hd), (f'fingers_{side}', w_fg))
        rp, ruv = [], []
        for j in range(nj_p + 1):
            ang = 2.0 * math.pi * (j / nj_p)
            if j < nj_p:
                ca, sa = math.cos(ang), math.sin(ang)
                ex = math.copysign(abs(ca) ** 0.78, ca)
                ez = math.copysign(abs(sa) ** 0.80, sa)
                rp.append(V(cx + s * tx * ex, cy, cz + tz * ez))
            ruv.append(r_skin.uv(0.2 + 0.6 * (j / nj_p), 0.15 + 0.2 * (ip / 4.0)))
        Pp.append(rp)
        UVp.append(ruv)
        Wp.append(w)
    mb.grid(Pp, UVp, Wp, (0.0, 0.0, 0.18, 0.0), closed=True, weld_start=True, weld_end=(not is_hi))

    kn_base = Vector((wr.x + s * 0.007 * H, wr.y - palm_len, wr.z + 0.003 * H))
    finger_len = J['y_knuckle'] - J['y_ftip']

    if is_hi:
        f_specs = [
            (0.72, 0.94, 0.0054),
            (0.24, 1.04, 0.0056),
            (-0.24, 0.96, 0.0053),
            (-0.72, 0.78, 0.0046),
        ]
        for z_frac, l_mul, r_f in f_specs:
            fz0 = kn_base.z + z_frac * palm_z_w * 0.86
            Pf, UVf, Wf = [], [], []
            for tf, r_mul, curl_x in ((-0.08, 1.05, 0.0), (0.34, 0.94, -0.002), (0.68, 0.84, -0.006), (1.0, 0.55, -0.010)):
                fy = kn_base.y - finger_len * l_mul * tf
                fx = kn_base.x + s * curl_x * H
                rad = r_f * H * r_mul
                wf_k = fsstep(0.0, 0.45, tf)
                w = blend_weights((f'hand_{side}', 1.0 - wf_k), (f'fingers_{side}', wf_k))
                rp, ruv = [], []
                for j in range(7):
                    ang = 2.0 * math.pi * (j / 6)
                    if j < 6:
                        rp.append(V(fx + rad * 0.92 * math.cos(ang), fy, fz0 + rad * math.sin(ang)))
                    ruv.append(r_skin.uv(0.3 + 0.4 * (j / 6), 0.05 + 0.1 * max(0.0, tf)))
                Pf.append(rp)
                UVf.append(ruv)
                Wf.append(w)
            mb.grid(Pf, UVf, Wf, (0.0, 0.0, 0.22, 0.0), closed=True, weld_end=True)
    else:
        for z_frac, zw_m, l_mul in ((0.46, 0.42, 0.98), (-0.46, 0.40, 0.86)):
            fz0 = kn_base.z + z_frac * palm_z_w * 0.86
            Pf, UVf, Wf = [], [], []
            for tf, r_mul, curl_x in ((-0.08, 1.0, 0.0), (0.55, 0.88, -0.004), (1.0, 0.55, -0.009)):
                fy = kn_base.y - finger_len * l_mul * tf
                fx = kn_base.x + s * curl_x * H
                rx_g = 0.0055 * H * r_mul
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
            mb.grid(Pf, UVf, Wf, (0.0, 0.0, 0.22, 0.0), closed=True, weld_end=True)

    # Opposable Thumb
    th_base = Vector((wr.x + s * 0.002 * H, wr.y - palm_len * 0.32, wr.z + palm_z_w * 0.80))
    th_tip = Vector((wr.x - s * 0.005 * H, wr.y - palm_len * 1.05, wr.z + palm_z_w * 1.36))
    Pt, UVt, Wt = [], [], []
    n_tseg = 6 if is_hi else 5
    t_steps = ((0.0, 0.0072), (0.45, 0.0060), (0.80, 0.0052), (1.0, 0.0036)) if is_hi else ((0.0, 0.0070), (0.55, 0.0056), (1.0, 0.0036))
    for tt, tr0 in t_steps:
        tc = th_base.lerp(th_tip, tt)
        trad = tr0 * H
        rp, ruv = [], []
        for j in range(n_tseg + 1):
            ang = 2.0 * math.pi * (j / n_tseg)
            if j < n_tseg:
                rp.append(V(tc.x + trad * math.cos(ang), tc.y + trad * 0.5 * math.sin(ang), tc.z + trad * 0.9 * math.sin(ang)))
            ruv.append(r_skin.uv(0.2 + 0.3 * (j / n_tseg), 0.1 + 0.1 * tt))
        Pt.append(rp)
        UVt.append(ruv)
        Wt.append(blend_weights((f'hand_{side}', 1.0 - 0.45 * tt), (f'fingers_{side}', 0.45 * tt)))
    mb.grid(Pt, UVt, Wt, (0.0, 0.0, 0.22, 0.0), closed=True, weld_end=True)


def build_leg_and_foot(mb, cfg, J, side, s, r_skin, r_short, is_hi):
    H = J['H']
    bld = cfg['build']
    nj = 16 if is_hi else 8
    hip = Vector((s * J['hip_x'], J['y_hip'], -0.004 * H))
    kn = Vector((s * J['hip_x'] * 0.96, J['y_knee'], 0.006 * H))
    ank = Vector((s * J['hip_x'] * 0.92, J['y_ankle'], -0.012 * H))

    # 1. Boardshorts / Athletic Swim Shorts Leg Sleeve
    sh_len = cfg['short_len']
    nj_sh = 14 if is_hi else 8
    short_st = [
        (0.00, 0.052, 0.058, 0.00),
        (0.14, 0.051, 0.056, 0.15),
        (sh_len * 0.65, 0.049, 0.053, 0.48),
        (sh_len, 0.048, 0.051, 1.00),
        (sh_len - 0.035, 0.039, 0.041, 0.70),
    ]
    if not is_hi:
        short_st = [short_st[0], short_st[2], short_st[3], short_st[4]]

    Psh, UVsh, Wsh, Csh = [], [], [], []
    for idx_s, (tl, rx0, rz0, hem_k) in enumerate(short_st):
        u_th = clamp(tl / 0.50, 0.0, 1.0)
        c = hip.lerp(kn, u_th)
        rx = rx0 * H * bld
        rz = rz0 * H * bld
        w_pel = fsstep(0.18, 0.0, tl) * 0.55
        w_hem = hem_k * 0.68
        w_th = max(0.0, 1.0 - w_pel - w_hem)
        w = blend_weights(('pelvis', w_pel), (f'thigh_{side}', w_th), (f'hem_{side}', w_hem))
        rp, ruv = [], []
        for j in range(nj_sh + 1):
            ang = 2.0 * math.pi * (j / nj_sh)
            if j < nj_sh:
                ca, sa = math.cos(ang), math.sin(ang)
                hem_lift = (0.010 * H * hem_k * max(0.0, s * ca)) if cfg['short_len'] < 0.30 else 0.0
                rp.append(V(c.x + rx * ca, c.y + hem_lift, c.z + rz * sa))
            ruv.append(r_short.uv(j / nj_sh, idx_s / max(1, len(short_st) - 1)))
        Psh.append(rp)
        UVsh.append(ruv)
        Wsh.append(w)
        Csh.append((hem_k * 0.95, 0.0, 0.38 + 0.25 * hem_k, 0.0))
    mb.grid(Psh, UVsh, Wsh, Csh, closed=True)

    # 2. Continuous Bare Anatomical Leg starting high up inside upper shorts (tl = 0.08 -> 1.03, ZERO thigh gap!)
    leg_st = [
        (0.08, 0.036, 0.038, 0.000),  # welded deep inside pelvis/shorts!
        (0.18, 0.043, 0.046, 0.000),  # full upper quadriceps/hamstrings filling shorts cuff
        (0.28, 0.040, 0.043, 0.001),  # mid thigh (exposed on athletic swim shorts!)
        (0.39, 0.036, 0.039, 0.002),  # distal quadriceps
        (0.47, 0.032, 0.034, 0.003),  # above knee
        (0.51, 0.032, 0.034, 0.004),  # patella / knee joint
        (0.57, 0.029, 0.031, 0.001),  # upper tibia
        (0.67, 0.034, 0.038, -0.007), # gastrocnemius calf belly
        (0.78, 0.030, 0.034, -0.007), # lower calf taper
        (0.90, 0.021, 0.024, -0.004), # Achilles tendon
        (0.98, 0.022, 0.025, -0.002), # ankle malleoli
        (1.03, 0.019, 0.023, 0.002),  # extends seamlessly into foot talus/heel!
    ]
    if not is_hi:
        leg_st = [leg_st[k] for k in (0, 1, 3, 5, 7, 9, 10, 11)]

    Pl, UVl, Wl, Cl = [], [], [], []
    for idx_l, (tl, rx0, rz0, z_shift) in enumerate(leg_st):
        if tl <= 0.50:
            c = hip.lerp(kn, clamp(tl / 0.50, 0.0, 1.0))
        else:
            c = kn.lerp(ank, clamp((tl - 0.50) / 0.50, 0.0, 1.07))
        rx = rx0 * H * bld
        rz = rz0 * H * bld
        w_ft = fsstep(0.93, 1.03, tl) * 0.55
        w_shn = fsstep(0.45, 0.56, tl) * (1.0 - w_ft)
        w_thg = max(0.0, 1.0 - w_shn - w_ft)
        wet_leg = fsstep(0.54, 0.92, tl) * 0.95
        rp, ruv = [], []
        for j in range(nj + 1):
            ang = 2.0 * math.pi * (j / nj)
            if j < nj:
                ca, sa = math.cos(ang), math.sin(ang)
                patella = (0.0035 * H * math.exp(-((tl - 0.505) / 0.035) ** 2)) if sa > 0.35 else 0.0
                rp.append(V(c.x + rx * ca, c.y, c.z + z_shift * H + rz * sa + patella))
            ruv.append(r_skin.uv(j / nj, 0.35 + 0.55 * (idx_l / max(1, len(leg_st) - 1))))
        Pl.append(rp)
        UVl.append(ruv)
        Wl.append(blend_weights((f'thigh_{side}', w_thg), (f'shin_{side}', w_shn), (f'foot_{side}', w_ft)))
        Cl.append((0.0, 0.0, wet_leg, 0.0))
    mb.grid(Pl, UVl, Wl, Cl, closed=True, weld_start=True, weld_end=True)

    # 3. BARE FOOT: Raised ankle collar seamlessly bridged into distal shin, heel, arch, forefoot & toes!
    fx_c = ank.x + s * 0.002 * H
    foot_st = [
        (-0.034, 0.020, 0.016, 0.020, 0.00, 0.012),  # calcaneus heel back
        (-0.010, 0.028, 0.021, 0.028, 0.00, 0.024),  # ankle talus dome overlapping distal shin!
        (0.018, 0.021, 0.021, 0.021, 0.00, 0.008),   # instep / medial arch waist
        (0.052, 0.014, 0.025, 0.014, 0.12, 0.000),   # midfoot widen
        (0.082, 0.010, 0.028, 0.010, 0.48, 0.000),   # metatarsal ball
        (0.098, 0.008, 0.027, 0.008, 0.82, 0.000),   # toe base
    ]
    if not is_hi:
        foot_st = [foot_st[0], foot_st[1], foot_st[3], foot_st[4], foot_st[5]]

    nj_f = 12 if is_hi else 8
    Pf, UVf, Wf = [], [], []
    for idx_f, (zr, yc, fw, fh, w_toe, top_dome) in enumerate(foot_st):
        cz = ank.z + zr * H
        cy = yc * H
        hw_f = fw * H * (0.95 + 0.05 * bld)
        hh_f = fh * H
        w_sh = fsstep(0.02, -0.02, zr) * 0.42
        w_to = w_toe * (1.0 - w_sh)
        w_fo = max(0.0, 1.0 - w_sh - w_to)
        rp, ruv = [], []
        for j in range(nj_f + 1):
            ang = 2.0 * math.pi * (j / nj_f)
            if j < nj_f:
                ca, sa = math.cos(ang), math.sin(ang)
                px = fx_c + hw_f * ca
                py = cy + hh_f * sa + (top_dome * H * (sa ** 2) if sa > 0 else 0.0)
                if sa < 0:
                    arch = (0.004 * H * max(0.0, -s * ca)) if (0.00 < zr < 0.06) else 0.0
                    py = max(0.001 * H + arch, cy + hh_f * 0.88 * sa)
                rp.append(V(px, py, cz))
            ruv.append(r_skin.uv(0.15 + 0.7 * (j / nj_f), 0.85 + 0.12 * (idx_f / max(1, len(foot_st) - 1))))
        Pf.append(rp)
        UVf.append(ruv)
        Wf.append(blend_weights((f'shin_{side}', w_sh), (f'foot_{side}', w_fo), (f'toes_{side}', w_to)))
    mb.grid(Pf, UVf, Wf, (0.0, 0.0, 1.0, 0.0), closed=True, weld_start=True, weld_end=(not is_hi))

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
            for tt, rm in ((-0.08, 1.0), (0.50, 0.92), (1.0, 0.62)):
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
            mb.grid(Pto, UVto, f'toes_{side}', (0.0, 0.0, 1.0, 0.0), closed=True, weld_end=True)
    else:
        for lat_f, t_len, tr_x, tr_y in ((-0.62, 0.027, 0.0076, 0.0062), (0.28, 0.021, 0.0145, 0.0052)):
            tx0 = fx_c + s * lat_f * (0.023 * H)
            Pto, UVto = [], []
            for tt, rm in ((-0.08, 1.0), (1.0, 0.65)):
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
            mb.grid(Pto, UVto, f'toes_{side}', (0.0, 0.0, 1.0, 0.0), closed=True, weld_end=True)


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

            # Orbital eye-socket & upper-lash shadow around u = 0.5 +- 0.052, v = 0.545
            orb = np.zeros_like(u)
            lash = np.zeros_like(u)
            brow_m = np.zeros_like(u)
            for es in (-1.0, 1.0):
                uc = 0.5 + es * 0.052
                du = (u - uc) / 0.035
                dv = (v - 0.545) / 0.042
                orb += np.exp(-(du * du + dv * dv))
                lash += np.exp(-(((u - uc) / 0.028) ** 2 + ((v - 0.568) / 0.010) ** 2))
                # Natural arched eyebrow
                arch_v = 0.616 + 0.011 * np.sin((u - uc) * es * 32.0)
                bw_thick = 0.014 if sex == 'M' else 0.010
                brow_m += np.exp(-(((u - uc) / 0.038) ** 2 + ((v - arch_v) / bw_thick) ** 2))

            c *= (1.0 - 0.20 * np.clip(orb, 0.0, 1.0))[..., None]
            brow_col = hr * 0.85 + sk * 0.15
            bm = np.clip(brow_m, 0.0, 1.0)[..., None]
            c = c * (1.0 - 0.84 * bm) + brow_col * (0.84 * bm)
            lm = np.clip(lash, 0.0, 1.0)[..., None]
            c = c * (1.0 - 0.72 * lm) + (hr * 0.45)[None, None, :] * (0.72 * lm)

            # Nostril shading & nose bridge highlight
            nost = np.exp(-(((u - 0.483) / 0.010) ** 2 + ((v - 0.408) / 0.013) ** 2)) + \
                   np.exp(-(((u - 0.517) / 0.010) ** 2 + ((v - 0.408) / 0.013) ** 2))
            bridge_hi = np.exp(-(((u - 0.5) / 0.015) ** 2)) * sstep(0.41, 0.47, v) * sstep(0.61, 0.53, v)
            c *= (1.0 - 0.52 * np.clip(nost, 0.0, 1.0) + 0.08 * bridge_hi)[..., None]

            # Natural coastal lips + mouth commissure line (v ~ 0.29..0.33)
            m_lat = np.exp(-(((u - 0.5) / 0.045) ** 2))
            lips = np.exp(-(((v - 0.311) / 0.025) ** 2)) * m_lat
            cleft = np.exp(-(((v - 0.311) / 0.006) ** 2)) * np.exp(-(((u - 0.5) / 0.040) ** 2))
            lip_rgb = sk * np.array([0.96, 0.66, 0.64], dtype=np.float32)
            lk = np.clip(lips * 0.72, 0.0, 1.0)[..., None]
            c = c * (1.0 - lk) + lip_rgb * lk
            c *= (1.0 - 0.48 * np.clip(cleft, 0.0, 1.0))[..., None]

            # Subtle stubble shadow on Rider 2 (24yo male)
            if idx == 2:
                jaw_st = sstep(0.36, 0.18, v) * np.exp(-(((u - 0.5) / 0.14) ** 2)) * pore
                c *= (1.0 - 0.12 * jaw_st)[..., None]

            h_map = 0.5 + 0.06 * pore + 0.10 * brow_m - 0.12 * cleft - 0.15 * nost
            r_map = 0.44 - 0.10 * bridge_hi - 0.12 * lips + 0.16 * brow_m
            ao_map = 1.0 - 0.22 * orb - 0.45 * nost - 0.30 * cleft
            return c, h_map, r_map, ao_map

        paint_rect(base, height, rough, ao, R_FACE[idx], fn_face)

        # 2. Eyeball Atlas (sclera, limbal ring, radial iris fibers, dark pupil, upper lid AO)
        def fn_eye(u, v, ir=ir):
            dx = (u - 0.5) / 0.46
            dy = (v - 0.5) / 0.46
            r = np.sqrt(dx * dx + dy * dy)
            ang = np.arctan2(dy, dx)
            sclera = np.array([0.93, 0.91, 0.89], dtype=np.float32)[None, None, :] * (0.94 + 0.06 * (1.0 - np.clip(r, 0.0, 1.0)))[..., None]
            # Radial iris fibers
            fib = 0.82 + 0.28 * np.sin(ang * 22.0 + r * 8.0) * np.cos(ang * 13.0)
            iris_c = ir[None, None, :] * fib[..., None]
            # Dark limbal ring around iris edge (r ~ 0.46)
            limbal = sstep(0.36, 0.47, r) * sstep(0.53, 0.45, r)
            iris_c *= (1.0 - 0.55 * limbal)[..., None]
            iris_mask = sstep(0.50, 0.44, r)[..., None]
            pupil_mask = sstep(0.21, 0.16, r)[..., None]
            c = sclera * (1.0 - iris_mask) + iris_c * iris_mask
            c = c * (1.0 - pupil_mask) + np.array([0.02, 0.02, 0.025], dtype=np.float32) * pupil_mask
            # Subtle upper eyelid shadow across top of cornea
            lid_ao = 1.0 - 0.28 * sstep(0.15, 0.75, dy)
            c *= lid_ao[..., None]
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
        set_b('hair_a', rx=-0.35)
        set_b('hair_b', rx=-0.30)
        set_b('thigh_L', rx=-0.75)
        set_b('shin_L', rx=0.85)
        set_b('foot_L', rx=0.15)
        set_b('thigh_R', rx=0.52)
        set_b('shin_R', rx=0.45)
        set_b('foot_R', rx=0.35)
        set_b('upper_arm_R', rx=0.25, rz=0.18)
        set_b('forearm_R', rx=-0.72, rz=-0.25)
        set_b('fingers_R', rz=-0.8)
        set_b('upper_arm_L', rx=-0.52, rz=-0.28)
        set_b('forearm_L', rx=-0.65, rz=-0.32)
        set_b('fingers_L', rz=0.8)
        if board_ob:
            board_ob.location = arm_ob.location + V(-0.22, 0.88, 0.14)
            board_ob.rotation_euler = gltf_euler_to_blender_mat(-0.18, 0.10, 1.18).to_euler()

    elif phase_name == 'glide':
        sy = 1.18 * stance
        set_b('pelvis', rx=0.12, ry=sy, rz=-0.06 * stance)
        set_b('spine', rx=0.18, ry=-0.16 * stance)
        set_b('chest', rx=0.14, ry=-0.22 * stance)
        set_b('head', rx=-0.24, ry=-0.72 * stance)
        set_b('hair_a', rx=-0.28, rz=0.25 * stance)
        set_b('thigh_L', rx=-0.64, rz=0.22)
        set_b('shin_L', rx=0.76)
        set_b('foot_L', rx=-0.12)
        set_b('thigh_R', rx=-0.58, rz=-0.24)
        set_b('shin_R', rx=0.72)
        set_b('foot_R', rx=-0.12)
        arm_ob.pose.bones['pelvis'].location = R_rest['pelvis'].inverted() @ V(0, -0.09, 0)
        set_b('upper_arm_L', rx=-0.35, rz=0.68)
        set_b('forearm_L', rx=-0.42, rz=0.15)
        set_b('upper_arm_R', rx=0.25, rz=-0.65)
        set_b('forearm_R', rx=-0.38, rz=-0.15)
        if board_ob:
            board_ob.location = arm_ob.location + V(0, 0.0, 0.04)
            board_ob.rotation_euler = (0, 0, 0)

    elif phase_name == 'carve':
        sy = 1.12 * stance
        set_b('pelvis', rx=0.15, ry=sy, rz=-0.30 * stance)
        set_b('spine', rx=0.22, ry=-0.25 * stance, rz=-0.10 * stance)
        set_b('chest', rx=0.16, ry=-0.28 * stance)
        set_b('head', rx=-0.28, ry=-0.62 * stance, rz=0.18 * stance)
        set_b('hair_a', rx=-0.42, rz=0.45 * stance)
        set_b('hair_b', rx=-0.35, rz=0.35 * stance)
        set_b('thigh_L', rx=-0.78, rz=0.24)
        set_b('shin_L', rx=0.92)
        set_b('foot_L', rx=-0.14)
        set_b('thigh_R', rx=-0.72, rz=-0.24)
        set_b('shin_R', rx=0.86)
        set_b('foot_R', rx=-0.14)
        arm_ob.pose.bones['pelvis'].location = R_rest['pelvis'].inverted() @ V(-0.12 * stance, -0.13, 0)
        set_b('upper_arm_L', rx=-0.55, rz=0.88)
        set_b('forearm_L', rx=-0.35)
        set_b('upper_arm_R', rx=0.35, rz=-0.78)
        set_b('forearm_R', rx=-0.48)
        if board_ob:
            board_ob.location = arm_ob.location + V(0.03 * stance, 0.02, 0.02)
            board_ob.rotation_euler = gltf_euler_to_blender_mat(-0.06, 0.16 * stance, -0.28 * stance).to_euler()

    elif phase_name == 'walk':
        set_b('pelvis', ry=0.05)
        set_b('spine', rx=0.03)
        set_b('head', ry=-0.08)
        set_b('thigh_L', rx=-0.32)
        set_b('shin_L', rx=0.24)
        set_b('thigh_R', rx=0.24)
        set_b('shin_R', rx=0.18)
        set_b('upper_arm_R', rx=-0.12, rz=0.22)
        set_b('forearm_R', rx=-0.78, rz=0.38)
        set_b('upper_arm_L', rx=0.22, rz=0.10)
        set_b('forearm_L', rx=-0.22)
        if board_ob:
            board_ob.location = arm_ob.location + V(-0.23, 0.92, 0.04)
            board_ob.rotation_euler = gltf_euler_to_blender_mat(0.12, 0.04, 1.38).to_euler()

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
    aim_cam((0.25, 1.22, 4.45), (0.0, 0.92, 0.0), lens=43.0)
    sc.render.filepath = os.path.join(OUT, 'check_lineup_front.jpg')
    bpy.ops.render.render(write_still=True)

    aim_cam((0.10, 1.56, 2.35), (0.0, 1.50, 0.0), lens=60.0)
    sc.render.filepath = os.path.join(OUT, 'check_faces_close.jpg')
    bpy.ops.render.render(write_still=True)

    # Sheet 3: Action poses check (0: run carrying board, 1: goofy glide crouch, 2: regular deep carve, 3: walk tucked board)
    poses = [('run', 1.0), ('glide', -1.0), ('carve', 1.0), ('walk', -1.0)]
    for i, (pname, st) in enumerate(poses):
        rigs[i].location = V(xs[i] * 1.15, 0, 0)
        apply_check_pose(rigs[i], boards_hi[i], pname, stance=st)
    aim_cam((0.85, 1.30, 4.45), (0.0, 0.85, 0.0), lens=42.0)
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
