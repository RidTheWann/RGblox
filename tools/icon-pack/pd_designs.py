"""PlayDistrict's own icon drawings (original art), in the chunky sticker style of popular Roblox
icon packs. Each icon is a list of layers drawn back to front on a 100 x 100 grid:
    (colour, [svg shapes], options)
build_pd_icons.py renders them (cel shading, inner and outer navy outlines, glints, sparkles).
Options: shade (default True), line (inner outline px at 512, default 9), glint (default = shade).
"""

import functools
import math
import os

# ---------------------------------------------------------------- colours
GOLD = "#FFBE1F"
GOLD_D = "#FF8C1A"
ORANGE = "#FF8A1F"
RED = "#EE3461"
RED_D = "#D9213F"
PINK = "#FF63A8"
GREEN = "#3CC84A"
LIME = "#B8F03A"
TEAL = "#24D6C8"
BLUE = "#2F8CFF"
SKY = "#6FD0FF"
PURPLE = "#9C5CFF"
VIOLET = "#7A4BFF"
BROWN = "#C9783A"
WOOD = "#DE9645"
WOOD_D = "#C9823C"
CREAM = "#FFF1D2"
WHITE = "#F6F8FF"
GREY = "#B6C0DA"
STEEL = "#8FA0CC"
DARK = "#3B4180"
INK = "#1A1B3D"
SKIN = "#FFCF3A"
PAPER = "#F7E6B8"

# ---------------------------------------------------------------- shapes


def C(cx, cy, r):
    return '<circle cx="%g" cy="%g" r="%g"/>' % (cx, cy, r)


def E(cx, cy, rx, ry, rot=0):
    return '<ellipse cx="%g" cy="%g" rx="%g" ry="%g" transform="rotate(%g %g %g)"/>' % (cx, cy, rx, ry, rot, cx, cy)


def R(x, y, w, h, r=0, rot=0):
    cx, cy = x + w / 2, y + h / 2
    return '<rect x="%g" y="%g" width="%g" height="%g" rx="%g" transform="rotate(%g %g %g)"/>' % (
        x, y, w, h, r, rot, cx, cy)


def P(*pts, round_=0):
    s = " ".join("%g,%g" % p for p in pts)
    if round_:
        return '<polygon points="%s" stroke="#fff" stroke-width="%g" stroke-linejoin="round"/>' % (s, round_)
    return '<polygon points="%s"/>' % s


def D(d, round_=0):
    if round_:
        return '<path d="%s" stroke="#fff" stroke-width="%g" stroke-linejoin="round"/>' % (d, round_)
    return '<path d="%s"/>' % d


def L(x1, y1, x2, y2, w):
    return '<line x1="%g" y1="%g" x2="%g" y2="%g" stroke="#fff" stroke-width="%g" stroke-linecap="round"/>' % (
        x1, y1, x2, y2, w)


def S(d, w):
    """Stroked path (no fill)."""
    return '<path d="%s" fill="none" stroke="#fff" stroke-width="%g" stroke-linecap="round" stroke-linejoin="round"/>' % (d, w)


def G(transform, *shapes):
    return '<g transform="%s">%s</g>' % (transform, "".join(shapes))


def star_pts(cx, cy, ro, ri, n=5, rot=-90):
    pts = []
    for i in range(n * 2):
        r = ro if i % 2 == 0 else ri
        a = math.radians(rot + i * 180 / n)
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def sparkle_pts(cx, cy, r, w=0.28):
    return [(cx, cy - r), (cx + r * w, cy - r * w), (cx + r, cy), (cx + r * w, cy + r * w), (cx, cy + r),
            (cx - r * w, cy + r * w), (cx - r, cy), (cx - r * w, cy - r * w)]


# Segoe UI Black: heavy, rounded terminals. PD_GLYPH_FONT picks another heavy font (RGblox uses Inter Black, OFL).
GLYPH_FONT = os.environ.get("PD_GLYPH_FONT", "C:/Windows/Fonts/seguibl.ttf")


@functools.lru_cache(maxsize=None)
def _font(path):
    from fontTools.ttLib import TTFont

    return TTFont(path)


def glyph(char, cx, cy, height, font=GLYPH_FONT, slant=0.0):
    """A font glyph as an SVG path, its ink box centred on (cx, cy) and `height` units tall."""
    from fontTools.pens.boundsPen import BoundsPen
    from fontTools.pens.svgPathPen import SVGPathPen
    from fontTools.pens.transformPen import TransformPen

    f = _font(font)
    gs = f.getGlyphSet()
    name = f.getBestCmap()[ord(char)]
    bp = BoundsPen(gs)
    gs[name].draw(bp)
    x0, y0, x1, y1 = bp.bounds
    k = height / (y1 - y0)
    # font units (y up) -> grid (y down), centred, with an optional italic slant
    tx = cx - (x0 + x1) / 2 * k
    ty = cy + (y0 + y1) / 2 * k
    pen = SVGPathPen(gs)
    gs[name].draw(TransformPen(pen, (k, 0, -slant * k, -k, tx + slant * k * (y0 + y1) / 2, ty)))
    return '<path d="%s"/>' % pen.getCommands()


FLAT = {"shade": False}
DETAIL = {"shade": False, "line": 6}
NOLINE = {"shade": False, "line": 0}

# ---------------------------------------------------------------- icons
ICONS = {}

# Camera: objects lean a little (degrees, negative = top to the left).
# UI glyphs (arrows, badges, plus/minus) and the 3/4 boxes stay upright.
TILT = {
    "star": -12, "rating": -12, "heart": -10, "crown": -10, "music": -8, "gem": -8, "medal": -8,
    "balloon": -10, "potion": -8, "flame": -6, "ghost": -6, "lightbulb": -10, "crystal-ball": -6,
    "trophy": -6, "flower": -10, "shirt": -6, "backpack": -8, "fish": -10, "car": -6, "bomb": -10,
    "lantern": -8, "chess-king": -8, "chess-pawn": -8, "chess-rook": -8, "joystick": -6,
    "shield": -8, "castle": -4, "tree": -4, "coin": -6, "token": -6, "lock": -6, "unlock": -6,
    "chest": -6, "scroll": -8, "cart": -4, "megaphone": -8, "boombox": -6, "clapperboard": -8,
    "hourglass": -8, "flag": -6, "sticky-note": -6, "calculator": -6, "palette": -8, "vip": -6,
    "gamepad": -8, "binoculars": -8, "basketball": -10, "tennis-ball": -10, "ball": -10,
    "chat": -4, "map": -6, "sun": -8, "moon": 0, "rocket": 20, "fire-badge": -6, "ruby": -8,
}


def icon(name, sparkle=False):
    def deco(fn):
        ICONS[name] = (fn, sparkle)
        return fn
    return deco


# Boxes seen from above and the left: a big top, the front-left face
# and the right face. A = top-left corner, B = back, C = right, D = front (nearest) corner.
BOX_A, BOX_B, BOX_C, BOX_D = (6, 31), (46, 13), (94, 26), (55, 45)
BOX_FRONT = (BOX_A, BOX_D, (55, 97), (6, 81))
BOX_RIGHT = (BOX_D, BOX_C, (94, 75), (55, 97))
BOX_TOP = (BOX_A, BOX_B, BOX_C, BOX_D)
FRONT_M = "matrix(0.942 0.269 0 0.962 6 31)"  # local 52 x 52 -> front-left face
RIGHT_M = "matrix(0.975 -0.475 0 1 55 45)"  # local 40 x 52 -> right face
TOP_M = "matrix(1.2 0.325 -1 0.45 46 13)"  # local 40 x 40 -> top, upright for the viewer
BOXED = {"lucky-block", "gift", "dice", "crate"}


def cube(top, front, right):
    return [
        (front, [P(*BOX_FRONT)], {"shade": False, "depth": 0}),
        (right, [P(*BOX_RIGHT)], {"shade": False, "depth": 0}),
        (top, [P(*BOX_TOP)], {"shade": False, "depth": 0}),
        ("#FFFFFF", [P((9, 31.5), (54, 44.5), (55, 48), (8, 35)), P((55, 45), (58, 43.5), (58, 62), (55, 66)),
                     P((40, 16), (50, 15), (38, 20))], {"shade": False}),
    ]


def qmark(w, h):
    """A heavy "?" filling a local w x h box (drawn onto a box face with a matrix)."""
    return [glyph("?", w * 0.5, h * 0.5, h * 0.78)]


@icon("lucky-block", sparkle=True)
def lucky_block():
    layers = cube("#FFD24A", "#FFAE1C", "#F48A12")
    layers.append((WHITE, [G(FRONT_M, *qmark(52, 52)), G(RIGHT_M, *qmark(40, 52))], {"shade": False}))
    layers.append((WHITE, [G(TOP_M, *qmark(40, 40))], {"shade": False}))
    return layers


@icon("scroll")
def scroll():
    return [
        (PAPER, [R(22, 22, 56, 56, 4)], {}),
        (WOOD_D, [L(32, 40, 68, 40, 4.5), L(32, 50, 68, 50, 4.5), L(32, 60, 56, 60, 4.5)], DETAIL),
        (WOOD, [R(14, 12, 72, 16, 8)], {}),
        (WOOD, [R(14, 72, 72, 16, 8)], {}),
        (RED, [C(66, 64, 8)], {}),
    ]


@icon("cart")
def cart():
    return [
        (STEEL, [S("M6 18 H18 L28 64 H78", 8)], {}),
        (ORANGE, [R(32, 14, 22, 22, 4, -8)], {}),
        (RED, [P((20, 30), (88, 30), (80, 62), (28, 62), round_=8)], {}),
        ("#FFC9D6", [L(40, 38, 40, 54, 4), L(54, 38, 54, 54, 4), L(68, 38, 67, 54, 4)], DETAIL),
        (DARK, [C(34, 80, 9), C(72, 80, 9)], {}),
    ]


@icon("backpack")
def backpack():
    return [
        (WOOD_D, [S("M38 20 Q38 8 50 8 Q62 8 62 20", 7)], {}),
        (ORANGE, [R(20, 18, 60, 72, 20)], {}),
        (WOOD_D, [R(30, 56, 40, 26, 9)], {}),
        (GOLD, [R(45, 50, 10, 10, 3)], DETAIL),
    ]


def face_layers(x, y, s, color=SKIN, blush=True, smile=True):
    out = [(color, [R(x, y, s, s, s * 0.32)], {})]
    ex, ey, er = s * 0.17, s * 0.13, s * 0.11
    eyes = [E(x + s * 0.34, y + s * 0.47, er, er * 1.25), E(x + s * 0.66, y + s * 0.47, er, er * 1.25)]
    out.append((INK, eyes, NOLINE))
    out.append((WHITE, [C(x + s * 0.31, y + s * 0.42, er * 0.42), C(x + s * 0.63, y + s * 0.42, er * 0.42)], NOLINE))
    if smile:
        out.append((INK, [S("M%g %g Q%g %g %g %g" % (x + s * 0.4, y + s * 0.68, x + s * 0.5, y + s * 0.77,
                                                    x + s * 0.6, y + s * 0.68), s * 0.06)], NOLINE))
    if blush:
        out.append(("#FF8FA8", [E(x + s * 0.2, y + s * 0.64, s * 0.07, s * 0.045),
                                E(x + s * 0.8, y + s * 0.64, s * 0.07, s * 0.045)], NOLINE))
    return out


@icon("face")
def face():
    return face_layers(12, 12, 76)


@icon("avatar")
def avatar():
    return [
        (SKIN, [R(14, 36, 14, 30, 6), R(72, 36, 14, 30, 6)], {}),
        (GREEN, [R(30, 64, 19, 28, 5), R(51, 64, 19, 28, 5)], {}),
        (BLUE, [R(28, 34, 44, 34, 8)], {}),
    ] + face_layers(33, 4, 34, blush=False)


@icon("team")
def team():
    return face_layers(42, 10, 46, color=ORANGE, blush=False) + face_layers(10, 36, 52)


@icon("users")
def users():
    return (face_layers(8, 12, 40, color=ORANGE, blush=False) + face_layers(52, 12, 40, color=PINK, blush=False)
            + face_layers(28, 46, 44, blush=False))


@icon("user-plus")
def user_plus():
    return face_layers(8, 22, 60) + [
        (GREEN, [P((70, 46), (80, 46), (80, 56), (90, 56), (90, 66), (80, 66), (80, 76), (70, 76), (70, 66),
                   (60, 66), (60, 56), (70, 56), round_=6)], {}),
    ]


@icon("trophy", sparkle=True)
def trophy():
    return [
        (GOLD_D, [S("M28 26 Q10 26 12 40 Q14 52 32 52", 7), S("M72 26 Q90 26 88 40 Q86 52 68 52", 7)], {}),
        (GOLD_D, [R(43, 58, 14, 16, 3)], {}),
        (GOLD, [D("M24 12 H76 V32 Q76 62 50 62 Q24 62 24 32 Z")], {}),
        (BROWN, [R(28, 72, 44, 18, 6)], {}),
        (WHITE, [P(*star_pts(50, 34, 11, 5))], DETAIL),
    ]


@icon("settings")
def settings():
    teeth = [R(42, 6, 16, 22, 4, a) for a in range(0, 360, 45)]
    teeth = [G("rotate(%d 50 50)" % a, R(41, 5, 18, 22, 5)) for a in range(0, 360, 45)]
    return [
        (SKY, teeth + [C(50, 50, 32)], {}),
        ("#3B6FB8", [C(50, 50, 15)], {"shade": False, "line": 9}),
    ]


@icon("coin", sparkle=True)
def coin():
    return [
        (GOLD_D, [C(50, 56, 38)], FLAT),
        (GOLD, [C(50, 48, 38)], {}),
        ("#FFB21A", [C(50, 48, 27)], FLAT),
        ("#FFF1B0", [glyph("$", 50, 48, 40)], {"shade": False, "drop": "#D9750F"}),
    ]


ICONS["token"] = ICONS["coin"]


@icon("play")
def play():
    return [(WHITE, [P((26, 14), (84, 50), (26, 86), round_=16)], {})]


@icon("close")
def close():
    return [
        (RED, [C(50, 50, 44)], {}),
        ("#FFF0F4", [G("rotate(45 50 50)", R(39, 18, 22, 64, 2), R(18, 39, 64, 22, 2))], {"shade": False, "drop": "#A3123D"}),
    ]


@icon("check")
def check():
    return [
        (GREEN, [C(50, 50, 44)], {}),
        ("#EAF7EA", [P((22, 52), (34, 41), (44, 51), (68, 27), (80, 39), (44, 74), round_=3)], {"shade": False, "drop": "#1B7A2C"}),
    ]


def star_layers(cx=50, cy=52, ro=44, ri=21, color=GOLD):
    return [(color, [P(*star_pts(cx, cy, ro, ri), round_=10)], {"bevel": 0.6})]


@icon("star", sparkle=True)
def star():
    return star_layers()


ICONS["rating"] = ICONS["star"]


@icon("crown", sparkle=True)
def crown():
    return [
        (GOLD, [P((10, 30), (30, 50), (50, 18), (70, 50), (90, 30), (82, 78), (18, 78), round_=8)], {}),
        (GOLD_D, [R(16, 70, 68, 14, 4)], {}),
        (RED, [C(50, 60, 7)], {}),
        (SKY, [C(28, 64, 5), C(72, 64, 5)], {}),
        (WHITE, [C(10, 28, 6), C(50, 16, 6), C(90, 28, 6)], {"shade": False, "line": 7}),
    ]


def lock_body():
    return [
        (GOLD, [R(18, 42, 64, 50, 12)], {}),
        (INK, [C(50, 62, 7), R(46.5, 62, 7, 16, 3)], NOLINE),
    ]


@icon("lock")
def lock():
    return [(GREY, [S("M32 46 V32 Q32 12 50 12 Q68 12 68 32 V46", 11)], {})] + lock_body()


@icon("unlock")
def unlock():
    return [(GREY, [S("M32 46 V32 Q32 12 50 12 Q66 12 68 26", 11)], {})] + [
        (SKY, [R(18, 42, 64, 50, 12)], {}),
        (INK, [C(50, 62, 7), R(46.5, 62, 7, 16, 3)], NOLINE),
    ]


@icon("key", sparkle=True)
def key():
    return [
        (SKY, [G("rotate(-35 50 50)", C(26, 50, 18), R(38, 44, 52, 13, 5), R(74, 54, 9, 14, 3),
                 R(62, 54, 8, 11, 3))], {}),
        (DARK, [C(26 * 0.82 + 50 * 0.18 - 4, 64, 6)], NOLINE),
    ]


@icon("bolt")
def bolt():
    return [(GOLD, [P((58, 6), (20, 56), (46, 56), (38, 94), (80, 40), (54, 40), (64, 6), round_=6)], {})]


def heart_path(cx=50, cy=50, s=1.0):
    return ("M%g %g C%g %g %g %g %g %g C%g %g %g %g %g %g C%g %g %g %g %g %g C%g %g %g %g %g %g Z" % (
        cx, cy + 36 * s,
        cx - 10 * s, cy + 26 * s, cx - 42 * s, cy + 8 * s, cx - 40 * s, cy - 14 * s,
        cx - 38 * s, cy - 34 * s, cx - 12 * s, cy - 38 * s, cx, cy - 18 * s,
        cx + 12 * s, cy - 38 * s, cx + 38 * s, cy - 34 * s, cx + 40 * s, cy - 14 * s,
        cx + 42 * s, cy + 8 * s, cx + 10 * s, cy + 26 * s, cx, cy + 36 * s))


@icon("heart")
def heart():
    return [(RED, [D(heart_path(50, 50))], {})]


@icon("music")
def music():
    return [
        (PINK, [R(36, 14, 10, 62, 4), R(70, 8, 10, 58, 4), P((36, 14), (80, 6), (80, 24), (36, 32), round_=4)], {}),
        (PINK, [E(30, 76, 15, 11, -20), E(64, 70, 15, 11, -20)], {}),
    ]


@icon("chat")
def chat():
    return [
        (WHITE, [R(8, 14, 84, 58, 20), P((22, 64), (40, 64), (18, 88), round_=6)], {}),
        (BLUE, [C(30, 43, 7), C(50, 43, 7), C(70, 43, 7)], DETAIL),
    ]


@icon("point")
def point():
    return [(WHITE, [P((20, 8), (78, 52), (52, 56), (66, 84), (54, 90), (40, 62), (22, 78), round_=8)], {})]


def arrow_layers(direction=1, color=GOLD):
    pts = [(10, 40), (52, 40), (52, 18), (90, 50), (52, 82), (52, 60), (10, 60)]
    if direction < 0:
        pts = [(100 - x, y) for x, y in pts]
    return [(color, [P(*pts, round_=10)], {})]


@icon("arrow-right")
def arrow_right():
    return arrow_layers(1)


@icon("back")
def back():
    return arrow_layers(-1)


@icon("chevron-right")
def chevron_right():
    return [(GOLD, [S("M34 16 L68 50 L34 84", 20)], {})]


@icon("chevron-left")
def chevron_left():
    return [(GOLD, [S("M66 16 L32 50 L66 84", 20)], {})]


@icon("flower")
def flower():
    petals = [G("rotate(%d 50 50)" % a, E(50, 24, 16, 20)) for a in range(0, 360, 72)]
    return [(PINK, petals, {}), (GOLD, [C(50, 50, 15)], {})]


@icon("gift", sparkle=True)
def gift():
    ribbon_front = [R(20, 0, 12, 52)]
    ribbon_right = [R(14, 0, 11, 52)]
    return cube("#FF6F8E", RED, RED_D) + [
        (GOLD, [G(FRONT_M, *ribbon_front), G(RIGHT_M, *ribbon_right),
                G(TOP_M, R(14, 0, 12, 40), R(0, 14, 40, 12))], {"shade": False}),
        (GOLD, [E(37, 18, 16, 11, 20), E(64, 18, 16, 11, -25)], {"depth": 0.5}),
        (GOLD_D, [C(50, 25, 7.5)], {"depth": 0.5}),
    ]


@icon("search")
def search():
    return [
        (DARK, [L(62, 62, 86, 86, 16)], {}),
        ("#C9EEFF", [C(40, 40, 24)], FLAT),
        (GOLD, [S("M40 16 A24 24 0 1 1 39.9 16 Z", 12)], {}),
    ]


@icon("dice")
def dice():
    layers = cube(WHITE, "#E4E9F7", "#C3CCE6")
    front = [C(14, 14, 6), C(26, 26, 6), C(38, 38, 6)]
    right = [C(12, 14, 5.5), C(28, 38, 5.5)]
    layers.append((RED, [G(FRONT_M, *front), G(RIGHT_M, *right), G(TOP_M, C(20, 20, 6))], {"shade": False}))
    return layers


@icon("chess-king")
def chess_king():
    return [
        (CREAM, [R(20, 78, 60, 14, 5)], {}),
        (CREAM, [D("M34 78 Q36 52 40 40 H60 Q64 52 66 78 Z")], {}),
        (CREAM, [R(30, 32, 40, 12, 5)], {}),
        (GOLD, [R(46, 4, 8, 26, 3), R(39, 10, 22, 8, 3)], {}),
        (CREAM, [C(50, 32, 10)], {}),
    ]


@icon("chess-pawn")
def chess_pawn():
    return [
        (WOOD, [R(20, 76, 60, 16, 6)], {}),
        (WOOD, [D("M34 76 Q38 56 44 46 H56 Q62 56 66 76 Z")], {}),
        (WOOD, [R(34, 44, 32, 9, 4)], {}),
        (WOOD, [C(50, 28, 16)], {}),
    ]


@icon("chess-rook")
def chess_rook():
    return [
        (CREAM, [R(18, 78, 64, 14, 5)], {}),
        (CREAM, [R(30, 34, 40, 46, 4)], {}),
        (CREAM, [P((22, 12), (34, 12), (34, 22), (44, 22), (44, 12), (56, 12), (56, 22), (66, 22), (66, 12),
                   (78, 12), (78, 36), (22, 36), round_=4)], {}),
    ]


@icon("joystick")
def joystick():
    return [
        (GREY, [R(46, 26, 8, 40, 3)], {}),
        (BLUE, [D("M12 72 Q12 60 26 60 H74 Q88 60 88 72 V82 Q88 90 80 90 H20 Q12 90 12 82 Z")], {}),
        (RED, [C(50, 24, 16)], {}),
        (GOLD, [C(74, 74, 5)], DETAIL),
    ]


@icon("party-popper", sparkle=True)
def party_popper():
    return [
        (PURPLE, [P((12, 90), (34, 34), (66, 66), round_=6)], {}),
        (GOLD, [P((22, 64), (28, 48), (50, 70), (36, 76))], FLAT),
        (TEAL, [R(60, 10, 8, 14, 3, 30)], {"shade": False, "line": 6}),
        (PINK, [C(80, 30, 6)], {"shade": False, "line": 6}),
        (GOLD, [R(70, 44, 14, 7, 3, -20)], {"shade": False, "line": 6}),
        (SKY, [C(48, 14, 5)], {"shade": False, "line": 6}),
        (GREEN, [R(84, 58, 7, 12, 3, 20)], {"shade": False, "line": 6}),
    ]


@icon("ball")
def ball():
    pent = P(*[(50 + 13 * math.cos(math.radians(-90 + i * 72)), 50 + 13 * math.sin(math.radians(-90 + i * 72)))
               for i in range(5)], round_=3)
    spots = [P(*[(cx + 9 * math.cos(math.radians(a + i * 72)), cy + 9 * math.sin(math.radians(a + i * 72)))
                 for i in range(5)]) for cx, cy, a in ((50, 14, 90), (86, 42, 18), (74, 84, -54), (26, 84, 54),
                                                       (14, 42, 162))]
    return [(WHITE, [C(50, 50, 40)], {}), (DARK, [pent] + spots, {"shade": False, "line": 0})]


@icon("compass")
def compass():
    return [
        (GOLD, [C(50, 50, 40)], {}),
        (WHITE, [C(50, 50, 29)], FLAT),
        (RED, [P((50, 24), (59, 50), (41, 50))], DETAIL),
        (BLUE, [P((50, 76), (59, 50), (41, 50))], DETAIL),
        (DARK, [C(50, 50, 4)], NOLINE),
    ]


@icon("clock")
def clock():
    return [
        (RED, [C(50, 50, 42)], {}),
        (WHITE, [C(50, 50, 31)], FLAT),
        (DARK, [L(50, 50, 50, 30, 6), L(50, 50, 64, 58, 6)], NOLINE),
        (RED, [C(50, 50, 4)], NOLINE),
    ]


@icon("calendar")
def calendar():
    grid = [R(24 + c * 19, 46 + r * 15, 13, 10, 3) for r in range(3) for c in range(3)]
    return [
        (WHITE, [R(12, 16, 76, 76, 12)], {}),
        (RED, [R(12, 16, 76, 24, 12), R(12, 28, 76, 12, 0)], FLAT),
        ("#C9D2EC", grid, NOLINE),
        (GREY, [R(28, 6, 10, 20, 4), R(62, 6, 10, 20, 4)], {}),
    ]


@icon("info")
def info():
    return [
        (BLUE, [C(50, 50, 42)], {}),
        (WHITE, [C(50, 28, 7), R(43, 40, 14, 34, 6)], {"shade": False, "line": 6}),
    ]


@icon("exclamation")
def exclamation():
    return [(RED, [P((36, 8), (64, 8), (58, 64), (42, 64), round_=8), C(50, 82, 10)], {})]


def speaker():
    return [(STEEL, [P((10, 38), (28, 38), (50, 18), (50, 82), (28, 62), (10, 62), round_=8)], {})]


@icon("sound")
def sound():
    return [(SKY, [S("M62 34 Q70 50 62 66", 8), S("M74 22 Q88 50 74 78", 8)], {})] + speaker()


@icon("mute")
def mute():
    return speaker() + [(RED, [L(62, 36, 88, 64, 10), L(88, 36, 62, 64, 10)], {})]


@icon("home")
def home():
    return [
        (SKY, [R(22, 44, 56, 46, 6)], {}),
        (BLUE, [P((8, 50), (50, 12), (92, 50), round_=10)], {}),
        (DARK, [R(42, 62, 16, 28, 4)], DETAIL),
    ]


@icon("refresh")
def refresh():
    return [
        (RED, [S("M20 46 A30 30 0 0 1 72 28", 12), P((64, 14), (88, 26), (66, 42), round_=4)], {}),
        (WHITE, [S("M80 54 A30 30 0 0 1 28 72", 12), P((36, 86), (12, 74), (34, 58), round_=4)], {}),
    ]


@icon("swap")
def swap():
    return [
        (RED, [P((10, 28), (60, 28), (60, 14), (88, 34), (60, 54), (60, 40), (10, 40), round_=6)], {}),
        (WHITE, [P((90, 66), (40, 66), (40, 52), (12, 72), (40, 92), (40, 78), (90, 78), round_=6)], {}),
    ]


@icon("sparkles", sparkle=False)
def sparkles():
    return [
        (GOLD, [P(*sparkle_pts(40, 56, 34), round_=4)], {}),
        (GOLD, [P(*sparkle_pts(76, 22, 16), round_=3)], {}),
        (GOLD, [P(*sparkle_pts(78, 78, 12), round_=3)], {}),
    ]


@icon("fire-badge")
def fire_badge():
    hexagon = [(50 + 42 * math.cos(math.radians(-90 + i * 60)), 50 + 42 * math.sin(math.radians(-90 + i * 60)))
               for i in range(6)]
    return [(RED, [P(*hexagon, round_=10)], {})] + flame_layers(50, 54, 0.62)


def flame_layers(cx=50, cy=52, s=1.0):
    outer = "M%g %g C%g %g %g %g %g %g C%g %g %g %g %g %g C%g %g %g %g %g %g C%g %g %g %g %g %g Z" % (
        cx, cy + 40 * s,
        cx - 28 * s, cy + 40 * s, cx - 36 * s, cy + 10 * s, cx - 22 * s, cy - 12 * s,
        cx - 16 * s, cy, cx - 8 * s, cy - 2 * s, cx - 6 * s, cy - 10 * s,
        cx - 4 * s, cy - 30 * s, cx + 10 * s, cy - 40 * s, cx + 12 * s, cy - 44 * s,
        cx + 40 * s, cy - 20 * s, cx + 36 * s, cy + 40 * s, cx, cy + 40 * s)
    inner = "M%g %g C%g %g %g %g %g %g C%g %g %g %g %g %g Z" % (
        cx, cy + 36 * s,
        cx - 16 * s, cy + 36 * s, cx - 16 * s, cy + 12 * s, cx - 2 * s, cy,
        cx + 18 * s, cy + 12 * s, cx + 16 * s, cy + 36 * s, cx, cy + 36 * s)
    return [(ORANGE, [D(outer)], {}), (GOLD, [D(inner)], {"line": 0})]


@icon("flame")
def flame():
    return flame_layers()


@icon("flag")
def flag():
    return [
        (GREY, [R(14, 8, 9, 86, 4)], {}),
        (RED, [D("M23 12 Q42 4 58 14 Q74 24 90 14 V52 Q74 62 58 52 Q42 42 23 50 Z")], {}),
    ]


@icon("hourglass")
def hourglass():
    return [
        ("#C9EEFF", [P((26, 16), (74, 16), (54, 50), (74, 84), (26, 84), (46, 50), round_=6)], FLAT),
        (GOLD, [P((34, 84), (66, 84), (50, 64), round_=4), P((38, 30), (62, 30), (50, 44), round_=4)], {}),
        (WOOD, [R(16, 6, 68, 12, 5), R(16, 82, 68, 12, 5)], {}),
    ]


@icon("edit")
def edit():
    return [G("rotate(45 50 50)",
              )] and [
        (GOLD, [G("rotate(45 50 50)", R(38, 4, 24, 62, 3))], {}),
        (PINK, [G("rotate(45 50 50)", R(38, 0, 24, 14, 5))], {}),
        (CREAM, [G("rotate(45 50 50)", P((38, 66), (62, 66), (50, 92)))], {}),
        (DARK, [G("rotate(45 50 50)", P((45, 82), (55, 82), (50, 92)))], NOLINE),
    ]


@icon("plus")
def plus():
    return [(GREEN, [P((38, 10), (62, 10), (62, 38), (90, 38), (90, 62), (62, 62), (62, 90), (38, 90), (38, 62),
                       (10, 62), (10, 38), (38, 38), round_=10)], {})]


@icon("minus")
def minus():
    return [(RED, [R(10, 38, 80, 24, 10)], {})]


@icon("gem", sparkle=True)
def gem():
    return [
        (BLUE, [P((26, 18), (74, 18), (92, 40), (50, 90), (8, 40), round_=6)], {}),
        (SKY, [P((26, 18), (74, 18), (92, 40), (8, 40))], FLAT),
        ("#B8ECFF", [P((38, 18), (62, 18), (68, 40), (32, 40))], {"shade": False, "line": 0}),
    ]


@icon("ruby", sparkle=True)
def ruby():
    hexagon = [(50 + 40 * math.cos(math.radians(i * 60)), 50 + 40 * math.sin(math.radians(i * 60))) for i in range(6)]
    inner = [(50 + 22 * math.cos(math.radians(i * 60)), 50 + 22 * math.sin(math.radians(i * 60))) for i in range(6)]
    return [(RED, [P(*hexagon, round_=6)], {}), ("#FF7F96", [P(*inner)], {"shade": False, "line": 5})]


@icon("target")
def target():
    return [
        (RED, [C(50, 50, 42)], {}),
        (WHITE, [C(50, 50, 30)], FLAT),
        (RED, [C(50, 50, 19)], FLAT),
        (WHITE, [C(50, 50, 8)], FLAT),
    ]


@icon("megaphone")
def megaphone():
    return [
        (GREY, [R(26, 58, 14, 28, 5, -20)], {}),
        (RED, [P((12, 40), (36, 40), (84, 14), (84, 86), (36, 62), (12, 62), round_=8)], {}),
        (WHITE, [R(78, 12, 12, 76, 6)], {}),
    ]


@icon("thumbs-up")
def thumbs_up():
    return [
        (BLUE, [R(8, 44, 20, 46, 5)], {}),
        (SKIN, [D("M30 46 L46 12 Q58 10 56 26 L52 40 H80 Q92 42 88 54 L82 82 Q80 90 70 90 H30 Z")], {}),
    ]


@icon("clapperboard")
def clapperboard():
    stripes = [P((14 + i * 18, 18), (24 + i * 18, 18), (16 + i * 18, 32), (6 + i * 18, 32)) for i in range(5)]
    return [
        (DARK, [R(10, 38, 80, 52, 8)], {}),
        (DARK, [G("rotate(-12 12 34)", R(10, 16, 80, 18, 4))], {}),
        (WHITE, [G("rotate(-12 12 34)", *stripes)], {"shade": False, "line": 0}),
        (WHITE, [R(20, 54, 40, 6, 3), R(20, 68, 28, 6, 3)], NOLINE),
        (RED, [C(76, 74, 6)], NOLINE),
    ]


@icon("map")
def map_():
    return [
        (PAPER, [P((8, 20), (36, 10), (64, 20), (92, 10), (92, 80), (64, 90), (36, 80), (8, 90), round_=4)], {}),
        ("#E9CF8E", [P((36, 10), (64, 20), (64, 90), (36, 80))], FLAT),
        (GREEN, [E(24, 40, 10, 8)], NOLINE),
        (RED, [L(66, 52, 80, 66, 6), L(80, 52, 66, 66, 6)], NOLINE),
        (RED, [S("M24 62 Q40 76 52 60", 4)], NOLINE),
    ]


@icon("lightbulb")
def lightbulb():
    return [
        (GREY, [R(36, 66, 28, 22, 6)], {}),
        (GOLD, [C(50, 40, 32)], {}),
        (DARK, [R(40, 86, 20, 8, 4)], {}),
        (GOLD_D, [S("M42 50 L50 58 L58 50", 4)], NOLINE),
    ]


@icon("crystal-ball", sparkle=True)
def crystal_ball():
    return [
        (GOLD, [P((22, 92), (30, 72), (70, 72), (78, 92), round_=6)], {}),
        (PURPLE, [C(50, 44, 34)], {}),
        ("#C7A4FF", [P(*sparkle_pts(60, 36, 10))], NOLINE),
    ]


@icon("sticky-note")
def sticky_note():
    return [
        (GOLD, [P((12, 12), (88, 12), (88, 66), (66, 88), (12, 88), round_=6)], {}),
        (GOLD_D, [P((88, 66), (66, 66), (66, 88), round_=4)], FLAT),
        (GOLD_D, [L(26, 34, 72, 34, 6), L(26, 50, 72, 50, 6), L(26, 66, 52, 66, 6)], NOLINE),
    ]


@icon("basketball")
def basketball():
    return [
        (ORANGE, [C(50, 50, 40)], {}),
        (DARK, [L(10, 50, 90, 50, 4), L(50, 10, 50, 90, 4), S("M22 22 Q38 50 22 78", 4), S("M78 22 Q62 50 78 78", 4)],
         NOLINE),
    ]


@icon("tennis-ball")
def tennis_ball():
    return [
        (LIME, [C(50, 50, 40)], {}),
        (WHITE, [S("M20 24 Q40 50 20 76", 5), S("M80 24 Q60 50 80 76", 5)], NOLINE),
    ]


@icon("fish")
def fish():
    return [
        (BLUE, [P((70, 50), (94, 28), (94, 72), round_=8)], {}),
        (SKY, [E(44, 50, 34, 24)], {}),
        (INK, [C(28, 44, 5)], NOLINE),
        (BLUE, [P((40, 28), (60, 22), (58, 34))], DETAIL),
    ]


@icon("boombox")
def boombox():
    return [
        (GREY, [S("M28 30 V18 H72 V30", 7)], {}),
        (RED, [R(8, 30, 84, 58, 10)], {}),
        (DARK, [C(30, 62, 14), C(70, 62, 14)], {"shade": False, "line": 6}),
        (GREY, [C(30, 62, 6), C(70, 62, 6), R(42, 38, 16, 8, 3)], NOLINE),
    ]


@icon("car")
def car():
    return [
        (SKY, [P((28, 46), (36, 24), (66, 24), (76, 46), round_=6)], {}),
        (RED, [R(6, 44, 88, 30, 12)], {}),
        (DARK, [C(28, 76, 11), C(72, 76, 11)], {}),
        (GOLD, [R(80, 52, 10, 7, 3)], DETAIL),
    ]


@icon("chest", sparkle=True)
def chest():
    return [
        (WOOD, [R(10, 44, 80, 46, 6)], {}),
        (WOOD_D, [D("M10 46 V36 Q10 14 50 14 Q90 14 90 36 V46 Z")], {}),
        (GOLD, [R(10, 42, 80, 8, 2)], FLAT),
        (GOLD, [R(40, 40, 20, 24, 5)], {}),
        (INK, [C(50, 50, 3.5)], NOLINE),
    ]


@icon("crate")
def crate():
    layers = cube("#F0B46A", WOOD, WOOD_D)
    planks = [R(0, 0, 52, 7), R(0, 45, 52, 7), R(0, 0, 7, 52), R(45, 0, 7, 52), L(6, 46, 46, 6, 7)]
    side = [R(0, 0, 40, 6), R(0, 46, 40, 6), L(5, 46, 35, 6, 6)]
    layers.append((WOOD_D, [G(FRONT_M, *planks)], {"shade": False}))
    layers.append((BROWN, [G(RIGHT_M, *side)], {"shade": False}))
    return layers


@icon("sun")
def sun():
    rays = [G("rotate(%d 50 50)" % a, P((44, 12), (56, 12), (50, 2), round_=6)) for a in range(0, 360, 45)]
    return [(ORANGE, rays, {}), (GOLD, [C(50, 50, 28)], {})]


@icon("hammer")
def hammer():
    return [
        (WOOD, [G("rotate(-40 50 50)", R(44, 30, 12, 66, 5))], {}),
        (GREY, [G("rotate(-40 50 50)", R(22, 10, 56, 24, 6))], {}),
    ]


@icon("magnet")
def magnet():
    return [
        (RED, [S("M24 56 V40 A26 26 0 0 1 76 40 V56", 22)], {}),
        (GREY, [R(13, 56, 22, 22, 3), R(65, 56, 22, 22, 3)], {}),
    ]


@icon("calculator")
def calculator():
    keys = [R(24 + c * 18, 48 + r * 14, 12, 9, 3) for r in range(3) for c in range(3)]
    return [
        (STEEL, [R(16, 8, 68, 86, 10)], {}),
        (GREEN, [R(24, 16, 52, 22, 5)], {"shade": False, "line": 6}),
        (WHITE, keys, {"shade": False, "line": 4}),
    ]


@icon("shirt")
def shirt():
    return [
        (BLUE, [P((30, 12), (42, 12), (50, 22), (58, 12), (70, 12), (92, 30), (80, 46), (72, 40), (72, 90), (28, 90),
                  (28, 40), (20, 46), (8, 30), round_=6)], {}),
        (WHITE, [R(30, 56, 40, 8, 3)], DETAIL),
    ]


@icon("axe")
def axe():
    return [
        (WOOD, [G("rotate(-30 50 50)", R(45, 18, 11, 78, 5))], {}),
        (GREY, [G("rotate(-30 50 50)", D("M52 14 Q86 10 88 40 Q70 44 52 40 Z"))], {}),
    ]


@icon("ghost")
def ghost():
    return [
        (WHITE, [D("M18 90 V44 Q18 10 50 10 Q82 10 82 44 V90 L70 80 L60 90 L50 80 L40 90 L30 80 Z")], {}),
        (INK, [E(38, 44, 6, 9), E(62, 44, 6, 9)], NOLINE),
    ]


@icon("moon")
def moon():
    return [(GOLD, [D("M58 8 A42 42 0 1 0 92 66 A34 34 0 1 1 58 8 Z")], {})]


@icon("hand")
def hand():
    fingers = [R(28 + i * 13, 10 + (abs(i - 1.5) * 6), 12, 44, 6) for i in range(4)]
    return [(SKIN, fingers + [R(24, 40, 56, 50, 16), G("rotate(-35 20 60)", R(6, 52, 30, 13, 6))], {})]


@icon("paint-brush")
def paint_brush():
    return [
        (WOOD, [G("rotate(40 50 50)", R(44, 40, 12, 56, 5))], {}),
        (GREY, [G("rotate(40 50 50)", R(41, 30, 18, 14, 3))], {}),
        (PINK, [G("rotate(40 50 50)", D("M41 30 Q40 10 50 2 Q60 10 59 30 Z"))], {}),
    ]


@icon("bomb")
def bomb():
    return [
        (WOOD, [S("M64 26 Q72 12 84 14", 6)], {}),
        (DARK, [C(46, 56, 34)], {}),
        (GREY, [R(54, 20, 18, 14, 4, 40)], {}),
        (GOLD, [P(*sparkle_pts(86, 12, 10))], {"shade": False, "line": 5}),
    ]


@icon("rocket")
def rocket():
    return [
        (ORANGE, [D("M40 80 Q50 100 60 80 Z")], {"line": 6}),
        (RED, [P((30, 58), (16, 80), (36, 74)), P((70, 58), (84, 80), (64, 74))], {}),
        (WHITE, [D("M50 4 Q74 26 68 76 H32 Q26 26 50 4 Z")], {}),
        (RED, [D("M50 4 Q64 14 68 30 H32 Q36 14 50 4 Z")], FLAT),
        (SKY, [C(50, 46, 10)], {"shade": False, "line": 6}),
    ]


@icon("balloon")
def balloon():
    return [
        (GREY, [S("M50 72 Q42 84 52 96", 3)], NOLINE),
        (RED, [E(50, 40, 32, 36), P((44, 80), (56, 80), (50, 72))], {}),
    ]


@icon("palette")
def palette():
    return [
        (CREAM, [D("M50 10 Q90 10 92 46 Q92 64 76 62 Q64 60 66 74 Q66 90 48 90 Q10 88 8 52 Q8 10 50 10 Z")], {}),
        (RED, [C(30, 36, 7)], DETAIL),
        (BLUE, [C(50, 26, 7)], DETAIL),
        (GREEN, [C(72, 34, 7)], DETAIL),
        (GOLD, [C(26, 60, 7)], DETAIL),
    ]


@icon("castle")
def castle():
    merlons = lambda x, w: [R(x + i * (w / 3), 14, w / 3 - 3, 12, 2) for i in range(3)]
    return [
        (GREY, [R(14, 40, 72, 50, 4)], {}),
        (GREY, [R(8, 24, 26, 66, 4), R(66, 24, 26, 66, 4)] + merlons(8, 29) + merlons(66, 29), {}),
        (DARK, [D("M40 90 V70 Q40 58 50 58 Q60 58 60 70 V90 Z")], DETAIL),
        (RED, [P((48, 4), (66, 10), (48, 16))], DETAIL),
    ]


@icon("tree")
def tree():
    return [
        (WOOD_D, [R(42, 58, 16, 34, 5)], {}),
        (GREEN, [C(50, 34, 26), C(28, 52, 20), C(72, 52, 20)], {}),
    ]


@icon("wand", sparkle=True)
def wand():
    return [
        (DARK, [L(18, 86, 60, 44, 11)], {}),
        (WHITE, [L(18, 86, 28, 76, 11)], DETAIL),
        (GOLD, [P(*star_pts(70, 30, 26, 12), round_=6)], {}),
    ]


@icon("shield")
def shield():
    return [
        (BLUE, [D("M50 6 L88 18 V46 Q88 78 50 94 Q12 78 12 46 V18 Z")], {}),
        (GOLD, [P(*star_pts(50, 48, 20, 9))], {"shade": False, "line": 6}),
    ]


@icon("lantern")
def lantern():
    return [
        (DARK, [S("M38 16 Q50 2 62 16", 6)], {}),
        (GOLD, [R(28, 26, 44, 56, 8)], FLAT),
        ("#FFF2A8", [R(36, 34, 28, 40, 6)], {"shade": False, "line": 5}),
        (DARK, [R(22, 16, 56, 12, 5), R(22, 80, 56, 12, 5)], {}),
    ]


@icon("binoculars")
def binoculars():
    return [
        (DARK, [R(14, 22, 28, 50, 10), R(58, 22, 28, 50, 10), R(38, 34, 24, 18, 5)], {}),
        (SKY, [C(28, 72, 16), C(72, 72, 16)], {}),
    ]


@icon("sword")
def sword():
    return [
        (SKY, [G("rotate(45 50 50)", P((43, 62), (43, 12), (50, 2), (57, 12), (57, 62), round_=3))], {}),
        (GOLD, [G("rotate(45 50 50)", R(30, 60, 40, 10, 4))], {}),
        (WOOD, [G("rotate(45 50 50)", R(45, 68, 10, 20, 3))], {}),
        (GOLD, [G("rotate(45 50 50)", C(50, 92, 6))], {}),
    ]


@icon("scissors")
def scissors():
    return [
        (GREY, [P((46, 60), (76, 6), (84, 12), (56, 64), round_=6)], {}),
        (RED, [S("M30 64 A13 13 0 1 0 30.1 64 Z", 9)], {}),
        (GREY, [P((54, 60), (24, 6), (16, 12), (44, 64), round_=6)], {}),
        (RED, [S("M70 64 A13 13 0 1 1 69.9 64 Z", 9)], {}),
        (DARK, [C(50, 58, 4)], NOLINE),
    ]


@icon("galaxy", sparkle=True)
def galaxy():
    return [
        (VIOLET, [C(50, 50, 40)], {}),
        ("#C7A4FF", [S("M50 50 m-4 0 a4 4 0 1 1 8 0 a10 10 0 1 1 -20 0 a18 18 0 1 1 36 0 a26 26 0 1 1 -48 4", 5)],
         NOLINE),
        (WHITE, [C(50, 50, 5)], NOLINE),
    ]


@icon("potion", sparkle=True)
def potion():
    return [
        (WOOD, [R(40, 4, 20, 14, 4)], {}),
        ("#C9EEFF", [R(38, 16, 24, 20, 4)], FLAT),
        (PURPLE, [D("M38 32 H62 Q90 50 82 76 Q76 94 50 94 Q24 94 18 76 Q10 50 38 32 Z")], {}),
    ]


@icon("gamepad")
def gamepad():
    return [
        (VIOLET, [D("M22 26 H78 Q94 26 96 46 L98 70 Q99 86 86 86 Q78 86 72 74 L68 66 H32 L28 74 Q22 86 14 86 Q1 86 2 70 L4 46 Q6 26 22 26 Z")], {}),
        (WHITE, [R(18, 44, 22, 8, 3), R(25, 37, 8, 22, 3)], DETAIL),
        (GOLD, [C(68, 42, 5.5)], DETAIL),
        (GREEN, [C(80, 52, 5.5)], DETAIL),
        (RED, [C(68, 60, 5.5)], DETAIL),
    ]


@icon("medal", sparkle=True)
def medal():
    return [
        (BLUE, [P((22, 4), (42, 4), (56, 40), (40, 46), round_=4)], {}),
        (RED, [P((78, 4), (58, 4), (44, 40), (60, 46), round_=4)], {}),
        (GOLD, [C(50, 64, 30)], {}),
        (GOLD_D, [P(*star_pts(50, 65, 16, 7.5), round_=3)], {"shade": False, "line": 5}),
    ]


@icon("vip", sparkle=True)
def vip():
    return [
        (GOLD, [P((8, 30), (28, 46), (50, 16), (72, 46), (92, 30), (84, 64), (16, 64), round_=8)], {}),
        (PURPLE, [R(4, 56, 92, 36, 12)], {}),
        (WHITE, [P((16, 64), (22, 64), (28, 80), (34, 64), (40, 64), (31, 86), (25, 86)),
                 R(44, 64, 7, 22, 2),
                 D("M56 64 H68 Q78 64 78 72 Q78 80 68 80 H63 V86 H56 Z M63 70 V74 H67 Q70 74 70 72 Q70 70 67 70 Z")],
         {"shade": False, "line": 5}),
    ]


# ---------------------------------------------------------------- flat colour layer icons (ADR-048)
# These icons are detailed drawings in flat colour layers (flat_icons.py). Their light and shade are in those colours, so the pack renderer draws them flat and without its camera (as the 3/4
# boxes); grade() moves each colour onto this pack's palette, and a gloss layer adds the pack's sheen and glints.
import colorsys  # noqa: E402

from flat_icons import FLAT_ICONS  # noqa: E402

_PALETTE = [GOLD, GOLD_D, ORANGE, RED, RED_D, PINK, GREEN, LIME, TEAL, BLUE, SKY, PURPLE, VIOLET, BROWN, WOOD, SKIN]


def _hsv(hexc):
    return colorsys.rgb_to_hsv(*(int(hexc[i:i + 2], 16) / 255 for i in (1, 3, 5)))


_PALETTE_HUES = [_hsv(c)[0] for c in _PALETTE]


def grade(hexc):
    """A layer colour in this pack's grading: the nearest palette hue, a little more saturation and brightness;
    greys and whites take the palette's cool blue tint."""
    h, s, v = _hsv(hexc)
    if s >= 0.12:
        h = min(_PALETTE_HUES, key=lambda p: min(abs(p - h), 1 - abs(p - h)))
        s, v = min(1, s * 1.18), min(1, v * 1.04)
    else:
        h, s = _hsv(GREY)[0], max(s, 0.06 + 0.1 * (1 - v))
    r, g, b = colorsys.hsv_to_rgb(h, s, v)
    return "#%02X%02X%02X" % (round(r * 255), round(g * 255), round(b * 255))


def _rgb_hex(h, s, v):
    r, g, b = colorsys.hsv_to_rgb(h, max(0.0, min(1.0, s)), max(0.0, min(1.0, v)))
    return "#%02X%02X%02X" % (round(r * 255), round(g * 255), round(b * 255))


def _swap_tone(hexc):
    """swap in the owner's colours (ADR-047): a red top arrow and a white bottom arrow, shades kept."""
    h, s, v = _hsv(hexc)
    if 0.45 < h < 0.75:
        return _rgb_hex(_hsv(RED)[0], s, v)
    r, g, b = (int(hexc[i:i + 2], 16) / 255 for i in (1, 3, 5))
    luma = 0.299 * r + 0.587 * g + 0.114 * b
    return _rgb_hex(_hsv(GREY)[0], 0.05, 0.78 + (luma - 0.55) * 0.9)


def _refresh_tone(hexc):
    """refresh's pink arrow in the pack's full saturation."""
    h, s, v = _hsv(hexc)
    return _rgb_hex(h, s * 1.7, v) if (h > 0.85 and s > 0.3) else hexc


_TONES = {"swap": _swap_tone, "refresh": _refresh_tone}


def _flat(name):
    def fn():
        tone = _TONES.get(name, lambda c: c)
        layers = [(tone(grade(color)), shapes, {"shade": False, "depth": 0}) for color, shapes in FLAT_ICONS[name]]
        if name != "trophy":  # the trophy's own highlight is gloss enough
            # The pack's sheen and glints over the whole drawing, so it shines like the pack's own icons.
            layers.append(("#FFFFFF", FLAT_ICONS[name][0][1], {"shade": False, "depth": 0, "gloss": True}))
        return layers
    return fn


for _name in FLAT_ICONS:
    ICONS[_name] = (_flat(_name), ICONS.get(_name, (None, False))[1])
    TILT.pop(_name, None)
    BOXED.add(_name)


def _trophy_flat():
    # The cup's "1", crisp, on a patch of the cup's own gold.
    return _flat("trophy")() + [
        (grade("#F1BD44"), [E(50, 42, 14, 15)], {"shade": False, "depth": 0}),
        (grade("#C96D39"), [glyph("1", 51, 42, 21)], {"shade": False, "depth": 0}),
    ]


ICONS["trophy"] = (_trophy_flat, ICONS["trophy"][1])
