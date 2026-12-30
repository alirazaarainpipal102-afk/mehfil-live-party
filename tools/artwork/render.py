"""Renders the VIP and SVIP artwork: our own 3D models, made here from plain shapes, lit and ray traced in Blender.

  python3 -m venv /opt/bl && /opt/bl/bin/pip install bpy pillow
  /opt/bl/bin/python tools/artwork/render.py OUT emblem vip 1 2 3     (or: frame svip 10)

  STEPS=17 PX=480 SAMPLES=32 ... emblem vip 1      the poses of a swinging emblem
  PX=512 SAMPLES=48 ... frame vip 1

Then tools/artwork/pack.py. Writes OUT/<emblem|frame>_<track>_<level>.png with an empty background. In a frame the photo fills the middle: see PHOTO.
"""
import math
import os
import random
import sys

import bpy

ROOT = os.path.dirname(os.path.abspath(__file__))
FONT = os.path.join(ROOT, '../../app/assets/fonts/Poppins-Bold.ttf')
PHOTO = 1 / 1.4  # the photo's width as a part of the frame's picture
TAU = math.tau

GOLD, ROSE, BRONZE, SILVER, PLATINUM, STEEL = (1, .6, .16), (1, .48, .33), (.62, .27, .1), (.86, .87, .9), (.95, .93, .9), (.42, .47, .55)
RUBY, EMERALD, SAPPHIRE, AMETHYST, DIAMOND, PINK, TURQ, AMBER = (.62, 0, .025), (0, .5, .13), (.01, .09, .85), (.36, .02, .8), (.86, .95, 1), (1, .08, .35), (0, .6, .62), (1, .3, .01)
# metal, second metal, enamel, gem
VIP = {
  1: (BRONZE, BRONZE, (.05, .018, .008), AMBER), 2: (STEEL, BRONZE, (.008, .02, .05), SAPPHIRE),
  3: (SILVER, STEEL, (.0, .045, .05), TURQ), 4: (GOLD, BRONZE, (.0, .045, .016), EMERALD),
  5: (GOLD, SILVER, (.002, .012, .1), SAPPHIRE), 6: (GOLD, GOLD, (.09, .0, .006), RUBY),
  7: (ROSE, GOLD, (.07, .002, .03), PINK), 8: (GOLD, PLATINUM, (.035, .002, .1), AMETHYST),
  9: (PLATINUM, GOLD, (.002, .008, .05), DIAMOND), 10: (GOLD, GOLD, (.003, .002, .003), RUBY),
}
SVIP = {
  1: (GOLD, PLATINUM, (.03, .002, .09), AMETHYST), 2: (GOLD, PLATINUM, (.001, .01, .1), SAPPHIRE),
  3: (GOLD, PLATINUM, (0, .04, .015), EMERALD), 4: (GOLD, PLATINUM, (.1, 0, .006), RUBY),
  5: (ROSE, PLATINUM, (.1, .003, .035), PINK), 6: (PLATINUM, GOLD, (0, .04, .05), TURQ),
  7: (GOLD, ROSE, (.045, 0, .07), AMETHYST), 8: (GOLD, PLATINUM, (.06, 0, .004), RUBY),
  9: (PLATINUM, PLATINUM, (.004, .015, .05), DIAMOND), 10: (GOLD, PLATINUM, (.002, .002, .003), DIAMOND),
}


def material(name, color, *, metal=0., rough=.15, gem=False, coat=0.):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n = m.node_tree.nodes['Principled BSDF']
    n.inputs['Base Color'].default_value = (*color, 1)
    n.inputs['Metallic'].default_value, n.inputs['Roughness'].default_value = metal, rough
    n.inputs['Coat Weight'].default_value, n.inputs['Coat Roughness'].default_value = coat, .03
    if gem:
        # A cut stone on a bright setting: mirror-like facets over a deep colour that never goes black.
        n.inputs['Metallic'].default_value = .82
        n.inputs['Coat Weight'].default_value, n.inputs['Coat IOR'].default_value = 1, 1.9
        n.inputs['Emission Color'].default_value = (*color, 1)
        n.inputs['Emission Strength'].default_value = .05 if min(color) > .5 else .3
    return m


def mesh(name, verts, faces, mat, smooth=True, angle=35.):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.validate()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    me.materials.append(mat)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    if smooth:
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle))
    o.select_set(False)
    return o


def revolve(profile, mat, n=160, shape=lambda a: 1., smooth=True, closed=True):
    """Turns a profile of (radius, height) around the line of sight; [shape] makes the outline other than round."""
    v = [(r * shape(TAU * i / n) * math.cos(TAU * i / n), r * shape(TAU * i / n) * math.sin(TAU * i / n), z) for i in range(n) for r, z in profile]
    k = len(profile)
    f = [(i * k + j, i * k + (j + 1) % k, ((i + 1) % n) * k + (j + 1) % k, ((i + 1) % n) * k + j) for i in range(n) for j in range(k if closed else k - 1)]
    return mesh('ring', v, f, mat, smooth)


def band(r, w, h, mat, z=0., shape=lambda a: 1.):
    """A rounded metal ring between r and r+w, h high."""
    p = [(r + w / 2 + w / 2 * math.cos(a) * (1 if abs(math.cos(a)) > .7 else .98), z + h * max(0, math.sin(a)) ** .7) for a in [math.pi * i / 14 for i in range(15)]]
    return revolve(p + [(r, z - .02), (r + w, z - .02)][::1], mat, shape=shape)


def gem(x, y, z, s, mat, sides=8, stretch=1., turn=0., setting=None):
    """A brilliant-cut stone with flat facets, in a metal cup when [setting] is given."""
    v, f = [], []
    rows = [(.56, .42, 0), (.84, .27, .5), (1, .06, 0), (1, -.02, 0)]
    for r, h, off in rows:
        for i in range(sides):
            a = TAU * (i + off) / sides + turn
            v.append((x + s * r * math.cos(a), y + s * r * math.sin(a) * stretch, z + s * h))
    f.append(tuple(range(sides)))
    for i in range(sides):
        j, a, b, c, d = (i + 1) % sides, 0, sides, 2 * sides, 3 * sides
        f += [(a + i, a + j, b + i), (b + i, a + j, b + j), (b + i, b + j, c + j), (b + i, c + j, c + i), (c + i, c + j, d + j, d + i)]
    f.append(tuple(3 * sides + i for i in reversed(range(sides))))
    mesh('gem', v, f, mat, smooth=False)
    if setting:
        o = revolve([(s * 1.0, -s * .1), (s * 1.0, s * .1), (s * 1.1, s * .17), (s * 1.22, s * .08), (s * 1.24, -s * .2)], setting, n=36)
        o.location, o.scale = (x, y, z), (1, stretch, 1)


def ball(x, y, z, s, mat):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=s, location=(x, y, z))
    o = bpy.context.object
    bpy.ops.object.shade_smooth()
    o.data.materials.append(mat)
    o.select_set(False)
    return o


def leaf(x, y, z, length, width, angle, mat, bend=.0, ridge=.35, tilt=.0, n=14):
    """A pointed leaf or feather with a raised middle line, curving by [bend]."""
    v, f = [], []
    for i in range(n + 1):
        t = i / n
        w = width * (math.sin(math.pi * min(1, t * .93 + .07)) ** .75) * (1 - .25 * t)
        a = angle + bend * t
        cx = x + length * sum(math.cos(angle + bend * (k + .5) / n) for k in range(i)) / n
        cy = y + length * sum(math.sin(angle + bend * (k + .5) / n) for k in range(i)) / n
        zz = z + tilt * t + width * .5 * math.sin(math.pi * t)
        for side, h in ((-1, 0), (-.5, ridge * .8), (0, ridge * 1.25), (.5, ridge * .8), (1, 0)):
            v.append((cx - math.sin(a) * w * side, cy + math.cos(a) * w * side, zz + h * w))
    for i in range(n):
        f += [(i * 5 + j, i * 5 + j + 1, i * 5 + j + 6, i * 5 + j + 5) for j in range(4)]
    o = mesh('leaf', v, f, mat, angle=25)
    s = o.modifiers.new('s', 'SOLIDIFY')
    s.thickness = width * .16
    return o


def text(body, y, size, mat, z, depth=.05, spacing=1.):
    c = bpy.data.curves.new('t', 'FONT')
    c.body, c.size, c.extrude, c.bevel_depth, c.bevel_resolution, c.align_x, c.align_y, c.space_character = body, size, depth, size * .022, 3, 'CENTER', 'CENTER', spacing
    c.font = bpy.data.fonts.load(FONT)
    o = bpy.data.objects.new('t', c)
    o.location = (0, y, z)
    c.materials.append(mat)
    bpy.context.collection.objects.link(o)
    return o


def feather(x, y, z, length, width, angle, mat, spine, bend=0., tilt=0., n=26):
    """A real feather: rounded tip, a raised quill, a hollow blade. The fine barbs come from the material."""
    m, v, f, uv = 8, [], [], []
    cx, cy, mid = x, y, []
    for i in range(n + 1):
        t = i / n
        a = angle + bend * t
        if i:
            cx, cy = cx + length / n * math.cos(a), cy + length / n * math.sin(a)
        w = width * min(1, (t * 7 + .25)) ** .6 * (1 - max(0, (t - .62) / .38) ** 2.6) ** .5 * (.8 + .35 * t)
        h = z + tilt * t - width * .9 * t ** 3
        mid.append((cx, cy, h + width * .12))
        for q in range(m + 1):
            u = q / m * 2 - 1
            side = u * w * (1.12 if u < 0 else .9)
            v.append((cx - math.sin(a) * side, cy + math.cos(a) * side, h - width * .42 * u * u + width * .1 * (1 - abs(u))))
            uv.append((u, t))
    for i in range(n):
        f += [(i * (m + 1) + q, i * (m + 1) + q + 1, (i + 1) * (m + 1) + q + 1, (i + 1) * (m + 1) + q) for q in range(m)]
    me = bpy.data.meshes.new('feather')
    me.from_pydata(v, [], f)
    layer = me.uv_layers.new(name='UVMap')
    for loop in me.loops:
        layer.data[loop.index].uv = uv[loop.vertex_index]
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.materials.append(mat)
    o = bpy.data.objects.new('feather', me)
    bpy.context.collection.objects.link(o)
    s = o.modifiers.new('s', 'SOLIDIFY')
    s.thickness = width * .08
    tube(mid[:-3], width * .075, spine, taper=.25)


def tube(points, r, mat, taper=1.):
    c = bpy.data.curves.new('tube', 'CURVE')
    c.dimensions, c.bevel_depth, c.bevel_resolution = '3D', r, 3
    p = c.splines.new('POLY')
    p.points.add(len(points) - 1)
    for i, q in enumerate(points):
        p.points[i].co = (*q, 1)
        p.points[i].radius = 1 + (taper - 1) * i / (len(points) - 1)
    p.use_smooth = True
    c.materials.append(mat)
    o = bpy.data.objects.new('tube', c)
    bpy.context.collection.objects.link(o)
    return o


def scroll(x, y, z, size, angle, turn, mat, r=.014):
    """One curl of filigree, ending in a small ball."""
    pts, a, cx, cy, n = [], angle, x, y, 40
    for i in range(n):
        t = i / (n - 1)
        pts.append((cx, cy, z + .02 * math.sin(math.pi * t)))
        a += turn * (.02 + .30 * t ** 1.3)
        cx, cy = cx + size * .021 * (1 - .5 * t) * math.cos(a), cy + size * .021 * (1 - .5 * t) * math.sin(a)
    tube(pts, r, mat, taper=.55)
    ball(cx, cy, z + .01, r * 1.5, mat)


def rope(r, thick, count, mat, z=0.):
    """A twisted cord round the plate."""
    for i in range(count):
        a = TAU * i / count
        o = ball(r * math.cos(a), r * math.sin(a), z, thick, mat)
        o.scale, o.rotation_euler = (1.75, .72, .9), (0, 0, a + math.pi / 2 - .75)


def angel_wings(x, y, size, count, metal, second, glass, z=-.16):
    """Three rows of feathers on each side; [glass], when given, is the row of coloured crystal between them."""
    spine = metal[1]
    for side in (1, -1):
        rows = [(count, 1., .064, metal[0]), (count - 1, .7, .062, glass or second[0]), (max(3, count - 2), .44, .056, metal[0]), (max(3, count - 3), .24, .046, second[0])]
        for row, (k, long, wide, mat) in enumerate(rows):
            for i in range(k):
                t = i / max(1, k - 1)  # 0 the lowest feather by the body, 1 the highest at the tip
                a = math.radians(-34 + 106 * t ** .9)
                px, py = x + size * (.10 + .26 * t ** 1.2), y + size * (-.16 + .50 * t)
                length = size * long * (.50 + .42 * math.sin(math.pi * (.18 + .62 * t)))
                feather(side * px, py, z + row * size * .055 + t * .02 + (i % 2) * .006, length, size * wide * (1.1 if i else .9), a if side == 1 else math.pi - a, mat, spine, bend=.38 * side * (1 - .3 * t), tilt=size * .05)
        # the arm of the wing
        tube([(side * (x + size * (.06 + .30 * q ** 1.2)), y + size * (-.18 + .56 * q), z + size * .24) for q in [i / 14 for i in range(15)]], size * .034, metal[1], taper=.6)
        ball(side * (x + size * .36), y + size * .385, z + size * .24, size * .036, metal[1])


def great_crown(y, size, points, metal, second, velvet, stone, white, z=0.):
    """A royal crown: jewelled band, leaves with pearls, arches meeting under an orb."""
    before = set(bpy.data.objects)
    R, H = size * .5, size * .5
    def around(a, r, h): return (r * math.sin(a), h, r * math.cos(a))
    for h, t, m in ((.0, .05, metal), (.2, .042, metal)):
        bpy.ops.mesh.primitive_torus_add(major_radius=R * (1 + h * .1), minor_radius=size * t, major_segments=96, minor_segments=16, location=(0, h * size, 0), rotation=(math.pi / 2, 0, 0))
        bpy.ops.object.shade_smooth()
        bpy.context.object.data.materials.append(m)
    bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=R * .99, depth=size * .2, end_fill_type='NOTHING', location=(0, size * .1, 0), rotation=(math.pi / 2, 0, 0))
    bpy.ops.object.shade_smooth()
    bpy.context.object.data.materials.append(second)
    v = ball(0, size * .24, 0, R * .9, velvet)
    v.scale = (1, .86, 1)
    for q in v.data.vertices:  # only the part above the band
        q.co.y = max(q.co.y, -size * .05)
    for i in range(points * 2):
        a = TAU * i / (points * 2)
        big = i % 2 == 0
        if big:  # a leaf of the crown, made of three curls and a stone
            lean = 1.14
            def petal(da, r, h, wide, high, tip):
                o = ball(*around(a + da, R * r, size * h), size, metal)
                o.scale, o.rotation_mode = (wide, high, .032), 'YXZ'
                o.rotation_euler = (.16, a + da, tip)
            petal(0, 1.09, .39, .062, .155, 0)
            for d in (-1, 1):
                petal(d * .17, 1.07, .345, .045, .095, -d * .75)
                ball(*around(a + d * .30, R * 1.11, size * .405), size * .036, metal)
            ball(*around(a, R * 1.14, size * .37), size * .04, stone)
            ball(*around(a, R * (lean + .03), size * .59), size * .062, white if points > 5 else second)
            if points > 4 and i % 4 == 0 or points <= 4:
                tube([around(a, R * (1.08 * math.cos(q * math.pi / 2) ** .55), size * (.44 + .46 * math.sin(q * math.pi / 2))) for q in [j / 14 for j in range(15)]], size * .028, metal)
        else:
            tube([around(a, R * (1.02 + .06 * q), size * (.2 + .13 * q)) for q in (0, .5, 1)], size * .022, metal, taper=.7)
            ball(*around(a, R * 1.1, size * .36), size * .036, second)
        if math.cos(a) > -.15:
            e = bpy.data.objects.new('e', None)
            bpy.context.collection.objects.link(e)
            had = set(bpy.data.objects)
            gem(0, 0, 0, size * (.082 if big else .052), stone if big else white, setting=metal, stretch=1.15 if big else 1)
            for g in set(bpy.data.objects) - had:
                g.parent = e
            e.location, e.rotation_euler = around(a, R * 1.03, size * .1), (0, a, 0)
    ball(0, size * .93, 0, size * .075, metal)
    gem_up = size * 1.06
    ball(0, gem_up, 0, size * .05, stone)
    for d in (-1, 1): ball(d * size * .055, gem_up, 0, size * .024, metal)
    ball(0, gem_up + size * .065, 0, size * .028, metal)
    root = bpy.data.objects.new('crown', None)
    bpy.context.collection.objects.link(root)
    for g in set(bpy.data.objects) - before - {root}:
        if g.parent is None:
            g.parent = root
    root.location, root.rotation_euler = (0, y, z), (math.radians(14), 0, 0)


def shader(name, color, *, rough=.12, scratch=.0, barbs=False):
    """Metal as it really is: never perfectly smooth, so light breaks up on it."""
    m = material(name, color, metal=1, rough=rough)
    t, n = m.node_tree, m.node_tree.nodes['Principled BSDF']
    bump = t.nodes.new('ShaderNodeBump')
    if barbs:
        uv, sep = t.nodes.new('ShaderNodeUVMap'), t.nodes.new('ShaderNodeSeparateXYZ')
        t.links.new(uv.outputs[0], sep.inputs[0])
        def op(kind, a, b=None):
            q = t.nodes.new('ShaderNodeMath')
            q.operation = kind
            for i, x in enumerate((a, b)):
                if x is None: continue
                if isinstance(x, (int, float)): q.inputs[i].default_value = x
                else: t.links.new(x, q.inputs[i])
            return q.outputs[0]
        wave = op('SINE', op('MULTIPLY', op('SUBTRACT', sep.outputs[1], op('MULTIPLY', op('ABSOLUTE', sep.outputs[0]), .13)), 210))
        t.links.new(wave, bump.inputs['Height'])
        bump.inputs['Strength'].default_value, bump.inputs['Distance'].default_value = .5, .006
    else:
        noise = t.nodes.new('ShaderNodeTexNoise')
        noise.inputs['Scale'].default_value, noise.inputs['Detail'].default_value = 38, 4
        t.links.new(noise.outputs[0], bump.inputs['Height'])
        bump.inputs['Strength'].default_value, bump.inputs['Distance'].default_value = .10, .01
    t.links.new(bump.outputs[0], n.inputs['Normal'])
    return m


def crystal(name, color, glow=.12):
    """Cut stone: light really passes through it and breaks on its facets."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n = m.node_tree.nodes['Principled BSDF']
    pale = min(color) > .5
    n.inputs['Base Color'].default_value = (*(c ** (.35 if not pale else 1) for c in color), 1)
    n.inputs['Transmission Weight'].default_value, n.inputs['Roughness'].default_value = 1, 0
    n.inputs['IOR'].default_value = 1.9 if not pale else 2.3
    n.inputs['Coat Weight'].default_value, n.inputs['Coat Roughness'].default_value, n.inputs['Coat IOR'].default_value = 1, 0, 2.
    n.inputs['Emission Color'].default_value, n.inputs['Emission Strength'].default_value = (*color, 1), glow
    return m


def studio(turn=0.):
    """A real photographed studio (CC0, shipped with Blender) for the mirrors, and soft boxes for the shape."""
    def box(x, y, z, sx, sy, power, color=(1, 1, 1), mirrored=True):
        d = bpy.data.lights.new('l', 'AREA')
        d.shape, d.size, d.size_y, d.energy, d.color = 'RECTANGLE', sx, sy, power, color
        o = bpy.data.objects.new('l', d)
        o.location, o.visible_glossy = (x, y, z), mirrored
        o.rotation_euler = (-o.location).to_track_quat('-Z', 'Y').to_euler()
        bpy.context.collection.objects.link(o)
    box(-3.4, 4.2, 4, 1.6, 1.6, 300, (1, .95, .86))
    box(4.4, 1.2, 2.6, .7, 4, 170, (.80, .89, 1))
    box(-4.4, -1.5, 2.2, .6, 3, 110, (1, .80, .60))
    box(0, -4.6, 2.6, 4.5, .5, 60, (1, .82, .62), mirrored=False)
    box(0, 3, -4, 5, 1, 160, (.9, .93, 1))
    w = bpy.context.scene.world or bpy.data.worlds.new('w')
    bpy.context.scene.world = w
    w.use_nodes = True
    t, bg = w.node_tree, w.node_tree.nodes['Background']
    img = t.nodes.new('ShaderNodeTexEnvironment')
    img.image = bpy.data.images.load(os.path.join(bpy.utils.system_resource('DATAFILES'), 'studiolights/world/', os.environ.get('HDR', 'interior') + '.exr'))
    co, turnit = t.nodes.new('ShaderNodeTexCoord'), t.nodes.new('ShaderNodeMapping')
    turnit.inputs['Rotation'].default_value = (math.radians(90), 0, math.radians(float(os.environ.get('HDRZ', 90)) + turn))
    t.links.new(co.outputs['Generated'], turnit.inputs[0])
    t.links.new(turnit.outputs[0], img.inputs[0])
    t.links.new(img.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = float(os.environ.get('HDRP', .6))


def build(kind, track, level):
    metal_c, second_c, enamel_c, gem_c = (VIP if track == 'vip' else SVIP)[level]
    s, rank = track == 'svip', level + (6 if track == 'svip' else 0)  # how rich the piece is, 1 to 16
    metal, second = shader('metal', metal_c, rough=.1), shader('second', second_c, rough=.13)
    plume, plume2 = shader('plume', metal_c, rough=.2, barbs=True), shader('plume2', second_c, rough=.2, barbs=True)
    stone, white = crystal('stone', gem_c, .3), material('white', DIAMOND, rough=.0, gem=True)
    deep = crystal('deep', (.02, .02, .03) if s and level == 10 else (.35, .72, 1) if gem_c == DIAMOND else gem_c, .3 if min(gem_c) < .5 else .1)
    velvet = material('velvet', tuple(min(1, c * 2.2) for c in enamel_c), rough=.7, coat=.2)
    dark = material('dark', tuple(c * .8 for c in enamel_c), metal=.6, rough=.25, coat=1)
    points = min(9, 4 + level // 2 + (1 if s else 0))
    root = bpy.data.objects.new('piece', None)
    bpy.context.collection.objects.link(root)
    if kind == 'emblem':
        R = .43
        angel_wings(R * .62, .02, .70 + .006 * rank, 5 + rank // 3, (plume, metal), (plume2, second), crystal('glass', gem_c, .22) if rank >= 8 else None)
        # the plate: band, cord, a ring of stones, and one great cut stone in the middle
        revolve([(0, -.12), (R + .02, -.12), (R + .05, -.06), (R, .0), (0, .0)], dark, closed=False)
        band(R - .055, .075, .11, metal)
        rope(R + .035, .021, 72, second, z=.02)
        band(R - .125, .022, .10, second)
        n = 34
        for i in range(n):
            a = TAU * i / n
            gem((R - .078) * math.cos(a), (R - .078) * math.sin(a), .075, .026, white if s or level > 5 or i % 2 else stone, turn=a, setting=None)
        gem(0, 0, -.01, R - .125, deep, sides=16)
        big = str(level)
        letters = shader('letters', metal_c if min(metal_c) > .12 else (1, .62, .3), rough=.16)
        glow = letters.node_tree.nodes['Principled BSDF'].inputs
        glow['Emission Color'].default_value, glow['Emission Strength'].default_value = (*metal_c, 1), .22
        text(big, .01, .47 if level < 10 else .37, dark, .13, .05).scale = (1.09, 1.07, 1)
        text(big, .01, .47 if level < 10 else .37, letters, .175, .05)
        # filigree below and beside
        for side in (1, -1):
            to = (lambda a: a) if side == 1 else (lambda a: math.pi - a)
            for x, y, size, a, turn in ((.12, -R - .07, .55, -.5, 1), (.22, -R - .04, .75, -.45, 1), (.27, -R + .02, .75, .0, 1), (.36, -R + .10, .6, -.2, 1)):
                scroll(side * x, y, .03, size, to(a), turn * side, metal)
            for x, y, size, a in ((.18, -R - .10, .19, -.55), (.29, -R - .015, .19, -.25)):
                leaf(side * x, y, -.02, size, size * .2, to(a), second, bend=.5 * side)
        # name plate and drop
        w, h, y = (.29 if s else .235), .082, -R + .005
        plate = [(-1, 0), (-.9, .85), (-.55, 1), (0, 1.12), (.55, 1), (.9, .85), (1, 0), (.9, -.85), (.55, -1), (0, -1.12), (-.55, -1), (-.9, -.85)]
        for k, mat, z0, z1 in ((1, metal, .04, .17), (.86, dark, .1, .183)):
            v = [(px * w * (k if k == 1 else .93), y + py * h * k, z) for z in (z0, z1) for px, py in plate]
            m = len(plate)
            o = mesh('plate', v, [tuple(range(m)), tuple(range(m, 2 * m))] + [(i, (i + 1) % m, m + (i + 1) % m, m + i) for i in range(m)], mat)
            b = o.modifiers.new('b', 'BEVEL')
            b.width, b.segments = .012, 4
        text(track.upper(), y, .128, letters, .195, .014, 1.12)
        for side in (1, -1): gem(side * w * .98, y, .15, .04, stone, setting=metal)
        gem(0, y - .155, .08, .075, stone, stretch=1.25, setting=metal)
        for side in (1, -1): gem(side * .125, y - .12, .06, .036, white, setting=metal)
        great_crown(R - .015, .43 + .008 * rank, points, metal, second, velvet, stone, white, z=.05)
        move = (0, -.085, 0)
    else:
        r = PHOTO
        band(r - .02, .058 + .0016 * rank, .09, metal)
        rope(r + .052 + .0016 * rank, .0165, 110, second, z=.02)
        band(r - .034, .02, .11, second)
        n = 64
        for i in range(n):
            a, d = TAU * i / n, r + .010
            gem(d * math.cos(a), d * math.sin(a), .088, .019, white if s or i % 2 or level > 7 else stone, turn=a)
        for a in [math.radians(q) for q in (0, 180, 42, 138)][:2 if rank < 4 else 4]:
            gem((r + .02) * math.cos(a), (r + .02) * math.sin(a), .1, .05, stone, setting=metal, stretch=1.15, turn=0)
        before = set(bpy.data.objects)
        angel_wings(r * .86, -r * .50, .37 + .005 * rank, 4 + rank // 4, (plume, metal), (plume2, second), crystal('glass', gem_c, .22) if rank >= 8 else None, z=-.14)
        for side in (1, -1):
            to = (lambda a: a) if side == 1 else (lambda a: math.pi - a)
            for x, y, size, a, turn in ((.30, -r - .045, .5, -.25, 1), (.36, -r + .01, .5, -.1, 1), (.16, r + .06, .42, .35, -1)):
                scroll(side * x, y, .03, size, to(a), turn * side, metal, r=.011)
        great_crown(r - .035, .235 + .003 * rank, points, metal, second, velvet, stone, white, z=.08)
        letters = shader('letters', metal_c, rough=.16)
        glow = letters.node_tree.nodes['Principled BSDF'].inputs
        glow['Emission Color'].default_value, glow['Emission Strength'].default_value = (*metal_c, 1), .3
        y, w, h = -r - .035, .33 if s else .275, .10
        plate = [(-1, 0), (-.9, .85), (-.55, 1), (0, 1.12), (.55, 1), (.9, .85), (1, 0), (.9, -.85), (.55, -1), (0, -1.12), (-.55, -1), (-.9, -.85)]
        for k, mat, z0, z1 in ((1, metal, .04, .17), (.84, dark, .1, .183)):
            v = [(px * w * (k if k == 1 else .92), y + py * h * k, z) for z in (z0, z1) for px, py in plate]
            m = len(plate)
            o = mesh('plate', v, [tuple(range(m)), tuple(range(m, 2 * m))] + [(i, (i + 1) % m, m + (i + 1) % m, m + i) for i in range(m)], mat)
            b = o.modifiers.new('b', 'BEVEL')
            b.width, b.segments = .012, 4
        text(f'{track.upper()} {level}', y, .125, letters, .195, .012, 1.05)
        move = (0, 0, 0)
    for o in set(bpy.data.objects) - {root}:
        if o.parent is None:
            o.parent = root
    root.location, root.scale = move, (.92, .92, .92) if kind == 'emblem' else (1, 1, 1)
    return root


def render(out, kind, track, level, px=512, samples=96, turns=(0.,)):
    """One picture for each angle in [turns], in degrees round the upright axis."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    random.seed(level)
    root = build(kind, track, level)
    studio()
    sc = bpy.context.scene
    cam = bpy.data.cameras.new('c')
    cam.lens, cam.sensor_width = 85, 36
    o = bpy.data.objects.new('c', cam)
    o.location = (0, 0, (1.0 if kind == 'frame' else 1.0) * 2 * cam.lens / cam.sensor_width)
    bpy.context.collection.objects.link(o)
    sc.camera = o
    sc.render.engine = 'CYCLES'
    c = sc.cycles
    c.device, c.samples, c.use_denoising, c.max_bounces, c.transmission_bounces, c.glossy_bounces = 'CPU', samples, True, 10, 8, 5
    c.caustics_reflective = c.caustics_refractive = False
    c.sample_clamp_indirect = 6
    c.adaptive_threshold = .03
    sc.render.use_persistent_data = True
    sc.render.film_transparent = True
    sc.render.resolution_x = sc.render.resolution_y = px
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Very High Contrast'
    sc.view_settings.exposure = float(os.environ.get('EXPOSURE', -.35))
    sc.render.image_settings.file_format, sc.render.image_settings.color_mode = 'PNG', 'RGBA'
    for i, turn in enumerate(turns):
        root.rotation_euler = (math.radians(3), math.radians(turn), 0) if len(turns) > 1 else (0, math.radians(turn), 0)
        name = f'{kind}_{track}_{level}' + (f'_{i:02}' if len(turns) > 1 else '')
        sc.render.filepath = os.path.join(os.path.abspath(out), name + '.png')
        bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    out, kind, track, *levels = sys.argv[1:]
    steps = int(os.environ.get('STEPS', 1))  # poses of half a swing; the way back is the same pictures
    swing = [0.] if steps == 1 else [-21 * math.cos(math.pi * i / (steps - 1)) for i in range(steps)]
    for n in levels:
        render(out, kind, track, int(n), int(os.environ.get('PX', 512)), int(os.environ.get('SAMPLES', 96)), swing)
