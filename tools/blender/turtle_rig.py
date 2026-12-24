# Python port of computeRig / flipperPose from src/player/turtleModel.js, plus the species table.
import math

SPECIES = {
    'loggerhead': dict(
        colors=dict(shellA='#7c3d1c', shellB='#c47a3a', plastron='#f2d6a0', skinA='#6e3f20', skinB='#e8bc7a'),
        hatch=dict(shellA='#3a2a1f', shellB='#5b4433', plastron='#cdb89c', skinA='#3b2b20', skinB='#a8957c'),
        pattern=1, skinPattern=0, shell='loggerhead', head='normal', gaitSync=False,
        shape=dict(head=1.34, headW=1.14, flipper=0.95, shellW=1.02, shellL=1.0, shellH=1.0, snout=0.0)),
    'green': dict(
        colors=dict(shellA='#4f5b2a', shellB='#caa453', plastron='#efe3b6', skinA='#3b4526', skinB='#e0d59a'),
        hatch=dict(shellA='#1c1f1e', shellB='#30363a', plastron='#f0f1ec', skinA='#1e2221', skinB='#eceee8'),
        pattern=0, skinPattern=0, shell='green', head='normal', gaitSync=True,
        shape=dict(head=0.95, flipper=1.0, shellW=1.0, shellL=1.0, shellH=1.0, snout=0.0)),
    'leatherback': dict(
        colors=dict(shellA='#18202c', shellB='#c9d4de', plastron='#d9d6d0', skinA='#1c2433', skinB='#d3dbe4'),
        hatch=dict(shellA='#13161b', shellB='#e8ebef', plastron='#e6e7e9', skinA='#14171c', skinB='#e8ebef'),
        pattern=2, skinPattern=1, shell='leatherback', head='normal', gaitSync=True,
        shape=dict(head=1.05, flipper=1.4, shellW=0.94, shellL=1.12, shellH=1.05, snout=0.0)),
    'hawksbill': dict(
        colors=dict(shellA='#3b1d0c', shellB='#df922e', plastron='#f0d89e', skinA='#4a2d16', skinB='#ecc37c'),
        hatch=dict(shellA='#352214', shellB='#5e3f25', plastron='#d9c5a4', skinA='#352316', skinB='#ab9070'),
        pattern=3, skinPattern=0, shell='hawksbill', head='hooked', gaitSync=False,
        shape=dict(head=0.95, flipper=1.02, shellW=0.96, shellL=1.04, shellH=1.05, snout=0.45)),
    'kemps': dict(
        colors=dict(shellA='#646a5c', shellB='#a3a88f', plastron='#f1eee0', skinA='#676d5f', skinB='#cdd1bd'),
        hatch=dict(shellA='#272a2a', shellB='#3f4446', plastron='#dcddd8', skinA='#292c2c', skinB='#aeb1ad'),
        pattern=4, skinPattern=0, shell='kemps', head='normal', gaitSync=False,
        shape=dict(head=1.08, flipper=0.95, shellW=1.14, shellL=0.92, shellH=0.78, snout=0.0)),
}


def lerp(a, b, t):
    return a + (b - a) * t


def smoothstep(a, b, x):
    t = min(max((x - a) / (b - a), 0.0), 1.0)
    return t * t * (3 - 2 * t)


def compute_rig(m, shape):
    hs = lerp(1.32, 1.0, m) * shape['head']
    es = lerp(1.8, 1.0, m)
    fl = lerp(1.1, 1.0, m) * shape['flipper']
    sw, sl = shape['shellW'], shape['shellL']
    hw = shape.get('headW', 1)
    headR = 0.105 * hs
    eyeR = 0.03 * es * math.sqrt(shape['head'])
    return dict(
        headR=headR,
        shell=dict(p=[0, 0.04, 0], s=[0.4 * sw, lerp(0.25, 0.19, m) * shape.get('shellH', 1), 0.5 * sl]),
        head=dict(p=[0, 0.03 + 0.03 * (hs - 1), 0.5 * sl + headR * 1.05],
                  s=[headR * 0.95 * hw, headR * 0.88, headR * (1.1 + shape['snout'])]),
        neck=dict(p=[0, 0.02 + 0.02 * (hs - 1), 0.5 * sl - headR * 0.15]),
        eye=dict(p=[headR * 0.5 * hw, headR * 0.3, headR * 0.46], r=eyeR),
        ff=dict(p=[0.31 * sw, -0.005, 0.25 * sl], s=0.52 * fl),
        rf=dict(p=[0.21 * sw, -0.015, -0.37 * sl], s=0.2 * lerp(1.1, 1.0, m)),
        tail=dict(p=[0, -0.01, -0.44 * sl], s=[0.035, 0.028, 0.11 * lerp(0.7, 1.0, m)]),
    )


def flipper_pose(mode, phase, amp, glide=0.0, turn=0.0, sync=False):
    ph = phase * math.tau
    out = {}
    if mode == 'land':
        pr, pl = ph, (ph if sync else ph + math.pi)
        for k, p in (('R', pr), ('L', pl)):
            out['f' + k] = (0.25, -0.05 + 0.6 * math.sin(p) * amp, -0.14 + 0.3 * max(0, math.cos(p)) * amp)
            out['r' + k] = (0.0, 1.05 + 0.35 * math.sin(p + math.pi) * amp,
                            -0.12 + 0.12 * max(0, math.cos(p + math.pi)) * amp)
        return out
    s, c = math.sin(ph), math.cos(ph)
    stroke_elev = 0.85 * c * amp + 0.05
    stroke_sweep = 0.35 + 0.42 * (0.5 - 0.5 * c) * amp - 0.1 * amp
    stroke_twist = -0.55 * s * amp
    g = glide
    fe, fs, ft = lerp(stroke_elev, -0.06, g), lerp(stroke_sweep, 1.2, g), lerp(stroke_twist, 0.25, g)
    out['fR'] = (ft, fs - turn * 0.25, fe)
    out['fL'] = (ft, fs + turn * 0.25, fe)
    re = 0.08 * math.sin(ph + 1.2) * (1 - g * 0.6)
    out['rR'] = (0.0, 1.2 + turn * 0.45, re + turn * 0.2)
    out['rL'] = (0.0, 1.2 - turn * 0.45, re - turn * 0.2)
    return out


def species_colors(sp, m):
    """Linear-light blend of the hatchling palette into the adult one, as speciesColors() does (in THREE's
    working space, which is linear sRGB)."""
    from turtle_scene import hex_rgb
    k = smoothstep(0.08, 0.6, m)
    out = {}
    for key in ('shellA', 'shellB', 'plastron', 'skinA', 'skinB'):
        a = hex_rgb(sp['hatch'][key])
        b = hex_rgb(sp['colors'][key])
        out[key] = tuple(a[i] + (b[i] - a[i]) * k for i in range(3))
    return out
