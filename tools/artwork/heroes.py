"""The entrances of designs.py: each one is a model of its own with a movement of its own.

Every function builds its model and returns move(t, root), t from 0 to 1. The picture fades in and out in pack_designs.py.
"""
import bpy

import render as R
from designs import (GOLD, STEEL, bat, bee, bell, bow, cricket_ball, lolly, lotus_side, mini_vip_3, mini_vip_9, note, paw, place, planet)  # noqa: F401
from kit import *


def ease(t, a=0., b=1.):
    """0 before a, 1 after b, soft in between."""
    t = max(0., min(1., (t - a) / (b - a)))
    return 1 - (1 - t) ** 3


def swing(t, times=2.): return sin(TAU * t * times)


def flash(k): return k('beam', (1, .72, .30), glowing, 1.2)


def h_vip_1(k):  # a winners' cup rises between laurel leaves and turns
    with group() as cup:
        lathe([(.0001, -.46), (.24, -.46), (.24, -.36), (.18, -.33), (.07, -.27), (.05, -.16), (.09, -.12), (.05, -.08), (.12, -.04), (.27, .06), (.33, .22), (.35, .40), (.37, .44), (.34, .44), (.31, .24), (.24, .10), (.0001, .06)], k.metal, n=96)
        for d in (1, -1):
            tube([(d * x, y, 0) for x, y in ((.33, .36), (.46, .38), (.52, .28), (.46, .14), (.34, .08), (.24, .04))], .028, k.second)
        for i in range(8):
            a = TAU * i / 8
            with group(.345 * cos(a), .30, .345 * sin(a), 0, .16, yaw=PI / 2 - a):
                star(k.second, .5)
        box(0, -.52, 0, .52, .10, .52, k.dark, .02)
        torus(0, .10, 0, .275, .014, k.second, (PI / 2, 0, 0))
    leaves = []
    for d in (1, -1):
        with group() as g:
            for i in range(11):
                a = deg(-74 + 12.5 * i)
                for q in (.55, -.45):
                    b = a + PI / 2 - q
                    leaf(d * .74 * cos(a), .74 * sin(a), 0, .20, .042, b if d == 1 else PI - b, k.metal if q > 0 else k.second, bend=.25 * d)
        leaves.append(g)
    def move(t, root):
        e = ease(t, 0, .45)
        cup.location, cup.rotation_euler, cup.scale = (0, -.9 + .9 * e, .1), (.12, 5 * e + .8 * t, 0), (1.05,) * 3
        for g, d in zip(leaves, (1, -1)):
            q = ease(t, .15, .6)
            g.location, g.rotation_euler, g.scale = (d * .6 * (1 - q), 0, -.1), (0, 0, d * (1 - q) * 1.2), (.2 + .8 * q,) * 3
    return move


def h_vip_2(k):  # a knight's helmet; the visor opens on burning eyes
    blue = k('plume2b', (.01, .06, .55), lambda n, c: shader(n, c, rough=.3, barbs=True))
    with group() as head:
        lathe([(.0001, .46), (.12, .44), (.25, .36), (.33, .22), (.36, .04), (.355, -.14), (.32, -.34), (.27, -.42), (.30, -.50), (.40, -.60)], k.metal, n=96)
        slab([(-.025, .50), (.025, .50), (.025, -.05), (-.025, -.05)], .06, k.second, z=.33)
        torus(0, -.36, 0, .33, .022, k.second, (PI / 2, 0, 0))
        torus(0, -.59, 0, .40, .026, k.second, (PI / 2, 0, 0))
        oval(0, .05, .10, .30, (1, .42, 1), k('hollow', (.002, .002, .004), enamel, .6))
        for d in (1, -1):
            oval(d * .12, .06, .385, .036, (1.6, .7, .5), k('eyes', (.1, .5, 1), glowing, 3.))
        plumes = []
        for i in range(9):
            with group() as g:
                feather(0, .42, -.02 - .05 * i, .62 - .02 * i, .11, deg(100 + 7 * i), blue if i % 2 else k.plume, k.second, bend=1.1)
            plumes.append(g)
    with group() as visor:
        v, f, n, m = [], [], 40, 10
        for i in range(n + 1):
            a = -1.35 + 2.7 * i / n
            for j in range(m + 1):
                h = .15 - .42 * j / m
                r = .385 + .11 * cos(a) ** 8 * sin(PI * min(1, .15 + .8 * j / m))
                v.append((r * sin(a), h, r * cos(a)))
        f = [(i * (m + 1) + j, i * (m + 1) + j + 1, (i + 1) * (m + 1) + j + 1, (i + 1) * (m + 1) + j) for i in range(n) for j in range(m)]
        mesh('visor', v, f, k.metal).modifiers.new('s', 'SOLIDIFY').thickness = .02
        for h in (-.08, -.14, -.20):
            for d in (1, -1):
                for q in (.35, .6, .85):
                    a = d * q
                    r = .40 + .11 * cos(a) ** 8
                    oval(r * sin(a), h, r * cos(a), .022, (1.4, .6, 1), k.dark)
        for d in (1, -1):
            cyl(d * .385, .08, 0, .06, .04, k.second, 'x')
    visor.parent = head
    def move(t, root):
        head.location, head.scale = (0, -.12, -.3 + .3 * ease(t, 0, .4)), (1.18,) * 3
        head.rotation_euler = (.10, -1.6 * (1 - ease(t, 0, .45)) + .25 * sin(4 * t), 0)
        q = ease(t, .42, .62)
        visor.location, visor.rotation_euler = (0, .10 * q, 0), (-1.0 * q, 0, 0)
        for i, g in enumerate(plumes):
            g.rotation_euler = (0, 0, .07 * sin(9 * t - i * .5))
    return move


def h_vip_3(k):  # a sailing ship on the waves
    wood, sail, sea = k('wood', (.22, .07, .02), enamel, .4), k('sail', (.92, .88, .78), enamel, .7), k('seawave', (.0, .20, .30))
    with group() as ship:
        v, f, n, m = [], [], 24, 8
        for i in range(n + 1):
            t = i / n * 2 - 1
            half = .17 * (1 - abs(t) ** 3) + .012
            top = -.10 + .15 * t * t + (.05 if t < -.5 else 0)
            for j in range(m + 1):
                q = j / m * 2 - 1
                v.append((.62 * t * (1 + .10 * abs(q)), top - .30 * (1 - abs(q) ** 2.2) * (1 - .55 * abs(t) ** 3), half * q))
        f = [(i * (m + 1) + j, i * (m + 1) + j + 1, (i + 1) * (m + 1) + j + 1, (i + 1) * (m + 1) + j) for i in range(n) for j in range(m)]
        mesh('hull', v, f, wood).modifiers.new('s', 'SOLIDIFY').thickness = .03
        for s in (1, -1):
            for h in (0, -.06):
                tube([(.62 * t * 1.10, -.09 + h + .15 * t * t, s * (.175 * (1 - abs(t) ** 3) + .02)) for t in [i / 20 * 2 - 1 for i in range(21)]], .014, k.second)
            for i in range(6):
                ball(-.36 + .14 * i, -.21, s * .15, .024, k.stone)
        for x, h in ((-.28, .62), (.06, .78), (.36, .58)):
            tube([(x, -.15, 0), (x, h, 0)], .016, k.second)
            for y0, y1, w in ((-.02, .26, .20), (.29, .50, .15)):
                y1, y0 = y1 * h / .62, y0 * h / .62
                pts, fs = [], []
                for i in range(9):
                    for j in range(9):
                        u, q = i / 8 * 2 - 1, j / 8
                        pts.append((x + .10 * sin(PI * q) * (1 - .3 * u * u) + .02, y0 + (y1 - y0) * q, u * w * (1 - .18 * q)))
                fs = [(i * 9 + j, i * 9 + j + 1, (i + 1) * 9 + j + 1, (i + 1) * 9 + j) for i in range(8) for j in range(8)]
                mesh('sail', pts, fs, sail).modifiers.new('s', 'SOLIDIFY').thickness = .008
                tube([(x + .02, y1, -w * .84), (x + .02, y1, w * .84)], .010, k.second)
            slab([(x, h), (x - .16, h + .05), (x, h + .10)], .008, k.stone, .001)
        tube([(.60, .06, 0), (.86, .20, 0)], .014, k.second)
        slab([(.80, .17), (.40, .44), (.44, .08)], .006, sail, .001)
    waves = []
    for i in range(4):
        with group() as g:
            pts, fs = [], []
            for a in range(61):
                x = -1.5 + 3 * a / 60
                y = .045 * sin(x * 9 + i * 1.7) + .02 * sin(x * 17 + i)
                pts += [(x, y, 0), (x, y - .05, .12), (x, -.55, .16)]
            fs = [(a * 3 + j, a * 3 + j + 1, a * 3 + j + 4, a * 3 + j + 3) for a in range(60) for j in range(2)]
            mesh('wave', pts, fs, sea, angle=80)
            tube([pts[a * 3] for a in range(61)], .010, k.pearl)
        waves.append(g)
    def move(t, root):
        x = -1.5 * (1 - ease(t, 0, .5)) + .18 * t
        ship.location, ship.scale = (x, .02 + .02 * swing(t), -.05), (1.02,) * 3
        ship.rotation_euler = (.12, -.55, .05 * swing(t, 2.2))
        for i, g in enumerate(waves):
            g.location = (.22 * sin(TAU * t + i * 1.6), -.34 - .085 * i, -.30 + .28 * i)
    return move


def h_vip_4(k):  # a balloon carrying a garden rises
    green, dark = k('green', (.01, .30, .07)), k('leaf2', (.02, .13, .04))
    with group() as b:
        n = 16
        for i in range(n):
            a0 = TAU * i / n
            v, m = [], 24
            for j in range(m + 1):
                h = -1 + 2 * j / m
                r = .47 * math.sqrt(max(0, 1 - h * h)) if h > -.35 else .47 * math.sqrt(1 - .35 ** 2) * (1 - (-.35 - h) / .65 * .82)
                for q in range(5):
                    a = a0 + TAU / n * q / 4
                    rr = max(.0005, r * (1 + .05 * sin(PI * q / 4)))
                    v.append((rr * cos(a), .30 + .50 * h, rr * sin(a)))
            mesh('gore', v, [(j * 5 + q, j * 5 + q + 1, (j + 1) * 5 + q + 1, (j + 1) * 5 + q) for j in range(m) for q in range(4)], (green, k('cream', (.92, .86, .70)))[i % 2])
        torus(0, .27, 0, .485, .018, k.metal, (PI / 2, 0, 0))
        for i in range(16):
            a = TAU * i / 16
            gem(.49 * cos(a), .27, .49 * sin(a), .03, k.stone)
        for a in (.8, 2.3, 3.9, 5.5):
            tube([(.17 * cos(a), -.18, .17 * sin(a)), (.11 * cos(a), -.50, .11 * sin(a))], .007, k.metal)
        lathe([(.0001, -.68), (.10, -.68), (.13, -.50), (.14, -.49), (.12, -.49)], k('basket', (.30, .12, .03), enamel, .5), n=24)
        torus(0, -.49, 0, .135, .016, k.metal, (PI / 2, 0, 0))
        with group(size=.10) as f:
            blossom(k('petalwhite', (.95, .9, .86)), k.metal)
        for i in range(9):
            a = TAU * i / 9
            copy(f, .13 * cos(a), -.46 + .02 * (i % 2), .13 * sin(a), a, .10, yaw=PI / 2 - a)
            leaf(.13 * cos(a), -.50, .13 * sin(a), .16, .03, -PI / 2 + .3 * cos(a), dark if i % 2 else green)
        f.location = (0, 0, -900)
    def move(t, root):
        b.location, b.scale = (.05 * swing(t, 1), -1.5 + 1.52 * ease(t, 0, .6) + .04 * t, 0), (1.02,) * 3
        b.rotation_euler = (.10, 1.6 * t, .05 * swing(t, 1.5))
    return move


def h_vip_5(k):  # the moon turns into view, stars drop on their threads
    with group() as m:
        s = .62
        pale = k('moonmetal', (.90, .92, 1), lambda n, c: shader(n, c, rough=.34))
        pale.node_tree.nodes['Principled BSDF'].inputs['Emission Color'].default_value = (.6, .7, 1, 1)
        pale.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = .16
        slab([(s * cos(a), s * sin(a)) for a in [deg(48 + 264 * i / 70) for i in range(71)]] + [(s * (.36 + .80 * cos(a)), s * .80 * sin(a)) for a in [deg(290 - 220 * i / 70) for i in range(71)]], .16, pale, .035, z=-.08)
        for i in range(13):
            a = deg(88 + 184 * i / 12)
            for d in (1, -1):
                gem(.545 * cos(a) - .005, .545 * sin(a), d * .082, .026 if i % 2 else .040, k.stone if i % 2 == 0 else k.white, setting=k.second)
    stars = []
    for i, (x, y, z) in enumerate(((.02, .02, .42), (.42, .30, .28), (.52, -.22, .24), (.24, -.46, .20), (.72, .06, .20), (-.80, .55, .16), (-.82, -.42, .18), (.80, .62, .16))):
        with group() as g:
            star(k('gold', GOLD, shader), .5)
            star(k.white, .16)
            tube([(0, .5, 0), (0, 6, 0)], .010, k.second)
        stars.append((g, x, y, z))
    def move(t, root):
        m.rotation_euler, m.scale = (0, -2.6 * (1 - ease(t, 0, .5)) - .30 + .5 * t, .12 * swing(t, .7)), (1.05 * ease(t, 0, .3) + .01,) * 3
        m.location = (-.08, 0, 0)
        for i, (g, x, y, z) in enumerate(stars):
            q = ease(t, .10 + .04 * i, .45 + .04 * i)
            g.location, g.scale, g.rotation_euler = (x, y + 1.6 * (1 - q), .12), (z,) * 3, (0, 2 * t + i + 5 * (1 - q), 0)
    return move


def h_vip_6(k):  # a rose opens
    red, green = k('rose', (.52, .0, .012), enamel, .38), k('green', (.012, .13, .025))
    layers = []
    for j, (r, h, n, wide, fl) in enumerate([(.10, .50, 3, 2.6, 0), (.19, .48, 4, 2.2, .01), (.30, .42, 5, 1.8, .04), (.42, .33, 6, 1.5, .09), (.56, .22, 7, 1.3, .16), (.70, .10, 8, 1.25, .20)]):
        with group() as g:
            for i in range(n):
                petal(r, h, TAU * i / n + j * .7, wide, red, flare=fl, thick=.014, base=.6)
        layers.append(g)
    with group() as l:
        for i in range(7):
            leaf(0, 0, -.12, .98, .20, TAU * i / 7 + .3, green, bend=.3)
    drops = [ball(.45 * cos(a), .45 * sin(a), .25, .022, k.white) for a in (.4, 2.2, 3.7, 5.3)]
    def move(t, root):
        root.rotation_euler = (-.55 + .35 * ease(t, .1, .7), .25 * sin(2.5 * t), 1.2 * t)
        root.scale = (.35 + .60 * ease(t, 0, .6),) * 3
        for j, g in enumerate(layers):
            q = ease(t, .05 + .05 * (5 - j), .55 + .07 * (5 - j))
            g.scale = (.30 + .70 * q, .30 + .70 * q, 1.5 - .5 * q)
        l.scale = (ease(t, 0, .6) + .01,) * 3
        for d in drops:
            d.scale = (ease(t, .6, .8) + .001,) * 3
    return move


def h_vip_7(k):  # a great butterfly flies in with small ones round it
    pink, violet = k('pink', (.80, .03, .22)), k('violet', (.22, .02, .45))
    all_ = []
    for i, s in enumerate((1.45, .42, .36, .40, .30)):
        with group() as g:
            wings = butterfly(pink if i % 2 == 0 else violet, violet if i % 2 == 0 else pink, k.metal, k.stone, .5)
        all_.append((g, wings, s))
    def move(t, root):
        for i, (g, wings, s) in enumerate(all_):
            flap = .55 + .75 * (.5 + .5 * sin(TAU * t * (4 if i == 0 else 7) + i))
            for w, d in zip(wings, (1, -1)):
                w.rotation_euler, w.scale = (0, -d * flap * .9, 0), (d, 1, 1)
            if i == 0:
                e = ease(t, 0, .55)
                g.location, g.rotation_euler = (-1.3 * (1 - e) + .05 * swing(t, 1), -.7 * (1 - e) + .05 * swing(t, 2), .1), (-.35, .15, -.6 * (1 - e) + .08 * swing(t, 1))
            else:
                a = TAU * (i / 4 + t * (.7 if i % 2 else -.6))
                g.location, g.rotation_euler = (.78 * cos(a), .66 * sin(a), .2), (-.2, 0, .5 * sin(a * 2))
            g.scale = (s,) * 3
    return move


def h_vip_8(k):  # a peacock opens its tail
    green, blue, teal = k('green', (.02, .34, .10), lambda n, c: shader(n, c, rough=.25, barbs=True)), k('bluebody', (.005, .05, .55), scales, 60.), k('teal', (.0, .42, .42))
    heart = k('heart', (.01, .04, .55), glowing, .25)
    tail = []
    for row, (n, l, z) in enumerate(((13, 1.12, -.12), (12, .88, -.07), (9, .62, -.02))):
        for i in range(n):
            with group() as g:
                eye_feather(0, 0, z + .002 * (i % 2), l, 0, k.metal, green, teal, heart)
            tail.append((g, deg(-8 + 196 * i / (n - 1))))
    with group() as body:
        oval(0, -.20, .10, .17, (1, 1.5, .9), blue)
        tube([(0, -.05, .12), (.0, .10, .16), (-.01, .22, .17), (0, .32, .17)], .075, blue, taper=.7)
        with group(0, .36, .17, 0, .42):
            bird_head(blue, k.metal, k.white, k.stone, 1., 4)
        for d in (1, -1):
            oval(d * .16, -.22, .06, .13, (.5, 1.4, .8), k.plume, d * .3)
            tube([(d * .05, -.42, .08), (d * .07, -.60, .08), (d * .13, -.63, .12)], .014, k.metal)
    def move(t, root):
        root.scale = (.84,) * 3
        q = ease(t, .12, .62)
        for g, a in tail:
            g.location, g.rotation_euler = (0, -.30, 0), (0, 0, PI / 2 + (a - PI / 2) * (.06 + .94 * q) + .03 * sin(18 * t + a * 3) * q)
            g.scale = (.55 + .45 * q,) * 3
        body.location, body.rotation_euler, body.scale = (0, -.8 * (1 - ease(t, 0, .25)), 0), (0, -.3 + .5 * sin(3 * t), 0), (1.15,) * 3
    return move


def h_vip_9(k):  # ice shoots up around a great snowflake
    ice = k('ice', (.62, .86, 1), crystal, .10)
    rnd, spikes = random.Random(9), []
    for i in range(26):
        x = -.95 + 1.9 * i / 25
        l = .30 + .42 * rnd.random() + .35 * abs(x)
        with group() as g:
            spike(0, 0, 0, l, .055 + .03 * rnd.random(), PI / 2 - x * .75 + rnd.uniform(-.12, .12), ice, 6, rnd.uniform(-.2, .4), blunt=.74)
        spikes.append((g, x, -.98 + rnd.uniform(0, .06), rnd.uniform(-.2, .25), rnd.uniform(0, .25)))
    with group() as f:
        mini_vip_9(k)
        with group(turn=PI / 6, size=.55, z=-.03):
            mini_vip_9(k)
    def move(t, root):
        for g, x, y, z, late in spikes:
            q = ease(t, late, late + .3)
            g.location, g.scale = (x, y - .6 * (1 - q), z), (1, .1 + .9 * q, 1)
        e = ease(t, .15, .6)
        f.location, f.scale, f.rotation_euler = (0, .18 + .8 * (1 - e), .1), (1.15 * e + .01,) * 3, (.15 * sin(4 * t), .45 * sin(3 * t) + 2 * (1 - e), 1.1 * t)
    return move


def wheel(k, x, y, z, r, w, spokes=5):
    with group(x, y, z) as g:
        torus(0, 0, 0, r * .80, r * .22, k('tyre', (.012, .012, .014), enamel, .6)).scale = (1, 1, w / (r * .44))
        cyl(0, 0, 0, r * .62, w * .55, k('rimdark', (.03, .03, .035), shader), 'z')
        for i in range(spokes):
            a = TAU * i / spokes
            with group(0, 0, w * .40, a):
                slab([(-r * .10, 0), (r * .10, 0), (r * .06, r * .62), (-r * .06, r * .62)], w * .12, k.second, .004)
        torus(0, 0, w * .42, r * .62, r * .05, k.second)
        cyl(0, 0, w * .48, r * .13, w * .15, k.stone, 'z')
    return g


def car(k, paint, trim, glow=None):
    """A low sports car seen from the side, the front to the right. Our own shape."""
    prof = [(-.80, .02), (-.82, .16), (-.78, .235), (-.55, .265), (-.30, .33), (-.08, .335), (.12, .29), (.34, .205), (.62, .165), (.80, .10), (.84, .02), (.82, -.04), (-.78, -.04)]
    n, m, v = len(prof), 12, []
    for j in range(m + 1):
        q = j / m * 2 - 1
        for x, y in prof:
            roof = max(0, y - .17) / .165
            z = .33 * q * (1 - .26 * roof) * (1 - .10 * abs(x) ** 3)
            v.append((x * (1 - .05 * q * q * (x > .5)), y * (1 - .05 * q ** 4), z))
    f = [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(m) for i in range(n)] + [tuple(range(n)), tuple(reversed(range(m * n, m * n + n)))]
    o = bevel(mesh('body', v, f, paint, angle=28), .018, 3)
    glass = k('glassdark', (.006, .008, .014), enamel, .05)
    for d in (1, -1):  # side windows and door lines
        slab([(-.40, .20), (-.27, .305), (-.09, .31), (.08, .275), (.22, .205)], .02, glass, .004, z=d * .272 - .01)
        for x in (-.52, .52):
            o = torus(x, -.03, d * .335, .175, .022, trim)
            o.scale = (1, 1, .8)
        tube([(-.34, .02, d * .345), (.34, .0, d * .345)], .012, glow or trim)
        slab([(-.30, .10), (-.14, .15), (-.14, .06), (-.30, .04)], .02, glass, .004, z=d * .336 - .01)
        oval(.72, .115, d * .20, .055, (1.3, .5, .9), k('lamp', (.8, .92, 1), glowing, 4.))
        oval(-.80, .15, d * .20, .045, (.5, .5, 1.6), k('tail', (1, .01, .01), glowing, 3.))
    slab([(.10, .283), (.34, .200), (.32, .225), (.11, .305)], .46, glass, .004, z=-.23)
    slab([(-.98, .34), (-.66, .36), (-.66, .385), (-.98, .37)], .60, trim, .006, z=-.30)
    for d in (.18, -.18):
        slab([(-.84, .20), (-.78, .20), (-.78, .36), (-.84, .36)], .02, trim, .004, z=d)
    slab([(.60, -.055), (.90, -.045), (.90, -.025), (.60, -.03)], .62, trim, .004, z=-.31)
    return [wheel(k, x, -.04, d * .27, .165, .13 * d) for x in (-.52, .52) for d in (1, -1)]


def h_vip_10(k):  # a golden sports car drives in and turns
    with group() as c:
        wheels = car(k, shader('paint', (1, .50, .10), rough=.08), k('red', (.30, .0, .008)))
        gem(.86, .06, 0, .05, k.stone)
    def move(t, root):
        e = ease(t, 0, .55)
        c.location, c.scale = (-2.1 * (1 - e), -.10, -.5 * (1 - e)), (1.02,) * 3
        c.rotation_euler = (.24, -.25 - .55 * ease(t, .30, 1.), 0)
        for w in wheels:
            w.rotation_euler = (0, 0, -16 * e)
    return move


def h_svip_1(k):  # a lotus opens on the water and a jewel rises from it
    pink, lilac = k('lotus', (.80, .12, .42)), k('lilac', (.32, .05, .66))
    rows = []
    for j, (n, r, h, wide, mat, open_) in enumerate(((6, .24, .60, 1.2, lilac, .35), (8, .36, .62, 1.0, pink, .75), (10, .48, .60, .85, lilac, 1.10), (12, .58, .54, .75, pink, 1.40))):
        for i in range(n):
            a = TAU * i / n + j * .3
            with group() as g:
                leaf(0, 0, 0, h, .13, PI / 2, mat, bend=0, ridge=.15)
            rows.append((g, a, open_, r))
    pads = [cyl(.62 * cos(a), -.56, .62 * sin(a), .20, .02, k('pad', (.01, .20, .06))) for a in (.3, 1.4, 2.6, 3.8, 5.1)]
    with group() as j:
        gem(0, 0, 0, .19, k.stone, sides=10, setting=k.metal)
        with group(yaw=PI):
            gem(0, 0, 0, .19, k.stone, sides=10)
        for i in range(8):
            spike(.24 * cos(TAU * i / 8), .24 * sin(TAU * i / 8), 0, .10 if i % 2 else .16, .02, TAU * i / 8, k.metal, 4, blunt=.05)
    def move(t, root):
        root.rotation_euler, root.scale = (.42, .9 * t, 0), (1.12,) * 3
        q = ease(t, .05, .6)
        for g, a, o, r in rows:
            g.location = (.07 * cos(a), -.50, .07 * sin(a))
            g.rotation_euler = (.06 + o * q, PI / 2 - a, 0)
            g.scale = (1, .6 + .4 * q, 1)
        e = ease(t, .35, .8)
        j.location, j.scale, j.rotation_euler = (0, -.35 + .72 * e, 0), (e + .01,) * 3, (-.42, 3.5 * t, 0)
    return move


def h_svip_2(k):  # a palace rises, lamps in every window
    ivory, night = k('ivory', (.88, .80, .66)), k('windows', (1, .32, .03), glowing, .7)
    parts = []
    def tower(x, z, w, h, size, late):
        with group() as g:
            box(0, h / 2, 0, w, h, w, ivory, .01)
            for y in (0, h):
                box(0, y, 0, w * 1.12, .03, w * 1.12, k.metal, .008)
            for i in range(max(1, int(h / .22))):
                for yaw in (0, PI / 2, PI, -PI / 2):
                    with group(0, .10 + .22 * i, 0, yaw=yaw):
                        slab([(-.055, -.04), (.055, -.04), (.055, .07), (0, .13), (-.055, .07)], .012, night, .002, z=w / 2)
                        tube([(-.065, -.04, w / 2 + .008), (-.065, .07, w / 2 + .008), (0, .145, w / 2 + .008), (.065, .07, w / 2 + .008), (.065, -.04, w / 2 + .008)], .010, k.metal)
            with group(0, h + .01, 0, size=size):
                dome(k.metal, ivory, k.stone)
        parts.append((g, x, z, late))
    tower(0, 0, .46, .52, .52, .12)
    for d in (1, -1):
        tower(d * .40, .10, .24, .40, .28, .05)
        tower(d * .66, .16, .12, .74, .17, .20)
        tower(d * .30, -.30, .13, .86, .18, .26)
    with group() as gate:
        slab([(-.16, 0), (.16, 0), (.16, .22), (.10, .33), (0, .42), (-.10, .33), (-.16, .22)], .05, k.metal, .01, z=.24)
        slab([(-.11, 0), (.11, 0), (.11, .20), (.07, .28), (0, .34), (-.07, .28), (-.11, .20)], .06, k('blue', (.004, .03, .22)), .004, z=.24)
        box(0, -.03, .10, 1.7, .06, .9, k.metal, .012)
        box(0, -.09, .14, 1.85, .06, 1.05, ivory, .012)
    def move(t, root):
        root.rotation_euler, root.location, root.scale = (.20, .55 * sin(2.2 * t - 1.1), 0), (0, -.55, 0), (.96,) * 3
        for g, x, z, late in parts:
            q = ease(t, late, late + .35)
            g.location, g.scale = (x, 0, z), (.6 + .4 * q, .02 + .98 * q, .6 + .4 * q)
        gate.scale = (ease(t, 0, .2) + .01, 1, ease(t, 0, .2) + .01)
    return move


def h_svip_3(k):  # a cobra rises out of its coils, a jewel on its head
    skin, belly, eye = k('skin', (.01, .30, .08), scales, 30.), k('belly', (.75, .55, .16), shader), k('eye', (1, .30, .0), fire)
    with group() as coil:
        for i, (r, y) in enumerate(((.52, -.74), (.44, -.60), (.34, -.47))):
            torus(0, y, 0, r, .085, skin, (PI / 2 + .05 * (i - 1), 0, .05 * (1 - i)))
            torus(0, y - .065, 0, r + .045, .045, belly, (PI / 2 + .05 * (i - 1), 0, .05 * (1 - i)))
        tube([(.52, -.76, .1), (.72, -.80, .2), (.86, -.74, .2), (.95, -.62, .2)], .07, skin, taper=.1)
    c = bpy.data.curves.new('neck', 'CURVE')
    c.dimensions, c.bevel_depth, c.bevel_resolution = '3D', .095, 6
    sp = c.splines.new('POLY')
    sp.points.add(23)
    c.materials.append(skin)
    neck = bpy.data.objects.new('neck', c)
    bpy.context.collection.objects.link(neck)
    sp.use_smooth = True
    with group() as head:
        beast_head(skin, k.metal, eye, k('tongue', (.7, .0, .02)), .74, hood=belly)
        with group(0, .43, .16, 0, .30):
            great_crown(0, .85, 5, k.metal, k.second, k('velvet', (.0, .12, .04), enamel, .6), k.stone, k.white)
    def move(t, root):
        root.scale = (1.02,) * 3
        q = ease(t, .10, .6)
        coil.rotation_euler, coil.location = (.18, 2.2 * t, 0), (0, -.35 * (1 - ease(t, 0, .25)), 0)
        top = -.42 + .60 * q
        for i, p in enumerate(sp.points):
            u = i / 23
            p.co = (.30 * (1 - u) ** 2 * cos(5 * u) + .12 * sin(TAU * t * 1.2 + u * 4) * u * q, -.55 + (top + .55) * u, .05 + .10 * sin(PI * u), 1)
            p.radius = 1 - .25 * u
        x, y, z, _ = sp.points[-1].co
        head.location, head.rotation_euler, head.scale = (x, y + .05, z + .08), (-.12, .45 * sin(TAU * t * 1.2), -.20 * sin(TAU * t * 1.2)), (.55 + .45 * q,) * 3
    return move


def h_svip_4(k):  # two swords strike together behind a shield
    red = k('red', (.25, .0, .008))
    blades = []
    for d in (1, -1):
        with group() as g:
            sword(k.second, k.metal, k.stone, 1.35)
        blades.append((g, d))
    with group() as s:
        shield(red, k.metal, k.stone, .5, mark=lambda: great_crown(-.42, 1.0, 7, k.metal, k.second, red, k.stone, k.white, z=.2))
        for i in range(10):
            a = TAU * i / 10 + .3
            ball(.42 * cos(a), .46 * sin(a), .075, .02, k.second)
    def move(t, root):
        q = ease(t, .05, .38)
        hit = math.exp(-((t - .38) / .05) ** 2)
        for g, d in blades:
            g.location = (d * (-.30 - 1.3 * (1 - q)), -.42 + .9 * (1 - q), -.12 + .06 * d)
            g.rotation_euler = (0, 0, d * (-.72 + 1.4 * (1 - q) + .05 * hit))
        e = ease(t, .36, .62)
        s.location, s.scale, s.rotation_euler = (0, -.05, .1 + 1.0 * (1 - e)), (1.12 * (e + .001),) * 3, (0, 2.8 * (1 - e) + .3 * sin(5 * t), 0)
        root.location = (.02 * hit, .03 * hit, 0)
    return move


def h_svip_5(k):  # a heart with wings beats
    pink = k('pinkheart', (.85, .03, .16))
    with group() as h:
        heart(pink, .5, edge=k.metal)
        with group(0, .30, .10, 0, .42):
            great_crown(.12, .8, 5, k.metal, k.second, pink, k.stone, k.white)
        for i in range(24):
            x, y = heart_line(.41, 24)[i]
            gem(x, y, .15, .022, k.white)
    wings = []
    for d in (1, -1):
        with group() as g:
            for row, (n, l, mat) in enumerate(((8, .74, k.plume2), (7, .52, k('blush', (.98, .50, .56), lambda n, c: shader(n, c, rough=.25, barbs=True))), (6, .32, k.plume))):
                for i in range(n):
                    a = deg(-24 + 88 * i / (n - 1))
                    feather(d * (.04 + .02 * i), .03 * i, -.10 + .05 * row, l * (.7 + .4 * i / n), .062, a if d == 1 else PI - a, mat, k.metal, bend=.4 * d)
        wings.append((g, d))
    def move(t, root):
        e = ease(t, 0, .4)
        beat = 1 + .07 * max(0, sin(TAU * t * 3)) ** 3
        h.scale, h.rotation_euler, h.location = (1.05 * beat * e + .01,) * 3, (0, 2.6 * (1 - e) + .3 * sin(4 * t), 0), (0, -.10, .1)
        q = ease(t, .2, .55)
        for g, d in wings:
            g.location, g.scale = (d * .26, -.10, -.05), (.05 + .95 * q,) * 3
            g.rotation_euler = (0, d * (.35 + .45 * sin(TAU * t * 3)), d * .1)
        root.location = (0, .04 * swing(t, 1.5), 0)
    return move


def h_svip_6(k):  # a rocket circles a ringed world
    with group() as w:
        ball(0, 0, 0, .40, k('world', (.0, .34, .46), scales, 5.))
    with group() as rings:
        for r, th in ((.56, .012), (.62, .026), (.70, .012), (.75, .006)):
            torus(0, 0, 0, r, th, k.metal if th < .02 else k.second)
        for i in range(24):
            a = TAU * i / 24
            gem(.62 * cos(a), .62 * sin(a), .02, .018, k.stone)
    white, red = k('white2', (.92, .92, .95)), k('red', (.85, .10, .03))
    with group() as rk:
        lathe([(.0001, .30), (.05, .24), (.085, .12), (.095, .0), (.085, -.14), (.06, -.22), (.0001, -.22)], white, n=48)
        lathe([(.0001, .32), (.03, .275), (.062, .21), (.05, .21)], red, n=48)
        torus(0, -.10, 0, .09, .010, k.second, (PI / 2, 0, 0))
        cyl(0, .06, .08, .045, .05, k.second, 'z')
        ball(0, .06, .10, .034, k.stone)
        for i in range(3):
            a = TAU * i / 3 + .5
            with group(yaw=a):
                slab([(.06, -.02), (.18, -.20), (.18, -.32), (.06, -.18)], .016, red, .004, z=-.008)
        with group() as fire_:
            flame(0, -.21, 0, .32, .05, -PI / 2, k('burn', (1, .22, .01), fire), .3, 1.)
    moons = []
    for i, (c, s) in enumerate((((.8, .22, .05), .10), ((.30, .06, .65), .075), ((.9, .65, .2), .05))):
        with group() as g:
            ball(0, 0, 0, s, k(f'moon{i}', c))
        moons.append((g, i))
    def move(t, root):
        e = ease(t, 0, .4)
        w.scale, w.rotation_euler = (e + .01,) * 3, (.3, 2 * t, 0)
        rings.scale, rings.rotation_euler = (e + .01,) * 3, (1.22, .30, .8 * t)
        a = -2.6 + 6.4 * ease(t, 0, 1.) * .9
        x, z = .74 * cos(a), .74 * sin(a)
        rk.location, rk.scale = (x, .40 * sin(a + .8), z * .8), (.80,) * 3
        rk.rotation_euler = (0, 0, math.atan2(.34 * cos(a + .8), -.84 * sin(a)) - PI / 2)
        fire_.scale = (1, .8 + .35 * sin(40 * t), 1)
        for g, i in moons:
            b = TAU * (i / 3 + t * (.5 + .2 * i))
            g.location = (.92 * cos(b), .62 * sin(b), .3 * sin(b))
    return move


def wing_of(d, rows, metal, reach=1.):
    """One wing whose root is the origin; rows of (count, length, width, material)."""
    with group() as g:
        for row, (n, l, w, mat) in enumerate(rows):
            for i in range(n):
                u = i / (n - 1)
                a = deg(-62 + 104 * u)
                feather(d * reach * (.03 + .36 * u ** .8), reach * (.02 + .30 * u), -.06 + .045 * row, reach * l * (.62 + .5 * u), w, a if d == 1 else PI - a, mat, metal, bend=.35 * d)
        tube([(d * reach * (.02 + .38 * q ** .8), reach * (.02 + .31 * q), .08) for q in [i / 10 for i in range(11)]], .028, metal, taper=.5)
    return g


def h_svip_7(k):  # a phoenix rises with beating wings
    B = lambda n, c: shader(n, c, rough=.22, barbs=True)
    violet, rosy = k('fire', (.55, .03, .75), B), k('rosy', (1, .16, .10), B)
    wings = [(wing_of(d, ((10, .62, .062, violet), (9, .44, .058, rosy), (7, .26, .05, k.plume)), k.metal), d) for d in (1, -1)]
    with group() as body:
        oval(0, 0, .02, .13, (1, 1.7, .9), k.plume)
        for i in range(12):
            leaf(.09 * cos(i * 2.4), .14 - .03 * i, .10, .14, .035, -PI / 2 + .3 * cos(i * 2.4), rosy if i % 2 else k.metal)
        tube([(0, .16, .03), (.02, .28, .05), (.0, .36, .06)], .065, k.plume, taper=.7)
        with group(.0, .42, .06, 0, .46):
            bird_head(k.metal, k.second, k.stone, k.stone, 1., 5)
    tail = []
    for i in range(7):
        with group() as g:
            q = (i - 3) / 3
            tube([(q * .10 * u * 4 * (1 + .3 * sin(5 * u)), -.85 * u * (1 - .15 * abs(q)), 0) for u in [j / 16 for j in range(17)]], .016, k.metal, taper=.6)
            for j in range(5):
                u = .35 + .16 * j
                eye = (q * .10 * u * 4 * (1 + .3 * sin(5 * u)), -.85 * u * (1 - .15 * abs(q)))
                leaf(*eye, 0, .16, .04, -PI / 2 + .7, violet if j % 2 else rosy)
                leaf(*eye, 0, .16, .04, -PI / 2 - .7, rosy if j % 2 else violet)
            gem(q * .40 * 1.0 * (1 + .3 * sin(5)), -.88 * (1 - .15 * abs(q)), .02, .04, k.stone, setting=k.metal, stretch=1.4)
        tail.append((g, i))
    def move(t, root):
        e = ease(t, 0, .55)
        root.location, root.scale = (0, -1.3 * (1 - e) + .06 * swing(t, 2) + .02, 0), (.88,) * 3
        root.rotation_euler = (0, .35 * sin(3 * t), 0)
        for g, d in wings:
            f = sin(TAU * t * 2.5)
            g.location, g.rotation_euler = (d * .09, .02, 0), (.15 * f, d * (.15 + .45 * f), d * (.20 + .28 * f))
        for g, i in tail:
            g.location, g.rotation_euler = (0, -.16, -.03), (0, 0, .10 * sin(TAU * t * 1.5 + i * .5))
    return move


def h_svip_8(k):  # a dragon flies in a long wave, breathing fire
    skin, eye, hide = k('dragon', (.55, .008, .01), scales, 22.), k('eye', (1, .45, .0), fire), k('hide', (.38, .01, .02), enamel, .4)
    n = 26
    beads = []
    for i in range(n):
        u = i / (n - 1)
        with group() as g:
            r = .115 * (1 - .82 * u) * (1 + .25 * sin(PI * min(1, u * 2)))
            oval(0, 0, 0, r, (1.5, 1, 1), skin)
            spike(-.01, r * .8, 0, r * 1.5, r * .30, PI / 2 + .5, k.metal, 4, blunt=.05)
            oval(0, -r * .35, 0, r * .8, (1.4, .8, .8), k('belly', (.80, .42, .06), shader))
        beads.append((g, u))
    with group() as head:
        beast_head(skin, k.metal, eye, k('tongue', (.6, .02, .0)), .62)
        with group(.44, -.06, 0) as breath:
            for i, a in enumerate((-.30, -.12, .06)):
                flame(0, 0, 0, .55, .085, a, k('burn', (1, .16, .01), fire), .5 * (-1) ** i, .8)
    wings = []
    for d in (1, -1):
        with group() as g:
            tips = [(.62, .30), (.66, .02), (.52, -.20), (.30, -.30)]
            bone = (.20, .36)
            line = [(0, 0), bone]
            for i, (x, y) in enumerate(tips):
                line.append((x, y))
                if i < 3:
                    nx, ny = tips[i + 1]
                    line.append(((x + nx) / 2 * .84, (y + ny) / 2 * .80))
            slab(line, .008, hide, .001)
            tube([(0, 0, .01), (*bone, .01)], .028, k.metal, taper=.7)
            for x, y in tips:
                tube([(*bone, .01), ((bone[0] + x) / 2 + .02, (bone[1] + y) / 2 + .03, .01), (x, y, .01)], .016, k.metal, taper=.3)
            spike(bone[0], bone[1], 0, .10, .02, 2., k.metal, 5, blunt=.1)
        wings.append((g, d))
    def move(t, root):
        root.scale = (1.0,) * 3
        go = ease(t, 0, .6)
        def at(u):
            s = -1.75 * u - 1.35 + 1.62 * go
            return s, .30 * sin(4.2 * s + 1.0 + TAU * t * .6) * (1 - .15 * u) + .02, .22 * cos(4.2 * s + TAU * t * .6)
        for g, u in beads:
            x, y, z = at(u)
            x2, y2, _ = at(u + .01)
            g.location, g.rotation_euler = (x, y, z), (0, 0, math.atan2(y - y2, x - x2))
        x, y, z = at(-.03)
        x2, y2, _ = at(.02)
        a = math.atan2(y - y2, x - x2)
        head.location, head.rotation_euler = (x + .06, y + .03, z + .04), (0, .15, a * .6)
        b = ease(t, .55, .70) * (1 - ease(t, .90, 1.1) * .4)
        breath.scale = (b + .001, b + .001, b + .001)
        x, y, z = at(.20)
        for g, d in wings:
            f = sin(TAU * t * 2.5)
            g.location, g.scale = (x - .02, y + .06, z + d * .08), (-1.0, 1.0, 1)
            g.rotation_euler = (d * (.35 + .75 * f), 0, .1)
    return move


def h_svip_9(k):  # a great diamond turns between angel wings
    stone = crystal('big', (.80, .93, 1), .06)
    with group() as g:
        n, v, f = 16, [], []
        for r, h, o in ((.22, .24, 0), (.32, .15, .5), (.40, .02, 0), (.40, .0, 0), (.20, -.25, .5)):
            v += [(r * cos(TAU * (i + o) / n), h, r * sin(TAU * (i + o) / n)) for i in range(n)]
        v.append((0, -.50, 0))
        f.append(tuple(range(n)))
        for i in range(n):
            j = (i + 1) % n
            f += [(i, j, n + i), (n + i, j, n + j), (n + i, n + j, 2 * n + j), (n + i, 2 * n + j, 2 * n + i), (2 * n + i, 2 * n + j, 3 * n + j, 3 * n + i), (3 * n + i, 3 * n + j, 4 * n + i), (4 * n + i, 3 * n + j, 4 * n + j), (4 * n + i, 4 * n + j, 5 * n)]
        mesh('diamond', v, f, stone, smooth=False)
    ice = k('glass', (.55, .8, 1), crystal, .2)
    wings = [(wing_of(d, ((11, .70, .062, k.plume), (10, .50, .058, ice), (8, .30, .05, k.plume2)), k.metal, 1.05), d) for d in (1, -1)]
    halo = torus(0, .52, 0, .24, .020, k('halo', (1, .78, .35), glowing, 2.2), (deg(72), 0, 0))
    def move(t, root):
        e = ease(t, 0, .45)
        g.location, g.rotation_euler, g.scale = (0, -.02 + 1.2 * (1 - e) + .03 * swing(t, 1.5), .1), (.22, 3.2 * t + 4 * (1 - e), .08), (1.0,) * 3
        q = ease(t, .22, .62)
        for w, d in wings:
            f_ = sin(TAU * t * 1.6)
            w.location, w.scale = (d * .20, -.22, -.12), (.05 + .82 * q,) * 3
            w.rotation_euler = (0, d * (.12 + .20 * f_), d * (-.9 * (1 - q) + .10 + .10 * f_))
        halo.scale, halo.location = (ease(t, .5, .75) + .001,) * 3, (0, .50 + .03 * swing(t, 1.5), 0)
    return move


def h_svip_10(k):  # the emperor's throne, rays behind it, the crown coming down
    velvet, black = k('velvet', (.20, .0, .012), enamel, .55), crystal('black', (.02, .02, .03), .1)
    with group() as rays:
        for i in range(40):
            a = TAU * i / 40
            spike(.30 * cos(a), .30 * sin(a), 0, .80 if i % 2 else .58, .030, a, k.metal if i % 2 else k.second, 4, blunt=.03)
    with group() as th:
        slab([(-.27, -.35), (.27, -.35), (.29, .28), (.20, .42), (0, .52), (-.20, .42), (-.29, .28)], .09, k.metal, .03, z=-.16)
        slab([(-.20, -.28), (.20, -.28), (.215, .24), (.14, .35), (0, .42), (-.14, .35), (-.215, .24)], .12, velvet, .03, z=-.16)
        for x in (-.10, 0, .10):
            for y in (-.10, .05, .20):
                gem(x + (.05 if y == .05 else 0), y, -.03, .016, k.white)
        box(0, -.32, .06, .56, .10, .44, k.metal, .02)
        oval(0, -.25, .08, .27, (.92, .22, .72), velvet)
        for d in (1, -1):
            box(d * .29, -.10, .08, .075, .06, .40, k.metal, .02)
            ball(d * .29, -.09, .29, .055, k.metal)
            gem(d * .29, -.09, .33, .034, black, setting=k.second)
            for z in (.26, -.12):
                lathe([(.0001, -.62), (.045, -.60), (.03, -.52), (.05, -.46), (.03, -.40), (.045, -.34), (.045, -.14)], k.metal, n=24).location = (d * .27, 0, z)
            spike(d * .285, .28, -.11, .22, .035, PI / 2, k.metal, 6, blunt=.1)
            gem(d * .285, .30, -.05, .04, black, setting=k.second)
        gem(0, .46, -.05, .055, k.stone, setting=k.second, stretch=1.2)
        for i in range(3):
            box(0, -.65 - .07 * i, .10 + .05 * i, .80 + .22 * i, .07, .60 + .14 * i, k.metal if i % 2 == 0 else k('marble', (.02, .02, .022)), .012)
    with group() as cr:
        great_crown(0, .46, 9, k.metal, k.second, velvet, black, k.white)
    wings = [(wing_of(d, ((9, .66, .060, k.plume), (8, .46, .056, k.plume2), (6, .28, .05, k.plume)), k.metal, .95), d) for d in (1, -1)]
    def move(t, root):
        e = ease(t, 0, .4)
        root.scale, root.location = (.90,) * 3, (0, -.05, 0)
        rays.rotation_euler, rays.scale, rays.location = (0, 0, .7 * t), (ease(t, .15, .55) + .01,) * 3, (0, .12, -.45)
        th.location, th.rotation_euler, th.scale = (0, -.02 - 1.3 * (1 - e), 0), (.10, .30 * sin(2.4 * t - .8), 0), (.92,) * 3
        q = ease(t, .25, .62)
        for w, d in wings:
            w.location, w.scale = (d * .24, -.02, -.24), (.05 + .95 * q,) * 3
            w.rotation_euler = (0, d * .12, d * (-.8 * (1 - q) + .12 + .06 * swing(t, 1.6)))
        c = ease(t, .45, .85)
        cr.location, cr.rotation_euler = (0, 1.5 - 1.02 * c, .05), (.1, 2.2 * (1 - c) + .4 * sin(3 * t), 0)
    return move


def h_blossom(k):  # a cherry tree comes into bloom
    bark, pink, pale = k('bark', (.10, .035, .015), enamel, .6), k('pale', (.95, .40, .50)), k('paler', (.98, .74, .78))
    rnd, tips = random.Random(5), []
    def branch(x, y, z, a, l, r, depth):
        pts = [(x, y, z)]
        for i in range(6):
            a += rnd.uniform(-.18, .18)
            pts.append((pts[-1][0] + l / 6 * cos(a), pts[-1][1] + l / 6 * sin(a), pts[-1][2] + rnd.uniform(-.02, .02)))
        tube(pts, r, bark, taper=.62)
        if depth < 3:
            for d in ((-.62, .10, .62) if depth else (-.75, -.1, .6)):
                branch(*pts[-1], a + d + rnd.uniform(-.15, .15), l * .70, r * .6, depth + 1)
        tips.extend(pts[2:] if depth > 1 else [])
    branch(0, -.85, 0, PI / 2, .55, .075, 0)
    with group() as a_:
        blossom(pink, k.second)
    with group() as b_:
        blossom(pale, k.stone)
    flowers = []
    for i, (x, y, z) in enumerate(tips):
        for _ in range(2 if len(tips) < 140 else 1):
            f = copy(a_ if rnd.random() < .6 else b_, x + rnd.uniform(-.05, .05), y + rnd.uniform(-.05, .05), z + rnd.uniform(0, .12), rnd.uniform(0, 6), .1, rnd.uniform(-.5, .5), rnd.uniform(-.5, .5))
            flowers.append((f, rnd.uniform(.10, .19), rnd.uniform(.05, .5)))
    a_.location = b_.location = (0, 0, -900)
    lathe([(.0001, -.92), (.42, -.92), (.50, -.86), (.30, -.82), (.0001, -.80)], k('grass', (.03, .18, .04)), n=48)
    def move(t, root):
        root.rotation_euler, root.location = (0, .35 * sin(3 * t - 1), 0), (0, .06, 0)
        for f, s, late in flowers:
            f.scale = (s * ease(t, late, late + .25) + .0001,) * 3
    return move


def h_lantern(k):  # a magic lamp, its light rising as a crescent
    gold = k.metal
    with group() as lamp:
        lathe([(.0001, -.30), (.17, -.30), (.18, -.27), (.06, -.22), (.05, -.17), (.16, -.12), (.27, -.02), (.28, .05), (.20, .13), (.10, .16), (.11, .18), (.07, .24), (.02, .27), (.0001, .30)], gold, n=72)
        ball(0, .32, 0, .032, k.stone)
        tube([(.22, .0, 0), (.38, .02, 0), (.50, .10, 0), (.60, .22, 0), (.68, .24, 0)], .072, gold, taper=.45)
        tube([(-.25, .06, 0), (-.40, .16, 0), (-.52, .10, 0), (-.50, -.05, 0), (-.36, -.10, 0), (-.24, -.06, 0)], .026, gold)
        for i in range(14):
            a = TAU * i / 14
            gem(.285 * cos(a), .02, .285 * sin(a), .026, k.stone, setting=k.second)
    with group() as c:
        s = .30
        slab([(s * cos(a), s * sin(a)) for a in [deg(50 + 260 * i / 50) for i in range(51)]] + [(s * (.38 + .80 * cos(a)), s * .80 * sin(a)) for a in [deg(288 - 216 * i / 50) for i in range(51)]], .06, k('moonlight', (1, .70, .25), glowing, 1.3), .015)
        with group(s * .5, 0, .03, .2, .28):
            star(k('gold2', GOLD, shader), .5)
    lamps = []
    for i, (x, y, s) in enumerate(((-.70, .62, .34), (.74, .58, .30), (-.42, .80, .22), (.44, .84, .24))):
        with group() as g:
            lantern(gold, k('light', (1, .55, .12), glowing, 1.4))
            tube([(0, .5, 0), (0, 4, 0)], .012, k.second)
        lamps.append((g, x, y, s))
    smoke = [ball(0, 0, 0, .05, k('smoke', (.02, .45, .25), glowing, .5)) for _ in range(14)]
    def move(t, root):
        e = ease(t, 0, .4)
        lamp.location, lamp.rotation_euler, lamp.scale = (-.12 - 1.4 * (1 - e), -.52, 0), (.18, .3 * sin(3 * t), .16 * math.exp(-((t - .4) / .1) ** 2) + .05 * swing(t, 2)), (1.0,) * 3
        q = ease(t, .38, .8)
        c.location, c.scale, c.rotation_euler = (.56 - .54 * q, -.28 + .52 * q, .1), (.02 + 1.10 * q,) * 3, (0, .5 * sin(4 * t), 0)
        for i, b in enumerate(smoke):
            u = (i / 14)
            b.location = (.56 - .5 * u + .09 * sin(9 * u + 7 * t), -.27 + .42 * u, 0)
            b.scale = ((.35 + 1.0 * u) * q * (1 - .5 * u) + .001,) * 3
        for i, (g, x, y, s) in enumerate(lamps):
            p = ease(t, .1 + .06 * i, .5 + .06 * i)
            g.location, g.scale, g.rotation_euler = (x, y + .9 * (1 - p), -.1), (s,) * 3, (0, t * 2, .12 * sin(6 * t + i))
    return move


def h_truck(k):  # a painted truck rolls in
    P_ = [k(f'paint{i}', c) for i, c in enumerate(((.75, .0, .02), (.95, .50, .0), (.0, .30, .55), (.0, .38, .10), (.85, .04, .32), (.35, .03, .55)))]
    glass = k('glassdark', (.02, .05, .08), enamel, .05)
    with group() as tr:
        box(-.24, .10, 0, .94, .56, .46, P_[2], .015)  # the load bed
        for d in (1, -1):
            for i in range(4):  # painted panels
                x = -.59 + .235 * i
                box(x, .10, d * .235, .20, .44, .02, P_[(i * 2 + 1) % 6], .006)
                with group(x, .16, d * .25, 0, .17, yaw=0 if d == 1 else PI):
                    blossom(P_[(i + 4) % 6], P_[1], n=8)
                for q in range(6):
                    ball(x - .075 + .03 * q, -.08, d * .25, .013, k.second if q % 2 else k.metal)
            for y in (-.17, .37):
                tube([(-.72, y, d * .245), (.24, y, d * .245)], .018, k.metal)
            for i in range(16):
                spike(-.70 + .062 * i, .39, d * .235, .09, .028, PI / 2, P_[i % 6], 4, blunt=.3)
            for i in range(14):
                tube([(-.70 + .07 * i, -.19, d * .25), (-.70 + .07 * i, -.27, d * .25)], .009, k.second)
                ball(-.70 + .07 * i, -.28, d * .25, .013, P_[i % 6])
        box(.42, -.02, 0, .34, .34, .44, P_[0], .03)  # the cab
        slab([(.27, .14), (.58, .14), (.55, .33), (.30, .36)], .42, P_[0], .02, z=-.21)
        for d in (1, -1):
            slab([(.32, .16), (.53, .16), (.51, .30), (.33, .31)], .01, glass, .003, z=d * .215 - .005)
            with group(.42, -.02, d * .225, 0, .20, yaw=0 if d == 1 else PI):
                blossom(P_[1], P_[2], n=8)
            ball(.60, -.06, d * .15, .045, k('lamp', (1, .9, .6), glowing, 3.))
        slab([(.555, .15), (.585, .15), (.560, .31), (.53, .31)], .36, glass, .003, z=-.18)
        slab([(.20, .37), (.66, .44), (.70, .56), (.48, .66), (.20, .60)], .44, P_[4], .02, z=-.22)  # the crown over the cab
        for d in (1, -1):
            with group(.45, .52, d * .225, 0, .20, yaw=0 if d == 1 else PI):
                blossom(P_[1], P_[3], n=8)
            for i in range(9):
                ball(.23 + .055 * i, .385 + .0085 * i * .9, d * .225, .014, k.second)
        box(.63, -.17, 0, .05, .07, .48, k.metal, .012)
        for i in range(5):
            tube([(.60, .02 - .03 * i, -.10), (.60, .02 - .03 * i, .10)], .010, k.metal)
        box(-.08, -.22, 0, 1.30, .05, .34, k('under', (.02, .02, .025)), .01)
        wheels = [wheel(k, x, -.30, d * .19, .135, .10 * d, 8) for x in (-.55, -.24, .44) for d in (1, -1)]
    def move(t, root):
        e = ease(t, 0, .55)
        tr.location, tr.scale = (-2.2 * (1 - e) + .05, -.12 + .012 * sin(40 * t) * (1 - e), 0), (1.10,) * 3
        tr.rotation_euler = (.16, -.30 - .40 * ease(t, .35, 1.), .01 * sin(50 * t) * (1 - e))
        for w in wheels:
            w.rotation_euler = (0, 0, -17 * e)
    return move


def h_cricket(k):  # the ball breaks the wicket
    wood, red = k('willow', (.80, .50, .20)), k('red', (.42, .004, .008))
    sticks = []
    for i in range(3):
        with group() as g:
            lathe([(.0001, -.55), (.03, -.52), (.036, -.40), (.036, .40), (.030, .44), (.0001, .44)], wood, n=24)
            for y in (.30, .34):
                torus(0, y, 0, .037, .006, k.metal, (PI / 2, 0, 0))
        sticks.append((g, i - 1))
    bails = []
    for i in range(2):
        with group() as g:
            lathe([(.0001, -.075), (.012, -.07), (.012, -.03), (.02, 0), (.012, .03), (.012, .07), (.0001, .075)], k.metal, 'x', 20)
        bails.append((g, i * 2 - 1))
    with group() as b:
        cricket_ball(red, k)
    with group() as bt:
        bat(wood, k('grip', (0, .16, .05)), k)
    field = lathe([(.0001, 0), (.95, 0), (.98, -.03), (.0001, -.06)], k('grass', (.02, .20, .04), enamel, .7), n=72)
    pitch = box(0, .004, 0, .5, .01, 1.7, k('pitch', (.55, .36, .16), enamel, .8), .002)
    def move(t, root):
        root.rotation_euler, root.location = (.22, -.25 + .3 * t, 0), (0, 0, 0)
        field.location = (0, -.62, 0)
        pitch.location = (0, -.612, 0)
        hit = .36
        q, e = min(1, t / hit), ease(t, hit, 1.)
        b.location = (1.5 * (1 - q) + (.35 * e if t > hit else 0), .55 * (1 - q) - .05 + (.55 * sin(PI * min(1, e)) if t > hit else 0), .9 * (1 - q) + .10 + .5 * e)
        b.scale, b.rotation_euler = (.21 + .05 * e,) * 3, (9 * t, 14 * t, 0)
        for g, d in sticks:
            g.location = (d * .115 - .28 * e * (1 if d == 0 else .6), -.10 + .25 * sin(PI * e) * (d == 0) - .05 * e, -.35 * e * (d + 1.4) * .4)
            g.rotation_euler = (-.55 * e * (1 + .3 * d), 0, (.75 if d == 0 else .30 * d + .2) * e)
        for g, d in bails:
            g.location = (d * .058 - .35 * d * -e, .345 + .70 * sin(PI * min(1, e * .8)), -.2 * e)
            g.rotation_euler = (7 * e, 0, 9 * e * d)
        a = ease(t, 0, .3)
        bt.location, bt.scale, bt.rotation_euler = (-.66 - .8 * (1 - a), -.02, .15), (.95,) * 3, (0, .3, .25 + .10 * swing(t, 1))
    return move


def h_music(k):  # a guitar swings in, notes fly from it
    red, dark = k('guitar', (.40, .02, .50)), k('fret', (.05, .02, .01), enamel, .4)
    with group() as g:
        line = []
        for i in range(64):
            a = TAU * i / 64
            r = .30 + .055 * cos(2 * a) * 1.0 - .035 * sin(a) - .020 * cos(4 * a)
            line.append((r * 1.0 * cos(a) * (1.02 if sin(a) < 0 else .82), 1.12 * r * sin(a) - .32))
        slab(line, .13, red, .035, z=-.065)
        tube([(x * 1.0, y, .062) for x, y in line + line[:1]], .013, k.second)
        cyl(0, -.24, .060, .085, .02, dark, 'z')
        torus(0, -.24, .070, .090, .012, k.metal)
        box(0, -.46, .075, .18, .035, .03, dark, .006)
        box(0, .22, .055, .062, .74, .045, dark, .008)
        for i in range(11):
            box(0, -.08 + .058 * i, .080, .060, .006, .006, k.metal, .001)
        slab([(-.05, .56), (.05, .56), (.075, .80), (0, .84), (-.075, .80)], .05, red, .01, z=.02)
        for d in (1, -1):
            for y in (.62, .69, .76):
                tube([(d * .05, y, .045), (d * .11, y, .045)], .010, k.metal)
                ball(d * .115, y, .045, .017, k.pearl)
        for i in range(6):
            x = -.022 + .0088 * i
            tube([(x * 2.6, -.46, .096), (x, .60, .090)], .0025, k.metal)
        for a in (.6, 2.5, 3.8, 5.6):
            gem(.24 * cos(a), -.34 + .26 * sin(a), .07, .035, k.stone, setting=k.second)
    notes = []
    for i in range(6):
        with group() as n:
            note(k('noteglow', (.75, .20, 1), glowing, .9) if i % 2 else k.second)
        notes.append((n, i))
    def move(t, root):
        e = ease(t, 0, .45)
        g.location, g.scale = (.02, .06 - 1.4 * (1 - e), 0), (1.02,) * 3
        g.rotation_euler = (0, 3.5 * (1 - e) + .40 * sin(5 * t), -.42 + .10 * swing(t, 2.5) * e)
        for n, i in notes:
            u = (t * 1.3 + i / 6) % 1
            n.location = ((1 if i % 2 else -1) * (.20 + .62 * u), -.35 + 1.15 * u, .18)
            n.scale, n.rotation_euler = (.28 * sin(PI * u) * ease(t, .2, .5) + .001,) * 3, (0, 0, .35 * sin(7 * t + i))
    return move


def h_cat(k):  # a cat waves from a cushion
    fur, pink, dark = k('fur', (.95, .86, .80), enamel, .5), k('inner', (.95, .30, .42), enamel, .5), k('catdark', (.02, .012, .01))
    lathe([(.0001, -.80), (.52, -.78), (.62, -.68), (.52, -.58), (.0001, -.56)], k('cushion', (.50, .02, .14), enamel, .5), n=72)
    torus(0, -.68, 0, .615, .018, k.second, (PI / 2, 0, 0))
    with group() as body:
        oval(0, -.32, 0, .32, (.95, 1.0, .85), fur)
        oval(0, -.32, .10, .24, (.8, 1.0, .85), k('tummy', (1, .95, .92), enamel, .5))
        for d in (1, -1):
            oval(d * .20, -.52, .20, .11, (1, .7, 1.3), fur)
            oval(d * .20, -.52, .34, .055, (1, .8, .4), pink)
        with group(-.20, -.24, .20, .5, 1):
            oval(0, -.05, .02, .09, (.8, 1.5, .9), fur)
    with group() as head:
        oval(0, 0, 0, .36, (1.12, .92, .88), fur)
        for d in (1, -1):
            with group(d * .23, .26, 0, -d * .32, .36):
                slab([(-.42, -.28), (.42, -.28), (.08, .50), (-.08, .50)], .20, fur, .08, z=-.10)
                slab([(-.24, -.14), (.24, -.14), (.03, .30), (-.03, .30)], .06, pink, .03, z=.09)
            oval(d * .14, .02, .28, .062, (.85, 1.15, .5), dark)
            ball(d * .125, .05, .325, .020, k.white)
            oval(d * .23, -.09, .26, .05, (1.2, .7, .4), k('cheek', (1, .45, .50)))
            for i in range(3):
                tube([(d * .16, -.08 - .03 * i, .29), (d * .42, -.05 - .06 * i, .24)], .006, k.metal, taper=.4)
            tube([(0, -.09, .325), (d * .035, -.125, .325), (d * .075, -.10, .315)], .009, dark)
        oval(0, -.06, .32, .028, (1.3, .8, .6), pink)
    with group() as arm:
        oval(0, .14, 0, .10, (.8, 1.9, .8), fur)
        with group(0, .32, .02, 0, .26):
            paw(fur, pink)
    with group() as bl:
        bell(k)
        torus(0, .55, -.9, 1.25, .12, k('collar', (.65, .01, .05)), (PI / 2 - .15, 0, 0))
    with group() as tl:
        tube([(.10 * sin(4 * u) + .42 * u, .52 * u, 0) for u in [i / 16 for i in range(17)]], .075, fur, taper=.7)
    def move(t, root):
        e = ease(t, 0, .35)
        hop = abs(sin(PI * min(1, t / .5) * 2)) * (1 - e) * .5
        root.location, root.scale = (0, -1.2 * (1 - e) + hop + .10, 0), (1.12,) * 3
        body.rotation_euler = (0, .1 * sin(4 * t), 0)
        head.location, head.rotation_euler = (0, .16, .06), (.05, .22 * sin(4 * t), .10 * swing(t, 1.6))
        arm.location, arm.rotation_euler = (.27, -.20, .12), (0, 0, -.45 + .42 * swing(t, 4) * ease(t, .3, .5))
        bl.location, bl.scale, bl.rotation_euler = (0, -.14, .28), (.13,) * 3, (0, 0, .25 * swing(t, 4))
        tl.location, tl.rotation_euler = (.18, -.52, -.20), (0, 0, .25 * swing(t, 2) - .1)
    return move


def h_honey(k):  # a bee brings honey to the jar
    honey = k('honey', (1, .34, .01), crystal, .35)
    with group() as jar:
        lathe([(.0001, -.38), (.26, -.38), (.31, -.30), (.32, .05), (.26, .16), (.24, .20), (.0001, .20)], honey, n=72)
        for y, r in ((-.30, .318), (.04, .325), (.18, .25)):
            torus(0, y, 0, r, .016, k.metal, (PI / 2, 0, 0))
        for i in range(8):
            a = TAU * i / 8
            with group(.325 * cos(a), -.13, .325 * sin(a), 0, .10, yaw=PI / 2 - a):
                tube([(cos(PI * j / 3 + PI / 6), sin(PI * j / 3 + PI / 6), 0) for j in range(7)], .10, k.metal)
    drips = []
    for i in range(11):
        a = TAU * i / 11
        with group() as g:
            oval(.255 * cos(a), .10, .255 * sin(a), .055, (.9, 1.6 + .7 * (i % 3), .7), k('drip', (1, .30, .01), enamel, .08))
        drips.append(g)
    with group() as lid:
        lathe([(.0001, .28), (.05, .27), (.27, .20), (.28, .16), (.0001, .16)], k('drip', (1, .30, .01), enamel, .08), n=48)
        tube([(.02, .22, 0), (.10, .52, 0), (.16, .70, 0)], .020, k('stick', (.40, .18, .05)))
        for i in range(6):
            torus(.045 + .011 * i, .27 + .033 * i, 0, .055 + .012 * sin(PI * i / 5), .013, k('stick', (.40, .18, .05)), (PI / 2, 0, -.28))
    bees = []
    for i, s in enumerate((.80, .42, .34)):
        with group() as g:
            w = bee(k)
        bees.append((g, w, s, i))
    def move(t, root):
        e = ease(t, 0, .4)
        for q in (jar, lid, *drips):
            q.location, q.scale = (0, -.42 - 1.0 * (1 - e), 0), (1.12,) * 3
            q.rotation_euler = (.15, .8 * t, 0)
        for g, w, s, i in bees:
            a = TAU * (t * (.9 if i else .55) + i / 3) + (2.4 if i == 0 else 0)
            x, y = (.52 * cos(a), .42 + .16 * sin(2 * a)) if i == 0 else (.78 * cos(-a), .10 + .50 * sin(-a))
            g.location, g.scale = (x, y, .40 * sin(a) + .2), (s,) * 3
            g.rotation_euler = (-.4, -.4 * sin(a), .5 * sin(a))
            for q, d in zip(w, (1, -1)):
                q.rotation_euler = (0, d * .9 * sin(TAU * t * 7 + i), 0)
    return move


def h_candy(k):  # an ice cream sundae builds itself
    white, pink, mint, choc = k('sugar', (.95, .93, .93)), k('straw', (.95, .22, .36), enamel, .45), k('mint', (.20, .80, .55), enamel, .45), k('choc', (.12, .035, .012), enamel, .15)
    glass = crystal('bowl', (.9, .96, 1), .03)
    with group() as bowl:
        lathe([(.0001, -.78), (.24, -.78), (.24, -.74), (.05, -.70), (.04, -.50), (.12, -.44), (.36, -.22), (.42, -.06), (.40, -.05), (.33, -.20), (.10, -.40), (.0001, -.42)], glass, n=72)
        torus(0, -.055, 0, .412, .014, k.metal, (PI / 2, 0, 0))
    scoops = []
    for i, (x, y, z, m) in enumerate(((-.17, -.02, .06, pink), (.18, -.02, .05, mint), (0, .20, .02, k('vanilla', (.98, .86, .62), enamel, .45)))):
        with group() as g:
            ball(0, 0, 0, .215, m)
            for j in range(14):
                ball(.20 * cos(TAU * j / 14), -.09, .20 * sin(TAU * j / 14), .055, m)
        scoops.append((g, x, y, z))
    with group() as sauce:
        lathe([(.0001, .222), (.10, .195), (.17, .13), (.18, .10), (.0001, .10)], choc, n=48)
        for j in range(9):
            oval(.165 * cos(TAU * j / 9), .08 - .03 * (j % 3), .165 * sin(TAU * j / 9), .035, (1, 1.9, .8), choc)
        ball(0, .27, 0, .065, k('cherry', (.60, .0, .02)))
        tube([(0, .32, 0), (.03, .42, 0), (.09, .48, 0)], .009, k('stem', (.05, .16, .02)))
    with group() as wafer:
        slab([(0, -.28), (.15, .20), (-.15, .20)], .03, k('wafer', (.80, .42, .12), enamel, .5), .008)
    with group() as lol:
        lolly(k('stripe', (.90, .02, .10)), white)
    sprinkles = []
    rnd = random.Random(1)
    for i in range(34):
        with group() as g:
            oval(0, 0, 0, .018, (2.2, 1, 1), (pink, mint, k('lemon', (1, .65, .03)), k('grape', (.42, .08, .75)))[i % 4])
        a, r = rnd.uniform(0, PI), rnd.uniform(.05, .36)
        sprinkles.append((g, r * cos(a) * 1.1, .10 + .26 * rnd.random(), .22 * sin(a) + .05, rnd.uniform(.45, .75), rnd.uniform(0, 6)))
    def move(t, root):
        root.location, root.scale, root.rotation_euler = (0, .08, 0), (1.18,) * 3, (.10, .35 * sin(3 * t), 0)
        bowl.location = (0, -1.0 * (1 - ease(t, 0, .22)), 0)
        for i, (g, x, y, z) in enumerate(scoops):
            q = ease(t, .14 + .10 * i, .32 + .10 * i)
            g.location, g.scale = (x, y + 1.4 * (1 - q), z), (1, .85 + .15 * ease(t, .32 + .1 * i, .5 + .1 * i), 1)
        q = ease(t, .46, .62)
        sauce.location, sauce.scale = (0, .20 + .9 * (1 - q), .02), (1.08,) * 3
        q = ease(t, .55, .72)
        wafer.location, wafer.rotation_euler = (.33 + .8 * (1 - q), .34 + .3 * (1 - q), -.08), (0, 0, -.45)
        lol.location, lol.scale, lol.rotation_euler = (-.36 - .8 * (1 - q), .42 + .3 * (1 - q), -.10), (.42,) * 3, (0, 0, .40)
        for g, x, y, z, late, a in sprinkles:
            q = ease(t, late, late + .2)
            g.location, g.rotation_euler, g.scale = (x, y + 1.2 * (1 - q), z), (0, 0, a + 6 * (1 - q)), ((1 if t > late else .001),) * 3
    return move


def h_neon(k):  # a night car with lines of light
    cyan, mag = k('cyan', (.0, .62, 1), glowing, 1.1), k('magenta', (1, .01, .42), glowing, 1.1)
    with group() as c:
        wheels = car(k, k('night', (.012, .010, .030), enamel, .12), k('trim', (.02, .022, .03), shader), cyan)
        for d in (1, -1):
            tube([(-.78, .245, d * .30), (-.55, .272, d * .29), (-.30, .335, d * .25), (-.08, .342, d * .25), (.12, .30, d * .25), (.34, .215, d * .29), (.62, .175, d * .30), (.79, .105, d * .29)], .009, mag)
            for x in (-.52, .52):
                torus(x, -.04, d * .345, .115, .010, cyan)
        oval(0, -.19, 0, .55, (1.4, .02, .55), k('under', (.45, .02, 1), glowing, 1.6))
    gates = []
    for i in range(4):
        with group() as g:
            tube([(cos(PI * j / 3 + PI / 6), sin(PI * j / 3 + PI / 6), 0) for j in range(7)], .022, cyan if i % 2 else mag)
        gates.append((g, i))
    def move(t, root):
        e = ease(t, 0, .55)
        c.location, c.scale = (2.1 * (1 - e), -.18, .2), (.98,) * 3
        c.rotation_euler = (.22, PI + .35 + .55 * ease(t, .3, 1.), 0)
        for w in wheels:
            w.rotation_euler = (0, 0, -16 * e)
        for g, i in gates:
            u = (t * 1.1 + i / 4) % 1
            g.location, g.scale, g.rotation_euler = (0, .08, -1.2 + 1.0 * u), (.25 + .80 * u,) * 3, (0, 0, .5 * t)
    return move


def h_koi(k):  # two koi leap out of the water and circle
    red, white = k('koi', (.90, .10, .01), scales, 26.), k('koiwhite', (.95, .90, .84), scales, 26.)
    fins = k('fin', (1, .55, .30), crystal, .2)
    fs = []
    for i, m in enumerate((red, white)):
        with group() as g:
            fish(m, fins, k.dark)
            for x, y, s in ((-.1, .06, .08), (.12, .03, .07), (.02, -.05, .06)):
                oval(x, y, .10, s, (1.3, .8, .25), white if i == 0 else red)
        fs.append((g, i))
    rings, water = [], k('water', (.01, .30, .42))
    for i in range(3):
        rings.append((torus(0, 0, 0, .4, .018, water), i))
    lily = []
    for x, s in ((-.62, .34), (.66, .28), (.30, .20)):
        with group() as g:
            for row, (n, r, h) in enumerate(((8, .62, .18), (6, .42, .34))):
                for i in range(n):
                    petal(r * .8, h, TAU * i / n + row * .4, .8, k('lily', (.95, .40, .58)), flare=.1, point=1)
            ball(0, 0, .15, .1, k.second)
            cyl(.1, 0, -.05, .75, .03, k('pad', (.01, .22, .06)), 'z')
        lily.append((g, x, s))
    drops = [ball(0, 0, 0, .022, k('drop', (.6, .85, 1), crystal, .2)) for _ in range(22)]
    def move(t, root):
        for g, i in fs:
            a = TAU * (t * .95 + i / 2) + 3.6
            e = ease(t, 0, .3)
            g.location, g.scale = (.46 * cos(a), .08 + .42 * sin(a) - .9 * (1 - e), .22 * sin(a + i)), (.92,) * 3
            g.rotation_euler = (.3 * sin(9 * t + i), .25 * sin(12 * t + i * 2), a + PI / 2)
        for r, i in rings:
            u = (t * 1.5 + i / 3) % 1
            r.location, r.rotation_euler, r.scale = (0, -.62, 0), (PI / 2 - .28, 0, 0), (.4 + 1.7 * u, .4 + 1.7 * u, 1 - .9 * u)
        for g, x, s in lily:
            g.location, g.rotation_euler, g.scale = (x, -.60 + .015 * sin(6 * t + x), .15), (-1.05, 0, x * 3), (s,) * 3
        for i, d in enumerate(drops):
            u, a = (t * 1.6 + i * .37) % 1, i * 2.4
            d.location = (.62 * u * cos(a), -.60 + 1.5 * u * (1.05 - u) * (.8 + .4 * sin(i)), .3 * sin(a))
    return move


HERO = {n[2:]: f for n, f in list(globals().items()) if n.startswith('h_')}
