"""Renders the VIP and SVIP artwork: our own 3D models, made here from plain shapes, lit and ray traced in Blender.

  python3 -m venv /opt/bl && /opt/bl/bin/pip install bpy pillow
  /opt/bl/bin/python tools/artwork/render.py OUT emblem vip 1 2 3     (or: frame svip 10)

Writes OUT/<emblem|frame>_<track>_<level>.png with an empty background. In a frame the photo fills the middle: see PHOTO.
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
# metal, second metal, enamel, gem; crown points, laurel leaves a side, wing feathers a side, rays
VIP = {
  1: (BRONZE, BRONZE, (.05, .018, .008), AMBER, 0, 0, 0, 0), 2: (STEEL, BRONZE, (.008, .02, .05), SAPPHIRE, 3, 0, 0, 0),
  3: (SILVER, STEEL, (.0, .045, .05), TURQ, 3, 7, 0, 0), 4: (GOLD, BRONZE, (.0, .045, .016), EMERALD, 5, 7, 0, 0),
  5: (GOLD, SILVER, (.002, .012, .1), SAPPHIRE, 5, 9, 0, 0), 6: (GOLD, GOLD, (.09, .0, .006), RUBY, 5, 9, 0, 16),
  7: (ROSE, GOLD, (.07, .002, .03), PINK, 7, 10, 0, 20), 8: (GOLD, PLATINUM, (.035, .002, .1), AMETHYST, 7, 0, 5, 0),
  9: (PLATINUM, GOLD, (.002, .008, .05), DIAMOND, 7, 0, 6, 20), 10: (GOLD, GOLD, (.003, .002, .003), RUBY, 9, 0, 7, 28),
}
SVIP = {
  1: (GOLD, PLATINUM, (.03, .002, .09), AMETHYST, 5, 0, 5, 0), 2: (GOLD, PLATINUM, (.001, .01, .1), SAPPHIRE, 5, 0, 5, 0),
  3: (GOLD, PLATINUM, (0, .04, .015), EMERALD, 5, 0, 6, 0), 4: (GOLD, PLATINUM, (.1, 0, .006), RUBY, 7, 0, 6, 16),
  5: (ROSE, PLATINUM, (.1, .003, .035), PINK, 7, 0, 6, 16), 6: (PLATINUM, GOLD, (0, .04, .05), TURQ, 7, 0, 7, 20),
  7: (GOLD, ROSE, (.045, 0, .07), AMETHYST, 7, 0, 7, 24), 8: (GOLD, PLATINUM, (.06, 0, .004), RUBY, 9, 0, 8, 28),
  9: (PLATINUM, PLATINUM, (.004, .015, .05), DIAMOND, 9, 0, 8, 32), 10: (GOLD, PLATINUM, (.002, .002, .003), DIAMOND, 9, 0, 9, 36),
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


def crown(y, size, points, mats, z=.0):
    """A real round crown seen from a little above: band, points, and stones."""
    metal, second, enamel, stone, white, velvet = mats
    n, H = points * 24, size * .62
    objs_before = set(bpy.data.objects)
    v, f = [], []
    for i in range(n):
        a = TAU * i / n
        p = abs(((i / 24) % 1) - .5) * 2  # 1 on a point, 0 between two
        top = H * (.32 + .68 * p ** 1.9)
        for h in (0, .5, 1):
            r = size * (.5 + .14 * (h * top / H) ** 1.5)
            v.append((r * math.sin(a), h * top, r * math.cos(a)))
    for i in range(n):
        j = (i + 1) % n
        f += [(i * 3 + k, j * 3 + k, j * 3 + k + 1, i * 3 + k + 1) for k in range(2)]
    o = mesh('crown', v, f, metal)
    s = o.modifiers.new('s', 'SOLIDIFY')
    s.thickness, s.offset = size * .045, 0
    b = o.modifiers.new('b', 'BEVEL')
    b.width, b.segments = size * .012, 3
    for h, t in ((.0, .045), (.2, .03)):
        bpy.ops.mesh.primitive_torus_add(major_radius=size * (.515 + h * .03), minor_radius=size * t, major_segments=96, minor_segments=14, location=(0, h * size, 0), rotation=(math.pi / 2, 0, 0))
        bpy.ops.object.shade_smooth()
        bpy.context.object.data.materials.append(second if h else metal)
    ball(0, size * .16, 0, size * .44, velvet).scale = (1, .8, 1)
    for i in range(points * 2):
        a = TAU * i / (points * 2)
        r = size * .545
        if i % 2 == 0:
            tip = size * .645
            ball(tip * math.sin(a), H + size * .05, tip * math.cos(a), size * .06, white if points > 5 else second)
        if math.cos(a) > -.1:
            e = bpy.data.objects.new('e', None)
            bpy.context.collection.objects.link(e)
            had = set(bpy.data.objects)
            gem(0, 0, 0, size * (.062 if i % 2 == 0 else .04), stone if i % 2 == 0 else white, setting=metal)
            for g in set(bpy.data.objects) - had:
                g.parent = e
            e.location, e.rotation_euler = (r * math.sin(a), size * .1, r * math.cos(a)), (0, a, 0)
    root = bpy.data.objects.new('crown', None)
    bpy.context.collection.objects.link(root)
    for g in set(bpy.data.objects) - objs_before - {root}:
        if g.parent is None:
            g.parent = root
    root.location, root.rotation_euler = (0, y, z), (math.radians(17), 0, 0)


def wings(x, y, size, count, metal, second, z=-.1):
    for side in (1, -1):
        for layer, (k, mat, long) in enumerate(((count, metal, 1.), (max(3, count - 2), second, .62), (max(2, count - 4), metal, .36))):
            for i in range(k):
                t = i / max(1, k - 1)
                a = math.radians(74 - 92 * t)
                length = size * long * (1 - .42 * t)
                turn, bend = (a, -.42) if side == 1 else (math.pi - a, .42)
                leaf(side * (x + size * .06 * t), y - size * .30 * t, z + layer * size * .07 + .012 * i, length, size * (.092 - .02 * layer), turn, mat, bend=bend, tilt=size * .1)


def laurel(r, count, mat, z=.0, size=.2, start=-78, end=38):
    for side in (1, -1):
        for i in range(count):
            t = i / (count - 1)
            a = math.radians(start + (end - start) * t)
            for out in (-1, 1):
                px, py = r * math.cos(a), r * math.sin(a)
                d = a + math.pi / 2 - out * .62
                leaf(side * px, py, z + (.03 if out > 0 else 0), size * (1 - .3 * t), size * .2, d if side == 1 else math.pi - d, mat, bend=.25 * out * side)


def rays(r, length, count, mat, z=-.18):
    for i in range(count):
        a, long = TAU * i / count + math.pi / 2, length * (1 if i % 2 == 0 else .6)
        w = TAU * r / count * .5
        c, s = math.cos(a), math.sin(a)
        at = lambda d, q, h: (c * d - s * q, s * d + c * q, z + h)
        mesh('ray', [at(r, -w, 0), at(r, w, 0), at(r + long, 0, 0), at(r, 0, w * .9)], [(0, 3, 2), (3, 1, 2), (0, 1, 3)], mat, smooth=False)


def text(body, y, size, mat, z, depth=.05, spacing=1.):
    c = bpy.data.curves.new('t', 'FONT')
    c.body, c.size, c.extrude, c.bevel_depth, c.bevel_resolution, c.align_x, c.align_y, c.space_character = body, size, depth, size * .022, 3, 'CENTER', 'CENTER', spacing
    c.font = bpy.data.fonts.load(FONT)
    o = bpy.data.objects.new('t', c)
    o.location = (0, y, z)
    c.materials.append(mat)
    bpy.context.collection.objects.link(o)


def studio():
    """Soft boxes around the piece: metal looks like metal because of what it mirrors."""
    def box(x, y, z, sx, sy, power, color=(1, 1, 1), mirrored=True):
        d = bpy.data.lights.new('l', 'AREA')
        d.shape, d.size, d.size_y, d.energy, d.color = 'RECTANGLE', sx, sy, power, color
        o = bpy.data.objects.new('l', d)
        o.location, o.visible_glossy = (x, y, z), mirrored
        o.rotation_euler = (-o.location).to_track_quat('-Z', 'Y').to_euler()
        bpy.context.collection.objects.link(o)
    box(-3.2, 4, 4.5, 2.5, 2.5, 330, (1, .96, .9))
    box(4.2, 1.5, 3.5, 1.2, 4, 190, (.88, .93, 1))
    box(0, -4.5, 3, 5, .9, 120, (1, .86, .7))
    box(0, .6, 8, 1.2, 1.2, 60, mirrored=False)
    w = bpy.context.scene.world or bpy.data.worlds.new('w')
    bpy.context.scene.world = w
    w.use_nodes = True
    t = w.node_tree
    bg = t.nodes['Background']
    # Dark and light stripes in the mirrored room.
    co, sep, ramp = t.nodes.new('ShaderNodeTexCoord'), t.nodes.new('ShaderNodeSeparateXYZ'), t.nodes.new('ShaderNodeValToRGB')
    mul = t.nodes.new('ShaderNodeMapRange')
    mul.inputs['From Min'].default_value = -1
    t.links.new(co.outputs['Generated'], sep.inputs[0])
    t.links.new(sep.outputs['Y'], mul.inputs['Value'])
    t.links.new(mul.outputs[0], ramp.inputs[0])
    t.links.new(ramp.outputs[0], bg.inputs[0])
    e = ramp.color_ramp.elements
    e[0].color, e[1].color = (.05, .035, .03, 1), (.55, .56, .6, 1)
    for p, c in ((.3, .06), (.4, .75), (.47, .16), (.53, .13), (.6, .95), (.68, .1), (.8, .5)):
        e.new(p).color = (c, c * .97, c * .93, 1)


def build(kind, track, level):
    metal_c, second_c, enamel_c, gem_c, points, leaves, feathers, ray = (VIP if track == 'vip' else SVIP)[level]
    s, top = track == 'svip', level
    metal = material('metal', metal_c, metal=1, rough=.13 if level > 3 or s else .2)
    second = material('second', second_c, metal=1, rough=.16)
    enamel = material('enamel', enamel_c, rough=.4, coat=.35)
    stone, white, velvet = material('stone', gem_c, rough=.0, gem=True), material('white', DIAMOND, rough=.0, gem=True), material('velvet', tuple(c * 2 for c in enamel_c), rough=.8)
    letters = material('letters', metal_c, metal=1, rough=.2)  # a little light of their own keeps them readable when small
    glow = letters.node_tree.nodes['Principled BSDF'].inputs
    glow['Emission Color'].default_value, glow['Emission Strength'].default_value = (*metal_c, 1), .4
    mats = (metal, second, enamel, stone, white, velvet)
    scallop = (lambda a: 1 + .014 * math.cos(16 * a)) if s else (lambda a: 1.)
    if kind == 'emblem':
        R = .62 if feathers else .72
        if feathers or ray or points > 5: cy = -.16
        elif points: cy = -.12
        else: cy = 0
        # Everything round the plate is made first at the middle, then moved down to leave room for the crown.
        before = set(bpy.data.objects)
        if ray: rays(R * .97, .3 if feathers else .24, ray, second)
        if feathers: wings(R * .8, .16, .8 if level < 10 else .86, feathers, metal, second, z=-.3)
        if leaves: laurel(R + .1, leaves, second if level > 4 else metal, size=.23)
        band(R - .1, .13, .13, metal, shape=scallop)
        if s:  # a ring of small diamonds
            n = 44
            band(R - .215, .13, .05, second, shape=scallop)
            for i in range(n):
                a = TAU * i / n
                gem((R - .15) * scallop(a) * math.cos(a), (R - .15) * scallop(a) * math.sin(a), .055, .031, white, turn=a)
        else:
            n = 20 + 4 * level
            for i in range(n):
                a = TAU * i / n
                ball((R - .145) * math.cos(a), (R - .145) * math.sin(a), .03, .021, second)
        band(R - .24 if s else R - .205, .035, .08, metal)
        revolve([(0, .035), (R * .4, .028), (R - .2, .0), (R - .2, -.04), (0, -.04)], enamel, closed=False)
        revolve([(0, -.05), (R - .06, -.05), (R - .06, -.09), (0, -.09)], enamel, closed=False)
        fine = material('fine', metal_c, metal=1, rough=.32)
        for i in range(32):  # engraved sun lines in the enamel
            a = TAU * i / 32
            leaf(.31 * math.cos(a), .31 * math.sin(a), .026, R - .56 if R > .65 else .1, .006, a, fine, ridge=.5, n=4)
        text(track.upper(), .235 if R > .65 else .2, .17 if s else .19, letters, .1, .02, 1.08)
        text(str(level), -.09, (.66 if level < 10 else .56) * R / .72, letters, .1, .06)
        stones = 1 if not s and level < 4 else 3 if not s and level < 8 else 5
        for i in range(stones):
            a = -math.pi / 2 + (i - (stones - 1) / 2) * .36
            big = .1 if i == (stones - 1) / 2 else .062
            gem((R - .03) * math.cos(a), (R - .03) * math.sin(a), .13, big, stone if big > .07 or s else white, setting=metal)
        root = bpy.data.objects.new('plate', None)
        bpy.context.collection.objects.link(root)
        for o in set(bpy.data.objects) - before - {root}:
            if o.parent is None: o.parent = root
        root.location = (0, cy, 0)
        if points: crown(cy + R - .03, .5 + .03 * (points - 3) / 2, points, mats, z=.1)
        else: gem(0, cy + R - .035, .13, .1, stone, setting=metal)
    else:
        r = PHOTO  # half the picture is 1, so the photo's edge is here
        w = .075 + .004 * level
        if ray: rays(r + w * .7, .07, ray * 3, metal)
        if feathers:
            wings(r * .97, -r * .5, .3, feathers, metal, second, z=-.12)
        elif leaves: laurel(r + w + .02, leaves + 4, second if level > 4 else metal, size=.135, end=52)
        band(r - .012, w, .09, metal, shape=scallop if s else lambda a: 1.)
        band(r - .03, .026, .11, second)
        n = 60 if s else 24 + 4 * level
        for i in range(n):
            a, d = TAU * i / n, r - .012 + w * .55
            q = d * (scallop(a) if s else 1)
            if s or level >= 8: gem(q * math.cos(a), q * math.sin(a), .085, .026, white if s or i % 2 else stone, turn=a)
            else: ball(q * math.cos(a), q * math.sin(a), .085, .016, second)
        for a in ([] if level < 3 and not s else [0, math.pi] if level < 6 and not s else [0, math.pi, math.pi / 4, 3 * math.pi / 4]):
            gem((r + w * .45) * math.cos(a), (r + w * .45) * math.sin(a), .1, .05, stone, setting=metal)
        if points: crown(r - .045, .27 + .008 * points, points, mats, z=.12)
        else: gem(0, r + .03, .1, .085, stone, setting=metal)
        # The name plate at the bottom.
        y = -r - .03
        plate = [(-1, 0), (-.86, .8), (-.6, 1), (.6, 1), (.86, .8), (1, 0), (.86, -.8), (.6, -1), (-.6, -1), (-.86, -.8)]
        pw, ph = (.33 if s else .27) + (.03 if level > 9 else 0), .115
        for k, mat, z0, z1 in ((1, metal, .0, .15), (.84, enamel, .1, .165)):
            v = [(px * pw * (k if k == 1 else .92), y + py * ph * k, z) for z in (z0, z1) for px, py in plate]
            m = len(plate)
            o = mesh('plate', v, [tuple(range(m)), tuple(range(m, 2 * m))] + [(i, (i + 1) % m, m + (i + 1) % m, m + i) for i in range(m)], mat)
            b = o.modifiers.new('b', 'BEVEL')
            b.width, b.segments = .014, 4
        text(f'{track.upper()} {level}', y, .135, letters, .175, .012, 1.05)


def render(out, kind, track, level, px=512, samples=96):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    random.seed(level)
    build(kind, track, level)
    studio()
    sc = bpy.context.scene
    cam = bpy.data.cameras.new('c')
    cam.lens, cam.sensor_width = 100, 36
    o = bpy.data.objects.new('c', cam)
    d = (1.0 if kind == 'frame' else 1.13) * 2 * cam.lens / cam.sensor_width
    o.location = (0, 0, d)
    bpy.context.collection.objects.link(o)
    sc.camera = o
    sc.render.engine = 'CYCLES'
    sc.cycles.device, sc.cycles.samples, sc.cycles.use_denoising, sc.cycles.max_bounces = 'CPU', samples, True, 8
    sc.cycles.caustics_reflective = sc.cycles.caustics_refractive = False
    sc.render.film_transparent = True
    sc.render.resolution_x = sc.render.resolution_y = px
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Punchy'
    sc.view_settings.exposure = .7
    sc.render.image_settings.file_format, sc.render.image_settings.color_mode = 'PNG', 'RGBA'
    sc.render.filepath = os.path.join(os.path.abspath(out), f'{kind}_{track}_{level}.png')
    bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    out, kind, track, *levels = sys.argv[1:]
    for n in levels:
        render(out, kind, track, int(n), int(os.environ.get('PX', 512)), int(os.environ.get('SAMPLES', 96)))
