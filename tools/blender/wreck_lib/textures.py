"""Procedural tiling textures for the wreck (numpy, runs inside Blender's Python or plain Python).
Nothing here is third-party material: every map is generated from seeded noise.

  rust_{col,nor,orm}.png   2048: riveted, pitted, concreted steel plate. One tile covers 4 x 4 units,
                           three strakes high, so the seams line up with nothing in particular on purpose.
  wood_{col,nor,orm}.png   1024: waterlogged planks for the cargo.
"""
import os

import numpy as np


def periodic_noise(n, beta, seed, aniso=(1.0, 1.0)):
    """Tileable 1/f^beta noise in -1..1 (roughly), by shaping white noise in the Fourier domain."""
    rng = np.random.default_rng(seed)
    w = rng.standard_normal((n, n))
    fy = np.fft.fftfreq(n)[:, None] * aniso[1]
    fx = np.fft.fftfreq(n)[None, :] * aniso[0]
    f = np.sqrt(fx * fx + fy * fy)
    f[0, 0] = 1.0
    spec = np.fft.fft2(w) / f ** beta
    spec[0, 0] = 0.0
    out = np.real(np.fft.ifft2(spec))
    out /= (np.abs(out).max() + 1e-9)
    return out


def blur(a, r):
    """Periodic box blur applied three times (close to a gaussian)."""
    if r < 1:
        return a
    out = a
    for _ in range(3):
        c = np.cumsum(np.concatenate([out[-r:], out, out[:r + 1]], axis=0), axis=0)
        out = (c[2 * r + 1:] - c[:-2 * r - 1]) / (2 * r + 1)
        c = np.cumsum(np.concatenate([out[:, -r:], out, out[:, :r + 1]], axis=1), axis=1)
        out = (c[:, 2 * r + 1:] - c[:, :-2 * r - 1]) / (2 * r + 1)
    return out


def normal_from_height(h, strength):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * strength
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * strength
    nz = np.ones_like(h)
    ln = np.sqrt(dx * dx + dy * dy + nz * nz)
    # OpenGL convention: +Y up in the image, rows grow downward so dy flips
    return np.stack([(-dx / ln) * 0.5 + 0.5, (dy / ln) * 0.5 + 0.5, (nz / ln) * 0.5 + 0.5], axis=-1)


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)


def lerp(a, b, t):
    return a + (b - a) * t[..., None]


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def make_rust(n=2048, seed=7):
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    low = periodic_noise(n, 2.0, seed)
    mid = periodic_noise(n, 1.35, seed + 1)
    hi = periodic_noise(n, 0.9, seed + 2)
    grit = periodic_noise(n, 0.3, seed + 3)
    streak = periodic_noise(n, 1.3, seed + 4, aniso=(0.5, 7.0))     # stretched vertically: runs and drips
    crust = periodic_noise(n, 1.6, seed + 5)
    cell = np.abs(periodic_noise(n, 1.2, seed + 6))
    flake = np.abs(periodic_noise(n, 1.25, seed + 8))               # ridged: edges of flaking scale

    # ---- plate seams: three strakes, butts staggered
    strakes = 3
    sh = n // strakes
    height = np.zeros((n, n), np.float32)
    seam = np.zeros((n, n), np.float32)
    rivet = np.zeros((n, n), np.float32)
    butts = [0.13, 0.57, 0.86]
    pitch = n // 32
    rr = max(3, n // 290)
    for k in range(strakes):
        y0 = k * sh
        # lap: the upper edge of each strake stands proud
        d = (yy - y0) % n
        d = np.minimum(d, n - d)
        seam = np.maximum(seam, np.exp(-(d / (n / 700.0)) ** 2))
        band = ((yy - y0) % n) < sh
        height += np.where(band, (k % 2) * 0.10, 0.0)
        bx = butts[k] * n
        dxb = np.abs(xx - bx)
        dxb = np.minimum(dxb, n - dxb)
        seam = np.maximum(seam, np.where(band, np.exp(-(dxb / (n / 700.0)) ** 2), 0.0))
        # rivet rows either side of each seam
        for off in (-rr * 4.0, rr * 4.0, rr * 9.5):
            cy = (y0 + off) % n
            py = np.abs(yy - cy)
            py = np.minimum(py, n - py)
            px = ((xx + (pitch / 2 if off > 0 else 0)) % pitch) - pitch / 2
            rivet = np.maximum(rivet, np.clip(1.0 - (px * px + py * py) / (rr * rr), 0, 1))
        for off in (-rr * 4.0, rr * 4.0):
            cx = (bx + off) % n
            px = np.abs(xx - cx)
            px = np.minimum(px, n - px)
            py = ((yy - y0) % pitch) - pitch / 2
            rivet = np.maximum(rivet, np.where(band, np.clip(1.0 - (px * px + py * py) / (rr * rr), 0, 1), 0.0))
    rivet = np.sqrt(rivet)

    # ---- corrosion
    pits = smooth(0.38, 0.75, hi * 0.6 + grit * 0.55)
    scale = smooth(0.0, 0.35, mid * 0.9 + low * 0.35) * smooth(0.03, 0.22, flake)   # flaking, layered rust
    concretion = smooth(0.12, 0.5, crust * 0.9 + low * 0.35) * (0.55 + 0.45 * smooth(0.1, 0.5, cell))
    height += 0.22 * rivet - 0.10 * seam - 0.30 * pits + 0.16 * scale * (0.5 + 0.5 * hi) + 0.30 * concretion * (0.6 + 0.4 * cell)
    height += 0.05 * grit
    # ---- pinholes: clusters where the plate has rusted right through (alpha, for alphaMode MASK)
    patch = smooth(0.18, 0.5, periodic_noise(n, 2.1, seed + 11))
    eat = (hi * 0.5 + mid * 0.45 + periodic_noise(n, 0.7, seed + 12) * 0.35)
    hole = smooth(0.20, 0.25, eat * (0.35 + 0.65 * patch)) * smooth(0.02, 0.3, patch)
    hole *= 1.0 - np.clip(seam * 1.5 + rivet * 2.0, 0, 1)            # seams and rivet lines outlast the plate
    halo = np.clip(blur(hole, max(2, n // 340)) * 2.2, 0, 1)
    height -= 0.35 * halo
    height = blur(height, 1)

    # ---- colour (linear)
    umber = np.array([0.030, 0.017, 0.012], np.float32)
    brown = np.array([0.105, 0.045, 0.022], np.float32)
    orange = np.array([0.33, 0.115, 0.03], np.float32)
    ochre = np.array([0.42, 0.24, 0.08], np.float32)
    pale = np.array([0.36, 0.33, 0.22], np.float32)
    green = np.array([0.075, 0.11, 0.06], np.float32)
    t = smooth(-0.15, 0.75, low * 0.55 + mid * 0.6 + hi * 0.25)
    col = lerp(np.broadcast_to(brown * 0.8, (n, n, 3)), np.broadcast_to(orange * 0.8, (n, n, 3)), t)
    col = lerp(col, np.broadcast_to(umber, (n, n, 3)), smooth(0.1, 0.6, -mid * 0.8 - hi * 0.4 + low * 0.2) * 0.8)
    col = lerp(col, np.broadcast_to(ochre, (n, n, 3)), scale * (0.45 + 0.4 * hi) * 0.6)
    col = lerp(col, np.broadcast_to(umber, (n, n, 3)), np.clip(pits * 0.9 + seam * 0.65 + (1 - smooth(0.0, 0.06, flake)) * 0.5, 0, 1))
    drip = smooth(0.15, 0.6, streak) * 0.45
    col = lerp(col, np.broadcast_to(orange * 1.1, (n, n, 3)), drip * (1 - pits))
    col = lerp(col, np.broadcast_to(umber * 1.3, (n, n, 3)), smooth(0.2, 0.7, -streak) * 0.35)
    col = lerp(col, np.broadcast_to(green, (n, n, 3)), smooth(0.0, 0.8, -low * 0.8 + mid * 0.4) * 0.4)
    col = lerp(col, np.broadcast_to(pale, (n, n, 3)), concretion * 0.75)
    col *= (0.74 + 0.5 * (0.5 + 0.5 * grit) * (0.5 + 0.5 * hi))[..., None]
    col = lerp(col, col * 1.3, rivet * 0.5)
    col = lerp(col, np.broadcast_to(umber * 0.8, (n, n, 3)), halo * 0.85)
    # strake edges read from a distance: a dark line with a rusty run below it
    far_seam = np.clip(blur(seam, max(2, n // 400)) * 2.5, 0, 1)
    col = lerp(col, np.broadcast_to(umber, (n, n, 3)), far_seam * 0.55)
    # cavity shading baked lightly into colour so it survives without the ORM map
    cav = np.clip(1.0 - 3.0 * (blur(height, n // 256) - height), 0.55, 1.15)
    col *= cav[..., None]

    ao = np.clip(1.0 - 2.2 * (blur(height, n // 128) - height), 0.35, 1.0)
    rough = np.clip(0.80 + 0.14 * pits + 0.08 * concretion - 0.10 * rivet + 0.06 * grit, 0.5, 1.0)
    metal = np.zeros_like(rough)
    nor = normal_from_height(height, n / 2048.0 * 9.0)
    alpha = 1.0 - hole
    print('[tex] rust pinhole coverage %.2f%%' % (100.0 * float((alpha < 0.5).mean())))
    rgba = np.concatenate([srgb(col), alpha[..., None]], axis=-1)
    return rgba, nor, np.stack([ao, rough, metal], axis=-1)


def make_wood(n=1024, seed=21):
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    grain = periodic_noise(n, 1.2, seed, aniso=(0.3, 9.0))
    grain2 = periodic_noise(n, 0.8, seed + 1, aniso=(0.5, 16.0))
    low = periodic_noise(n, 2.2, seed + 2)
    grit = periodic_noise(n, 0.5, seed + 3)
    planks = 4
    pw = n // planks
    px = (xx % pw)
    edge = np.minimum(px, pw - px)
    seam = np.exp(-(edge / (n / 400.0)) ** 2)
    tone = np.zeros((n, n), np.float32)
    rng = np.random.default_rng(seed)
    for k in range(planks):
        tone += np.where((xx // pw) == k, rng.uniform(-0.25, 0.25), 0.0)
    worm = smooth(0.55, 0.8, grit * 0.7 + periodic_noise(n, 1.0, seed + 5) * 0.5)
    height = 0.35 * grain + 0.2 * grain2 - 0.6 * seam - 0.4 * worm
    dark = np.array([0.035, 0.026, 0.018], np.float32)
    mid = np.array([0.11, 0.08, 0.05], np.float32)
    grey = np.array([0.17, 0.15, 0.11], np.float32)
    green = np.array([0.06, 0.085, 0.05], np.float32)
    t = smooth(-0.7, 0.7, grain * 0.7 + grain2 * 0.3 + tone)
    col = lerp(np.broadcast_to(dark, (n, n, 3)), np.broadcast_to(mid, (n, n, 3)), t)
    col = lerp(col, np.broadcast_to(grey, (n, n, 3)), smooth(0.0, 0.9, low) * 0.5)
    col = lerp(col, np.broadcast_to(green, (n, n, 3)), smooth(0.1, 0.8, -low) * 0.4)
    col = lerp(col, np.broadcast_to(dark * 0.5, (n, n, 3)), np.clip(seam + worm, 0, 1) * 0.85)
    ao = np.clip(1.0 - 1.2 * (blur(height, 6) - height), 0.4, 1.0)
    rough = np.clip(0.86 + 0.08 * grit, 0.6, 1.0)
    nor = normal_from_height(blur(height, 1), n / 1024.0 * 5.0)
    return srgb(col), nor, np.stack([ao, rough, np.zeros_like(rough)], axis=-1)


def save_png(path, arr):
    """arr: float 0..1, HxWx3. Uses Pillow when present, Blender otherwise."""
    a8 = (np.clip(arr, 0, 1) * 255.0 + 0.5).astype(np.uint8)
    try:
        from PIL import Image
        Image.fromarray(a8).save(path)
        return
    except ImportError:
        pass
    import bpy
    h, w = a8.shape[:2]
    ch = a8.shape[2]
    img = bpy.data.images.new('tmp_' + os.path.basename(path), w, h, alpha=(ch == 4))
    rgba = np.ones((h, w, 4), np.float32)
    rgba[..., :ch] = a8[::-1].astype(np.float32) / 255.0
    if ch == 4:
        img.alpha_mode = 'STRAIGHT'
    img.colorspace_settings.name = 'Non-Color'     # write the numbers exactly as given
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = path
    img.file_format = 'PNG'
    img.save()
    bpy.data.images.remove(img)


def ensure(dirpath, force=False, log=print):
    os.makedirs(dirpath, exist_ok=True)
    names = ['rust_col', 'rust_nor', 'rust_orm', 'wood_col', 'wood_nor', 'wood_orm']
    paths = {k: os.path.join(dirpath, k + '.png') for k in names}
    if not force and all(os.path.exists(p) for p in paths.values()):
        return paths
    col, nor, orm = make_rust()
    save_png(paths['rust_col'], col)
    save_png(paths['rust_nor'], nor)
    save_png(paths['rust_orm'], orm)
    col, nor, orm = make_wood()
    save_png(paths['wood_col'], col)
    save_png(paths['wood_nor'], nor)
    save_png(paths['wood_orm'], orm)
    log('[tex] wrote', dirpath)
    return paths


if __name__ == '__main__':
    import sys
    ensure(sys.argv[1] if len(sys.argv) > 1 else 'assets_src/wreck/tex', force=True)
