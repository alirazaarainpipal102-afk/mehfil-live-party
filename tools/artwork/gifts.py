"""Draws our own gift pictures (SVG, for the app) and the lucky badges and frames (for the server).

  python3 tools/artwork/gifts.py        writes app/assets/gifts/*.svg, and OUT/*.svg for the lucky art (OUT defaults to /tmp/lucky)
  node tools/artwork/lucky.cjs          turns the latter into server/artwork/*.webp

rose, chai, heart, lantern, crown, car, lion and palace were drawn by hand earlier and are only read here.
"""
import math
import os
import re

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..')
OUT = os.path.join(ROOT, 'app/assets/gifts')
LUCKY = os.environ.get('OUT', '/tmp/lucky')

# Vertical gradients, top to bottom.
G = {
    'G': ('#FFF0C2', '#F3C04B', '#B87A14'), 'V': ('#B48CFF', '#6A2BD9'), 'K': ('#5B3A86', '#1B0B36'), 'R': ('#FF7A95', '#E11D54', '#96093A'), 'P': ('#FFC2DA', '#FF6FA5'),
    'B': ('#A8E4FF', '#3E8BFF', '#1C3FA8'), 'I': ('#EAFBFF', '#7FD8FF'), 'N': ('#7BE3A6', '#23965B', '#0F5A35'), 'W': ('#FFFFFF', '#E3DAF5'), 'O': ('#FFD36E', '#FF8A2B', '#D14E10'),
    'T': ('#7FF0E4', '#12A5A0', '#075E66'), 'C': ('#A8653A', '#5A2A10'), 'Y': ('#FFF6B0', '#FFC928'), 'S': ('#FFFFFF', '#B9C2D6', '#6B7690'), 'F': ('#FFE9CC', '#E9B27A'),
}


def n(v): return f'{v:.1f}'.rstrip('0').rstrip('.') if isinstance(v, float) else str(v)
def f(c): return f'url(#{c})' if c in G else c
def attrs(a): return ''.join(f' {k.replace("_", "-")}="{n(v)}"' for k, v in a.items())
def path(d, fill='none', **a): return f'<path d="{d}" fill="{f(fill)}"{attrs(a)}/>'
# A straight line has no width, so a gradient would not show on it: lines take the middle colour.
def line(d, color, w=4, **a): return path(d, stroke=G[color][len(G[color]) // 2] if color in G else color, stroke_width=w, stroke_linecap='round', stroke_linejoin='round', **a)
def ell(x, y, rx, ry, fill, **a): return f'<ellipse cx="{n(x)}" cy="{n(y)}" rx="{n(rx)}" ry="{n(ry)}" fill="{f(fill)}"{attrs(a)}/>'
def dot(x, y, r, fill, **a): return f'<circle cx="{n(x)}" cy="{n(y)}" r="{n(r)}" fill="{f(fill)}"{attrs(a)}/>'
def box(x, y, w, h, fill, r=0, **a): return f'<rect x="{n(x)}" y="{n(y)}" width="{n(w)}" height="{n(h)}" rx="{n(r)}" fill="{f(fill)}"{attrs(a)}/>'
def g(body, t): return f'<g transform="{t}">{body}</g>'
def turn(shape, count, x=64, y=64, start=0, over=360): return ''.join(g(shape, f'rotate({n(start + over * i / count)} {x} {y})') for i in range(count))
def mirror(body): return body + g(body, 'translate(128 0) scale(-1 1)')
def star(x, y, r, fill, points=5, inner=.45, **a):
    p = [(x + (r if i % 2 == 0 else r * inner) * math.sin(math.pi * i / points), y - (r if i % 2 == 0 else r * inner) * math.cos(math.pi * i / points)) for i in range(points * 2)]
    return path('M' + 'L'.join(f'{n(px)} {n(py)}' for px, py in p) + 'Z', fill, **a)
def spark(x, y, r, fill='#FFF6D6'): return star(x, y, r, fill, 4, .22)
def shadow(y=116, rx=44): return ell(64, y, rx, 5, '#000', opacity=.3)
def halo(color='#F3C04B', r=56, o=.16): return dot(64, 64, r, color, opacity=o)
def shine(d, w=5, o=.7): return line(d, '#FFFFFF', w, opacity=o)
def eyes(x1, x2, y, r=4.5): return ''.join(dot(x, y, r, '#1E0F33') + dot(x + r * .35, y - r * .35, r * .35, '#FFFFFF') for x in (x1, x2))
def heart(x, y, s, fill, **a): return path(f'M{n(x)} {n(y + s)}C{n(x - s * 1.5)} {n(y)} {n(x - s)} {n(y - s)} {n(x)} {n(y - s * .35)}C{n(x + s)} {n(y - s)} {n(x + s * 1.5)} {n(y)} {n(x)} {n(y + s)}Z', fill, **a)


def wheel(x, y, r, spokes=8):
    return dot(x, y, r, 'none', stroke=f('G'), stroke_width=5) + turn(line(f'M{x} {y}V{y - r}', 'G', 3), spokes, x, y) + dot(x, y, 5, 'G')


def tyre(x, y, r): return dot(x, y, r, '#140A24') + dot(x, y, r * .58, 'S') + dot(x, y, r * .2, '#140A24')


A = {}
A['chocolate'] = shadow() + g(
    box(34, 14, 60, 92, 'C', 6) + ''.join(box(39 + 26 * c, 19 + 21 * r, 24, 18, '#7A3E1C', 3, stroke='#C98B5C', stroke_width=1.5) for r in range(4) for c in range(2))
    + path('M30 60L38 54 47 62 56 54 65 62 74 54 83 62 90 54 98 60V112H30Z', 'V') + box(30, 78, 68, 16, 'G') + heart(64, 85, 7, 'R'), 'rotate(10 64 64)') + shine('M46 22V46', 4, .35)
A['samosa'] = shadow() + ell(64, 106, 54, 11, 'W') + ell(64, 104, 42, 6, '#CDBDE8') + path('M62 20C70 18 74 24 78 32L106 88C110 98 104 102 94 102H32C22 102 18 96 23 87Z', 'O') + \
    path('M62 20C52 44 48 74 54 102H32C22 102 18 96 23 87Z', '#C9631A', opacity=.55) + line('M66 30C62 54 62 78 68 98', '#8A3B08', 2.5, opacity=.6) + ''.join(dot(x, y, 2.4, '#B4500E') for x, y in ((74, 52), (84, 72), (76, 86), (92, 90), (42, 80), (36, 92))) + \
    shine('M70 34L84 62', 5, .45) + path('M96 92C106 82 118 86 116 98 108 104 98 102 96 92Z', 'N') + dot(24, 100, 6, 'R')
A['mango'] = shadow() + path('M70 26C98 26 114 50 108 76 102 100 78 114 54 108 30 102 14 82 20 62 26 44 48 46 58 34 62 29 64 26 70 26Z', 'O') + \
    path('M22 64C18 82 30 98 50 104 36 92 32 78 34 60Z', '#FFF0A0', opacity=.4) + path('M100 48C114 74 96 108 60 108 92 112 116 80 108 60Z', '#D8371B', opacity=.45) + shine('M80 40C92 46 97 56 96 66', 7, .6) + line('M70 28C70 20 72 15 76 10', 'C', 6) + path('M74 18C86 2 106 4 116 14 104 28 84 28 74 18Z', 'N') + line('M76 18C90 14 102 13 112 14', '#C6F7D9', 2)
A['biryani'] = shadow(118, 50) + ''.join(line(f'M{x} 30C{x - 6} 22 {x + 6} 16 {x} 6', '#E9DDFB', 4, opacity=.75) for x in (46, 64, 82)) + path('M22 66C24 44 44 36 64 36 84 36 104 44 106 66Z', 'Y') + \
    ''.join(line(f'M{x} {y}l{dx} {dy}', c, 3.4) for x, y, dx, dy, c in ((34, 58, 9, -4, '#FFFFFF'), (48, 48, 8, 3, '#FF8A2B'), (62, 56, 9, -3, '#FFFFFF'), (78, 47, 8, 4, '#FFFFFF'), (88, 58, 8, -3, '#FF8A2B'), (56, 42, 8, -2, '#FFFFFF'), (44, 61, 8, 1, '#FF8A2B'), (72, 62, 8, 0, '#FFFFFF'))) + \
    path('M54 50C54 40 70 38 74 48 76 56 58 60 54 50Z', 'C') + path('M86 44C94 36 102 42 98 50Z', 'N') + path('M38 46C30 40 24 46 28 54Z', 'N') + path('M12 64H116C116 92 98 112 64 112 30 112 12 92 12 64Z', 'V') + box(8, 60, 112, 9, 'G', 4) + \
    line('M24 80C34 92 44 72 54 82 64 92 74 72 84 82 92 90 98 76 104 80', 'G', 3) + box(46, 110, 36, 7, 'G', 3)
A['love_letter'] = shadow() + g(box(14, 34, 100, 70, 'P', 8) + path('M16 38L64 76 112 38C112 36 110 34 106 34H22C18 34 16 36 16 38Z', '#FFE3EE') + line('M16 40L64 77 112 40', '#E0558C', 2.5) + line('M18 100L50 68M110 100L78 68', '#E0558C', 2.5) + dot(64, 74, 15, 'R') + heart(64, 74, 8, 'G'), 'rotate(-7 64 66)') + heart(104, 22, 8, 'R') + heart(26, 20, 6, 'P')
A['ring'] = halo('#9BE7FF') + dot(64, 80, 32, 'none', stroke=f('G'), stroke_width=9) + dot(64, 80, 27, 'none', stroke='#8A5608', stroke_width=1.5) + path('M46 48L54 38H74L82 48 64 58Z', 'G') + path('M38 26L50 10H78L90 26 64 54Z', 'I') + \
    line('M38 26H90M50 10L56 26 64 54 72 26 78 10M56 26L64 10 72 26', '#3E8BFF', 1.8, opacity=.7) + spark(98, 14, 11) + spark(26, 40, 8) + spark(104, 56, 6)
A['swans'] = halo('#FF6FA5') + ell(64, 104, 56, 9, 'B', opacity=.7) + mirror(path('M12 88C10 72 26 66 40 72 50 76 58 66 52 52 46 40 48 24 60 22 64 22 66 26 64 30 58 28 56 38 60 48 68 68 60 104 36 104 22 104 13 98 12 88Z', 'W') + path('M12 88C22 72 38 76 46 88 38 100 20 100 12 88Z', '#CFC2EC') + path('M59 23L67 29 60 31Z', 'O') + dot(56, 28, 1.8, '#1E0F33')) + heart(64, 12, 8, 'R')
A['jasmine'] = halo('#FFFFFF', 56, .1) + path('M30 88C10 84 8 104 14 112 30 114 40 104 40 94Z', 'N') + path('M98 88C118 84 120 104 114 112 98 114 88 104 88 94Z', 'N') + ''.join(g(turn(ell(64, 40, 12, 22, 'W', stroke='#D7C8F2', stroke_width=1.5), 6) + dot(64, 64, 9, 'Y') + turn(dot(64, 59, 1.6, '#D88A00'), 5), t) for t in ('translate(30 44) scale(.6)', 'translate(-14 20) scale(.62)', 'translate(16 -6) scale(.74)'))
A['tulip'] = line('M64 66C66 84 62 102 64 122', 'N', 6) + path('M62 112C36 104 26 82 28 66 46 74 58 90 62 112Z', 'N') + path('M66 116C88 108 102 90 102 74 84 80 70 94 66 116Z', 'N') + path('M34 18C46 24 50 30 52 36L64 8 76 36C78 30 82 24 94 18 100 50 88 74 64 74 40 74 28 50 34 18Z', 'P') + \
    path('M64 8C46 30 46 58 64 74 82 58 82 30 64 8Z', 'R') + shine('M40 30C39 44 42 54 47 60', 4, .55)
A['sunflower'] = line('M64 74C66 92 62 108 64 124', 'N', 6) + path('M64 108C50 88 30 92 24 102 38 114 54 116 64 108Z', 'N') + path('M65 112C78 94 96 98 102 106 90 118 76 118 65 112Z', 'N') + g(turn(path('M64 8C72 20 72 32 64 42 56 32 56 20 64 8Z', 'O'), 14, 64, 56, 12) + turn(path('M64 12C70 22 70 32 64 40 58 32 58 22 64 12Z', 'Y'), 14, 64, 56) + dot(64, 56, 21, 'C') + ''.join(turn(dot(64, 56 - r, 1.7, '#F3C04B'), k, 64, 56) for r, k in ((16, 14), (10, 9), (4, 4))), 'translate(0 -4)')
A['bouquet'] = shadow(122, 26) + g(''.join(g(turn(ell(64, 50, 9, 13, c), 6) + dot(64, 64, 7, 'Y'), f'translate({x} {y}) scale({s})') for x, y, s, c in ((-22, -4, .82, 'P'), (44, -4, .82, 'V'), (14, -30, .8, 'R'), (4, -2, .95, 'W'), (-32, 24, .7, 'V'), (68, 24, .7, 'P'), (18, 20, .74, 'O'))) + \
    path('M26 62C18 52 14 52 10 56 14 66 20 70 28 70ZM102 62C110 52 114 52 118 56 114 66 108 70 100 70Z', 'N') + path('M24 72C40 84 88 84 104 72L74 122H54Z', 'V') + path('M24 72C34 80 48 82 64 82L58 122H54Z', '#8E55F5') + path('M64 98C52 86 42 92 44 100 46 106 56 104 64 98 72 104 82 106 84 100 86 92 76 86 64 98Z', 'G'), 'translate(9 13) scale(.86)')
A['lollipop'] = line('M68 76L82 122', 'W', 7) + dot(58, 46, 38, 'R') + ''.join(g(path('M58 46C62 28 78 20 92 28 80 26 68 34 58 46Z', '#FFFFFF', opacity=.92), f'rotate({i * 60} 58 46)') for i in range(6)) + dot(58, 46, 38, 'none', stroke='#FFD1E0', stroke_width=3) + shine('M32 34C36 24 44 18 52 17', 5, .75) + path('M75 92L60 84C54 92 60 100 75 95L90 100C98 94 92 84 75 92Z', 'G')
A['teddy'] = shadow() + mirror(dot(36, 26, 13, 'C') + dot(36, 26, 7, 'F') + ell(30, 80, 11, 16, 'C', transform='rotate(24 30 80)') + ell(42, 108, 15, 11, 'C') + ell(41, 109, 8, 6, 'F')) + ell(64, 86, 30, 28, 'C') + ell(64, 90, 18, 18, 'F') + ell(64, 42, 34, 29, 'C') + ell(64, 53, 16, 12, 'F') + eyes(50, 78, 38) + ell(64, 47, 5, 3.6, '#1E0F33') + line('M64 50V55M64 55C60 59 57 58 56 56M64 55C68 59 71 58 72 56', '#1E0F33', 2.2) + heart(64, 90, 10, 'R') + path('M64 71L48 64V80ZM64 71L80 64V80Z', 'V') + dot(64, 71, 4, 'G')
A['kitten'] = shadow() + line('M92 104C116 104 118 78 104 74', 'O', 10) + ell(64, 92, 30, 24, 'O') + ell(64, 96, 16, 17, 'W') + mirror(path('M28 40L30 10 56 24Z', 'O') + path('M34 32L35 18 48 26Z', 'P') + ell(48, 112, 11, 7, 'W')) + ell(64, 48, 38, 31, 'O') + line('M64 18V28M54 20L56 28M74 20L72 28', '#B4500E', 4) + eyes(48, 80, 46, 6.5) + ell(64, 62, 13, 9, 'W') + path('M60 57H68L64 62Z', '#E0558C') + line('M64 62V65M64 65C61 69 58 68 57 66M64 65C67 69 70 68 71 66', '#5A2A10', 2) + mirror(line('M34 58L16 54M34 63L16 66', '#FFE9CC', 2)) + dot(64, 82, 6, 'G')
A['panda'] = shadow() + line('M104 122L100 20', 'N', 7) + path('M100 40C112 30 122 32 124 40 116 48 106 48 100 40Z', 'N') + mirror(dot(34, 24, 13, 'K') + ell(38, 108, 16, 12, 'K')) + ell(64, 90, 32, 27, 'W') + ell(32, 84, 11, 18, 'K', transform='rotate(28 32 84)') + ell(94, 80, 11, 18, 'K', transform='rotate(-42 94 80)') + ell(64, 46, 37, 31, 'W') + mirror(ell(47, 46, 10, 12, 'K', transform='rotate(24 47 46)')) + dot(49, 45, 4, '#FFFFFF') + dot(79, 45, 4, '#FFFFFF') + dot(49.5, 45.5, 2.2, '#1E0F33') + dot(78.5, 45.5, 2.2, '#1E0F33') + ell(64, 58, 5, 3.6, '#1E0F33') + line('M64 61C60 67 56 66 55 63M64 61C68 67 72 66 73 63', '#1E0F33', 2.2) + mirror(ell(36, 60, 5, 3, '#FF9DBF'))
A['perfume'] = halo('#B48CFF') + shadow(120, 34) + box(52, 10, 24, 20, 'G', 4) + box(56, 30, 16, 10, 'S') + path('M30 56C30 44 44 40 64 40 84 40 98 44 98 56V104C98 112 92 118 84 118H44C36 118 30 112 30 104Z', 'I', opacity=.55) + path('M36 70C50 64 78 76 92 70V104C92 109 89 112 84 112H44C39 112 36 109 36 104Z', 'V') + box(46, 76, 36, 24, 'G', 4) + star(64, 88, 9, '#6A2BD9') + shine('M38 56V96', 4, .6) + spark(102, 28, 9) + spark(24, 34, 7)
A['watch'] = path('M46 4H82L86 36H42ZM42 92H86L82 124H46Z', 'G') + line('M44 14H84M43 24H85M43 104H85M44 114H84', '#8A5608', 2) + dot(64, 64, 37, 'G') + dot(64, 64, 30, 'K') + turn(line('M64 38V43', 'G', 3), 12) + line('M64 64V46M64 64L78 72', '#FFF0C2', 4) + line('M64 64L52 82', '#FF7A95', 2) + dot(64, 64, 4, 'G') + box(100, 58, 8, 12, 'G', 3) + dot(64, 31, 3.5, 'I') + shine('M42 52C45 45 50 40 56 38', 3, .45)
A['yacht'] = dot(98, 26, 14, 'Y') + path('M0 100C16 92 26 106 42 100 58 92 70 106 86 100 102 92 112 104 128 98V118C128 124 124 128 118 128H10C4 128 0 124 0 118Z', 'B') + path('M8 74H122C118 92 108 104 98 104H28C18 104 12 92 8 74Z', 'W') + path('M8 74H122L120 81H10Z', 'G') + path('M28 74L38 56H92L104 74Z', 'W') + path('M36 70L42 60H58V70ZM62 70V60H74V70ZM78 70V60H90L96 70Z', '#1C3FA8') + path('M46 56L54 42H80L86 56Z', 'S') + path('M52 53L57 46H76L80 53Z', '#1C3FA8') + line('M66 42V18', 'G', 3) + path('M67 18L84 24 67 30Z', 'R') + ''.join(dot(x, 91, 3.4, 'B') for x in (34, 50, 66, 82, 98)) + line('M4 114C18 106 28 118 44 112M70 116C84 108 98 118 116 110', '#EAFBFF', 3, opacity=.7)
A['sceptre'] = halo() + g(box(59, 42, 10, 80, 'G', 5) + ''.join(box(56, y, 16, 6, 'V', 3) for y in (58, 84, 108)) + path('M40 40C40 12 88 12 88 40L78 48H50Z', 'G') + ell(64, 32, 15, 14, 'R') + shine('M56 28C57 24 60 22 63 21', 3) + path('M58 12L64 0 70 12Z', 'G') + dot(64, 13, 5, 'I') + mirror(path('M50 48C36 48 32 38 36 30 40 38 46 40 50 40Z', 'G')), 'rotate(28 64 64)') + spark(26, 30, 10) + spark(106, 100, 7)
A['throne'] = halo() + shadow(122, 46) + path('M34 60V26C34 14 48 16 64 4 80 16 94 14 94 26V60Z', 'G') + path('M42 62V32C42 24 54 24 64 15 74 24 86 24 86 32V62Z', 'R') + ''.join(dot(x, y, 2.6, 'G') for x, y in ((54, 38), (74, 38), (64, 48), (54, 56), (74, 56), (64, 30))) + mirror(box(18, 62, 14, 34, 'G', 5) + dot(25, 60, 10, 'G') + dot(25, 60, 5, 'V') + box(24, 100, 12, 20, 'G', 3)) + box(30, 66, 68, 18, 'R', 8) + box(24, 82, 80, 20, 'G', 5) + path('M34 102H94L88 110 80 104 72 112 64 104 56 112 48 104 40 110Z', 'V') + star(64, 92, 7, 'R') + dot(64, 9, 5, 'I')
A['carriage'] = halo() + shadow(120, 52) + line('M30 88C50 100 78 100 98 88', 'G', 5) + path('M26 48C26 22 46 14 64 14 82 14 102 22 102 48 102 74 88 88 64 88 40 88 26 74 26 48Z', 'V') + path('M26 48C26 22 46 14 64 14 82 14 102 22 102 48Z', 'G') + path('M38 50C38 34 46 28 56 28V62H42C39 58 38 54 38 50ZM90 50C90 34 82 28 72 28V62H86C89 58 90 54 90 50Z', 'I') + box(56, 26, 16, 56, 'P', 4) + dot(68, 58, 2.4, 'G') + line('M27 52C28 74 42 87 64 87 86 87 100 74 101 52', 'G', 4) + path('M54 14L52 2 59 7 64 0 69 7 76 2 74 14Z', 'G') + wheel(30, 100, 17) + wheel(98, 100, 17)
A['rickshaw'] = shadow(118, 52) + path('M14 60C14 32 26 22 50 22H82C92 22 98 32 102 48L112 66C118 68 120 76 120 86 120 94 116 98 110 98H20C14 98 14 90 14 84Z', 'N') + path('M14 60C14 32 26 22 50 22H82C92 22 98 32 102 48H16Z', 'Y') + path('M66 42H88L98 66H66Z', 'I') + path('M30 48H60V84H30Z', '#1B0B36') + box(30, 68, 30, 16, 'R', 5) + line('M14 74H26M62 74H118', 'G', 4) + path('M38 58L42 52 46 58 42 64Z', 'O') + ''.join(dot(24 + i * 11, 22 + (1 if i else 4), 4, c) for i, c in enumerate(('R', 'V', 'B', 'R', 'V', 'B'))) + star(82, 84, 7, 'G') + dot(114, 80, 5, 'Y') + tyre(34, 100, 15) + tyre(100, 100, 15)
A['heavy_bike'] = shadow(116, 56) + tyre(28, 90, 23) + tyre(100, 90, 23) + line('M100 90L84 44', 'S', 7) + line('M28 90L52 82', 'S', 7) + path('M46 66L62 60 86 62 82 92 56 96Z', 'S') + line('M58 74H80M58 82H79M60 89H78', '#3A4460', 3) + path('M50 50C58 36 78 36 88 48L82 64H56Z', 'R') + path('M18 54C28 48 42 50 54 60L50 72C40 66 28 66 16 64Z', 'K') + line('M84 44L70 32M84 44L94 34', 'S', 5) + dot(94, 48, 8, 'Y') + line('M54 96C40 104 26 106 12 104', 'G', 6) + shine('M60 46C66 42 74 42 78 45', 3, .6)
A['sports_car'] = shadow(108, 60) + path('M4 82C6 70 18 66 34 62L52 46C58 41 66 40 76 40 88 40 96 46 104 58L118 64C124 68 126 78 124 88 122 94 118 96 112 96H14C6 96 3 90 4 82Z', 'R') + path('M44 62L58 49C62 46 66 46 70 46V62ZM75 46C86 46 91 50 97 62H75Z', '#1B0B36') + line('M50 60L60 50', '#EAFBFF', 3, opacity=.7) + path('M100 48L122 42V50L106 58Z', '#96093A') + path('M4 82C6 74 12 71 20 70L26 76 6 84Z', 'Y') + line('M40 78H92', '#FFC2DA', 3) + path('M112 68L122 70 123 78 112 76Z', 'O') + tyre(32, 94, 14) + tyre(98, 94, 14)
A['private_jet'] = ell(28, 108, 24, 8, '#FFFFFF', opacity=.25) + ell(92, 116, 30, 7, '#FFFFFF', opacity=.2) + g(path('M58 66L30 112H46L84 70Z', 'S') + path('M62 56L48 22H60L88 54Z', '#8D98B3') + path('M6 58C10 48 24 46 44 46H96C112 46 124 54 126 62 124 70 112 74 96 74H30C14 74 4 66 6 58Z', 'W') + path('M8 54L2 26H16L32 47Z', 'V') + path('M8 62C40 70 92 70 125 63 122 70 112 74 96 74H30C16 74 8 68 8 62Z', 'G') + path('M108 50C116 52 121 56 124 60H108Z', '#1C3FA8') + ''.join(ell(x, 56, 3.2, 4, '#1C3FA8') for x in (44, 56, 68, 80, 92)) + box(22, 38, 24, 10, 'S', 5), 'rotate(-16 64 64)') + spark(108, 22, 8)
A['butterfly'] = halo('#7FD8FF') + mirror(path('M62 62C50 24 22 12 10 24 2 38 16 66 62 68Z', 'B') + path('M62 68C34 66 18 82 24 98 34 114 58 102 62 72Z', 'V') + path('M52 54C42 34 28 26 20 32 18 42 32 54 52 58Z', 'I', opacity=.7) + dot(38, 90, 6, 'P') + dot(24, 38, 4, 'G') + line('M63 46C58 32 50 26 44 26', '#3A1C66', 2.5) + dot(43, 26, 3, 'G')) + ell(64, 70, 5, 30, 'K') + dot(64, 44, 6, 'K')
A['parrot'] = line('M14 104H114', 'C', 8) + path('M52 96C44 112 38 120 30 126 46 126 60 116 66 98Z', 'B') + path('M42 44C42 18 62 8 80 12 98 16 104 34 98 46L92 48C96 76 80 100 58 102 44 90 42 66 42 44Z', 'N') + path('M42 50C32 68 36 92 54 102 64 88 60 64 42 50Z', 'T') + line('M44 66C48 78 52 86 54 94', '#7FF0E4', 2.5) + path('M80 26C96 18 110 30 104 50 100 44 94 44 86 44 78 40 76 32 80 26Z', 'O') + dot(76, 28, 6, '#FFFFFF') + dot(77, 28, 3.2, '#1E0F33') + path('M46 24C40 12 48 4 56 4 56 10 60 12 66 12Z', 'R') + line('M60 100V108M70 98V108', 'O', 5) + path('M58 50C70 56 84 56 92 50L91 58C80 66 66 62 58 50Z', 'R')


def tail(count, eye):
    s = path('M64 100C54 70 54 30 64 10 74 30 74 70 64 100Z', 'N' if eye else 'T', stroke='#0F5A35', stroke_width=1) + (ell(64, 25, 7.5, 9, 'G') + ell(64, 26, 5, 6.5, 'B') + dot(64, 27, 2.8, '#1B0B36') if eye else '')
    return ''.join(g(s, f'rotate({n(-84 + 168 * i / (count - 1))} 64 100)') for i in range(count))


A['peacock'] = shadow(120, 30) + g(tail(10, False) + tail(9, True) + path('M54 116C46 96 60 88 60 70 58 54 60 44 66 42 74 42 76 50 72 58 72 74 84 96 74 116Z', 'B') + dot(66, 46, 10, 'B') + path('M75 43L86 48 75 50Z', 'G') + dot(69, 44, 2.8, '#FFFFFF') + dot(69.5, 44, 1.5, '#1E0F33') + ''.join(line(f'M64 37L{x} 24', 'G', 1.8) + dot(x, 23, 2.6, 'V') for x in (56, 63, 70)) + line('M58 114V121M70 114V121', 'G', 3), 'translate(8 14) scale(.875)')
A['horse'] = halo('#FFFFFF', 56, .1) + path('M28 122C26 92 34 74 46 62L44 20 56 34C78 26 92 38 98 56L112 80C116 90 104 98 94 90L78 80C72 92 88 102 92 122Z', 'W') + path('M45 24C24 32 12 60 16 92 18 106 22 116 28 122 26 92 34 74 46 62Z', 'V') + path('M46 22C34 40 34 54 46 62 52 54 56 44 58 34Z', '#8E55F5') + line('M48 60C38 72 34 86 34 102', '#D8C6FF', 3) + dot(76, 52, 4.4, '#1E0F33') + dot(77.5, 50.5, 1.5, '#FFFFFF') + ell(106, 82, 2.4, 3.2, '#8D7BB0') + line('M58 48L88 86M66 40L100 62M84 86L104 66', 'G', 4) + dot(94, 74, 5, 'G') + path('M54 32L51 12 66 30Z', '#D9CEEF')
A['falcon'] = halo() + path('M64 40C42 8 18 10 4 20 12 26 12 32 10 38 18 42 20 48 20 54 30 56 34 62 36 68 46 68 52 74 64 78 76 74 82 68 92 68 94 62 98 56 108 54 108 48 110 42 118 38 116 32 116 26 124 20 110 10 86 8 64 40Z', 'C') + \
    mirror(path('M58 48C42 24 24 20 12 24 22 32 26 44 32 52 42 56 50 62 58 68Z', '#D29A5B') + line('M22 28L50 54M26 40L50 60', '#5A2A10', 2.4)) + path('M50 88L64 122 78 88Z', 'C') + line('M57 92L60 108M71 92L68 108', '#FFE9CC', 2.4) + ell(64, 68, 17, 28, 'F') + ''.join(line(f'M{x} {y}l3 4 3 -4', '#8A4A1E', 2.2) for x, y in ((53, 66), (61, 66), (69, 66), (57, 75), (65, 75), (61, 84))) + path('M46 40C46 24 54 18 64 18 74 18 82 24 82 40 82 50 74 56 64 56 54 56 46 50 46 40Z', '#6B3515') + ell(64, 47, 12, 9, 'F') + eyes(55, 73, 36, 4.2) + path('M58 41H70L64 54Z', 'G') + line('M55 94L51 103M73 94L77 103', 'G', 4)
A['balloons'] = line('M34 60C40 84 60 92 62 122M64 52C66 80 60 96 62 122M96 60C88 84 68 94 62 122', '#E9DDFB', 2) + ''.join(ell(x, y, 21, 26, c) + path(f'M{x - 5} {y + 30}L{x} {y + 24} {x + 5} {y + 30}Z', c) + shine(f'M{x - 11} {y - 6}C{x - 10} {y - 13} {x - 7} {y - 17} {x - 3} {y - 19}', 4, .7) for x, y, c in ((32, 44, 'B'), (96, 44, 'O'), (64, 32, 'R'))) + path('M62 104L50 98V112ZM62 104L74 98V112Z', 'G') + dot(62, 104, 4, 'G')
A['cake'] = shadow(120, 54) + ell(64, 112, 56, 8, 'G') + box(18, 74, 92, 38, 'P', 6) + path('M18 80C18 72 22 70 28 70H100C106 70 110 72 110 80 110 92 100 92 98 82 94 94 84 94 82 82 78 96 68 96 66 82 62 94 52 94 50 82 46 92 36 92 34 82 30 92 18 92 18 80Z', 'W') + box(34, 44, 60, 30, 'V', 6) + path('M34 50C34 42 38 40 44 40H84C90 40 94 42 94 50 94 60 86 60 84 52 80 62 72 62 70 52 66 62 58 62 56 52 52 62 34 62 34 50Z', 'W') + \
    ''.join(box(x - 2.5, 20, 5, 20, c, 2) + path(f'M{x} 6C{x + 6} 13 {x + 4} 19 {x} 19 {x - 4} 19 {x - 6} 13 {x} 6Z', 'O') for x, c in ((48, 'R'), (64, 'B'), (80, 'N'))) + ''.join(dot(x, 103, 4, c) for x, c in ((30, 'R'), (47, 'G'), (64, 'B'), (81, 'G'), (98, 'R')))
A['dhol'] = shadow() + line('M18 46C30 4 98 4 110 46', 'V', 6) + g(path('M26 36H102C112 52 112 78 102 94H26C16 78 16 52 26 36Z', 'O') + line('M30 38L44 92 58 38 72 92 86 38 98 92', 'W', 3) + ell(24, 65, 14, 31, 'G') + ell(23, 65, 10, 25, 'W') + ell(22, 65, 4.5, 11, 'K') + ell(104, 65, 14, 31, 'G') + line('M58 34V96M72 34V96', 'R', 4), 'rotate(-10 64 65)') + line('M8 104L36 78', 'C', 5) + dot(37, 77, 5, 'G') + ''.join(line(f'M108 100L{x} {y}', c, 3) + dot(x, y, 4, c) for x, y, c in ((100, 118, 'R'), (110, 121, 'G'), (119, 116, 'N')))
A['fireworks'] = ''.join(g(turn(line('M64 50V26', c, 5) + dot(64, 16, 4, c), 12) + turn(line('M64 54V42', '#FFF6D6', 3), 12, start=15) + spark(64, 64, 14), t) for t, c in (('translate(-20 -22) scale(.86)', 'G'), ('translate(48 -10) scale(.66)', 'R'), ('translate(34 46) scale(.6)', 'B'))) + line('M24 126C26 104 32 92 36 76M80 126C80 114 76 106 74 100', '#FFD36E', 3, opacity=.7) + spark(22, 92, 7) + spark(112, 74, 7) + spark(64, 10, 6)
A['moon'] = halo('#FFF0C2') + path('M78 12C48 14 24 36 24 66 24 96 48 118 78 118 90 118 102 113 110 105 80 108 56 90 56 62 56 36 66 20 78 12Z', 'G') + shine('M40 48C36 60 36 74 42 86', 5, .5) + star(88, 50, 19, 'G') + spark(110, 22, 8) + spark(98, 84, 6) + spark(20, 26, 6)
A['rocket'] = halo('#B48CFF') + g(path('M52 96C44 112 54 124 64 128 74 124 84 112 76 96Z', 'O') + path('M57 98C54 108 60 116 64 120 68 116 74 108 71 98Z', 'Y') + mirror(path('M46 62C30 70 26 86 28 102L48 92Z', 'R')) + path('M64 2C84 20 88 56 80 96H48C40 56 44 20 64 2Z', 'W') + path('M64 2C74 11 79 22 82 34H46C49 22 54 11 64 2Z', 'R') + dot(64, 50, 11, 'G') + dot(64, 50, 7.5, 'B') + shine('M60 48C61 46 62 45 64 45', 2.4) + box(48, 84, 32, 6, 'V') + shine('M52 40C50 54 50 66 52 76', 3.5, .8), 'rotate(34 64 64)') + spark(24, 30, 8) + spark(104, 104, 7) + spark(28, 74, 5)

LEAF = path('M64 62C44 58 34 40 42 28 50 18 60 22 64 32 68 22 78 18 86 28 94 40 84 58 64 62Z', 'N') + line('M64 58V38', '#C6F7D9', 2.4, opacity=.8)
CLOVER = line('M66 66C70 88 78 104 90 116', 'N', 7) + turn(LEAF, 4)
A['lucky_clover'] = halo('#7BE3A6') + CLOVER + shine('M49 30C46 34 46 40 48 44', 3.5, .7) + dot(64, 62, 5, 'G') + spark(102, 22, 9) + spark(24, 104, 8)
A['lucky_coin'] = halo() + g(ell(70, 66, 44, 46, '#8A5608') + ell(62, 64, 44, 46, 'G') + ell(62, 64, 35, 37, '#D9992B') + star(62, 64, 26, 'G') + turn(dot(62, 24, 2, '#8A5608'), 20, 62, 64), 'rotate(-8 64 64)') + shine('M28 50C32 38 40 30 50 26', 5, .7) + spark(104, 20, 11) + spark(18, 98, 8)
A['lucky_box'] = shadow() + halo() + path('M64 52L34 6 46 4 64 40 82 4 94 6Z', 'Y', opacity=.55) + box(20, 60, 88, 54, 'V', 5) + box(56, 60, 16, 54, 'G') + g(box(14, 42, 100, 20, 'R', 5) + box(56, 42, 16, 20, 'G'), 'rotate(-7 20 60)') + path('M62 38C44 14 24 26 34 36 42 43 54 40 62 38 70 34 88 32 88 22 84 10 66 16 62 38Z', 'G') + g(LEAF, 'translate(12 60) scale(.42)') + star(40, 88, 8, 'G') + star(88, 88, 8, 'G') + spark(108, 26, 8) + spark(18, 22, 7)


def slice_(i, k, c):
    a, b = math.tau * i / k - math.pi / 2, math.tau * (i + 1) / k - math.pi / 2
    return path(f'M64 58L{n(64 + 42 * math.cos(a))} {n(58 + 42 * math.sin(a))}A42 42 0 0 1 {n(64 + 42 * math.cos(b))} {n(58 + 42 * math.sin(b))}Z', c)


A['lucky_wheel'] = shadow(122, 40) + path('M50 92H78L92 120H36Z', 'V') + box(30, 114, 68, 8, 'G', 3) + dot(64, 58, 50, 'G') + ''.join(slice_(i, 8, ('R', 'W', 'B', 'Y', 'N', 'W', 'V', 'O')[i]) for i in range(8)) + turn(dot(64, 12, 2.6, '#FFFFFF'), 16, 64, 58) + dot(64, 58, 13, 'G') + star(64, 58, 9, 'R') + path('M54 2H74L64 22Z', 'R', stroke='#FFF0C2', stroke_width=2)
A['lucky_lamp'] = halo('#B48CFF') + path('M18 60C2 44 22 34 14 18 8 8 20 2 28 8 40 18 26 30 30 42 33 50 28 58 24 64Z', 'V', opacity=.85) + spark(28, 20, 9) + spark(48, 34, 6) + shadow(120, 36) + path('M6 60C20 58 26 66 38 66H92C94 86 80 100 62 100 38 100 34 74 6 60Z', 'G') + line('M92 72C122 62 122 96 86 92', 'G', 7) + path('M42 66C44 52 84 52 88 66Z', 'O') + box(38, 63, 54, 6, 'G', 3) + dot(65, 48, 6, 'R') + path('M54 100H74L86 116H42Z', 'G') + shine('M42 76C46 84 52 90 60 92', 4, .6) + ''.join(dot(x, 80, 3.4, c) for x, c in ((58, 'R'), (68, 'B'), (78, 'R')))
A['lucky_diamond'] = halo('#7FD8FF', 60, .2) + path('M34 26H94L122 56 64 118 6 56Z', 'B') + path('M34 26L44 56 64 26 84 56 94 26Z', 'I') + path('M6 56H122L84 56 64 118 44 56Z', '#5FB4FF') + path('M44 56H84L64 118Z', 'I', opacity=.75) + path('M6 56L34 26 44 56Z', '#8FD6FF') + path('M122 56L94 26 84 56Z', '#8FD6FF') + line('M34 26H94L122 56 64 118 6 56ZM6 56H122M34 26L44 56 64 26 84 56 94 26M44 56L64 118 84 56', '#FFFFFF', 1.6, opacity=.75) + spark(102, 18, 12) + spark(22, 96, 9) + spark(64, 40, 8)
PHOENIX = mirror(path('M60 60C50 34 30 14 4 10 8 20 12 26 18 30 10 30 6 30 2 28 8 40 16 46 24 48 18 50 12 50 8 50 18 62 34 70 58 74Z', 'O') + path('M59 62C48 42 32 28 14 20 20 34 34 54 58 70Z', 'Y') + line('M20 28C34 38 46 50 54 62M14 40C28 48 42 56 52 66', '#B4500E', 2, opacity=.6)) + \
    path('M64 84C52 96 46 108 34 124 48 120 54 114 58 108 58 116 60 122 64 128 68 122 70 116 70 108 74 114 80 120 94 124 82 108 76 96 64 84Z', 'R') + path('M64 88C58 98 56 106 64 120 72 106 70 98 64 88Z', 'Y') + path('M52 74C50 58 54 46 60 38 58 28 62 22 68 22 76 22 78 30 74 36 78 48 80 62 76 76 72 90 56 90 52 74Z', 'O') + path('M74 27L86 31 74 34Z', 'G') + dot(69, 28, 2.6, '#1E0F33') + ''.join(line(f'M66 22C{x} 14 {x} 8 {x - 3} 4', 'R', 3.4) for x in (58, 65, 72)) + path('M58 58C62 66 70 66 74 58 74 74 58 74 58 58Z', 'Y', opacity=.7)
SHIP = path('M6 84H122C116 104 104 114 92 114H36C22 114 12 104 6 84Z', 'C') + path('M6 84L0 70 24 84ZM122 84L128 66 102 84Z', 'G') + box(8, 82, 112, 7, 'G', 3) + line('M42 84V18M86 84V26', 'C', 5) + line('M64 84V6', 'C', 6) + path('M24 28H60C66 44 66 58 60 72H24C32 58 32 44 24 28Z', 'W') + path('M54 14H92C100 34 100 56 92 76H54C64 56 64 34 54 14Z', 'F') + path('M80 34H108C114 46 114 58 108 70H80C88 58 88 46 80 34Z', 'W') + path('M64 6L82 0 82 9 64 13Z', 'R') + star(76, 46, 10, 'V') + ''.join(dot(x, 99, 4, 'Y') for x in (38, 54, 70, 86)) + line('M2 120C16 112 26 124 42 118 58 110 70 124 86 118 102 110 112 122 126 116', 'B', 5)


def lum(h):
    r, gr, b = (int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))
    return .35 * r + .5 * gr + .15 * b


GOLDEN = [(0, (62, 28, 4)), (.25, (140, 80, 10)), (.5, (212, 146, 30)), (.75, (250, 206, 92)), (1, (255, 250, 226))]
ROYAL = [(0, (30, 8, 70)), (.3, (86, 28, 176)), (.5, (150, 92, 250)), (.62, (232, 172, 60)), (.8, (252, 214, 110)), (1, (255, 250, 230))]


def tint(svg, ramp=GOLDEN):
    """Redraws a picture in one scale of colours, keeping how light each part is."""
    def one(m):
        v = lum(m[0])
        for (a, c), (b, d) in zip(ramp, ramp[1:]):
            if v <= b:
                return '#' + ''.join(f'{round(x + (y - x) * (v - a) / (b - a)):02X}' for x, y in zip(c, d))
        return '#FFFAE2'
    return re.sub(r'#[0-9A-Fa-f]{6}', one, svg)


def defs(body):
    out = ''
    for k, stops in G.items():
        if f'url(#{k})' in body:
            out += f'<linearGradient id="{k}" x1="0" y1="0" x2="0" y2="1">' + ''.join(f'<stop offset="{n(i / (len(stops) - 1))}" stop-color="{c}"/>' for i, c in enumerate(stops)) + '</linearGradient>'
    return f'<defs>{out}</defs>'


def svg(body): return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">{defs(body)}{body}</svg>'


def glory(name):
    """A Golden Glory gift: the gilded picture on a stand, in front of golden rays."""
    if name == 'ship':
        inner = tint(svg(SHIP))
    elif name in A:
        inner = tint(svg(A[name]))
    else:
        inner = tint(open(f'{OUT}/{name}.svg').read())
    rays = turn(path('M64 60L58 2H70Z', '#F3C04B', opacity=.32), 12) + turn(path('M64 60L61 6H67Z', '#FFF0C2', opacity=.4), 12, start=15)
    stand = ell(64, 118, 46, 8, '#8A5608') + ell(64, 114, 46, 8, 'G') + ''.join(dot(x, 116 + (abs(x - 64) < 20), 3, 'R') for x in (36, 50, 64, 78, 92))
    return staged(rays + stand, inner, 'translate(13 6) scale(.8)')


def staged(mine, inner, place):
    """A finished picture on top of another drawing. Its gradients are renamed, so that the two do not mix."""
    d, body = re.search(r'<defs>(.*)</defs>(.*)</svg>', inner, re.S).groups()
    d, body = re.sub(r'id="(\w+)"', r'id="i\1"', d), re.sub(r'url\(#(\w+)\)', r'url(#i\1)', body)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><defs>{defs(mine)[6:-7]}{d}</defs>{mine}<g transform="{place}">{body}</g>{spark(108, 20, 9)}{spark(18, 30, 7)}</svg>'


def prime(body):
    """A Prime Set gift: gold and purple, inside a crowned ring."""
    ring = dot(64, 64, 59, 'K') + dot(64, 64, 59, 'none', stroke=f('G'), stroke_width=4) + dot(64, 64, 53, 'none', stroke='#B48CFF', stroke_width=1, opacity=.7) + turn(dot(64, 5, 2.2, '#FFF0C2'), 16) + turn(path('M64 64L60 14H68Z', '#8E55F5', opacity=.35), 12)
    crown = path('M46 14L42 -2 54 6 64 -6 74 6 86 -2 82 14Z', 'G', transform='translate(0 6) scale(1 .9)') + dot(64, 13, 3, 'R')
    foot = path('M30 108C46 120 82 120 98 108L92 126H36Z', 'V') + path('M30 108C46 120 82 120 98 108', 'none', stroke=f('G'), stroke_width=3) + star(64, 120, 6, 'G')
    out = staged(ring + box(0, 0, 0, 0, 'V') + box(0, 0, 0, 0, 'R'), tint(svg(body), ROYAL), 'translate(18 17) scale(.72)')  # the empty boxes bring the colours that the crown and foot need
    return out.replace('</svg>', crown + foot + '</svg>')


def frame(gem, leaf, rich):
    """A picture frame: the photo fills the middle, 1 / 1.4 of the width."""
    r = 64 / 1.4
    ring = dot(64, 64, r + 3, 'none', stroke=f('G'), stroke_width=6) + dot(64, 64, r + .4, 'none', stroke='#8A5608', stroke_width=.8) + dot(64, 64, r + 5.6, 'none', stroke='#8A5608', stroke_width=.8) + turn(dot(64, 64 - r - 3, 1, '#FFF6D6'), 48)
    leaves = turn(path('M64 16C58 12 58 6 64 1 70 6 70 12 64 16Z', leaf), 24 if rich else 16, start=0)
    gems = turn(dot(64, 64 - r - 3, 3.6, 'G') + dot(64, 64 - r - 3, 2.6, gem), 8, start=22.5)
    crown = g(CLOVER, 'translate(41 -9) scale(.36)') if not rich else path('M46 16L42 0 54 8 64 -4 74 8 86 0 82 16Z', 'G', transform='translate(0 5)') + dot(64, 14, 3.4, gem)
    base = g(path('M40 116C48 110 80 110 88 116L82 126H46Z', 'G') + star(64, 119, 5.5, gem), 'translate(0 0)')
    return svg(leaves + ring + gems + crown + base)


def badge(rich):
    p = 'V' if rich else 'N'
    body = (turn(path('M64 4L72 20H56Z', 'G'), 12) if rich else turn(path('M64 8C70 14 70 20 64 24 58 20 58 14 64 8Z', 'G'), 14)) + dot(64, 64, 46, 'G') + dot(64, 64, 39, p) + dot(64, 64, 39, 'none', stroke='#8A5608', stroke_width=1.5)
    body += (path('M36 80L32 46 48 58 64 36 80 58 96 46 92 80Z', 'G') + box(36, 82, 56, 8, 'G', 3) + star(64, 68, 9, 'R') + ''.join(dot(x, y, 4, 'I') for x, y in ((32, 44), (64, 34), (96, 44)))) if rich else star(64, 64, 32, 'G') + g(LEAF, 'translate(42 47) scale(.34)')
    return svg(body + shine('M34 48C38 40 44 34 52 31', 4, .6) + spark(100, 28, 9))


def prime_badge():
    body = path('M64 4L112 20V66C112 94 90 114 64 124 38 114 16 94 16 66V20Z', 'G') + path('M64 14L103 27V66C103 88 86 105 64 114 42 105 25 88 25 66V27Z', 'V') + path('M64 14L103 27V66C103 88 86 105 64 114Z', '#3A1580', opacity=.35)
    return svg(body + path('M38 78L33 44 50 57 64 34 78 57 95 44 90 78Z', 'G') + box(38, 80, 52, 8, 'G', 3) + star(64, 66, 9, 'I') + ''.join(dot(x, y, 4, 'R') for x, y in ((33, 42), (64, 32), (95, 42))) + shine('M32 34V62', 4, .5) + spark(100, 20, 9))


def champion():
    cup = path('M36 26H92C92 58 84 76 64 78 44 76 36 58 36 26Z', 'G') + line('M36 34C14 32 16 60 42 62M92 34C114 32 112 60 86 62', 'G', 6) + box(58, 76, 12, 18, 'G') + path('M42 94H86L92 110H36Z', 'V') + box(32, 108, 64, 8, 'G', 3)
    return svg(halo('#7BE3A6', 62, .22) + turn(path('M64 6L68 20H60Z', '#F3C04B', opacity=.6), 16) + cup + g(CLOVER, 'translate(41 27) scale(.36)') + shine('M46 34C46 48 50 58 54 64', 4, .6) + spark(98, 18, 9))


if __name__ == '__main__':
    os.makedirs(LUCKY, exist_ok=True)
    for name, body in A.items():
        open(f'{OUT}/{name}.svg', 'w').write(svg(body))
    for i, name in enumerate(('rose', 'lantern', 'falcon', 'crown', 'peacock', 'carriage', 'lion', 'ship', 'palace', 'throne'), 1):
        open(f'{OUT}/golden_glory_{i}.svg', 'w').write(glory(name))
    for name, of in {'ring': 'ring', 'swans': 'swans', 'butterfly': 'butterfly', 'horse': 'horse', 'car': 'sports_car', 'yacht': 'yacht', 'jet': 'private_jet'}.items():
        open(f'{OUT}/prime_{name}.svg', 'w').write(prime(A[of]))
    open(f'{OUT}/prime_phoenix.svg', 'w').write(prime(PHOENIX))
    for name, body in {'badge_prime': prime_badge(), 'badge_lucky_champion': champion(), 'badge_lucky_star': badge(False), 'badge_lucky_legend': badge(True), 'frame_lucky_clover': frame('R', 'N', False), 'frame_lucky_legend': frame('B', 'V', True)}.items():
        open(f'{LUCKY}/{name}.svg', 'w').write(body)
    print(len(A), 'gifts, 10 Golden Glory gifts, 8 Prime gifts, 6 rewards')
