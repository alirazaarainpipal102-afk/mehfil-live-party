"""Shapes shared by the designs in designs.py, on top of the plain ones in render.py. Everything is modelled here; nothing is downloaded."""
import math
import random

import bpy

from render import (DIAMOND, FONT, TAU, ball, band, crystal, feather, gem, great_crown, leaf, material, mesh, revolve, rope, scroll, shader, text, tube)  # noqa: F401

PI = math.pi


def cos(a): return math.cos(a)
def sin(a): return math.sin(a)
def deg(a): return math.radians(a)


class group:
    """Everything made inside becomes one piece that can be placed, copied and moved."""
    def __init__(self, x=0., y=0., z=0., turn=0., size=1., tilt=0., yaw=0.):
        self.at = (x, y, z), (tilt, yaw, turn), size

    def __enter__(self):
        self.before = set(bpy.data.objects)
        self.o = bpy.data.objects.new('g', None)
        bpy.context.collection.objects.link(self.o)
        self.before.add(self.o)
        return self.o

    def __exit__(self, *_):
        for q in set(bpy.data.objects) - self.before:
            if q.parent is None:
                q.parent = self.o
        self.o.location, self.o.rotation_euler = self.at[0], self.at[1]
        self.o.scale = (self.at[2],) * 3 if isinstance(self.at[2], (int, float)) else self.at[2]


def copy(o, x=0., y=0., z=0., turn=0., size=1., tilt=0., yaw=0.):
    def again(q, parent):
        n = q.copy()
        n.parent = parent
        bpy.context.collection.objects.link(n)
        for c in q.children:
            again(c, n)
        return n
    n = again(o, o.parent)
    n.location, n.rotation_euler = (x, y, z), (tilt, yaw, turn)
    n.scale = (size,) * 3 if isinstance(size, (int, float)) else size
    return n


def ring(o, r, n, start=0., size=1., z=0., face=-PI / 2, skip=lambda i: False, sizes=None):
    """Copies a piece round the photo. [face] turns it so that its top looks outward."""
    for i in range(n):
        if not skip(i):
            a = start + TAU * i / n
            copy(o, r * cos(a), r * sin(a), z, a + face, sizes(i) if sizes else size)
    o.location = (0, 0, -900)  # the pattern itself is out of the picture


def bevel(o, w, seg=3):
    b = o.modifiers.new('b', 'BEVEL')
    b.width, b.segments, b.limit_method = w, seg, 'ANGLE'
    return o


def slab(points, thick, mat, edge=.012, z=0.):
    """A flat outline with thickness and soft edges."""
    m = len(points)
    v = [(x, y, z + h) for h in (0, thick) for x, y in points]
    return bevel(mesh('slab', v, [tuple(range(m)), tuple(range(m, 2 * m))] + [(i, (i + 1) % m, m + (i + 1) % m, m + i) for i in range(m)], mat), edge)


def box(x, y, z, sx, sy, sz, mat, edge=.01):
    v = [(x + sx / 2 * a, y + sy / 2 * b, z + sz / 2 * c) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]
    return bevel(mesh('box', v, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], mat), edge)


def lathe(profile, mat, axis='y', n=64, closed=False):
    """Turns (radius, height) round an upright axis."""
    v = []
    for i in range(n):
        a = TAU * i / n
        for r, h in profile:
            p = (r * cos(a), h, r * sin(a))
            v.append(p if axis == 'y' else (h, r * cos(a), r * sin(a)) if axis == 'x' else (r * cos(a), r * sin(a), h))
    k = len(profile)
    f = [(i * k + j, i * k + j + 1, ((i + 1) % n) * k + j + 1, ((i + 1) % n) * k + j) for i in range(n) for j in range(k - 1)]
    return mesh('lathe', v, f, mat)


def cyl(x, y, z, r, h, mat, axis='y', r2=None):
    r2 = r if r2 is None else r2
    o = lathe([(.0001, -h / 2), (r, -h / 2), (r2, h / 2), (.0001, h / 2)], mat, axis)
    o.location = (x, y, z)
    return o


def torus(x, y, z, r, thick, mat, tilt=(0, 0, 0)):
    o = lathe([(r + thick * cos(TAU * i / 16), thick * sin(TAU * i / 16)) for i in range(17)], mat, 'z', 72)
    o.location, o.rotation_euler = (x, y, z), tilt
    return o


def oval(x, y, z, s, scale, mat, turn=0.):
    o = ball(x, y, z, s, mat)
    o.scale, o.rotation_euler = scale, (0, 0, turn)
    return o


def petal(r, h, a, wide, mat, flare=0., point=0., n=10, m=8, thick=.01, base=.35):
    """One petal of a cup that opens towards the viewer."""
    v = []
    for j in range(n + 1):
        t = j / n
        w = wide / 2 * ((1 - .25 * t ** 4) if not point else max(.02, sin(PI * min(1, .18 + .82 * t)) ** (.6 * point) if t > .5 else (.75 + .25 * sin(PI * t))))
        for i in range(m + 1):
            u = i / m * 2 - 1
            q, rad = a + u * w, r * (base + (1 - base) * t ** .6) + flare * t ** 3
            v.append((rad * cos(q), rad * sin(q), h * t * (1 - .22 * u * u) - abs(flare) * .6 * max(0, t - .7)))
    f = [(j * (m + 1) + i, j * (m + 1) + i + 1, (j + 1) * (m + 1) + i + 1, (j + 1) * (m + 1) + i) for j in range(n) for i in range(m)]
    o = mesh('petal', v, f, mat, angle=60)
    s = o.modifiers.new('s', 'SOLIDIFY')
    s.thickness = thick
    return o


def rose(mat, green=None, s=.5):
    for k, (r, h, n, wide, fl) in enumerate([(.10, .46, 3, 2.6, 0), (.19, .44, 4, 2.2, .01), (.30, .38, 5, 1.8, .04), (.42, .29, 6, 1.5, .09), (.54, .18, 7, 1.3, .16)]):
        for i in range(n):
            petal(s * r * 1.5, s * h * 1.6, TAU * i / n + k * .7, wide, mat, flare=s * fl * 1.5, thick=.02 * s, base=.6)
    if green:
        for i in range(5):
            leaf(0, 0, -.04, s * 1.35, s * .3, TAU * i / 5 + .3, green, bend=.3)


def blossom(mat, core, s=.5, n=5, cup=.16):
    """An open flower with notched round petals."""
    for i in range(n):
        a = TAU * i / n + PI / 2
        v, f, k, m = [], [], 12, 8
        for j in range(k + 1):
            t = j / k
            w = s * .42 * sin(PI * min(1, .08 + .80 * t)) ** .7
            for q in range(m + 1):
                u = q / m * 2 - 1
                x = s * (.10 + .92 * t - (.13 * (1 - abs(u)) ** 1.6 * t ** 6))
                y, z = w * u, s * cup * (t ** 1.4) + s * .10 * u * u
                v.append((x * cos(a) - y * sin(a), x * sin(a) + y * cos(a), z))
        f = [(j * (m + 1) + q, j * (m + 1) + q + 1, (j + 1) * (m + 1) + q + 1, (j + 1) * (m + 1) + q) for j in range(k) for q in range(m)]
        mesh('p', v, f, mat, angle=60).modifiers.new('s', 'SOLIDIFY').thickness = s * .03
    ball(0, 0, s * .06, s * .13, core)
    for i in range(9):
        a = TAU * i / 9
        ball(s * .25 * cos(a), s * .25 * sin(a), s * .17, s * .035, core)


def star(mat, s=.5, n=5, inner=.45, thick=.16):
    """A star with a raised middle."""
    p = [(s * (1 if i % 2 == 0 else inner) * cos(PI / 2 + PI * i / n), s * (1 if i % 2 == 0 else inner) * sin(PI / 2 + PI * i / n), 0) for i in range(2 * n)]
    m = 2 * n
    return mesh('star', p + [(0, 0, s * thick * 2), (0, 0, -s * thick)], [(i, (i + 1) % m, m) for i in range(m)] + [((i + 1) % m, i, m + 1) for i in range(m)], mat, smooth=False)


def heart_line(s=.5, n=48):
    return [(s * .062 * 16 * sin(t) ** 3, s * .062 * (13 * cos(t) - 5 * cos(2 * t) - 2 * cos(3 * t) - cos(4 * t) + 2)) for t in [TAU * i / n for i in range(n)]]


def heart(mat, s=.5, thick=.45, edge=None):
    """A puffed heart."""
    line, rows, v = heart_line(s), 7, []
    for side in (1, -1):
        for j in range(rows):
            q = j / (rows - 1)
            k = cos(q * PI / 2)
            v += [(x * k, y * k, side * s * thick * sin(q * PI / 2) ** .9) for x, y in line]
    n = len(line)
    f = [(b * n + i, b * n + (i + 1) % n, (b + 1) * n + (i + 1) % n, (b + 1) * n + i) for side in (0, rows) for b in range(side, side + rows - 1) for i in range(n)]
    mesh('heart', v, f, mat, angle=70)
    if edge:
        tube([(x * 1.02, y * 1.02, 0) for x, y in line + line[:1]], s * .06, edge)


def spike(x, y, z, length, r, angle, mat, sides=6, lean=.0, blunt=.8):
    """A pointed crystal growing along [angle]."""
    d = (cos(angle) * cos(lean), sin(angle) * cos(lean), sin(lean))
    u = (-sin(angle), cos(angle), 0)
    w = (-cos(angle) * sin(lean), -sin(angle) * sin(lean), cos(lean))
    v = []
    for t, k in ((0, .75), (blunt, 1)):
        for i in range(sides):
            a = TAU * (i + .5) / sides
            v.append(tuple((x, y, z)[c] + d[c] * length * t + (u[c] * cos(a) + w[c] * sin(a)) * r * k for c in range(3)))
    v.append(tuple((x, y, z)[c] + d[c] * length for c in range(3)))
    f = [tuple(reversed(range(sides)))] + [(i, (i + 1) % sides, sides + (i + 1) % sides, sides + i) for i in range(sides)] + [(sides + i, sides + (i + 1) % sides, 2 * sides) for i in range(sides)]
    return mesh('spike', v, f, mat, smooth=False)


def flame(x, y, z, length, width, angle, mat, sway=.5, thick=.35):
    """A licking flame, thick in the middle."""
    n, m, v = 22, 10, []
    for j in range(n + 1):
        t = j / n
        w = width * (sin(PI * t ** .62) * (1 - .35 * t) + .02)
        c = sway * width * sin(t * PI * 1.5) * t * 1.6
        for i in range(m):
            q = TAU * i / m
            px, py = length * t, c + w * cos(q)
            v.append((x + px * cos(angle) - py * sin(angle), y + px * sin(angle) + py * cos(angle), z + w * thick * sin(q)))
    f = [(j * m + i, j * m + (i + 1) % m, (j + 1) * m + (i + 1) % m, (j + 1) * m + i) for j in range(n) for i in range(m)]
    return mesh('flame', v, f, mat, angle=80)


def wing_plate(line, mat, edge, r, thick=.012):
    slab(line, thick, mat, edge=.003)
    tube([(x, y, thick / 2) for x, y in line + line[:1]], r, edge)


def butterfly(enamel, enamel2, metal, stone, s=.5):
    """Returns the two wings, so that they can flap."""
    def blob(ax, ay, a, long, wide, n=30, dent=0.):
        out = []
        for i in range(n):
            t = TAU * i / n
            px, py = long * (.5 - .5 * cos(t)), wide * sin(t) * (.55 + .45 * (.5 - .5 * cos(t))) * (1 - dent * (cos(3 * t) > .5))
            out.append((ax + px * cos(a) - py * sin(a), ay + px * sin(a) + py * cos(a)))
        return out
    sides = []
    for side in (1, -1):
        with group(size=(side, 1, 1)) as g:
            wing_plate(blob(.02 * s, .1 * s, deg(38), 1.05 * s, .42 * s), enamel, metal, .028 * s)
            wing_plate(blob(.02 * s, -.02 * s, deg(-42), .78 * s, .34 * s), enamel2, metal, .026 * s)
            for a, l in ((22, .8), (38, .9), (54, .8), (-30, .6), (-52, .6)):
                tube([(.03 * s, .05 * s, .018), (l * s * cos(deg(a)), .05 * s + l * s * sin(deg(a)), .018)], .013 * s, metal, taper=.4)
            for a, l, q in ((30, .84, .055), (47, .86, .06), (38, .55, .07), (-42, .52, .06)):
                gem(l * s * cos(deg(a)), .07 * s + l * s * sin(deg(a)), .03 * s, q * s, stone, setting=metal)
        sides.append(g)
    oval(0, 0, .03 * s, .11 * s, (.75, 2.6, .8), metal)
    ball(0, .33 * s, .03 * s, .09 * s, metal)
    for d in (-1, 1):
        tube([(d * .02 * s, .38 * s, .03 * s), (d * .09 * s, .55 * s, .03 * s), (d * .2 * s, .66 * s, .03 * s)], .014 * s, metal)
        ball(d * .2 * s, .66 * s, .03 * s, .03 * s, stone)
    return sides


def scales(name, color, size=26., rough=.18):
    """Overlapping scales, for dragons, serpents and fish."""
    m = shader(name, color, rough=rough)
    t, n = m.node_tree, m.node_tree.nodes['Principled BSDF']
    v, b = t.nodes.new('ShaderNodeTexVoronoi'), t.nodes.new('ShaderNodeBump')
    v.inputs['Scale'].default_value = size
    t.links.new(v.outputs['Distance'], b.inputs['Height'])
    b.inputs['Strength'].default_value, b.inputs['Distance'].default_value, b.invert = .9, .02, True
    t.links.new(b.outputs[0], n.inputs['Normal'])
    return m


def glowing(name, color, power=3.):
    m = material(name, color, rough=.3)
    n = m.node_tree.nodes['Principled BSDF'].inputs
    n['Emission Color'].default_value, n['Emission Strength'].default_value = (*color, 1), power
    return m


def fire(name, color):
    m = shader(name, color, rough=.28)
    n = m.node_tree.nodes['Principled BSDF'].inputs
    n['Emission Color'].default_value, n['Emission Strength'].default_value = (*color, 1), .25
    return m


def enamel(name, color, rough=.22):
    return material(name, color, metal=.15, rough=rough, coat=1)


def beast_head(skin, horn, eye, tongue, s=.5, hood=None):
    """The head of a dragon, looking to the right; with [hood], of a cobra looking at the viewer."""
    if hood:
        oval(0, 0, -.08 * s, .62 * s, (1, 1.15, .22), skin)
        for q in range(8):  # the plates of the throat
            h = (.30 - .115 * q) * s
            w = .36 * s * math.sqrt(max(.05, 1 - (h / (.62 * s)) ** 2))
            oval(0, h, .02 * s, w, (1, .10 * s / w, .20), hood)
        for d in (-1, 1):
            torus(d * .40 * s, .10 * s, .03 * s, .085 * s, .022 * s, horn)
            ball(d * .40 * s, .10 * s, .03 * s, .05 * s, eye)
        oval(0, .40 * s, .20 * s, .27 * s, (1.05, .85, 1.1), skin)
        oval(0, .30 * s, .40 * s, .19 * s, (1.1, .62, .9), skin)
        for d in (-1, 1):
            ball(d * .19 * s, .47 * s, .40 * s, .07 * s, eye)
            oval(d * .195 * s, .47 * s, .46 * s, .03 * s, (.5, 1.4, .6), horn)
            tube([(0, .24 * s, .56 * s), (d * .02 * s, .10 * s, .60 * s), (d * .09 * s, 0, .60 * s)], .016 * s, tongue)
        return
    oval(0, 0, 0, .34 * s, (1.1, .95, .85), skin)
    oval(.38 * s, .02 * s, 0, .22 * s, (1.6, .62, .95), skin, -.12)
    oval(.32 * s, -.20 * s, 0, .17 * s, (1.8, .42, .9), skin, -.42)
    ball(.66 * s, .06 * s, .1 * s, .06 * s, skin)
    for d in (-1, 1):
        ball(.13 * s, .15 * s, d * .24 * s, .075 * s, eye)
        tube([(-.08 * s, .2 * s, d * .14 * s), (-.3 * s, .42 * s, d * .2 * s), (-.62 * s, .5 * s, d * .22 * s), (-.85 * s, .68 * s, d * .2 * s)], .075 * s, horn, taper=.12)
        tube([(-.1 * s, .05 * s, d * .25 * s), (-.4 * s, .06 * s, d * .3 * s), (-.6 * s, .16 * s, d * .3 * s)], .05 * s, horn, taper=.12)
        tube([(.6 * s, .04 * s, d * .12 * s), (.85 * s, .22 * s, d * .2 * s), (1.0 * s, .1 * s, d * .22 * s), (1.15 * s, .2 * s, d * .22 * s)], .018 * s, horn, taper=.4)
        for q in range(3):
            spike((.38 + .12 * q) * s, -.06 * s, d * .13 * s, .1 * s, .025 * s, -PI / 2, horn, 5)
    tube([(.2 * s, -.12 * s, 0), (.5 * s, -.16 * s, 0), (.74 * s, -.10 * s, 0)], .035 * s, tongue, taper=.3)
    for q in range(4):
        leaf(-.12 * s, (.16 - .12 * q) * s, 0, .55 * s, .1 * s, PI - .5 + .25 * q, horn, bend=-.3)


def bird_head(plume, beak, eye, crest, s=.5, points=3):
    """Looks to the right."""
    ball(0, 0, 0, .24 * s, plume)
    spike(.16 * s, .0, 0, .34 * s, .09 * s, -.22, beak, 8, blunt=.1)
    for d in (-1, 1):
        ball(.1 * s, .06 * s, d * .2 * s, .045 * s, eye)
    for i in range(points):
        a = deg(105 + 32 * i)
        tube([(0, .15 * s, 0), (.3 * s * cos(a), .15 * s + .35 * s * sin(a), 0), (.55 * s * cos(a + .3), .15 * s + .6 * s * sin(a + .3), 0)], .02 * s, beak, taper=.5)
        ball(.55 * s * cos(a + .3), .15 * s + .6 * s * sin(a + .3), 0, .055 * s, crest)


def eye_feather(x, y, z, length, angle, stem, plume, ring1, heart1, s=1.):  # s: how wide
    """A peacock feather."""
    feather(x, y, z, length, length * .17 * s, angle, plume, stem, bend=0)
    ex, ey = x + length * .84 * cos(angle), y + length * .84 * sin(angle)
    for k, (r, m) in enumerate(((.13, ring1), (.09, stem), (.06, heart1))):
        oval(ex, ey, z + .03 + k * .014, length * r * s, (1.2, 1, .2), m, angle)


def sword(metal, second, stone, s=1.):
    """Upright, the point at the top."""
    slab([(-.045 * s, -.1 * s), (-.04 * s, .62 * s), (0, .78 * s), (.04 * s, .62 * s), (.045 * s, -.1 * s)], .03 * s, metal, .012 * s, z=-.015 * s)
    box(0, .25 * s, .012 * s, .016 * s, .62 * s, .016 * s, second, .002)
    tube([(-.2 * s, -.06 * s, 0), (-.1 * s, -.1 * s, 0), (0, -.11 * s, 0), (.1 * s, -.1 * s, 0), (.2 * s, -.06 * s, 0)], .03 * s, second)
    for d in (-1, 1):
        ball(d * .21 * s, -.05 * s, 0, .04 * s, second)
    cyl(0, -.24 * s, 0, .026 * s, .24 * s, second)
    for i in range(5):
        torus(0, (-.16 - .04 * i) * s, 0, .027 * s, .008 * s, metal, (PI / 2, 0, 0))
    ball(0, -.39 * s, 0, .05 * s, second)
    gem(0, -.1 * s, .03 * s, .045 * s, stone, setting=second)


def shield(face, rim, stone, s=.5, mark=None):
    line = [(s * x, s * y) for x, y in [(-.8, .75), (-.4, .82), (0, .98), (.4, .82), (.8, .75), (.82, .2), (.66, -.35), (.36, -.75), (0, -1), (-.36, -.75), (-.66, -.35), (-.82, .2)]]
    slab(line, .12 * s, rim, .05 * s)
    slab([(x * .85, y * .85) for x, y in line], .17 * s, face, .05 * s)
    if mark:
        with group(0, 0, .17 * s, size=s * .9):
            mark()
    else:
        gem(0, .02 * s, .19 * s, .3 * s, stone, setting=rim, stretch=1.2)


def lantern(metal, glass, s=.5):
    lathe([(s * r, s * h) for r, h in ((.02, .8), (.10, .72), (.12, .62), (.34, .48), (.36, .42), (.30, .40))], metal, n=6)
    lathe([(s * r, s * h) for r, h in ((.29, .42), (.42, .05), (.29, -.38))], glass, n=6)
    lathe([(s * r, s * h) for r, h in ((.30, -.36), (.36, -.40), (.32, -.48), (.12, -.60), (.05, -.72), (.0, -.86))], metal, n=6)
    for i in range(6):
        a = TAU * i / 6
        tube([(s * r * cos(a), s * h, s * r * sin(a)) for r, h in ((.30, .42), (.435, .05), (.30, -.38))], s * .022, metal)
    torus(0, s * .88, 0, s * .08, s * .02, metal)


def dome(metal, wall, stone, s=.5):
    """An onion dome on its drum."""
    lathe([(s * r, s * h) for r, h in ((.52, 0), (.54, .05), (.46, .08), (.46, .22), (.52, .25), (.62, .42), (.60, .60), (.42, .80), (.18, .95), (.07, 1.05), (.05, 1.12))], metal, n=48)
    ball(0, s * 1.16, 0, s * .07, stone)
    spike(0, s * 1.2, 0, s * .28, s * .025, PI / 2, metal, 6, blunt=.2)


def fish(skin, fin, eye, s=.5):
    """Looks to the right."""
    line = [(0, -.62), (.06, -.55), (.14, -.35), (.24, -.05), (.26, .15), (.21, .38), (.10, .55), (0, .6)]
    o = lathe([(max(.0001, r * s), h * s) for r, h in line], skin, 'x', 32)
    o.scale = (1, 1.15, .7)
    for a, l in ((2.6, .62), (3.05, .5), (3.6, .62)):
        leaf(-.52 * s, 0, 0, l * s, .13 * s, a, fin, bend=(a - 3.1) * .8)
    for i in range(5):
        leaf((.2 - .12 * i) * s, .22 * s, 0, (.34 - .03 * i) * s, .07 * s, 1.7 + .16 * i, fin, bend=.5)
    for d in (-1, 1):
        ball(.42 * s, .08 * s, d * .11 * s, .045 * s, eye)
        leaf(.15 * s, -.12 * s, d * .14 * s, .34 * s, .1 * s, -2.2, fin, bend=-.4)


def arc(r, a, b, n=40, z=0., wave=0., k=0): return [((r + wave * sin(k * (a + (b - a) * i / n))) * cos(a + (b - a) * i / n), (r + wave * sin(k * (a + (b - a) * i / n))) * sin(a + (b - a) * i / n), z) for i in range(n + 1)]


def pearls(r, n, s, mat, z=.05, start=0., span=TAU):
    for i in range(n):
        a = start + span * i / (n if span == TAU else n - 1)
        ball(r * cos(a), r * sin(a), z, s, mat)


def nameplate(words, metal, dark, letters, y=-.80, w=.24, h=.075):
    """The level, on a small plate at the foot of a frame."""
    p = [(-1, 0), (-.86, .9), (0, 1.1), (.86, .9), (1, 0), (.86, -.9), (0, -1.1), (-.86, -.9)]
    with group(0, y, .10):
        slab([(px * w, py * h) for px, py in p], .10, metal)
        slab([(px * w * .9, py * h * .82) for px, py in p], .115, dark)
        text(words, 0, .098, letters, .125, .01, 1.05)
