"""Rounded closed forms (pebbles, sea glass, wads): a superellipsoid with lumps and soft planar cuts."""
import math

import numpy as np

from .core import Region, Prop, grid_part, settle
from .noise import F, fbm

TAU = 2 * math.pi


def _smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0.0, 1.0)
    return b * (1 - h) + a * h - k * h * (1 - h)


def make_blob(a, b, c, e1=1.0, e2=1.0, lump=0.0, lump_freq=1.5, seed=0, planes=(), plane_k=0.12, outline=None,
              bend=0.0, fine=0.0, fine_freq=6.0):
    dims = np.array([a, b, c], dtype=np.float64)

    def f(U, V):
        phi = TAU * np.asarray(U, dtype=np.float64)
        lam = (np.asarray(V, dtype=np.float64) - 0.5) * math.pi
        cl, sl = np.cos(lam), np.sin(lam)
        cp, sp = np.cos(phi), np.sin(phi)
        x = np.sign(cp) * np.abs(cp) ** e2 * np.abs(cl) ** e1
        y = np.sign(sp) * np.abs(sp) ** e2 * np.abs(cl) ** e1
        z = np.sign(sl) * np.abs(sl) ** e1
        d = np.stack([x, y, z], axis=-1)
        if outline is not None:
            o = outline(phi)
            d = d * np.stack([o, o, np.ones_like(o)], axis=-1)
        dn = d / np.maximum(np.linalg.norm(d, axis=-1, keepdims=True), 1e-9)
        r = np.ones(phi.shape)
        for n, cc in planes:
            n = np.asarray(n, dtype=np.float64)
            n = n / np.linalg.norm(n)
            q = d @ n
            rp = cc / np.maximum(q, 1e-3)
            r = _smin(r, np.minimum(rp, 3.0), plane_k)
        if lump:
            r = r * (1.0 + lump * fbm((dn * lump_freq + seed * 3.7).astype(F), 3, seed=seed).astype(np.float64))
        if fine:
            r = r * (1.0 + fine * fbm((dn * fine_freq + seed * 1.3).astype(F), 3, seed=seed + 7).astype(np.float64))
        p = d * r[..., None] * dims
        if bend:
            p = p + np.stack([np.zeros_like(r), np.zeros_like(r), bend * (p[..., 0] ** 2) / max(a, 1e-9)], axis=-1)
        return p + np.array([0.0, 0.0, c])

    return f


def blob_prop(atlas, name, f, paint, tex, nu, nv, group, pose=None, size_note="", notes="", search=0.8, sink=0.0,
              nstrength=1.0):
    reg = atlas.add(Region(name, tex[0], tex[1], paint, func=f, wrap_u=True, nstrength=nstrength))

    def build():
        us = np.linspace(0, 1, nu + 1)
        # denser rows toward the poles keeps the caps round
        t = np.linspace(-1, 1, nv)
        vs = 0.5 + 0.5 * np.sign(t) * np.abs(t) ** 0.85
        part = grid_part(reg, f, us, vs)
        part = settle(part, pose, search=search, steps=33, sink=sink)
        return Prop(name, part, group, size_note=size_note, notes=notes)

    return build
