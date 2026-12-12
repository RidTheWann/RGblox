"""Render PlayDistrict's own icon set (tools/icons/pd_designs.py) in the style of the reference
"Free Icon Pack": one thick navy outline around the whole icon (no inner lines), faceted cel bevels
lit from the top left with warm hue-shifted shades, a lighter diagonal sheen stripe, a slab of
thickness under each part (camera slightly above), bold white glints, a slight lean per icon
(pd_designs.TILT) and 3/4 boxes. Each icon is auto-fitted to fill its cell, rendered at 480 px
and reduced to 128 px.

Usage:  python -I tools/icons/build_pd_icons.py
Writes (to PD_ICON_OUT, default tools/icon-pack/out) sheet-1.png, sheet-2.png and pd.json:
  {"cell", "images", "icons": {name: [sheet index from 0, x, y]}}, plus preview.png.
"""

import colorsys
import io
import json
import os
import sys

import numpy as np
import resvg_py
from PIL import Image, ImageFilter
from scipy.ndimage import distance_transform_edt, gaussian_filter

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import pd_designs  # noqa: E402

# PD_ICON_OUT writes the sheets elsewhere (RGblox: tools/icon-pack/README.md).
OUT = os.environ.get("PD_ICON_OUT", os.path.join(HERE, "out"))
BIG, CELL, COLS = 480, 128, 8
VIEW = (-4, -4, 108, 108)  # icon grid is 0..100, padded for outline and shadow
U = BIG / VIEW[2]  # px per grid unit
INK = np.array([27, 16, 52], float) / 255
OUTLINE = 6.0 * U
SPARKLE_AT = ((91, 9, 9), (10, 88, 6))


def mask_of(shapes, view=VIEW):
    svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="%g %g %g %g"><g fill="#fff">%s</g></svg>' % (
        *view, "".join(shapes))
    png = bytes(resvg_py.svg_to_bytes(svg_string=svg, width=BIG, height=BIG))
    return np.asarray(Image.open(io.BytesIO(png)).convert("RGBA"), float)[..., 3] / 255


def grow(mask, px):
    """Rounded dilation by px, anti-aliased."""
    if px <= 0:
        return mask
    dist = distance_transform_edt(mask < 0.5)
    return np.clip(np.maximum(mask, px + 0.5 - dist), 0, 1)


def shift(mask, dx, dy):
    out = np.zeros_like(mask)
    h, w = mask.shape
    xs, xd = (slice(0, w - dx), slice(dx, w)) if dx >= 0 else (slice(-dx, w), slice(0, w + dx))
    ys, yd = (slice(0, h - dy), slice(dy, h)) if dy >= 0 else (slice(-dy, h), slice(0, h + dy))
    out[yd, xd] = mask[ys, xs]
    return out


def rgb(hexstr):
    h = hexstr.lstrip("#")
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], float) / 255


def hsv_tone(c, dh, ds, dv):
    """Shift a colour in HSV: hue by dh (turns), saturation and value multiplied."""
    h, sat, v = colorsys.rgb_to_hsv(*c)
    if sat < 0.08:  # greys and whites: tone toward cool blue-grey instead of a hue
        return np.clip(np.array(colorsys.hsv_to_rgb(0.64, min(1, sat + 0.12 * (ds - 1) * 4), v * dv)), 0, 1)
    return np.clip(np.array(colorsys.hsv_to_rgb((h + dh) % 1, min(1, sat * ds), min(1, v * dv))), 0, 1)


def warm_shift(base, amount):
    """Hue step toward red for warm colours (yellow, orange, red, pink), toward blue for cool ones."""
    h = colorsys.rgb_to_hsv(*base)[0]
    if h < 0.2:
        return -min(amount, h * 0.6)  # yellow -> orange, orange -> red, never past red
    if h > 0.8:
        return min(amount, (1 - h) * 0.6)  # pink -> crimson
    return amount * 0.5 if h < 0.66 else -amount * 0.3  # greens and blues lean blue


def tones(base):
    """Pack-style ramp: the shade warms (hue toward red) and deepens, the light cools and lifts."""
    shade = hsv_tone(base, warm_shift(base, 0.04), 1.08, 0.95)
    light = hsv_tone(base, -warm_shift(base, 0.025), 0.78, 1.14)
    light = light + (1 - light) * 0.12
    return shade, light


def over(canvas, color, alpha):
    """Composite a colour (rgb or per-pixel HxWx3) with alpha onto an RGBA float canvas."""
    a = alpha[..., None]
    canvas[..., :3] = canvas[..., :3] * (1 - a) + np.broadcast_to(color, canvas[..., :3].shape) * a
    canvas[..., 3] = canvas[..., 3] * (1 - alpha) + alpha


def bbox(mask):
    ys, xs = np.nonzero(mask > 0.5)
    if len(ys) == 0:
        return None
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    return y0, y1, x0, x1, max(y1 - y0, x1 - x0)


def soften(a, r=0.9):
    return np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).filter(
        ImageFilter.GaussianBlur(r)), float) / 255


def bevel_layer(mask, base, box, width):
    """Faceted cel bevel: a height field rising from the edge (capped at `width`) lit from the
    top left, quantised to three tones. A wide bevel meets at the ridge, so stars and gems
    split into flat light and dark facets like the reference pack."""
    shade, light = tones(base)
    size = box[4]
    inside = mask > 0.5
    d = distance_transform_edt(inside)
    hgt = np.minimum(d, max(2.0, width * size))
    gy, gx = np.gradient(gaussian_filter(hgt, 6.0))
    mag = np.hypot(gx, gy)
    lit = np.where(mag > 0.2, (gx + gy) / np.maximum(mag, 1e-6) / np.sqrt(2), 0.0)
    lit = gaussian_filter(lit, 2.0)  # one tone per facet, no stair noise along the ridges
    light_a = soften((lit > 0.25) * inside)
    shade_a = soften((lit < -0.55) * inside)
    col = np.broadcast_to(base, mask.shape + (3,)).copy()
    col = col * (1 - light_a[..., None]) + light * light_a[..., None]
    col = col * (1 - shade_a[..., None]) + shade * shade_a[..., None]
    return col


def sheen(col, mask, base, box):
    """A soft lighter stripe running bottom-left to top-right across the face."""
    y0, y1, x0, x1, size = box
    h, w = mask.shape
    yy, xx = np.mgrid[0:h, 0:w]
    u = ((xx - (x0 + x1) / 2) + (yy - (y0 + y1) / 2)) / size  # constant along "/" lines
    band = ((u > -0.32) & (u < -0.08)).astype(float)
    band = soften(band, 1.0) * mask
    _, light = tones(base)
    lift = base + (light - base) * 0.55
    return col * (1 - band[..., None] * 0.55) + lift * band[..., None] * 0.55


def erode(mask, px):
    return np.clip(distance_transform_edt(mask > 0.5) - px + 0.5, 0, 1) * mask


def glints(mask, box):
    """Bold white crescent just inside the top-left edge and a small sliver bottom right."""
    y0, y1, x0, x1, size = box
    h, w = mask.shape
    yy, xx = np.mgrid[0:h, 0:w]
    diag = (xx - x0) / max(1, x1 - x0) + (yy - y0) / max(1, y1 - y0)
    inner = erode(mask, size * 0.035)
    g = max(3, int(size * 0.09))
    crest = inner * (1 - shift(inner, g, g))
    crest = crest * np.clip((0.55 - diag) / 0.14, 0, 1)
    g2 = max(2, int(size * 0.04))
    tail = inner * (1 - shift(inner, -g2, -g2)) * np.clip((diag - 1.52) / 0.1, 0, 1)
    return np.clip(crest + tail * 0.9, 0, 1)


# Camera like the reference pack: objects turn a little to their right and the camera sits a
# little above, so faces are foreshortened and each part shows its thickness to the lower left.
SLAB = 0.08  # thickness as a share of the render
SLAB_DIR = (-0.6, 0.8)
YAW_X = 0.93  # horizontal foreshortening
PITCH_Y = 0.95  # vertical foreshortening
SHEAR = 0.07  # the far (right) side sits a little lower


def camera(name):
    """SVG transform for an icon: its lean (pd_designs.TILT) then the camera projection.
    The 3/4 boxes are already drawn in perspective."""
    tilt = pd_designs.TILT.get(name, 0)
    if name in pd_designs.BOXED:
        return "rotate(0)"
    return "translate(50 50) matrix(%g %g 0 %g 0 0) rotate(%g) translate(-50 -50)" % (
        YAW_X, SHEAR, PITCH_Y, tilt)


def fit_view(layers):
    """Zoom each icon so its silhouette (plus extrusion and outline) fills the cell, like the
    reference pack, keeping the outline the same width on every icon."""
    allshapes = [sh for _, shapes, _ in layers for sh in shapes]
    m = mask_of(allshapes)
    box = bbox(m)
    if box is None:
        return VIEW
    y0, y1, x0, x1, _ = box
    gx0, gx1 = VIEW[0] + (x0 - 0.05 * box[4]) / U, VIEW[0] + x1 / U  # room for the slab
    gy0, gy1 = VIEW[1] + y0 / U, VIEW[1] + (y1 + 0.065 * box[4]) / U
    side_content = max(gx1 - gx0, gy1 - gy0)
    # outline + margin take a fixed share of the final cell
    side = side_content / (1 - 2 * (OUTLINE / BIG + 0.012))
    cx, cy = (gx0 + gx1) / 2, (gy0 + gy1) / 2
    return (cx - side / 2, cy - side / 2, side, side)


def render(name):
    fn, sparkle = pd_designs.ICONS[name]
    layers = list(fn())
    layers = [(c, [pd_designs.G(camera(name), *shapes)], o) for c, shapes, o in layers]
    view = fit_view(layers)
    canvas = np.zeros((BIG, BIG, 4), float)
    total = np.zeros((BIG, BIG), float)
    for color, shapes, opts in layers:
        m = mask_of(shapes, view)
        total = np.maximum(total, m)
        base = hsv_tone(rgb(color), 0, 1.05, 1.05)  # a touch brighter and richer than the swatch
        box = bbox(m)
        if box is None:
            continue
        if opts.get("shade", True):
            depth = opts.get("depth", 1.0) * SLAB * BIG * min(1.0, 0.45 + box[4] / BIG)
            if depth >= 1:
                # the part's thickness, seen because the camera looks from above and the left
                ext = m.copy()
                steps = max(4, int(depth / 3))
                for k in range(1, steps + 1):
                    t = depth * k / steps
                    ext = np.maximum(ext, shift(m, int(round(SLAB_DIR[0] * t)), int(round(SLAB_DIR[1] * t))))
                shade, _ = tones(base)
                side = hsv_tone(shade, warm_shift(shade, 0.015), 1.04, 0.93)
                over(canvas, side, ext)
                total = np.maximum(total, ext)
            col = bevel_layer(m, base, box, opts.get("bevel", 0.16))
            if opts.get("sheen", True):
                col = sheen(col, m, base, box)
            over(canvas, col, m)
            if opts.get("glint", True):
                over(canvas, np.ones(3), glints(m, box))
        else:
            if "drop" in opts:
                k = max(2, int(box[4] * 0.07))
                over(canvas, rgb(opts["drop"]), shift(m, int(k * 0.5), k))
            over(canvas, base, m)
    outline = grow(total, OUTLINE)
    final = np.zeros_like(canvas)
    over(final, INK, outline)
    a = canvas[..., 3:4]
    final[..., :3] = final[..., :3] * (1 - a) + canvas[..., :3] * a
    final[..., 3] = np.maximum(final[..., 3], canvas[..., 3])
    img = Image.fromarray((np.clip(final, 0, 1) * 255).astype(np.uint8), "RGBA")
    return img.resize((CELL, CELL), Image.LANCZOS)


def build(only=None):
    os.makedirs(OUT, exist_ok=True)
    names = sorted(pd_designs.ICONS) if not only else only
    per = COLS * COLS
    sheets, cells = [], {}
    for i, name in enumerate(names):
        s, k = divmod(i, per)
        if s == len(sheets):
            rows = min(COLS, (len(names) - s * per + COLS - 1) // COLS)
            sheets.append(Image.new("RGBA", (COLS * CELL, rows * CELL), (0, 0, 0, 0)))
        x, y = (k % COLS) * CELL, (k // COLS) * CELL
        sheets[s].alpha_composite(render(name), (x, y))
        cells[name] = [s, x, y]
    images = []
    for i, sheet in enumerate(sheets):
        fname = "sheet-%d.png" % (i + 1)
        sheet.save(os.path.join(OUT, fname))
        images.append(fname)
    with open(os.path.join(OUT, "pd.json"), "w", encoding="utf-8") as f:
        json.dump({"cell": CELL, "images": images, "icons": cells}, f, indent=1)
    # preview on the game's navy
    h = sum(s.size[1] for s in sheets)
    prev = Image.new("RGBA", (COLS * CELL, h), (36, 52, 110, 255))
    y = 0
    for s in sheets:
        prev.alpha_composite(s, (0, y))
        y += s.size[1]
    prev.save(os.path.join(OUT, "preview.png"))
    print("rendered %d icons on %d sheets" % (len(names), len(sheets)))


if __name__ == "__main__":
    build(sys.argv[1:] or None)
