"""Shared helpers for the Hatchling texture pipeline (tools/assets/pack_textures.py).

Packs CC0 PBR sources into the three shipped files per set:
  <name>_col.webp  base color, sRGB
  <name>_nor.webp  tangent normal, OpenGL convention (green up)
  <name>_arh.webp  R = ambient occlusion, G = roughness, B = height (normalized to 0..255)
"""
import os, subprocess, tempfile, json
import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None


def load_gray(path):
    """Load any image as float32 0..1, single channel (first channel if RGB)."""
    im = Image.open(path)
    if im.mode in ('I;16', 'I;16B', 'I;16L', 'I'):
        a = np.asarray(im).astype(np.float32) / 65535.0
    elif im.mode == 'F':
        a = np.asarray(im).astype(np.float32)
    else:
        a = np.asarray(im)
        if a.dtype == np.uint16:
            a = a.astype(np.float32) / 65535.0
        else:
            a = a.astype(np.float32) / 255.0
        if a.ndim == 3:
            a = a[..., 0]
    return a


def load_rgb(path):
    """Load as float32 0..1 RGB (keeps 16 bit precision when PIL exposes it)."""
    im = Image.open(path)
    a = np.asarray(im)
    if a.dtype == np.uint16:
        a = a.astype(np.float32) / 65535.0
    else:
        a = np.asarray(im.convert('RGB')).astype(np.float32) / 255.0
    if a.ndim == 2:
        a = np.stack([a] * 3, -1)
    return a[..., :3]


def resize(a, size):
    """Area/Lanczos resize of a float array (H,W) or (H,W,C) to size x size."""
    h, w = a.shape[:2]
    if h == size and w == size:
        return a
    if h % size == 0 and w % size == 0 and h // size == w // size:
        f = h // size
        if a.ndim == 2:
            return a.reshape(size, f, size, f).mean((1, 3))
        return a.reshape(size, f, size, f, a.shape[2]).mean((1, 3))
    chans = [a] if a.ndim == 2 else [a[..., i] for i in range(a.shape[2])]
    out = [np.asarray(Image.fromarray(c.astype(np.float32), 'F').resize((size, size), Image.LANCZOS)) for c in chans]
    return out[0] if a.ndim == 2 else np.stack(out, -1)


def normal_resize(rgb, size, debias=True):
    """Downsample a tangent normal map in vector space and renormalize.

    debias removes the mean X/Y tilt: a seamless height field has zero mean slope, so any
    constant offset in the source would light the whole surface as if it were tilted."""
    v = rgb * 2.0 - 1.0
    v = resize(v, size)
    if debias:
        v[..., 0] -= v[..., 0].mean()
        v[..., 1] -= v[..., 1].mean()
    n = np.linalg.norm(v, axis=-1, keepdims=True)
    v = v / np.maximum(n, 1e-6)
    return v * 0.5 + 0.5


def to_u8(a):
    return np.clip(a * 255.0 + 0.5, 0, 255).astype(np.uint8)


def cwebp(arr_u8, out, args):
    """Encode a uint8 array via cwebp with the given argument list."""
    with tempfile.NamedTemporaryFile(suffix='.png', delete=False) as t:
        tmp = t.name
    try:
        Image.fromarray(arr_u8).save(tmp, compress_level=1)
        subprocess.run(['cwebp', '-quiet'] + args + [tmp, '-o', out], check=True)
    finally:
        os.unlink(tmp)
    return os.path.getsize(out)


def decode(path):
    return np.asarray(Image.open(path).convert('RGB'))


def ang_err_deg(a_u8, b_u8):
    """Mean and 99th percentile angular error between two normal maps (degrees)."""
    a = a_u8.astype(np.float32) / 127.5 - 1.0
    b = b_u8.astype(np.float32) / 127.5 - 1.0
    a /= np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-6)
    b /= np.maximum(np.linalg.norm(b, axis=-1, keepdims=True), 1e-6)
    d = np.clip((a * b).sum(-1), -1, 1)
    e = np.degrees(np.arccos(d))
    return float(e.mean()), float(np.percentile(e, 99))
