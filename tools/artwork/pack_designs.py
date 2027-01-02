"""Turns the pictures of designs.py into the files of the store and the levels, and draws what needs no model: mic waves, plates and skies.

  /opt/bl/bin/python tools/artwork/pack_designs.py RENDERED [kind_name ...]

Writes server/artwork/own_<frame|entrance|bubble>_<level>.webp for the twenty levels, <frame|entrance|bubble>_<design>.webp for the ten designs of the store, and <banner|name_tag|mic_wave|background>_<name>.webp for the store.
Stretching: a bubble keeps its corners, see BUBBLE and SLICE_B; a name tag keeps its ends, see TAG and SLICE_T. The app uses the same numbers (features/membership/look.dart).
"""
import math
import os
import random
import sys
from multiprocessing import Pool

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from pack import SERVER, add, aura, behind, bloom, blur, load, picture, polar, shine, star, twinkles

TAU = math.tau
BUBBLE, SLICE_B = (300, 216), (120, 96, 180, 120)  # width, height; the part that stretches: left, top, right, bottom
TAG, SLICE_T = (300, 96), (130, 44, 200, 52)
STORE = ['blossom', 'lantern', 'truck', 'cricket', 'music', 'cat', 'honey', 'candy', 'neon', 'koi']
LEVELS = [f'{t}_{n}' for t in ('vip', 'svip') for n in range(1, 11)]
WAVES = ['ripple', 'equalizer', 'fire', 'lightning', 'petals', 'stars', 'hearts', 'hexagons', 'comets', 'spiral']
SKIES = ['palace', 'ocean', 'icevalley', 'rosegarden', 'galaxy', 'throne', 'moonlight', 'neoncity', 'sakura', 'lotuslake']

# design: colour of its light, what flies in its entrance, how its frame moves, bubble (shape, dark colour, second colour, rim)
G, S, B, R_ = (1, .72, .28), (.86, .90, .96), (.85, .48, .24), (1, .62, .50)
LOOK = {
    'vip_1': ((1, .60, .22), 'sparks', 'sweep', ('round', (52, 26, 12), (120, 62, 22), B)), 'vip_2': ((.35, .60, 1), 'sparks', 'glint', ('cut', (12, 20, 38), (44, 66, 104), S)),
    'vip_3': ((.25, .85, .95), 'bubbles', 'tide', ('wave', (4, 44, 58), (10, 112, 128), S)), 'vip_4': ((.40, 1, .45), 'leaves', 'breathe', ('leaf', (6, 42, 18), (22, 104, 46), G)),
    'vip_5': ((.55, .68, 1), 'stars', 'twinkle', ('moon', (14, 18, 58), (54, 66, 150), S)), 'vip_6': ((1, .22, .26), 'petals_red', 'breathe', ('scallop', (62, 4, 14), (150, 14, 34), G)),
    'vip_7': ((1, .42, .80), 'dust', 'flutter', ('drop', (72, 10, 58), (190, 48, 130), R_)), 'vip_8': ((.20, .95, .65), 'dust', 'tide', ('fan', (4, 48, 52), (28, 60, 150), G)),
    'vip_9': ((.70, .90, 1), 'snow', 'glint', ('shard', (24, 62, 92), (120, 176, 212), S)), 'vip_10': ((1, .45, .10), 'embers', 'fire', ('sun', (80, 16, 2), (206, 72, 8), G)),
    'svip_1': ((.86, .42, 1), 'petals_pink', 'breathe', ('petal', (46, 12, 84), (150, 50, 160), G)), 'svip_2': ((1, .74, .34), 'stars', 'twinkle', ('arch', (6, 20, 74), (30, 74, 172), G)),
    'svip_3': ((.30, 1, .45), 'dust', 'coil', ('scale', (2, 38, 16), (14, 100, 40), G)), 'svip_4': ((1, .30, .22), 'sparks', 'glint', ('shield', (56, 2, 8), (136, 10, 20), S)),
    'svip_5': ((1, .48, .66), 'hearts', 'beat', ('heart', (104, 14, 48), (226, 84, 128), R_)), 'svip_6': ((.40, .85, 1), 'stars', 'orbit', ('orbit', (6, 10, 40), (16, 84, 120), S)),
    'svip_7': ((1, .42, .60), 'embers', 'fire', ('wing', (62, 6, 70), (214, 54, 70), G)), 'svip_8': ((1, .32, .12), 'embers', 'coil', ('claw', (48, 2, 2), (150, 20, 6), G)),
    'svip_9': ((.80, .92, 1), 'feathers', 'sweep', ('gem', (52, 66, 92), (170, 194, 222), S)), 'svip_10': ((1, .80, .38), 'coins', 'royal', ('crown', (8, 6, 8), (70, 50, 14), G)),
    'blossom': ((1, .62, .76), 'petals_pink', 'breathe', ('blob', (96, 36, 58), (214, 124, 152), R_)), 'lantern': ((1, .70, .26), 'embers', 'twinkle', ('arch2', (4, 40, 26), (18, 92, 56), G)),
    'truck': ((1, .66, .20), 'confetti', 'rainbow', ('ticket', (120, 14, 24), (232, 120, 10), G)), 'cricket': ((.50, 1, .45), 'confetti', 'sweep', ('stitch', (6, 60, 26), (30, 122, 52), S)),
    'music': ((.78, .42, 1), 'notes', 'pulse', ('pill', (34, 8, 74), (112, 36, 196), S)), 'cat': ((1, .72, .76), 'hearts', 'beat', ('ears', (112, 52, 66), (222, 142, 152), R_)),
    'honey': ((1, .68, .12), 'dust', 'glint', ('hexa', (88, 40, 2), (214, 126, 8), G)), 'candy': ((1, .56, .72), 'confetti', 'rainbow', ('stripes', (140, 28, 70), (240, 118, 150), S)),
    'neon': ((.20, .80, 1), 'streaks', 'neon', ('glow', (8, 8, 24), (20, 24, 62), (.25, .85, 1))), 'koi': ((.40, .82, 1), 'bubbles', 'tide', ('ripple', (4, 34, 62), (18, 96, 132), G)),
}


def hue(h): return np.clip([abs((h * 6) % 6 - 3) - 1, 2 - abs((h * 6) % 6 - 2), 2 - abs((h * 6) % 6 - 4)], 0, 1).astype(np.float32)


def canvas(w, h): return np.zeros((h, w, 4), np.float32)


def rgba(im):
    a = np.asarray(im.convert('RGBA'), np.float32) / 255
    return np.dstack([a[..., :3] * a[..., 3:], a[..., 3]])


def over(top, under):
    """Both multiplied by their coverage."""
    return top + under * (1 - top[..., 3:])


def put(im, piece, cx, cy, turn=0., opacity=1.):
    """Lays a multiplied picture over [im] with its middle at cx, cy."""
    if turn:
        piece = rgba(picture(piece).rotate(turn, Image.BICUBIC, expand=True))
    h, w = piece.shape[:2]
    x, y = int(round(cx - w / 2)), int(round(cy - h / 2))
    x0, y0, x1, y1 = max(0, x), max(0, y), min(im.shape[1], x + w), min(im.shape[0], y + h)
    if x0 < x1 and y0 < y1:
        im[y0:y1, x0:x1] = over(piece[y0 - y:y1 - y, x0 - x:x1 - x] * opacity, im[y0:y1, x0:x1])
    return im


def scaled(im, w, h=None):
    return rgba(picture(im).resize((max(1, int(w)), max(1, int(h or w))), Image.LANCZOS))


def mini(src, name, size): return load(f'{src}/mini_{name}.png', size)


def write(name, frames, ms, quality=74, loop=0):
    first, *rest = [picture(f) for f in frames]
    if name.split('_', 1)[1] in LEVELS:
        name = f'own_{name}'  # the first set, frame_vip_1 and so on, keeps its names
    path = f'{SERVER}/{name}.webp'
    if rest:
        first.save(path, save_all=True, append_images=rest, duration=ms, loop=loop, quality=quality, alpha_quality=80, method=4, minimize_size=False, kmax=30, allow_mixed=False)
    else:
        first.save(path, quality=quality, method=6)
    return path


# ------------------------------------------------------------------------------------------------ what flies through an entrance

def shape_of(kind, size):
    """One particle, drawn large and made small."""
    k, big = 4, Image.new('RGBA', (size * 4, size * 4))
    d, s = ImageDraw.Draw(big), size * 4
    def poly(p, c): d.polygon([(s / 2 + x * s / 2, s / 2 - y * s / 2) for x, y in p], fill=c)
    if kind.startswith('petals'):
        c = {'petals_red': (205, 14, 32, 255), 'petals_pink': (255, 170, 198, 255)}[kind]
        poly([(.55 * math.sin(math.pi * t) * (1 - .3 * t) * q, -.9 + 1.8 * t - (.22 if t > .97 else 0)) for q, r in ((1, range(21)), (-1, range(20, -1, -1))) for t in [i / 20 for i in r]], c)
    elif kind == 'leaves':
        poly([(.42 * math.sin(math.pi * t) * q, -.9 + 1.8 * t) for q, r in ((1, range(21)), (-1, range(20, -1, -1))) for t in [i / 20 for i in r]], (60, 170, 70, 255))
        d.line([(s / 2, s * .1), (s / 2, s * .92)], fill=(220, 190, 90, 255), width=max(1, s // 26))
    elif kind == 'hearts':
        poly([(math.sin(t) ** 3 * .9, (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)) / 17) for t in [TAU * i / 40 for i in range(40)]], (255, 74, 124, 255))
    elif kind == 'feathers':
        poly([(.24 * math.sin(math.pi * t) ** .6 * q + .15 * t * t, -.95 + 1.9 * t) for q, r in ((1, range(21)), (-1, range(20, -1, -1))) for t in [i / 20 for i in r]], (240, 246, 255, 235))
    elif kind == 'coins':
        d.ellipse([s * .08, s * .08, s * .92, s * .92], fill=(214, 140, 22, 255))
        d.ellipse([s * .16, s * .16, s * .84, s * .84], fill=(255, 208, 84, 255))
        poly([(.34 * (1 if i % 2 == 0 else .42) * math.cos(TAU * i / 10 + math.pi / 2), .34 * (1 if i % 2 == 0 else .42) * math.sin(TAU * i / 10 + math.pi / 2)) for i in range(10)], (200, 124, 14, 255))
    elif kind == 'notes':
        d.ellipse([s * .12, s * .62, s * .44, s * .88], fill=(236, 200, 255, 255))
        d.line([(s * .42, s * .74), (s * .42, s * .10)], fill=(236, 200, 255, 255), width=s // 12)
        poly([(-.16, .8), (.45, .35), (.45, .05), (-.16, .45)], (236, 200, 255, 255))
    elif kind == 'bubbles':
        d.ellipse([s * .06, s * .06, s * .94, s * .94], fill=(140, 225, 255, 46), outline=(200, 245, 255, 220), width=s // 18)
        d.ellipse([s * .24, s * .20, s * .40, s * .34], fill=(255, 255, 255, 235))
    elif kind == 'snow':
        for i in range(6):
            a = TAU * i / 6
            d.line([(s / 2, s / 2), (s / 2 + s * .44 * math.cos(a), s / 2 + s * .44 * math.sin(a))], fill=(235, 248, 255, 255), width=s // 14)
            for q in (-.5, .5):
                x, y = s / 2 + s * .28 * math.cos(a), s / 2 + s * .28 * math.sin(a)
                d.line([(x, y), (x + s * .13 * math.cos(a + q), y + s * .13 * math.sin(a + q))], fill=(235, 248, 255, 255), width=s // 18)
    else:
        d.rectangle([s * .2, s * .3, s * .8, s * .7], fill=(255, 255, 255, 255))
    return rgba(big.resize((size, size), Image.LANCZOS))


FALL = {'petals_red', 'petals_pink', 'leaves', 'feathers', 'coins', 'confetti', 'snow'}


def flying(kind, size, count, rnd):
    """Returns draw(im, t), t from 0 to 1."""
    bits = [(rnd.random(), rnd.random(), rnd.uniform(.5, 1), rnd.uniform(0, 360), rnd.uniform(-1, 1), rnd.random()) for _ in range(count)]
    if kind in ('sparks', 'dust', 'stars', 'embers', 'streaks'):
        color = {'sparks': (1, .86, .55), 'dust': (1, .92, .70), 'stars': (1, .97, .90), 'embers': (1, .50, .14), 'streaks': (.35, .85, 1)}[kind]
        def draw(im, t):
            light = np.zeros((*im.shape[:2], 3), np.float32)
            yy, xx = np.mgrid[:im.shape[0], :im.shape[1]].astype(np.float32) / size
            for x, y, s, a, w, late in bits:
                u = (t * (1.2 if kind != 'stars' else .8) + late) % 1
                glow = math.sin(math.pi * u) ** 1.2
                if kind == 'stars':
                    light += star(size, x, y, .035 + .05 * s, glow, color)
                    continue
                if kind == 'sparks':  # out of the middle
                    b, r = math.radians(a), .12 + .50 * u ** .6
                    px, py = .5 + r * math.cos(b), .52 + r * math.sin(b) + .10 * u * u
                elif kind == 'streaks':
                    px, py = (1.2 - 1.4 * u), y
                else:
                    px, py = x + .06 * math.sin(6 * u + a), (1.02 - 1.0 * u) if kind == 'embers' else y - .18 * u
                rad = .0055 * s + .003
                ex = rad * (9 if kind == 'streaks' else 1)
                light += (np.exp(-((xx - px) / ex) ** 2 - ((yy - py) / rad) ** 2) * glow * 1.5)[..., None] * np.array(color, np.float32)
                light += (np.exp(-(((xx - px) / ex) ** 2 + ((yy - py) / rad) ** 2) / 14) * glow * .28)[..., None] * np.array(color, np.float32)
            return add(im, np.clip(light, 0, 1))
        return draw
    art = [shape_of(kind, max(8, int(size * (.035 + .045 * b[2])))) for b in bits]
    if kind == 'confetti':
        for i, a in enumerate(art):
            a[..., :3] *= hue(i * .381 % 1) * .85 + .15
    def draw(im, t):
        for (x, y, s, a, w, late), piece in zip(bits, art):
            u = (t * 1.05 + late) % 1
            py = (-.06 + 1.12 * u) if kind in FALL else (1.06 - 1.12 * u)
            px, flat = x + .07 * math.sin(7 * u + a), .35 + .65 * abs(math.cos(9 * u * (1 + s) + a))
            piece2 = scaled(piece, piece.shape[1] * (flat if kind in FALL and kind not in ('snow',) else 1), piece.shape[0])
            put(im, piece2, px * size, py * size, a + 260 * w * u, min(1, 6 * u, 6 * (1 - u)))
        return im
    return draw


# ------------------------------------------------------------------------------------------------ frames and entrances

def frame(src, name):
    N, F, color = 256, 24, np.array(LOOK[name][0], np.float32)
    how, rnd = LOOK[name][2], random.Random(name)
    f = load(f'{src}/frame_{name}.png', N)
    r, a = polar(N)
    yy, xx = np.mgrid[:N, :N] / N
    lum, solid = f[..., :3].max(-1), f[..., 3:]
    spots, out = twinkles(f, 9 if name.startswith('svip') else 6, rnd, F), []
    noise = blur(np.random.default_rng(5).random((N, N, 3)), 7)[..., 0]
    noise = (noise - noise.mean()) / (noise.std() + 1e-6)
    for i in range(F):
        t, w = i / F, TAU * i / F
        gain, extra, im = np.ones((N, N), np.float32), 0., f
        ang = lambda c, k: np.exp((np.cos(a - c) - 1) * k)
        if how == 'sweep': gain = .94 + .7 * ang(-w, 14) + .4 * ang(-w + math.pi, 14)
        elif how == 'glint': gain = .95 + 1.1 * np.exp(-(((xx + yy * .55) - (t * 2.4 - .4)) / .05) ** 2)  # a bright bar passes over it
        elif how == 'tide': gain = 1 + .38 * np.sin(yy * 11 - 2 * w + 2 * np.abs(xx - .5))
        elif how == 'breathe': gain, extra = np.full((N, N), 1 + .13 * math.sin(w), np.float32), .16 + .16 * math.sin(w)
        elif how == 'twinkle': gain = 1 + .12 * np.sin(a * 7 + w) * np.sin(a * 5 - w)
        elif how == 'flutter': gain = 1 + .32 * np.sin(4 * a + 2 * w + 5 * r)
        elif how == 'fire': gain, extra = 1.02 + .20 * np.sin(noise * 2.6 + 3 * w) + .14 * np.sin(noise * 4 - 5 * w), .22 + .08 * math.sin(3 * w)
        elif how == 'coil': gain = .92 + .55 * np.exp(-((((a / TAU + .75) % 1 - t + .5) % 1 - .5) / .09) ** 2) + .16 * np.sin(20 * a - 4 * w)
        elif how == 'beat':
            q = max(0, math.sin(2 * w)) ** 4
            gain, extra = np.full((N, N), 1 + .16 * q, np.float32), .08 + .36 * q
        elif how == 'orbit': gain = .95 + .6 * ang(-w, 30) + .6 * ang(w * 2 + 1, 40)
        elif how == 'royal': gain, extra = .96 + .55 * sum(ang(-w / 3 + TAU * j / 3, 40) for j in range(3)), .20 + .08 * math.sin(2 * w)
        elif how == 'pulse': gain = 1 + .35 * np.sin(r * 26 - 3 * w)
        elif how == 'rainbow': pass
        elif how == 'neon': gain, extra = 1 + .22 * np.sin(3 * a - 2 * w) + (.25 if i in (5, 15) else 0), .34
        lit = f.copy()
        body = f[..., :3] * gain[..., None] + (f[..., :3] ** 2) * np.clip(gain - 1, 0, 1)[..., None] * .5
        if how == 'rainbow':
            tint = np.stack([.5 + .5 * np.cos(2 * a - w * 1 - c) for c in (0, 2.1, 4.2)], -1)
            body = f[..., :3] * (.94 + .30 * tint)
        lit[..., :3] = np.minimum(np.clip(body, 0, 1), solid)
        lit = bloom(lit, 4, .42)
        if isinstance(extra, float) and extra > 0:
            lit = behind(lit, blur(np.repeat(solid, 3, -1), 7) * color * extra)
        out.append(shine(lit, spots, i, F))
    write(f'frame_{name}', out, 95 if how not in ('fire', 'beat', 'neon') else 75, 44)


def entrance(src, name):
    N, color = 352, np.array(LOOK[name][0], np.float32)
    rich = name.startswith('svip')
    F, rnd = (48 if rich else 32), random.Random(name)
    fly = flying(LOOK[name][1], N, (26 if rich else 16) + (int(name.split('_')[1]) if '_' in name else 4), rnd)
    out, late = [], []
    for i in range(F):
        t = i / (F - 1)
        im = bloom(load(f'{src}/hero_{name}_{i:02}.png', N), 6, .42)
        d = np.minimum(np.arange(N), np.arange(N)[::-1])
        im = im * np.clip(np.minimum.outer(d, d) / (N * .05), 0, 1)[..., None]
        burst = .34 + (.75 if rich else .5) * math.exp(-((t - .30) / .14) ** 2)
        light = aura(N, color, burst, t * 4, 7 if rich else 0)
        if rich:
            light = light + aura(N, (1, .80, .42), burst * .55, -t * 3, 11)
            r, _ = polar(N)
            for at in (.12, .34):  # rings of light run outwards
                q = (t - at) / .32
                if 0 < q < 1:
                    light = light + (np.exp(-((r - q * 1.05) / .022) ** 2) * (1 - q) * .7)[..., None] * color
        im = behind(im, np.clip(light, 0, 1))
        im = fly(im, t)
        if i == int(F * .6):
            late = [(x, y, rnd.randrange(F), .10) for x, y, _, _ in twinkles(im, 9 if rich else 5, rnd, F)]
        im = shine(im, late, i, F)
        out.append(im * (min(1, t / .06) * min(1, (1 - t) / .09)))
    write(f'entrance_{name}', out, 78, 46)


# ------------------------------------------------------------------------------------------------ plates: bubbles and name tags

def outline(shape, w, h, m):
    """The mask of a plate, four times as large. m: the margin left for ornaments."""
    k = 4
    im = Image.new('L', (w * k, h * k))
    d = ImageDraw.Draw(im)
    x0, y0, x1, y1 = [v * k for v in (m, m, w - m, h - m)]
    s = (y1 - y0)
    def rounded(r, **q): d.rounded_rectangle([x0, y0, x1, y1], r * k, 255, **q)
    c = {'cut': 24, 'shard': 34, 'hexa': 30, 'shield': 20, 'glow': 22, 'gem': 28}.get(shape, 0) * k
    def corners(f):  # f draws one corner, given its place and which way is inwards
        for x, sx in ((x0, 1), (x1, -1)):
            for y, sy in ((y0, 1), (y1, -1)):
                f(x, y, sx, sy)
    if c:
        n = [c, c, c, c]
        if shape == 'shard': n = [c, c // 4, c, c // 4]
        if shape == 'shield': n = [c // 3, c // 3, int(c * 1.7), int(c * 1.7)]
        d.polygon([(x0 + n[0], y0), (x1 - n[1], y0), (x1, y0 + n[1]), (x1, y1 - n[2]), (x1 - n[2], y1), (x0 + n[3], y1), (x0, y1 - n[3]), (x0, y0 + n[0])], 255)
    elif shape in ('scallop', 'arch', 'arch2', 'ticket', 'crown'):  # corners bitten out, or pointed
        rounded(3)
        r = {'scallop': 17, 'arch': 24, 'arch2': 20, 'ticket': 13, 'crown': 16}[shape] * k
        corners(lambda x, y, sx, sy: d.ellipse([x - r, y - r, x + r, y + r], 0))
        if shape in ('arch', 'crown'): corners(lambda x, y, sx, sy: d.ellipse([x + sx * r * .30 - r * .42, y + sy * r * .30 - r * .42, x + sx * r * .30 + r * .42, y + sy * r * .30 + r * .42], 255))
        if shape == 'ticket':
            corners(lambda x, y, sx, sy: d.ellipse([x - 6 * k, y + sy * 26 * k - 6 * k, x + 6 * k, y + sy * 26 * k + 6 * k], 0))
    elif shape in ('petal', 'fan', 'wave', 'blob', 'ears', 'heart', 'claw', 'wing', 'sun'):  # corners that grow outwards
        rounded({'blob': 40, 'heart': 44}.get(shape, 26))
        if shape in ('petal', 'blob', 'heart'):
            r = 21 * k
            corners(lambda x, y, sx, sy: [d.ellipse([x + sx * a * k - r, y + sy * b * k - r, x + sx * a * k + r, y + sy * b * k + r], 255) for a, b in (((13, 22), (30, 13)) if shape != 'heart' else ((20, 17),))])
        elif shape in ('fan', 'sun', 'claw', 'wing'):
            n, l = {'fan': (5, 15), 'sun': (7, 13), 'claw': (3, 20), 'wing': (4, 19)}[shape]
            def spikes(x, y, sx, sy):
                cx, cy, r = x + sx * 26 * k, y + sy * 26 * k, 25 * k
                for i in range(n):
                    a, w_ = (i + .5) / n * math.pi / 2, math.pi / 4 / n * (1. if shape != 'claw' else .8)
                    b = a + (.28 if shape in ('claw', 'wing') else 0)
                    p = [(cx - sx * r * math.cos(a - w_), cy - sy * r * math.sin(a - w_)), (cx - sx * (r + l * k * (.75 if i % 2 else 1)) * math.cos(b), cy - sy * (r + l * k * (.75 if i % 2 else 1)) * math.sin(b)), (cx - sx * r * math.cos(a + w_), cy - sy * r * math.sin(a + w_))]
                    if shape == 'fan':
                        q = (r + 5 * k)
                        d.ellipse([cx - sx * q * math.cos(a) - 9 * k, cy - sy * q * math.sin(a) - 9 * k, cx - sx * q * math.cos(a) + 9 * k, cy - sy * q * math.sin(a) + 9 * k], 255)
                    else:
                        d.polygon(p, 255)
            corners(spikes)
        elif shape == 'wave':  # a small curl on each corner
            corners(lambda x, y, sx, sy: [d.ellipse([x + sx * q * k - r * k, y + sy * p * k - r * k, x + sx * q * k + r * k, y + sy * p * k + r * k], 255) for q, p, r in ((7, 7, 13), (24, 4, 8), (4, 24, 8), (38, 2, 5), (2, 36, 5))])
        elif shape == 'ears':
            for x, sx in ((x0, 1), (x1, -1)):
                d.polygon([(x + sx * 4 * k, y0 + 22 * k), (x + sx * 12 * k, y0 - 16 * k), (x + sx * 40 * k, y0 + 3 * k)], 255)
    elif shape == 'leaf':
        r = 44
        d.rounded_rectangle([x0, y0, x1, y1], r * k, 255, corners=(True, False, True, False))
    elif shape == 'drop':
        d.rounded_rectangle([x0, y0, x1, y1], 46 * k, 255, corners=(False, True, True, True))
    elif shape in ('pill', 'ripple', 'orbit'):
        rounded(min(48, s // (2 * k)))
    elif shape == 'moon':
        rounded(30)
        d.ellipse([x0 - 16 * k, y0 - 16 * k, x0 + 18 * k, y0 + 18 * k], 0)
    else:
        rounded({'stitch': 18, 'stripes': 34, 'scale': 24}.get(shape, 28))
    return im


def plate(name, w, h, m, rim=6.):
    """A raised metal edge round a coloured enamel, lit from the upper left."""
    shape, c1, c2, metal = LOOK[name][3]
    big = outline(shape, w, h, m)
    k = 4
    def at(im): return np.asarray(im.resize((w, h), Image.LANCZOS), np.float32) / 255
    mask = at(big)
    def shrunk(px):
        im = big
        for _ in range(2): im = im.filter(ImageFilter.MinFilter(max(3, int(px * k / 2) // 2 * 2 + 1)))
        return im
    inner_big = shrunk(rim)
    inner = at(inner_big)
    height = at(big.filter(ImageFilter.GaussianBlur(rim * k * .42))) - at(inner_big.filter(ImageFilter.GaussianBlur(rim * k * .42)))
    gy, gx = np.gradient(height)
    lit = -(gx * .62 + gy * .78) * 9
    ramp = np.clip(.52 + lit * .62, 0, 1)
    metal = np.array(metal, np.float32)
    m_rgb = np.clip(metal * (.22 + 1.05 * ramp[..., None]) + np.clip(ramp - .74, 0, 1)[..., None] * 1.9, 0, 1)
    yy, xx = np.mgrid[:h, :w].astype(np.float32)
    # Colours change from top to bottom and only near the corners from side to side, so the middle can be stretched.
    v = np.clip((yy - m) / (h - 2 * m), 0, 1)
    fill = (np.array(c2, np.float32) * (1 - v[..., None]) ** 1.5 + np.array(c1, np.float32) * (1 - (1 - v[..., None]) ** 1.5)) / 255
    L, T, R, B_ = SLICE_B if h > 120 else SLICE_T
    edge = np.clip(np.maximum(L - xx, xx - R) / (L - m), 0, 1) * np.clip(np.maximum(T - yy, yy - B_) / max(1, T - m), 0, 1)  # 1 in the corners, 0 where it stretches
    pat = {
        'scale': np.abs(np.sin(xx * .30) * np.sin(yy * .30)), 'hexa': (np.abs(np.sin(xx * .22)) * np.abs(np.sin(yy * .25 + xx * .11)) > .55), 'stripes': (((xx + yy) % 26) < 13), 'ticket': (((xx - yy) % 18) < 5), 'orbit': (np.abs(np.hypot(xx - w, yy) % 22 - 11) < 1.2),
        'ripple': (np.abs(np.hypot(xx, yy - h) % 18 - 9) < 1.3), 'wave': np.sin(yy * .5 + np.sin(xx * .16) * 2) > .55, 'fan': (np.abs(np.hypot((xx % 26) - 13, (yy % 22)) - 11) < 1.4), 'arch': (np.abs((xx + yy) % 24 - 12) < 1) | (np.abs((xx - yy) % 24 - 12) < 1), 'gem': (((xx * .8 + yy) % 30) < 13),
        'crown': (np.abs((xx + yy) % 20 - 10) < 1) | (np.abs((xx - yy) % 20 - 10) < 1), 'glow': ((xx % 15) < 1) | ((yy % 15) < 1),
    }.get(shape)
    if pat is not None:
        fill = fill * (1 + .55 * (pat.astype(np.float32) * edge)[..., None])
    gloss = np.clip(1 - (yy - m) / (h * .30), 0, 1) ** 2 * .20
    fill = np.clip(fill + gloss[..., None], 0, 1)
    shade = np.clip(inner - at(inner_big.filter(ImageFilter.GaussianBlur(rim * k * .9))), 0, 1)
    fill = fill * (1 - .75 * shade[..., None])
    rgb = m_rgb * (1 - inner[..., None]) + fill * inner[..., None]
    if shape == 'stitch':
        dash = (((xx + yy) % 12) < 7) & (np.abs(at(shrunk(rim * 2.2)) - .5) < .4)
        rgb = np.where(dash[..., None], .92, rgb)
    im = np.dstack([rgb * mask[..., None], mask])
    shadow = blur(np.repeat(mask[..., None], 3, -1), 5)[..., :1]
    im = over(im, np.dstack([np.zeros((h, w, 3), np.float32), shadow[..., 0] * .45]))
    if shape == 'glow':
        im = behind(im, blur(np.repeat((mask * (1 - inner))[..., None], 3, -1), 6) * np.array((.25, .85, 1), np.float32) * 1.4)
    return im, mask, inner


# where the ornaments of a bubble sit: (corner, size, turn) with corners 0 upper right, 1 lower left, 2 upper left, 3 lower right
SPOTS = [((0, 84, 0), (1, 44, 0)), ((2, 80, 12),), ((0, 78, -14), (2, 50, 14)), ((1, 82, 0), (0, 50, 20)), ((2, 86, 0),), ((0, 82, 0), (1, 56, 0), (3, 40, 30)), ((2, 74, 18), (3, 58, -18))]


def bubble(src, name):
    w, h = BUBBLE
    base, mask, inner = plate(name, w, h, 26, 5.)
    order = list(LOOK).index(name)
    for corner, size, turn in SPOTS[order % len(SPOTS)]:
        x, y = {0: (w - 48, 44), 1: (48, h - 44), 2: (48, 44), 3: (w - 48, h - 44)}[corner]
        piece = mini(src, name, size)
        put(base, np.dstack([np.zeros_like(piece[..., :3]), blur(np.repeat(piece[..., 3:], 3, -1), 3)[..., 0]]), x + 2, y + 4, turn, .5)
        put(base, piece, x, y, turn)
    animate(f'bubble_{name}', base, mask, inner, name, w, h)


def animate(file, base, mask, inner, name, w, h, F=16, ms=110):
    """Light on the ornaments and along the corners. The part that stretches stays still, or the stretching would show."""
    L, T, R, B_ = SLICE_B if h > 120 else SLICE_T
    yy, xx = np.mgrid[:h, :w].astype(np.float32)
    free = np.clip(np.maximum(L - xx, xx - R) / 24, 0, 1) if h <= 120 else np.clip(np.maximum(L - xx, xx - R) / 24, 0, 1) * np.clip(np.maximum(T - yy, yy - B_) / 18, 0, 1)
    rnd, out = random.Random(name), []
    q = max(w, h)
    square = np.zeros((q, q, 4), np.float32)
    square[:h, :w] = base * free[..., None]
    spots = twinkles(square, 7, rnd, F)
    for i in range(F):
        t = i / F
        bar = np.exp(-(((xx + yy * .7) / (w + h * .7) - (t * 1.7 - .35)) / .05) ** 2) * free
        im = base.copy()
        im[..., :3] = np.minimum(np.clip(im[..., :3] * (1 + .55 * bar[..., None]) + im[..., 3:] * bar[..., None] * .10, 0, 1), im[..., 3:])
        light = np.zeros((q, q, 3), np.float32)
        for x, y, at, r in spots:
            d = min((i - at) % F, (at - i) % F)
            if d < 3:
                light = light + star(q, x, y, r * (1.1 - d * .2), 1 - d / 3)
        im = add(im, np.clip(light[:h, :w] * free[..., None], 0, 1))
        out.append(im)
    write(file, out, ms, 62)


def name_tag(src, name):
    w, h = TAG
    base, mask, inner = plate(name, w, h, 14, 4.)
    side = STORE.index(name) % 2
    piece = mini(src, name, 84)
    put(base, piece, 46 if side == 0 else w - 46, h / 2, 0)
    if STORE.index(name) % 3 == 0:
        put(base, mini(src, name, 42), w - 34 if side == 0 else 34, h / 2, -12)
    animate(f'name_tag_{name}', base, mask, inner, name, w, h)


# ------------------------------------------------------------------------------------------------ banners and rooms

def grad(w, h, stops):
    """Colours from top to bottom: (place, colour)."""
    y = np.linspace(0, 1, h)
    c = np.stack([np.interp(y, [s[0] for s in stops], [s[1][i] / 255 for s in stops]) for i in range(3)], -1)
    im = np.dstack([np.repeat(c[:, None], w, 1), np.ones((h, w))]).astype(np.float32)
    im[..., :3] += (np.random.default_rng(1).random((h, w, 1)) - .5) / 180  # no stripes in the dark
    return np.clip(im, 0, 1)


def light(im, cx, cy, r, color, power=1., soft=2.):
    h, w = im.shape[:2]
    y, x = np.mgrid[:h, :w].astype(np.float32)
    d = np.hypot(x - cx, y - cy) / r
    im[..., :3] = np.clip(im[..., :3] + (np.exp(-d ** soft) * power)[..., None] * np.array(color, np.float32), 0, 1)
    return im


def bokeh(im, rnd, n, color, r=(4, 26), y=(0, 1), power=.22):
    h, w = im.shape[:2]
    over_ = Image.new('RGB', (w, h))
    layer = np.zeros((h, w, 3), np.float32)
    for _ in range(n):
        q, one = rnd.uniform(*r), Image.new('L', (w, h))
        cx, cy = rnd.uniform(0, w), rnd.uniform(y[0] * h, y[1] * h)
        ImageDraw.Draw(one).ellipse([cx - q, cy - q, cx + q, cy + q], fill=int(255 * rnd.uniform(.3, 1)))
        layer += (np.asarray(one, np.float32) / 255 * power)[..., None] * np.array(color, np.float32)
    im[..., :3] = np.clip(im[..., :3] + blur(np.clip(layer, 0, 1), 1.6), 0, 1)
    return im


def hero(src, name, size, back=6):
    files = sorted(f for f in os.listdir(src) if f.startswith(f'hero_{name}_'))
    return bloom(load(f'{src}/{files[-1 - back]}', size), 6, .4)


def banner(src, name):
    """Behind the name on a profile: free on the left, the piece on the right."""
    w, h, F = 690, 230, 16
    color, c1, c2 = np.array(LOOK[name][0], np.float32), LOOK[name][3][1], LOOK[name][3][2]
    rnd = random.Random(name)
    base = grad(w, h, [(0, tuple(int(c * .9) for c in c2)), (.55, tuple(int((a + b) / 2.2) for a, b in zip(c1, c2))), (1, c1)])
    light(base, w * .79, h * .5, h * .85, color, .62)
    kind = STORE.index(name) % 5
    y, x = np.mgrid[:h, :w].astype(np.float32)
    a = np.arctan2(y - h * .55, x - w * .79)
    if kind == 0: base[..., :3] = np.clip(base[..., :3] * (1 + .22 * np.cos(a * 16)[..., None]), 0, 1)
    if kind == 1: base[..., :3] = np.clip(base[..., :3] + (np.abs(np.hypot(x - w * .79, y - h * .55) % 34 - 17) < 1)[..., None] * color * .28, 0, 1)
    if kind == 2: base[..., :3] = np.clip(base[..., :3] * (1 + .20 * (((x + y) % 64) < 32)[..., None]), 0, 1)
    if kind == 3: base[..., :3] = np.clip(base[..., :3] + np.clip(np.sin(y * .10 + np.sin(x * .02) * 2.4) - .7, 0, 1)[..., None] * color * .7, 0, 1)
    bokeh(base, rnd, 34, color, (3, 20))
    for i in range(7):
        s = rnd.choice((34, 46, 60))
        put(base, mini(src, name, s), rnd.uniform(20, w * .56), rnd.uniform(18, h - 18), rnd.uniform(-30, 30), .34)
    put(base, hero(src, name, 262), w * .79, h * .52)
    base[..., 3] = 1
    # a double gold line along the edge
    for q, p in ((5, .9), (9, .35)):
        line = np.zeros((h, w), np.float32)
        line[q:h - q, q:w - q] = 1
        line[q + 2:h - q - 2, q + 2:w - q - 2] = 0
        base[..., :3] = base[..., :3] * (1 - line[..., None] * p) + line[..., None] * p * np.array((1, .80, .42), np.float32)
    square = np.zeros((w, w, 4), np.float32)
    square[:h] = base
    dim = square.copy()
    spots, out = twinkles(dim, 12, rnd, F), []
    for i in range(F):
        bar = np.exp(-(((x + y * .6) / (w + h * .6) - (i / F * 1.5 - .25)) / .045) ** 2)
        im = base.copy()
        im[..., :3] = np.clip(im[..., :3] * (1 + .30 * bar[..., None]) + .05 * bar[..., None], 0, 1)
        l = np.zeros((w, w, 3), np.float32)
        for px, py, at, r in spots:
            d = min((i - at) % F, (at - i) % F)
            if d < 3: l = l + star(w, px, py, r * .8, 1 - d / 3)
        out.append(add(im, np.clip(l[:h], 0, 1)))
    write(f'banner_{name}', out, 110, 68)


def hills(im, rnd, base, rough, color, seed_scale=3):
    h, w = im.shape[:2]
    x = np.arange(w)
    y = np.full(w, base * h, np.float32)
    for k in range(1, 7):
        y += rough * h / k ** 1.3 * np.sin(x / w * TAU * k * rnd.uniform(.4, 1.1) * seed_scale / 3 + rnd.uniform(0, 6))
    under = (np.mgrid[:h, :w][0] - y[None]) / 2
    a = np.clip(under + .5, 0, 1)[..., None]
    fade = np.clip(1 - np.maximum(0, under * 2) / (h * .4), .45, 1)[..., None]
    im[..., :3] = im[..., :3] * (1 - a) + a * np.array(color, np.float32) / 255 * fade
    return im


def skyful(im, rnd, n, top=0., bottom=.6, big=6):
    h, w = im.shape[:2]
    l = np.zeros((h, w, 3), np.float32)
    for i in range(n):
        x, y, p = rnd.randrange(w), int(rnd.uniform(top, bottom) * h), rnd.uniform(.3, 1)
        l[min(h - 1, y), x] += p * 2.4
        l[min(h - 1, y + 1), x] += p
    im = add(im, np.clip(l + blur(np.clip(l, 0, 1), 1) * 2, 0, 1))
    for i in range(big):
        s = 90
        q = star(s, .5, .5, .5, rnd.uniform(.5, .9))
        x, y = rnd.randrange(0, w - s), int(rnd.uniform(top, bottom) * (h - s))
        im[y:y + s, x:x + s] = add(im[y:y + s, x:x + s], q)
    im[..., 3] = 1
    return im


def mirror(im, y, depth=.42):
    """Below y the picture shows its own reflection in still water."""
    h, w = im.shape[:2]
    k = h - y
    up = im[max(0, y - k):y][::-1]
    rows = np.arange(len(up))
    shift = (np.sin(rows * .35) * rows * .012 + np.sin(rows * .09) * 3).astype(int)
    r = np.stack([np.roll(up[i], shift[i], 0) for i in rows])
    fade = np.linspace(1, .25, len(up))[:, None, None]
    im[y:y + len(up), :, :3] = im[y:y + len(up), :, :3] * (1 - depth) + r[..., :3] * depth * fade
    return im


def background(src, name):
    w, h, rnd = 720, 1280, random.Random(name)
    if name == 'palace':
        im = skyful(grad(w, h, [(0, (8, 10, 44)), (.45, (44, 28, 96)), (.68, (150, 78, 90)), (.72, (26, 18, 60)), (1, (8, 8, 30))]), rnd, 220, 0, .5)
        light(im, 360, 700, 420, (1, .62, .28), .55)
        put(im, hero(src, 'svip_2', 760), 360, 640)
        mirror(im, 905, .6)
    elif name == 'ocean':
        im = skyful(grad(w, h, [(0, (6, 22, 60)), (.42, (22, 86, 132)), (.6, (238, 160, 104)), (.62, (10, 74, 98)), (1, (2, 20, 40))]), rnd, 120, 0, .35)
        light(im, 500, 760, 220, (1, .72, .40), .9)
        put(im, hero(src, 'vip_3', 780), 360, 760)
        im = over(grad(w, h, [(0, (4, 60, 84)), (1, (2, 20, 40))]) * np.clip((np.mgrid[:h, :w][0] - 1040) / 70, 0, 1)[..., None].astype(np.float32), im)
        put(im, mini(src, 'vip_3', 130), 120, 1150, 16)
        put(im, mini(src, 'vip_3', 90), 610, 1200, -20)
    elif name == 'icevalley':
        im = skyful(grad(w, h, [(0, (6, 14, 48)), (.4, (24, 72, 120)), (.7, (136, 196, 220)), (1, (30, 78, 116))]), rnd, 240, 0, .5)
        y, x = np.mgrid[:h, :w].astype(np.float32)
        for q, c in ((0, (.2, 1, .7)), (2., (.5, .5, 1))):  # northern lights
            band_ = np.exp(-((y - 250 - 70 * np.sin(x * .009 + q) - 40 * q) / 80) ** 2) * (.6 + .4 * np.sin(x * .05 + 3 * np.sin(x * .01 + q)))
            im[..., :3] = np.clip(im[..., :3] + band_[..., None] * np.array(c, np.float32) * .42, 0, 1)
        for b, c in ((.56, (92, 146, 182)), (.64, (62, 112, 152)), (.73, (34, 78, 120))): hills(im, rnd, b, .055, c, 7)
        put(im, hero(src, 'vip_9', 800, 2), 360, 900)
    elif name == 'rosegarden':
        im = grad(w, h, [(0, (40, 6, 28)), (.5, (112, 16, 44)), (1, (26, 4, 16))])
        light(im, 360, 420, 460, (1, .45, .42), .42)
        bokeh(im, rnd, 60, (1, .55, .5), (6, 40), (0, .8), .12)
        for i in range(34):
            s = rnd.choice((90, 120, 160, 210))
            e = rnd.random()
            put(im, mini(src, 'vip_6', s), rnd.uniform(-10, w + 10), h - abs(rnd.gauss(0, 120)) - 10 + s * .1 if e < .62 else rnd.uniform(0, h * .16), rnd.uniform(0, 360), 1 if e < .62 else .8)
        for _ in range(26): put(im, shape_of('petals_red', rnd.choice((16, 24, 34))), rnd.uniform(0, w), rnd.uniform(0, h), rnd.uniform(0, 360), .8)
    elif name == 'galaxy':
        im = grad(w, h, [(0, (6, 4, 26)), (.5, (24, 10, 62)), (1, (4, 6, 24))])
        for x, y, r, c, p in ((180, 330, 300, (.7, .2, .9), .42), (560, 560, 340, (.15, .5, .95), .38), (330, 900, 330, (.95, .3, .5), .26)): light(im, x, y, r, c, p)
        im = skyful(im, rnd, 900, 0, 1, 14)
        put(im, hero(src, 'svip_6', 700, 14), 370, 830)
        put(im, mini(src, 'svip_6', 130), 600, 170, 20, .9)
    elif name == 'throne':
        im = grad(w, h, [(0, (34, 6, 14)), (.6, (92, 14, 26)), (.74, (40, 22, 10)), (1, (12, 6, 4))])
        y, x = np.mgrid[:h, :w].astype(np.float32)
        curtain = .5 + .5 * np.sin(x * .085 + .3 * np.sin(y * .01))
        side = np.clip(np.abs(x - 360) / 360, 0, 1) ** 1.2
        im[..., :3] = np.clip(im[..., :3] * (.55 + .85 * curtain[..., None] * side[..., None] + .35 * (1 - side[..., None])), 0, 1)
        light(im, 360, 620, 330, (1, .72, .30), .62)
        for px in (70, 650):  # marble pillars with gold rings
            col = np.exp(-((x - px) / 34) ** 4)
            shade_ = .45 + .55 * np.exp(-((x - px + 10) / 18) ** 2)
            on = (col * (y < 960))[..., None]
            im[..., :3] = im[..., :3] * (1 - on) + on * shade_[..., None] * np.array((.62, .54, .46), np.float32)
            for ry in (60, 100, 900, 945):
                g = np.exp(-((x - px) / 42) ** 6) * np.exp(-((y - ry) / 9) ** 4)
                im[..., :3] = im[..., :3] * (1 - g[..., None]) + g[..., None] * np.array((1, .74, .30), np.float32) * (.4 + .6 * shade_[..., None])
        put(im, hero(src, 'svip_10', 700, 4), 360, 740)
        mirror(im, 1035, .35)
    elif name == 'moonlight':
        im = skyful(grad(w, h, [(0, (4, 20, 34)), (.5, (8, 58, 66)), (.8, (120, 92, 44)), (1, (20, 20, 16))]), rnd, 260, 0, .6)
        light(im, 520, 230, 190, (1, .9, .62), .8)
        put(im, mini(src, 'vip_5', 260), 520, 230)
        for b, c in ((.80, (18, 52, 48)), (.87, (10, 34, 32)), (.94, (4, 20, 18))): hills(im, rnd, b, .03, c, 4)
        for x, y, s in ((90, 300, 190), (250, 170, 140), (640, 560, 150), (60, 620, 110), (400, 480, 100)):
            im[:max(0, int(y - s * .42)), x - 1:x + 1, :3] = np.array((.7, .5, .22), np.float32)
            light(im, x, y, s * .8, (1, .55, .16), .45)
            put(im, mini(src, 'lantern', s), x, y)
    elif name == 'neoncity':
        im = grad(w, h, [(0, (6, 4, 28)), (.55, (70, 12, 92)), (.70, (232, 60, 130)), (.71, (12, 6, 34)), (1, (8, 4, 24))])
        light(im, 360, 850, 230, (1, .55, .35), .9, 6)
        for layer, (c, top) in enumerate((((60, 24, 104), .46), ((34, 14, 74), .54), ((14, 8, 44), .60))):
            x = -20
            while x < w:
                bw, bh = rnd.randrange(44, 110), int(h * (.71 - top) * rnd.uniform(.45, 1.1))
                y0 = int(h * .71) - bh
                im[y0:int(h * .71), max(0, x):max(0, x + bw), :3] = np.array(c, np.float32) / 255
                for wy in range(y0 + 10, int(h * .71) - 6, 14):
                    for wx in range(max(0, x + 7), min(w - 5, x + bw - 6), 12):
                        if rnd.random() < .38: im[wy:wy + 6, wx:wx + 5, :3] = np.array(rnd.choice(((.3, .9, 1), (1, .4, .8), (1, .85, .5))), np.float32) * (.4 + .25 * layer)
                x += bw + rnd.randrange(0, 12)
        y, x = np.mgrid[:h, :w].astype(np.float32)
        d = np.clip(y - h * .71, .01, None)
        grid = np.maximum(np.exp(-((((x - 360) / d * 60) % 40 - 20) / (1 + 60 / d)) ** 2), np.exp(-(((6000 / d) % 14 - 7) / (.5 + 30 / d)) ** 2)) * (y > h * .71)
        im[..., :3] = np.clip(im[..., :3] + grid[..., None] * np.array((.1, .75, .95), np.float32) * .5, 0, 1)
        put(im, hero(src, 'neon', 620, 3), 360, 1000)
    elif name == 'sakura':
        im = grad(w, h, [(0, (70, 34, 88)), (.45, (196, 104, 140)), (.72, (250, 190, 178)), (1, (96, 44, 72))])
        light(im, 200, 560, 260, (1, .85, .70), .5)
        for b, c in ((.62, (168, 104, 146)), (.70, (126, 70, 116)), (.80, (84, 42, 80))): hills(im, rnd, b, .04, c, 5)
        put(im, hero(src, 'blossom', 900, 1), 400, 860)
        for x, y, s in ((-10, 60, 230), (110, 20, 200), (230, 0, 160), (30, 190, 150), (700, 40, 200), (620, 0, 150)): put(im, mini(src, 'blossom', s), x, y, rnd.uniform(0, 360))
        for _ in range(60): put(im, shape_of('petals_pink', rnd.choice((12, 18, 26))), rnd.uniform(0, w), rnd.uniform(0, h), rnd.uniform(0, 360), .85)
    else:  # lotuslake
        im = skyful(grad(w, h, [(0, (14, 10, 54)), (.42, (70, 40, 128)), (.62, (190, 110, 160)), (.64, (30, 26, 86)), (1, (8, 10, 40))]), rnd, 200, 0, .45)
        light(im, 360, 560, 200, (1, .86, .92), .7)
        hills(im, rnd, .60, .03, (52, 34, 104), 5)
        mirror(im, 810, .5)
        for x, y, s in ((360, 930, 430), (110, 1080, 260), (620, 1120, 290), (330, 1210, 220)):
            light(im, x, y, s * .5, (.95, .45, .8), .28)
            put(im, mini(src, 'svip_1', s), x, y)
        for _ in range(40):
            x, y = rnd.uniform(0, w), rnd.uniform(500, h)
            light(im, x, y, rnd.uniform(3, 8), (1, .9, .5), .9)
    im[..., 3] = 1
    # A little darker at the top and the bottom, where the names and the buttons are.
    v = np.linspace(0, 1, h)[:, None, None]
    im[..., :3] = im[..., :3] * (1 - .35 * np.exp(-(v / .10) ** 2) - .35 * np.exp(-((1 - v) / .10) ** 2)).astype(np.float32)
    write(f'background_{name}', [im], 0, 82)


# ------------------------------------------------------------------------------------------------ mic waves, round a photo of radius .54

def wave(_, name):
    N, F = 192, 24
    r, a = polar(N)
    yy, xx = np.mgrid[:N, :N].astype(np.float32) / N * 2 - 1
    P, out, rnd = .56, [], random.Random(name)
    bits = [(rnd.random(), rnd.random(), rnd.random()) for _ in range(26)]
    noise = np.random.default_rng(3).random((64, 8))
    C = lambda *c: np.array(c, np.float32)
    outside = np.clip((r - P) * 40, 0, 1)
    fade = np.clip((1 - r) * 9, 0, 1)
    arts = {'petals': shape_of('petals_pink', 34), 'hearts': shape_of('hearts', 30)}
    for i in range(F):
        t, w = i / F, TAU * i / F
        l, im = np.zeros((N, N, 3), np.float32), canvas(N, N)
        if name == 'ripple':
            for j in range(3):
                q = (t + j / 3) % 1
                l += (np.exp(-((r - P - .42 * q) / .020) ** 2) * (1 - q) * 1.2)[..., None] * C(1, .78, .32)
        elif name == 'equalizer':
            n = 40
            k = np.floor((a / TAU + 1) * n) % n
            level = .08 + .28 * np.abs(np.sin(k * 1.7 + w) * np.cos(k * .9 - 2 * w))
            inside = np.abs(((a / TAU + 1) * n) % 1 - .5) < .30
            on = inside & (r > P + .02) & (r < P + .02 + level) & (((r - P) % .045) < .032)
            l += on[..., None] * (C(.2, 1, .55) * (1 - (r - P) / .36)[..., None] + C(1, .25, .45) * ((r - P) / .36)[..., None]) * 1.05
        elif name == 'fire':
            tongue = .13 + .10 * np.sin(9 * a + 2 * w) * np.sin(5 * a - w) + .06 * np.sin(17 * a - 3 * w)
            q = np.clip(1 - (r - P) / np.maximum(.03, tongue + .06), 0, 1) * outside
            l += q[..., None] ** .8 * C(1, .30, .04) + (q[..., None] ** 2.2) * C(.6, .62, .22)
        elif name == 'lightning':
            for j in range(4):
                z = .72 + .05 * j * .5 + .055 * np.interp((a / TAU + .5) % 1, np.linspace(0, 1, 64), np.append(noise[1:, (i // 2 + j) % 8], noise[1, (i // 2 + j) % 8]) * 2 - 1) * 1.8
                l += (np.exp(-((r - z) / .011) ** 2) * (1.1 if (i + j * 5) % 7 else .35))[..., None] * C(.55, .82, 1) + (np.exp(-((r - z) / .05) ** 2) * .16)[..., None] * C(.35, .45, 1)
        elif name == 'petals':
            for x, y, s in bits[:16]:
                q = (t + y) % 1
                b, rr = TAU * x + .8 * q, P + .06 + .32 * q
                put(im, scaled(arts['petals'], 19 + 10 * s), N / 2 + rr * N / 2 * math.cos(b), N / 2 + rr * N / 2 * math.sin(b), -math.degrees(b) + 200 * q, math.sin(math.pi * q))
            l += (np.exp(-((r - P - .02) / .02) ** 2) * (.7 + .3 * math.sin(2 * w)))[..., None] * C(1, .55, .72)
        elif name == 'stars':
            for j, (x, y, s) in enumerate(bits[:14]):
                b = TAU * j / 14 + w / 14 * (1 if j % 2 else -1)
                l += star(N, .5 + .5 * (.70 + .10 * (j % 2)) * math.cos(b), .5 + .5 * (.70 + .10 * (j % 2)) * math.sin(b), .11, .5 + .5 * math.sin(w * 2 + 6 * x), (1, .90, .55))
            l += (np.exp(-((r - P - .02) / .012) ** 2) * .7)[..., None] * C(1, .82, .4)
        elif name == 'hearts':
            for j in range(9):
                q = max(0, math.sin(2 * w - j * .35)) ** 2
                b = TAU * j / 9 - math.pi / 2
                rr = .74 + .08 * q
                put(im, scaled(arts['hearts'], 19 + 12 * q), N / 2 + rr * N / 2 * math.cos(b), N / 2 + rr * N / 2 * math.sin(b), -math.degrees(b) - 90, .65 + .35 * q)
            l += (np.exp(-((r - P - .02) / .015) ** 2) * (.5 + .5 * max(0, math.sin(2 * w))))[..., None] * C(1, .30, .50)
        elif name == 'hexagons':
            hx = r * np.cos((a + math.pi / 6) % (math.pi / 3) - math.pi / 6)
            for j in range(3):
                q = (t + j / 3) % 1
                l += (np.exp(-((hx - P - .30 * q) / .014) ** 2) * (1 - q) * 1.3)[..., None] * (C(.15, .85, 1) if j % 2 else C(1, .25, .85))
        elif name == 'comets':
            for j, c in enumerate((C(1, .80, .35), C(.45, .75, 1), C(1, .40, .70))):
                rr, dr = .66 + .11 * j, (1, -1, 1)[j]
                back = ((a * dr - w * (1 + j % 2) - TAU * j / 3) / TAU) % 1  # 0 at the head, falling behind it
                tail = np.exp(-(1 - back) * 6)
                l += (np.exp(-((r - rr) / (.008 + .020 * tail)) ** 2) * tail * 1.4)[..., None] * c
        else:  # spiral
            for j in range(3):
                z = (a / TAU + (r - P) * 1.9 - t + j / 3) % 1
                l += (np.exp(-(np.minimum(z, 1 - z) / .05) ** 2) * outside * np.clip(1 - (r - P) / .42, 0, 1) * 1.1)[..., None] * (C(.72, .40, 1), C(.25, .85, .95), C(1, .60, .30))[j]
        l = np.clip(l, 0, 1) * (outside * fade)[..., None]
        out.append(add(im, np.clip(l + blur(l, 4) * .55 * fade[..., None], 0, 1)))
    write(f'mic_wave_{name}', out, 60, 66)


MAKE = {'frame': (frame, list(LOOK)), 'entrance': (entrance, list(LOOK)), 'bubble': (bubble, list(LOOK)), 'banner': (banner, STORE), 'name_tag': (name_tag, STORE), 'mic_wave': (wave, WAVES), 'background': (background, SKIES)}


def job(a):
    kind, name, src = a
    MAKE[kind][0](src, name)
    return f'{kind}_{name}'


if __name__ == '__main__':
    src, *only = sys.argv[1:]
    jobs = [(k, n, src) for k, (_, names) in MAKE.items() for n in names if not only or f'{k}_{n}' in only or k in only]
    with Pool(int(os.environ.get('JOBS', 4))) as pool:
        for name in pool.imap_unordered(job, jobs):
            print(name, flush=True)
