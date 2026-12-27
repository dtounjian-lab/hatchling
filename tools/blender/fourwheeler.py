"""Coastal beach-patrol utility quad ATV with articulated suspension, rider, and optional passenger.

Run from the worktree root:
    blender -b --python tools/blender/fourwheeler.py -- --export --views all --samples 24

Conventions:
  - Geometry is authored in glTF vehicle meters (+X driver left, +Y up from sand, +Z forward)
    and rotated by Rx(+90 deg) into Blender Z-up space (facing -Y, +Z up) so glTF export with
    export_yup=True reproduces exact glTF (+Y up, +Z forward) coordinates and node pivots.
  - Produces High (<part>) and Low (<part>_low, >= 55% fewer triangles) meshes inside
    public/assets/models/fourwheeler.glb, compressed with WebP PBR maps and EXT_meshopt_compression.
"""
import json
import math
import os
import struct
import subprocess
import sys
import time

import bpy
import numpy as np
from mathutils import Vector

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

from beach_props_lib import core
from beach_props_lib.core import (
    Atlas,
    Part,
    Prop,
    Region,
    clean_part,
    fix_winding,
    grid_part,
    make_material,
    merge_parts,
    mesh_part,
    ribbon_part,
    rot_x,
    rot_y,
    rot_z,
    tube_part,
    write_png,
)
from beach_props_lib.noise import F, fbm, hash01, mix, ridged, smoothstep

TAU = 2.0 * math.pi
SRC_DIR = os.path.join(ROOT, "assets_src", "fourwheeler")
OUT_DIR = os.path.join(ROOT, "tools", "blender", "out", "fourwheeler")
GLB_PATH = os.path.join(ROOT, "public", "assets", "models", "fourwheeler.glb")
CLI = "@gltf-transform/cli@4.5.1"

# glTF (+X left, +Y up, +Z forward) -> Blender (+X left, -Y forward, +Z up), det = +1
M_G2B = np.array([[1.0, 0.0, 0.0], [0.0, 0.0, -1.0], [0.0, 1.0, 0.0]], dtype=np.float64)

# Shared vehicle dimensions & pivots in glTF meters (must match src/world/fourwheeler.js)
HALF_WB = 0.64       # wheelbase = 1.28 m
HALF_TRACK = 0.47    # track width = 0.94 m (outer width with 0.24 m tires = 1.18 m)
TIRE_R = 0.312       # unloaded outer lug radius (contact radius ~0.304 m)
TIRE_W = 0.242       # balloon tire width

PIVOTS = {
    "chassis_body": (0.0, 0.0, 0.0),
    "lights_lens": (0.0, 0.0, 0.0),
    "cooler": (0.0, 0.89, -0.83),
    "handlebars": (0.0, 0.90, 0.35),
    "wheel_l": (0.0, 0.0, 0.0),
    "wheel_r": (0.0, 0.0, 0.0),
    "knuckle_l": (0.41, 0.308, 0.64),
    "knuckle_r": (-0.41, 0.308, 0.64),
    "susp_fl": (0.155, 0.335, 0.64),
    "susp_fr": (-0.155, 0.335, 0.64),
    "susp_rl": (0.155, 0.335, -0.64),
    "susp_rr": (-0.155, 0.335, -0.64),
    "rider_lower": (0.0, 0.0, 0.0),
    "rider_torso": (0.0, 0.90, -0.17),
    "rider_head": (0.0, 1.285, -0.085),
    "rider_uarm_l": (0.176, 1.212, -0.10),
    "rider_uarm_r": (-0.176, 1.212, -0.10),
    "rider_farm_l": (0.0, 0.0, 0.0),
    "rider_farm_r": (0.0, 0.0, 0.0),
    "pass_lower": (0.0, 0.0, 0.0),
    "pass_torso": (0.0, 0.915, -0.52),
    "pass_head": (0.0, 1.275, -0.49),
}


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    opts = {"views": [], "export": False, "samples": 24, "tag": ""}
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == "--views" and i + 1 < len(argv):
            v = argv[i + 1]
            opts["views"] = ["front34_solo", "side_solo", "front34_passenger", "closeup_wheel", "rear34"] if v == "all" else [x for x in v.split(",") if x and x != "none"]
            i += 1
        elif a == "--samples" and i + 1 < len(argv):
            opts["samples"] = int(argv[i + 1])
            i += 1
        elif a == "--tag" and i + 1 < len(argv):
            opts["tag"] = argv[i + 1]
            i += 1
        elif a == "--export":
            opts["export"] = True
        i += 1
    return opts


def _norm(v, axis=-1):
    v = np.asarray(v, dtype=np.float64)
    return v / np.maximum(np.linalg.norm(v, axis=axis, keepdims=True), 1e-12)


# --------------------------------------------------------------------------- Parametric Lofting Primitives

def loft_sections(region, sections, closed_ring=True, cap_a=True, cap_b=True, u0=0.0, u1=1.0, v0=0.0, v1=1.0, swap_uv=False):
    """Loft a surface through a list of cross-section rings, each of shape (M, 3).
    Computes smooth analytical/finite-difference vertex normals and optional end caps."""
    P = np.asarray(sections, dtype=np.float64)  # (N, M, 3)
    n, m, _ = P.shape
    if closed_ring:
        # Append seam column wrapping to index 0 for clean UVs
        P_ext = np.concatenate([P, P[:, :1, :]], axis=1)
        m_ext = m + 1
    else:
        P_ext = P
        m_ext = m

    # Longitudinal tangent dP/ds
    dS = np.zeros_like(P_ext)
    dS[1:-1] = P_ext[2:] - P_ext[:-2]
    dS[0] = P_ext[1] - P_ext[0]
    dS[-1] = P_ext[-1] - P_ext[-2]

    # Circumferential tangent dP/dt
    dT = np.zeros_like(P_ext)
    if closed_ring:
        dT[:, :-1] = np.roll(P, -1, axis=1) - np.roll(P, 1, axis=1)
        dT[:, -1] = dT[:, 0]
    else:
        dT[:, 1:-1] = P_ext[:, 2:] - P_ext[:, :-2]
        dT[:, 0] = P_ext[:, 1] - P_ext[:, 0]
        dT[:, -1] = P_ext[:, -1] - P_ext[:, -2]

    Nrm = np.cross(dT, dS)
    # Check outward orientation against section centroids
    cent = P.mean(axis=1, keepdims=True)
    out_dir = P_ext - cent
    if np.sum(Nrm * out_dir) < 0:
        Nrm = -Nrm
    Nrm = _norm(Nrm, axis=-1)

    # Arc-length U parameterization
    c_line = P.mean(axis=1)
    seg = np.linalg.norm(c_line[1:] - c_line[:-1], axis=1)
    s_param = np.concatenate([[0.0], np.cumsum(seg)])
    s_param = s_param / max(float(s_param[-1]), 1e-9)
    t_param = np.linspace(0.0, 1.0, m_ext)

    RU = u0 + (u1 - u0) * np.repeat(s_param[:, None], m_ext, axis=1)
    RV = v0 + (v1 - v0) * np.repeat(t_param[None, :], n, axis=0)
    au, av = region.uv(RV, RU) if swap_uv else region.uv(RU, RV)

    idx = np.arange(n * m_ext).reshape(n, m_ext)
    a = idx[:-1, :-1].ravel()
    b = idx[1:, :-1].ravel()
    c = idx[1:, 1:].ravel()
    d = idx[:-1, 1:].ravel()
    tris = np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, d], 1)])

    parts = [fix_winding(Part(P_ext.reshape(-1, 3), Nrm.reshape(-1, 3), np.stack([au.ravel(), av.ravel()], 1), tris))]

    if closed_ring and (cap_a or cap_b):
        for end_i, sgn, do_cap in ((0, -1.0, cap_a), (n - 1, 1.0, cap_b)):
            if not do_cap:
                continue
            ring = P[end_i]
            ctr = ring.mean(axis=0)
            axis_n = _norm(c_line[min(end_i + 1, n - 1)] - c_line[max(end_i - 1, 0)]) * sgn
            if np.linalg.norm(axis_n) < 1e-8:
                axis_n = np.array([0.0, 1.0, 0.0]) * sgn
            # Slightly domed cap normal for organic softness
            cv = np.vstack([ctr[None, :], ring])
            rad_n = _norm(ring - ctr[None, :], axis=-1)
            cn = np.vstack([axis_n[None, :], _norm(axis_n[None, :] * 0.82 + rad_n * 0.18, axis=-1)])
            ang = np.linspace(0.0, TAU, m, endpoint=False)
            cu_r = np.concatenate([[0.5], 0.5 + 0.42 * np.cos(ang)])
            cv_r = np.concatenate([[0.5], 0.5 + 0.42 * np.sin(ang)])
            cu, cv_uv = region.uv(u0 + (u1 - u0) * cu_r, v0 + (v1 - v0) * cv_r)
            ct = []
            for j in range(m):
                i0 = 1 + j
                i1 = 1 + (j + 1) % m
                ct.append([0, i1, i0] if sgn < 0 else [0, i0, i1])
            parts.append(fix_winding(Part(cv, cn, np.stack([cu, cv_uv], 1), np.array(ct))))

    return clean_part(merge_parts(parts))


def superellipse_ring(center, right_v, up_v, rx, ry, sides, power=2.0, pinch_bottom=0.0):
    ang = np.linspace(0.0, TAU, sides, endpoint=False)
    ca, sa = np.cos(ang), np.sin(ang)
    ex = 2.0 / max(power, 0.25)
    x = np.sign(ca) * (np.abs(ca) ** ex) * rx
    y = np.sign(sa) * (np.abs(sa) ** ex) * ry
    if pinch_bottom != 0.0:
        x *= 1.0 + pinch_bottom * np.minimum(sa, 0.0)
    c = np.asarray(center, dtype=np.float64)
    rv = np.asarray(right_v, dtype=np.float64)
    uv = np.asarray(up_v, dtype=np.float64)
    return c[None, :] + x[:, None] * rv[None, :] + y[:, None] * uv[None, :]


def rounded_box(region, center, size_xyz, rx_ang=0.0, ry_ang=0.0, rz_ang=0.0, power=4.5, sides=12, stacks=4, u0=0.0, u1=1.0, v0=0.0, v1=1.0):
    """Beveled rounded box via superellipse lofting along Z, then rotated and translated."""
    sx, sy, sz = size_xyz[0] * 0.5, size_xyz[1] * 0.5, size_xyz[2] * 0.5
    zs = np.linspace(-sz, sz, stacks + 2)
    # Taper very slightly at ends for beveled front/back faces
    rings = []
    for k, z in enumerate(zs):
        t = abs(z) / max(sz, 1e-6)
        bev = 0.88 if k in (0, len(zs) - 1) else (0.98 if k in (1, len(zs) - 2) else 1.0)
        rings.append(superellipse_ring((0.0, 0.0, z), (1, 0, 0), (0, 1, 0), sx * bev, sy * bev, sides, power=power))
    p = loft_sections(region, rings, closed_ring=True, cap_a=True, cap_b=True, u0=u0, u1=u1, v0=v0, v1=v1)
    M = np.eye(3)
    if rx_ang:
        M = rot_x(rx_ang) @ M
    if ry_ang:
        M = rot_y(ry_ang) @ M
    if rz_ang:
        M = rot_z(rz_ang) @ M
    return p.transformed(M=M, t=center)


def mirror_x(part):
    M = np.diag([-1.0, 1.0, 1.0])
    return part.transformed(M=M)


# --------------------------------------------------------------------------- Procedural PBR Texture Atlas

def define_atlas():
    atlas = Atlas("fourwheeler", 2048, pad=6, alpha=False, bg=(0.24, 0.25, 0.22), max_scale=1.35)

    # 1. Sun-faded coastal olive-drab molded utility fenders
    def paint_fender(ctx):
        x, y = ctx.U * 1.4, ctx.V * 1.0
        q3 = np.stack([x * 7.0, y * 7.0, np.zeros_like(x)], -1)
        grain = fbm(np.stack([x * 180.0, y * 180.0, np.zeros_like(x)], -1), 3, seed=11)
        mottle = fbm(q3, 4, seed=12)
        base = np.array([0.34, 0.38, 0.28], dtype=F)      # weathered utility olive
        sun_fade = np.array([0.47, 0.51, 0.39], dtype=F)  # UV sun-bleached crown
        shade = np.array([0.23, 0.26, 0.19], dtype=F)
        col = mix(shade, base, smoothstep(-0.4, 0.35, mottle))
        col = mix(col, sun_fade, 0.55 * smoothstep(0.35, 0.92, ctx.V) * (0.65 + 0.35 * mottle))
        # Coastal trail brush scratches & scuffs
        scr = smoothstep(0.86, 0.96, ridged(np.stack([x * 48.0 + y * 14.0, y * 110.0, np.zeros_like(x)], -1), 3, seed=13))
        col = mix(col, np.array([0.55, 0.57, 0.48], dtype=F), 0.35 * scr)
        # Fine damp quartz sand splash along lower wheel-arch edges (low V)
        sand_mask = smoothstep(0.24, 0.02, ctx.V) * smoothstep(-0.15, 0.45, fbm(np.stack([x * 26.0, y * 26.0, np.zeros_like(x)], -1), 3, seed=14))
        col = mix(col, np.array([0.72, 0.68, 0.58], dtype=F), 0.48 * sand_mask)
        h = (0.00014 * grain - 0.00022 * scr + 0.00018 * sand_mask).astype(F)
        rough = np.clip(0.46 + 0.12 * grain + 0.22 * scr + 0.26 * sand_mask - 0.06 * smoothstep(0.5, 0.95, ctx.V), 0.28, 0.95)
        return {"color": col, "height": h, "rough": rough, "ao": 1.0 - 0.22 * sand_mask, "metal": 0.0}

    # 2. Matte black textured plastic trim, footwells, flares, grille, pod
    def paint_black_trim(ctx):
        x, y = ctx.U * 0.9, ctx.V * 0.7
        pebble = fbm(np.stack([x * 210.0, y * 210.0, np.zeros_like(x)], -1), 3, seed=21)
        # Molded diamond anti-slip ribs in lower half for footwells
        rib_a = np.abs(np.sin((x + y) * 145.0))
        rib_b = np.abs(np.sin((x - y) * 145.0))
        diamond = smoothstep(0.75, 0.95, np.maximum(rib_a, rib_b)) * smoothstep(0.55, 0.45, ctx.V)
        col = np.array([0.115, 0.12, 0.12], dtype=F) * (0.9 + 0.16 * pebble[..., None])
        col = col + 0.025 * diamond[..., None]
        # Tracked beach sand grains in footwell crevices
        grit = smoothstep(0.15, 0.65, fbm(np.stack([x * 32.0, y * 32.0, np.zeros_like(x)], -1), 4, seed=22)) * (1.0 - 0.6 * diamond)
        sand_amt = 0.34 * grit * smoothstep(0.65, 0.15, ctx.V)
        col = mix(col, np.array([0.74, 0.69, 0.58], dtype=F), sand_amt)
        h = (0.00018 * pebble + 0.00085 * diamond).astype(F)
        return {"color": col, "height": h, "rough": 0.68 + 0.18 * sand_amt, "ao": 0.92 - 0.2 * (1.0 - diamond) * smoothstep(0.55, 0.45, ctx.V), "metal": 0.0}

    # 3. Chunky directional V-lug balloon ATV tire tread + damp sand dusting on sidewalls
    def paint_tire(ctx):
        # U wraps around tire circumference (16 V-lug pairs), V goes across cross-section:
        # V in [0.0..0.24] left sidewall, [0.24..0.76] tread crown, [0.76..1.0] right sidewall
        U, V = ctx.U, ctx.V
        lat = (V - 0.5) * 2.0  # -1..+1 across tire profile
        al = np.abs(lat)
        n_lugs = 16.0
        # Directional V-chevron sweep: center leads, shoulders trail
        phase = U * n_lugs - 0.42 * (al / 0.56) ** 1.25
        # Stagger left and right lug bars slightly and leave a narrow center channel
        side_shift = np.where(lat >= 0.0, 0.0, 0.5)
        bar_wave = np.cos((phase + side_shift) * TAU)
        in_crown = smoothstep(0.76, 0.62, al)
        center_gap = smoothstep(0.03, 0.11, al)
        # Secondary shoulder side-biters
        shoulder_knob = smoothstep(0.35, 0.72, np.cos((U * n_lugs * 0.5 + side_shift) * TAU)) * smoothstep(0.52, 0.64, al) * smoothstep(0.84, 0.72, al)
        lug = np.maximum(smoothstep(0.08, 0.42, bar_wave) * in_crown * center_gap, shoulder_knob)

        rubber_grain = fbm(np.stack([U * 140.0, V * 90.0, np.zeros_like(U)], -1), 3, seed=31)
        sand_noise = fbm(np.stack([U * 24.0, V * 18.0, np.zeros_like(U)], -1), 4, seed=32)

        dark_rub = np.array([0.105, 0.108, 0.114], dtype=F) * (0.92 + 0.14 * rubber_grain[..., None])
        lug_top = np.array([0.135, 0.138, 0.145], dtype=F) * (0.94 + 0.10 * rubber_grain[..., None])
        col = mix(dark_rub, lug_top, lug)

        # Sidewall concentric mold rings
        sw_ring = smoothstep(0.75, 0.95, np.sin(al * 120.0)) * smoothstep(0.65, 0.78, al)
        # Damp quartz sand & pale shell dust packed in tread valleys and dusting lower sidewalls
        valley_sand = (1.0 - lug) * in_crown * (0.38 + 0.34 * smoothstep(-0.2, 0.5, sand_noise))
        sidewall_sand = smoothstep(0.58, 0.88, al) * (0.28 + 0.38 * smoothstep(-0.1, 0.6, sand_noise))
        sand_tot = np.clip(np.maximum(valley_sand, sidewall_sand), 0.0, 0.82)
        col = mix(col, np.array([0.74, 0.69, 0.58], dtype=F), sand_tot * 0.62)

        height = (0.0042 * lug + 0.00035 * sw_ring + 0.00012 * rubber_grain).astype(F)
        disp = (0.0115 * lug).astype(F)  # 11.5 mm real 3D lug extrusion on High wheels!
        rough = np.clip(0.80 - 0.06 * lug + 0.14 * sand_tot, 0.62, 0.96)
        ao = np.clip(0.68 + 0.32 * lug - 0.12 * in_crown * (1.0 - lug), 0.45, 1.0)
        return {"color": col, "height": height, "disp": disp, "rough": rough, "ao": ao, "metal": 0.0}

    # 4. Pressed steel / gunmetal wheel rim & brake disc
    def paint_rim(ctx):
        x, y = (ctx.U - 0.5) * 2.0, (ctx.V - 0.5) * 2.0
        r = np.hypot(x, y)
        ang = np.arctan2(y, x)
        brushed = fbm(np.stack([r * 80.0, ang * 18.0, np.zeros_like(r)], -1), 3, seed=41)
        # 8 circular ventilation holes darkened + recessed in rim dish
        holes = np.zeros_like(r)
        for k in range(8):
            ak = k * TAU / 8.0
            hx, hy = 0.54 * math.cos(ak), 0.54 * math.sin(ak)
            holes = np.maximum(holes, smoothstep(0.145, 0.11, np.hypot(x - hx, y - hy)))
        # 4 lug bolts around center hub
        bolts = np.zeros_like(r)
        for k in range(4):
            ak = k * TAU / 4.0 + 0.39
            bx, by = 0.25 * math.cos(ak), 0.25 * math.sin(ak)
            bolts = np.maximum(bolts, smoothstep(0.06, 0.04, np.hypot(x - bx, y - by)))

        steel = np.array([0.17, 0.185, 0.195], dtype=F) * (0.92 + 0.14 * brushed[..., None])
        lip = smoothstep(0.82, 0.92, r) * smoothstep(0.99, 0.93, r)
        col = mix(steel, np.array([0.46, 0.49, 0.51], dtype=F), 0.55 * lip + 0.75 * bolts)
        col = mix(col, np.array([0.04, 0.04, 0.045], dtype=F), 0.88 * holes)
        # Salt/sand film on rim dish
        dust = smoothstep(0.1, 0.65, fbm(np.stack([x * 9.0, y * 9.0, np.zeros_like(r)], -1), 3, seed=42))
        col = mix(col, np.array([0.70, 0.66, 0.56], dtype=F), 0.18 * dust * (1.0 - holes))
        h = (0.0012 * lip + 0.0014 * bolts - 0.0028 * holes + 0.00008 * brushed).astype(F)
        metal = np.clip(0.82 * (1.0 - holes) * (1.0 - 0.4 * dust), 0.0, 0.95)
        rough = np.clip(0.36 + 0.22 * dust + 0.4 * holes - 0.1 * bolts, 0.2, 0.92)
        ao = np.clip(1.0 - 0.75 * holes - 0.15 * smoothstep(0.32, 0.28, r), 0.2, 1.0)
        return {"color": col, "height": h, "rough": rough, "ao": ao, "metal": metal}

    # 5. Tubular steel cargo racks, brush guard, frame, skid plate
    def paint_rack_steel(ctx):
        x, y = ctx.U * 1.2, ctx.V * 0.6
        n = fbm(np.stack([x * 45.0, y * 45.0, np.zeros_like(x)], -1), 4, seed=51)
        wear = smoothstep(0.76, 0.92, ridged(np.stack([x * 35.0, y * 70.0, np.zeros_like(x)], -1), 3, seed=52))
        rust = smoothstep(0.42, 0.78, fbm(np.stack([x * 18.0, y * 18.0, np.zeros_like(x)], -1), 3, seed=53)) * wear
        coat = np.array([0.13, 0.14, 0.145], dtype=F) * (0.93 + 0.12 * n[..., None])
        bare = np.array([0.52, 0.55, 0.57], dtype=F)
        ox = np.array([0.44, 0.29, 0.19], dtype=F)  # faint coastal salt rust spot
        col = mix(coat, bare, 0.65 * wear)
        col = mix(col, ox, 0.45 * rust)
        h = (-0.00018 * wear + 0.00006 * n).astype(F)
        metal = np.clip(0.58 + 0.34 * wear - 0.25 * rust, 0.15, 0.94)
        rough = np.clip(0.44 - 0.1 * wear + 0.28 * rust + 0.08 * n, 0.24, 0.88)
        return {"color": col, "height": h, "rough": rough, "ao": 1.0 - 0.15 * wear, "metal": metal}

    # 6. Engine aluminum, exhaust bronze/rust, yellow coil spring & chrome shaft
    # Split horizontally into 3 bands:
    # V in [0.0..0.42]: cast aluminum crankcase/fins
    # V in [0.42..0.72]: heat-weathered steel exhaust & muffler
    # V in [0.72..1.00]: U < 0.65 yellow powder-coat spring, U >= 0.65 bright chrome shock rod
    def paint_engine(ctx):
        U, V = ctx.U, ctx.V
        n = fbm(np.stack([U * 60.0, V * 60.0, np.zeros_like(U)], -1), 4, seed=61)
        fins = smoothstep(0.55, 0.88, np.sin(V * 220.0))

        # Aluminum band
        alu = np.array([0.56, 0.58, 0.60], dtype=F) * (0.88 + 0.18 * n[..., None])
        alu = mix(alu, np.array([0.22, 0.21, 0.19], dtype=F), 0.35 * (1.0 - fins) * smoothstep(0.2, 0.38, V))
        # Exhaust band
        exh = mix(np.array([0.38, 0.29, 0.23], dtype=F), np.array([0.26, 0.22, 0.20], dtype=F), smoothstep(-0.3, 0.5, n))
        # Spring / Chrome band
        spr = np.array([0.82, 0.62, 0.14], dtype=F) * (0.94 + 0.1 * n[..., None])
        chr_c = np.array([0.86, 0.89, 0.91], dtype=F)
        top_band = np.where((U < 0.65)[..., None], spr, chr_c)

        col = np.where((V < 0.42)[..., None], alu, np.where((V < 0.72)[..., None], exh, top_band))
        metal = np.where(V < 0.42, 0.84, np.where(V < 0.72, 0.72, np.where(U < 0.65, 0.15, 0.96)))
        rough = np.where(V < 0.42, 0.38 + 0.12 * n, np.where(V < 0.72, 0.58 + 0.14 * n, np.where(U < 0.65, 0.32, 0.12)))
        h = np.where(V < 0.42, 0.0005 * fins + 0.00008 * n, 0.0001 * n).astype(F)
        return {"color": col.astype(F), "height": h, "rough": rough.astype(F), "ao": np.ones_like(U, dtype=F) * 0.92, "metal": metal.astype(F)}

    # 7. Marine vinyl saddle & waffle rubber grips
    def paint_saddle(ctx):
        x, y = ctx.U * 0.8, ctx.V * 0.5
        grain = fbm(np.stack([x * 260.0, y * 260.0, np.zeros_like(x)], -1), 3, seed=71)
        # Stitched seam line near V = 0.22 and V = 0.78
        seam = smoothstep(0.016, 0.004, np.minimum(np.abs(ctx.V - 0.22), np.abs(ctx.V - 0.78)))
        stitch = seam * smoothstep(0.3, 0.7, np.sin(ctx.U * 340.0))
        col = np.array([0.125, 0.13, 0.138], dtype=F) * (0.93 + 0.12 * grain[..., None])
        col = mix(col, np.array([0.24, 0.24, 0.23], dtype=F), 0.5 * stitch)
        h = (0.00014 * grain - 0.0005 * seam + 0.0003 * stitch).astype(F)
        return {"color": col, "height": h, "rough": 0.58 + 0.1 * grain, "ao": 1.0 - 0.35 * seam, "metal": 0.0}

    # 8. Marine patrol cooler (off-white insulated chest + dark latches + orange/olive bungee)
    def paint_cooler(ctx):
        U, V = ctx.U, ctx.V
        n = fbm(np.stack([U * 50.0, V * 50.0, np.zeros_like(U)], -1), 3, seed=81)
        cream = np.array([0.87, 0.85, 0.79], dtype=F) * (0.95 + 0.07 * n[..., None])
        scuff = smoothstep(0.78, 0.94, ridged(np.stack([U * 40.0, V * 60.0, np.zeros_like(U)], -1), 2, seed=82))
        cream = mix(cream, np.array([0.62, 0.59, 0.53], dtype=F), 0.35 * scuff)
        # Top strip V > 0.82 is woven orange/black bungee strap + dark latch hardware
        bungee = mix(np.array([0.86, 0.35, 0.10], dtype=F), np.array([0.15, 0.15, 0.16], dtype=F),
                     smoothstep(0.2, 0.8, np.sin((U * 90.0 + V * 120.0))))
        col = np.where((V > 0.82)[..., None], bungee, cream)
        rough = np.where(V > 0.82, 0.78, 0.42 + 0.2 * scuff)
        h = np.where(V > 0.82, 0.0004 * np.sin((U * 90.0 + V * 120.0)), -0.00012 * scuff).astype(F)
        return {"color": col.astype(F), "height": h, "rough": rough.astype(F), "ao": np.ones_like(U, dtype=F), "metal": 0.0}

    # 9. Rider coastal windbreaker / sun-hoodie (weathered sage-slate ripstop nylon)
    def paint_jacket(ctx):
        x, y = ctx.U * 0.9, ctx.V * 0.9
        weave = (np.sin(x * 620.0) * np.sin(y * 620.0)) * 0.5 + 0.5
        drape = fbm(np.stack([x * 11.0, y * 16.0, np.zeros_like(x)], -1), 4, seed=91)
        wrinkle = ridged(np.stack([x * 24.0, y * 42.0, np.zeros_like(x)], -1), 3, seed=92)
        base = np.array([0.31, 0.365, 0.315], dtype=F)     # coastal sage-slate windbreaker
        sun = np.array([0.41, 0.465, 0.405], dtype=F)      # sun-faded shoulders
        dark = np.array([0.21, 0.255, 0.22], dtype=F)
        col = mix(dark, base, smoothstep(-0.35, 0.45, drape))
        col = mix(col, sun, 0.42 * smoothstep(0.45, 0.95, ctx.V))
        # Center front zipper line near U = 0.5
        zip_m = smoothstep(0.012, 0.004, np.abs(ctx.U - 0.5))
        col = mix(col, np.array([0.16, 0.17, 0.17], dtype=F), 0.75 * zip_m)
        h = (0.00008 * weave + 0.00075 * wrinkle - 0.0004 * zip_m).astype(F)
        return {"color": col, "height": h, "rough": 0.78 + 0.08 * weave, "ao": 1.0 - 0.22 * smoothstep(0.6, 0.95, wrinkle), "metal": 0.0}

    # 10. Passenger oatmeal / heather-sand cotton tee
    def paint_tee(ctx):
        x, y = ctx.U * 0.8, ctx.V * 0.8
        knit = fbm(np.stack([x * 340.0, y * 260.0, np.zeros_like(x)], -1), 2, seed=101)
        folds = fbm(np.stack([x * 13.0, y * 20.0, np.zeros_like(x)], -1), 4, seed=102)
        base = np.array([0.75, 0.71, 0.62], dtype=F)
        shade = np.array([0.60, 0.56, 0.48], dtype=F)
        col = mix(shade, base, smoothstep(-0.4, 0.5, folds)) * (0.96 + 0.07 * knit[..., None])
        h = (0.00012 * knit + 0.0006 * folds).astype(F)
        return {"color": col.astype(F), "height": h, "rough": 0.88, "ao": 0.96 + 0.04 * folds, "metal": 0.0}

    # 11. Shorts, caps, trail shoes, and polarized sunglasses
    # Quadrants in V:
    # V in [0.00..0.32]: Khaki cargo shorts (rider)
    # V in [0.32..0.58]: Olive-drab canvas shorts & cap (passenger / cap)
    # V in [0.58..0.84]: Rugged brown/charcoal trail boots & sneakers
    # V in [0.84..1.00]: Dark polarized sunglasses lens & frame
    def paint_apparel(ctx):
        U, V = ctx.U, ctx.V
        twill = fbm(np.stack([U * 280.0, V * 280.0, np.zeros_like(U)], -1), 2, seed=111)
        fold = fbm(np.stack([U * 18.0, V * 24.0, np.zeros_like(U)], -1), 3, seed=112)

        khaki = np.array([0.61, 0.55, 0.43], dtype=F) * (0.92 + 0.14 * fold[..., None] + 0.05 * twill[..., None])
        olive_c = np.array([0.34, 0.37, 0.30], dtype=F) * (0.92 + 0.14 * fold[..., None] + 0.05 * twill[..., None])
        boot_suede = np.array([0.29, 0.24, 0.19], dtype=F) * (0.90 + 0.16 * twill[..., None])
        boot_sole = np.array([0.13, 0.13, 0.135], dtype=F)
        boot = np.where((U < 0.35)[..., None], boot_sole, boot_suede)
        glasses = np.array([0.06, 0.075, 0.085], dtype=F)

        col = np.where((V < 0.32)[..., None], khaki,
              np.where((V < 0.58)[..., None], olive_c,
              np.where((V < 0.84)[..., None], boot, glasses)))
        rough = np.where(V < 0.58, 0.84, np.where(V < 0.84, 0.72, 0.14))
        metal = np.where(V >= 0.84, 0.28, 0.0)
        h = np.where(V < 0.84, 0.00014 * twill + 0.00035 * fold, 0.0).astype(F)
        return {"color": col.astype(F), "height": h, "rough": rough.astype(F), "ao": np.ones_like(U, dtype=F) * 0.95, "metal": metal.astype(F)}

    # 12. Natural sun-tanned human skin + dark hair band at V > 0.80
    def paint_skin(ctx):
        U, V = ctx.U, ctx.V
        pores = fbm(np.stack([U * 190.0, V * 190.0, np.zeros_like(U)], -1), 3, seed=121)
        tone_var = fbm(np.stack([U * 10.0, V * 10.0, np.zeros_like(U)], -1), 3, seed=122)
        tan_base = np.array([0.76, 0.54, 0.40], dtype=F)
        warm_flush = np.array([0.71, 0.45, 0.33], dtype=F)
        skin = mix(warm_flush, tan_base, smoothstep(-0.35, 0.45, tone_var)) * (0.97 + 0.05 * pores[..., None])
        hair = np.array([0.20, 0.15, 0.11], dtype=F) * (0.85 + 0.25 * fbm(np.stack([U * 140.0, V * 40.0, np.zeros_like(U)], -1), 3, seed=123)[..., None])
        col = np.where((V > 0.80)[..., None], hair, skin)
        rough = np.where(V > 0.80, 0.82, 0.63 + 0.06 * pores)
        h = np.where(V > 0.80, 0.0003 * pores, 0.00005 * pores).astype(F)
        return {"color": col.astype(F), "height": h, "rough": rough.astype(F), "ao": np.ones_like(U, dtype=F) * 0.97, "metal": 0.0}

    atlas.add(Region("fender", 768, 512, paint_fender, size=(1.4, 1.0)))
    atlas.add(Region("trim", 512, 384, paint_black_trim, size=(0.9, 0.7)))
    atlas.add(Region("tire", 768, 512, paint_tire, size=(1.96, 0.48), wrap_u=True, nstrength=1.25))
    atlas.add(Region("rim", 384, 384, paint_rim, size=(0.34, 0.34)))
    atlas.add(Region("rack", 512, 256, paint_rack_steel, size=(1.2, 0.6)))
    atlas.add(Region("engine", 384, 384, paint_engine, size=(0.6, 0.6)))
    atlas.add(Region("saddle", 384, 256, paint_saddle, size=(0.8, 0.5)))
    atlas.add(Region("cooler", 384, 256, paint_cooler, size=(0.8, 0.5)))
    atlas.add(Region("jacket", 512, 512, paint_jacket, size=(0.9, 0.9)))
    atlas.add(Region("tee", 384, 384, paint_tee, size=(0.8, 0.8)))
    atlas.add(Region("apparel", 512, 384, paint_apparel, size=(0.8, 0.6)))
    atlas.add(Region("skin", 384, 384, paint_skin, size=(0.5, 0.5)))
    return atlas


def define_lights_atlas():
    """Compact 256x256 atlas for fluted halogen headlight lenses, ruby tail-lamp lenses, and gauge face."""
    atlas = Atlas("fourwheeler_lights", 256, pad=4, alpha=False, bg=(0.85, 0.82, 0.75), max_scale=1.0)

    def paint_lens(ctx):
        U, V = ctx.U, ctx.V
        # Left half (U < 0.5): warm halogen fluted reflector lens
        # Right bottom (U >= 0.5, V < 0.5): ruby red fluted tail-lamp lens
        # Right top (U >= 0.5, V >= 0.5): dark speedometer dial with pale markings
        lx = (U * 2.0 - 0.5) * 2.0
        ly = (V - 0.5) * 2.0
        lr = np.hypot(lx, ly)
        flutes = 0.5 + 0.5 * np.sin(lx * 44.0)
        head_c = mix(np.array([0.78, 0.76, 0.70], dtype=F), np.array([1.0, 0.96, 0.84], dtype=F),
                     smoothstep(0.85, 0.12, lr) * (0.75 + 0.25 * flutes))

        tx = ((U - 0.5) * 2.0 - 0.5) * 2.0
        ty = (V * 2.0 - 0.5) * 2.0
        tr = np.hypot(tx, ty)
        tail_flute = 0.5 + 0.5 * np.sin(tx * 36.0) * np.sin(ty * 36.0)
        tail_c = mix(np.array([0.42, 0.04, 0.04], dtype=F), np.array([0.92, 0.14, 0.10], dtype=F),
                     smoothstep(0.95, 0.1, tr) * (0.7 + 0.3 * tail_flute))

        gx = ((U - 0.5) * 2.0 - 0.5) * 2.0
        gy = ((V - 0.5) * 2.0 - 0.5) * 2.0
        gr = np.hypot(gx, gy)
        ticks = smoothstep(0.62, 0.78, gr) * smoothstep(0.86, 0.80, gr) * smoothstep(0.5, 0.9, np.cos(np.arctan2(gy, gx) * 12.0))
        needle = smoothstep(0.06, 0.015, np.abs(gx * 0.7 - gy * 0.7)) * (gx > -0.05) * (gr < 0.72)
        gauge_c = np.array([0.08, 0.10, 0.11], dtype=F) + ticks[..., None] * np.array([0.55, 0.75, 0.70], dtype=F) + needle[..., None] * np.array([0.9, 0.35, 0.15], dtype=F)

        col = np.where((U < 0.5)[..., None], head_c, np.where((V < 0.5)[..., None], tail_c, gauge_c))
        h = np.where(U < 0.5, 0.0006 * flutes, np.where(V < 0.5, 0.0005 * tail_flute, 0.0)).astype(F)
        return {"color": col.astype(F), "height": h, "rough": np.full_like(U, 0.16, dtype=F), "ao": np.ones_like(U, dtype=F), "metal": np.full_like(U, 0.1, dtype=F)}

    atlas.add(Region("lens", 240, 240, paint_lens, size=(0.24, 0.24)))
    return atlas


# --------------------------------------------------------------------------- Wheel, Rim & Hub Builder

def build_wheel(atlas, side=1, low=False):
    """Chunky balloon ATV tire + steel dish rim + hub + lug bolts at origin (0,0,0).
    side = +1 for Left wheel (+X outer face), -1 for Right wheel (-X outer face)."""
    r_tire = atlas["tire"]
    r_rim = atlas["rim"]

    n_u = 20 if low else 48
    n_v = 10 if low else 22
    us = np.linspace(0.0, 1.0, n_u + 1)
    vs = np.linspace(0.0, 1.0, n_v + 1)

    r_outer = TIRE_R - (0.0 if not low else 0.003)
    r_rim_bead = 0.134
    half_w = TIRE_W * 0.5

    def carcass(U, V):
        ang = U * TAU
        # Cross-section angle from left inner bead (-pi*0.84) across crown (0) to right inner bead (+pi*0.84)
        phi = (V - 0.5) * (math.pi * 1.68)
        c_phi = np.cos(phi)
        s_phi = np.sin(phi)
        rad = r_rim_bead + (r_outer - r_rim_bead) * np.clip((c_phi + 0.52) / 1.52, 0.0, 1.0) ** 0.56
        lat_x = half_w * np.sign(s_phi) * (np.abs(s_phi) ** 0.76) * (0.66 + 0.34 * np.clip(c_phi + 0.65, 0.0, 1.0))
        y = rad * np.cos(ang)
        z = rad * np.sin(ang)
        return np.stack([lat_x, y, z], axis=-1)

    tire_part = grid_part(r_tire, carcass, us, vs, disp=(not low), disp_scale=1.0)

    # Steel wheel rim (match n_u angular segments so rim flange meets rubber sidewall seamlessly on High and Low!)
    rim_sides = n_u
    s_sgn = float(side)
    rim_stations_x = [
        (0.092 * s_sgn, 0.002),
        (0.092 * s_sgn, 0.044),
        (0.070 * s_sgn, 0.052),
        (0.048 * s_sgn, 0.118),
        (0.080 * s_sgn, 0.146),
        (0.095 * s_sgn, 0.156),
        (0.086 * s_sgn, 0.148),
        (-0.084 * s_sgn, 0.148),
        (-0.092 * s_sgn, 0.155),
        (-0.072 * s_sgn, 0.130),
        (-0.056 * s_sgn, 0.062),
        (-0.056 * s_sgn, 0.002),
    ]
    if low:
        rim_stations_x = [rim_stations_x[i] for i in (0, 1, 3, 4, 5, 6, 7, 9, 11)]

    rings = []
    for x_pos, rad in rim_stations_x:
        ang = np.linspace(0.0, TAU, rim_sides, endpoint=False)
        # Ensure consistent outward normal regardless of left/right side
        y = rad * np.cos(ang)
        z = rad * np.sin(ang) * s_sgn
        rings.append(np.stack([np.full_like(y, x_pos), y, z], axis=1))

    # Map rim UV radially on outer dish so the 8 holes & 4 bolts align cleanly
    P_rim = np.asarray(rings, dtype=np.float64)
    rim_part = loft_sections(r_rim, P_rim, closed_ring=True, cap_a=False, cap_b=False)
    # Reproject UVs of rim onto circular polar coordinates (0.5 + y/(2*0.165), 0.5 + z/(2*0.165))
    ruv_u = np.clip(0.5 + rim_part.verts[:, 1] / 0.33, 0.02, 0.98)
    ruv_v = np.clip(0.5 + rim_part.verts[:, 2] / 0.33, 0.02, 0.98)
    au, av = r_rim.uv(ruv_u, ruv_v)
    rim_part = Part(rim_part.verts, rim_part.normals, np.stack([au, av], 1), rim_part.tris)

    parts = [tire_part, rim_part]
    if not low:
        # Inner brake disc rotor
        disc_rings = []
        for x_d, r_d in ((-0.072 * s_sgn, 0.055), (-0.072 * s_sgn, 0.118), (-0.080 * s_sgn, 0.118), (-0.080 * s_sgn, 0.055)):
            ang = np.linspace(0.0, TAU, 20, endpoint=False)
            disc_rings.append(np.stack([np.full(20, x_d), r_d * np.cos(ang), r_d * np.sin(ang) * s_sgn], axis=1))
        parts.append(loft_sections(r_rim, disc_rings, closed_ring=True, cap_a=False, cap_b=False))

    return clean_part(merge_parts(parts))


# --------------------------------------------------------------------------- Suspension & Steering Parts

def build_suspension_corner(atlas, side=1, front=True):
    """Articulated double A-arm + CV half-shaft + helical coil-over shock absorber.
    Authored in world glTF coords, later shifted to PIVOTS['susp_...'] = (+/-0.155, 0.335, +/-0.64)."""
    r_rack = atlas["rack"]
    r_eng = atlas["engine"]
    r_trim = atlas["trim"]

    s = float(side)
    zc = HALF_WB if front else -HALF_WB
    x_in = 0.155 * s
    x_out = 0.415 * s
    parts = []

    # Lower A-arm wishbone (2 spread frame pivots -> lower ball joint)
    for dz in (-0.11, 0.11):
        pts = np.array([
            [x_in, 0.305, zc + dz],
            [(x_in + x_out) * 0.5, 0.292, zc + dz * 0.55],
            [x_out, 0.275, zc + dz * 0.12],
        ])
        parts.append(tube_part(r_rack, pts, 0.014, sides=8))
    # Lower A-arm cross brace (shock lower mount)
    x_mid = 0.295 * s
    parts.append(tube_part(r_rack, np.array([[x_mid, 0.292, zc - 0.06], [x_mid, 0.292, zc + 0.06]]), 0.013, sides=6))

    # Upper A-arm wishbone
    for dz in (-0.085, 0.085):
        pts = np.array([
            [x_in + 0.015 * s, 0.415, zc + dz],
            [(x_in + x_out) * 0.5, 0.402, zc + dz * 0.5],
            [x_out - 0.015 * s, 0.375, zc + dz * 0.1],
        ])
        parts.append(tube_part(r_rack, pts, 0.012, sides=8))

    # CV axle shaft + ribbed rubber CV boots
    axle_pts = np.linspace(0.13 * s, 0.42 * s, 10)
    axle_rad = np.array([0.028, 0.033, 0.029, 0.014, 0.014, 0.014, 0.028, 0.034, 0.029, 0.022])
    pts_ax = np.stack([axle_pts, np.linspace(0.34, 0.312, 10), np.full(10, zc)], axis=1)
    parts.append(tube_part(r_trim, pts_ax, axle_rad, sides=10))

    # Angled coil-over shock absorber (lower A-arm mount -> upper shock tower)
    p_bot = np.array([0.305 * s, 0.305, zc])
    p_top = np.array([0.195 * s, 0.615, zc - (0.02 if front else -0.02)])
    # Chrome damper shaft (U in [0.68..0.95], V in [0.75..0.98] of engine region)
    parts.append(tube_part(r_eng, np.array([p_bot, p_top]), 0.011, sides=8, u0=0.72, u1=0.95, v0=0.76, v1=0.96))
    # Upper damper body cylinder
    p_mid = p_bot + (p_top - p_bot) * 0.48
    parts.append(tube_part(r_rack, np.array([p_mid, p_top]), 0.021, sides=10))

    # True 3D helical yellow coil spring wrapping around the shock!
    turns = 7.5
    n_sp = 64
    ts = np.linspace(0.12, 0.88, n_sp)
    axis_v = p_top - p_bot
    ax_u = _norm(axis_v)
    perp1 = _norm(np.cross(ax_u, np.array([0.0, 0.0, 1.0])))
    perp2 = _norm(np.cross(ax_u, perp1))
    ang = ts * turns * TAU
    r_coil = 0.032
    helix = (p_bot[None, :] + ts[:, None] * axis_v[None, :]
             + r_coil * (np.cos(ang)[:, None] * perp1[None, :] + np.sin(ang)[:, None] * perp2[None, :]))
    parts.append(tube_part(r_eng, helix, 0.0058, sides=6, u0=0.08, u1=0.58, v0=0.76, v1=0.96))

    return clean_part(merge_parts(parts))


def build_knuckle(atlas, side=1):
    r_rack = atlas["rack"]
    s = float(side)
    zc = HALF_WB
    parts = [
        rounded_box(r_rack, (0.41 * s, 0.312, zc), (0.055, 0.135, 0.085), sides=10, stacks=2),
        # Tie-rod steering arm projecting slightly back
        tube_part(r_rack, np.array([[0.40 * s, 0.295, zc], [0.365 * s, 0.30, zc - 0.095]]), 0.012, sides=6),
    ]
    return clean_part(merge_parts(parts))


def build_handlebars(atlas, lights_atlas, low=False):
    """Steering column, speedometer pod, swept tubular steel bars, waffle grips, levers, thumb throttle.
    Authored in world glTF coords around pivot (0, 0.90, 0.35)."""
    r_rack = atlas["rack"]
    r_trim = atlas["trim"]
    r_sad = atlas["saddle"]
    r_lens = lights_atlas["lens"]
    sides_t = 6 if low else 12
    parts = []

    # Steering stem & riser clamp
    stem = np.array([[0.0, 0.78, 0.38], [0.0, 0.93, 0.343], [0.0, 1.045, 0.315]])
    parts.append(tube_part(r_rack, stem, 0.019, sides=sides_t))
    parts.append(rounded_box(r_trim, (0.0, 1.045, 0.315), (0.095, 0.045, 0.065), rx_ang=-0.25, sides=8 if low else 12, stacks=2))

    # Swept handlebar tube (left grip -> center clamp -> right grip)
    # Grip centers sit at (+/- 0.370, 1.140, 0.275)
    bar_pts = np.array([
        [0.395, 1.142, 0.262],
        [0.320, 1.138, 0.290],
        [0.215, 1.130, 0.315],
        [0.140, 1.055, 0.315],
        [0.0, 1.050, 0.315],
        [-0.140, 1.055, 0.315],
        [-0.215, 1.130, 0.315],
        [-0.320, 1.138, 0.290],
        [-0.395, 1.142, 0.262],
    ])
    parts.append(tube_part(r_rack, bar_pts, 0.0125, sides=sides_t))
    if not low:
        # Crossbar brace
        parts.append(tube_part(r_rack, np.array([[0.19, 1.118, 0.314], [-0.19, 1.118, 0.314]]), 0.008, sides=8))

    # Waffle rubber handgrips + bar-end caps + brake levers
    for s in (1.0, -1.0):
        g0 = np.array([0.285 * s, 1.135, 0.303])
        g1 = np.array([0.405 * s, 1.143, 0.258])
        parts.append(tube_part(r_sad, np.array([g0, g1]), 0.0185, sides=8 if low else 14))
        if not low:
            # Switch housing & brake lever ahead of grip
            parts.append(rounded_box(r_trim, (0.265 * s, 1.136, 0.308), (0.036, 0.044, 0.042), sides=8, stacks=2))
            lev = np.array([
                [0.275 * s, 1.134, 0.330],
                [0.335 * s, 1.132, 0.340],
                [0.382 * s, 1.134, 0.322],
            ])
            parts.append(tube_part(r_rack, lev, [0.007, 0.0055, 0.0065], sides=6))

    # Speedometer / instrument pod mounted ahead/above center clamp
    pod = rounded_box(r_trim, (0.0, 1.135, 0.338), (0.175, 0.075, 0.115), rx_ang=-0.52, sides=8 if low else 14, stacks=2)
    parts.append(pod)

    # Emissive speedometer dial face (returned separately so it joins lights_lens or handlebars?
    # Keeping gauge face on handlebars with trim dark hood and placing an emissive dial quad on lights_lens?
    # Wait: handlebars steer! So let's keep handlebars single-material on `fourwheeler` atlas with a crisp painted dial!)
    return clean_part(merge_parts(parts))


# --------------------------------------------------------------------------- Chassis Body, Fenders, Racks, Engine & Cooler

def build_chassis_and_lenses(atlas, lights_atlas, low=False):
    r_fend = atlas["fender"]
    r_trim = atlas["trim"]
    r_rack = atlas["rack"]
    r_eng = atlas["engine"]
    r_sad = atlas["saddle"]
    r_lens = lights_atlas["lens"]

    parts = []
    lens_parts = []
    t_sides = 6 if low else 10

    # 1. Molded olive-drab bodywork: continuous multi-station upper shell from front nose (+0.965) to rear tail (-0.99)
    # Stations: (z, y_center, y_edge, half_width, arch_drop)
    body_stations = [
        (0.965, 0.768, 0.736, 0.43, 0.012), # front hood brow cleanly ABOVE recessed headlights
        (0.905, 0.812, 0.752, 0.51, 0.020), # front cowling curve
        (0.760, 0.848, 0.785, 0.578, 0.020),# front wheel arch peak
        (0.540, 0.855, 0.765, 0.578, 0.028),# behind front wheel crown
        (0.370, 0.912, 0.565, 0.440, 0.075),# front fender trailing skirt narrowing to tank
        (0.240, 0.952, 0.605, 0.252, 0.050),# fuel tank shroud peak
        (0.060, 0.882, 0.562, 0.222, 0.040),# tank-to-saddle waist
        (-0.18, 0.842, 0.562, 0.232, 0.040),# under rider saddle side panels
        (-0.35, 0.852, 0.582, 0.452, 0.058),# rear fender rising flare
        (-0.54, 0.872, 0.792, 0.585, 0.020),# rear wheel arch forward peak
        (-0.76, 0.862, 0.782, 0.585, 0.020),# rear wheel arch aft peak
        (-0.94, 0.812, 0.665, 0.502, 0.038),# rear fender tail curve
        (-0.99, 0.735, 0.565, 0.422, 0.038),# rear tail valance
    ]
    if low:
        body_stations = [body_stations[i] for i in (0, 2, 4, 5, 7, 9, 11, 12)]

    m_lat = 9 if low else 21
    xs_u = np.linspace(-1.0, 1.0, m_lat)  # -1 right edge .. 0 center .. +1 left edge
    shell_top = []
    shell_bot = []
    for z, yc, ye, hw, drop in body_stations:
        ax = np.abs(xs_u)
        x = xs_u * hw
        y = yc * (1.0 - ax ** 2.2) + ye * (ax ** 2.2) - drop * smoothstep(0.84, 1.0, ax)
        shell_top.append(np.stack([x, y, np.full_like(x, z)], axis=1))
        shell_bot.append(np.stack([x * 0.985, y - 0.022, np.full_like(x, z)], axis=1))

    P_top = np.asarray(shell_top, dtype=np.float64)
    n_s = len(body_stations)
    us_b = np.linspace(0.0, 1.0, n_s)
    vs_b = np.linspace(0.0, 1.0, m_lat)

    def eval_grid(arr):
        def fn(U, V):
            fi = np.clip(U * (n_s - 1), 0.0, n_s - 1 - 1e-7)
            fj = np.clip(V * (m_lat - 1), 0.0, m_lat - 1 - 1e-7)
            i0 = np.floor(fi).astype(int)
            j0 = np.floor(fj).astype(int)
            ti = (fi - i0)[..., None]
            tj = (fj - j0)[..., None]
            p00 = arr[i0, j0]
            p10 = arr[np.minimum(i0 + 1, n_s - 1), j0]
            p01 = arr[i0, np.minimum(j0 + 1, m_lat - 1)]
            p11 = arr[np.minimum(i0 + 1, n_s - 1), np.minimum(j0 + 1, m_lat - 1)]
            return (p00 * (1 - ti) + p10 * ti) * (1 - tj) + (p01 * (1 - ti) + p11 * ti) * tj
        return fn

    def fender_uv(U, V):
        crown = 1.0 - np.abs(V - 0.5) * 2.0
        return U, 0.08 + 0.86 * crown

    parts.append(grid_part(r_fend, eval_grid(P_top), us_b, vs_b, flip=True, disp=False, uvmap=fender_uv))
    if not low:
        P_bot = np.asarray(shell_bot, dtype=np.float64)
        parts.append(grid_part(r_trim, eval_grid(P_bot), us_b, vs_b, flip=False, disp=False))

    # Matte-black outer fender flares & rear mudflaps
    for s in (1.0, -1.0):
        flare_f = np.array([
            [0.44 * s, 0.72, 0.94],
            [0.580 * s, 0.78, 0.78],
            [0.582 * s, 0.77, 0.55],
            [0.50 * s, 0.48, 0.34],
        ])
        parts.append(tube_part(r_trim, flare_f, 0.022, sides=6 if low else 8))
        flare_r = np.array([
            [0.48 * s, 0.46, -0.34],
            [0.588 * s, 0.78, -0.53],
            [0.588 * s, 0.77, -0.77],
            [0.51 * s, 0.42, -0.96],
        ])
        parts.append(tube_part(r_trim, flare_r, 0.024, sides=6 if low else 8))

    # 2. Contoured 2-Up Marine Vinyl Saddle + Fuel Tank Cap
    saddle_st = [
        (0.18, 0.91, 0.07, 0.035),
        (0.04, 0.86, 0.135, 0.055),
        (-0.16, 0.85, 0.168, 0.065),
        (-0.34, 0.865, 0.172, 0.068),
        (-0.53, 0.875, 0.168, 0.065),
        (-0.67, 0.87, 0.145, 0.052),
    ]
    if low:
        saddle_st = [saddle_st[i] for i in (0, 2, 4, 5)]
    sad_rings = [
        superellipse_ring((0.0, yc - hh * 0.4, z), (1, 0, 0), (0, 1, 0), hw, hh, 8 if low else 16, power=2.6)
        for z, yc, hw, hh in saddle_st
    ]
    parts.append(loft_sections(r_sad, sad_rings, closed_ring=True, cap_a=True, cap_b=True))
    if not low:
        cap_rings = [
            superellipse_ring((0.0, 0.955 + dy, 0.25), (1, 0, 0), (0, 0, 1), rad, rad, 12)
            for dy, rad in ((0.0, 0.042), (0.018, 0.040), (0.024, 0.028))
        ]
        parts.append(loft_sections(r_trim, cap_rings, closed_ring=True, cap_a=False, cap_b=True))

    # 3. Black Textured Floorboards / Footwells & Serrated Footpegs
    for s in (1.0, -1.0):
        fw_pts = np.array([
            [0.35 * s, 0.45, 0.34],
            [0.36 * s, 0.305, 0.23],
            [0.36 * s, 0.295, 0.0],
            [0.36 * s, 0.305, -0.25],
            [0.35 * s, 0.45, -0.35],
        ])
        parts.append(ribbon_part(r_trim, fw_pts, 0.31, (0.0, 1.0, 0.0), across=2, fold=0.022, double=True))
        for zp in (0.02, -0.24):
            parts.append(rounded_box(r_rack, (0.31 * s, 0.312, zp), (0.19, 0.024, 0.048), sides=8, stacks=1))

    # 4. Lower Frame Cradle, Angled Front Steel Skid Plate, Engine Block & Muffler
    skid_pts = np.array([
        [0.0, 0.235, -0.68],
        [0.0, 0.235, 0.58],
        [0.0, 0.30, 0.84],
        [0.0, 0.51, 1.02],
    ])
    parts.append(ribbon_part(r_rack, skid_pts, 0.30, (0.0, -1.0, 0.25), across=2, fold=0.025, double=True))

    for s in (1.0, -1.0):
        rail = np.array([
            [0.145 * s, 0.26, -0.82],
            [0.145 * s, 0.26, 0.68],
            [0.155 * s, 0.48, 0.96],
        ])
        parts.append(tube_part(r_rack, rail, 0.017, sides=t_sides))

    parts.append(rounded_box(r_eng, (0.0, 0.38, -0.02), (0.29, 0.22, 0.34), sides=8 if low else 14, stacks=2, u0=0.05, u1=0.95, v0=0.02, v1=0.38))
    parts.append(rounded_box(r_trim, (0.155, 0.37, -0.06), (0.08, 0.16, 0.32), sides=8 if low else 12, stacks=2))
    parts.append(rounded_box(r_eng, (0.0, 0.54, 0.03), (0.19, 0.17, 0.19), rx_ang=0.12, sides=8 if low else 12, stacks=3, u0=0.1, u1=0.9, v0=0.05, v1=0.40))
    if not low:
        hdr = np.array([
            [-0.05, 0.55, 0.13],
            [-0.17, 0.51, 0.19],
            [-0.19, 0.45, -0.10],
            [-0.21, 0.54, -0.58],
            [-0.23, 0.60, -0.74],
        ])
        parts.append(tube_part(r_eng, hdr, 0.021, sides=10, u0=0.1, u1=0.9, v0=0.45, v1=0.68))
    muf = np.array([[-0.23, 0.60, -0.70], [-0.23, 0.62, -0.96]])
    parts.append(tube_part(r_eng, muf, 0.056, sides=8 if low else 14, u0=0.1, u1=0.9, v0=0.45, v1=0.68))
    if not low:
        parts.append(tube_part(r_rack, np.array([[-0.23, 0.62, -0.96], [-0.23, 0.59, -1.02]]), 0.019, sides=8))

    # 5. Recessed Front Grille, Full-Round Dual Parabolic Headlight Housings & Rear Tail Lamps
    parts.append(rounded_box(r_trim, (0.0, 0.625, 0.895), (0.76, 0.22, 0.12), rx_ang=0.08, sides=8 if low else 12, stacks=2))
    if not low:
        for ky in range(4):
            yv = 0.555 + ky * 0.042
            parts.append(rounded_box(r_trim, (0.0, yv, 0.958), (0.24, 0.014, 0.025), sides=6, stacks=1))

    # Unobstructed full-round dual recessed parabolic headlights at x = +/- 0.285
    for s in (1.0, -1.0):
        hx, hy, hz = 0.285 * s, 0.632, 0.946
        n_l = 10 if low else 20
        bezel_rings = [
            superellipse_ring((hx, hy, hz - 0.038), (1, 0, 0), (0, 1, 0), 0.068, 0.062, n_l, power=2.1),
            superellipse_ring((hx, hy, hz + 0.018), (1, 0, 0), (0, 1, 0), 0.074, 0.067, n_l, power=2.1),
            superellipse_ring((hx, hy, hz + 0.008), (1, 0, 0), (0, 1, 0), 0.060, 0.054, n_l, power=2.1),
        ]
        parts.append(loft_sections(r_trim, bezel_rings, closed_ring=True, cap_a=False, cap_b=False))

        if not low:
            # Inner chrome parabolic reflector bowl
            refl_rings = [
                superellipse_ring((hx, hy, hz - 0.026), (1, 0, 0), (0, 1, 0), 0.016, 0.015, n_l, power=2.0),
                superellipse_ring((hx, hy, hz - 0.012), (1, 0, 0), (0, 1, 0), 0.042, 0.038, n_l, power=2.0),
                superellipse_ring((hx, hy, hz + 0.006), (1, 0, 0), (0, 1, 0), 0.059, 0.053, n_l, power=2.0),
            ]
            parts.append(loft_sections(r_eng, refl_rings, closed_ring=True, cap_a=True, cap_b=False, u0=0.70, u1=0.96, v0=0.76, v1=0.96))

        # Convex fluted halogen glass lens
        ang = np.linspace(0.0, TAU, n_l, endpoint=False)
        ca, sa = np.cos(ang), np.sin(ang)
        rx_l, ry_l = 0.060, 0.054
        ctr = np.array([hx, hy, hz + 0.018])
        rim_v = np.stack([hx + rx_l * ca, hy + ry_l * sa, np.full(n_l, hz + 0.008)], axis=1)
        lv = np.vstack([ctr[None, :], rim_v])
        ln = np.vstack([np.array([[0.0, 0.04, 1.0]]), _norm(np.stack([0.24 * ca, 0.24 * sa, np.ones(n_l)], axis=1))])
        lu_r = np.concatenate([[0.25], 0.25 + 0.20 * ca])
        lv_r = np.concatenate([[0.50], 0.50 + 0.42 * sa])
        lt = np.array([[0, 1 + j, 1 + (j + 1) % n_l] for j in range(n_l)])
        lens_parts.append(fix_winding(mesh_part(r_lens, lv, ln, np.stack([lu_r, lv_r], 1), lt)))

    # Dual rear red tail-lamp housings + emissive ruby lenses
    for s in (1.0, -1.0):
        tx, ty, tz = 0.23 * s, 0.67, -0.985
        parts.append(rounded_box(r_trim, (tx, ty, tz + 0.015), (0.105, 0.052, 0.035), sides=8, stacks=1))
        n_t = 8 if low else 12
        ang = np.linspace(0.0, TAU, n_t, endpoint=False)
        ca, sa = np.cos(ang), np.sin(ang)
        ctr = np.array([tx, ty, tz - 0.008])
        rim_v = np.stack([tx + 0.044 * ca, ty + 0.019 * sa, np.full(n_t, tz - 0.002)], axis=1)
        tv = np.vstack([ctr[None, :], rim_v])
        tn = np.tile(np.array([[0.0, 0.0, -1.0]]), (n_t + 1, 1))
        tu_r = np.concatenate([[0.75], 0.75 + 0.20 * ca])
        tv_r = np.concatenate([[0.25], 0.25 + 0.20 * sa])
        tt = np.array([[0, 1 + (j + 1) % n_t, 1 + j] for j in range(n_t)])
        lens_parts.append(fix_winding(mesh_part(r_lens, tv, tn, np.stack([tu_r, tv_r], 1), tt)))

    # 6. Heavy Tubular Steel Front Brush Guard (uprights inboard at +/-0.155 so headlights at +/-0.285 sit cleanly framed!)
    for s in (1.0, -1.0):
        upright = np.array([
            [0.15 * s, 0.45, 0.98],
            [0.155 * s, 0.55, 1.042],
            [0.155 * s, 0.76, 1.032],
            [0.15 * s, 0.855, 0.935],
        ])
        parts.append(tube_part(r_rack, upright, 0.017, sides=t_sides))
    hoop_top = np.array([
        [0.45, 0.725, 0.935], [0.465, 0.732, 1.005], [0.16, 0.742, 1.040],
        [-0.16, 0.742, 1.040], [-0.465, 0.732, 1.005], [-0.45, 0.725, 0.935],
    ])
    hoop_low = np.array([
        [0.44, 0.535, 0.925], [0.455, 0.542, 0.995], [0.16, 0.552, 1.044],
        [-0.16, 0.552, 1.044], [-0.455, 0.542, 0.995], [-0.44, 0.535, 0.925],
    ])
    parts.append(tube_part(r_rack, hoop_top, 0.0135, sides=t_sides))
    parts.append(tube_part(r_rack, hoop_low, 0.0135, sides=t_sides))
    for s in (1.0, -1.0):
        parts.append(tube_part(r_rack, np.array([[0.455 * s, 0.542, 0.995], [0.465 * s, 0.732, 1.005]]), 0.013, sides=t_sides))

    # 7. Front & Rear Tubular Steel Cargo Racks (+ passenger side grab rails on rear rack!)
    # Front rack: z in [0.44..0.89], y = 0.875, x in [-0.45..+0.45]
    fr_loop = np.array([
        [0.44, 0.875, 0.44], [0.45, 0.875, 0.85], [0.36, 0.88, 0.90],
        [-0.36, 0.88, 0.90], [-0.45, 0.875, 0.85], [-0.44, 0.875, 0.44], [0.44, 0.875, 0.44],
    ])
    parts.append(tube_part(r_rack, fr_loop, 0.0135, sides=t_sides))
    # Front raised perimeter tie-down rail
    if not low:
        fr_rail = np.array([
            [0.44, 0.92, 0.47], [0.44, 0.92, 0.83], [0.35, 0.925, 0.88],
            [-0.35, 0.925, 0.88], [-0.44, 0.92, 0.83], [-0.44, 0.92, 0.47],
        ])
        parts.append(tube_part(r_rack, fr_rail, 0.010, sides=8))
    for x_slat in (-0.28, -0.10, 0.10, 0.28) if not low else (-0.22, 0.22):
        parts.append(tube_part(r_rack, np.array([[x_slat, 0.873, 0.44], [x_slat, 0.876, 0.89]]), 0.0095, sides=6))

    # Rear cargo rack: z in [-0.66..-1.03], y = 0.895, x in [-0.47..+0.47]
    rr_loop = np.array([
        [0.46, 0.895, -0.66], [0.47, 0.895, -0.99], [0.38, 0.895, -1.035],
        [-0.38, 0.895, -1.035], [-0.47, 0.895, -0.99], [-0.46, 0.895, -0.66], [0.46, 0.895, -0.66],
    ])
    parts.append(tube_part(r_rack, rr_loop, 0.014, sides=t_sides))
    for x_slat in (-0.30, -0.10, 0.10, 0.30) if not low else (-0.22, 0.22):
        parts.append(tube_part(r_rack, np.array([[x_slat, 0.893, -0.66], [x_slat, 0.893, -1.03]]), 0.010, sides=6))

    # Passenger ergonomic side grab rails flanking the rear saddle (z in [-0.44..-0.68], x = +/-0.39, y = 0.915)
    for s in (1.0, -1.0):
        grab = np.array([
            [0.31 * s, 0.85, -0.42],
            [0.395 * s, 0.92, -0.46],
            [0.415 * s, 0.925, -0.64],
            [0.45 * s, 0.895, -0.68],
        ])
        parts.append(tube_part(r_rack, grab, 0.013, sides=t_sides))

    # On Low tier, merge simplified static suspension A-arms & coil struts directly into chassis_body_low
    # to save 6 draw calls while keeping clear under-fender mechanical silhouette!
    if low:
        for s in (1.0, -1.0):
            for zc in (HALF_WB, -HALF_WB):
                parts.append(tube_part(r_rack, np.array([[0.15 * s, 0.31, zc - 0.08], [0.41 * s, 0.29, zc], [0.15 * s, 0.31, zc + 0.08]]), 0.014, sides=5))
                parts.append(tube_part(r_eng, np.array([[0.30 * s, 0.31, zc], [0.19 * s, 0.60, zc]]), 0.024, sides=6, u0=0.1, u1=0.55, v0=0.76, v1=0.96))

    return clean_part(merge_parts(parts)), clean_part(merge_parts(lens_parts))


def build_cooler(atlas, low=False):
    """Insulated off-white marine patrol cooler strapped onto rear cargo rack (z = -0.83, y = 0.90)."""
    r_cool = atlas["cooler"]
    r_trim = atlas["trim"]
    sides = 8 if low else 16
    parts = [
        # Main insulated tub
        rounded_box(r_cool, (0.0, 1.01, -0.835), (0.50, 0.22, 0.30), ry_ang=0.0, power=4.2, sides=sides, stacks=2, u0=0.04, u1=0.96, v0=0.04, v1=0.76),
        # Overhanging hinged lid
        rounded_box(r_cool, (0.0, 1.135, -0.835), (0.525, 0.052, 0.322), power=4.2, sides=sides, stacks=2, u0=0.04, u1=0.96, v0=0.30, v1=0.78),
    ]
    if not low:
        # Two dark rubber draw-latches + side handles
        for x_l in (-0.15, 0.15):
            parts.append(rounded_box(r_trim, (x_l, 1.10, -0.992), (0.035, 0.065, 0.02), sides=6, stacks=1))
        for s in (1.0, -1.0):
            parts.append(rounded_box(r_cool, (0.268 * s, 1.07, -0.835), (0.028, 0.032, 0.12), sides=6, stacks=1, u0=0.1, u1=0.9, v0=0.1, v1=0.6))
    # Two taut woven bungee tie-down straps over the lid to the rack rails
    for x_b in (-0.17, 0.17):
        strap = np.array([
            [x_b, 0.895, -0.67],
            [x_b, 1.158, -0.68],
            [x_b, 1.166, -0.835],
            [x_b, 1.158, -0.99],
            [x_b, 0.895, -1.00],
        ])
        parts.append(tube_part(r_cool, strap, 0.0085, sides=6, u0=0.05, u1=0.95, v0=0.85, v1=0.98))
    return clean_part(merge_parts(parts))


# --------------------------------------------------------------------------- Anatomical Human Builders (Rider & Passenger)

def _build_human_head(atlas, pivot, cap_olive=True, scale=1.0, low=False):
    """Natural human neck, jaw, nose, ears, form-fitting occipital hair, curved-brim cap, and polarized sunglasses."""
    r_skin = atlas["skin"]
    r_app = atlas["apparel"]
    px, py, pz = pivot
    sides = 10 if low else 22
    parts = []

    head_st = [
        (-0.038, -0.008, 0.054, 0.056),  # neck root tucked inside collar
        (0.014, 0.002, 0.050, 0.052),    # mid neck
        (0.050, 0.020, 0.058, 0.072),    # under chin / jaw angle
        (0.086, 0.025, 0.069, 0.091),    # mouth / lower cheek
        (0.126, 0.021, 0.074, 0.097),    # cheekbones / nose level
        (0.164, 0.013, 0.075, 0.097),    # brow / temples
        (0.204, 0.003, 0.069, 0.089),    # upper cranium
        (0.230, -0.004, 0.040, 0.052),   # crown
    ]
    if low:
        head_st = [head_st[i] for i in (0, 2, 4, 6, 7)]

    ang = np.linspace(0.0, TAU, sides, endpoint=False)
    ca, sa = np.cos(ang), np.sin(ang)
    rings = []
    for yo, zo, rx, rz in head_st:
        x = ca * rx * scale
        z = zo * scale + sa * rz * scale
        front_ridge = np.maximum(sa, 0.0) ** 6
        if 0.07 < yo < 0.15:
            z += 0.015 * scale * front_ridge
        elif 0.044 < yo <= 0.07:
            z += 0.010 * scale * front_ridge
        y = np.full(sides, yo * scale)
        rings.append(np.stack([x + px, y + py, z + pz], axis=1))

    # Strict skin UV band V in [0.08..0.68] so dark hair band never touches skin
    parts.append(loft_sections(r_skin, rings, closed_ring=True, cap_a=True, cap_b=True, u0=0.08, u1=0.92, v0=0.08, v1=0.68))

    if not low:
        # Sculpted nose bridge & tip
        nose_pts = np.array([
            [px, py + 0.154 * scale, pz + 0.105 * scale],
            [px, py + 0.125 * scale, pz + 0.126 * scale],
            [px, py + 0.113 * scale, pz + 0.114 * scale],
        ])
        parts.append(tube_part(r_skin, nose_pts, [0.0085 * scale, 0.012 * scale, 0.0095 * scale], sides=8, u0=0.3, u1=0.7, v0=0.2, v1=0.6))
        # Ears
        for s in (1.0, -1.0):
            parts.append(rounded_box(r_skin, (px + 0.076 * s * scale, py + 0.128 * scale, pz + 0.004 * scale),
                                     (0.015 * scale, 0.044 * scale, 0.025 * scale), ry_ang=-0.22 * s, sides=8, stacks=1, u0=0.2, u1=0.6, v0=0.2, v1=0.6))
        # Form-fitting curved occipital hair hugging back of skull & temples (2.5 mm thin contour, NO blocky box!)
        hair_angs = np.linspace(math.pi * 0.92, TAU + math.pi * 0.08, 13)
        hair_sec = []
        for yo, zo, rx, rz, taper in ((0.068, 0.008, 0.055, 0.064, 0.65), (0.108, 0.016, 0.074, 0.094, 0.95), (0.148, 0.014, 0.078, 0.100, 1.0), (0.172, 0.010, 0.077, 0.099, 1.0)):
            # Restrict lower nape arc slightly narrower than temple level
            span = math.pi * (0.56 * taper)
            aa = np.linspace(-math.pi * 0.5 - span, -math.pi * 0.5 + span, 11)
            hx = np.cos(aa) * (rx + 0.003) * scale + px
            hz = (zo + np.sin(aa) * (rz + 0.0035)) * scale + pz
            hy = np.full_like(hx, yo * scale + py)
            hair_sec.append(np.stack([hx, hy, hz], axis=1))
        parts.append(loft_sections(r_skin, hair_sec, closed_ring=False, cap_a=False, cap_b=False, u0=0.1, u1=0.9, v0=0.84, v1=0.97))

    # Fitted coastal baseball cap (crown dome + curved sun brim)
    v_cap = (0.35, 0.55) if cap_olive else (0.04, 0.28)
    cap_rings = []
    for yo, zo, rx, rz in ((0.158, 0.008, 0.080, 0.103), (0.194, 0.004, 0.078, 0.099), (0.227, -0.002, 0.063, 0.081), (0.243, -0.006, 0.020, 0.026)):
        cap_rings.append(superellipse_ring((px, py + yo * scale, pz + zo * scale), (1, 0, 0), (0, 0, 1), rx * scale, rz * scale, sides, power=2.1))
    parts.append(loft_sections(r_app, cap_rings, closed_ring=True, cap_a=False, cap_b=True, u0=0.08, u1=0.92, v0=v_cap[0], v1=v_cap[1]))

    brim_pts = np.array([
        [px, py + 0.164 * scale, pz + 0.088 * scale],
        [px, py + 0.160 * scale, pz + 0.138 * scale],
        [px, py + 0.150 * scale, pz + 0.184 * scale],
    ])
    parts.append(ribbon_part(r_app, brim_pts, np.array([0.148, 0.138, 0.100]) * scale, (0.0, 1.0, 0.15),
                             u0=0.1, u1=0.9, v0=v_cap[0], v1=v_cap[1], across=4, fold=-0.019 * scale, double=True))

    # Wraparound polarized sunglasses reaching cleanly back to ears
    glass_pts = np.array([
        [px + 0.076 * scale, py + 0.142 * scale, pz + 0.012 * scale],
        [px + 0.072 * scale, py + 0.144 * scale, pz + 0.065 * scale],
        [px + 0.054 * scale, py + 0.145 * scale, pz + 0.105 * scale],
        [px, py + 0.147 * scale, pz + 0.116 * scale],
        [px - 0.054 * scale, py + 0.145 * scale, pz + 0.105 * scale],
        [px - 0.072 * scale, py + 0.144 * scale, pz + 0.065 * scale],
        [px - 0.076 * scale, py + 0.142 * scale, pz + 0.012 * scale],
    ])
    parts.append(ribbon_part(r_app, glass_pts, np.array([0.009, 0.016, 0.032, 0.022, 0.032, 0.016, 0.009]) * scale, (0.0, 0.05, 1.0),
                             u0=0.1, u1=0.9, v0=0.86, v1=0.98, across=1, double=True))

    return clean_part(merge_parts(parts))


def _build_seated_leg(atlas, hip, knee, ankle, toe, shorts_v=(0.03, 0.29), scale=1.0, low=False):
    """Seamless anatomical thigh in shorts -> curved patella knee -> gastrocnemius calf -> ankle & rugged trail boot."""
    r_app = atlas["apparel"]
    r_skin = atlas["skin"]
    sides = 8 if low else 16
    parts = []

    hip = np.asarray(hip, dtype=np.float64)
    knee = np.asarray(knee, dtype=np.float64)
    ankle = np.asarray(ankle, dtype=np.float64)
    toe = np.asarray(toe, dtype=np.float64)

    # 1. Thigh inside loose-fit coastal shorts (hip -> 75% toward knee, open/tucked cuff)
    t_ax = _norm(knee - hip)
    t_right = _norm(np.cross(np.array([0.0, 1.0, 0.0]), t_ax))
    t_up = _norm(np.cross(t_ax, t_right))
    shorts_rings = []
    for u, rx, ry in ((0.0, 0.096, 0.104), (0.28, 0.093, 0.099), (0.56, 0.089, 0.094), (0.74, 0.091, 0.094), (0.76, 0.068, 0.070)):
        c = hip + (knee - hip) * u
        shorts_rings.append(superellipse_ring(c, t_right, t_up, rx * scale, ry * scale, sides, power=2.2))
    parts.append(loft_sections(r_app, shorts_rings, closed_ring=True, cap_a=True, cap_b=True, u0=0.06, u1=0.94, v0=shorts_v[0], v1=shorts_v[1]))

    # 2. Continuous organic bare leg from mid-thigh (u=0.56 inside shorts) smoothly curving around knee patella down to ankle!
    c_ax = _norm(ankle - knee)
    c_right = _norm(np.cross(np.array([0.0, 0.0, 1.0]), c_ax))
    if np.linalg.norm(c_right) < 0.2:
        c_right = np.array([1.0, 0.0, 0.0])
    c_fwd = _norm(np.cross(c_right, c_ax))
    bisect_fwd = _norm(t_up + c_fwd)

    p_thigh = hip + (knee - hip) * 0.58
    p_pre_k = hip + (knee - hip) * 0.86
    p_knee = knee + bisect_fwd * (0.012 * scale)
    p_post_k = knee + (ankle - knee) * 0.13 + c_fwd * (0.004 * scale)
    p_calf_hi = knee + (ankle - knee) * 0.30 - c_fwd * (0.012 * scale)  # gastrocnemius swell behind shin!
    p_calf_mid = knee + (ankle - knee) * 0.56 - c_fwd * (0.006 * scale)
    p_ank_hi = knee + (ankle - knee) * 0.84
    p_ank = ankle

    raw_pts = [
        (p_thigh, 0.074, 0.076),
        (p_pre_k, 0.066, 0.068),
        (p_knee, 0.061, 0.065),
        (p_post_k, 0.058, 0.062),
        (p_calf_hi, 0.062, 0.069),
        (p_calf_mid, 0.051, 0.056),
        (p_ank_hi, 0.039, 0.043),
        (p_ank, 0.041, 0.045),
    ]
    if low:
        raw_pts = [raw_pts[i] for i in (0, 2, 4, 6, 7)]

    # Compute smooth Frenet/parallel-transport frames along leg centerline so knee bend has zero twist or pinch!
    centers = np.array([p[0] for p in raw_pts], dtype=np.float64)
    tang = np.zeros_like(centers)
    tang[1:-1] = centers[2:] - centers[:-2]
    tang[0] = centers[1] - centers[0]
    tang[-1] = centers[-1] - centers[-2]
    tang = _norm(tang, axis=-1)

    leg_rings = []
    lat_ref = t_right.copy()
    for idx_s, (_, rx, ry) in enumerate(raw_pts):
        tg = tang[idx_s]
        rv = _norm(lat_ref - tg * np.dot(lat_ref, tg))
        lat_ref = rv
        fv = _norm(np.cross(rv, tg))
        leg_rings.append(superellipse_ring(centers[idx_s], rv, fv, rx * scale, ry * scale, sides, power=2.05))

    parts.append(loft_sections(r_skin, leg_rings, closed_ring=True, cap_a=True, cap_b=True, u0=0.1, u1=0.9, v0=0.10, v1=0.66))

    # 3. Sculpted coastal trail boot / sneaker with ankle cuff, instep tongue, and lugged rubber sole
    f_dir = _norm(np.array([toe[0] - ankle[0], 0.0, toe[2] - ankle[2]]))
    f_right = _norm(np.cross(np.array([0.0, 1.0, 0.0]), f_dir))
    if not low:
        # Sock & padded boot collar around lower ankle
        cuff_r = [
            superellipse_ring(ankle + np.array([0, 0.032 * scale, 0]), f_right, f_dir, 0.044 * scale, 0.048 * scale, 12, power=2.2),
            superellipse_ring(ankle - np.array([0, 0.012 * scale, 0]), f_right, f_dir, 0.049 * scale, 0.055 * scale, 12, power=2.2),
        ]
        parts.append(loft_sections(r_app, cuff_r, closed_ring=True, cap_a=True, cap_b=True, u0=0.40, u1=0.92, v0=0.60, v1=0.82))

    heel = np.array([ankle[0], toe[1] + 0.036 * scale, ankle[2]]) - f_dir * (0.048 * scale)
    shoe_st = [
        (heel, 0.045, 0.040),
        (heel + f_dir * 0.058 * scale + np.array([0, 0.014 * scale, 0]), 0.051, 0.052),
        (heel + f_dir * 0.132 * scale - np.array([0, 0.003 * scale, 0]), 0.052, 0.038),
        (toe + np.array([0, 0.020 * scale, 0]), 0.044, 0.027),
    ]
    shoe_rings = [superellipse_ring(c, f_right, (0, 1, 0), rx * scale, ry * scale, 8 if low else 14, power=2.4) for c, rx, ry in shoe_st]
    parts.append(loft_sections(r_app, shoe_rings, closed_ring=True, cap_a=True, cap_b=True, u0=0.38, u1=0.95, v0=0.60, v1=0.82))
    if not low:
        # Dark rubber lugged sole plate underneath
        sole_c = heel * 0.45 + (toe + np.array([0, 0.01 * scale, 0])) * 0.55 - np.array([0, 0.022 * scale, 0])
        ry_foot = math.atan2(f_dir[0], f_dir[2])
        parts.append(rounded_box(r_app, sole_c, (0.098 * scale, 0.018 * scale, 0.235 * scale), ry_ang=ry_foot, sides=10, stacks=1, u0=0.04, u1=0.32, v0=0.60, v1=0.82))

    return clean_part(merge_parts(parts))


def build_rider(atlas, low=False):
    """Articulated beach-patrol rider with seamless deltoid shoulder caps, 2-link IK arms, and natural hands."""
    r_app = atlas["apparel"]
    r_jkt = atlas["jacket"]
    r_skin = atlas["skin"]
    sides = 10 if low else 18

    # 1. Rider Lower Body
    pelvis_rings = [
        superellipse_ring((0.0, 0.845, -0.18), (1, 0, 0), (0, 0, 1), 0.145, 0.115, sides, power=2.3),
        superellipse_ring((0.0, 0.885, -0.175), (1, 0, 0), (0, 0, 1), 0.162, 0.122, sides, power=2.3),
        superellipse_ring((0.0, 0.935, -0.17), (1, 0, 0), (0, 0, 1), 0.152, 0.112, sides, power=2.3),
    ]
    lower_parts = [loft_sections(r_app, pelvis_rings, closed_ring=True, cap_a=True, cap_b=True, u0=0.08, u1=0.92, v0=0.04, v1=0.29)]
    for s in (1.0, -1.0):
        hip = (0.105 * s, 0.885, -0.155)
        knee = (0.232 * s, 0.725, 0.185)
        ankle = (0.272 * s, 0.375, 0.015)
        toe = (0.282 * s, 0.312, 0.145)
        lower_parts.append(_build_seated_leg(atlas, hip, knee, ankle, toe, shorts_v=(0.04, 0.29), scale=1.0, low=low))
        if not low:
            mid_t = np.array(hip) * 0.45 + np.array(knee) * 0.55 + np.array([0.078 * s, 0.01, 0.0])
            lower_parts.append(rounded_box(r_app, mid_t, (0.028, 0.095, 0.11), ry_ang=0.28 * s, sides=8, stacks=1, u0=0.1, u1=0.8, v0=0.05, v1=0.28))
    rider_lower = clean_part(merge_parts(lower_parts))

    # 2. Rider Torso (sloped natural deltoid shoulder contour)
    torso_st = [
        (0.875, -0.175, 0.146, 0.106),
        (0.925, -0.170, 0.158, 0.115),
        (1.025, -0.148, 0.166, 0.122),
        (1.135, -0.120, 0.188, 0.132),
        (1.215, -0.102, 0.204, 0.124),  # natural shoulder socket level
        (1.258, -0.092, 0.158, 0.102),  # sloped trapezius transition (no boxy shelf!)
        (1.285, -0.088, 0.102, 0.082),
        (1.308, -0.084, 0.072, 0.070),
    ]
    if low:
        torso_st = [torso_st[i] for i in (0, 1, 3, 4, 6, 7)]
    t_rings = [superellipse_ring((0.0, y, z), (1, 0, 0), (0, 0, 1), rx, rz, sides, power=2.15) for y, z, rx, rz in torso_st]
    torso_parts = [loft_sections(r_jkt, t_rings, closed_ring=True, cap_a=True, cap_b=True)]
    if not low:
        hood_pts = np.array([
            [0.092, 1.275, -0.095],
            [0.075, 1.255, -0.172],
            [0.0, 1.245, -0.200],
            [-0.075, 1.255, -0.172],
            [-0.092, 1.275, -0.095],
        ])
        torso_parts.append(tube_part(r_jkt, hood_pts, [0.025, 0.035, 0.039, 0.035, 0.025], sides=10))
    rider_torso = clean_part(merge_parts(torso_parts))

    # 3. Rider Head
    rider_head = _build_human_head(atlas, PIVOTS["rider_head"], cap_olive=True, scale=1.0, low=low)

    # 4. Rider 2-Link IK Arms with smooth hemispherical deltoid ball at shoulder pivot (0,0,0)
    arm_sides = 8 if low else 14
    uarm_st = [
        (-0.048, 0.022, 0.022),
        (-0.030, 0.048, 0.050),
        (0.0,    0.060, 0.062),
        (0.045,  0.062, 0.064),
        (0.150,  0.054, 0.056),
        (0.258,  0.047, 0.049),
        (0.285,  0.038, 0.040),
    ]
    if low:
        uarm_st = [uarm_st[i] for i in (0, 2, 4, 5, 6)]
    uarm_rings = [superellipse_ring((0.0, 0.0, z), (1, 0, 0), (0, 1, 0), rx, ry, arm_sides, power=2.05) for z, rx, ry in uarm_st]
    uarm_mesh = loft_sections(r_jkt, uarm_rings, closed_ring=True, cap_a=True, cap_b=True)

    def make_forearm(side=1):
        s = float(side)
        cuff_rings = [
            superellipse_ring((0.0, 0.0, z), (1, 0, 0), (0, 1, 0), r, r * 1.03, arm_sides, power=2.05)
            for z, r in ((-0.022, 0.039), (0.018, 0.048), (0.082, 0.050), (0.094, 0.042))
        ]
        # Continuous loft from rolled cuff -> bare forearm -> wrist -> broadened metacarpal palm -> curled fingers around grip!
        hand_st = [
            (0.084, 0.0,   0.040, 0.041, 2.05),
            (0.145, 0.0,   0.036, 0.037, 2.05),
            (0.212, 0.0,   0.029, 0.022, 2.15),  # slender oval wrist
            (0.242, 0.003, 0.041, 0.018, 2.40),  # back of hand / palm
            (0.264, 0.001, 0.041, 0.017, 2.50),  # knuckles over top of grip
            (0.276, -0.015, 0.039, 0.014, 2.50), # fingers curling around front of bar
            (0.262, -0.026, 0.036, 0.012, 2.40), # fingertips tucked under grip
        ]
        if low:
            hand_st = [hand_st[i] for i in (0, 2, 3, 5, 6)]
        skin_rings = [superellipse_ring((0.0, yo, z), (1, 0, 0), (0, 1, 0), rx, ry, arm_sides, power=pw) for z, yo, rx, ry, pw in hand_st]
        f_parts = [
            loft_sections(r_jkt, cuff_rings, closed_ring=True, cap_a=True, cap_b=True),
            loft_sections(r_skin, skin_rings, closed_ring=True, cap_a=False, cap_b=True, u0=0.12, u1=0.88, v0=0.12, v1=0.64),
        ]
        if not low:
            thumb = np.array([
                [-0.032 * s, -0.002, 0.236],
                [-0.046 * s, -0.016, 0.252],
                [-0.035 * s, -0.024, 0.264],
            ])
            f_parts.append(tube_part(r_skin, thumb, [0.013, 0.011, 0.009], sides=8, u0=0.2, u1=0.7, v0=0.15, v1=0.60))
        return clean_part(merge_parts(f_parts))

    return {
        "rider_lower": rider_lower,
        "rider_torso": rider_torso,
        "rider_head": rider_head,
        "rider_uarm_l": uarm_mesh,
        "rider_uarm_r": uarm_mesh,
        "rider_farm_l": make_forearm(1),
        "rider_farm_r": make_forearm(-1),
    }


def build_passenger(atlas, low=False):
    """Optional rear passenger seated naturally behind rider holding rear rack side grab rails."""
    r_app = atlas["apparel"]
    r_tee = atlas["tee"]
    r_skin = atlas["skin"]
    sides = 10 if low else 18
    sc = 0.95

    pelvis_rings = [
        superellipse_ring((0.0, 0.865, -0.53), (1, 0, 0), (0, 0, 1), 0.140, 0.108, sides, power=2.3),
        superellipse_ring((0.0, 0.905, -0.525), (1, 0, 0), (0, 0, 1), 0.152, 0.114, sides, power=2.3),
        superellipse_ring((0.0, 0.945, -0.52), (1, 0, 0), (0, 0, 1), 0.142, 0.105, sides, power=2.3),
    ]
    lower_parts = [loft_sections(r_app, pelvis_rings, closed_ring=True, cap_a=True, cap_b=True, u0=0.08, u1=0.92, v0=0.35, v1=0.56)]
    for s in (1.0, -1.0):
        hip = (0.105 * s, 0.90, -0.505)
        knee = (0.258 * s, 0.72, -0.195)
        ankle = (0.292 * s, 0.375, -0.275)
        toe = (0.302 * s, 0.312, -0.150)
        lower_parts.append(_build_seated_leg(atlas, hip, knee, ankle, toe, shorts_v=(0.35, 0.56), scale=sc, low=low))
    pass_lower = clean_part(merge_parts(lower_parts))

    torso_st = [
        (0.890, -0.525, 0.136, 0.098),
        (0.935, -0.520, 0.148, 0.105),
        (1.035, -0.508, 0.152, 0.108),
        (1.145, -0.498, 0.168, 0.115),
        (1.215, -0.493, 0.182, 0.108),
        (1.255, -0.491, 0.138, 0.092),
        (1.278, -0.490, 0.088, 0.074),
    ]
    if low:
        torso_st = [torso_st[i] for i in (0, 2, 4, 6)]
    t_rings = [superellipse_ring((0.0, y, z), (1, 0, 0), (0, 0, 1), rx, rz, sides, power=2.15) for y, z, rx, rz in torso_st]
    t_parts = [loft_sections(r_tee, t_rings, closed_ring=True, cap_a=True, cap_b=True)]

    # Smoothly integrated short tee sleeves + curved anatomical arms gripping rear side grab rails
    for s in (1.0, -1.0):
        sh_in = np.array([0.140 * s, 1.212, -0.493])
        sh_out = np.array([0.198 * s, 1.188, -0.500])
        sl_cuff = np.array([0.242 * s, 1.125, -0.514])
        el = np.array([0.296 * s, 1.045, -0.534])
        fore = np.array([0.352 * s, 0.978, -0.532])
        wr = np.array([0.392 * s, 0.935, -0.525])
        t_parts.append(tube_part(r_tee, np.array([sh_in, sh_out, sl_cuff]), [0.056, 0.054, 0.049], sides=8 if low else 12))
        t_parts.append(tube_part(r_skin, np.array([sh_out + (sl_cuff - sh_out) * 0.65, el, fore, wr]),
                                 [0.041, 0.038, 0.033, 0.026], sides=8 if low else 12, u0=0.1, u1=0.9, v0=0.12, v1=0.64))
        # Sculpted hand curled around tubular grab rail at x = 0.398 * s
        t_parts.append(rounded_box(r_skin, (0.398 * s, 0.922, -0.525), (0.044, 0.036, 0.070), rz_ang=-0.25 * s, sides=8 if low else 10, stacks=2, u0=0.15, u1=0.85, v0=0.15, v1=0.62))

    pass_torso = clean_part(merge_parts(t_parts))
    pass_head = _build_human_head(atlas, PIVOTS["pass_head"], cap_olive=False, scale=0.96, low=low)

    return {
        "pass_lower": pass_lower,
        "pass_torso": pass_torso,
        "pass_head": pass_head,
    }


# --------------------------------------------------------------------------- Assembly, Blender Scene & Export

def create_blender_part(name, part_gltf, pivot_gltf, material, collection, centered_already=False):
    piv = np.asarray(pivot_gltf, dtype=np.float64)
    if centered_already:
        p_local = part_gltf
    else:
        p_local = Part(part_gltf.verts - piv[None, :], part_gltf.normals, part_gltf.uvs, part_gltf.tris, part_gltf.vcol)
    p_bl = p_local.transformed(M=M_G2B)
    prop = Prop(name, p_bl, None)
    obj = core.build_object(prop, material, collection)
    obj.location = (float(piv[0]), float(-piv[2]), float(piv[1]))
    return obj, int(part_gltf.ntris)


def pose_arm_for_stage(uarm_obj, farm_obj, shoulder_g, grip_g, side=1):
    """Place upper arm and forearm in Blender stage pose using exact 2-bone IK so check renders show rider gripping bars!"""
    L1, L2 = 0.275, 0.255
    sh = np.asarray(shoulder_g, dtype=np.float64)
    gr = np.asarray(grip_g, dtype=np.float64)
    d_vec = gr - sh
    dist = min(float(np.linalg.norm(d_vec)), L1 + L2 - 0.004)
    fwd = d_vec / max(dist, 1e-6)
    # Elbow bends down (-Y) and slightly outward (+/-X)
    hint = _norm(np.array([0.42 * side, -1.0, -0.15]))
    bend_dir = _norm(hint - fwd * np.dot(hint, fwd))
    cos_a = np.clip((L1 * L1 + dist * dist - L2 * L2) / (2.0 * L1 * dist), -1.0, 1.0)
    sin_a = math.sqrt(max(0.0, 1.0 - cos_a * cos_a))
    elbow_g = sh + (fwd * cos_a + bend_dir * sin_a) * L1

    def set_bl_xform(obj, p0_g, p1_g):
        # Local +Z of mesh (which became -Y in Blender after M_G2B) must point from p0 to p1!
        p0_b = Vector((p0_g[0], -p0_g[2], p0_g[1]))
        p1_b = Vector((p1_g[0], -p1_g[2], p1_g[1]))
        obj.location = p0_b
        d_b = (p1_b - p0_b).normalized()
        # In Blender local mesh space, glTF +Z became -Y, glTF +Y became +Z
        obj.rotation_euler = d_b.to_track_quat("-Y", "Z").to_euler()

    set_bl_xform(uarm_obj, sh, elbow_g)
    set_bl_xform(farm_obj, elbow_g, gr)


def render_check_views(high_objs, samples=24, tag=""):
    """Render Cycles check views on a Florida quartz sand floor to tools/blender/out/fourwheeler/."""
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = samples
    sc.cycles.use_denoising = False
    sc.cycles.max_bounces = 3
    sc.render.resolution_x = 768
    sc.render.resolution_y = 512
    sc.render.image_settings.file_format = "PNG"
    sc.view_settings.view_transform = "AgX"

    # Sky & coastal sunlight
    w = bpy.data.worlds.new("coastal_sky")
    sc.world = w
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    out_w = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    sky = nt.nodes.new("ShaderNodeTexSky")
    sky.sun_disc = False
    sky.sun_elevation = math.radians(34.0)
    sky.sun_rotation = math.radians(135.0)
    bg.inputs["Strength"].default_value = 0.22
    nt.links.new(sky.outputs[0], bg.inputs["Color"])
    nt.links.new(bg.outputs[0], out_w.inputs["Surface"])

    sun_d = bpy.data.lights.new("check_sun", "SUN")
    sun_d.energy = 3.8
    sun_d.angle = math.radians(1.5)
    sun_d.color = (1.0, 0.94, 0.86)
    sun_o = bpy.data.objects.new("check_sun", sun_d)
    sc.collection.objects.link(sun_o)
    sun_vec = Vector((0.55, -0.62, 0.56)).normalized()
    sun_o.rotation_euler = sun_vec.to_track_quat("Z", "Y").to_euler()

    # Sand stage floor at Z = 0
    me_s = bpy.data.meshes.new("check_sand")
    me_s.from_pydata([(-14, -14, 0), (14, -14, 0), (14, 14, 0), (-14, 14, 0)], [], [(0, 1, 2, 3)])
    sand_o = bpy.data.objects.new("check_sand", me_s)
    sc.collection.objects.link(sand_o)
    mat_s = bpy.data.materials.new("check_sand_mat")
    mat_s.use_nodes = True
    bsdf_s = mat_s.node_tree.nodes.get("Principled BSDF")
    bsdf_s.inputs["Base Color"].default_value = (0.64, 0.59, 0.49, 1.0)
    bsdf_s.inputs["Roughness"].default_value = 0.88
    me_s.materials.append(mat_s)

    # Place 4 temporary stage wheel instances + pose rider arms onto grips
    wheel_clones = []
    for nm, src_key, gx, gz in (("st_fl", "wheel_l", HALF_TRACK, HALF_WB), ("st_fr", "wheel_r", -HALF_TRACK, HALF_WB),
                                ("st_rl", "wheel_l", HALF_TRACK, -HALF_WB), ("st_rr", "wheel_r", -HALF_TRACK, -HALF_WB)):
        src = high_objs[src_key]
        cl_o = src.copy()
        cl_o.location = (gx, -gz, 0.308)
        sc.collection.objects.link(cl_o)
        wheel_clones.append(cl_o)

    # Hide master unplaced origin wheels during stage renders
    high_objs["wheel_l"].hide_render = True
    high_objs["wheel_r"].hide_render = True

    pose_arm_for_stage(high_objs["rider_uarm_l"], high_objs["rider_farm_l"], PIVOTS["rider_uarm_l"], (0.355, 1.138, 0.278), side=1)
    pose_arm_for_stage(high_objs["rider_uarm_r"], high_objs["rider_farm_r"], PIVOTS["rider_uarm_r"], (-0.355, 1.138, 0.278), side=-1)

    cam_d = bpy.data.cameras.new("check_cam")
    cam_d.lens = 45.0
    cam_o = bpy.data.objects.new("check_cam", cam_d)
    sc.collection.objects.link(cam_o)
    sc.camera = cam_o

    def snap(fname, eye_g, tgt_g, passenger=False, lens=45.0):
        for k in ("pass_lower", "pass_torso", "pass_head"):
            high_objs[k].hide_render = not passenger
        high_objs["cooler"].hide_render = passenger
        cam_d.lens = lens
        eb = Vector((eye_g[0], -eye_g[2], eye_g[1]))
        tb = Vector((tgt_g[0], -tgt_g[2], tgt_g[1]))
        cam_o.location = eb
        cam_o.rotation_euler = (tb - eb).to_track_quat("-Z", "Y").to_euler()
        os.makedirs(OUT_DIR, exist_ok=True)
        suf = ("_" + tag) if tag else ""
        out_p = os.path.join(OUT_DIR, f"{fname}{suf}.png")
        sc.render.filepath = out_p
        t0 = time.time()
        bpy.ops.render.render(write_still=True)
        print(f"[render] {out_p} ({time.time() - t0:.1f}s)")

    snap("front34_solo", (2.15, 1.38, 2.25), (0.0, 0.78, -0.05), passenger=False, lens=46.0)
    snap("side_solo", (2.85, 1.02, -0.05), (0.0, 0.78, -0.05), passenger=False, lens=48.0)
    snap("front34_passenger", (-2.25, 1.42, 2.15), (0.0, 0.82, -0.12), passenger=True, lens=45.0)
    snap("closeup_wheel", (1.25, 0.56, 1.42), (0.36, 0.36, 0.62), passenger=False, lens=55.0)
    snap("rear34", (2.05, 1.36, -2.35), (0.0, 0.80, -0.18), passenger=False, lens=45.0)

    # Restore clean rest transforms & remove temporary stage objects before glTF export!
    high_objs["wheel_l"].hide_render = False
    high_objs["wheel_r"].hide_render = False
    for k in ("pass_lower", "pass_torso", "pass_head", "cooler"):
        high_objs[k].hide_render = False
    for k in ("rider_uarm_l", "rider_uarm_r", "rider_farm_l", "rider_farm_r"):
        piv = PIVOTS[k]
        high_objs[k].location = (piv[0], -piv[2], piv[1])
        high_objs[k].rotation_euler = (0.0, 0.0, 0.0)
    for o in wheel_clones + [sun_o, sand_o, cam_o]:
        bpy.data.objects.remove(o, do_unlink=True)


def export_and_compress(export_objs):
    os.makedirs(SRC_DIR, exist_ok=True)
    os.makedirs(os.path.dirname(GLB_PATH), exist_ok=True)

    for o in bpy.context.scene.objects:
        o.select_set(False)
    for o in export_objs:
        o.hide_set(False)
        o.select_set(True)
    bpy.context.view_layer.objects.active = export_objs[0]

    raw_glb = os.path.join(SRC_DIR, "fourwheeler_raw.glb")
    kw = dict(
        filepath=raw_glb,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_tangents=False,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_colors=False,
        export_animations=False,
        export_skins=False,
        export_morph=False,
        export_extras=False,
        export_cameras=False,
        export_lights=False,
    )
    known = {p.identifier for p in bpy.ops.export_scene.gltf.get_rna_type().properties}
    bpy.ops.export_scene.gltf(**{k: v for k, v in kw.items() if k in known})

    # Write self-contained compression script inside gitignored assets_src/fourwheeler/
    cjs_path = os.path.join(SRC_DIR, "compress_fourwheeler.cjs")
    cjs_code = """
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
  const [src, dst] = process.argv.slice(2);
  const req = cliRequire();
  const { NodeIO } = req('@gltf-transform/core');
  const { ALL_EXTENSIONS, EXTMeshoptCompression } = req('@gltf-transform/extensions');
  const { reorder, quantize, textureCompress, dedup, prune } = req('@gltf-transform/functions');
  const { MeshoptEncoder, MeshoptDecoder } = req('meshoptimizer');
  const sharp = req('sharp');
  await MeshoptEncoder.ready;
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

  const doc = await io.read(src);
  await doc.transform(
    dedup(),
    prune(),
    reorder({ encoder: MeshoptEncoder, target: 'size' }),
    quantize({ pattern: /^(NORMAL|TEXCOORD_\\d+)$/, quantizeNormal: 10, quantizeTexcoord: 14 }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 88, slots: /^(baseColor|occlusion|metallicRoughness|emissive)Texture$/ }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 92, slots: /^normalTexture$/ })
  );
  doc.createExtension(EXTMeshoptCompression).setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(dst, doc);

  const out = await io.read(dst);
  const root = out.getRoot();
  let highTris = 0, lowTris = 0;
  for (const n of root.listNodes()) {
    const m = n.getMesh();
    if (!m) continue;
    let t = 0;
    for (const p of m.listPrimitives()) t += p.getIndices().getCount() / 3;
    if (n.getName().endsWith('_low')) lowTris += t;
    else highTris += t;
  }
  const kb = (fs.statSync(dst).size / 1024).toFixed(1);
  const cut = ((1 - lowTris / Math.max(highTris, 1)) * 100).toFixed(1);
  console.log(`[compress] ${dst}: ${kb} KB | High template tris: ${highTris} | Low template tris: ${lowTris} (cut ${cut}%)`);
})().catch((e) => { console.error(e); process.exit(1); });
"""
    with open(cjs_path, "w") as f:
        f.write(cjs_code.strip() + "\n")

    cmd = ["npx", "--yes", "-p", CLI, "node", cjs_path, raw_glb, GLB_PATH]
    print("[run]", " ".join(cmd))
    r = subprocess.run(cmd, capture_output=True, text=True)
    print((r.stdout or "") + (r.stderr or ""))
    if r.returncode != 0:
        raise RuntimeError("GLB compression failed")


def main():
    opts = parse_args()
    t0 = time.time()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.unit_settings.system = "METRIC"
    coll = bpy.data.collections.new("fourwheeler")
    sc.collection.children.link(coll)
    os.makedirs(SRC_DIR, exist_ok=True)

    # 1. Paint main 2048x2048 PBR atlas & 256x256 lights lens atlas
    atlas = define_atlas()
    atlas.pack()
    atlas.paint()
    paths_main = atlas.save(SRC_DIR)
    mat_main = make_material("fourwheeler_main", paths_main, alpha=False, double_sided=False)

    lights_atlas = define_lights_atlas()
    lights_atlas.pack()
    lights_atlas.paint()
    paths_lights = lights_atlas.save(SRC_DIR)
    mat_lights = make_material("fourwheeler_lights", paths_lights, alpha=False, double_sided=False)

    # 2. Build High and Low mesh parts
    high_objs = {}
    low_objs = {}
    all_objs = []
    high_tris = 0
    low_tris = 0

    def reg_high(name, part, mat=mat_main, centered=False):
        nonlocal high_tris
        obj, nt = create_blender_part(name, part, PIVOTS[name], mat, coll, centered_already=centered)
        high_objs[name] = obj
        all_objs.append(obj)
        high_tris += nt

    def reg_low(base_name, part, mat=mat_main, centered=False):
        nonlocal low_tris
        obj, nt = create_blender_part(base_name + "_low", part, PIVOTS[base_name], mat, coll, centered_already=centered)
        low_objs[base_name] = obj
        all_objs.append(obj)
        low_tris += nt

    # High tier assembly
    ch_hi, lens_hi = build_chassis_and_lenses(atlas, lights_atlas, low=False)
    reg_high("chassis_body", ch_hi)
    reg_high("lights_lens", lens_hi, mat=mat_lights)
    reg_high("cooler", build_cooler(atlas, low=False))
    reg_high("handlebars", build_handlebars(atlas, lights_atlas, low=False))
    reg_high("wheel_l", build_wheel(atlas, side=1, low=False), centered=True)
    reg_high("wheel_r", build_wheel(atlas, side=-1, low=False), centered=True)
    reg_high("knuckle_l", build_knuckle(atlas, side=1))
    reg_high("knuckle_r", build_knuckle(atlas, side=-1))
    reg_high("susp_fl", build_suspension_corner(atlas, side=1, front=True))
    reg_high("susp_fr", build_suspension_corner(atlas, side=-1, front=True))
    reg_high("susp_rl", build_suspension_corner(atlas, side=1, front=False))
    reg_high("susp_rr", build_suspension_corner(atlas, side=-1, front=False))

    rider_hi = build_rider(atlas, low=False)
    for k, p in rider_hi.items():
        reg_high(k, p, centered=(k.startswith("rider_uarm") or k.startswith("rider_farm")))

    pass_hi = build_passenger(atlas, low=False)
    for k, p in pass_hi.items():
        reg_high(k, p)

    # Low tier assembly (>= 55% fewer triangles, suspension merged into chassis_body_low)
    ch_lo, lens_lo = build_chassis_and_lenses(atlas, lights_atlas, low=True)
    reg_low("chassis_body", ch_lo)
    reg_low("lights_lens", lens_lo, mat=mat_lights)
    reg_low("cooler", build_cooler(atlas, low=True))
    reg_low("handlebars", build_handlebars(atlas, lights_atlas, low=True))
    reg_low("wheel_l", build_wheel(atlas, side=1, low=True), centered=True)
    reg_low("wheel_r", build_wheel(atlas, side=-1, low=True), centered=True)

    rider_lo = build_rider(atlas, low=True)
    for k, p in rider_lo.items():
        reg_low(k, p, centered=(k.startswith("rider_uarm") or k.startswith("rider_farm")))

    pass_lo = build_passenger(atlas, low=True)
    for k, p in pass_lo.items():
        reg_low(k, p)

    # Count full 4-wheel vehicle scene triangles (adding 2 extra wheel instances for 4 wheels total)
    full_hi = high_tris + int(high_objs["wheel_l"].data.polygons.__len__() + high_objs["wheel_r"].data.polygons.__len__())
    full_lo = low_tris + int(low_objs["wheel_l"].data.polygons.__len__() + low_objs["wheel_r"].data.polygons.__len__())
    print(f"[fourwheeler] Built in {time.time() - t0:.1f}s | Full vehicle High tris: {full_hi} | Low tris: {full_lo} (cut {(1.0 - full_lo / full_hi) * 100:.1f}%)")

    if opts["views"]:
        for o in low_objs.values():
            o.hide_render = True
        render_check_views(high_objs, samples=opts["samples"], tag=opts["tag"])
        for o in low_objs.values():
            o.hide_render = False

    if opts["export"]:
        export_and_compress(all_objs)


if __name__ == "__main__":
    main()
