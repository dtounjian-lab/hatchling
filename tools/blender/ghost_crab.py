# Atlantic ghost crab (Ocypode quadrata): procedural skinned mesh, textures, clips, check renders, GLB.
#   blender -b --python tools/blender/ghost_crab.py -- [--out r1] [--no-render] [--clips idle,scuttle] [--roundtrip]
# Facing -Y in Blender (+Z in glTF), +X is the crab's left (.L), origin on the ground under the body centre.
import bpy, sys, os, math, time
import numpy as np
from mathutils import Vector, Matrix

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


OUT = os.path.join(cl.ROOT, 'tools', 'blender', 'out', 'crab', arg('--out', 'r0'))
SRC = os.path.join(cl.ROOT, 'assets_src', 'crab')
GLB = os.path.join(cl.ROOT, 'public', 'assets', 'models', 'ghost_crab.glb')
FPS = 60
S = 2048

# ----------------------------------------------------------------------------- dimensions (metres)
W = 0.0250      # carapace half width (50 mm wide)
L = 0.0212      # carapace half length
ZC = 0.0268     # body centre height in the neutral stance
TILT = deg(-9)  # front raised
BODY_C = Vector((0, 0, ZC))

P_TOP, P_SIDE, P_BOT, P_MERUS, P_PROP, P_DACT, P_CARM, P_CPALM, P_CFING, P_STALK, P_EYE, P_MAXI, P_SETA = range(13)

R_TOP = Rect(0, 0, 1100, 880, S, 6)
R_BOT = Rect(1100, 0, 948, 880, S, 6)
R_SIDE = Rect(0, 880, 2048, 280, S, 4)
R_MERUS = Rect(0, 1160, 620, 420, S, 4)
R_PROP = Rect(620, 1160, 620, 300, S, 4)
R_DACT = Rect(620, 1460, 400, 120, S, 4)
R_SETA = Rect(1020, 1460, 220, 120, S, 4)
R_CARM = Rect(1240, 1160, 300, 420, S, 4)
R_CPALM = Rect(1540, 1160, 508, 480, S, 4)
R_CFING = Rect(1240, 1580, 300, 300, S, 4)
R_EYE = Rect(0, 1580, 420, 400, S, 4)
R_MAXI = Rect(420, 1580, 200, 280, S, 4)

LEGS = {}    # key e.g. 'leg1.L' -> dict(H, d0, n0, L1, L2, th1, th2, foot, scale)
CLAWS = {}   # side -> dict


def basis(a, up):
    a = Vector(a).normalized()
    t = a.cross(Vector(up)).normalized()
    h = t.cross(a).normalized()
    return a, h, t


def tube(mb, centers, hd, td, rh, rt, bone, rect, part, n=8, expo=1.0, a_range=(0.0, 1.0), edge=None, twist=0.0):
    """Loft of superellipse rings. centers: list of Vector, hd/td: per station (or single) unit vectors,
    rh/rt radii per station. Rows with zero radius are welded to a point. edge(i, k, p) may displace a vertex."""
    ns = len(centers)
    if isinstance(hd, Vector):
        hd = [hd] * ns
    if isinstance(td, Vector):
        td = [td] * ns
    acc = [0.0]
    for i in range(1, ns):
        acc.append(acc[-1] + (centers[i] - centers[i - 1]).length)
    tot = acc[-1] or 1.0
    P, UV, AT = [], [], []
    for i in range(ns):
        row, uvr, atr = [], [], []
        s = a_range[0] + (a_range[1] - a_range[0]) * acc[i] / tot
        for k in range(n + 1):
            ang = 2 * math.pi * (k % n) / n + twist
            c, sn = math.cos(ang), math.sin(ang)
            cc = math.copysign(abs(c) ** expo, c)
            ss = math.copysign(abs(sn) ** expo, sn)
            p = centers[i] + hd[i] * (cc * rh[i]) + td[i] * (ss * rt[i])
            if edge is not None:
                p = edge(i, k % n, p)
            if k < n:
                row.append(p)
            uvr.append(rect.uv(s, k / n))
            atr.append((s, k / n, 0.0, 0.0))
        P.append(row)
        UV.append(uvr)
        AT.append(atr)
    w0 = rh[0] < 1e-7 and rt[0] < 1e-7
    w1 = rh[-1] < 1e-7 and rt[-1] < 1e-7
    c = sum((Vector(p) for row in P for p in row), Vector()) / (ns * n)
    return mb.grid(P, UV, bone, part=part, ATg=AT, closed=True, outward='auto', center=c, weld_first=w0, weld_last=w1)


# ----------------------------------------------------------------------------- body
BODY_PROF = [  # (horizontal scale, z relative to body centre)
    (0.00, 0.0110), (0.24, 0.0108), (0.50, 0.0102), (0.74, 0.0090), (0.91, 0.0071), (1.00, 0.0046),   # dome -> lateral edge / brow (index 5)
    (0.998, 0.0036), (0.992, 0.0024), (0.988, 0.0012), (0.988, 0.0000), (0.990, -0.0010),            # orbit groove, lower orbital margin
    (0.960, -0.0036), (0.905, -0.0066), (0.80, -0.0094),                                             # side wall (index 13 = lower margin)
    (0.58, -0.0112), (0.30, -0.0119), (0.00, -0.0121)]
I_EDGE, I_LOW = 5, 13
NJ = 44


def body_point(lam, s, zrel):
    """Carapace surface point for longitude lam (0 = front), horizontal scale s, height zrel (before tilt)."""
    n = 5.5
    sx, cy = math.sin(lam), math.cos(lam)
    r = 1.0 / (abs(sx) ** n + abs(cy) ** n) ** (1.0 / n)
    x = W * r * sx * s
    y = -L * r * cy * s
    # sides converge toward the back, front slightly narrower than the widest point
    x *= 1.0 - 0.15 * fsstep(-0.15 * L, L, y) - 0.05 * fsstep(-0.55 * L, -L, y)
    if y > 0:
        y *= 1.0 - 0.10 * (abs(x) / W) ** 2
    ax = abs(x)
    front = fsstep(-0.55 * L, -0.9 * L, y)
    # orbits: deep transverse grooves under the brow on each side of the front lobe
    prof = fsstep(0.0046, 0.0030, zrel) * fsstep(-0.0010, 0.0006, zrel)
    span = fsstep(0.0030, 0.0056, ax) * (1.0 - fsstep(0.0200, 0.0228, ax))
    y += 0.0040 * prof * span * front
    # lower orbital margin: a low ridge
    y -= 0.0007 * math.exp(-((zrel + 0.0010) / 0.0010) ** 2) * span * front
    # brow overhang and outer orbital tooth
    if 0.0040 < zrel < 0.0085:
        y -= 0.0006 * front * fsstep(0.004, 0.008, ax)
        tooth = math.exp(-((ax - 0.0228) / 0.0022) ** 2) * front
        y -= 0.0018 * tooth
        x += math.copysign(0.0007 * tooth, x)
    # lower front: mouth frame bulges a little
    if zrel < -0.001:
        y -= 0.0010 * front * math.exp(-(ax / 0.009) ** 2) * fsstep(-0.001, -0.005, zrel)
    # pterygostomian faces lean in under the orbits
    if zrel < -0.001:
        y += 0.0016 * front * fsstep(0.008, 0.018, ax) * fsstep(-0.001, -0.008, zrel)
    # dome relief: branchial swellings, gastric bump, shallow cardiac groove
    if zrel > 0.006 and s < 0.95:
        zrel += 0.0008 * math.exp(-((ax - 0.0125) / 0.007) ** 2) * math.exp(-((y - 0.004) / 0.011) ** 2)
        zrel += 0.0005 * math.exp(-(ax / 0.006) ** 2) * math.exp(-((y + 0.008) / 0.006) ** 2)
        zrel -= 0.0005 * math.exp(-((ax - 0.0052) / 0.0022) ** 2) * math.exp(-((y - 0.003) / 0.009) ** 2)
    return Vector((x, y, zrel))


def tilt(p):
    """Local body coordinates (centre at origin) -> armature space."""
    return RX(TILT) @ Vector(p) + BODY_C


def build_body(mb):
    rows = []
    flat = []  # untilted coords for texture attrs
    for (s, z) in BODY_PROF:
        row, frow = [], []
        for j in range(NJ):
            lam = -math.pi + 2 * math.pi * j / NJ
            p = body_point(lam, s, z)
            frow.append(p)
            row.append(tilt(p))
        rows.append(row)
        flat.append(frow)
    # --- top island (planar)
    P = rows[:I_EDGE + 1]
    UV = [[R_TOP.uv(0.5 + 0.5 * flat[i][j % NJ].x / (W * 1.04), 0.5 + 0.5 * flat[i][j % NJ].y / (L * 1.06)) for j in range(NJ + 1)] for i in range(I_EDGE + 1)]
    AT = [[(flat[i][j % NJ].x / W, flat[i][j % NJ].y / L, BODY_PROF[i][0], 0) for j in range(NJ + 1)] for i in range(I_EDGE + 1)]
    ids = mb.grid(P, UV, 'body', part=P_TOP, ATg=AT, closed=True, outward=(0, 0, 1), weld_first=True)
    # --- side band (cylindrical strip)
    P = rows[I_EDGE:I_LOW + 1]
    nb = I_LOW - I_EDGE
    UV = [[R_SIDE.uv(j / NJ, i / nb) for j in range(NJ + 1)] for i in range(nb + 1)]
    AT = [[(j / NJ, i / nb, BODY_PROF[I_EDGE + i][1], flat[I_EDGE + i][j % NJ].x) for j in range(NJ + 1)] for i in range(nb + 1)]
    ids2 = mb.grid(P, UV, 'body', part=P_SIDE, ATg=AT, closed=True, outward='auto', center=BODY_C, reuse_first=ids[-1])
    # --- bottom island (planar, seen from below)
    P = rows[I_LOW:]
    UV = [[R_BOT.uv(0.5 - 0.5 * flat[i][j % NJ].x / (W * 0.86), 0.5 + 0.5 * flat[i][j % NJ].y / (L * 0.90)) for j in range(NJ + 1)] for i in range(I_LOW, len(rows))]
    AT = [[(flat[i][j % NJ].x / W, flat[i][j % NJ].y / L, BODY_PROF[i][0], 0) for j in range(NJ + 1)] for i in range(I_LOW, len(rows))]
    mb.grid(P, UV, 'body', part=P_BOT, ATg=AT, closed=True, outward=(0, 0, -1), weld_last=True, reuse_first=ids2[-1])
    # --- third maxillipeds: two plates over the mouth, hinged on their outer edge
    for side, sg in (('L', 1), ('R', -1)):
        cols = 4
        rws = 4
        P, UV, AT = [], [], []
        for i in range(rws + 1):
            z = -0.0016 - 0.0086 * i / rws
            row, uvr, atr = [], [], []
            for j in range(cols + 1):
                x = sg * (0.0002 + 0.0064 * j / cols * (1.0 - 0.22 * (i / rws) ** 2))
                # find the front face y at this x, z by solving along the front (lam small)
                lam = math.atan2(x / W, 1.0 / 1.0) * 1.0
                best = None
                for it in range(24):
                    lam_t = sg * 0.9 * it / 23.0
                    q = body_point(lam_t, curve1([(z_, s_) for (s_, z_) in reversed(BODY_PROF[I_EDGE:I_LOW + 2])], z), z)
                    if best is None or abs(q.x - x) < abs(best.x - x):
                        best = q
                bulge = 0.0009 * math.sin(math.pi * j / cols) * math.sin(math.pi * min(1, i / rws + 0.15))
                p = Vector((x, best.y - 0.00022 - bulge * 0.7, z))
                row.append(tilt(p))
                uvr.append(R_MAXI.uv(j / cols, i / rws))
                atr.append((j / cols, i / rws, 0, 0))
            P.append(row)
            UV.append(uvr)
            AT.append(atr)
        mb.grid(P, UV, 'mouth.' + side, part=P_MAXI, ATg=AT, outward=(0, -1, 0))
        CLAWS['mouth' + side] = (P[0][cols], P[rws][cols])  # hinge line (outer edge)


# ----------------------------------------------------------------------------- eyes
def build_eye(mb, side, sg):
    q = body_point(sg * 0.262, 1.0, 0.0046)            # brow edge above the inner end of the orbit
    base = tilt(Vector((sg * 0.0060, q.y - 0.0004, 0.0012)))
    axis = (RX(deg(-4)) @ RY(deg(sg * 8)) @ Vector((0, 0, 1))).normalized()
    a, h, t = basis(axis, (0, -1, 0))
    k = 1.0
    prof = [(0.0000, 0.0, 0.0), (0.0001, 0.00165, 0.0016), (0.0018, 0.00150, 0.00145), (0.0040, 0.00148, 0.00142),
            (0.0052, 0.00172, 0.0016), (0.0062, 0.00205, 0.00188), (0.0078, 0.00228, 0.00205), (0.0100, 0.00240, 0.00212),
            (0.0124, 0.00236, 0.00206), (0.0144, 0.00206, 0.00180), (0.0158, 0.00145, 0.00125), (0.0166, 0.0007, 0.0006), (0.0169, 0.0, 0.0)]
    centers = [base + a * (d * k) for d, _, _ in prof]
    tube(mb, centers, h, t, [p[1] * k for p in prof], [p[2] * k for p in prof], 'eye.' + side, R_EYE, P_EYE, n=10)
    return base, base + a * (0.0169 * k)


# ----------------------------------------------------------------------------- claws
def build_claw(mb, side, sg, sc):
    S0 = Vector((sg * 0.0150, -0.0165, 0.0196))
    d_arm = Vector((sg * 0.64, -0.76, 0.06)).normalized()
    La = 0.0108 * sc
    E = S0 + d_arm * La
    a, h, t = basis(d_arm, (0, 0, 1))
    prof = [(0.0, 0.0, 0.0), (0.02, 0.6, 0.6), (0.2, 0.9, 0.9), (0.55, 1.0, 1.0), (0.85, 0.95, 0.95), (0.97, 0.7, 0.7), (1.0, 0.0, 0.0)]
    centers = [S0 + d_arm * (La * (p[0] * 1.14 - 0.08)) for p in prof]
    tube(mb, centers, h, t, [0.0034 * sc * p[1] for p in prof], [0.0029 * sc * p[2] for p in prof], 'claw_arm.' + side, R_CARM, P_CARM, n=8, expo=0.85)
    # carpus + palm + fixed finger, hanging down in front with the fingertips near the sand
    dp = Vector((-sg * 0.50, -0.33, -0.80)).normalized()
    a, h, t = basis(dp, (-sg * 0.8, -0.2, 0.55))
    if sg < 0:
        t = -t  # same handedness of the cross-section on both sides so the texture maps alike
    Lc, Lp, Lf = 0.0036 * sc, 0.0122 * sc, 0.0086 * sc
    fb = E + dp * (Lc + Lp)  # finger base
    # stations along a: (dist, centre offset along h, rh, rt)
    st = [(-0.0016 * sc, 0.0, 0.0, 0.0), (-0.0012 * sc, 0.0, 0.0020 * sc, 0.0019 * sc), (0.0008 * sc, 0.0002 * sc, 0.0033 * sc, 0.0030 * sc),
          (0.0026 * sc, 0.0003 * sc, 0.0034 * sc, 0.0030 * sc), (0.0038 * sc, 0.0003 * sc, 0.0031 * sc, 0.0026 * sc),
          (0.0056 * sc, 0.0007 * sc, 0.0044 * sc, 0.0031 * sc), (0.0082 * sc, 0.0010 * sc, 0.0053 * sc, 0.0034 * sc),
          (0.0112 * sc, 0.0010 * sc, 0.0055 * sc, 0.0034 * sc), (0.0140 * sc, 0.0006 * sc, 0.0052 * sc, 0.0031 * sc),
          (0.0158 * sc, 0.0001 * sc, 0.0047 * sc, 0.0028 * sc)]
    # fixed finger: lower half continues, tapering and curving slightly up
    nf = 9
    for i in range(1, nf + 1):
        f = i / nf
        d = Lc + Lp + Lf * f
        rh = 0.0047 * sc * (1 - f) ** 0.9 * 0.52 + 0.00025 * sc * (1 - f)
        off = -0.0023 * sc * (1 - f) ** 1.2 + 0.0012 * sc * f ** 1.5 - 0.0002 * sc
        st.append((d, off, rh if i < nf else 0.0, 0.0024 * sc * (1 - f) ** 0.8 if i < nf else 0.0))
    centers = [E + a * q[0] + h * q[1] for q in st]
    i_fing0 = len(st) - nf

    def teeth(i, k, p):
        # zigzag on the upper (cutting) edge of the fixed finger
        if i >= i_fing0 and i < len(st) - 1 and k == 0:
            return p + h * (0.00034 * sc * (1 if (i % 2) else -0.4))
        return p
    tube(mb, centers, h, t, [q[2] for q in st], [q[3] for q in st], 'claw_palm.' + side, R_CPALM, P_CPALM, n=10, expo=0.9, edge=teeth)
    # movable finger (dactyl), hinged on the upper distal corner of the palm
    hinge = fb + h * (0.0027 * sc) - a * (0.0004 * sc)
    Ld = 0.0092 * sc
    nd = 9
    stn = [(-0.0008 * sc, 0.0, 0.0, 0.0)]
    for i in range(nd + 1):
        f = i / nd
        rh = 0.0023 * sc * (1 - f) ** 0.8
        stn.append((Ld * f, 0.0004 * sc * math.sin(math.pi * f) - 0.0037 * sc * f ** 2.2, rh if i < nd else 0.0, 0.0021 * sc * (1 - f) ** 0.8 if i < nd else 0.0))
    centers = [hinge + a * q[0] + h * q[1] for q in stn]

    def teeth2(i, k, p):
        if 2 <= i < len(stn) - 1 and k == 5:
            return p - h * (0.00032 * sc * (1 if (i % 2) else -0.4))
        return p
    tube(mb, centers, h, t, [q[2] for q in stn], [q[3] for q in stn], 'claw_finger.' + side, R_CFING, P_CFING, n=10, expo=0.9, edge=teeth2)
    tip = centers[-1]
    CLAWS[side] = dict(S=S0, E=E, fb=fb, hinge=hinge, tip=tip, d_arm=d_arm, dp=dp, h=h, t=t, sc=sc,
                       fixed_tip=E + a * st[-1][0] + h * st[-1][1])


# ----------------------------------------------------------------------------- legs
LEG_SPEC = [  # name, hip y, hip z, azimuth (deg, + = forward), scale, reach
    ('leg1', -0.0082, 0.0182, 30.0, 0.93, 0.0300),
    ('leg2', -0.0008, 0.0174, 7.0, 1.00, 0.0325),
    ('leg3', 0.0064, 0.0164, -17.0, 0.98, 0.0315),
    ('leg4', 0.0128, 0.0152, -46.0, 0.76, 0.0250)]
BETA_C, BETA_D = deg(34), deg(20)


def u2(d0, ang):
    return d0 * math.cos(ang) + Vector((0, 0, 1)) * math.sin(ang)


def build_leg(mb, name, side, sg, hy, hz, az, sc, reach):
    key = name + '.' + side
    H = Vector((sg * 0.0186, hy, hz))
    d0 = Vector((sg * math.cos(deg(az)), -math.sin(deg(az)), 0.0))
    n0 = d0.cross(Vector((0, 0, 1))).normalized()   # rotation about n0 by +a raises d0 toward +Z
    L1 = 0.0240 * sc
    Lc, Lp, Ld = 0.0070 * sc, 0.0176 * sc, 0.0116 * sc
    vx = Lc * math.cos(BETA_C) + Lp + Ld * math.cos(-BETA_D)
    vz = Lc * math.sin(BETA_C) + Ld * math.sin(-BETA_D)
    L2 = math.hypot(vx, vz)
    delta = math.atan2(vz, vx)
    foot = H + d0 * reach
    foot.z = 0.0
    th1, th2 = leg_ik_angles(H, d0, L1, L2, foot)[1:]
    thp = th2 - delta
    K = H + u2(d0, th1) * L1
    C = K + u2(d0, thp + BETA_C) * Lc
    Pj = C + u2(d0, thp) * Lp
    T = Pj + u2(d0, thp - BETA_D) * Ld
    LEGS[key] = dict(H=H, d0=d0, n0=n0, L1=L1, L2=L2, th1=th1, th2=th2, foot=T.copy(), K=K, P=Pj, T=T, sc=sc, sg=sg)
    # cross-section frame: flattened blade whose upper broad face looks up and forward (legs 1, 2) or back (legs 3, 4)
    fwd = n0 if n0.y < 0 else -n0
    sig = 1.0 if name in ('leg1', 'leg2') else -1.0
    kap = deg(48)

    def frame(axis):
        hup = fwd.cross(axis)
        hup = (hup - axis * hup.dot(axis)).normalized()
        if hup.z < 0:
            hup = -hup
        N = (hup * math.sin(kap) + fwd * (sig * math.cos(kap))).normalized()   # thin axis
        Bd = N.cross(axis).normalized()                                          # broad axis
        if Bd.z < 0:
            Bd = -Bd
        return Bd, N
    # merus (flat blade)
    a = u2(d0, th1)
    h, tn = frame(a)
    prof = [(-0.05, 0, 0), (-0.03, 0.45, 0.6), (0.10, 0.80, 0.9), (0.32, 1.0, 1.0), (0.62, 0.98, 1.0), (0.86, 0.82, 0.9), (0.98, 0.58, 0.75), (1.03, 0.0, 0.0)]
    centers = [H + a * (L1 * p[0]) for p in prof]
    tube(mb, centers, h, tn, [0.0042 * sc * p[1] for p in prof], [0.0026 * sc * p[2] for p in prof], name + '_a.' + side, R_MERUS, P_MERUS, n=8, expo=0.8)
    # carpus + propodus
    ac, ap = u2(d0, thp + BETA_C), u2(d0, thp)
    hc, tc = frame(ac)
    hp, tp = frame(ap)
    stations = [(K - ac * (0.0014 * sc), hc, tc, 0.0, 0.0), (K - ac * (0.0010 * sc), hc, tc, 0.0021 * sc, 0.0017 * sc), (K + ac * (Lc * 0.35), hc, tc, 0.0031 * sc, 0.0023 * sc),
                (K + ac * (Lc * 0.8), hc, tc, 0.0030 * sc, 0.0022 * sc), (C + ap * (Lp * 0.06), hp, tp, 0.0024 * sc, 0.0018 * sc),
                (C + ap * (Lp * 0.22), hp, tp, 0.0029 * sc, 0.0019 * sc), (C + ap * (Lp * 0.55), hp, tp, 0.0028 * sc, 0.0018 * sc),
                (C + ap * (Lp * 0.85), hp, tp, 0.0023 * sc, 0.0015 * sc), (C + ap * (Lp * 0.99), hp, tp, 0.0017 * sc, 0.0012 * sc), (C + ap * (Lp * 1.03), hp, tp, 0.0, 0.0)]
    tube(mb, [q[0] for q in stations], [q[1] for q in stations], [q[2] for q in stations], [q[3] for q in stations], [q[4] for q in stations], name + '_b.' + side, R_PROP, P_PROP, n=8, expo=0.8)
    # setae fringes on both edges of the propodus (and a few on the carpus)
    rng = np.random.RandomState((sum(ord(ch) for ch in key) * 7919) % 100000)
    for edge_sign in (1, -1):
        for i in range(20):
            f = 0.02 + 0.048 * i + rng.uniform(-0.015, 0.015)
            if f < 0.10:
                base_c, ax_, hh, rad = K + ac * (Lc * (0.3 + f * 5)), ac, hc, 0.0029 * sc
            else:
                base_c, ax_, hh, rad = C + ap * (Lp * f), ap, hp, 0.0027 * sc * (1.0 - 0.3 * f)
            base = base_c + hh * (edge_sign * rad * 0.9)
            ln = (0.0030 - 0.0012 * f) * sc * rng.uniform(0.7, 1.25)
            dirv = (hh * edge_sign * 0.78 + ax_ * 0.60 + tp * rng.uniform(-0.3, 0.3)).normalized()
            wv = ax_ * (0.00017 * sc)
            p0, p1, p2 = base - wv, base + wv, base + dirv * ln
            v = [mb.vert(p, name + '_b.' + side) for p in (p0, p1, p2)]
            uv = [R_SETA.uv(0.02, 0.2), R_SETA.uv(0.02, 0.8), R_SETA.uv(0.98, 0.5)]
            at = [(0, 0, 0, 0), (0, 1, 0, 0), (1, 0.5, 0, 0)]
            mb.face(v, uv, P_SETA, at)
            v2 = [mb.vert(p, name + '_b.' + side) for p in (p0, p1, p2)]
            mb.face(v2[::-1], uv[::-1], P_SETA, at[::-1])
    # dactyl: pointed, slightly curved, fluted
    ad = u2(d0, thp - BETA_D)
    hdv, tdv = frame(ad)
    curl = n0.cross(ad).normalized()
    if curl.dot(d0) > 0:
        curl = -curl   # curve the tip back toward the body
    nd = 7
    cs, rhs, rts = [Pj - ad * (0.0012 * sc)], [0.0], [0.0]
    for i in range(nd + 1):
        f = i / nd
        cs.append(Pj + ad * (Ld * f) + curl * (0.0011 * sc * f * f))
        r = 0.00195 * sc * (1 - f) ** 0.8
        rhs.append(r if i < nd else 0.0)
        rts.append(r * 0.78 if i < nd else 0.0)
    tube(mb, cs, hdv, tdv, rhs, rts, name + '_c.' + side, R_DACT, P_DACT, n=6, expo=0.9)
    LEGS[key]['T'] = cs[-1].copy()
    LEGS[key]['foot'] = cs[-1].copy()


def leg_ik_angles(H, d0, L1, L2, target):
    v = Vector(target) - H
    hx = v.dot(d0)
    side = Vector((0, 0, 1)).cross(d0)
    hy = v.dot(side)
    dpsi = math.atan2(hy, hx)
    r = math.hypot(hx, hy)
    dz = v.z
    dist = min(max(math.hypot(r, dz), abs(L1 - L2) + 1e-4), L1 + L2 - 1e-4)
    A = math.acos(max(-1, min(1, (L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist))))
    base = math.atan2(dz, r)
    th1 = base + A
    kx, kz = L1 * math.cos(th1), L1 * math.sin(th1)
    # clamp target onto the reachable circle
    sc = dist / max(math.hypot(r, dz), 1e-9)
    th2 = math.atan2(dz * sc - kz, r * sc - kx)
    return dpsi, th1, th2


# ----------------------------------------------------------------------------- build all
def build_mesh():
    mb = MeshBuilder()
    build_body(mb)
    eyes = {}
    for side, sg in (('L', 1), ('R', -1)):
        eyes[side] = build_eye(mb, side, sg)
        build_claw(mb, side, sg, 1.06 if side == 'L' else 0.82)
        for (name, hy, hz, az, sc, reach) in LEG_SPEC:
            build_leg(mb, name, side, sg, hy, hz, az, sc, reach)
    ob = mb.build('ghost_crab')
    log('crab triangles:', mb.tri_count(), 'verts:', len(mb.P))
    return mb, ob, eyes


def build_rig(eyes):
    bones = [dict(name='root', parent=None, head=(0, 0, 0), tail=(0, -0.02, 0)),
             dict(name='body', parent='root', head=BODY_C, tail=BODY_C + Vector((0, -0.02, 0)))]
    for side, sg in (('L', 1), ('R', -1)):
        b, t = eyes[side]
        bones.append(dict(name='eye.' + side, parent='body', head=b, tail=t))
        hl = CLAWS['mouth' + side]
        bones.append(dict(name='mouth.' + side, parent='body', head=hl[0], tail=hl[1]))
        c = CLAWS[side]
        bones.append(dict(name='claw_arm.' + side, parent='body', head=c['S'], tail=c['E']))
        bones.append(dict(name='claw_palm.' + side, parent='claw_arm.' + side, head=c['E'], tail=c['fb']))
        bones.append(dict(name='claw_finger.' + side, parent='claw_palm.' + side, head=c['hinge'], tail=c['tip']))
        for (name, *_r) in LEG_SPEC:
            g = LEGS[name + '.' + side]
            bones.append(dict(name=name + '_a.' + side, parent='body', head=g['H'], tail=g['K']))
            bones.append(dict(name=name + '_b.' + side, parent=name + '_a.' + side, head=g['K'], tail=g['P']))
            bones.append(dict(name=name + '_c.' + side, parent=name + '_b.' + side, head=g['P'], tail=g['T']))
    return cl.build_armature('ghost_crab_rig', bones)


# ----------------------------------------------------------------------------- textures
def paint(mb, ob):
    bk = Bake(mb, ob, S)
    col = np.zeros((S, S, 3), dtype=np.float32)
    Hm = np.zeros((S, S), dtype=np.float32)          # height in metres
    rough = np.full((S, S), 0.5, dtype=np.float32)
    ao = np.ones((S, S), dtype=np.float32)
    C = lambda r, g, b: np.array([r, g, b], dtype=np.float32)
    straw = C(0.80, 0.70, 0.46)
    cream = C(0.90, 0.85, 0.70)
    white = C(0.94, 0.92, 0.85)
    olive = C(0.70, 0.66, 0.50)
    dark = C(0.40, 0.39, 0.33)
    yellow = C(0.86, 0.70, 0.30)
    orange = C(0.80, 0.54, 0.20)

    def mixc(a, b, t):
        t = np.clip(t, 0, 1)[:, None]
        return a * (1 - t) + b * t

    def granules(u_mm, v_mm, cell, seed, height):
        f1, f2, cid = cl.worley2(u_mm / cell, v_mm / cell, seed)
        g = np.clip(1.0 - f1 / 0.55, 0, 1) ** 1.5 * (0.5 + 0.5 * cid)
        return g * height, g

    # ---- dorsal carapace
    m = bk.part == P_TOP
    a, b, c = bk.attr[m][:, 0], bk.attr[m][:, 1], bk.attr[m][:, 2]
    xm, ym = a * W * 1000, b * L * 1000  # mm
    aa = np.abs(a)
    warp = cl.fbm2(a * 2.3 + 5, b * 2.3, 3, 7) - 0.5
    n_sym = cl.fbm2(aa * 3.4 + 3.1 + warp, b * 3.0 + 1.7 + warp, 4, 11)
    n_asym = cl.fbm2(a * 3.9 + 9.2, b * 3.6 + 4.4, 4, 23)
    n = 0.62 * n_sym + 0.38 * n_asym
    fine = cl.fbm2(xm * 1.6, ym * 1.6, 3, 5)
    mid = cl.fbm2(xm * 0.45 + 13, ym * 0.45, 3, 19)
    base = mixc(olive, straw, sstep(0.60, 1.0, c) * 0.9 + 0.25 * (mid - 0.5))
    # darker branchial lobes and frontal smudges, broken up by noise
    lobe = np.exp(-(((aa - 0.50 + 0.2 * warp) / 0.27) ** 2 + ((b - 0.12 + 0.2 * warp) / 0.50) ** 2))
    frontd = np.exp(-(((aa - 0.30) / 0.22) ** 2 + ((b + 0.60) / 0.22) ** 2))
    dk = np.clip((lobe * 0.95 + frontd * 0.6) * sstep(0.34, 0.62, n) * 1.2, 0, 1)
    base = mixc(base, dark, dk * 0.62)
    # pale butterfly mark in the middle, pale blotches and flecks
    pale = np.exp(-((aa / 0.24) ** 2 + ((b - 0.02) / 0.46) ** 2)) * sstep(0.35, 0.62, cl.fbm2(aa * 6 + 1 + warp, b * 6, 3, 31))
    base = mixc(base, cream, pale * 0.5)
    blot = sstep(0.58, 0.72, cl.fbm2(a * 5.5 + 21, b * 5.5 + 3, 3, 37))
    base = mixc(base, cream, blot * 0.30 * (1 - dk))
    flecks = sstep(0.70, 0.82, cl.fbm2(xm * 0.9 + 40, ym * 0.9, 2, 77)) * (1 - dk * 0.5)
    base = mixc(base, cream, flecks * 0.30)
    # soft grooves: two outward bowed arcs beside the gastric / cardiac regions and a faint cross link
    arc = 0.21 + 0.10 * (b - 0.05) ** 2 * 4.0 + 0.03 * warp
    g1 = np.exp(-((aa - arc) / 0.030) ** 2) * sstep(-0.42, -0.18, b) * (1 - sstep(0.42, 0.66, b))
    g2 = np.exp(-((b - 0.07 - 0.1 * aa) / 0.035) ** 2) * (1 - sstep(0.14, 0.24, aa)) * 0.6
    g3 = np.exp(-((b + 0.46 - 0.35 * aa) / 0.035) ** 2) * sstep(0.08, 0.2, aa) * (1 - sstep(0.5, 0.75, aa)) * 0.5
    groove = np.clip(g1 + g2 + g3, 0, 1) * (0.7 + 0.6 * (mid - 0.5))
    base = mixc(base, dark, groove * 0.30)
    # yellow rim near the lateral edge and the brow
    rim = sstep(0.88, 1.0, c)
    base = mixc(base, yellow, rim * 0.6)
    gh, gm = granules(xm, ym, 0.42, 3, 0.000045)
    base = base * (0.93 + 0.12 * gm[:, None])
    col[m] = base
    Hm[m] = gh - groove * 0.00014 + (fine - 0.5) * 0.00003
    rough[m] = 0.50 + 0.10 * fine + 0.06 * dk
    ao[m] = 1.0 - 0.22 * groove

    # ---- side band (front face with orbits, flanks, rear)
    m = bk.part == P_SIDE
    a, b, zr, xr = bk.attr[m][:, 0], bk.attr[m][:, 1], bk.attr[m][:, 2], bk.attr[m][:, 3]
    lam = (a - 0.5) * 2 * math.pi          # 0 = front
    um, vm = a * 150.0, b * 16.0           # approx mm
    frontness = sstep(0.95, 0.45, np.abs(lam))
    fine = cl.fbm2(um * 1.2, vm * 1.2, 3, 41)
    blot = cl.fbm2(um * 0.22 + 3, vm * 0.30, 3, 43)
    base = mixc(straw, cream, 0.30 + 0.45 * b + 0.2 * (fine - 0.5) + 0.35 * (blot - 0.5))
    base = mixc(base, olive, sstep(0.55, 0.72, blot) * 0.30 * (1 - frontness * 0.6))
    base = mixc(base, yellow, sstep(0.0030, 0.0046, zr) * 0.6)
    # orbit hollow: dark, smooth
    orb = frontness * sstep(0.0044, 0.0034, zr) * sstep(-0.0006, 0.0006, zr) * sstep(0.0030, 0.0052, np.abs(xr)) * (1 - sstep(0.0205, 0.0230, np.abs(xr)))
    base = mixc(base, C(0.30, 0.24, 0.15), orb * 0.85)
    margin = frontness * np.exp(-((zr + 0.0010) / 0.0009) ** 2)
    base = mixc(base, cream, margin * 0.5)
    low = sstep(-0.004, -0.0094, zr)
    ao[m] = 1.0 - 0.6 * orb - 0.45 * low
    gh, gm = granules(um, vm, 0.5, 9, 0.00004)
    col[m] = base * (0.94 + 0.10 * gm[:, None])
    Hm[m] = gh * (1 - orb) + margin * 0.00005 * gm
    rough[m] = 0.44 + 0.10 * fine - 0.14 * orb

    # ---- underside
    m = bk.part == P_BOT
    a, b = bk.attr[m][:, 0], bk.attr[m][:, 1]
    xm, ym = a * W * 1000, b * L * 1000
    fine = cl.fbm2(xm * 1.3, ym * 1.3, 3, 51)
    base = mixc(cream, white, 0.4 + 0.5 * (fine - 0.5))
    # sternal sutures and abdomen flap
    lines = np.zeros_like(a)
    for yb in (-0.35, -0.05, 0.25, 0.52):
        lines = np.maximum(lines, np.exp(-((b - yb - 0.10 * np.abs(a)) / 0.018) ** 2) * sstep(0.10, 0.16, np.abs(a)))
    flap = np.exp(-((np.abs(a) - (0.16 - 0.10 * (b - 0.2))) / 0.015) ** 2) * sstep(-0.45, -0.3, b)
    for yb in (-0.2, 0.05, 0.3, 0.5):
        flap = np.maximum(flap, np.exp(-((b - yb) / 0.014) ** 2) * (np.abs(a) < 0.14))
    ln = np.clip(lines + flap, 0, 1)
    col[m] = mixc(base, C(0.60, 0.52, 0.38), ln * 0.42)
    Hm[m] = -ln * 0.00009
    rough[m] = 0.5
    ao[m] = 0.78 - 0.2 * ln

    # ---- legs: merus
    def leg_common(m, length_mm, girth_mm, seed, tint):
        a, b = bk.attr[m][:, 0], bk.attr[m][:, 1]
        um, vm = a * length_mm, b * girth_mm
        fine = cl.fbm2(um * 1.5, vm * 1.5, 3, seed)
        blot = cl.fbm2(um * 0.35, vm * 0.5, 3, seed + 5)
        edge = np.maximum(np.exp(-(np.minimum(b, 1 - b) / 0.07) ** 2), np.exp(-((b - 0.5) / 0.07) ** 2))  # dorsal / ventral edges
        base = mixc(tint, cream, 0.42 * edge + 0.35 * sstep(0.45, 0.75, blot) + 0.15 * (fine - 0.5))
        base = mixc(base, olive * 1.05, sstep(0.55, 0.30, blot) * 0.22 * (1 - edge))
        return a, b, um, vm, fine, edge, base

    m = bk.part == P_MERUS
    a, b, um, vm, fine, edge, base = leg_common(m, 24.0, 15.0, 61, straw)
    joint = np.maximum(sstep(0.13, 0.03, a), sstep(0.86, 0.96, a))
    base = mixc(base, orange, joint * 0.55)
    base = mixc(base, cream, np.maximum(sstep(0.035, 0.0, a), sstep(0.975, 1.0, a)) * 0.8)
    gh, gm = granules(um, vm, 0.45, 13, 0.00003)
    ridge = np.exp(-(np.minimum(b, 1 - b) / 0.035) ** 2) * (0.5 + 0.5 * np.sin(um * 5.5)) ** 2  # serrated dorsal edge
    col[m] = base * (0.94 + 0.10 * gm[:, None])
    Hm[m] = gh + ridge * 0.00008
    rough[m] = 0.42 + 0.12 * fine
    ao[m] = 1.0 - 0.45 * sstep(0.12, 0.0, a)

    m = bk.part == P_PROP
    a, b, um, vm, fine, edge, base = leg_common(m, 24.0, 10.0, 71, mixc(straw[None, :], yellow[None, :], np.array([0.35]))[0])
    joint = np.maximum(np.maximum(sstep(0.07, 0.0, a), np.exp(-((a - 0.30) / 0.035) ** 2)), sstep(0.93, 1.0, a))
    base = mixc(base, orange, joint * 0.6)
    pores = np.exp(-((np.minimum(np.abs(b - 0.03), np.abs(b - 0.53))) / 0.03) ** 2) * (0.5 + 0.5 * np.sin(um * 9.0)) ** 4
    fringe = np.exp(-((np.minimum(np.abs(b - 0.0), np.minimum(np.abs(b - 1.0), np.abs(b - 0.5)))) / 0.06) ** 2) * sstep(0.30, 0.40, a)
    base = mixc(base, orange, fringe * (0.45 + 0.4 * (fine - 0.5)))
    base = mixc(base, orange * 0.75, pores * 0.55)
    gh, gm = granules(um, vm, 0.4, 17, 0.000025)
    col[m] = base * (0.94 + 0.10 * gm[:, None])
    Hm[m] = gh + pores * 0.00005
    rough[m] = 0.44 + 0.12 * fine
    ao[m] = 1.0 - 0.3 * sstep(0.05, 0.0, a)

    m = bk.part == P_DACT
    a, b = bk.attr[m][:, 0], bk.attr[m][:, 1]
    flute = 0.5 + 0.5 * np.cos(b * 2 * math.pi * 6)
    base = mixc(straw, cream, 0.15 + 0.35 * flute)
    base = mixc(base, C(0.42, 0.27, 0.13), sstep(0.62, 1.0, a) * 0.9)
    base = mixc(base, orange, sstep(0.10, 0.0, a) * 0.5)
    col[m] = base
    Hm[m] = flute * 0.00006 * (1 - sstep(0.8, 1.0, a))
    rough[m] = 0.40
    ao[m] = 1.0 - 0.25 * (1 - flute) * 0.5

    # ---- claws
    for part, ln_mm, gi_mm, seed in ((P_CARM, 14.0, 17.0, 81), (P_CPALM, 28.0, 26.0, 91), (P_CFING, 11.5, 12.0, 101)):
        m = bk.part == part
        a, b = bk.attr[m][:, 0], bk.attr[m][:, 1]
        um, vm = a * ln_mm, b * gi_mm
        fine = cl.fbm2(um * 1.2, vm * 1.2, 3, seed)
        blot = cl.fbm2(um * 0.3, vm * 0.3, 3, seed + 3)
        if part == P_CARM:
            base = mixc(straw, cream, 0.45 + 0.4 * (blot - 0.5))
            base = mixc(base, orange, sstep(0.88, 0.98, a) * 0.45)
            gcell, gheight = 0.5, 0.00004
        elif part == P_CPALM:
            fing = sstep(0.55, 0.70, a)
            base = mixc(cream, white, 0.45 + 0.5 * fing + 0.3 * (blot - 0.5))
            base = mixc(base, straw, sstep(0.30, 0.05, a) * 0.6)           # carpus more straw
            base = mixc(base, yellow, np.exp(-((a - 0.19) / 0.03) ** 2) * 0.5)  # joint
            gcell, gheight = 0.62, 0.00007
        else:
            base = mixc(white, cream, 0.3 * (blot - 0.2))
            base = mixc(base, yellow, sstep(0.10, 0.0, a) * 0.4)
            gcell, gheight = 0.5, 0.00004
        gh, gm = granules(um, vm, gcell, seed + 7, gheight)
        if part != P_CARM:
            tipf = sstep(0.85, 1.0, a) if part == P_CFING else sstep(0.92, 1.0, a)
            gh = gh * (1 - 0.7 * tipf)
        col[m] = base * (0.95 + 0.08 * gm[:, None])
        Hm[m] = gh
        rough[m] = 0.36 + 0.14 * fine
        ao[m] = 1.0 - 0.35 * sstep(0.06, 0.0, a)

    # ---- eyes: stalk then glossy dark cornea
    m = bk.part == P_EYE
    a, b = bk.attr[m][:, 0], bk.attr[m][:, 1]
    corn = sstep(0.285, 0.335, a)
    fac = cl.fbm2(a * 40, b * 30, 2, 111)
    cornea = mixc(C(0.035, 0.028, 0.024), C(0.20, 0.13, 0.08), np.exp(-((a - 0.66) / 0.25) ** 2) * np.exp(-((b - 0.5) / 0.22) ** 2) * (0.45 + 0.3 * fac))
    stalkc = mixc(straw, yellow, 0.35 + 0.3 * fac)
    col[m] = mixc(stalkc, cornea, corn)
    rough[m] = 0.50 * (1 - corn) + 0.10 * corn
    Hm[m] = (1 - corn) * 0.00002 * fac
    ao[m] = 1.0 - 0.4 * sstep(0.12, 0.0, a)

    # ---- maxillipeds
    m = bk.part == P_MAXI
    a, b = bk.attr[m][:, 0], bk.attr[m][:, 1]
    um, vm = a * 7.0, b * 9.0
    fine = cl.fbm2(um * 1.5, vm * 1.5, 3, 121)
    seam = np.exp(-((b - 0.42 - 0.12 * a) / 0.022) ** 2) * 0.8 + np.exp(-((a - 0.62 + 0.2 * b) / 0.03) ** 2) * sstep(0.42, 0.5, b) * 0.5
    hair = sstep(0.16, 0.0, a) * (0.5 + 0.5 * np.sin(vm * 16 + 3 * fine)) ** 2
    base = mixc(cream, straw, 0.25 + 0.4 * fine)
    base = mixc(base, C(0.55, 0.44, 0.28), seam * 0.35 + hair * 0.45)
    col[m] = base
    Hm[m] = -seam * 0.00005
    rough[m] = 0.42
    ao[m] = 0.9 - 0.15 * seam - 0.25 * sstep(0.1, 0.0, a)

    # ---- setae
    m = bk.part == P_SETA
    a = bk.attr[m][:, 0]
    col[m] = mixc(orange, C(0.90, 0.78, 0.48), a)
    rough[m] = 0.6

    # sand grains stuck here and there (tiny bright specks) on shell parts
    m = (bk.part >= 0) & (bk.part != P_EYE) & (bk.part != P_SETA)
    yy, xx = np.nonzero(m)
    sp = cl.vnoise2(xx * 0.9, yy * 0.9, 201) * cl.vnoise2(xx * 0.31 + 5, yy * 0.31, 202)
    grain = sstep(0.70, 0.78, sp)
    col[m] = col[m] * (1 - grain[:, None]) + np.array([0.86, 0.82, 0.72], dtype=np.float32) * grain[:, None]
    Hm[m] += grain * 0.00006
    rough[m] = rough[m] * (1 - grain) + 0.7 * grain

    col, Hm, rough, ao = bk.dilate([col, Hm, rough, ao], 10)
    Hs = cl.blur(Hm, 0.7)
    nrm = bk.normal_from_height(Hs, 1.0)
    cav = cl.cavity_ao(Hs, np.median(bk.mpt_x), 4.0, 0.8)
    ao = np.clip(ao * (0.75 + 0.25 * cav), 0, 1)
    orm = np.stack([ao, np.clip(rough, 0.04, 1), np.zeros_like(ao)], axis=2)
    os.makedirs(SRC, exist_ok=True)
    i_base = cl.save_image('crab_base', col, os.path.join(SRC, 'crab_base.png'), 'sRGB')
    i_nrm = cl.save_image('crab_normal', nrm * 0.5 + 0.5, os.path.join(SRC, 'crab_normal.png'), 'Non-Color')
    i_orm = cl.save_image('crab_orm', orm, os.path.join(SRC, 'crab_orm.png'), 'Non-Color')
    return i_base, i_nrm, i_orm


# ----------------------------------------------------------------------------- animation
def frame_from(d, up):
    d = Vector(d).normalized()
    s = d.cross(Vector(up)).normalized()
    u = s.cross(d).normalized()
    return Matrix((d, u, s)).transposed()


def aim_rot(d_rest, up_rest, d_t, up_t):
    return frame_from(d_t, up_t) @ frame_from(d_rest, up_rest).transposed()


def pose_legs(pose, body_loc, body_rot, targets=None, flex_c=None):
    """IK for all legs. targets: key -> world position (default rest foot)."""
    Bi = body_rot.inverted()
    for key, g in LEGS.items():
        name, side = key.split('.')
        T = Vector(targets[key]) if targets and key in targets else g['foot']
        Tb = Bi @ (T - BODY_C - Vector(body_loc)) + BODY_C
        dpsi, th1, th2 = leg_ik_angles(g['H'], g['d0'], g['L1'], g['L2'], Tb)
        d1 = th1 - g['th1']
        d2 = th2 - g['th2']
        pose.rot(name + '_a.' + side, RZ(dpsi) @ rot_axis(g['n0'], d1))
        pose.rot(name + '_b.' + side, rot_axis(g['n0'], d2 - d1))
        if flex_c and key in flex_c:
            pose.rot(name + '_c.' + side, rot_axis(g['n0'], flex_c[key]))
    return pose


def pose_claw(pose, side, acc, arm_dir=None, arm_up=(0, 0, 1), palm_dir=None, palm_up=None, open_ang=0.0):
    """FK aim for a claw. acc: accumulated rotation of the body. Directions are in armature space."""
    c = CLAWS[side]
    A = Matrix.Identity(3)
    if arm_dir is not None:
        A = aim_rot(c['d_arm'], (0, 0, 1), acc.inverted() @ Vector(arm_dir), acc.inverted() @ Vector(arm_up))
    pose.rot('claw_arm.' + side, A)
    acc2 = acc @ A
    Pm = Matrix.Identity(3)
    if palm_dir is not None:
        up_r = c['h']
        Pm = aim_rot(c['dp'], up_r, acc2.inverted() @ Vector(palm_dir), acc2.inverted() @ Vector(palm_up if palm_up is not None else up_r))
    pose.rot('claw_palm.' + side, Pm)
    # opening: rotate the dactyl about the thickness axis so that it swings toward +h
    axis = c['dp'].cross(c['h'])
    pose.rot('claw_finger.' + side, rot_axis(axis, open_ang))
    return pose


def eye_rot(side, fold=0.0, lean=0.0):
    """fold: outward (into the orbit), lean: backward."""
    sg = 1 if side == 'L' else -1
    return RY(sg * fold) @ RX(lean)


def pulse(t, t0, t1, rise=0.35):
    """0 -> 1 -> 0 between t0 and t1."""
    if t <= t0 or t >= t1:
        return 0.0
    f = (t - t0) / (t1 - t0)
    return fsstep(0.0, rise, f) * (1.0 - fsstep(1.0 - rise, 1.0, f))


def lerpv(a, b, t):
    return Vector(a) * (1 - t) + Vector(b) * t


def slerp_dir(a, b, t):
    a, b = Vector(a).normalized(), Vector(b).normalized()
    return a.slerp(b, t)


def anim_idle(t):
    p = Pose()
    tw = 2 * math.pi * t
    loc = Vector((0, 0.0002 * math.sin(tw), 0.0006 * math.sin(tw) + 0.00025 * math.sin(2 * tw + 1.0)))
    rot = RY(deg(0.7) * math.sin(tw + 0.5)) @ RX(deg(0.8) * math.sin(tw))
    p.loc('body', loc).rot('body', rot)
    pose_legs(p, loc, rot)
    fl = deg(62) * pulse(t, 0.18, 0.27) + deg(3) * math.sin(tw)
    fr = deg(40) * pulse(t, 0.61, 0.68) + deg(3) * math.sin(tw + 2.0) + deg(18) * pulse(t, 0.20, 0.27)
    p.rot('eye.L', eye_rot('L', fl, deg(2) * math.sin(2 * tw)))
    p.rot('eye.R', eye_rot('R', fr, deg(2) * math.sin(2 * tw + 1)))
    env = pulse(t, 0.33, 0.58, 0.2) + pulse(t, 0.78, 0.92, 0.25)
    for side, sg, ph in (('L', 1, 0.0), ('R', -1, 0.9)):
        op = deg(16) * env * (0.5 + 0.5 * math.sin(2 * math.pi * 22 * t + ph))
        hl = CLAWS['mouth' + side]
        ax = (hl[1] - hl[0]).normalized()
        p.rot('mouth.' + side, rot_axis(ax, -sg * op))
    for side, ph in (('L', 0.0), ('R', 1.7)):
        c = CLAWS[side]
        dp = RX(deg(2.5) * math.sin(tw + ph)) @ RZ(deg(2.0) * math.sin(2 * tw + ph)) @ c['dp']
        pose_claw(p, side, rot, None, palm_dir=rot @ dp, palm_up=rot @ c['h'], open_ang=deg(9) * pulse(t, 0.80 if side == 'L' else 0.40, 0.92 if side == 'L' else 0.5))
    return p


SC_PH = {'leg1.L': 0.00, 'leg2.L': 0.54, 'leg3.L': 0.08, 'leg4.L': 0.62,
         'leg1.R': 0.50, 'leg2.R': 0.04, 'leg3.R': 0.58, 'leg4.R': 0.12}
SC_STRIDE = 0.032
SC_DUTY = 0.52


def anim_scuttle(t):
    p = Pose()
    tw = 2 * math.pi * t
    loc = Vector((0.0, 0.0, 0.0045 + 0.0006 * math.cos(2 * tw)))
    rot = RY(deg(-5.0 + 1.2 * math.sin(2 * tw))) @ RZ(deg(1.6) * math.sin(tw)) @ RX(deg(-2))
    p.loc('body', loc).rot('body', rot)
    tg, fx = {}, {}
    for key, g in LEGS.items():
        ph = (t + SC_PH[key]) % 1.0
        stride = SC_STRIDE * (0.6 if key.startswith('leg4') else 1.0) * g['sc']
        base = g['foot'].copy()
        # leading legs reach a little further out, trailing legs sit closer in
        base.x += 0.004 if g['sg'] > 0 else 0.002
        if ph < SC_DUTY:
            u = ph / SC_DUTY
            x = stride * (0.5 - u)
            z = 0.0
            fx[key] = 0.0
        else:
            v = (ph - SC_DUTY) / (1 - SC_DUTY)
            x = stride * (-0.5 + (v * v * (3 - 2 * v)))
            z = 0.0085 * math.sin(math.pi * v) ** 0.9 * g['sc']
            fx[key] = deg(-14) * math.sin(math.pi * v)
        tg[key] = base + Vector((x, 0, z))
    pose_legs(p, loc, rot, tg, fx)
    for side in ('L', 'R'):
        c = CLAWS[side]
        sg = 1 if side == 'L' else -1
        pose_claw(p, side, rot, rot @ (RZ(deg(-sg * 10)) @ c['d_arm']), palm_dir=rot @ (RX(deg(-6 + 2 * math.sin(2 * tw))) @ c['dp']), palm_up=rot @ c['h'])
        p.rot('eye.' + side, eye_rot(side, deg(2) * math.sin(2 * tw + sg), deg(6 + 2 * math.sin(2 * tw))) @ RY(deg(5)))
    return p


def ease(t):
    t = min(1.0, max(0.0, t))
    return t * t * t * (t * (6 * t - 15) + 10)


def anim_threat(t):
    p = Pose()
    e = ease(t / 0.75) + 0.06 * math.sin(math.pi * min(1.0, t / 0.75)) * (1 - t)
    sh = 0.02 * math.sin(2 * math.pi * 5 * t) * pulse(t, 0.55, 1.0, 0.3)  # small shiver, dies out before the hold
    loc = Vector((0, 0.0035 * e, 0.0085 * e))
    rot = RX(deg(-33) * e)
    p.loc('body', loc).rot('body', rot)
    tg = {}
    for key, g in LEGS.items():
        f = g['foot'].copy()
        if key.startswith('leg1'):
            f.z += 0.006 * e
            f.y -= 0.003 * e
        if key.startswith('leg4'):
            f.y += 0.003 * e
        tg[key] = f
    pose_legs(p, loc, rot, tg)
    for side in ('L', 'R'):
        sg = 1 if side == 'L' else -1
        c = CLAWS[side]
        arm_t = slerp_dir(rot @ c['d_arm'], Vector((sg * 0.86, -0.30, 0.42)), e)
        palm_t = slerp_dir(rot @ c['dp'], Vector((sg * (0.55 + sh), -0.42, 0.72)), e)
        up_t = slerp_dir(rot @ c['h'], Vector((-sg * 0.75, -0.2, 0.62)), e)
        pose_claw(p, side, rot, arm_t, (0, 0, 1), palm_t, up_t, deg(44) * e + deg(40) * sh)
        p.rot('eye.' + side, RX(deg(24) * e) @ eye_rot(side, deg(-4) * e))
        hl = CLAWS['mouth' + side]
        p.rot('mouth.' + side, rot_axis((hl[1] - hl[0]).normalized(), -sg * deg(10) * e))
    return p


def anim_pinch(t):
    p = Pose()
    wind = pulse(t, 0.0, 0.42, 0.45)
    strike = fsstep(0.24, 0.42, t) * (1 - fsstep(0.58, 0.95, t))
    loc = Vector((0.004 * strike, 0.003 * wind - 0.0135 * strike, 0.002 * wind + 0.001 * strike))
    rot = RX(deg(-5) * wind + deg(7) * strike) @ RZ(deg(-7) * strike)
    p.loc('body', loc).rot('body', rot)
    pose_legs(p, loc, rot)
    # big claw (left): cock back and open, then thrust forward and snap
    c = CLAWS['L']
    openv = deg(46) * (fsstep(0.02, 0.22, t) * (1 - fsstep(0.44, 0.50, t))) + deg(8) * pulse(t, 0.62, 0.9)
    arm_t = slerp_dir(rot @ c['d_arm'], Vector((0.72, -0.25, 0.42)), wind * (1 - strike))
    arm_t = slerp_dir(arm_t, Vector((0.22, -0.95, -0.12)), strike)
    palm_t = slerp_dir(rot @ c['dp'], Vector((-0.2, -0.75, 0.3)), wind * (1 - strike))
    palm_t = slerp_dir(palm_t, Vector((-0.12, -0.98, -0.16)), strike)
    up_t = slerp_dir(rot @ c['h'], Vector((-0.15, 0.1, 1.0)), max(wind, strike))
    pose_claw(p, 'L', rot, arm_t, (0, 0, 1), palm_t, up_t, openv)
    c = CLAWS['R']
    g = max(wind, strike) * 0.6
    pose_claw(p, 'R', rot, slerp_dir(rot @ c['d_arm'], Vector((-0.8, -0.4, 0.3)), g), (0, 0, 1),
              slerp_dir(rot @ c['dp'], Vector((0.3, -0.6, 0.5)), g), rot @ c['h'], deg(20) * g)
    for side in ('L', 'R'):
        p.rot('eye.' + side, RX(deg(10) * strike - deg(8) * wind) @ eye_rot(side, 0))
    return p


def anim_burrow(t):
    p = Pose()
    e = ease(t)
    e_leg = ease(min(1.0, t / 0.6))
    drop = max(0.0, (t - 0.10) / 0.90) ** 1.6
    loc = Vector((0.0, 0.016 * e, -0.060 * drop + 0.002 * math.sin(math.pi * min(1, t / 0.2))))
    rot = RX(deg(-24) * math.sin(math.pi * min(1.0, t / 0.9)) ** 1.2) @ RY(deg(5) * math.sin(2 * math.pi * 3 * t) * (1 - e))
    p.loc('body', loc).rot('body', rot)
    tg, fx = {}, {}
    for key, g in LEGS.items():
        # tucked position relative to the body, carried along with it
        tuck = g['H'] + g['d0'] * (0.010 * g['sc']) + Vector((0, 0, 0.004))
        wig = 0.004 * math.sin(2 * math.pi * 4 * t + (1.3 if key.endswith('L') else 0.0) + int(key[3])) * (1 - e_leg) * fsstep(0.0, 0.1, t)
        world_tuck = rot @ (tuck - BODY_C) + BODY_C + loc
        f = g['foot'] + Vector((0, wig, abs(wig) * 0.8))
        tg[key] = lerpv(f, world_tuck, e_leg)
        fx[key] = deg(-25) * e_leg
    pose_legs(p, loc, rot, tg, fx)
    for side in ('L', 'R'):
        sg = 1 if side == 'L' else -1
        c = CLAWS[side]
        arm_t = slerp_dir(rot @ c['d_arm'], rot @ Vector((sg * 0.35, -0.75, -0.55)), e_leg)
        palm_t = slerp_dir(rot @ c['dp'], rot @ Vector((-sg * 0.92, -0.2, -0.33)), e_leg)
        pose_claw(p, side, rot, arm_t, rot @ Vector((0, 0, 1)), palm_t, rot @ c['h'])
        p.rot('eye.' + side, eye_rot(side, deg(84) * ease((t - 0.35) / 0.4)))
    return p


def anim_emerge(t):
    return anim_burrow(1.0 - t)


CLIPS = [('idle', 144, anim_idle, True), ('scuttle', 15, anim_scuttle, True), ('threat', 36, anim_threat, False),
         ('pinch', 27, anim_pinch, False), ('burrow', 42, anim_burrow, False), ('emerge', 42, anim_emerge, False)]


# ----------------------------------------------------------------------------- renders
def render_checks(anim, only=None):
    cl.setup_cycles((640, 640), 56)
    cl.setup_world(sun_elev=24, sun_az=215)
    cl.make_sand()
    cam = cl.make_camera(lens=58)
    cam.data.dof.use_dof = False
    sheets = []
    if only is None or 'turn' in only:
        anim.rest()
        paths = []
        for k, az in enumerate((35, 125, 215, 305)):
            r, h = 0.30, 0.13
            cl.aim(cam, (r * math.sin(deg(az)), -r * math.cos(deg(az)), h), (0, 0, 0.022), 85)
            pth = os.path.join(OUT, 'turn_%d.png' % k)
            cl.render_to(pth)
            paths.append(pth)
        # top and underside-ish
        cl.contact_sheet(paths, os.path.join(OUT, 'sheet_turn.jpg'), 2)
        sheets.append('sheet_turn.jpg')
        paths = []
        for k, (pos, tgt, lens) in enumerate((((0.0, -0.001, 0.36), (0, 0, 0.02), 85), ((0.05, -0.19, 0.022), (0, 0, 0.026), 85),
                                               ((0.20, -0.03, 0.03), (0, 0, 0.024), 85), ((0.035, -0.085, 0.016), (0.004, 0, 0.03), 60))):
            cl.aim(cam, pos, tgt, lens)
            pth = os.path.join(OUT, 'view_%d.png' % k)
            cl.render_to(pth)
            paths.append(pth)
        cl.contact_sheet(paths, os.path.join(OUT, 'sheet_views.jpg'), 2)
        sheets.append('sheet_views.jpg')
    for name, nf, fn, loop in CLIPS:
        if only is not None and name not in only:
            continue
        anim.use(name)
        paths = []
        frames = [int(round(nf * f)) for f in ((0.0, 0.25, 0.5, 0.75) if loop else (0.1, 0.4, 0.7, 1.0))]
        for k, f in enumerate(frames):
            bpy.context.scene.frame_set(f)
            if name == 'scuttle':
                cl.aim(cam, (0.20, -0.16, 0.03), (0, 0, 0.026), 70)
            else:
                cl.aim(cam, (0.10, -0.21, 0.03), (0, 0, 0.026), 70)
            pth = os.path.join(OUT, '%s_%d.png' % (name, k))
            cl.render_to(pth)
            paths.append(pth)
        cl.contact_sheet(paths, os.path.join(OUT, 'sheet_%s.jpg' % name), 2)
        sheets.append('sheet_%s.jpg' % name)
    log('sheets:', sheets)


def roundtrip():
    cl.reset_scene()
    bpy.ops.import_scene.gltf(filepath=GLB)
    arm = [o for o in bpy.context.scene.objects if o.type == 'ARMATURE'][0]
    log('roundtrip objects:', [(o.name, o.type) for o in bpy.context.scene.objects])
    log('roundtrip actions:', [(a.name, tuple(a.frame_range)) for a in bpy.data.actions])
    cl.setup_cycles((512, 512), 40)
    cl.setup_world(sun_elev=24, sun_az=215)
    cl.make_sand()
    cam = cl.make_camera(lens=70)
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
            cl.aim(cam, (0.10, -0.21, 0.03), (0, 0, 0.026), 70)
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
    mb, ob, eyes = build_mesh()
    arm = build_rig(eyes)
    cl.skin_to(ob, arm)
    imgs = paint(mb, ob)
    mat = cl.make_material('ghost_crab', *imgs)
    ob.data.materials.append(mat)
    anim = Animator(arm, FPS)
    for name, nf, fn, loop in CLIPS:
        anim.bake(name, nf, fn, loop)
    log('built in %.1fs' % (time.time() - t0))
    if not arg('--no-render'):
        only = arg('--clips')
        render_checks(anim, only.split(',') if isinstance(only, str) else None)
    # facts for the hand-over note
    anim.rest()
    bpy.context.view_layer.update()
    log('FACT eye top:', [round(v, 4) for v in eyes['L'][1]], 'claw tip L:', [round(v, 4) for v in CLAWS['L']['tip']],
        'fixed tip L:', [round(v, 4) for v in CLAWS['L']['fixed_tip']])
    log('FACT feet:', {k: [round(v, 4) for v in g['foot']] for k, g in LEGS.items()})
    if not arg('--no-export'):
        anim.to_nla()
        for o in list(bpy.context.scene.objects):
            if o not in (ob, arm):
                bpy.data.objects.remove(o)
        size = cl.export_glb(GLB, [arm, ob], quality=int(arg('--quality', 90)))
        log('exported', GLB, size, 'bytes')
        log('SUMMARY', cl.glb_summary(GLB))


main()
