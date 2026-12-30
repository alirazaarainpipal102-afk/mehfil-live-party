"""Thirty designs, each with a frame, an entrance and an ornament of its own: VIP 1 to 10, SVIP 1 to 10 and the ten of the store.

  /opt/bl/bin/python tools/artwork/designs.py OUT frame|mini|hero NAME...      (see the head of render.py)

  frame_<name>.png            the photo fills the middle, see PHOTO in render.py
  mini_<name>.png             the ornament, for chat bubbles, name tags and banners
  hero_<name>_00.png ...  the entrance, a real movement of the model
"""
import os
import sys

import bpy

import render as R
from kit import *

def steps(name): return 48 if name.startswith('svip') else 32  # the higher ladder stays longer


RUBY, EMERALD, SAPPHIRE, AMETHYST, PINK, TURQ, AMBER = R.RUBY, R.EMERALD, R.SAPPHIRE, R.AMETHYST, R.PINK, R.TURQ, R.AMBER
GOLD, ROSE, BRONZE, SILVER, PLATINUM, STEEL = R.GOLD, R.ROSE, R.BRONZE, R.SILVER, R.PLATINUM, R.STEEL
P = R.PHOTO  # .714: everything in a frame lies between this circle and 1

# name: metal, second metal, stone, the words on the plate
LOOK = {
    'vip_1': (BRONZE, GOLD, AMBER), 'vip_2': (STEEL, SILVER, SAPPHIRE), 'vip_3': (SILVER, GOLD, TURQ), 'vip_4': (GOLD, BRONZE, EMERALD), 'vip_5': (SILVER, PLATINUM, SAPPHIRE),
    'vip_6': (GOLD, ROSE, RUBY), 'vip_7': (ROSE, GOLD, PINK), 'vip_8': (GOLD, GOLD, AMETHYST), 'vip_9': (PLATINUM, SILVER, DIAMOND), 'vip_10': (GOLD, ROSE, RUBY),
    'svip_1': (GOLD, PLATINUM, AMETHYST), 'svip_2': (GOLD, PLATINUM, SAPPHIRE), 'svip_3': (GOLD, SILVER, EMERALD), 'svip_4': (GOLD, STEEL, RUBY), 'svip_5': (ROSE, PLATINUM, PINK),
    'svip_6': (PLATINUM, GOLD, TURQ), 'svip_7': (GOLD, ROSE, AMETHYST), 'svip_8': (GOLD, BRONZE, RUBY), 'svip_9': (PLATINUM, PLATINUM, DIAMOND), 'svip_10': (GOLD, PLATINUM, DIAMOND),
    'blossom': (ROSE, GOLD, PINK), 'lantern': (GOLD, BRONZE, EMERALD), 'truck': (GOLD, SILVER, RUBY), 'cricket': (GOLD, SILVER, RUBY), 'music': (SILVER, GOLD, AMETHYST),
    'cat': (ROSE, GOLD, PINK), 'honey': (GOLD, BRONZE, AMBER), 'candy': (SILVER, ROSE, PINK), 'neon': (STEEL, SILVER, TURQ), 'koi': (GOLD, PLATINUM, RUBY),
}
STORE = [k for k in LOOK if '_' not in k]


class Kit:
    """The materials of one design."""
    def __init__(k, name):
        m, s, g = LOOK[name]
        k.name = name
        k.metal, k.second = shader('metal', m, rough=.1), shader('second', s, rough=.13)
        k.plume, k.plume2 = shader('plume', m, rough=.2, barbs=True), shader('plume2', s, rough=.2, barbs=True)
        k.stone, k.white = crystal('stone', g, .3), material('white', DIAMOND, rough=.0, gem=True)
        k.pearl = material('pearl', (.92, .86, .82), rough=.12, coat=1)
        k.dark = material('dark', tuple(c * .10 + .004 for c in g), metal=.6, rough=.25, coat=1)
        k.letters = shader('letters', m if min(m) > .12 else (1, .62, .3), rough=.16)
        q = k.letters.node_tree.nodes['Principled BSDF'].inputs
        q['Emission Color'].default_value, q['Emission Strength'].default_value = (*m, 1), .3
        k.cache = {}

    def __call__(k, name, color, how=enamel, *a):
        if name not in k.cache:
            k.cache[name] = how(name, color, *a)
        return k.cache[name]


# ------------------------------------------------------------------------------------------------ frames

def f_vip_1(k):  # two laurel branches, open at the top
    band(P - .02, .035, .07, k.metal)
    for side in (1, -1):
        tube([(side * x, y, z) for x, y, z in arc(.80, deg(-86), deg(78), z=.02)], .016, k.second)
        for i in range(15):
            a = deg(-80 + 11 * i)
            x, y = .80 * cos(a), .80 * sin(a)
            for out, mat in ((.55, k.metal), (-.42, k.second)):
                q = a + PI / 2 - out
                leaf(side * x, y, .03, .20 - .004 * i, .036, q if side == 1 else PI - q, mat, bend=.25 * side)
            if i % 3 == 1:
                ball(side * .89 * cos(a + .05), .89 * sin(a + .05), .06, .022, k.stone)
    with group(0, .84, .06, size=.30) as g:
        star(k.second, .5)
    gem(0, .84, .13, .05, k.stone, setting=k.metal)


def f_vip_2(k):  # a cog wheel with rivets, a shield above
    n = 26
    revolve([(P - .02, .0), (P - .02, .07), (P + .02, .10), (.80, .10), (.83, .07), (.83, 0)], k.metal, n=520, shape=lambda a: 1 + (.075 if cos(a * n) > .15 else 0) * 1, smooth=True)
    band(P - .03, .03, .13, k.second)
    for i in range(n):
        a = TAU * i / n + TAU / n / 2
        ball(.80 * cos(a), .80 * sin(a), .10, .017, k.second)
    for a in (deg(20), deg(160), deg(-28), deg(-152)):
        cyl(.80 * cos(a), .80 * sin(a), .12, .062, .05, k.second, 'z')
        gem(.80 * cos(a), .80 * sin(a), .15, .045, k.stone, sides=6)
    with group(0, .80, .10, size=.40):
        shield(k('blue', (.004, .02, .09)), k.second, k.stone)


def f_vip_3(k):  # waves, pearls and a shell
    sea, foam = k('sea', (0, .16, .22)), k.second
    band(P - .02, .04, .08, k.metal)
    for row, (r, mat, s, z) in enumerate(((.80, sea, .15, 0), (.77, k.metal, .11, .05))):
        for i in range(20):
            a = TAU * i / 20 + row * .16
            if sin(a) < .82:
                with group(r * cos(a), r * sin(a), z, a - PI / 2):
                    pts = [(s * (.1 + .95 * q * cos(q * 4.6) * (1 - .3 * q)), s * (1.15 * q * sin(q * 4.6 + .2) + .1), 0) for q in [j / 22 for j in range(23)]]
                    tube(pts, .040 if row else .050, mat, taper=.35)
    pearls(P + .025, 60, .015, k.pearl, .08)
    with group(0, .80, .08, size=.44):
        mini_vip_3(k)
    for d in (-1, 1):
        ball(d * .24, .80, .09, .05, k.pearl)
        ball(d * .33, .755, .08, .035, k.pearl)


def mini_vip_3(k):
    v, f, n, m = [], [], 54, 10
    for i in range(n + 1):
        a = deg(8 + 164 * i / n)
        ridge = .06 * (.5 + .5 * cos(i / n * TAU * 9))
        for j in range(m + 1):
            t = j / m
            rad = .05 + .47 * t + ridge * .35 * t
            v.append((rad * cos(a), rad * sin(a) - .22, .16 * sin(PI * (.15 + .75 * t)) + ridge * t))
    f = [(i * (m + 1) + j, i * (m + 1) + j + 1, (i + 1) * (m + 1) + j + 1, (i + 1) * (m + 1) + j) for i in range(n) for j in range(m)]
    mesh('shell', v, f, k('shell', (.95, .55, .45), shader), angle=70).modifiers.new('s', 'SOLIDIFY').thickness = .03
    slab([(-.2, -.30), (.2, -.30), (.12, -.14), (-.12, -.14)], .1, k.metal)
    ball(0, -.02, .24, .13, k.pearl)


def f_vip_4(k):  # braided vines with leaves and white flowers
    green, dark = k('green', (.01, .24, .05)), k('leaf2', (.0, .11, .035))
    for ph in (0, TAU / 3, 2 * TAU / 3):
        tube([((.765 + .028 * cos(11 * a + ph)) * cos(a), (.765 + .028 * cos(11 * a + ph)) * sin(a), .05 + .035 * sin(11 * a + ph)) for a in [TAU * i / 330 for i in range(331)]], .017, k.metal if ph else k.second)
    rnd = random.Random(4)
    for i in range(34):
        a = TAU * i / 34
        if abs(a - deg(270)) > .30:
            leaf(.79 * cos(a), .79 * sin(a), .05, .17 + rnd.random() * .05, .046, a + (.75 if i % 2 else -.75), green if i % 3 else dark, bend=.5 * (1 if i % 2 else -1))
    with group(size=.17) as g:
        blossom(k('petalwhite', (.9, .9, .86)), k.metal)
    ring(g, .81, 8, deg(22), z=.09, skip=lambda i: i in (5, 6), sizes=lambda i: .17 if i % 2 else .23)
    for i in range(9):
        a = TAU * i / 9 + .45
        ball(.86 * cos(a), .86 * sin(a), .07, .026, k.stone)


def f_vip_5(k):  # a crescent moon holding the photo, stars hanging from it
    band(P - .02, .028, .07, k.second)
    v = [(.96 * cos(a) - .0, .96 * sin(a)) for a in [deg(62 + 236 * i / 70) for i in range(71)]]
    inner = [(.10 + .82 * cos(a), .82 * sin(a)) for a in [deg(284 - 208 * i / 70) for i in range(71)]]
    slab(v + inner, .10, k.metal, .02)
    gems = [deg(100 + 160 * i / 15) for i in range(16)]
    for i, a in enumerate(gems):
        gem(.845 * cos(a) - .02, .845 * sin(a), .115, .032 if i % 2 else .02, k.stone if i % 2 else k.white, setting=k.second)
    with group(size=.2) as s:
        star(k('gold', GOLD, shader), .5)
    for a, r, z in ((40, .88, .30), (14, .84, .2), (-10, .88, .26), (-36, .84, .18), (64, .82, .2)):
        copy(s, r * cos(deg(a)), r * sin(deg(a)), .05, deg(a * 1.7), z)
    s.location = (0, 0, -900)
    cloud = k('cloud', (.55, .62, .85))
    for x, y, q in ((.30, -.84, .10), (.42, -.80, .085), (.19, -.86, .08), (.52, -.75, .055), (-.28, .86, .07), (-.18, .89, .055)):
        ball(x, y, .04, q, cloud)


def f_vip_6(k):  # roses on thorny stems
    green, red = k('green', (.012, .10, .02)), k('rose', (.50, .0, .012), enamel, .38)
    for ph in (0, PI):
        tube(arc(.77, 0, TAU, 220, .03, .022, 7 if ph else -7), .016, k.metal if ph else green)
    for i in range(26):
        a = TAU * i / 26
        spike(.79 * cos(a), .79 * sin(a), .04, .06, .012, a + .8, k.metal, 5, blunt=.1)
        if i % 2:
            leaf(.80 * cos(a), .80 * sin(a), .03, .15, .042, a + .5, green, bend=.4)
    with group() as g:
        rose(red, green)
    for a, s in ((-90, .0), (-62, .27), (-118, .27), (-40, .19), (-140, .19), (52, .24), (76, .17), (128, .20)):
        if s:
            copy(g, .82 * cos(deg(a)), .82 * sin(deg(a)), .07, a, s)
    g.location = (0, 0, -900)


def f_vip_7(k):  # butterflies resting on two thin rings
    pink, violet = k('pink', (.80, .03, .22)), k('violet', (.22, .02, .45))
    band(P - .02, .022, .06, k.metal)
    torus(0, 0, .03, .80, .010, k.second)
    for i in range(24):
        a = TAU * i / 24
        tube([((P + .01) * cos(a), (P + .01) * sin(a), .03), (.80 * cos(a + .13), .80 * sin(a + .13), .03)], .007, k.second)
    for x, y, s, t, y2 in ((.58, .58, .60, -38, .4), (-.76, -.10, .46, 70, -.4), (.76, -.34, .42, -100, .3), (-.50, .66, .36, 25, -.4), (-.44, -.74, .32, 160, .3)):
        with group(x, y, .12, deg(t), s, yaw=y2):
            w = butterfly(pink, violet, k.metal, k.stone)
            for g, d in zip(w, (1, -1)):
                g.rotation_euler = (0, -d * .35, 0)


def f_vip_8(k):  # a peacock's tail opening behind the photo
    green, blue, teal = k('green', (.02, .34, .10), lambda n, c: shader(n, c, rough=.25, barbs=True)), k('blue', (.01, .04, .55), glowing, .25), k('teal', (.0, .42, .42))
    band(P - .02, .045, .09, k.metal)
    pearls(P + .01, 48, .013, k.stone, .10)
    for row, (n, r, l, z) in enumerate(((19, .70, .30, -.10), (18, .70, .21, -.03))):
        for i in range(n):
            a = deg(-32 + 244 * i / (n - 1))
            eye_feather(r * cos(a), r * sin(a), z, l, a, k.metal, green, teal, blue, 1.5)
    for d in (1, -1):
        for x, y, s, a in ((.22, -.80, .55, -.2), (.42, -.70, .45, .2)):
            scroll(d * x, y, .05, s, a if d == 1 else PI - a, d, k.metal, .013)


def f_vip_9(k):  # ice growing outwards
    ice, snow = k('ice', (.62, .86, 1), crystal, .10), k('snow', (.80, .90, 1))
    rnd = random.Random(9)
    band(P - .02, .03, .08, k.metal)
    for i in range(46):
        a = TAU * i / 46 + rnd.uniform(-.03, .03)
        long = (.12 + .13 * (i % 3 == 0) + .05 * rnd.random()) * (1 + .35 * abs(sin(a)) ** 3)
        spike((P + .01) * cos(a), (P + .01) * sin(a), .02 + rnd.uniform(-.03, .04), long, .034, a + rnd.uniform(-.3, .3), ice, 6, rnd.uniform(-.2, .5), blunt=.72)
    for i in range(30):
        a = TAU * i / 30
        ball((P + .02) * cos(a), (P + .02) * sin(a), .07, rnd.uniform(.012, .026), snow)
    with group(0, .84, .15, size=.36):
        mini_vip_9(k)


def mini_vip_9(k):
    for i in range(6):
        with group(turn=TAU * i / 6):
            tube([(0, 0, 0), (0, .5, 0)], .028, k.metal, taper=.6)
            for q, l in ((.2, .15), (.32, .13), (.43, .07)):
                for d in (1, -1):
                    tube([(0, q, 0), (d * l * .8, q + l * .75, 0)], .02, k.metal, taper=.5)
            ball(0, .5, 0, .035, k.white)
    gem(0, 0, .02, .11, k.white, setting=k.metal)


def f_vip_10(k):  # the sun
    hot = k('hot', (1, .10, .005), fire)
    band(P - .02, .05, .11, k.metal)
    pearls(P + .01, 56, .014, k.stone, .12)
    n = 32
    for i in range(n):
        a = TAU * i / n
        if i % 2:
            flame(.74 * cos(a), .74 * sin(a), -.02, .22, .040, a, hot, .6 * (1 if i % 4 == 1 else -1))
        else:
            spike(.745 * cos(a), .745 * sin(a), .02, .25 if i % 4 == 0 else .19, .036, a, k.metal, 4, blunt=.04)
    for i in range(n):
        a = TAU * (i + .5) / n
        ball(.79 * cos(a), .79 * sin(a), .04, .018, k.second)
    with group(0, .83, .12, size=.34):
        mini_vip_10(k)


def mini_vip_10(k):
    hot = k('hot', (1, .10, .005), fire)
    for i in range(16):
        a = TAU * i / 16
        spike(.2 * cos(a), .2 * sin(a), 0, .3 if i % 2 else .24, .05, a, k.metal if i % 2 else hot, 4, blunt=.05)
    cyl(0, 0, .02, .27, .10, k.metal, 'z')
    gem(0, 0, .08, .2, k.stone, sides=12, setting=k.second)


def f_svip_1(k):  # lotus flowers below, a jewelled arch above
    pink, lilac = k('lotus', (.72, .10, .42)), k('lilac', (.30, .05, .62))
    band(P - .02, .03, .09, k.metal)
    tube(arc(.80, 0, TAU, 260, .03, .018, 24), .012, k.second)
    for i in range(24):
        a = TAU * i / 24 + TAU / 96
        gem(.775 * cos(a), .775 * sin(a), .06, .018, k.stone)
    for x, y, s in ((0, -.80, .62), (.38, -.72, .42), (-.38, -.72, .42), (.64, -.52, .28), (-.64, -.52, .28)):
        with group(x, y, .06, atan(x) * -.9, s):
            lotus_side(pink, lilac, k)
    for d in (1, -1):
        for a in (35, 55, 72):
            x, y = .80 * cos(deg(a)), .80 * sin(deg(a))
            tube([(d * x, y, .05), (d * x * 1.04, y - .08, .07)], .006, k.metal)
            gem(d * x * 1.04, y - .11, .08, .035, k.stone, stretch=1.5, setting=k.metal)
    with group(0, .84, .08, size=.5):
        lotus_side(lilac, pink, k)


def atan(x): return math.atan(x)


def lotus_side(outer, inner, k):
    """A lotus seen from the side."""
    for row, (n, spread, l, w, mat, z) in enumerate(((7, 78, .44, .13, outer, -.02), (6, 58, .46, .12, inner, .04), (5, 38, .42, .11, outer, .09), (3, 18, .34, .09, inner, .14))):
        for i in range(n):
            q = i / (n - 1) * 2 - 1
            leaf(q * .10, -.14, z, l * (1 - .18 * abs(q)), w, PI / 2 - deg(spread) * q, mat, bend=.35 * q, ridge=.2)
    gem(0, .0, .22, .07, k.stone, stretch=1.3, setting=k.metal)


def f_svip_2(k):  # a palace: arches all round, domes and minarets above
    ivory = k('ivory', (.86, .80, .68))
    band(P - .02, .025, .08, k.metal)
    band(.83, .022, .08, k.metal)
    n = 28
    for i in range(n):
        a = TAU * i / n + TAU / n / 2
        with group(P * 1.03 * cos(a), P * 1.03 * sin(a), .02, a - PI / 2, .115):
            tube([(-.6, 0, 0), (-.6, .45, 0), (-.42, .72, 0), (0, 1.0, 0), (.42, .72, 0), (.6, .45, 0), (.6, 0, 0)], .09, k.metal)
            ball(0, .38, 0, .22, k.stone)
    for x, y, s in ((0, .72, .27), (.25, .69, .17), (-.25, .69, .17)):
        box(x, y - s * .2, .06, s * .95, s * .5, s * .9, ivory, .006)
        with group(x, y + s * .03, .06, size=s * 1.25):
            dome(k.metal, ivory, k.stone)
        for d in (-1, 0, 1):
            slab([(x + d * s * .3 + s * .09 * px, y - s * .22 + s * .2 * py) for px, py in ((-1, -.9), (-1, .3), (0, 1), (1, .3), (1, -.9))], .02, k('night', (.004, .02, .16)), .002, z=.06 + s * .45)
    for d in (-1, 1):
        x = d * .43
        cyl(x, .72, .06, .030, .26, ivory)
        for h in (.66, .75, .84):
            torus(x, h, .06, .034, .009, k.metal, (PI / 2, 0, 0))
        with group(x, .85, .06, size=.13):
            dome(k.metal, ivory, k.stone)
    for d in (1, -1):
        with group(d * .30, -.78, .07, d * .34, .3):
            lantern(k.metal, k.stone)


def f_svip_3(k):  # two serpents wound round the ring, a jewel between them
    skin, belly, eye = k('skin', (.01, .30, .08), scales, 34.), k('belly', (.75, .55, .16), shader), k('eye', (1, .30, .0), fire)
    band(P - .02, .024, .06, k.metal)
    for d in (1, -1):
        pts = [(d * (.785 + .04 * sin(6 * a + 1)) * cos(a), (.785 + .04 * sin(6 * a + 1)) * sin(a), .05 + .045 * cos(6 * a + 1)) for a in [deg(-88 + 146 * i / 150) for i in range(151)]]
        tube(pts[::-1], .050, skin, taper=.22)
        tube([(x, y, z + .03) for x, y, z in pts[::-1]], .028, belly, taper=.2)
        x, y, z = pts[-1]
        with group(x - d * .03, y + .02, z + .10, d * .42, .52):
            beast_head(skin, k.metal, eye, k('tongue', (.7, .0, .02)), hood=belly)
    gem(0, .82, .10, .105, k.stone, stretch=1.25, setting=k.metal)
    for d in (-1, 1):
        gem(d * .15, .84, .08, .035, k.white, setting=k.metal)


def f_svip_4(k):  # crossed swords, a shield and spears round the ring
    red = k('red', (.25, .0, .008))
    band(P - .02, .06, .10, k.metal)
    rope(.785, .018, 90, k.second, z=.03)
    for d in (1, -1):
        with group(d * -.60, -.60, .10, d * -.785, .30):
            sword(k.second, k.metal, k.stone)
        with group(d * .29, .66, .0, d * -.85, .56):
            sword(k.second, k.metal, k.stone)
        with group(d * .74, -.30, .08, d * -1.1, .36):
            sword(k.second, k.metal, k.stone)
    with group(0, .72, .12, size=.46):
        shield(red, k.metal, k.stone, mark=lambda: great_crown(-.2, .62, 5, k.metal, k.second, red, k.stone, k.white, z=.12))
    for a in (150, 30, 180, 0):
        gem((P + .01) * cos(deg(a)), (P + .01) * sin(deg(a)), .12, .045, k.stone, setting=k.metal)


def f_svip_5(k):  # hearts and a silk bow
    pink, silk = k('pinkheart', (.85, .03, .16)), k('silk', (.95, .28, .42), enamel, .3)
    band(P - .02, .022, .08, k.metal)
    with group(size=.13) as h:
        heart(pink, .5, edge=k.metal)
    with group(size=.13) as g:
        heart(k.second, .5)
    ring(h, .805, 13, PI / 2 + TAU / 26, z=.04, skip=lambda i: i in (12, 0) or i in (6,), size=.155)
    ring(g, .80, 13, PI / 2, z=.05, skip=lambda i: i in (0, 6, 7), size=.085)
    with group(0, .78, .05, size=.56):
        bow(silk, k)
    with group(0, .79, .17, size=.21):
        heart(k.stone, .5, edge=k.metal)


def bow(silk, k):
    for d in (1, -1):
        for a, l, w in ((.38, .62, .30), (-.95, .60, .15)):
            v, f, n, m = [], [], 20, 8
            for j in range(n + 1):
                t = j / n
                half = w / 2 * (.25 + .75 * sin(PI * min(1, t * .8 + .05)) if a > 0 else .4 + .6 * t)
                for q in range(m + 1):
                    u = q / m * 2 - 1
                    x, y = l * (sin(PI * t * .5) if a > 0 else t), u * half
                    v.append((d * (x * cos(a) - y * sin(a)), x * sin(a) + y * cos(a), (.13 * sin(PI * t) if a > 0 else .05 * sin(5 * t)) + .05 * u * u + .015 * cos(9 * u)))
            f = [(j * (m + 1) + q, j * (m + 1) + q + 1, (j + 1) * (m + 1) + q + 1, (j + 1) * (m + 1) + q) for j in range(n) for q in range(m)]
            mesh('bow', v, f, silk, angle=70).modifiers.new('s', 'SOLIDIFY').thickness = .02
    oval(0, 0, .06, .1, (1, .8, .7), silk)


def f_svip_6(k):  # planets on their paths
    band(P - .02, .022, .07, k.metal)
    for r, tilt in ((.80, (.18, .10, 0)), (.86, (-.14, .20, 0))):
        torus(0, 0, 0, r, .007, k.second, tilt)
    worlds = [(58, .82, .13, (.0, .40, .50), True), (200, .84, .085, (.80, .22, .05), False), (320, .84, .10, (.30, .06, .65), True), (128, .86, .055, (.9, .65, .2), False), (262, .85, .06, (.05, .16, .7), False), (14, .88, .045, (.7, .7, .75), False)]
    for i, (a, r, s, c, rings) in enumerate(worlds):
        x, y = r * cos(deg(a)), r * sin(deg(a))
        with group(x, y, .05, size=s * 2):
            planet(k(f'world{i}', c), k.metal if rings else None)
    rnd = random.Random(6)
    for i in range(46):
        a, r = rnd.uniform(0, TAU), rnd.uniform(.77, .97)
        with group(r * cos(a), r * sin(a), .02, rnd.random(), rnd.uniform(.02, .06)):
            star(k.second if i % 2 else k.white, .5, 4, .3)


def planet(mat, rings=None, s=.5):
    ball(0, 0, 0, s, mat)
    if rings:
        for r, t in ((1.5, .07), (1.75, .045)):
            o = torus(0, 0, 0, s * r, s * t, rings, (1.25, .35, 0))


def f_svip_7(k):  # a phoenix with its wings round the photo
    fire, gold = k('fire', (.55, .03, .75), lambda n, c: shader(n, c, rough=.22, barbs=True)), k.plume
    rosy = k('rosy', (1, .16, .22), lambda n, c: shader(n, c, rough=.22, barbs=True))
    band(P - .02, .03, .07, k.metal)
    for d in (1, -1):
        for row, (n, l, mat, z) in enumerate(((15, .30, fire, -.10), (14, .23, rosy, -.05), (13, .15, gold, .0))):
            for i in range(n):
                a = deg(66 - 128 * i / (n - 1))
                q = a - deg(52) + .3 * i / n
                feather(d * .725 * cos(a), .725 * sin(a), z, l * (.75 + .5 * sin(PI * (.15 + .75 * i / n))), .042, q if d == 1 else PI - q, mat, k.metal, bend=.5 * d)
        for i in range(3):  # the tail
            q = deg(-62 - 14 * i)
            tube([(d * (.12 + .10 * i) * (1 + .3 * sin(t * 3)), -.70 - .26 * t, .05) for t in [j / 10 for j in range(11)]], .014, k.metal, taper=.5)
            gem(d * (.12 + .10 * i) * 1.05, -.95 + .03 * i, .07, .032, k.stone, setting=k.metal, stretch=1.4)
    with group(0, .72, .10, size=.5):
        oval(-.02, -.18, 0, .20, (.8, 1.3, .8), k.metal)
        with group(0, .10, 0):
            bird_head(k.metal, k.second, k.stone, k.stone, .8, 4)


def f_svip_8(k):  # a dragon lying round the photo, its head above
    skin, eye = k('dragon', (.55, .008, .01), scales, 26.), k('eye', (1, .45, .0), fire)
    band(P - .02, .022, .06, k.metal)
    path = [((.785 + .018 * sin(9 * a)) * cos(a), (.785 + .018 * sin(9 * a)) * sin(a), .03 + .03 * cos(5 * a)) for a in [deg(108 + 320 * i / 240) for i in range(241)]]
    tube(path[::-1], .068, skin, taper=.14)
    for i in range(8, 236, 7):
        x, y, z = path[i]
        a = math.atan2(y, x)
        s = .035 + .075 * i / 240
        spike(x + .04 * i / 240 * cos(a), y + .04 * i / 240 * sin(a), z, s * 1.5, s * .42, a - .5, k.metal, 4, blunt=.05)
    x, y, z = path[-1]
    with group(x - .20, y + .05, .16, 2.9, (.50, -.50, .50)):
        beast_head(skin, k.metal, eye, k('tongue', (.6, .02, .0)))
    for q in (0, 1):  # claws holding the ring
        a = deg((205, 340)[q])
        with group(.76 * cos(a), .76 * sin(a), .07, a + PI, .16):
            for i in range(4):
                tube([(0, 0, 0), (.3, (i - 1.5) * .2, .12), (.55, (i - 1.5) * .26, -.02)], .07, k.metal, taper=.1)
    for i in range(3):
        flame(-.24, .79 + .03 * i, .06, .17, .030, deg(178 + 14 * i), k('hot', (1, .10, .005), fire), .6)


def f_svip_9(k):  # tall angel wings and a halo
    ice = k('glass', (.55, .8, 1), crystal, .2)
    band(P - .02, .035, .09, k.metal)
    pearls(P, 64, .013, k.white, .10)
    for d in (1, -1):
        for row, (n, l, w, mat, z) in enumerate(((10, .46, .050, k.plume, -.14), (9, .34, .046, ice, -.08), (8, .24, .042, k.plume2, -.03), (7, .14, .034, k.plume, .02))):
            for i in range(n):
                t = i / (n - 1)
                a = deg(-52 + 92 * t)
                q = deg(-30 + 108 * t)
                feather(d * .72 * cos(a), .72 * sin(a), z + .01 * (i % 2), l * (.62 + .5 * t), w, q if d == 1 else PI - q, mat, k.metal, bend=.25 * d)
    torus(0, .87, .10, .17, .018, k('halo', (1, .78, .35), glowing, 2.2), (deg(68), 0, 0))
    gem(0, .77, .12, .06, k.white, setting=k.metal, stretch=1.2)


def f_svip_10(k):  # the emperor: rays, a black jewelled ring, wings, crown and pendants
    black = crystal('black', (.02, .02, .03), .1)
    for i in range(60):
        a = TAU * i / 60
        spike(.76 * cos(a), .76 * sin(a), -.10, .21 if i % 2 else .15, .018, a, k.metal, 4, blunt=.05)
    band(P - .02, .030, .12, k.metal)
    band(.79, .024, .10, k.metal)
    n = 40
    for i in range(n):
        a = TAU * i / n
        gem(.765 * cos(a), .765 * sin(a), .07, .034, black if i % 2 else k.white, turn=a, setting=k.second)
    R.angel_wings(P * .84, -.36, .40, 7, (k.plume, k.metal), (k.plume2, k.second), None, z=-.12)
    great_crown(.66, .31, 9, k.metal, k.second, material('velvet', (.10, .0, .02), rough=.7), black, k.white, z=.10)
    for x, y in ((.30, -.80), (-.30, -.80), (.44, -.72), (-.44, -.72)):
        gem(x, y, .08, .042, k.white, stretch=1.5, setting=k.metal)
    for a in (28, 152):
        x, y = .80 * cos(deg(a)), .80 * sin(deg(a))
        gem(x, y, .12, .06, black, setting=k.metal)


def f_blossom(k):  # one cherry branch, not a ring
    bark, pink, pale = k('bark', (.10, .035, .015), enamel, .6), k('pale', (.95, .42, .52)), k('paler', (.98, .74, .78))
    band(P - .015, .015, .05, k.metal)
    tube(arc(.77, deg(-150), deg(118), 120, .02, .014, 9), .032, bark, taper=.3)
    for a, l, q in ((95, .2, 150), (60, .20, 95), (20, .17, -20), (-20, .16, 30), (-70, .16, -110), (-120, .15, -100)):
        x, y = .77 * cos(deg(a)), .77 * sin(deg(a))
        tube([(x, y, .02), (x + l * .5 * cos(deg(q)), y + l * .5 * sin(deg(q)), .03), (x + l * cos(deg(q + 15)), y + l * sin(deg(q + 15)), .03)], .013, bark, taper=.4)
    with group() as g:
        blossom(pink, k.second)
    with group() as h:
        blossom(pale, k.stone)
    rnd = random.Random(3)
    for i in range(27):
        a = deg(-148 + 272 * i / 26)
        r = .80 + rnd.uniform(-.03, .10)
        copy(g if i % 3 else h, r * cos(a), r * sin(a), .06 + rnd.random() * .04, rnd.uniform(0, 6), rnd.uniform(.13, .22), rnd.uniform(-.3, .3), rnd.uniform(-.3, .3))
    g.location = h.location = (0, 0, -900)


def f_lantern(k):  # a crescent below, lanterns hanging from above
    green = k('green', (.0, .16, .07))
    band(P - .02, .025, .08, k.metal)
    tube(arc(.79, 0, TAU, 300, .02, .012, 36), .010, k.second)
    slab([(.97 * cos(a), .97 * sin(a)) for a in [deg(196 + 148 * i / 60) for i in range(61)]] + [(.81 * cos(a), .10 + .84 * sin(a)) for a in [deg(338 - 136 * i / 60) for i in range(61)]], .10, k.metal, .012, z=.0)
    for i in range(9):
        a = deg(222 + 12 * i)
        gem(.885 * cos(a), .015 + .885 * sin(a), .11, .026, k.stone, sides=6, setting=k.second)
    with group() as g:
        lantern(k.metal, k('light', (1, .55, .12), glowing, 1.4))
    for a, s, drop in ((62, .36, .14), (118, .36, .14), (34, .29, .12), (146, .29, .12), (90, .42, .14)):
        x, y = .80 * cos(deg(a)), .80 * sin(deg(a)) + .10
        copy(g, x, y - drop, .10, 0, s)
    g.location = (0, 0, -900)
    with group(0, .97, .05, size=.0001):
        pass


def f_truck(k):  # painted truck: petals, mirrors and tassels in every colour
    colors = [k(f'paint{i}', c) for i, c in enumerate(((.75, .0, .02), (.95, .50, .0), (.0, .30, .55), (.0, .38, .10), (.85, .04, .32), (.35, .03, .55)))]
    band(P - .02, .025, .07, k.metal)
    n = 24
    for i in range(n):  # scallops
        a = TAU * i / n
        cyl(.80 * cos(a), .80 * sin(a), .02, .088, .05, colors[i % 6], 'z')
        torus(.80 * cos(a), .80 * sin(a), .045, .072, .009, k.metal)
        cyl(.80 * cos(a), .80 * sin(a), .055, .040, .04, k.second if i % 2 else k('mirror', (.9, .95, 1), shader), 'z')
    with group() as g:
        blossom(colors[0], colors[1], n=8)
    with group() as h:
        blossom(colors[1], colors[4], n=8)
    for i in range(8):
        a = TAU * i / 8 + PI / 8
        copy(g if i % 2 else h, .79 * cos(a), .79 * sin(a), .10, a, .23)
    g.location = h.location = (0, 0, -900)
    for i in range(9):  # tassels
        x = -.40 + .1 * i
        y = -math.sqrt(.74 - x * x)
        tube([(x, y, .05), (x, y - .10, .05)], .007, k.metal)
        cyl(x, y - .12, .05, .018, .05, colors[i % 6], r2=.008)


def f_cricket(k):  # bats, a red ball and stumps
    willow, red, grip = k('willow', (.80, .52, .24)), k('red', (.42, .004, .008)), k('grip', (.0, .16, .05))
    band(P - .02, .055, .08, k('greenring', (.0, .12, .035)))
    band(P - .02, .012, .10, k.metal)
    band(.765, .012, .10, k.metal)
    for i in range(36):
        a = TAU * i / 36
        tube([(.735 * cos(a), .735 * sin(a), .085), (.752 * cos(a + .03), .752 * sin(a + .03), .085)], .006, k.pearl)
    for d in (1, -1):
        with group(d * .36, .74, .05, d * 1.05, .52):
            bat(willow, grip, k)
        with group(d * .74, -.42, .05, d * 2.55, .40):
            bat(willow, grip, k)
    with group(0, .80, .17, .5, .30):
        cricket_ball(red, k)
    with group(0, -.62, .0, 0, .0001):
        pass


def bat(willow, grip, k):
    slab([(-.11, -.55), (.11, -.55), (.12, .12), (.05, .24), (-.05, .24), (-.12, .12)], .09, willow, .03)
    cyl(0, .40, .045, .035, .36, grip)
    for i in range(5):
        torus(0, .27 + .065 * i, .045, .036, .008, k.pearl, (PI / 2, 0, 0))
    slab([(-.07, -.30), (.07, -.30), (.07, -.05), (-.07, -.05)], .098, k.metal, .004)


def cricket_ball(red, k):
    ball(0, 0, 0, .5, red)
    for d in (-.05, 0, .05):
        torus(0, 0, 0, math.sqrt(.25 - d * d) + .004, .012, k.pearl, (0, PI / 2 - .5, 0)).location = (d * cos(.5), 0, d * sin(.5))


def f_music(k):  # headphones over the photo, a wave of sound below
    pad, violet = k('pad', (.02, .01, .04), enamel, .5), k('violet', (.26, .02, .62))
    band(P - .02, .020, .06, k.metal)
    tube(arc(.86, deg(14), deg(166), 90, .02), .045, violet)
    tube(arc(.915, deg(22), deg(158), 90, .02), .016, k.metal)
    for d in (1, -1):
        with group(d * .82, .02, .06, 0, 1):
            oval(0, 0, .0, .15, (.75, 1.35, .8), pad)
            oval(d * .035, 0, .05, .125, (.7, 1.35, .7), violet)
            torus(d * .045, 0, .14, .065, .013, k.metal).scale = (.8, 1.4, 1)
            gem(d * .045, 0, .14, .045, k.stone, setting=None)
    light = k('sound', (.65, .12, 1), glowing, 1.6)
    for i in range(25):
        a = deg(222 + 96 * i / 24)
        h = .05 + .12 * abs(sin(i * 1.7) * cos(i * .6)) + .04 * sin(PI * i / 24)
        tube([(.76 * cos(a), .76 * sin(a), .04), ((.76 + h) * cos(a), (.76 + h) * sin(a), .04)], .015, light if i % 2 else k.metal)
    for x, y, t, s in ((-.70, .70, .3, .24), (.72, .66, -.3, .20)):
        with group(x, y, .10, t, s):
            note(k.second)


def note(mat):
    oval(-.22, -.38, 0, .16, (1.2, .9, .6), mat, .4)
    oval(.32, -.28, 0, .16, (1.2, .9, .6), mat, .4)
    tube([(-.06, -.34, 0), (-.06, .42, 0)], .045, mat)
    tube([(.48, -.24, 0), (.48, .52, 0)], .045, mat)
    slab([(-.10, .28), (.52, .40), (.52, .58), (-.10, .46)], .09, mat, z=-.045)


def f_cat(k):  # ears, paws, a bell
    fur, pink = k('fur', (.95, .86, .80), enamel, .5), k('inner', (.95, .30, .42), enamel, .5)
    band(P - .02, .075, .10, fur)
    band(P - .025, .012, .11, k.metal)
    for d in (1, -1):
        with group(d * .52, .62, .0, -d * .62, .40):
            slab([(-.46, -.28), (.46, -.28), (.34, .12), (.08, .56), (-.08, .56), (-.34, .12)], .22, fur, .08)
            slab([(-.26, -.14), (.26, -.14), (.18, .12), (0, .38), (-.18, .12)], .26, pink, .05)
        with group(d * .44, -.70, .12, d * .45, .26):
            paw(fur, pink)
        for i in range(3):
            tube([(d * .80, -.02 - .07 * i, .08), (d * .98, .02 - .10 * i, .10)], .007, k.metal, taper=.4)
    with group(0, .80, .10, size=.0001):
        pass
    with group(0, -.80, .12, size=.24):
        bell(k)
    with group(.24, .82, .1, -.2, .34):
        bow(pink, k)


def paw(fur, pink):
    oval(0, -.05, 0, .42, (1.1, 1, .6), fur)
    for i in range(4):
        a = deg(38 + 35 * i)
        ball(.42 * cos(a), .42 * sin(a) - .02, .05, .17, fur)
        ball(.42 * cos(a), .42 * sin(a) - .02, .17, .085, pink)
    oval(0, -.12, .2, .18, (1.2, .9, .5), pink)


def bell(k):
    ball(0, 0, 0, .46, k.metal)
    torus(0, .02, 0, .47, .05, k.metal, (PI / 2, 0, 0))
    torus(0, .52, 0, .10, .04, k.metal)
    ball(0, -.22, .40, .08, k.dark)
    box(0, -.36, .33, .05, .2, .1, k.dark)


def f_honey(k):  # honeycomb cells and bees
    honey, wax = k('honey', (1, .34, .01), crystal, .35), k('wax', (.85, .42, .05))
    band(P - .02, .02, .07, k.metal)
    s = .072
    for q in range(-9, 10):
        for r in range(-9, 10):
            x, y = s * 1.76 * (q + r / 2), s * 1.53 * r
            d = math.hypot(x, y)
            if .765 < d < (.97 if y > .15 or y < -.45 else .86):
                with group(x, y, .0):
                    pts = [(s * .96 * cos(PI / 6 + PI * i / 3), s * .96 * sin(PI / 6 + PI * i / 3), .05) for i in range(7)]
                    tube(pts, .013, k.metal)
                    if (q * 3 + r * 5) % 4:
                        slab([(px * .9, py * .9) for px, py, _ in pts[:6]], .045, honey, .01)
    for x, y, t, sz in ((.60, .56, -.6, .34), (-.74, -.40, .9, .28), (-.36, .80, .4, .24)):
        with group(x, y, .16, t, sz):
            bee(k)


def bee(k):
    yellow, black, wing = k('yellow', (.95, .50, .01)), k('black', (.012, .01, .01)), k('wing', (.75, .88, 1), crystal, .1)
    ball(0, .30, 0, .17, black)
    for i, m in enumerate((yellow, black, yellow, black, yellow)):
        r = (.20, .25, .27, .24, .15)[i]
        oval(0, .14 - .13 * i, 0, r, (1, .52, .9), m)
    spike(0, -.45, 0, .14, .03, -PI / 2, black, 6)
    out = []
    for d in (1, -1):
        with group(d * .10, .12, .16, 0, 1) as g:
            oval(d * .28, .10, 0, .30, (1, .48, .06), wing, d * .4)
            oval(d * .22, -.08, 0, .22, (1, .45, .06), wing, -d * .3)
        out.append(g)
        ball(d * .08, .34, .14, .05, k.white)
        tube([(d * .06, .42, 0), (d * .14, .58, 0)], .015, black)
        ball(d * .14, .58, 0, .03, black)
    return out


def f_candy(k):  # a candy cane ring with sweets
    white, pink = k('sugar', (.95, .93, .93)), k('stripe', (.90, .02, .10))
    mint, lemon, violet = k('mint', (.10, .75, .50)), k('lemon', (1, .65, .03)), k('grape', (.42, .08, .75))
    torus(0, 0, .02, .775, .048, white)
    for i in range(30):
        a0 = TAU * i / 30
        tube([((.775 + .052 * cos(q)) * cos(a0 + q * .028), (.775 + .052 * cos(q)) * sin(a0 + q * .028), .02 + .052 * sin(q)) for q in [-1.2 + 5.4 * j / 16 for j in range(17)]], .015, pink)
    for a, s, m in ((90, .33, pink), (52, .24, mint), (128, .24, lemon), (-52, .26, violet), (-128, .26, mint)):
        with group(.80 * cos(deg(a)), .80 * sin(deg(a)), .13, deg(a - 90) * .5, s):
            lolly(m, white, stick=False)
    for a, m in ((18, lemon), (162, violet), (-18, pink), (-162, lemon)):
        with group(.80 * cos(deg(a)), .80 * sin(deg(a)), .10, deg(a + 40), .22):
            sweet(m, white)


def lolly(mat, white, stick=True):
    cyl(0, 0, 0, .46, .14, white, 'z')
    tube([((.03 + .40 * t) * cos(t * 15), (.03 + .40 * t) * sin(t * 15), .08) for t in [i / 90 for i in range(91)]], .055, mat)
    if stick:
        tube([(0, -.4, 0), (0, -1.1, 0)], .04, white)


def sweet(mat, white):
    ball(0, 0, 0, .28, mat)
    for d in (1, -1):
        for i in range(5):
            leaf(d * .22, 0, 0, .32, .08, (0 if d == 1 else PI) + (i - 2) * .28, mat if i % 2 else white)


def f_neon(k):  # six-sided light tubes
    cyan, pink = k('cyan', (.0, .62, 1), glowing, 1.1), k('magenta', (1, .01, .42), glowing, 1.1)
    body = k('body', (.02, .022, .04), enamel, .3)
    def hexa(r, turn=0.): return [(r * cos(turn + PI * i / 3), r * sin(turn + PI * i / 3)) for i in range(6)]
    p = hexa(.965, PI / 6) + []
    revolve([(P - .02, 0), (P - .02, .06), (.80, .08), (.84, .0)], body, n=360, shape=lambda a: 1 + .0 * cos(6 * a))
    for i in range(6):  # six plates standing off the ring
        a = PI * i / 3 + PI / 6
        with group(turn=a - PI / 2):
            slab([(-.24, .80), (.24, .80), (.17, .955), (-.17, .955)], .08, body, .02)
            tube([(-.20, .825, .09), (-.145, .93, .09), (.145, .93, .09), (.20, .825, .09)], .012, cyan if i % 2 else pink)
            for d in (-1, 1):
                ball(d * .20, .815, .08, .018, k.metal)
    tube(arc(.752, 0, TAU, 120, .075), .011, cyan)
    for i in range(6):
        a = PI * i / 3
        tube(arc(.79, a - .26, a + .26, 20, .09), .011, pink if i % 2 else cyan)
        spike(.81 * cos(a), .81 * sin(a), .04, .12, .03, a, k.second, 3, blunt=.1)


def f_koi(k):  # two koi swimming round, water lilies
    water = k('water', (.02, .30, .45))
    red, white = k('koi', (.90, .10, .01), scales, 30.), k('koiwhite', (.92, .88, .82), scales, 30.)
    band(P - .02, .02, .07, k.metal)
    for j in range(3):
        for i in range(3):
            a = TAU * i / 3 + j * .5
            tube(arc(.76 + .045 * j, a, a + 1.5, 40, .0 + .02 * j, .012, 9), .010 - .002 * j, water)
    for a, m, f, s in ((62, red, white, .66), (242, white, red, .66)):
        x, y = .84 * cos(deg(a)), .84 * sin(deg(a))
        with group(x, y, .10, deg(a + 90), s):
            fish(m, f, k.dark)
    for a, s in ((150, .22), (-30, .22), (172, .13), (-8, .13)):
        with group(.84 * cos(deg(a)), .84 * sin(deg(a)), .06, 0, s, tilt=-.5):
            for i in range(9):
                petal(.42, .30, TAU * i / 9, .75, k('lily', (.95, .45, .60)), flare=.12, point=1)
            ball(0, 0, .12, .1, k.second)


# ------------------------------------------------------------------------------------------------ ornaments, about as wide as 1

MINI = {
    'vip_1': lambda k: ([leaf(0, -.42, .0, .5, .10, deg(90 + d * (18 + 26 * i)), k.metal if i % 2 else k.second, bend=d * .5) for d in (1, -1) for i in range(4)], gem(0, -.05, .12, .13, k.stone, setting=k.metal)),
    'vip_2': lambda k: shield(k('blue', (.004, .02, .09)), k.second, k.stone), 'vip_3': mini_vip_3,
    'vip_4': lambda k: ([leaf(0, 0, -.03, .5, .13, TAU * i / 6, k('green', (.01, .24, .05)), bend=.3) for i in range(6)], blossom(k('petalwhite', (.9, .9, .86)), k.metal, .34)),
    'vip_5': lambda k: moon(k), 'vip_6': lambda k: rose(k('rose', (.50, .0, .012), enamel, .38), k('green', (.012, .10, .02)), .42),
    'vip_7': lambda k: butterfly(k('pink', (.80, .03, .22)), k('violet', (.22, .02, .45)), k.metal, k.stone, .5),
    'vip_8': lambda k: [eye_feather(0, -.45, .02 * i, .92, deg(90 + 24 * (i - 2)), k.metal, k('green', (.02, .34, .10), lambda n, c: shader(n, c, rough=.25, barbs=True)), k('teal', (0, .42, .42)), k('blue', (.01, .04, .55), glowing, .25)) for i in range(5)],
    'vip_9': mini_vip_9, 'vip_10': mini_vip_10,
    'svip_1': lambda k: lotus_side(k('lotus', (.72, .10, .42)), k('lilac', (.30, .05, .62)), k),
    'svip_2': lambda k: (box(0, -.35, 0, .62, .2, .5, k('ivory', (.86, .80, .68))), place(lambda: dome(k.metal, None, k.stone, .55), 0, -.27)),
    'svip_3': lambda k: beast_head(k('skin', (.01, .30, .08), scales, 34.), k.metal, k('eye', (1, .30, 0), fire), k('tongue', (.7, 0, .02)), .62, hood=k('belly', (.75, .55, .16), shader)),
    'svip_4': lambda k: ([place(lambda: sword(k.second, k.metal, k.stone, .85), d * .12, -.1, 0, d * -.75) for d in (1, -1)], place(lambda: shield(k('red', (.25, 0, .008)), k.metal, k.stone, .32), 0, 0, .06)),
    'svip_5': lambda k: heart(k('pinkheart', (.85, .03, .16)), .46, edge=k.metal),
    'svip_6': lambda k: planet(k('world', (0, .40, .50)), k.metal, .27),
    'svip_7': lambda k: place(lambda: (bird_head(k.metal, k.second, k.stone, k.stone, .75, 4), [feather(-.05, -.1, -.05, .5, .09, deg(200 + 24 * i), k('fire', (.55, .03, .75), lambda n, c: shader(n, c, rough=.22, barbs=True)), k.metal, bend=.3) for i in range(5)]), 0, -.05),
    'svip_8': lambda k: place(lambda: beast_head(k('dragon', (.55, .008, .01), scales, 26.), k.metal, k('eye', (1, .45, 0), fire), k('tongue', (.6, .02, 0)), .6), -.02, -.1),
    'svip_9': lambda k: ([feather(d * .05, -.25, .02 * i, .56, .07, deg(90 - d * (18 + 20 * i)), k.plume if i % 2 else k.plume2, k.metal, bend=d * .3) for d in (1, -1) for i in range(5)], gem(0, -.12, .12, .17, k.white, setting=k.metal, stretch=1.2)),
    'svip_10': lambda k: great_crown(-.35, .80, 9, k.metal, k.second, material('velvet', (.10, 0, .02), rough=.7), k.stone, k.white),
    'blossom': lambda k: blossom(k('pale', (.95, .42, .52)), k.second, .48), 'lantern': lambda k: lantern(k.metal, k('light', (1, .55, .12), glowing, 1.4), .52),
    'truck': lambda k: (blossom(k('paint0', (.75, 0, .02)), k('paint1', (.95, .5, 0)), .5, 8), place(lambda: blossom(k('paint2', (0, .3, .55)), k.metal, .3, 8), 0, 0, .12)),
    'cricket': lambda k: (place(lambda: bat(k('willow', (.8, .52, .24)), k('grip', (0, .16, .05)), k), -.05, 0, -.1, -.6, .85), place(lambda: cricket_ball(k('red', (.42, .004, .008)), k), .16, -.2, .2, .4, .42)),
    'music': lambda k: note(k.metal), 'cat': lambda k: paw(k('fur', (.95, .86, .80), enamel, .5), k('inner', (.95, .30, .42), enamel, .5)),
    'honey': lambda k: bee(k), 'candy': lambda k: place(lambda: lolly(k('stripe', (.90, .02, .10)), k('sugar', (.95, .93, .93))), 0, .22, 0, .25, .85),
    'neon': lambda k: [tube([(r * cos(PI * i / 3 + PI / 6), r * sin(PI * i / 3 + PI / 6), 0) for i in range(7)], .035, k(*m)) for r, m in ((.44, ('cyan', (0, .62, 1), glowing, 1.1)), (.29, ('magenta', (1, .01, .42), glowing, 1.1)))] + [spike(0, -.2, 0, .4, .07, PI / 2, k.second, 4, blunt=.4)],
    'koi': lambda k: place(lambda: fish(k('koi', (.90, .10, .01), scales, 30.), k('koiwhite', (.92, .88, .82), scales, 30.), k.dark, .62), .08, 0, 0, .5),
}


def place(make, *a):
    with group(*a) as g:
        make()
    return g


def moon(k, s=.46):
    slab([(s * cos(a), s * sin(a)) for a in [deg(50 + 260 * i / 50) for i in range(51)]] + [(s * (.38 + .80 * cos(a)), s * .80 * sin(a)) for a in [deg(288 - 216 * i / 50) for i in range(51)]], .12 * s / .46, k.metal, .02)
    with group(s * .48, 0, .04, .2, s * .95):
        star(k('gold', GOLD, shader), .5)


# the size and the middle of an ornament that does not fill its picture by itself
FIT = {'vip_1': (1.6, 0, .30), 'vip_8': (1.35, 0, -.05), 'svip_1': (2.0, 0, 0), 'svip_2': (1.6, 0, -.05), 'svip_7': (1.6, .1, 0), 'svip_8': (1.6, 0, .15), 'svip_9': (1.45, 0, .1), 'svip_10': (1.6, 0, 0), 'music': (1.45, -.15, -.1), 'honey': (1.4, 0, .05),
       'candy': (1.25, 0, .1), 'koi': (2.0, 0, 0), 'lantern': (1.9, 0, 0), 'cricket': (1.8, 0, 0)}

FRAME = {n[2:]: f for n, f in list(globals().items()) if n.startswith('f_')}


def scene(px, samples, light=1.):
    R.studio()
    sc = bpy.context.scene
    cam = bpy.data.cameras.new('c')
    cam.lens, cam.sensor_width, cam.clip_end = 85, 36, 100
    o = bpy.data.objects.new('c', cam)
    o.location = (0, 0, 2 * cam.lens / cam.sensor_width)
    bpy.context.collection.objects.link(o)
    sc.camera = o
    sc.render.engine = 'CYCLES'
    c = sc.cycles
    c.device, c.samples, c.use_denoising, c.max_bounces, c.transmission_bounces, c.glossy_bounces = 'CPU', samples, True, 8, 6, 4
    c.caustics_reflective = c.caustics_refractive = False
    c.sample_clamp_indirect, c.adaptive_threshold = 6, .04
    sc.render.use_persistent_data = sc.render.film_transparent = True
    sc.render.resolution_x = sc.render.resolution_y = px
    sc.view_settings.view_transform, sc.view_settings.look = 'AgX', 'AgX - Very High Contrast'
    sc.view_settings.exposure = float(os.environ.get('EXPOSURE', -.25))
    sc.render.image_settings.file_format, sc.render.image_settings.color_mode = 'PNG', 'RGBA'
    return sc


def main(out, kind, *names):
    px, samples = int(os.environ.get('PX', 512)), int(os.environ.get('SAMPLES', 64))
    out = os.path.abspath(out)
    os.makedirs(out, exist_ok=True)
    for name in names or LOOK:
        if kind != 'hero' and os.path.exists(f'{out}/{kind}_{name}.png') and not os.environ.get('AGAIN'):
            continue
        bpy.ops.wm.read_factory_settings(use_empty=True)
        random.seed(name)
        k, move = Kit(name), None
        if kind == 'frame':
            FRAME[name](k)
            if '_' in name:
                nameplate(name.upper().replace('_', ' '), k.metal, k.dark, k.letters, y=-.86 if name not in ('svip_1',) else -.90, w=.20 + .03 * ('sv' in name))
        elif kind == 'mini':
            size, x, y = FIT.get(name, (1.7, 0, 0))
            with group(x, y, 0, 0, size):
                MINI[name](k)
        else:
            from heroes import HERO
            with group() as root:
                move = HERO[name](k)
        sc = scene(px, samples)
        frames = range(steps(name)) if move else [None]
        if move and os.environ.get('ONLY'):
            frames = [int(q) for q in os.environ['ONLY'].split(',')]
        for i in frames:
            if move:
                move(i / (steps(name) - 1), root)
            sc.render.filepath = f'{out}/{kind}_{name}' + (f'_{i:02}' if move else '') + '.png'
            if move and os.path.exists(sc.render.filepath) and not os.environ.get('AGAIN'):
                continue
            bpy.ops.render.render(write_still=True)
        print('made', kind, name, flush=True)


if __name__ == '__main__':
    main(*sys.argv[1:])
