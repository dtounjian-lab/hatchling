"""A small numpy rasterizer for alpha sprites: leaves, stems, berries, lattices. Units are meters."""
import numpy as np

from .noise import F, gnoise, hash01, sstep


def _c3(c):
    if isinstance(c, str):
        c = c.lstrip("#")
        return np.array([int(c[i:i + 2], 16) / 255.0 for i in (0, 2, 4)], dtype=F)
    return np.asarray(c, dtype=F)


class Canvas:
    def __init__(self, ctx, base="#808080", periodic=False):
        self.w, self.h = ctx.w, ctx.h
        self.size = ctx.region.size
        self.sx = self.w / self.size[0]
        self.sy = self.h / self.size[1]
        self.px = 1.0 / self.sx
        self.col = np.empty((self.h, self.w, 3), dtype=F)
        self.col[...] = _c3(base)
        self.a = np.zeros((self.h, self.w), dtype=F)
        self.hgt = np.zeros((self.h, self.w), dtype=F)
        self.periodic = periodic

    def patch(self, x0, y0, x1, y1):
        """Index arrays and coordinate grids (meters) for a bounding box."""
        ix0 = int(np.floor(x0 * self.sx)) - 1
        ix1 = int(np.ceil(x1 * self.sx)) + 1
        iy0 = int(np.floor(y0 * self.sy)) - 1
        iy1 = int(np.ceil(y1 * self.sy)) + 1
        if not self.periodic:
            ix0, ix1 = max(ix0, 0), min(ix1, self.w)
            iy0, iy1 = max(iy0, 0), min(iy1, self.h)
        if ix1 <= ix0 or iy1 <= iy0:
            return None
        ix = np.arange(ix0, ix1)
        iy = np.arange(iy0, iy1)
        X, Y = np.meshgrid((ix + 0.5) / self.sx, (iy + 0.5) / self.sy)
        return np.mod(iy, self.h)[:, None], np.mod(ix, self.w)[None, :], X.astype(F), Y.astype(F)

    def put(self, iy, ix, cov, color, height=None):
        """Composite `color` (3,) or (h,w,3) with coverage cov (h,w) over the canvas."""
        cov = np.clip(cov, 0, 1).astype(F)
        c = self.col[iy, ix]
        self.col[iy, ix] = c * (1 - cov[..., None]) + np.asarray(color, dtype=F) * cov[..., None]
        self.a[iy, ix] = np.maximum(self.a[iy, ix], cov)
        if height is not None:
            self.hgt[iy, ix] = np.where(cov > 0.5, height, self.hgt[iy, ix])

    def leaf(self, x, y, ang, length, width, base, tip=None, serr=0.22, nserr=7, bend=0.0, seed=0, rib=None, blunt=0.75,
             spots=0.0, thick=0.0006):
        """Lance shaped leaf from (x, y) pointing along ang. serr: depth of the teeth. bend: sideways bow (fraction of length)."""
        ca, sa = np.cos(ang), np.sin(ang)
        r = length * 1.05 + width
        p = self.patch(x - r, y - r, x + r, y + r)
        if p is None:
            return
        iy, ix, X, Y = p
        dx, dy = X - x, Y - y
        t = (dx * ca + dy * sa) / length
        d = (-dx * sa + dy * ca) - bend * length * np.sin(np.clip(t, 0, 1) * np.pi)
        tc = np.clip(t, 0, 1)
        prof = np.sin(tc ** blunt * np.pi) ** 0.75 * (1 - 0.25 * tc)
        teeth = 1.0 - serr * (np.mod(tc * nserr + 0.13 * seed, 1.0)) * sstep(0.05, 0.25, tc) if serr else 1.0
        hw = 0.5 * width * prof * teeth
        cov = np.clip((hw - np.abs(d)) * self.sx + 0.5, 0, 1) * (t > 0) * (t < 1)
        base = _c3(base)
        tip = base if tip is None else _c3(tip)
        col = base[None, None, :] * (1 - tc[..., None]) + tip[None, None, :] * tc[..., None]
        n = gnoise(X * 900 + seed, Y * 900, seed)
        col = col * (0.9 + 0.14 * n[..., None])
        edge = np.clip(np.abs(d) / np.maximum(hw, 1e-6), 0, 1)
        col = col * (1.0 - 0.18 * edge[..., None] ** 2)
        ribc = _c3(rib) if rib is not None else np.clip(base * 1.35 + 0.05, 0, 1)
        ribm = sstep(0.16, 0.05, edge) * sstep(0.95, 0.6, tc)
        col = col * (1 - ribm[..., None] * 0.6) + ribc * ribm[..., None] * 0.6
        if spots:
            sp = (hash01(np.floor(X * 2500), np.floor(Y * 2500), seed) > 1 - spots)
            col = col * (1 - 0.35 * sp[..., None])
        self.put(iy, ix, cov, col, thick * (1 - edge ** 2) + 0.0003 * ribm)

    def line(self, pts, width, color, height=0.0008, shade=0.25):
        """Round polyline (stems). pts (n,2) meters. width scalar or (n,)."""
        pts = np.asarray(pts, dtype=np.float64)
        wid = np.broadcast_to(np.asarray(width, dtype=np.float64), (len(pts),))
        color = _c3(color)
        for i in range(len(pts) - 1):
            ax, ay = pts[i]
            bx, by = pts[i + 1]
            wm = max(wid[i], wid[i + 1])
            p = self.patch(min(ax, bx) - wm, min(ay, by) - wm, max(ax, bx) + wm, max(ay, by) + wm)
            if p is None:
                continue
            iy, ix, X, Y = p
            dx, dy = bx - ax, by - ay
            L2 = dx * dx + dy * dy + 1e-20
            t = np.clip(((X - ax) * dx + (Y - ay) * dy) / L2, 0, 1)
            d = np.hypot(X - (ax + t * dx), Y - (ay + t * dy))
            hw = 0.5 * (wid[i] + (wid[i + 1] - wid[i]) * t)
            cov = np.clip((hw - d) * self.sx + 0.5, 0, 1)
            e = np.clip(d / np.maximum(hw, 1e-6), 0, 1)
            col = color[None, None, :] * (1 - shade * e[..., None] ** 2)
            self.put(iy, ix, cov, col, height * np.sqrt(np.maximum(1 - e * e, 0)))

    def blob(self, x, y, r, color, hi=None, squash=1.0, ang=0.0, height=None, soft=1.0):
        """Shaded round blob (berries, eyes, discs). squash: radius ratio across `ang`."""
        p = self.patch(x - r, y - r, x + r, y + r)
        if p is None:
            return
        iy, ix, X, Y = p
        ca, sa = np.cos(ang), np.sin(ang)
        dx, dy = X - x, Y - y
        u = (dx * ca + dy * sa) / r
        v = (-dx * sa + dy * ca) / (r * squash)
        d = np.hypot(u, v)
        cov = np.clip((1 - d) * r * self.sx * soft + 0.5, 0, 1)
        color = _c3(color)
        z = np.sqrt(np.maximum(1 - d * d, 0))
        lit = 0.62 + 0.38 * np.clip(0.35 * (-dx / r) + 0.45 * (dy / r) + 0.8 * z, 0, 1)
        col = color[None, None, :] * lit[..., None]
        if hi is not None:
            hl = sstep(0.4, 0.0, np.hypot(dx / r + 0.3, dy / r - 0.35))
            col = col * (1 - hl[..., None] * 0.7) + _c3(hi) * hl[..., None] * 0.7
        self.put(iy, ix, cov, col, (r * 0.6 if height is None else height) * z)

    def out(self, rough=0.5, **kw):
        d = {"color": self.col, "alpha": self.a, "height": self.hgt, "rough": rough}
        d.update(kw)
        return d
