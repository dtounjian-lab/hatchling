# Laughing gull (Leucophaeus atricilla), breeding adult: procedural skinned mesh, textures, clips, check renders, GLB.
#   blender -b --python tools/blender/gull.py -- [--out r1] [--no-render] [--clips fly,stand] [--roundtrip]
# Facing -Y in Blender (+Z in glTF), +X is the bird's left (.L). Rest pose = flight pose, body centre at the origin.
# The stand / walk / peck clips lift the body so that the origin is on the ground between the feet.
import bpy, sys, os, math, time
import numpy as np
from mathutils import Vector, Matrix, Quaternion

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import importlib
import creature_lib as cl
importlib.reload(cl)
from creature_lib import (MeshBuilder, Rect, Bake, Pose, Animator, RX, RY, RZ, rot_axis, mirror_rot, deg, sstep, fsstep,
                          curve1, log)

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def arg(name, default=None):
    if name in ARGS:
        i = ARGS.index(name)
        return ARGS[i + 1] if i + 1 < len(ARGS) and not ARGS[i + 1].startswith('--') else True
    return default


OUT = os.path.join(cl.ROOT, 'tools', 'blender', 'out', 'gull', arg('--out', 'r0'))
SRC = os.path.join(cl.ROOT, 'assets_src', 'gull')
GLB = os.path.join(cl.ROOT, 'public', 'assets', 'models', 'gull.glb')
FPS = 30
S = 2048
V = Vector

# ----------------------------------------------------------------------------- layout
S0 = 0.185          # y = s - S0 where s is the distance from the bill tip along the body axis


def Y(s):
    return s - S0


(P_BODY, P_BILLU, P_BILLL, P_MOUTH, P_EYE, P_SHELL_UP, P_SHELL_LO, P_FEA_UP, P_FEA_LO, P_TAIL_UP, P_TAIL_LO,
 P_LEGUP, P_TARSUS, P_TOE, P_WEB, P_FOLD) = range(16)

R_WUP = Rect(0, 0, 1536, 620, S, 4)
R_WLO = Rect(0, 620, 1536, 620, S, 4)
R_TUP = Rect(1536, 0, 512, 440, S, 4)
R_TLO = Rect(1536, 440, 512, 440, S, 4)
R_LEGUP = Rect(1536, 880, 256, 200, S, 3)
R_TARSUS = Rect(1792, 880, 256, 200, S, 3)
R_TOE = Rect(1536, 1080, 512, 80, S, 3)
R_WEB = Rect(1536, 1160, 256, 80, S, 3)
R_BODY = Rect(0, 1240, 1320, 520, S, 4)
R_FOLD = Rect(0, 1760, 1320, 288, S, 4)
R_BILLU = Rect(1320, 1240, 440, 300, S, 4)
R_BILLL = Rect(1320, 1540, 440, 260, S, 4)
R_EYE = Rect(1760, 1240, 288, 288, S, 4)
R_MOUTH = Rect(1760, 1528, 288, 140, S, 4)

# wing planform mapping (x outward, f forward) -> rect
WX0, WX1 = 0.018, 0.512
WF0, WF1 = 0.078, -0.100     # top of the rect = leading edge side


def wing_uv(rect, x, f):
    return rect.uv((x - WX0) / (WX1 - WX0), (WF0 - f) / (WF0 - WF1))


# tail planform mapping: u along y (base -> tip), v along x
TY0, TY1 = Y(0.262), Y(0.412)
TX0, TX1 = -0.014, 0.078


def tail_uv(rect, x, y):
    return rect.uv((y - TY0) / (TY1 - TY0), (x - TX0) / (TX1 - TX0))


INFO = {}   # facts collected while building (joints, attach points)

# ----------------------------------------------------------------------------- body
BODY_KEYS = [  # s, half width, top, bottom, centre z
    (0.039, 0.0030, 0.0040, 0.0040, -0.0030),
    (0.043, 0.0070, 0.0095, 0.0080, -0.0022),
    (0.049, 0.0115, 0.0145, 0.0112, 0.0000),
    (0.057, 0.0160, 0.0190, 0.0142, 0.0022),
    (0.067, 0.0188, 0.0216, 0.0166, 0.0040),
    (0.079, 0.0200, 0.0224, 0.0180, 0.0048),
    (0.092, 0.0202, 0.0212, 0.0194, 0.0042),
    (0.106, 0.0222, 0.0210, 0.0222, 0.0030),
    (0.120, 0.0262, 0.0228, 0.0272, 0.0018),
    (0.136, 0.0318, 0.0258, 0.0345, 0.0008),
    (0.155, 0.0372, 0.0290, 0.0405, 0.0),
    (0.180, 0.0425, 0.0330, 0.0462, 0.0),
    (0.210, 0.0432, 0.0338, 0.0470, 0.0),
    (0.240, 0.0395, 0.0312, 0.0425, 0.0005),
    (0.265, 0.0340, 0.0270, 0.0355, 0.0015),
    (0.288, 0.0282, 0.0215, 0.0275, 0.0030),
    (0.310, 0.0232, 0.0155, 0.0190, 0.0045),
    (0.330, 0.0190, 0.0100, 0.0115, 0.0055),
    (0.348, 0.0140, 0.0050, 0.0055, 0.0060),
    (0.360, 0.0080, 0.0018, 0.0020, 0.0062),
    (0.366, 0.0, 0.0, 0.0, 0.0062)]
BODY_S = [0.039, 0.0415, 0.044, 0.047, 0.050, 0.0535, 0.057, 0.061, 0.065, 0.0695, 0.074, 0.079, 0.084, 0.089, 0.094, 0.099, 0.105, 0.112,
          0.120, 0.129, 0.139, 0.150, 0.162, 0.175, 0.189, 0.203, 0.217, 0.231, 0.245, 0.258, 0.271, 0.283, 0.295, 0.307, 0.319,
          0.331, 0.342, 0.352, 0.360, 0.366]
NB = 24
BS0, BS1 = 0.039, 0.366


def body_sec(s):
    w = curve1([(k[0], k[1]) for k in BODY_KEYS], s)
    ht = curve1([(k[0], k[2]) for k in BODY_KEYS], s)
    hb = curve1([(k[0], k[3]) for k in BODY_KEYS], s)
    zc = curve1([(k[0], k[4]) for k in BODY_KEYS], s)
    return max(w, 0.0), max(ht, 0.0), max(hb, 0.0), zc


def body_pt(s, th):
    """th: angle around, 0 = belly centre, pi = back centre, + toward the bird's left."""
    w, ht, hb, zc = body_sec(s)
    c, sn = math.cos(th), math.sin(th)
    z = zc - hb * c if c > 0 else zc - ht * c
    # slightly flatter back between the wings, fuller breast
    return V((w * math.copysign(abs(sn) ** 0.92, sn), Y(s), z))


def body_w(s):
    if s <= 0.088:
        return {'head': 1.0}
    if s < 0.104:
        t = fsstep(0.088, 0.104, s)
        return {'head': 1 - t, 'neck': t}
    if s < 0.114:
        return {'neck': 1.0}
    if s < 0.144:
        t = fsstep(0.114, 0.144, s)
        return {'neck': 1 - t, 'spine': t}
    if s < 0.290:
        return {'spine': 1.0}
    if s < 0.330:
        t = fsstep(0.290, 0.330, s)
        return {'spine': 1 - t, 'tail': t}
    return {'tail': 1.0}


def build_body(mb):
    P, UV, AT, Wg = [], [], [], []
    for s in BODY_S:
        row, uvr, atr, wr = [], [], [], []
        for k in range(NB + 1):
            th = 2 * math.pi * (k % NB) / NB
            if k < NB:
                row.append(body_pt(s, th))
                wr.append(body_w(s))
            v = k / (NB / 2) if k <= NB / 2 else (NB - k) / (NB / 2)
            uvr.append(R_BODY.uv((s - BS0) / (BS1 - BS0), 1.0 - v))
            atr.append((s, v, 0.0, 0.0))
        P.append(row)
        UV.append(uvr)
        AT.append(atr)
        Wg.append(wr)
    mb.grid(P, UV, Wg, part=P_BODY, ATg=AT, closed=True, outward='auto', center=(0, 0, 0), weld_first=False, weld_last=True)
    # front cap (hidden behind the bill bases, shows as mouth lining when the bill opens)
    ring0 = [body_pt(BODY_S[0], 2 * math.pi * k / NB) for k in range(NB)]
    ids = [mb.vert(p, 'head') for p in ring0]
    c0 = mb.vert(V((0, Y(0.0385), -0.003)), 'head')
    for k in range(NB):
        a, b = ids[k], ids[(k + 1) % NB]
        pa, pb, pc = V(mb.P[a]), V(mb.P[b]), V(mb.P[c0])
        tri = [c0, a, b] if (pa - pc).cross(pb - pc).y < 0 else [c0, b, a]
        mb.face(tri, [R_MOUTH.uv(0.5, 0.5)] * 3, P_MOUTH, [(0.5, 0.5, 0, 0)] * 3)


# ----------------------------------------------------------------------------- bill
def z_tom(s):
    u = min(max((0.040 - s) / 0.040, 0.0), 1.0)
    return -0.0030 - 0.0030 * u ** 2.0


HU = [(0.0, 0.0005), (0.002, 0.0020), (0.006, 0.0037), (0.012, 0.0049), (0.020, 0.0055), (0.030, 0.0060), (0.040, 0.0069), (0.058, 0.0086)]
WU = [(0.0, 0.0003), (0.002, 0.0011), (0.006, 0.0020), (0.012, 0.0028), (0.020, 0.0035), (0.030, 0.0043), (0.040, 0.0052), (0.058, 0.0063)]
HL = [(0.0035, 0.0007), (0.005, 0.0020), (0.008, 0.0034), (0.013, 0.0046), (0.020, 0.0045), (0.030, 0.0045), (0.040, 0.0050), (0.058, 0.0057)]
BILL_S = 0.058


def YB(s):
    """Bill stations are stretched 10% forward of the feather line."""
    return Y(0.040 - (0.040 - s) * 1.10) if s < 0.040 else Y(s)


def build_bill(mb):
    # upper mandible
    ss = [0.057, 0.050, 0.043, 0.037, 0.031, 0.025, 0.019, 0.014, 0.010, 0.006, 0.003, 0.0010, 0.0]
    P, UV, AT = [], [], []
    for s in ss:
        w, h = curve1(WU, s), curve1(HU, s)
        hook = -0.0030 * (1 - min(s, 0.011) / 0.011) ** 2
        zt = z_tom(s) + hook
        ring = []
        for k in range(10):
            if k <= 3 or k >= 7:
                kk = k if k <= 3 else 10 - k
                al = math.radians((90, 52, 22, 0)[kk])
                x = w * math.cos(al) ** 0.85
                z = zt + h * math.sin(al)
                sx = 1 if k <= 3 else -1
            else:
                kk = k - 5  # -1, 0, 1
                x = abs(kk) * w * 0.5
                z = zt + 0.0011 * (1 - abs(kk) * 0.4) * min(1.0, h / 0.004)
                sx = -1 if kk > 0 else 1
            ring.append(V((sx * x, YB(s), z)))
        P.append(ring)
        uvr = []
        atr = []
        for k in range(11):
            v = k / 5 if k <= 5 else (10 - k) / 5
            uvr.append(R_BILLU.uv(s / BILL_S, v))
            atr.append((s, v, 0, 0))
        UV.append(uvr)
        AT.append(atr)
    mb.grid(P, UV, 'head', part=P_BILLU, ATg=AT, closed=True, outward='auto', weld_last=True)
    INFO['bill_tip'] = V(P[-1][0])
    # lower mandible
    ss = [0.058, 0.051, 0.044, 0.037, 0.030, 0.024, 0.018, 0.013, 0.0095, 0.007, 0.0050, 0.0040, 0.0035]
    P, UV, AT = [], [], []
    for s in ss:
        w, h = curve1(WU, s) * 0.92, curve1(HL, s)
        zt = z_tom(s) - 0.0001
        ring = []
        for k in range(10):
            if k <= 3 or k >= 7:
                kk = k if k <= 3 else 10 - k
                al = math.radians((90, 52, 22, 0)[kk])
                x = w * math.cos(al) ** 0.85
                z = zt - h * math.sin(al)
                sx = 1 if k <= 3 else -1
            else:
                kk = k - 5
                x = abs(kk) * w * 0.5
                z = zt - 0.0007 * (1 - abs(kk) * 0.4) * min(1.0, h / 0.004)
                sx = -1 if kk > 0 else 1
            ring.append(V((sx * x, YB(s), z)))
        P.append(ring)
        uvr, atr = [], []
        for k in range(11):
            v = k / 5 if k <= 5 else (10 - k) / 5
            uvr.append(R_BILLL.uv(s / BILL_S, v))
            atr.append((s, v, 0, 0))
        UV.append(uvr)
        AT.append(atr)
    mb.grid(P, UV, 'jaw', part=P_BILLL, ATg=AT, closed=True, outward='auto', weld_last=True)
    INFO['jaw_tip'] = V(P[-1][0])
    INFO['jaw_pivot'] = V((0, Y(0.070), z_tom(0.05) - 0.0025))


def build_eyes(mb):
    s_e, z_e = 0.0700, 0.0088
    # surface x at that height
    w, ht, hb, zc = body_sec(s_e)
    sn = math.sqrt(max(0.0, 1 - ((z_e - zc) / ht) ** 2))
    xs = w * sn ** 0.92
    r = 0.0046
    for side, sg in (('L', 1), ('R', -1)):
        c = V((sg * (xs - r + 0.0010), Y(s_e), z_e))
        ax = (RZ(deg(sg * 12)) @ V((sg, 0, 0))).normalized()   # looks outward and slightly forward
        up = V((0, 0, 1))
        fw = ax.cross(up).normalized()
        up = fw.cross(ax).normalized()
        P, UV, AT = [], [], []
        pol = [90, 62, 34, 0]
        n = 10
        for pa in pol:
            row, uvr, atr = [], [], []
            for k in range(n + 1):
                an = 2 * math.pi * (k % n) / n
                rr = r * math.sin(math.radians(pa))
                p = c + ax * (r * math.cos(math.radians(pa))) + fw * (rr * math.cos(an)) + up * (rr * math.sin(an))
                if k < n:
                    row.append(p)
                rho = pa / 90.0
                uvr.append(R_EYE.uv(0.5 + 0.48 * rho * math.cos(an), 0.5 + 0.48 * rho * math.sin(an)))
                atr.append((rho, 0, 0, 0))
            P.append(row)
            UV.append(uvr)
            AT.append(atr)
        mb.grid(P, UV, 'head', part=P_EYE, ATg=AT, closed=True, outward=tuple(ax), weld_last=True)
        INFO['eye.' + side] = c + ax * r
    INFO['eye_c'] = V((xs, Y(s_e), z_e))
    INFO['eye_r'] = r


# ----------------------------------------------------------------------------- wings
ZW = 0.0135
SH = V((0.034, -0.032, ZW))
EL = V((0.118, -0.012, ZW))
WR = V((0.232, -0.050, ZW))
HD = V((0.335, -0.022, ZW))
TIP = V((0.500, 0.036, ZW))
LE_KEYS = [(0.030, 0.060), (0.10, 0.061), (0.18, 0.062), (0.232, 0.062), (0.28, 0.052), (0.335, 0.034), (0.37, 0.019), (0.41, 0.003)]
RIMU_KEYS = [(0.030, -0.014), (0.118, -0.012), (0.232, -0.006), (0.30, 0.004), (0.36, 0.004), (0.41, -0.002)]
RIML_KEYS = [(0.030, -0.022), (0.118, -0.018), (0.232, -0.012), (0.30, -0.002), (0.36, 0.000), (0.41, -0.003)]
THK_KEYS = [(0.030, 0.0068), (0.118, 0.0062), (0.232, 0.0046), (0.335, 0.0027), (0.41, 0.0013)]
SHELL_X = [0.030, 0.052, 0.076, 0.098, 0.118, 0.138, 0.160, 0.185, 0.210, 0.232, 0.254, 0.278, 0.304, 0.332, 0.360, 0.388, 0.410]
CH_C = [0.0, 0.07, 0.22, 0.45, 0.72, 1.0]
TP_U = [0.0, 0.62, 1.0, 0.82, 0.40, 0.0]
TP_L = [0.0, 0.46, 0.58, 0.42, 0.20, 0.0]
RIM_Z = 0.0009
N_PRIM, N_SEC, N_TERT = 10, 14, 5
PANEL_T0 = 0.30


def wing_w(x):
    """Skin weights of the covert shell at span position x."""
    if x < 0.096:
        return {'wing_arm.L': 1.0}
    if x < 0.140:
        t = fsstep(0.096, 0.140, x)
        return {'wing_arm.L': 1 - t, 'wing_fore.L': t}
    if x < 0.212:
        return {'wing_fore.L': 1.0}
    if x < 0.252:
        t = fsstep(0.212, 0.252, x)
        return {'wing_fore.L': 1 - t, 'wing_hand.L': t}
    return {'wing_hand.L': 1.0}


def panel_w(xb):
    """Secondaries sheet: each feather follows the covert shell at the span position of its base."""
    return wing_w(xb)


def side_w(w, sg):
    if sg > 0:
        return w
    return {k.replace('.L', '.R'): v for k, v in w.items()}


def mx(p, sg):
    return V((sg * p[0], p[1], p[2]))


def prim_tips():
    A, B = V((0.290, 0.0862, 0)), V((0.500, 0.036, 0))
    g = [0.0, 0.125, 0.26, 0.40, 0.535, 0.665, 0.78, 0.875, 0.95, 1.0]
    n = V((B.y - A.y, -(B.x - A.x), 0)).normalized()
    if n.y < 0:
        n = -n
    return [A.lerp(B, q) + n * (0.0065 * math.sin(math.pi * q) ** 0.8) for q in g]


def sec_tips():
    tips = []
    for k in range(N_SEC):
        tips.append((0.262 - (0.262 - 0.126) * k / (N_SEC - 1), 0.0872 + 0.0010 * math.sin(math.pi * (k + 0.5) / N_SEC)))
    for k in range(N_TERT):
        tips.append((0.112 - (0.112 - 0.047) * k / (N_TERT - 1), 0.0868 - 0.0065 * (k / (N_TERT - 1)) ** 2))
    return tips


def build_wing(mb, sg):
    sfx = 'L' if sg > 0 else 'R'
    # ---- covert shell: upper then lower surface, sharing the leading edge row
    def shell(upper, reuse=None):
        P, UV, AT, Wg = [], [], [], []
        for ci, c in enumerate(CH_C):
            row, uvr, atr, wr = [], [], [], []
            for x in SHELL_X:
                fle = curve1(LE_KEYS, x)
                frim = curve1(RIMU_KEYS if upper else RIML_KEYS, x)
                T = curve1(THK_KEYS, x)
                f = fle - c * (fle - frim)
                if upper:
                    z = ZW + T * TP_U[ci] + (RIM_Z if ci == len(CH_C) - 1 else 0.0)
                else:
                    z = ZW - T * TP_L[ci] - (RIM_Z if ci == len(CH_C) - 1 else 0.0)
                if ci == 0:
                    z = ZW + T * 0.10
                row.append(mx((x, -f, z), sg))
                uvr.append(wing_uv(R_WUP if upper else R_WLO, x, f))
                atr.append((x, c, f, 0.0))
                wr.append(side_w(wing_w(x), sg))
            P.append(row)
            UV.append(uvr)
            AT.append(atr)
            Wg.append(wr)
        return mb.grid(P, UV, Wg, part=P_SHELL_UP if upper else P_SHELL_LO, ATg=AT, outward=(0, 0, 1 if upper else -1),
                       prio=100.0, reuse_first=reuse)
    ids = shell(True)
    shell(False, reuse=ids[0])
    zf = ZW - 0.0003

    # ---- secondaries and tertials: one continuous sheet with a softly scalloped trailing edge
    tips = sec_tips()
    nfe = len(tips)
    notch = 0.0016
    cols = [(tips[0][0] + 0.0095, tips[0][1] - 0.0045, 0.0)]
    for j in range(nfe):
        cols.append((tips[j][0], tips[j][1], j + 0.5))
        if j < nfe - 1:
            cols.append((0.5 * (tips[j][0] + tips[j + 1][0]), 0.5 * (tips[j][1] + tips[j + 1][1]) - notch, j + 1.0))
        else:
            cols.append((tips[j][0] - 0.022, tips[j][1] - 0.011, j + 1.0))
    rows = [0.0, 0.45, 0.78, 0.93, 1.0]
    for upper in (True, False):
        P, UV, AT, Wg = [], [], [], []
        for r in rows:
            row, uvr, atr, wr = [], [], [], []
            for (xt, yt, cf) in cols:
                xb = 0.126 + (xt - 0.126) * (0.236 - 0.126) / (0.2715 - 0.126) if xt >= 0.126 else xt
                yb = -(curve1(RIMU_KEYS, xb) + 0.012)
                x = xb + (xt - xb) * r
                y = yb + (yt - yb) * r
                z = zf - 0.0014 * r * r + (0.0002 if upper else -0.0002)
                row.append(mx((x, y, z), sg))
                uvr.append(wing_uv(R_WUP if upper else R_WLO, x, -y))
                atr.append((PANEL_T0 + (1 - PANEL_T0) * r, cf, 0.0, 1.0))
                wr.append(side_w(panel_w(xb), sg))
            P.append(row)
            UV.append(uvr)
            AT.append(atr)
            Wg.append(wr)
        mb.grid(P, UV, Wg, part=P_FEA_UP if upper else P_FEA_LO, ATg=AT, outward=(0, 0, 1 if upper else -1), prio=30.0)

    # ---- primaries: separate blades, P1 (inner) .. P10 (outer)
    def feather(base, tip, width, sf, wts, idx, prio_up, prio_lo, t0, rows, pointed=0.0, curv=0.0):
        base, tip = V(base), V(tip)
        ax = tip - base
        Lf = ax.length
        a = ax.normalized()
        c = a.cross(V((0, 0, 1))).normalized()      # toward the distal / leading side
        tilt = math.tan(deg(2.0))
        rowsP = []
        for t in rows:
            tt = t0 + (1 - t0) * t
            shp = min(1.0, 0.55 + 1.6 * tt) * (1.0 if tt < 0.74 else max(0.0, 1 - ((tt - 0.74) / 0.26) ** (2.2 + pointed)) ** (0.5 + 0.2 * pointed))
            wv = width * shp
            ctr = base + a * (Lf * tt) - c * (curv * Lf * tt * tt)
            rowsP.append((tt, ctr - c * (wv * (1 - sf)), ctr, ctr + c * (wv * sf), wv))
        for upper in (True, False):
            P, UV, AT = [], [], []
            for (tt, pin, pc, pout, wv) in rowsP:
                row, uvr, atr = [], [], []
                for j, p in enumerate((pin, pc, pout)):
                    acr = (-1.0, 0.0, 1.0)[j]
                    dz = (wv * sf if j == 2 else (-wv * (1 - sf) if j == 0 else 0.0)) * tilt
                    z = p.z + dz + (0.0002 if upper else -0.0002) + (0.00015 if j == 1 and upper else 0.0) - 0.0012 * tt * tt
                    q = V((p.x, p.y, z))
                    row.append(mx(q, sg))
                    uvr.append(wing_uv(R_WUP if upper else R_WLO, p.x, -p.y))
                    atr.append((tt, acr, idx, 0.0))
                P.append(row)
                UV.append(uvr)
                AT.append(atr)
            mb.grid(P, UV, side_w(wts, sg), part=P_FEA_UP if upper else P_FEA_LO, ATg=AT, outward=(0, 0, 1 if upper else -1),
                    prio=prio_up if upper else prio_lo, weld_last=True)

    ptips = prim_tips()
    widths = [0.033, 0.033, 0.033, 0.032, 0.031, 0.029, 0.026, 0.023, 0.020, 0.016]
    b0, b1 = V((0.236, -0.040, zf)), V((0.332, -0.027, zf))
    for k in range(N_PRIM):
        u = (k + 0.5) / N_PRIM
        base = b0.lerp(b1, u)
        base.z = zf - 0.0006
        tip = V((ptips[k].x, ptips[k].y, zf - 0.0006))
        wts = {'wing_hand.L': 1.0}
        if k < 3:
            fw = (0.45, 0.25, 0.10)[k]
            wts = {'wing_hand.L': 1 - fw, 'wing_fore.L': fw}
        feather(base, tip, widths[k], 0.32 - 0.011 * k, wts, k + 1, prio_up=10 - k, prio_lo=50 + k, t0=0.12,
                rows=[0.0, 0.22, 0.44, 0.64, 0.80, 0.91, 0.97, 1.0], pointed=0.6 if k >= 6 else 0.1, curv=0.03)


def build_tail(mb):
    """12 rectrices, nearly closed at rest (the clips fan the tail by scaling the bone sideways); central pair on top."""
    piv = V((0, Y(0.292), 0.0045))
    INFO['tail_pivot'] = piv
    half = deg(9.5)
    for sg in (1, -1):
        for k in range(6):
            ang = half * (k + 0.5) / 6.0
            L = 0.116 - 0.0035 * k
            base = V((0.0025 + 0.0024 * k, piv.y + 0.004, piv.z - 0.0005 * k - (0.0004 if sg < 0 else 0.0)))
            d = V((math.sin(ang), math.cos(ang), 0.0))
            _feather_tail(mb, base, base + d * L, 0.027, sg, k)


def _feather_tail(mb, base, tip, width, sg, k):
    ax = tip - base
    Lf = ax.length
    a = ax.normalized()
    c = a.cross(V((0, 0, 1))).normalized()      # toward +x (lateral)
    tilt = math.tan(deg(1.6))
    sf = 0.5 if k == 0 else 0.42
    rows = [0.0, 0.35, 0.7, 0.9, 0.975, 1.0]
    t0 = 0.10
    rowsP = []
    for t in rows:
        tt = t0 + (1 - t0) * t
        shp = min(1.0, 0.5 + 1.8 * tt) * (1.0 if tt < 0.86 else max(0.0, 1 - ((tt - 0.86) / 0.14) ** 2.8) ** 0.5)
        wv = width * shp
        ctr = base + a * (Lf * tt)
        rowsP.append((tt, ctr - c * (wv * (1 - sf)), ctr, ctr + c * (wv * sf), wv))
    for upper in (True, False):
        P, UV, AT = [], [], []
        for (tt, pin, pc, pout, wv) in rowsP:
            row, uvr, atr = [], [], []
            for j, p in enumerate((pin, pc, pout)):
                # lateral edge high, medial edge low (each feather tucks under its inner neighbour)
                dz = (wv * sf if j == 2 else (-wv * (1 - sf) if j == 0 else 0.0)) * tilt
                z = p.z + dz + (0.0002 if upper else -0.0002) + (0.00015 if j == 1 and upper else 0.0)
                row.append(V((sg * p.x, p.y, z)))
                uvr.append(tail_uv(R_TUP if upper else R_TLO, p.x, p.y))
                atr.append((tt, (-1.0, 0.0, 1.0)[j], k + 1, 3))
            P.append(row)
            UV.append(uvr)
            AT.append(atr)
        mb.grid(P, UV, 'tail', part=P_TAIL_UP if upper else P_TAIL_LO, ATg=AT, outward=(0, 0, 1 if upper else -1),
                prio=(10 - k) if upper else (k + 1), weld_last=True)


# ----------------------------------------------------------------------------- legs
LEG_K = V((0.0205, Y(0.230), -0.020))
LEG_A = V((0.0222, Y(0.2345), -0.075))
LEG_F = V((0.0222, Y(0.2315), -0.127))
SOLE = 0.0022      # sole is this far below the foot joint
TOES = [('in', -30.0, 0.031), ('mid', 0.0, 0.040), ('out', 28.0, 0.037)]


def ring_tube(mb, centers, radii, bone, rect, part, n=8, sq=(1.0, 1.0), a_range=(0, 1), up=(0, 1, 0)):
    ns = len(centers)
    acc = [0.0]
    for i in range(1, ns):
        acc.append(acc[-1] + (centers[i] - centers[i - 1]).length)
    tot = acc[-1] or 1.0
    P, UV, AT = [], [], []
    for i in range(ns):
        d = (centers[min(i + 1, ns - 1)] - centers[max(i - 1, 0)]).normalized()
        e1 = d.cross(V(up))
        if e1.length < 1e-6:
            e1 = d.cross(V((1, 0, 0)))
        e1.normalize()
        e2 = e1.cross(d).normalized()
        row, uvr, atr = [], [], []
        s = a_range[0] + (a_range[1] - a_range[0]) * acc[i] / tot
        for k in range(n + 1):
            an = 2 * math.pi * (k % n) / n
            if k < n:
                row.append(centers[i] + e1 * (math.cos(an) * radii[i] * sq[0]) + e2 * (math.sin(an) * radii[i] * sq[1]))
            uvr.append(rect.uv(s, k / n))
            atr.append((s, k / n, 0, 0))
        P.append(row)
        UV.append(uvr)
        AT.append(atr)
    c = sum(centers, V()) / ns
    return mb.grid(P, UV, bone, part=part, ATg=AT, closed=True, outward='auto', center=c, weld_first=radii[0] < 1e-7, weld_last=radii[-1] < 1e-7)


def build_leg(mb, sg):
    sfx = 'L' if sg > 0 else 'R'
    K, A, F = mx(LEG_K, sg), mx(LEG_A, sg), mx(LEG_F, sg)
    # feathered tibia then bare tibia and the ankle knob
    prof = [(-0.10, 0.0), (-0.06, 0.0085), (0.18, 0.0074), (0.38, 0.0055), (0.54, 0.0036), (0.62, 0.0025), (0.88, 0.0023), (0.97, 0.0031), (1.03, 0.0026), (1.06, 0.0)]
    ring_tube(mb, [K.lerp(A, p[0]) for p in prof], [p[1] for p in prof], 'leg_up.' + sfx, R_LEGUP, P_LEGUP, n=8)
    prof = [(-0.05, 0.0), (-0.02, 0.0027), (0.10, 0.0023), (0.50, 0.0020), (0.86, 0.0021), (0.96, 0.0028), (1.02, 0.0024), (1.05, 0.0)]
    ring_tube(mb, [A.lerp(F, p[0]) for p in prof], [p[1] for p in prof], 'leg_low.' + sfx, R_TARSUS, P_TARSUS, n=8, sq=(0.85, 1.15))
    # toes
    tips = []
    for ti, (nm, ang, ln) in enumerate(TOES):
        d = RZ(deg(-sg * ang)) @ V((0, -1, 0))
        cs, rs = [], []
        stn = [(-0.03, 0.0), (0.0, 0.0025), (0.30, 0.0022), (0.34, 0.0024), (0.60, 0.0020), (0.64, 0.0022), (0.90, 0.0019), (0.97, 0.0016), (1.02, 0.0009), (1.07, 0.0)]
        for (t, r) in stn:
            z = F.z - SOLE + max(r, 0.0006) * 0.9 + (0.0014 * (1 - t) ** 2 if t < 1 else -0.0006 * (t - 1) / 0.07)
            cs.append(V((F.x, F.y, 0)) + d * (ln * t) + V((0, 0, z)))
            rs.append(r)
        ring_tube(mb, cs, rs, 'foot.' + sfx, R_TOE.sub(ti / 3, 0, (ti + 1) / 3, 1), P_TOE, n=6, sq=(1.0, 0.8), up=(0, 0, 1))
        tips.append((d, ln))
    # hallux
    d = V((sg * 0.25, 1, 0)).normalized()
    cs = [F + V((0, 0, -0.0012)) + d * (0.007 * t) + V((0, 0, 0.0012 * t)) for t in (0.0, 0.2, 0.7, 1.0)]
    ring_tube(mb, cs, [0.0, 0.0013, 0.0009, 0.0], 'foot.' + sfx, R_TOE.sub(0, 0, 1 / 3, 1), P_TOE, n=5, up=(0, 0, 1))
    # webs (upper and lower face)
    zweb = F.z - SOLE + 0.0011
    for wi in range(2):
        (d0, l0), (d1, l1) = tips[wi], tips[wi + 1]
        for upper in (True, False):
            P, UV, AT = [], [], []
            for r in (0.10, 0.40, 0.70, 0.95):
                row, uvr, atr = [], [], []
                for j, m in enumerate((0.0, 0.5, 1.0)):
                    dd = d0.lerp(d1, m).normalized()
                    ll = (l0 * (1 - m) + l1 * m) * (1.0 - 0.11 * math.sin(math.pi * m) * r)   # concave edge
                    p = V((F.x, F.y, zweb + (0.0002 if upper else -0.0002))) + dd * (ll * r)
                    row.append(p)
                    uvr.append(R_WEB.uv((wi + m) / 2.0, r))
                    atr.append(((wi + m) / 2.0, r, 0, 0))
                P.append(row)
                UV.append(uvr)
                AT.append(atr)
            mb.grid(P, UV, 'foot.' + sfx, part=P_WEB, ATg=AT, outward=(0, 0, 1 if upper else -1))
    INFO['toe_tip.' + sfx] = V((F.x, F.y - 0.040, F.z - SOLE))


# ----------------------------------------------------------------------------- folded wings (shown when standing)
FOLD_S = [0.136, 0.146, 0.160, 0.178, 0.200, 0.226, 0.252, 0.278, 0.302, 0.326, 0.350, 0.376, 0.402, 0.424, 0.440]


def fold_section(s):
    """Lower and upper edge angles (around the body, 0 = belly) and bulge of the folded wing at station s."""
    lo = curve1([(0.136, 1.62), (0.160, 1.30), (0.20, 1.20), (0.26, 1.28), (0.30, 1.45), (0.33, 1.62)], s)
    hi = curve1([(0.136, 2.00), (0.160, 2.50), (0.20, 2.78), (0.26, 2.86), (0.30, 2.80), (0.33, 2.70)], s)
    bulge = curve1([(0.136, 0.0008), (0.160, 0.0036), (0.20, 0.0062), (0.26, 0.0064), (0.30, 0.0056), (0.33, 0.0045)], s)
    return lo, hi, bulge


def build_fold(mb, sg):
    sfx = 'L' if sg > 0 else 'R'
    NC = 6
    P, UV, AT = [], [], []
    Pin = []
    for s in FOLD_S:
        row, uvr, atr, rin = [], [], [], []
        u = (s - FOLD_S[0]) / (FOLD_S[-1] - FOLD_S[0])
        if s <= 0.326:
            lo, hi, bulge = fold_section(s)
            for j in range(NC + 1):
                m = j / NC
                th = lo + (hi - lo) * m
                p = body_pt(s, th)
                w, ht, hb, zc = body_sec(s)
                nrm = V((math.sin(th) / max(w, 1e-4), 0, -math.cos(th) / max(ht if math.cos(th) < 0 else hb, 1e-4))).normalized()
                b = bulge * (math.sin(math.pi * m) ** 0.6) - 0.0012 * (1 - math.sin(math.pi * m) ** 0.5)
                q = p + nrm * b
                row.append(mx(q, sg))
                rin.append(mx(p - nrm * 0.004, sg))
                uvr.append(R_FOLD.uv(u, 1.0 - m))
                atr.append((s, m, 0, 0))
        else:
            # free blade past the body: tertial tips then the primaries, converging over the tail
            t = (s - 0.326) / (0.440 - 0.326)
            lo, hi, bulge = fold_section(0.326)
            p_lo = body_pt(0.326, lo) + V((0.004, 0, 0))
            p_hi = body_pt(0.326, hi) + V((0.003, 0, 0.004))
            ctr = p_lo.lerp(p_hi, 0.5)
            end = V((0.0045, Y(0.440), 0.015 - (0.0025 if sg < 0 else 0.0)))
            c2 = ctr.lerp(end, t)
            c2.y = Y(s)
            half = (p_hi - p_lo) * 0.5 * (1 - t) ** 0.45
            for j in range(NC + 1):
                m = j / NC
                q = c2 + half * (2 * m - 1) + V((1, 0, 0)) * (0.0030 * (1 - t) * math.sin(math.pi * m))
                row.append(mx(q, sg))
                rin.append(mx(q - V((0.0016 * (1 - t) + 0.0004, 0, 0)), sg))
                uvr.append(R_FOLD.uv(u, 1.0 - m))
                atr.append((s, m, 1, 0))
        P.append(row)
        UV.append(uvr)
        AT.append(atr)
        Pin.append(rin)
    bone = 'wing_fold.' + sfx
    mb.grid(P, UV, bone, part=P_FOLD, ATg=AT, outward=(sg, 0, 0.3), weld_last=True)
    # inner face of the free blade (seen from the other side / below)
    i0 = FOLD_S.index(0.302)
    mb.grid(Pin[i0:], UV[i0:], bone, part=P_FOLD, ATg=AT[i0:], outward=(-sg, 0, -0.3), weld_last=True)
    INFO['fold_tip.' + sfx] = P[-1][0]


def build_mesh():
    mb = MeshBuilder()
    build_body(mb)
    build_bill(mb)
    build_eyes(mb)
    for sg in (1, -1):
        build_wing(mb, sg)
    build_tail(mb)
    for sg in (1, -1):
        build_leg(mb, sg)
        build_fold(mb, sg)
    ob = mb.build('gull')
    log('gull triangles:', mb.tri_count(), 'verts:', len(mb.P))
    return mb, ob


SPINE_PIV = V((0, 0.030, 0.0))


def build_rig():
    b = []
    add = lambda n, p, h, t: b.append(dict(name=n, parent=p, head=V(h), tail=V(t)))
    add('root', None, (0, 0, 0), (0, -0.05, 0))
    add('spine', 'root', SPINE_PIV, (0, -0.05, 0.0))
    add('neck', 'spine', (0, Y(0.130), 0.003), (0, Y(0.097), 0.005))
    add('head', 'neck', (0, Y(0.097), 0.005), (0, Y(0.040), 0.002))
    add('jaw', 'head', INFO['jaw_pivot'], INFO['jaw_tip'])
    add('tail', 'spine', INFO['tail_pivot'], (0, Y(0.40), 0.006))
    add('attach_bill', 'head', (0, YB(0.004), z_tom(0.004) - 0.001), (0, YB(0.004) - 0.01, z_tom(0.004) - 0.001))
    for sfx, sg in (('L', 1), ('R', -1)):
        add('wing_arm.' + sfx, 'spine', mx(SH, sg), mx(EL, sg))
        add('wing_fore.' + sfx, 'wing_arm.' + sfx, mx(EL, sg), mx(WR, sg))
        add('wing_hand.' + sfx, 'wing_fore.' + sfx, mx(WR, sg), mx(TIP, sg))
        add('wing_fold.' + sfx, 'spine', mx(V((0.030, Y(0.160), 0.010)), sg), mx(V((0.030, Y(0.30), 0.010)), sg))
        add('leg_up.' + sfx, 'spine', mx(LEG_K, sg), mx(LEG_A, sg))
        add('leg_low.' + sfx, 'leg_up.' + sfx, mx(LEG_A, sg), mx(LEG_F, sg))
        add('foot.' + sfx, 'leg_low.' + sfx, mx(LEG_F, sg), mx(LEG_F, sg) + V((0, -0.040, -SOLE)))
        add('attach_foot.' + sfx, 'foot.' + sfx, mx(LEG_F, sg) + V((0, -0.020, -SOLE)), mx(LEG_F, sg) + V((0, -0.020, -SOLE - 0.01)))
    return cl.build_armature('gull_rig', b)


# ----------------------------------------------------------------------------- textures
def C(r, g, b):
    return np.array([r, g, b], dtype=np.float32)


WHITE = C(0.93, 0.93, 0.915)
GREY = C(0.395, 0.405, 0.425)
BLACK = C(0.075, 0.073, 0.078)
HOOD = C(0.088, 0.086, 0.092)
BILL = C(0.37, 0.045, 0.055)
LEGC = C(0.36, 0.115, 0.105)


def mixc(a, b, t):
    t = np.clip(t, 0, 1)
    if np.ndim(t) == 1:
        t = t[:, None]
    return a * (1 - t) + b * t


def scales(u, v, wu, wv, seed=0, length=2.3, halfw=0.64):
    """Overlapping rounded contour feathers, tips toward +v. Returns (height 0..1, rim 0..1, id 0..1, along 0..1)."""
    u = np.asarray(u, dtype=np.float32)
    v = np.asarray(v, dtype=np.float32)
    h = np.zeros_like(u)
    rim = np.zeros_like(u)
    fid = np.zeros_like(u)
    al = np.zeros_like(u)
    done = np.zeros(u.shape, dtype=bool)
    r0 = np.floor(v / wv)
    zero = np.zeros_like(r0, dtype=np.int64)
    for dr in (2, 1, 0):
        r = r0 - dr
        off = 0.5 * (np.mod(r, 2))
        jit = (cl._hash(r.astype(np.int64), zero, zero, seed + 3) - 0.5) * 0.3
        cu = np.floor(u / wu - off - jit) + 0.5 + off + jit
        du = (u / wu - cu) / halfw
        dv = (v / wv - r) / length
        e = 1.0 - du * du - dv * dv * dv * dv
        inside = (e > 0) & (~done) & (dv <= 1.0)
        hh = 0.25 + 0.75 * dv
        h = np.where(inside, hh, h)
        rim = np.where(inside, 1.0 - np.clip(e / 0.30, 0, 1), rim)
        fid = np.where(inside, cl._hash(cu.astype(np.int64) + 1000, r.astype(np.int64) + 1000, zero, seed), fid)
        al = np.where(inside, dv, al)
        done |= inside
    return h, rim, fid, al


def paint(mb, ob):
    bk = Bake(mb, ob, S)
    col = np.zeros((S, S, 3), dtype=np.float32)
    Hm = np.zeros((S, S), dtype=np.float32)
    rough = np.full((S, S), 0.7, dtype=np.float32)
    ao = np.ones((S, S), dtype=np.float32)

    # ------------------------------------------------ body
    m = bk.part == P_BODY
    s, v = bk.attr[m][:, 0], bk.attr[m][:, 1]
    pos = bk.pos[m]
    ax_, z = np.abs(pos[:, 0]), pos[:, 2]
    wv_ = np.array([body_sec(float(q))[0] for q in np.linspace(BS0, BS1, 200)], dtype=np.float32)
    w_at = np.interp(s, np.linspace(BS0, BS1, 200), wv_)
    arc = v * (w_at * 2.9 + 0.004)                       # approx. metres from the belly line
    warp = (cl.fbm2(arc * 70, s * 70, 2, 3) - 0.5) * 0.004
    body_f = sstep(0.098, 0.135, s)
    mv = 0.62 - 0.16 * sstep(0.140, 0.165, s) * (1 - sstep(0.235, 0.275, s))
    mantle = sstep(mv - 0.04, mv + 0.05, v + 4.0 * warp) * sstep(0.126, 0.146, s) * (1 - sstep(0.268, 0.294, s))
    h1, r1, id1, a1 = scales(arc + warp, s + warp, 0.0024, 0.0018, 11)
    h2, r2, id2, a2 = scales(arc + warp, s + warp, 0.0086, 0.0060, 23)
    h3, r3, id3, a3 = scales(arc + warp, s + warp, 0.0150, 0.0105, 37)
    hh = h1 * (1 - body_f) + (h2 * (1 - mantle) + h3 * mantle) * body_f
    rim = r1 * (1 - body_f) + (r2 * (1 - mantle) + r3 * mantle) * body_f
    fid = id1 * (1 - body_f) + (id2 * (1 - mantle) + id3 * mantle) * body_f
    amp = 0.00003 * (1 - body_f) + (0.00004 * (1 - mantle) + 0.00012 * mantle) * body_f
    fib = cl.fbm2(arc * 1100, s * 300, 2, 5)            # fine barb streaks along the body
    soft = cl.fbm2(arc * 45, s * 45, 3, 9)              # loose plumage undulation
    fluff = cl.fbm2(arc * 160, s * 110, 3, 13)
    flank = sstep(0.18, 0.40, v) * sstep(0.62, 0.45, v) * sstep(0.15, 0.20, s)   # feather tips show more on the flanks
    base = np.tile(WHITE, (len(s), 1))
    base = base * (0.985 + 0.02 * fid[:, None]) * (1.0 - (0.006 + 0.022 * flank[:, None]) * rim[:, None] * body_f[:, None])
    base = base * (0.965 + 0.06 * soft[:, None]) * (0.985 + 0.03 * fib[:, None])
    gcol = GREY * (0.96 + 0.07 * fid[:, None]) * (1.0 - 0.045 * rim[:, None]) * (0.96 + 0.08 * soft[:, None])
    base = mixc(base, gcol, mantle)
    # hood: slate black, a little browner toward the bill, ragged lower edge
    edge_n = cl.fbm2(arc * 500, s * 500, 2, 41) - 0.5
    hood_edge = 0.0935 + 0.0125 * v + 0.0018 * edge_n
    hood = sstep(hood_edge + 0.0012, hood_edge - 0.0012, s)
    hcol = HOOD * (0.9 + 0.30 * id1[:, None]) * (0.92 + 0.16 * fluff[:, None]) + C(0.03, 0.024, 0.018) * sstep(0.066, 0.046, s)[:, None]
    base = mixc(base, hcol, hood)
    # eye: orbital ring and the two white crescents
    ec = INFO['eye_c']
    er = INFO['eye_r']
    dy, dz = pos[:, 1] - ec.y, z - ec.z
    rho = np.sqrt(dy * dy + dz * dz) / er
    ang = np.arctan2(dz, -dy)        # 0 = toward the bill, +90 deg = up
    near = (ax_ > 0.008) & (s < 0.094)
    ring = sstep(1.22, 1.08, rho) * near
    base = mixc(base, C(0.17, 0.025, 0.03), ring)
    up_c = np.exp(-((ang - deg(108)) / deg(34)) ** 4) * sstep(1.22, 1.34, rho) * sstep(1.95, 1.72, rho)
    lo_c = np.exp(-((ang + deg(112)) / deg(32)) ** 4) * sstep(1.22, 1.34, rho) * sstep(1.86, 1.64, rho)
    cres = np.clip((up_c + lo_c) * 1.3, 0, 1) * near
    base = mixc(base, C(0.94, 0.94, 0.93), cres)
    # gape line running back from the bill toward the eye
    gape = np.exp(-((z - (z_tom(0.045) - 0.0004)) / 0.0005) ** 2) * sstep(0.064, 0.058, s) * (ax_ > 0.003)
    base = mixc(base, C(0.04, 0.025, 0.025), gape * 0.9)
    col[m] = base
    Hm[m] = hh * amp + (fib - 0.5) * 0.00004 + (soft - 0.5) * 0.0006 * body_f + (fluff - 0.5) * 0.00018 - gape * 0.0003 - ring * 0.00015
    rough[m] = 0.84 - 0.06 * hood + 0.06 * (fib - 0.5)
    under = sstep(0.30, 0.0, v)
    ao[m] = 1.0 - 0.10 * rim * body_f - 0.10 * under * sstep(0.20, 0.26, s)

    # ------------------------------------------------ bill
    for part, lower in ((P_BILLU, False), (P_BILLL, True)):
        m = bk.part == part
        s, v = bk.attr[m][:, 0], bk.attr[m][:, 1]
        n = cl.fbm2(s * 1500, v * 14, 3, 51 + lower)
        streak = cl.fbm2(s * 300, v * 60, 2, 55)
        base = BILL * (0.86 + 0.3 * n[:, None])
        dark = sstep(0.016, 0.006, s) * (1 - sstep(0.004, 0.0015, s))       # dusky band before the tip
        base = mixc(base, C(0.16, 0.03, 0.035), dark * 0.75)
        base = mixc(base, C(0.50, 0.10, 0.07), sstep(0.004, 0.001, s) * 0.8)   # redder tip
        base = mixc(base, C(0.17, 0.025, 0.03), sstep(0.034, 0.048, s) * 0.6)  # base darkens into the feathers
        inside = sstep(0.64, 0.72, v)
        base = mixc(base, C(0.62, 0.20, 0.16), inside)                         # mouth lining
        tom = np.exp(-((v - 0.60) / 0.035) ** 2)
        base = mixc(base, C(0.30, 0.04, 0.045), tom * 0.5)
        hgt = (streak - 0.5) * 0.00004
        if not lower:
            nost = np.exp(-((v - 0.42 - 4.0 * (s - 0.0285)) / 0.030) ** 2) * sstep(0.0262, 0.0274, s) * sstep(0.0308, 0.0296, s)
            base = mixc(base, C(0.05, 0.015, 0.015), nost)
            hgt = hgt - nost * 0.00018
            # shallow groove running forward from the nostril
            groove = np.exp(-((v - 0.42) / 0.05) ** 2) * sstep(0.012, 0.02, s) * sstep(0.04, 0.034, s)
            hgt = hgt - groove * 0.00006
        col[m] = base
        Hm[m] = hgt
        rough[m] = 0.30 + 0.12 * n + 0.25 * inside
        ao[m] = 1.0 - 0.35 * inside
    m = bk.part == P_MOUTH
    col[m] = C(0.50, 0.14, 0.12)
    rough[m] = 0.5
    ao[m] = 0.5

    # ------------------------------------------------ eye
    m = bk.part == P_EYE
    rho = bk.attr[m][:, 0]
    iris = mixc(C(0.022, 0.015, 0.012), C(0.055, 0.032, 0.02), sstep(0.34, 0.62, rho) * sstep(0.84, 0.66, rho) * 0.8)
    base = mixc(iris, C(0.20, 0.03, 0.035), sstep(0.84, 0.92, rho))
    col[m] = base
    rough[m] = 0.05 + 0.40 * sstep(0.84, 0.94, rho)
    Hm[m] = -sstep(0.84, 0.94, rho) * 0.00005

    # ------------------------------------------------ flight feathers (planform)
    def flight(part, upper):
        m = bk.part == part
        t, a1, a2, grp = bk.attr[m][:, 0], bk.attr[m][:, 1], bk.attr[m][:, 2], np.rint(bk.attr[m][:, 3])
        pos = bk.pos[m]
        x, f = np.abs(pos[:, 0]), -pos[:, 1]
        prim = grp == 0
        pan = ~prim
        cf = np.clip(a1, 0, N_SEC + N_TERT - 1e-3)
        pidx = np.floor(cf)
        acr = np.where(prim, a1, 2 * (cf - pidx) - 1)
        idx = np.where(prim, np.rint(a2), pidx + 20)
        sec = pan & (pidx < N_SEC)
        ter = pan & (pidx >= N_SEC)
        Lf = np.where(prim, 0.19, 0.11)
        side = np.abs(acr)
        # barbs: fine streaks leaving the shaft at an angle toward the tip
        barb = cl.fbm2((t * Lf - side * 0.012) * 2600, acr * 22 + idx * 7.3, 2, 61)
        split = sstep(0.82, 0.92, cl.fbm2((t * Lf - side * 0.012) * 330, acr * 3 + idx * 3.1, 2, 67)) * sstep(0.25, 0.8, side)
        tone = cl._hash(idx.astype(np.int64), np.zeros(len(t), dtype=np.int64), np.zeros(len(t), dtype=np.int64), 71)
        shaft = np.exp(-(acr / np.where(prim, 0.05, 0.07)) ** 2)
        edge = sstep(0.84, 1.0, side)
        wt = np.select([prim & (idx <= 4), prim & (idx == 5), prim & (idx >= 6), sec, ter], [0.925, 0.955, 0.984, 0.865, 0.915], 2.0)
        wsoft = np.where(prim, 0.012, 0.035)
        wtip = sstep(wt - wsoft, wt + wsoft, t - np.where(prim, 0.025, 0.0) * side * side)
        if upper:
            base = np.tile(GREY, (len(t), 1)) * (0.925 + 0.05 * tone[:, None])
            # black wing tip: outer primaries entirely, shrinking inward
            blk_from = np.select([idx >= 8, idx == 7, idx == 6, idx == 5, idx == 4], [0.0, 0.20, 0.46, 0.66, 0.84], 2.0)
            blk = sstep(blk_from - 0.05, blk_from + 0.05, t + 0.05 * acr) * prim
            blk = blk * np.where((idx == 4), sstep(-0.2, 0.3, acr), 1.0)
            base = mixc(base, BLACK * (0.9 + 0.25 * tone[:, None]), blk)
            base = mixc(base, WHITE, wtip)
            sh_col = np.where(blk[:, None] > 0.5, BLACK * 0.6, GREY * 0.62)
            base = mixc(base, sh_col, shaft * np.where(prim, 0.5, 0.12) * (1 - wtip))
            base = base * (0.955 + 0.09 * barb[:, None]) * (1 - 0.06 * edge[:, None]) * (1 - 0.08 * split[:, None])
            rough[m] = 0.80 + 0.10 * barb - 0.12 * blk
        else:
            pale = C(0.80, 0.81, 0.82)
            base = np.tile(pale, (len(t), 1)) * (0.96 + 0.05 * tone[:, None])
            base = mixc(base, C(0.71, 0.72, 0.74), sstep(0.45, 0.85, t) * pan * 0.55)
            # dusky outer hand grading to black tips
            dk_amt = np.select([idx >= 9, idx == 8, idx == 7, idx == 6, idx == 5, idx == 4], [1.0, 0.95, 0.85, 0.65, 0.42, 0.2], 0.0) * prim
            dk_from = np.select([idx >= 8, idx == 7, idx == 6, idx == 5, idx == 4], [0.10, 0.25, 0.45, 0.62, 0.78], 2.0)
            dk = sstep(dk_from - 0.18, dk_from + 0.16, t) * dk_amt
            base = mixc(base, C(0.13, 0.13, 0.14), dk)
            base = mixc(base, C(0.46, 0.47, 0.49), prim * sstep(0.2, 0.9, t) * (1 - dk) * np.clip((idx - 1) / 9.0, 0, 1) * 0.7)
            base = mixc(base, C(0.92, 0.92, 0.91), wtip)
            base = mixc(base, C(0.90, 0.90, 0.88), shaft * np.where(prim, 0.7, 0.18))              # pale shafts below
            base = base * (0.96 + 0.08 * barb[:, None]) * (1 - 0.05 * edge[:, None]) * (1 - 0.07 * split[:, None])
            rough[m] = 0.82 + 0.10 * barb
        # greater covert tips lying over the bases of the flight feathers (hides the straight rim of the covert shell)
        keys = RIMU_KEYS if upper else RIML_KEYS
        frim = np.interp(x, [k[0] for k in keys], [k[1] for k in keys])
        behind = frim - f
        pitch = 0.0125
        ph = x / pitch
        loc = 2 * (ph - np.floor(ph)) - 1
        reach = 0.0085 + 0.0055 * (1 - loc * loc) + 0.002 * cl._hash(np.floor(ph).astype(np.int64), np.zeros(len(x), dtype=np.int64), np.zeros(len(x), dtype=np.int64), 73)
        cov = sstep(reach, reach - 0.0012, behind)
        cov_rim = cov * sstep(reach - 0.004, reach, behind)
        if upper:
            ccol = GREY * (1.0 - 0.10 * cov_rim[:, None])
            ccol = mixc(ccol, C(0.13, 0.13, 0.14), sstep(0.335, 0.385, x) * 0.85)
        else:
            ccol = C(0.91, 0.91, 0.90) * (1.0 - 0.08 * cov_rim[:, None])
            ccol = mixc(ccol, C(0.36, 0.37, 0.39), sstep(0.31, 0.385, x) * 0.75)
        base = mixc(base, ccol, cov)
        col[m] = base
        cam = np.where(prim, (1 - side ** 2.5) * 0.00040, (1 - side ** 3.0) * 0.00022)
        Hm[m] = (cam + shaft * np.where(prim, 0.00028, 0.00012) * (1.0 if upper else 0.6) + (barb - 0.5) * 0.00006 - split * 0.0001) * (1 - cov) + cov * (0.00028 - 0.0002 * cov_rim)
        ao[m] = 1.0 - 0.07 * edge - 0.12 * sstep(reach + 0.004, reach, behind) * (1 - cov)
    flight(P_FEA_UP, True)
    flight(P_FEA_LO, False)

    # ------------------------------------------------ covert shell
    def coverts(part, upper):
        m = bk.part == part
        x, c, f = bk.attr[m][:, 0], bk.attr[m][:, 1], bk.attr[m][:, 2]
        fle = np.interp(x, [k[0] for k in LE_KEYS], [k[1] for k in LE_KEYS])
        keys = RIMU_KEYS if upper else RIML_KEYS
        frim = np.interp(x, [k[0] for k in keys], [k[1] for k in keys])
        chord = np.maximum(fle - frim, 0.004)
        d = c * chord                                   # metres behind the leading edge
        hand = sstep(0.225, 0.255, x)
        warp = (cl.fbm2(x * 90, d * 90, 2, 79) - 0.5) * 0.003
        xs = x + 0.35 * d * hand + warp                 # coverts on the hand lean outward
        dg = chord - d                                  # distance in front of the rim
        g_h, g_r, g_id, g_al = scales(xs, d - chord + 4 * 0.0125, 0.0125, 0.0125, 81, length=1.9, halfw=0.66)
        m_h, m_r, m_id, m_al = scales(xs + 0.004, d + warp, 0.0105, 0.0080, 83, length=2.2)
        l_h, l_r, l_id, l_al = scales(xs, d + warp, 0.0060, 0.0040, 85, length=2.3)
        zone_g = sstep(0.022, 0.017, dg)
        zone_m = sstep(0.036, 0.030, dg) * (1 - zone_g)
        zone_l = 1 - zone_g - zone_m
        hh = g_h * zone_g + m_h * zone_m + l_h * zone_l
        rim = g_r * zone_g + m_r * zone_m + l_r * zone_l
        fid = g_id * zone_g + m_id * zone_m + l_id * zone_l
        amp = 0.00018 * zone_g + 0.00014 * zone_m + 0.00007 * zone_l
        fib = cl.fbm2(x * 800, d * 2600, 2, 87)
        soft = cl.fbm2(x * 40, d * 60, 3, 89)
        if upper:
            base = np.tile(GREY, (len(x), 1)) * (0.94 + 0.06 * fid[:, None]) * (1 - 0.05 * rim[:, None]) * (0.96 + 0.08 * soft[:, None])
            base = mixc(base, C(0.13, 0.13, 0.14), sstep(0.335, 0.385, x) * 0.85)       # outer primary coverts blackish
            base = mixc(base, C(0.80, 0.80, 0.80), sstep(0.0030, 0.0006, d) * 0.8)      # pale leading edge
        else:
            base = np.tile(C(0.91, 0.91, 0.90), (len(x), 1)) * (0.97 + 0.04 * fid[:, None]) * (1 - 0.055 * rim[:, None]) * (0.965 + 0.06 * soft[:, None])
            base = mixc(base, C(0.36, 0.37, 0.39), sstep(0.31, 0.385, x) * zone_g * 0.75)  # dusky outer under primary coverts
        base = base * (0.97 + 0.06 * fib[:, None])
        col[m] = base
        Hm[m] = hh * amp + (fib - 0.5) * 0.00004 + (soft - 0.5) * 0.0003
        rough[m] = 0.82 + 0.08 * fib
        ao[m] = 1.0 - 0.10 * rim
    coverts(P_SHELL_UP, True)
    coverts(P_SHELL_LO, False)

    # ------------------------------------------------ tail
    for part, upper in ((P_TAIL_UP, True), (P_TAIL_LO, False)):
        m = bk.part == part
        t, acr, idx = bk.attr[m][:, 0], bk.attr[m][:, 1], bk.attr[m][:, 2]
        side = np.abs(acr)
        barb = cl.fbm2((t * 0.118 - side * 0.012) * 2600, acr * 22 + idx * 7.3, 2, 91)
        shaft = np.exp(-(acr / 0.05) ** 2)
        edge = sstep(0.82, 1.0, side)
        base = np.tile(WHITE, (len(t), 1)) * (0.955 + 0.07 * barb[:, None]) * (1 - 0.06 * edge[:, None])
        base = mixc(base, C(0.80, 0.79, 0.76), shaft * (0.5 if upper else 0.3))
        col[m] = base
        Hm[m] = (1 - side ** 2.5) * 0.0004 + shaft * 0.00025 + (barb - 0.5) * 0.00007
        rough[m] = 0.66 + 0.1 * barb
        ao[m] = 1.0 - 0.10 * edge - (0.0 if upper else 0.10 * sstep(0.45, 0.15, t))

    # ------------------------------------------------ legs and feet
    m = bk.part == P_LEGUP
    a, b = bk.attr[m][:, 0], bk.attr[m][:, 1]
    feath = sstep(0.62, 0.52, a)
    h2, r2, id2, a2 = scales(b * 0.05, a * 0.055, 0.0062, 0.0045, 101)
    sc_f1, sc_f2, sc_id = cl.worley2(a * 46, b * 14, 103)
    scal = sstep(0.06, 0.16, sc_f2 - sc_f1)
    bare = LEGC * (0.8 + 0.4 * sc_id[:, None]) * (0.72 + 0.28 * scal[:, None])
    fcol = WHITE * (0.96 + 0.05 * id2[:, None]) * (1 - 0.08 * r2[:, None])
    col[m] = mixc(bare, fcol, feath)
    Hm[m] = h2 * 0.0004 * feath + scal * 0.00012 * (1 - feath)
    rough[m] = 0.74 * feath + (0.42 + 0.15 * sc_id) * (1 - feath)
    ao[m] = 1.0 - 0.25 * sstep(0.25, 0.0, a)

    m = bk.part == P_TARSUS
    a, b = bk.attr[m][:, 0], bk.attr[m][:, 1]
    front = np.exp(-((b - 0.75) / 0.16) ** 2)        # big scutes on the front, small scales elsewhere
    scute = (np.abs(np.modf(a * 17.0)[0] - 0.5) * 2) ** 6
    f1, f2, cid = cl.worley2(a * 52, b * 12, 107)
    scal = sstep(0.05, 0.16, f2 - f1)
    lines = scute * front + (1 - scal) * (1 - front)
    col[m] = LEGC * (0.85 + 0.35 * cid[:, None]) * (1 - 0.38 * lines[:, None])
    Hm[m] = -lines * 0.00016
    rough[m] = 0.40 + 0.15 * cid
    ao[m] = 1.0 - 0.2 * lines

    m = bk.part == P_TOE
    a, b = bk.attr[m][:, 0], bk.attr[m][:, 1]
    al3 = np.modf(a * 3.0)[0]                         # along each toe (three islands side by side... here u is per toe)
    scute = (np.abs(np.modf(a * 60.0)[0] - 0.5) * 2) ** 5 * np.exp(-((b - 0.25) / 0.2) ** 2)
    f1, f2, cid = cl.worley2(a * 150, b * 10, 109)
    scal = sstep(0.05, 0.16, f2 - f1)
    base = LEGC * (0.8 + 0.4 * cid[:, None]) * (1 - 0.35 * np.maximum(scute, (1 - scal) * 0.6)[:, None])
    col[m] = base
    Hm[m] = -np.maximum(scute, (1 - scal) * 0.6) * 0.00014
    rough[m] = 0.42 + 0.12 * cid
    # claws: the last part of each toe island is dark and glossy
    pos = bk.pos[m]
    m = bk.part == P_WEB
    a, b = bk.attr[m][:, 0], bk.attr[m][:, 1]
    stri = cl.fbm2(a * 90, b * 6, 3, 113)
    fine = cl.fbm2(a * 300, b * 300, 2, 115)
    col[m] = mixc(C(0.40, 0.13, 0.115), C(0.52, 0.19, 0.15), stri * 0.8 + 0.2 * b) * (0.9 + 0.2 * fine[:, None])
    Hm[m] = (stri - 0.5) * 0.00010 + (fine - 0.5) * 0.00004
    rough[m] = 0.45 + 0.1 * fine

    # ------------------------------------------------ folded wing
    m = bk.part == P_FOLD
    s, mm, blade = bk.attr[m][:, 0], bk.attr[m][:, 1], bk.attr[m][:, 2]
    wid = 0.075
    u_ = mm * wid
    warp = (cl.fbm2(u_ * 80, s * 80, 2, 119) - 0.5) * 0.004
    l_h, l_r, l_id, _ = scales(u_ + 0.25 * s + warp, s + warp, 0.0090, 0.0062, 121)
    g_h, g_r, g_id, _ = scales(u_ + 0.25 * s + warp, s + warp, 0.0170, 0.0125, 123)
    big = sstep(0.20, 0.26, s)
    hh = l_h * (1 - big) + g_h * big
    rim = l_r * (1 - big) + g_r * big
    fid = l_id * (1 - big) + g_id * big
    fib = cl.fbm2(u_ * 600, s * 1500, 2, 125)
    soft = cl.fbm2(u_ * 40, s * 40, 3, 127)
    base = np.tile(GREY, (len(s), 1)) * (0.965 + 0.06 * fid[:, None]) * (1 - 0.035 * rim[:, None]) * (0.96 + 0.08 * soft[:, None])
    # tertials: long grey feathers with white crescent tips, stacked diagonally
    tert_tip = 0.322 + 0.026 * mm
    wcres = sstep(tert_tip - 0.008, tert_tip - 0.003, s) * sstep(tert_tip + 0.0012, tert_tip, s) * (mm > 0.30)
    # secondaries: thin white line along the lower rear edge
    skirt = sstep(0.14, 0.07, mm) * sstep(0.235, 0.255, s) * sstep(0.322, 0.305, s)
    base = mixc(base, WHITE * 0.97, np.clip(wcres + skirt * 0.9, 0, 1))
    # primaries: black, past the tertials and along the lower rear edge; four stacked tips with small white spots
    prim = np.clip(sstep(tert_tip - 0.0005, tert_tip + 0.0025, s) + sstep(0.305, 0.33, s) * sstep(0.30, 0.12, mm), 0, 1)
    pcol = np.tile(BLACK, (len(s), 1)) * (0.9 + 0.3 * fib[:, None])
    stack = (s - 0.012 * (mm - 0.5))
    step = np.zeros_like(s)
    tips = np.zeros_like(s)
    for st in (0.372, 0.394, 0.414, 0.430):
        step = np.maximum(step, np.exp(-((stack - st) / 0.0012) ** 2))
        tips = np.maximum(tips, np.exp(-((stack - st + 0.0012) / 0.0009) ** 2) * np.exp(-((mm - 0.55) / 0.13) ** 2))
    pcol = mixc(pcol, WHITE * 0.85, tips * 0.6)
    base = mixc(base, pcol, prim)
    base = base * (0.97 + 0.06 * fib[:, None])
    col[m] = base
    Hm[m] = (hh * 0.00013 + (soft - 0.5) * 0.0004) * (1 - prim) + (fib - 0.5) * 0.00005 + prim * (np.abs(np.sin(mm * 9.0)) * 0.00025 - step * 0.0003)
    rough[m] = 0.82 + 0.08 * fib - 0.14 * prim
    ao[m] = 1.0 - 0.10 * rim * (1 - prim) - 0.2 * step * prim

    # ------------------------------------------------ feather boundaries: thin shadow lines in the planform maps
    fea = (bk.part == P_FEA_UP) | (bk.part == P_FEA_LO) | (bk.part == P_TAIL_UP) | (bk.part == P_TAIL_LO) | (bk.part == P_SHELL_UP) | (bk.part == P_SHELL_LO)
    isfea = (bk.part == P_FEA_UP) | (bk.part == P_FEA_LO)
    grp_ = np.rint(bk.attr[:, :, 3])
    fidx = np.where(isfea & (grp_ == 1), np.floor(bk.attr[:, :, 1]) + 20, np.rint(bk.attr[:, :, 2]))
    key = bk.part.astype(np.float32) * 1000 + grp_ * 100 + fidx * (bk.part != P_SHELL_UP) * (bk.part != P_SHELL_LO)
    edge = np.zeros((S, S), dtype=np.float32)
    for ax in (0, 1):
        for sh in (1, -1):
            edge = np.maximum(edge, (np.abs(key - np.roll(key, sh, axis=ax)) > 0.5).astype(np.float32))
    edge = cl.blur(edge * fea, 1.3) * fea
    edge = np.clip(edge * 1.8, 0, 1)
    soft_e = np.where(isfea & (grp_ == 1), np.where(bk.part == P_FEA_UP, 0.18, 0.30), 1.0)          # secondaries read as one smooth surface
    col *= (1 - 0.20 * edge * soft_e)[:, :, None]
    Hm -= edge * 0.00022 * soft_e
    ao *= 1 - 0.2 * edge * soft_e

    col, Hm, rough, ao = bk.dilate([col, Hm, rough, ao], 10)
    Hs = cl.blur(Hm, 0.8)
    nrm = bk.normal_from_height(Hs, 1.0)
    cav = cl.cavity_ao(Hs, np.median(bk.mpt_x), 5.0, 0.6)
    ao = np.clip(ao * (0.8 + 0.2 * cav), 0, 1)
    orm = np.stack([ao, np.clip(rough, 0.04, 1), np.zeros_like(ao)], axis=2)
    os.makedirs(SRC, exist_ok=True)
    i_base = cl.save_image('gull_base', col, os.path.join(SRC, 'gull_base.png'), 'sRGB')
    i_nrm = cl.save_image('gull_normal', nrm * 0.5 + 0.5, os.path.join(SRC, 'gull_normal.png'), 'Non-Color')
    i_orm = cl.save_image('gull_orm', orm, os.path.join(SRC, 'gull_orm.png'), 'Non-Color')
    return i_base, i_nrm, i_orm


# ----------------------------------------------------------------------------- animation
RIG = {}
I3 = Matrix.Identity(3)
STAND_PITCH = deg(22)                 # nose up
STAND_LOC = V((0.0, -0.020, 0.1130))
NECK_STAND = deg(-52)  # spine offset that puts the soles on the ground at the origin
FOOT_Y = 0.012
FOOT_X = 0.024
L1 = (LEG_A - LEG_K).length
L2 = (LEG_F - LEG_A).length


def arc(a, b):
    return V(a).normalized().rotation_difference(V(b).normalized()).to_matrix()


def wscale(bone, sx=1.0, sy=1.0, sz=1.0):
    """Scale given along armature rest axes -> bone local scale triple."""
    R = RIG[bone]
    out = []
    for i in range(3):
        col = R.col[i]
        out.append(math.exp(col.x ** 2 * math.log(sx) + col.y ** 2 * math.log(sy) + col.z ** 2 * math.log(sz)))
    return tuple(out)


def wing(p, sg, flap=0.0, sweep=0.0, twist=0.0, elbow=0.0, fore_flap=0.0, wrist=0.0, hand_flap=0.0, hand_twist=0.0, show=True):
    """Angles in radians, for the left wing; mirrored for the right. flap + = up, sweep + = back, twist + = leading edge up,
    elbow / wrist + = folding."""
    sfx = 'L' if sg > 0 else 'R'
    Da = RY(-flap) @ RZ(sweep) @ RX(-twist)
    Df = RY(-fore_flap) @ RZ(-elbow)
    Dh = RY(-hand_flap) @ RZ(wrist) @ RX(-hand_twist)
    if sg < 0:
        Da, Df, Dh = mirror_rot(Da), mirror_rot(Df), mirror_rot(Dh)
    p.rot('wing_arm.' + sfx, Da).rot('wing_fore.' + sfx, Df).rot('wing_hand.' + sfx, Dh)
    p.scale('wing_arm.' + sfx, 1.0 if show else 0.001)
    p.scale('wing_fold.' + sfx, 0.001 if show else 1.0)


def wings(p, show=True, **kw):
    wing(p, 1, show=show, **kw)
    wing(p, -1, show=show, **kw)


def leg_fk(p, sg, u1, u2, foot_body=None, toes=1.0):
    """u1, u2: directions of leg_up / leg_low in the body (spine rest) frame. foot_body: foot rotation in that frame."""
    sfx = 'L' if sg > 0 else 'R'
    r1 = mx((LEG_A - LEG_K), sg)
    r2 = mx((LEG_F - LEG_A), sg)
    D1 = arc(r1, u1)
    D2 = arc(r2, D1.inverted() @ V(u2))
    p.rot('leg_up.' + sfx, D1).rot('leg_low.' + sfx, D2)
    Df = (D1 @ D2).inverted() @ (foot_body if foot_body is not None else I3)
    p.rot('foot.' + sfx, Df)
    p.scale('foot.' + sfx, wscale('foot.' + sfx, sx=toes))
    return D1 @ D2


def leg_ik(p, sg, srot, sloc, target, foot_world=None, toes=1.0):
    """Plant the foot joint at a world target; the ankle bends backward."""
    K = mx(LEG_K, sg)
    Kw = srot @ (K - SPINE_PIV) + SPINE_PIV + V(sloc)
    v = srot.inverted() @ (V(target) - Kw)
    d = min(max(v.length, abs(L1 - L2) + 1e-4), L1 + L2 - 1e-4)
    vh = v.normalized()
    A = math.acos(max(-1.0, min(1.0, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))))
    back = srot.inverted() @ V((0, 1, 0))
    n = vh.cross(back)
    if n.length < 1e-6:
        n = V((1, 0, 0))
    n.normalize()
    ua = rot_axis(n, A) @ vh
    ub = rot_axis(n, -A) @ vh
    u1 = ua if ua.dot(back) > ub.dot(back) else ub
    u2 = (vh * d - u1 * L1).normalized()
    fb = srot.inverted() @ (foot_world if foot_world is not None else I3)
    leg_fk(p, sg, u1, u2, fb, toes)


def legs_tucked(p, amt=1.0):
    for sg in (1, -1):
        u1 = V((sg * 0.02, 0.998, -0.06)).normalized()
        u2 = V((-sg * 0.04, 0.975, 0.21)).normalized()
        leg_fk(p, sg, u1, u2, RX(math.pi * 0.97), toes=0.42)


def legs_dangle(p, sw=0.0):
    for sg in (1, -1):
        u1 = V((sg * 0.05, -0.20 + sw * sg * 0.05, -0.97)).normalized()
        u2 = V((0.0, 0.22 + sw * 0.08, -0.97)).normalized()
        leg_fk(p, sg, u1, u2, RX(deg(38)), toes=0.8)


def head_look(p, acc, pitch=0.0, yaw=0.0, roll=0.0, neck=None, ext=0.0, jaw=0.0):
    """acc: rotation of the spine. neck: pitch of the neck bone relative to the spine (+ = down).
    pitch / yaw / roll give the head orientation in world terms (+pitch = bill down, +yaw = to the bird's left)."""
    Dn = RX(neck if neck is not None else 0.0)
    p.rot('neck', Dn)
    Hw = RZ(yaw) @ RX(pitch) @ RY(roll)
    p.rot('head', (acc @ Dn).inverted() @ Hw)
    if ext:
        p.loc('head', V((0, -ext, 0)))
    p.rot('jaw', RX(jaw))


def tail_pose(p, pitch=0.0, fan=1.0, roll=0.0, yaw=0.0):
    p.rot('tail', RX(pitch) @ RY(roll) @ RZ(yaw))
    p.scale('tail', wscale('tail', sx=fan))


def stroke(t, down=0.52):
    """+1 at the top of the stroke (t = 0), -1 at the bottom (t = down), back to +1 at t = 1."""
    t = t % 1.0
    if t < down:
        return math.cos(math.pi * t / down)
    return -math.cos(math.pi * (t - down) / (1 - down))


def upfold(t, down=0.52, power=1.2):
    t = t % 1.0
    if t < down:
        return 0.0
    return math.sin(math.pi * (t - down) / (1 - down)) ** power


def anim_fly(t):
    p = Pose()
    a, f, h = stroke(t), stroke(t - 0.07), stroke(t - 0.15)
    F = upfold(t - 0.03)
    dn = max(0.0, math.sin(math.pi * (t % 1.0) / 0.52)) if (t % 1.0) < 0.52 else 0.0
    bob = 0.011 * math.sin(2 * math.pi * (t - 0.36))
    pit = deg(2.0) * math.sin(2 * math.pi * (t - 0.20))
    srot = RX(pit)
    p.loc('spine', V((0, 0, bob))).rot('spine', srot)
    wings(p, True, flap=deg(5) + deg(31) * a, sweep=deg(9) * F - deg(3) * dn, twist=deg(-3) * dn + deg(5) * F,
          elbow=deg(34) * F, fore_flap=deg(7) * f - deg(4) * F, wrist=deg(48) * F, hand_flap=deg(17) * h - deg(7) * F,
          hand_twist=deg(-6) * dn + deg(12) * F)
    head_look(p, srot, pitch=deg(3), neck=-pit * 0.5)
    p.loc('head', V((0, 0, -bob * 0.55)))
    tail_pose(p, pitch=deg(3) * math.sin(2 * math.pi * (t - 0.1)), fan=1.0)
    legs_tucked(p)
    return p


def glide_pose(p, t=0.0):
    w1, w2 = math.sin(2 * math.pi * t), math.sin(4 * math.pi * t + 0.8)
    srot = RY(deg(1.6) * w1) @ RX(deg(-1.0) + deg(0.8) * w2)
    p.loc('spine', V((0, 0, 0.003 * w2))).rot('spine', srot)
    for sg in (1, -1):
        wing(p, sg, flap=deg(7) + deg(1.5) * w2 + sg * deg(1.2) * w1, sweep=deg(4), twist=deg(1.5), elbow=deg(12) + deg(2) * w1,
             fore_flap=deg(2), wrist=deg(19) + deg(3) * w1 * sg, hand_flap=deg(-11) + deg(2.5) * math.sin(4 * math.pi * t + sg),
             hand_twist=deg(2.5) * math.sin(2 * math.pi * t + 1.3 * sg))
    return srot


def anim_glide(t):
    p = Pose()
    srot = glide_pose(p, t)
    head_look(p, srot, pitch=deg(6) + deg(4) * math.sin(2 * math.pi * t), yaw=deg(10) * math.sin(2 * math.pi * t + 0.6))
    tail_pose(p, pitch=deg(2) * math.sin(4 * math.pi * t), fan=1.05 + 0.15 * math.sin(2 * math.pi * t + 2.0),
              roll=deg(7) * math.sin(2 * math.pi * t + 0.4))
    legs_tucked(p)
    return p


def anim_hover(t):
    p = Pose()
    tt = (t * 2.0) % 1.0                       # two flaps per loop
    a, f, h = stroke(tt, 0.5), stroke(tt - 0.08, 0.5), stroke(tt - 0.17, 0.5)
    F = upfold(tt - 0.03, 0.5)
    slow = math.sin(2 * math.pi * t)
    srot = RX(deg(-36) + deg(2.5) * math.sin(4 * math.pi * (t - 0.1))) @ RY(deg(2) * slow)
    p.loc('spine', V((0, 0.004 * slow, 0.008 * math.sin(4 * math.pi * (t - 0.18))))).rot('spine', srot)
    wings(p, True, flap=deg(12) + deg(27) * a, sweep=deg(-6) + deg(12) * F, twist=deg(6) * F, elbow=deg(8) + deg(22) * F,
          fore_flap=deg(6) * f, wrist=deg(10) + deg(34) * F, hand_flap=deg(16) * h - deg(4), hand_twist=deg(14) * F - deg(5))
    head_look(p, srot, pitch=deg(42) + deg(3) * slow, yaw=deg(6) * slow, neck=deg(14))
    tail_pose(p, pitch=deg(-14) + deg(4) * math.sin(4 * math.pi * t), fan=2.4, roll=deg(4) * slow)
    legs_dangle(p, math.sin(4 * math.pi * t + 1.0))
    return p


def anim_dive(t):
    p = Pose()
    e = cl.fsstep(0.0, 0.62, t)
    e = e * e * (3 - 2 * e)
    sh = math.sin(2 * math.pi * 3 * t) * (1 - e) * 0.0 + 0.6 * math.sin(2 * math.pi * 4.0 * t) * cl.fsstep(0.55, 0.9, t)
    srot = RX(deg(-1) + deg(22) * e)
    p.loc('spine', V((0, 0, 0))).rot('spine', srot)
    L = lambda a, b: a + (b - a) * e
    for sg in (1, -1):
        wing(p, sg, flap=deg(L(7, 34) + sh), sweep=deg(L(4, 26)), twist=deg(L(1.5, -5)), elbow=deg(L(12, 70)), fore_flap=deg(L(2, -10)),
             wrist=deg(L(19, 88)), hand_flap=deg(L(-11, -30)), hand_twist=deg(L(0, 6)))
    head_look(p, srot, pitch=deg(L(6, 50)), neck=deg(L(0, 12)), jaw=deg(10) * cl.fsstep(0.7, 1.0, t))
    tail_pose(p, pitch=deg(L(0, 10)), fan=L(1.05, 1.9))
    for sg in (1, -1):
        u1 = V((sg * 0.02, 0.998, -0.06)).normalized().lerp(V((sg * 0.10, -0.72, -0.69)).normalized(), e).normalized()
        u2 = V((-sg * 0.04, 0.975, 0.21)).normalized().lerp(V((sg * 0.06, -0.42, -0.90)).normalized(), e).normalized()
        fr = RX(math.pi * 0.97).to_quaternion().slerp(RX(deg(-42)).to_quaternion(), e).to_matrix()
        leg_fk(p, sg, u1, u2, fr, toes=0.42 + (1.18 - 0.42) * e)
    return p


def stand_pose(p, pitch=STAND_PITCH, loc=STAND_LOC, feet=None, foot_rot=None, roll=0.0, yaw=0.0, toes=(1.0, 1.0)):
    srot = RZ(yaw) @ RY(roll) @ RX(-pitch)
    p.loc('spine', V(loc)).rot('spine', srot)
    for i, sg in enumerate((1, -1)):
        tgt = feet[i] if feet else V((sg * FOOT_X, FOOT_Y, SOLE))
        leg_ik(p, sg, srot, loc, tgt, foot_rot[i] if foot_rot else None, toes[i])
        wing(p, sg, show=False)
    return srot


def anim_stand(t):
    p = Pose()
    br = math.sin(2 * math.pi * t * 2)
    srot = stand_pose(p, pitch=STAND_PITCH + deg(0.6) * br, loc=STAND_LOC + V((0, 0, 0.0006 * br)), roll=deg(0.8) * math.sin(2 * math.pi * t))
    k = lambda a, b, r=0.3: pulse(t, a, b, r)
    yaw = deg(38) * k(0.10, 0.42, 0.22) - deg(30) * k(0.55, 0.86, 0.25)
    pit = deg(4) + deg(7) * k(0.30, 0.50) - deg(5) * k(0.60, 0.80)
    head_look(p, srot, pitch=pit, yaw=yaw, roll=deg(6) * k(0.62, 0.84), neck=NECK_STAND - deg(3) * k(0.1, 0.4), ext=-0.004 + 0.006 * k(0.55, 0.86))
    tail_pose(p, pitch=deg(-3) + deg(2) * k(0.44, 0.56, 0.4), fan=0.8)
    return p


def pulse(t, t0, t1, rise=0.35):
    if t <= t0 or t >= t1:
        return 0.0
    f = (t - t0) / (t1 - t0)
    return fsstep(0.0, rise, f) * (1.0 - fsstep(1.0 - rise, 1.0, f))


WALK_STEP = 0.080
WALK_DUTY = 0.58


def anim_walk(t):
    p = Pose()
    feet, frot, toes = [], [], []
    for sg, ph0 in ((1, 0.0), (-1, 0.5)):
        ph = (t + ph0) % 1.0
        if ph < WALK_DUTY:
            u = ph / WALK_DUTY
            y = FOOT_Y - WALK_STEP * 0.5 + WALK_STEP * u
            z = SOLE
            lift = fsstep(0.82, 1.0, u)
            rot = RX(deg(24) * lift)
            z += 0.006 * lift
            tz = 1.0
        else:
            v = (ph - WALK_DUTY) / (1 - WALK_DUTY)
            vv = v * v * (3 - 2 * v)
            y = FOOT_Y + WALK_STEP * 0.5 - WALK_STEP * vv
            z = SOLE + 0.006 + 0.017 * math.sin(math.pi * v)
            rot = RX(deg(24) * (1 - v) + deg(30) * math.sin(math.pi * v) - deg(8) * fsstep(0.7, 1.0, v))
            tz = 1.0 - 0.35 * math.sin(math.pi * v)
        feet.append(V((sg * (FOOT_X - 0.004), y, z)))
        frot.append(rot)
        toes.append(tz)
    sway = math.sin(2 * math.pi * (t + 0.21))
    bob = math.cos(4 * math.pi * (t + 0.05))
    loc = STAND_LOC + V((0.0045 * sway, 0, 0.0025 * bob - 0.002))
    srot = stand_pose(p, pitch=STAND_PITCH - deg(3) + deg(1.5) * bob, loc=loc, feet=feet, foot_rot=frot, roll=deg(-2.5) * sway, yaw=deg(3.5) * sway, toes=toes)
    head_look(p, srot, pitch=deg(5) - deg(2) * bob, yaw=0.0, neck=NECK_STAND + deg(4), ext=0.000 + 0.005 * math.sin(4 * math.pi * (t + 0.18)))
    tail_pose(p, pitch=deg(-3) + deg(1.5) * bob, fan=0.8, yaw=deg(-2.5) * sway)
    return p


def takeoff_root(t):
    """Height the game should add to the root during takeoff so that the feet push off the ground."""
    return STAND_LOC.z * fsstep(0.22, 1.0, t)


def anim_takeoff(t):
    p = Pose()
    crouch = pulse(t, 0.0, 0.34, 0.5)
    go = fsstep(0.20, 1.0, t)
    op = fsstep(0.16, 0.50, t)          # wings opening
    sw = t >= 0.16                      # folded piece swapped for the real wing
    rootz = takeoff_root(t)
    jump = 0.05 * fsstep(0.22, 0.6, t)
    loc = V((0, STAND_LOC.y * (1 - go) - 0.012 * crouch, STAND_LOC.z - 0.026 * crouch - rootz + jump * (1 - go)))
    pitch = STAND_PITCH * (1 - go) - deg(9) * crouch + deg(8) * pulse(t, 0.2, 0.9, 0.4)
    srot = RX(-pitch)
    p.loc('spine', loc).rot('spine', srot)
    f0 = anim_fly_params(0.0)
    tf = max(0.0, (t - 0.5) / 0.5) * 0.25      # run a little way into the first downstroke
    f1 = anim_fly_params(tf)
    for sg in (1, -1):
        e = op * op * (3 - 2 * op)
        L = lambda a, b: a + (b - a) * e
        if sw:
            wing(p, sg, flap=L(deg(58), f1['flap']), sweep=L(deg(38), f1['sweep']), twist=L(deg(10), f1['twist']), elbow=L(deg(96), f1['elbow']),
                 fore_flap=L(deg(-8), f1['fore_flap']), wrist=L(deg(118), f1['wrist']), hand_flap=L(deg(-6), f1['hand_flap']), hand_twist=f1['hand_twist'] * e)
            s = 0.45 + 0.55 * fsstep(0.16, 0.26, t)
            p.scale('wing_arm.' + ('L' if sg > 0 else 'R'), s)
        else:
            wing(p, sg, show=False)
    # legs: planted while crouching and pushing, then trailing
    push_end = 0.42
    for sg in (1, -1):
        if t < push_end:
            lift = fsstep(0.30, push_end, t)
            tgt = V((sg * FOOT_X, FOOT_Y + 0.01 * lift, SOLE - rootz + 0.012 * lift))
            leg_ik(p, sg, srot, loc, tgt, RX(deg(40) * lift), 1.0 - 0.3 * lift)
        else:
            e = fsstep(push_end, 0.95, t)
            u1 = V((0, 0.10, -0.99)).normalized().lerp(V((sg * 0.02, 0.998, -0.06)).normalized(), e).normalized()
            u2 = V((0, 0.25, -0.96)).normalized().lerp(V((-sg * 0.04, 0.975, 0.21)).normalized(), e).normalized()
            fr = RX(deg(40)).to_quaternion().slerp(RX(math.pi * 0.97).to_quaternion(), e).to_matrix()
            leg_fk(p, sg, u1, u2, fr, toes=0.7 - 0.28 * e)
    head_look(p, srot, pitch=deg(4) - deg(10) * crouch * (1 - go), neck=NECK_STAND * (1 - go) + deg(14) * crouch, ext=-0.004 * (1 - go) + 0.006 * crouch)
    tail_pose(p, pitch=deg(-3) * (1 - go) + deg(8) * pulse(t, 0.2, 0.8), fan=0.8 + 1.0 * pulse(t, 0.15, 1.0, 0.35) + 0.2 * go)
    return p


def anim_fly_params(t):
    a, f, h = stroke(t), stroke(t - 0.07), stroke(t - 0.15)
    F = upfold(t - 0.03)
    dn = max(0.0, math.sin(math.pi * (t % 1.0) / 0.52)) if (t % 1.0) < 0.52 else 0.0
    return dict(flap=deg(5) + deg(31) * a, sweep=deg(9) * F - deg(3) * dn, twist=deg(-3) * dn + deg(5) * F, elbow=deg(34) * F,
                fore_flap=deg(7) * f - deg(4) * F, wrist=deg(48) * F, hand_flap=deg(17) * h - deg(7) * F, hand_twist=deg(-6) * dn + deg(12) * F)


def anim_peck(t):
    p = Pose()
    d = pulse(t, 0.08, 0.92, 0.42)
    d = d * d * (3 - 2 * d)
    jab = pulse(t, 0.40, 0.62, 0.45)
    pitch = STAND_PITCH - deg(30) * d - deg(2) * jab
    loc = STAND_LOC + V((0, -0.026 * d, -0.008 * d - 0.002 * jab))
    srot = stand_pose(p, pitch=pitch, loc=loc)
    head_look(p, srot, pitch=deg(4) + deg(52) * d + deg(5) * jab, neck=NECK_STAND + deg(46) * d, ext=-0.004 + 0.010 * d + 0.004 * jab,
              jaw=deg(16) * pulse(t, 0.30, 0.56, 0.4))
    tail_pose(p, pitch=deg(-3) + deg(10) * d, fan=0.8 + 0.2 * d)
    return p


CLIPS = [('fly', 18, anim_fly, True), ('glide', 60, anim_glide, True), ('hover', 16, anim_hover, True), ('dive', 15, anim_dive, False),
         ('stand', 120, anim_stand, True), ('walk', 24, anim_walk, True), ('takeoff', 18, anim_takeoff, False), ('peck', 24, anim_peck, False)]
GROUND = ('stand', 'walk', 'peck', 'takeoff')


# ----------------------------------------------------------------------------- renders
def render_checks(anim, arm, only=None):
    cl.setup_cycles((640, 640), 56)
    cl.setup_world(sun_elev=20, sun_az=230)
    cl.make_sand()
    cam = cl.make_camera(lens=50)
    sc = bpy.context.scene
    sheets = []

    def shot(name, k, pos, tgt, lens, paths):
        cl.aim(cam, pos, tgt, lens)
        pth = os.path.join(OUT, '%s_%d.png' % (name, k))
        cl.render_to(pth)
        paths.append(pth)

    if only is None or 'turn' in only:
        anim.use('stand')
        sc.frame_set(0)
        arm.location = (0, 0, 0)
        paths = []
        for k, az in enumerate((40, 130, 220, 310)):
            r = 0.78
            shot('turn', k, (r * math.sin(deg(az)), -r * math.cos(deg(az)), 0.10), (0, 0.02, 0.115), 60, paths)
        cl.contact_sheet(paths, os.path.join(OUT, 'sheet_turn.jpg'), 2)
        sheets.append('sheet_turn.jpg')
        paths = []
        shot('close', 0, (0.16, -0.36, 0.16), (0.0, -0.06, 0.165), 70, paths)      # head close up
        shot('close', 1, (0.30, -0.12, 0.03), (0.0, 0.0, 0.05), 70, paths)        # feet
        shot('close', 2, (0.45, 0.25, 0.22), (0.0, 0.08, 0.13), 70, paths)        # folded wing from behind
        shot('close', 3, (0.0, -0.75, 0.10), (0.0, 0.0, 0.12), 60, paths)         # front
        cl.contact_sheet(paths, os.path.join(OUT, 'sheet_close.jpg'), 2)
        sheets.append('sheet_close.jpg')
    if only is None or 'flight' in only:
        anim.use('glide')
        sc.frame_set(0)
        arm.location = (0, 0, 0.9)
        paths = []
        shot('flight', 0, (0.0, 0.001, 0.03), (0, 0, 0.9), 30, paths)                # from directly below
        shot('flight', 1, (0.0, -0.001, 2.1), (0, 0, 0.9), 55, paths)                # from above
        shot('flight', 2, (0.55, -0.95, 0.10), (0, 0, 0.9), 55, paths)               # from the low camera
        shot('flight', 3, (0.9, 0.5, 1.15), (0, 0, 0.9), 55, paths)                  # side / rear, slightly above
        cl.contact_sheet(paths, os.path.join(OUT, 'sheet_flight.jpg'), 2)
        sheets.append('sheet_flight.jpg')
        # silhouettes: fly from directly below, dive head on
        paths = []
        anim.use('fly')
        for k, f in enumerate((0, 9)):
            sc.frame_set(f)
            shot('sil', k, (0.0, 0.001, 0.03), (0, 0, 0.9), 30, paths)
        nf = anim.use('dive')
        sc.frame_set(nf)
        arm.location = (0, 0, 0.6)
        shot('sil', 2, (0.0, -1.1, 0.30), (0, 0, 0.6), 60, paths)
        shot('sil', 3, (0.25, -0.8, 0.10), (0, 0, 0.6), 60, paths)
        cl.contact_sheet(paths, os.path.join(OUT, 'sheet_silhouette.jpg'), 2)
        sheets.append('sheet_silhouette.jpg')
    for name, nf, fn, loop in CLIPS:
        if only is not None and name not in only:
            continue
        anim.use(name)
        paths = []
        frames = [int(round(nf * f)) for f in ((0.0, 0.25, 0.5, 0.75) if loop else (0.0, 0.35, 0.7, 1.0))]
        if name == 'takeoff':
            frames = [1, 4, 7, 12]
        for k, f in enumerate(frames):
            sc.frame_set(f)
            if name in GROUND:
                z = takeoff_root(f / nf) + 0.25 * fsstep(0.3, 1.0, f / nf) if name == 'takeoff' else 0.0
                arm.location = (0, 0, z)
                shot(name, k, (0.50, -0.62, 0.10), (0, -0.01, 0.13 + z * 0.8), 50, paths)
            else:
                arm.location = (0, 0, 0.62)
                shot(name, k, (0.62, -0.95, 0.10), (0, 0, 0.62), 50, paths)
        cl.contact_sheet(paths, os.path.join(OUT, 'sheet_%s.jpg' % name), 2)
        sheets.append('sheet_%s.jpg' % name)
    arm.location = (0, 0, 0)
    log('sheets:', sheets)


def roundtrip():
    cl.reset_scene()
    bpy.ops.import_scene.gltf(filepath=GLB)
    arm = [o for o in bpy.context.scene.objects if o.type == 'ARMATURE'][0]
    log('roundtrip objects:', [(o.name, o.type) for o in bpy.context.scene.objects])
    log('roundtrip actions:', [(a.name, tuple(round(v, 2) for v in a.frame_range)) for a in bpy.data.actions])
    cl.setup_cycles((512, 512), 40)
    cl.setup_world(sun_elev=20, sun_az=230)
    cl.make_sand()
    cam = cl.make_camera(lens=50)
    paths = []
    arm.animation_data_create()
    for tr in arm.animation_data.nla_tracks:
        tr.mute = True
    for name, nf, fn, loop in CLIPS:
        act = bpy.data.actions.get(name)
        if act is None:
            log('MISSING action', name)
            continue
        arm.animation_data.action = act
        try:
            if arm.animation_data.action_slot is None and act.slots:
                arm.animation_data.action_slot = act.slots[0]
        except Exception as ex:
            log('slot', ex)
        fr = act.frame_range
        for k, f in enumerate((0.3, 0.8)):
            bpy.context.scene.frame_set(int(round(fr[0] + (fr[1] - fr[0]) * f)))
            if name in GROUND:
                arm.location = (0, 0, takeoff_root(f) + 0.2 * f if name == 'takeoff' else 0.0)
                cl.aim(cam, (0.50, -0.62, 0.10), (0, -0.01, 0.13 + arm.location.z), 50)
            else:
                arm.location = (0, 0, 0.62)
                cl.aim(cam, (0.62, -0.95, 0.10), (0, 0, 0.62), 50)
            pth = os.path.join(OUT, 'rt_%s_%d.png' % (name, k))
            cl.render_to(pth)
            paths.append(pth)
    cl.contact_sheet(paths, os.path.join(OUT, 'sheet_roundtrip.jpg'), 4)
    log('roundtrip sheet written')


def main():
    if arg('--roundtrip'):
        roundtrip()
        return
    t0 = time.time()
    cl.reset_scene()
    mb, ob = build_mesh()
    arm = build_rig()
    cl.skin_to(ob, arm)
    imgs = paint(mb, ob)
    mat = cl.make_material('gull', *imgs)
    ob.data.materials.append(mat)
    anim = Animator(arm, FPS)
    RIG.update(anim.R)
    for name, nf, fn, loop in CLIPS:
        anim.bake(name, nf, fn, loop)
    log('built in %.1fs' % (time.time() - t0))
    # facts for the hand-over note
    for clip, frame in (('stand', 0), ('glide', 0), ('peck', 12), ('dive', 15), ('hover', 0)):
        anim.use(clip)
        bpy.context.scene.frame_set(frame)
        bpy.context.view_layer.update()
        facts = {}
        for b in ('head', 'attach_bill', 'foot.L', 'foot.R', 'attach_foot.L', 'spine'):
            facts[b] = [round(v, 4) for v in cl.bone_world(arm, b)]
        eye = arm.matrix_world @ arm.pose.bones['head'].matrix @ (arm.data.bones['head'].matrix_local.inverted() @ INFO['eye.L'])
        facts['eye.L'] = [round(v, 4) for v in eye]
        log('FACT', clip, frame, facts)
    if not arg('--no-render'):
        only = arg('--clips')
        render_checks(anim, arm, only.split(',') if isinstance(only, str) else None)
    if not arg('--no-export'):
        anim.to_nla()
        for o in list(bpy.context.scene.objects):
            if o not in (ob, arm):
                bpy.data.objects.remove(o)
        size = cl.export_glb(GLB, [arm, ob], quality=int(arg('--quality', 94)))
        log('exported', GLB, size, 'bytes')
        log('SUMMARY', cl.glb_summary(GLB))


main()
