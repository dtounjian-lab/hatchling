# Texture-space bake: the high-detail surface is either the game mesh displaced by an analytic height field
# (world units, turtle 1 unit long), or, where a part gives one, an analytic surface of its own (the scuted
# carapace, whose game mesh already carries part of the relief).
#
# The normal is written for the frame the game really uses. turtleModel.js drops the vertex tangents, so
# three.js builds the frame from screen derivatives: T and B are the gradients of u and v in the plane
# across the interpolated normal, both divided by the longer of the two (getTangentFrame in
# normalmap_pars_fragment). Green is kept in the usual OpenGL sense (+Y is toward the top of the image, the
# way Blender's v runs); the game's v runs the other way, so its materials use normalScale.y = -1.
import os

import numpy as np

from turtle_util import blur, normalize, rasterize, write_png


def texel_context(md, res, margin):
    tri, bary, dist = rasterize(md.uv, res, margin)
    cov = tri >= 0
    t = tri[cov]
    b = bary[cov].astype(np.float64)
    cp = md.corner_pos()[t]
    P = (b[:, :, None] * cp).sum(1)
    N = normalize((b[:, :, None] * md.nrm[t]).sum(1))
    T = (b[:, :, None] * md.tan[t]).sum(1)
    attrs = {k: (b[:, :, None] * v[t]).sum(1) for k, v in md.attrs.items()}
    uv = (b[:, :, None] * md.uv[t]).sum(1)
    return dict(tri=tri, cov=cov, exact=(dist <= 0) & cov, t=t, P=P, N=N, T=T, sign=md.sign[t][:, 0],
                region=md.region[t], attrs=attrs, uv=uv, res=res)


def _diff(img, ok, axis):
    """Derivative of an image along an axis using only texels flagged ok (central where both sides exist)."""
    fwd = np.roll(img, -1, axis) - img
    bwd = img - np.roll(img, 1, axis)
    cf = np.roll(ok, -1, axis) & ok
    cb = np.roll(ok, 1, axis) & ok
    # the image does not wrap around
    idx = [slice(None)] * ok.ndim
    idx[axis] = -1
    cf[tuple(idx)] = False
    idx[axis] = 0
    cb[tuple(idx)] = False
    w = cf.astype(np.float64) + cb.astype(np.float64)
    if img.ndim == 3:
        cf, cb, w = cf[..., None], cb[..., None], w[..., None]
    return (fwd * cf + bwd * cb) / np.maximum(w, 1.0)


def bake(md, scale, res, pattern, out_dir, margin=None, cav_strength=1.0):
    """Returns dict with images (row 0 = v 0): nor (res,res,3) uint8, R, G, A, cav (float), cov.
    pattern(ctx) returns h, R, G, A per covered texel and optionally Phi (n,3): the high-detail surface point
    in scaled space for texels that have an analytic surface (rows of NaN elsewhere)."""
    S = np.asarray(scale, dtype=np.float64)
    margin = margin if margin is not None else max(4, res // 128)
    ctx = texel_context(md, res, margin)
    ctx['S'] = S
    out = pattern(ctx)
    cov = ctx['cov']
    t = ctx['t']
    H = np.zeros((res, res))
    H[cov] = out['h']
    hu = _diff(H, cov, 1)[cov]
    hv = _diff(H, cov, 0)[cov]
    cps = md.corner_pos() * S
    uvpx = md.uv * res
    e1 = cps[:, 1] - cps[:, 0]
    e2 = cps[:, 2] - cps[:, 0]
    d1 = uvpx[:, 1] - uvpx[:, 0]
    d2 = uvpx[:, 2] - uvpx[:, 0]
    det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
    det = np.where(np.abs(det) < 1e-12, 1e-12, det)
    Pu = (e1 * d2[:, 1:2] - e2 * d1[:, 1:2]) / det[:, None]
    Pv = (-e1 * d2[:, 0:1] + e2 * d1[:, 0:1]) / det[:, None]
    nf = normalize(np.cross(Pu, Pv))
    ca = np.cross(Pv, nf)
    cb = np.cross(nf, Pu)
    da = (Pu * ca).sum(-1, keepdims=True)
    db = (Pv * cb).sum(-1, keepdims=True)
    a = ca / np.where(np.abs(da) < 1e-18, 1e-18, da)
    bb = cb / np.where(np.abs(db) < 1e-18, 1e-18, db)
    grad = hu[:, None] * a[t] + hv[:, None] * bb[t]
    Ns = normalize(ctx['N'] / S)
    grad = grad - Ns * (grad * Ns).sum(-1, keepdims=True)
    n2 = normalize(Ns - grad)
    if out.get('Phi') is not None:
        # an analytic surface: its normal comes from the surface itself, not from the game mesh
        ph = np.full((res, res, 3), np.nan)
        ph[cov] = out['Phi']
        ok = np.isfinite(ph[..., 0])
        ph[~ok] = 0.0
        du = _diff(ph, ok, 1)
        dv = _diff(ph, ok, 0)
        na = np.cross(du, dv)[cov]
        ln = np.sqrt((na * na).sum(-1))
        good = ok[cov] & (ln > 1e-14)
        na = na / np.maximum(ln, 1e-14)[:, None]
        na = na * np.sign((na * Ns).sum(-1))[:, None]
        n2 = np.where(good[:, None], na, n2)
    # the game's frame (see the header): T, B across the interpolated normal, co-scaled
    Put, Pvt = Pu[t], Pv[t]
    sg = np.sign((Ns * np.cross(Put, Pvt)).sum(-1))
    sg = np.where(sg == 0, 1.0, sg)[:, None]
    Tg = sg * np.cross(Pvt, Ns)
    Bg = sg * np.cross(Ns, Put)
    k = 1.0 / np.sqrt(np.maximum(np.maximum((Tg * Tg).sum(-1), (Bg * Bg).sum(-1)), 1e-30))[:, None]
    Tg, Bg = Tg * k, Bg * k
    bxn = np.cross(Bg, Ns)
    nxt = np.cross(Ns, Tg)
    txb = np.cross(Tg, Bg)
    det3 = (Tg * bxn).sum(-1)
    det3 = np.where(np.abs(det3) < 1e-9, 1e-9, det3)
    c = np.stack([(n2 * bxn).sum(-1) / det3, (n2 * nxt).sum(-1) / det3, (n2 * txb).sum(-1) / det3], -1)
    c = normalize(c)
    c[:, 2] = np.maximum(c[:, 2], 0.05)
    c = normalize(c)
    nor = np.zeros((res, res, 3))
    nor[...] = (0.5, 0.5, 1.0)
    nor[cov] = c * 0.5 + 0.5
    nor8 = np.clip(np.floor(nor * 255.0 + 0.5), 0, 255).astype(np.uint8)
    # cavity occlusion from the height field (two scales)
    k = res / 2048.0
    c1 = np.maximum(blur(H, 5 * k, cov) - H, 0)
    c2 = np.maximum(blur(H, 16 * k, cov) - H, 0)
    cav = np.clip(1.0 - cav_strength * (c1 / 0.0030 * 0.55 + c2 / 0.0045 * 0.35), 0.25, 1.0)
    cav[~cov] = 1.0

    def img(v, fill):
        o = np.full((res, res), fill, np.float64)
        o[cov] = v
        return o
    res_d = dict(nor=nor8, R=img(out['R'], 0.0), G=img(out['G'], 0.5), A=img(out['A'], 0.0), cav=cav, cov=cov,
                 exact=ctx['exact'], H=H)
    if out_dir:
        os.makedirs(out_dir, exist_ok=True)
        write_png(os.path.join(out_dir, md.name + '_nor.png'), nor8[::-1])
    return res_d


def compose_mask(b, ao=None):
    """RGBA mask image (row 0 = v 0). B = cavity * baked occlusion."""
    B = b['cav'] if ao is None else b['cav'] * ao
    B = np.where(b['cov'], B, 1.0)
    m = np.stack([b['R'], b['G'], B, b['A']], -1)
    return np.clip(np.floor(m * 255.0 + 0.5), 0, 255).astype(np.uint8)
