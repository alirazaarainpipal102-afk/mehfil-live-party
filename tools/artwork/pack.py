"""Turns the rendered pictures into the files the app and the server carry.

  /opt/bl/bin/python tools/artwork/pack.py RENDERED

Emblems go to app/assets/levels, frames, badges and the moving SVIP entrances to server/artwork.
"""
import math
import os
import random
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..')
APP, SERVER = os.path.join(ROOT, 'app/assets/levels'), os.path.join(ROOT, 'server/artwork')
SIZE, STEPS, MS = 360, 28, 90


def open_(folder, name, size):
    return Image.open(os.path.join(folder, name + '.png')).convert('RGBA').resize((size, size), Image.LANCZOS)


def star(size, r, light):
    """A small four-pointed sparkle."""
    im = Image.new('L', (size, size), 0)
    d, c = ImageDraw.Draw(im), size / 2
    pts = [(c + math.cos(i * math.pi / 4) * (r if i % 2 == 0 else r * .14), c + math.sin(i * math.pi / 4) * (r if i % 2 == 0 else r * .14)) for i in range(8)]
    d.polygon(pts, fill=int(255 * light))
    return im.filter(ImageFilter.GaussianBlur(.6))


def entrance(emblem, level):
    """The emblem arrives in golden light, a shine runs over it, stones sparkle, and it fades."""
    rnd, out = random.Random(level), []
    sparks = [(rnd.uniform(.08, .92), rnd.uniform(.08, .92), rnd.randrange(5, STEPS - 5), rnd.uniform(.03, .06)) for _ in range(10 + level * 2)]
    halo = Image.new('L', (SIZE, SIZE), 0)
    d = ImageDraw.Draw(halo)
    for i in range(40):
        r = SIZE / 2 * (1 - i / 40)
        d.ellipse((SIZE / 2 - r, SIZE / 2 - r, SIZE / 2 + r, SIZE / 2 + r), fill=int(150 * (i / 40) ** 1.6))
    for f in range(STEPS):
        t = f / (STEPS - 1)
        come = min(1, t / .2)
        scale = .55 + .45 * (1 - (1 - come) ** 3)
        show = min(1, t / .1) * min(1, (1 - t) / .14)
        im = Image.new('RGBA', (SIZE, SIZE), (255, 196, 84, 0))
        im.putalpha(halo.point(lambda v: int(v * show * (.75 + .25 * math.sin(t * 12)))))
        s = max(2, int(SIZE * .94 * scale))
        e = emblem.resize((s, s), Image.LANCZOS)
        shine = Image.new('L', (s, s), 0)
        x = (-.4 + 1.9 * max(0, (t - .25) / .5)) * s
        ImageDraw.Draw(shine).polygon([(x, 0), (x + s * .13, 0), (x - s * .22, s), (x - s * .35, s)], fill=150)
        shine = ImageChops.multiply(shine.filter(ImageFilter.GaussianBlur(s * .02)), e.getchannel('A'))
        a = e.getchannel('A')
        e = Image.composite(Image.new('RGBA', (s, s), (255, 250, 232, 255)), e, shine)
        e.putalpha(a.point(lambda v: int(v * show)))
        im.alpha_composite(e, ((SIZE - s) // 2, (SIZE - s) // 2))
        for sx, sy, at, r in sparks:
            light = max(0, 1 - abs(f - at) / 3)
            if light:
                k = int(SIZE * r * 2.4)
                p = Image.new('RGBA', (k, k), (255, 248, 225, 0))
                p.putalpha(star(k, k / 2 * (.5 + .5 * light), light))
                im.alpha_composite(p, (max(0, min(SIZE - k, int(sx * SIZE - k / 2))), max(0, min(SIZE - k, int(sy * SIZE - k / 2)))))
        out.append(im)
    return out


if __name__ == '__main__':
    src = sys.argv[1]
    os.makedirs(APP, exist_ok=True)
    os.makedirs(SERVER, exist_ok=True)
    for track in ('vip', 'svip'):
        for n in range(1, 11):
            open_(src, f'emblem_{track}_{n}', 360).save(f'{APP}/{track}_{n}.webp', quality=88, method=6)
            open_(src, f'emblem_{track}_{n}', 192).save(f'{SERVER}/badge_{track}_{n}.webp', quality=88, method=6)
            open_(src, f'frame_{track}_{n}', 448).save(f'{SERVER}/frame_{track}_{n}.webp', quality=88, method=6)
            if track == 'svip':
                first, *rest = entrance(open_(src, f'emblem_svip_{n}', 512), n)
                first.save(f'{SERVER}/entrance_svip_{n}.webp', save_all=True, append_images=rest, duration=MS, loop=0, quality=62, method=4)
