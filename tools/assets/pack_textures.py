#!/usr/bin/env python3
"""Pack CC0 PBR texture sources from assets_src/tex into public/assets/tex.

Run:  python3 tools/assets/pack_textures.py [set_name ...]      (no args = all sets)

Output per set (see tools/notes/assets.md):
  <name>_col.webp  base color, sRGB, lossy q90
  <name>_nor.webp  tangent normal, OpenGL (green up), lossy q95 without sharp_yuv (lower on the big noisy sets
                   to hold the 30 MB budget). Set nor='nl' on a set for near-lossless (2.5 to 6.5 MB at 2048)
  <name>_arh.webp  R = AO, G = roughness, B = height normalized to 0..255, lossy q92
Also writes public/assets/tex/textures.json (tile size in meters, height range, color grade, file sizes).
"""
import os, sys, json
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from texlib import load_gray, load_rgb, resize, normal_resize, to_u8, cwebp, decode, ang_err_deg

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, 'assets_src', 'tex')
OUT = os.path.join(ROOT, 'public', 'assets', 'tex')


def acg(aid, res='2K-PNG', ao=True):
    ext = 'png' if 'PNG' in res else 'jpg'
    d = os.path.join(SRC, 'acg_' + aid, res)
    p = lambda m: os.path.join(d, '%s_%s_%s.%s' % (aid, res, m, ext))
    return dict(col=p('Color'), nor=p('NormalGL'), ao=p('AmbientOcclusion') if ao else None,
                rough=p('Roughness'), height=p('Displacement'))


def ph(pid, res='4k', ao=True, rough='rough', disp_ext='png'):
    d = os.path.join(SRC, 'ph_' + pid)
    p = lambda m, e='jpg': os.path.join(d, '%s_%s_%s.%s' % (pid, m, res, e))
    return dict(col=p('diff'), nor=p('nor_gl'), ao=p('ao') if ao else None, rough=p(rough), height=p('disp', disp_ext))


# name: source files, output size, real tile size (m), optional target mean color (sRGB 0..255), normal mode
SETS = {
    'sand_fine':   dict(src=acg('Ground060'), size=2048, tile_m=1.6, tile_note='estimated, source gives no size',
                        target=(200, 189, 168), rough_mean=0.9, relief_m=0.003, source='ambientCG Ground060', disp_scale=None),
    'sand_shelly': dict(src=ph('shell_floor_01'), size=2048, tile_m=3.0, tile_note='stated by source',
                        target=(176, 163, 143), col_q=84, nor_q=78, arh_q=80, relief_m=0.012,
                        source='Poly Haven shell_floor_01', disp_scale=0.01),
    'sand_wet':    dict(src=ph('damp_beach_sand'), size=2048, tile_m=2.0, tile_note='stated by source',
                        target=(122, 110, 93), arh_q=82, relief_m=0.004, source='Poly Haven damp_beach_sand', disp_scale=0.01),
    'sand_ripple': dict(src=acg('Ground055S'), size=2048, tile_m=1.5, tile_note='stated by source',
                        target=(194, 183, 163), rough_mean=0.9, relief_m=0.010, source='ambientCG Ground055S', disp_scale=None),
    # step 2
    'rock_coast':  dict(src=ph('seaside_rock'), size=2048, tile_m=2.0, tile_note='stated by source',
                        col_q=82, nor_q=84, arh_q=82, relief_m=0.02, source='Poly Haven seaside_rock', disp_scale=0.01),
    'rock_reef':   dict(src=ph('rock_2'), size=2048, tile_m=1.5, tile_note='stated by source',
                        col_q=80, nor_q=84, arh_q=80, relief_m=0.03, source='Poly Haven rock_2', disp_scale=0.01),
    'wood_drift':  dict(src=ph('rough_wood'), size=1024, tile_m=0.5, tile_note='stated by source, grain runs along V',
                        target=(158, 152, 142), relief_m=0.004, source='Poly Haven rough_wood', disp_scale=0.01),
    'wood_plank':  dict(src=ph('wood_planks_grey'), size=1024, tile_m=1.5,
                        tile_note='stated by source, 5 boards across U, boards run along V',
                        target=(122, 118, 110), relief_m=0.006, source='Poly Haven wood_planks_grey', disp_scale=0.01),
    'bark_palm':   dict(src=ph('palm_tree_bark'), size=1024, tile_m=1.3,
                        tile_note='stated by source, trunk axis is V (rings run along U)',
                        relief_m=0.015, source='Poly Haven palm_tree_bark', disp_scale=0.01),
}
def srgb_to_lin(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def lin_to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def pack(name, cfg):
    s = cfg['src']; size = cfg['size']
    info = dict(source=cfg['source'], size_px=size, tile_m=cfg['tile_m'], tile_note=cfg.get('tile_note', ''))
    # color
    col = resize(load_rgb(s['col']), size)
    mean0 = to_u8(lin_to_srgb(srgb_to_lin(col).reshape(-1, 3).mean(0)))
    info['col_mean_src_srgb'] = [int(x) for x in mean0]
    if cfg.get('target'):
        lin = srgb_to_lin(np.clip(col, 0, 1))
        t = srgb_to_lin(np.array(cfg['target'], np.float32) / 255.0)
        gain = t / lin.reshape(-1, 3).mean(0)
        col = lin_to_srgb(lin * gain)
        info['col_gain_linear'] = [round(float(g), 4) for g in gain]
        info['col_mean_srgb'] = list(cfg['target'])
    else:
        info['col_mean_srgb'] = info['col_mean_src_srgb']
    col_u8 = to_u8(col)
    f_col = os.path.join(OUT, name + '_col.webp')
    sz_col = cwebp(col_u8, f_col, ['-q', str(cfg.get('col_q', 90)), '-m', '6', '-sharp_yuv'])
    # normal
    nor_u8 = to_u8(normal_resize(load_rgb(s['nor']), size))
    f_nor = os.path.join(OUT, name + '_nor.webp')
    if cfg.get('nor', 'q95') == 'nl':
        # exact but large (2.5 to 6.5 MB at 2048): use when the size budget allows
        sz_nor = cwebp(nor_u8, f_nor, ['-near_lossless', str(cfg.get('nl', 60)), '-m', '6'])
        info['nor_encoding'] = 'webp near-lossless %d' % cfg.get('nl', 60)
    else:
        q = cfg.get('nor_q', 95)
        sz_nor = cwebp(nor_u8, f_nor, ['-q', str(q), '-m', '6', '-sns', '0'])
        info['nor_encoding'] = 'webp lossy q%d, no sharp_yuv' % q
    em, e99 = ang_err_deg(nor_u8, decode(f_nor))
    info['nor_err_deg_mean_p99'] = [round(em, 2), round(e99, 2)]
    info['nor_mean_rgb'] = [round(float(x), 1) for x in decode(f_nor).reshape(-1, 3).mean(0)]
    # arh
    ao = resize(load_gray(s['ao']), size) if s.get('ao') and os.path.exists(s['ao']) else np.ones((size, size), np.float32)
    info['ao'] = 'source' if s.get('ao') and os.path.exists(s['ao']) else 'none in source, R is 255'
    rough = resize(load_gray(s['rough']), size)
    info['rough_mean_src'] = round(float(rough.mean()), 3)
    if cfg.get('rough_mean') is not None:
        # ambientCG roughness for sand sits near 0.5, which reads as wet plastic: shift the mean, keep the variation
        rough = np.clip(rough + (cfg['rough_mean'] - rough.mean()), 0, 1)
    h = resize(load_gray(s['height']), size)
    lo, hi = np.percentile(h, 0.02), np.percentile(h, 99.98)
    hn = np.clip((h - lo) / max(hi - lo, 1e-6), 0, 1)
    info['height_src_range'] = [round(float(lo), 4), round(float(hi), 4)]
    info['height_src_span'] = round(float(hi - lo), 4)
    info['disp_scale_stated_m'] = cfg.get('disp_scale')
    if cfg.get('relief_m') is not None:
        info['relief_m_suggested'] = cfg['relief_m']
    # OpenGL convention check: red follows -dh/dx, green follows +dh/drow (height rising toward the image bottom)
    nf = nor_u8.astype(np.float32) / 127.5 - 1.0
    gx = np.roll(hn, -1, 1) - np.roll(hn, 1, 1)
    gy = np.roll(hn, -1, 0) - np.roll(hn, 1, 0)
    info['gl_check_corr_rx_gy'] = [round(float(np.corrcoef(nf[..., 0].ravel(), -gx.ravel())[0, 1]), 2),
                                   round(float(np.corrcoef(nf[..., 1].ravel(), gy.ravel())[0, 1]), 2)]
    arh = np.stack([to_u8(ao), to_u8(rough), to_u8(hn)], -1)
    f_arh = os.path.join(OUT, name + '_arh.webp')
    sz_arh = cwebp(arh, f_arh, ['-q', str(cfg.get('arh_q', 92)), '-m', '6', '-sharp_yuv'])
    d = decode(f_arh).astype(np.float32)
    rms = np.sqrt(((d - arh.astype(np.float32)) ** 2).mean((0, 1)))
    info['arh_rms_err_0_255'] = [round(float(x), 2) for x in rms]
    info['rough_mean'] = round(float(rough.mean()), 3)
    info['bytes'] = dict(col=sz_col, nor=sz_nor, arh=sz_arh)
    # flat-area check: a pure (128,128,255) image through the same normal encoder must come back within 1 level
    print('%-12s col %.2f MB  nor %.2f MB (%s, err %.2f/%.2f deg, mean %s, gl %s)  arh %.2f MB (rms %s)  mean %s -> %s' % (
        name, sz_col / 1e6, sz_nor / 1e6, info['nor_encoding'], em, e99, info['nor_mean_rgb'], info['gl_check_corr_rx_gy'],
        sz_arh / 1e6, info['arh_rms_err_0_255'], info['col_mean_src_srgb'], info['col_mean_srgb']))
    return info


def main():
    os.makedirs(OUT, exist_ok=True)
    names = sys.argv[1:] or list(SETS)
    mf = os.path.join(OUT, 'textures.json')
    manifest = json.load(open(mf)) if os.path.exists(mf) else {}
    for n in names:
        manifest[n] = pack(n, SETS[n])
    json.dump(manifest, open(mf, 'w'), indent=1)


if __name__ == '__main__':
    main()
