"""Turns the rendered pictures into the files the app and the server carry.

  /opt/bl/bin/python tools/artwork/pack.py RENDERED [vip_1 svip_10 ...]

RENDERED holds emblem_<track>_<level>_00.png to _16.png (STEPS=17) and frame_<track>_<level>.png. Still emblems go to
app/assets/levels; moving emblems, moving frames, badges and the SVIP entrances to server/artwork.
"""
import math
import os
import random
import sys
from multiprocessing import Pool

import numpy as np
from PIL import Image, ImageFilter

from render import DIAMOND, SVIP, VIP

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..')
APP, SERVER = os.path.join(ROOT, 'app/assets/levels'), os.path.join(ROOT, 'server/artwork')
POSES, MID = 17, 8
LOOP = list(range(POSES)) + list(range(POSES - 2, 0, -1))  # a swing and back: 32 pictures, no jump
EMBLEM, FRAME, ENTRANCE = 384, 256, 352
LIGHTS = 24


def load(path, size):
    """Colours multiplied by their coverage, 0 to 1, so that light can simply be added."""
    a = np.asarray(Image.open(path).convert('RGBA').resize((size, size), Image.LANCZOS), np.float32) / 255
    im = np.dstack([a[..., :3] * a[..., 3:], a[..., 3]])
    if 'emblem' in path:  # no wing tip ends in a hard line at the edge of the picture
        d = np.minimum(np.arange(size), np.arange(size)[::-1])
        im *= np.clip(np.minimum.outer(d, d) / (size * .02), 0, 1)[..., None]
    return im


def blur(x, r):
    return np.asarray(Image.fromarray((np.clip(x, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), np.float32) / 255


def add(im, light):
    """Adds light (height, width, 3). Where nothing is behind it, the light itself becomes visible."""
    rgb = np.clip(im[..., :3] + light, 0, 1)
    return np.dstack([rgb, np.maximum(im[..., 3], np.clip(light.max(-1), 0, 1))])


def bloom(im, r, much):
    """Bright spots shine a little beyond their edge, as they do in a camera."""
    return add(im, blur(np.clip(im[..., :3] - .72, 0, 1) * 2.4, r) * much)


def picture(im):
    a = np.maximum(im[..., 3:], 1e-4)
    return Image.fromarray((np.clip(np.dstack([im[..., :3] / a, im[..., 3]]), 0, 1) * 255 + .5).astype(np.uint8), 'RGBA')


def polar(size):
    y, x = np.mgrid[:size, :size] / size * 2 - 1
    return np.hypot(x, y), np.arctan2(-y, x)


def star(size, cx, cy, r, light, color=(1, .97, .88)):
    """A sparkle with four long rays."""
    y, x = np.mgrid[:size, :size].astype(np.float32)
    x, y = np.abs(x - cx * size) / (r * size), np.abs(y - cy * size) / (r * size)
    s = np.exp(-(x * 16) ** 1.1 - y * 3.4) + np.exp(-(y * 16) ** 1.1 - x * 3.4) + .8 * np.exp(-(x * x + y * y) * 40)
    return (np.clip(s * light, 0, 1))[..., None] * np.array(color, np.float32)


def twinkles(im, count, rnd, steps):
    """Sparkles sit where the piece is brightest, far from one another."""
    size, spots = im.shape[0], []
    lum = blur(im[..., :3], 1.2).max(-1) * im[..., 3]
    for _ in range(count):
        y, x = np.unravel_index(int(lum.argmax()), lum.shape)
        spots.append((x / size, y / size, rnd.randrange(steps), rnd.uniform(.05, .10)))
        yy, xx = np.ogrid[:size, :size]
        lum[(yy - y) ** 2 + (xx - x) ** 2 < (size * .10) ** 2] = 0
    return spots


def shine(im, spots, i, steps):
    for x, y, at, r in spots:
        d = min((i - at) % steps, (at - i) % steps)
        if d < 4:
            im = add(im, star(im.shape[0], x, y, r * (1 - d * .12), 1 - d / 4))
    return im


def aura(size, color, power, turn=0., rays=0):
    """Light behind the piece."""
    r, a = polar(size)
    g = np.clip(1 - r, 0, 1) ** 1.7 * power
    if rays:
        g = g * (.55 + .45 * np.cos(a * rays + turn) ** 2)
    return g[..., None] * np.array(color, np.float32)


def behind(im, light):
    a = im[..., 3:]
    return np.dstack([im[..., :3] + light * (1 - a), np.maximum(im[..., 3], np.clip(light.max(-1), 0, 1) * (1 - a[..., 0]) + im[..., 3])])


def save(path, frames, ms, quality):
    first, *rest = [picture(f) for f in frames]
    first.save(path, save_all=True, append_images=rest, duration=ms, loop=0, quality=quality, alpha_quality=93, method=6)


def glow_of(track, level):
    c = np.array((VIP if track == 'vip' else SVIP)[level][3], np.float32)
    return (1, .78, .36) if tuple(np.round(c, 3)) == tuple(np.round(np.array(DIAMOND, np.float32), 3)) else tuple(np.clip(c * .9 + .06, 0, 1))


def make(job):
    src, track, n = job
    rnd, rich, color = random.Random(f'{track}{n}'), n + (6 if track == 'svip' else 0), glow_of(track, n)
    pose = lambda i, size: load(f'{src}/emblem_{track}_{n}_{i:02}.png', size)
    picture(bloom(pose(MID, 360), 5, .5)).save(f'{APP}/{track}_{n}.webp', quality=88, method=6)
    picture(bloom(pose(MID, 200), 3, .4)).save(f'{SERVER}/badge_{track}_{n}.webp', quality=88, method=6)
    # The emblem swings and its stones sparkle. The app draws the light behind it, which keeps the file small.
    steps, poses = len(LOOP), [bloom(pose(i, EMBLEM), 6, .32) for i in range(POSES)]
    spots = twinkles(poses[MID], 4 + rich // 2, rnd, steps)
    out = []
    for i, p in enumerate(LOOP):
        out.append(shine(poses[p], spots, i, steps))
    save(f'{SERVER}/emblem_{track}_{n}.webp', out, 75, 52)
    # Light travels round the frame, brightest on the metal and the stones it passes.
    f = load(f'{src}/frame_{track}_{n}.png', FRAME)
    r, a = polar(FRAME)
    spots, out = twinkles(f, 4 + rich // 3, rnd, LIGHTS), []
    for i in range(LIGHTS):
        t = -math.tau * i / LIGHTS
        beam = np.exp((np.cos(a - t) - 1) * 14) + .55 * np.exp((np.cos(a - t - math.pi) - 1) * 14)
        lit = f.copy()
        lit[..., :3] = np.clip(f[..., :3] * (.94 + .62 * beam[..., None]) + (f[..., :3] ** 2) * beam[..., None] * .4, 0, 1) * (f[..., 3:] > 0)
        lit[..., :3] = np.minimum(lit[..., :3], f[..., 3:])
        out.append(shine(bloom(lit, 4, .45), spots, i, LIGHTS))
    save(f'{SERVER}/frame_{track}_{n}.webp', out, 95, 55)
    if track == 'svip':  # The entrance: a burst of light, the emblem comes forward turning, and fades.
        total, out = 36, []
        for i in range(total):
            t = i / (total - 1)
            come = 1 - (1 - min(1, t / .3)) ** 3
            show = min(1, t / .08) * min(1, (1 - t) / .12)
            k = max(8, int(ENTRANCE * (.35 + .57 * come)))
            im = np.zeros((ENTRANCE, ENTRANCE, 4), np.float32)
            e, o = bloom(pose(LOOP[(i + 8) % steps], k), 6, .4), (ENTRANCE - k) // 2
            im[o:o + k, o:o + k] = e
            burst = 1.1 * math.exp(-((t - .2) / .11) ** 2) + .42
            im = behind(im, np.clip(aura(ENTRANCE, color, burst, t * 5, 6) + aura(ENTRANCE, (1, .8, .42), burst * .7, -t * 4, 9), 0, 1))
            if i == 11:
                late = [(x, y, q, .11) for x, y, q, _ in twinkles(im, 12, rnd, total)]
            if i >= 11:
                im = shine(im, late, i, total)
            out.append(im * show)
        save(f'{SERVER}/entrance_{track}_{n}.webp', out, 70, 42)
    return f'{track}_{n}'


if __name__ == '__main__':
    src, *only = sys.argv[1:]
    os.makedirs(APP, exist_ok=True)
    os.makedirs(SERVER, exist_ok=True)
    jobs = [(src, t, n) for t in ('vip', 'svip') for n in range(1, 11) if not only or f'{t}_{n}' in only]
    with Pool(int(os.environ.get('JOBS', 4))) as pool:
        for name in pool.imap_unordered(make, jobs):
            print(name, flush=True)
