"""Building as a team? Three teammates around one jar of shared money."""
import sys
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from props import *

out, scale, spp = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
scene = reset()
night(scene)
ground('#1c4636', amp=0.04, flat_radius=2.6)
grass(1500, area=(7.5, 5.5), center=(0, 0.6), color='#2a7350', keep_out=[(0, 0, 0.55), (-0.98, 0.1, .40), (0.98, 0.1, .40), (0, 0.95, .42)])

# The jar.
glass = mat('jar', '#e9fff7', rough=0.02, trans=1.0, ior=1.30, spec=0.7)
prof = catmull([(0.0, 0.015), (0.22, 0.015), (0.295, 0.05), (0.325, 0.16), (0.325, 0.34), (0.285, 0.47), (0.225, 0.535), (0.212, 0.565),
                (0.212, 0.62), (0.238, 0.635), (0.238, 0.655), (0.214, 0.668)], 6)
jar_root = empty('jar-root', (0, -0.05, 0), scale=1.0)
j = lathe('jar', [(max(0, p[0]), p[1]) for p in prof], glass, seg=72, cap_end=False, parent=jar_root)
so = j.modifiers.new('solid', 'SOLIDIFY'); so.thickness = 0.02; so.offset = -1
j.visible_shadow = False
tube('twine', [(0.222 * math.cos(TAU * k / 24), 0.222 * math.sin(TAU * k / 24), 0.583) for k in range(24)], 0.016,
     mat('twine', '#c9a36a', rough=0.9), jar_root, closed=True)
rng = random.Random(21)
n = 0
for layer in range(8):
    z = 0.065 + layer * 0.056
    rr = 0.185 if z < 0.40 else 0.13
    cnt = 5 if z < 0.40 else 3
    for k in range(cnt):
        a = TAU * k / cnt + layer * 0.9 + rng.uniform(-0.2, 0.2)
        tilt = rng.uniform(0.5, 1.25)
        c = gnot((rr * math.cos(a), -0.05 + rr * math.sin(a), z), (tilt - math.pi / 2 * rng.choice((0, 1)), rng.uniform(-.35, .35), a + math.pi / 2 + rng.uniform(-.5, .5)), r=0.112, glow=0.35)
        set_group(c, 'fund')
        n += 1
for nm, loc, e, r in (('in', (0, -0.05, 0.30), 30, 0.10), ('neck', (0, -0.05, 0.54), 26, 0.08), ('top', (0, -0.08, 0.86), 44, 0.12), ('front', (0, -0.62, 0.30), 12, 0.2)):
    li = point_light(f'fund-{nm}', loc, e, '#7dffd2', r); li.lightgroup = 'fund'

# A fronted the hosting bill and files the receipt; B is the second teammate who approves; C cheers.
A, ha = figure('a', (-1.02, 0.02, 0), face=0.55, hat='#d94a5c', robe='#54323f', seed=1, bend=(-0.22, 0.10), arms={'L': RAISE['L'], 'R': HOLD['R']})
la = lantern(ha['L'], on=True, parent=A, energy=15); set_group(la, 'l1')
B, hb = figure('b', (1.02, 0.02, 0), face=-0.55, hat='#4b62e0', robe='#2b3a63', beard='#f1c08f', seed=2, bend=(0.24, 0.10), arms={'R': RAISE['R'], 'L': HOLD['L']})
lb = lantern(hb['R'], on=True, parent=B, energy=15); set_group(lb, 'l2')
C, hc = figure('c', (0.02, 0.92, 0.16), face=0.0, hat='#8b5cf6', robe='#42376a', beard='#e8e2d4', seed=3, bend=(0.20, 0.16), hat_height=0.92)

# The receipt in A's other hand.
def receipt(parent, at, rot):
    root = empty('receipt', at, parent=parent)
    root.rotation_euler = rot
    paper = mat('paper', '#f6f1e2', rough=0.75, sss=0.1)
    ink = mat('ink', '#4c5a55', rough=0.8)
    n, w, h = 12, 0.115, 0.30
    verts, faces = [], []
    for i in range(n + 1):
        t = i / n
        y = 0.05 * math.sin(t * 2.4)
        for s in (-1, 1):
            verts.append((s * w, -y, h * (1 - t)))
    for i in range(n):
        faces.append((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2))
    o = mesh_ob('paper', verts, faces, paper, parent=root)
    s = o.modifiers.new('s', 'SOLIDIFY'); s.thickness = 0.005
    for k, (x0, x1, t) in enumerate([(-.08, .03, .16), (-.08, .07, .30), (-.08, .05, .42), (-.08, .07, .54), (.01, .08, .74)]):
        y = -0.05 * math.sin(t * 2.4) - 0.0065
        tube('line', [(x0, y, h * (1 - t)), (x1, y, h * (1 - t))], 0.0055, ink, root, smooth=False)
    return root
receipt(A, Vector(ha['R']) + Vector((0.02, -0.03, -0.02)), (-0.25, 0.10, -0.3))

mushroom((-1.72, -0.42, 0), 1.25, seed=1, tilt=0.08)
mushroom((-1.50, -0.62, 0), 0.75, seed=2, tilt=-0.1)
mushroom((1.66, -0.50, 0), 1.0, seed=3)
for i, (x, y, r) in enumerate([(-0.62, -0.72, .10), (0.55, -0.80, .13), (0.78, -0.70, .07), (-2.1, 0.5, .22), (2.1, 0.7, .26)]):
    stone((x, y, 0.02), r, seed=i)
for i, (x, y, h) in enumerate([(-2.9, 3.4, 3.0), (-1.9, 4.6, 3.6), (-4.2, 4.4, 3.4), (2.3, 4.0, 3.3), (3.4, 3.2, 2.8), (4.6, 4.8, 3.9), (0.9, 6.0, 3.6), (-0.4, 6.6, 4.0), (-3.2, 6.4, 4.2), (3.0, 6.6, 4.4)]):
    pine((x, y, -0.1), h, seed=i, color='#1b5a4d')
for i, (x, y, r) in enumerate([(-2.3, 2.1, .6), (2.5, 2.2, .7), (-3.4, 2.6, .8), (3.8, 2.5, .8)]):
    bush((x, y, 0), r, seed=i)
hill(13, 3.2, '#14484f', seed=2, width=60)
hill(19, 4.8, '#1b5d68', seed=7, width=80)
fireflies(26, ((-3.4, 3.4), (2.0, 5.5), (0.25, 2.6)), '#ffd98a', 55, 0.011, seed=5)
fireflies(16, ((-3.4, 3.4), (2.0, 6.0), (0.25, 2.8)), '#8dffd2', 45, 0.010, seed=8)
fireflies(7, ((-1.9, 1.9), (-2.6, -1.6), (0.1, 1.3)), '#ffd98a', 22, 0.006, seed=9)

cam = camera(scene, (0, -6.1, 1.72), (0, 0.1, 0.99), lens=64, fstop=1.6, focus=(0, -0.1, 0.8))
render_groups(scene, cam, ['sky', 'l1', 'l2', 'fund'], out, 920, 850, spp, scale, mist=(7.2, 20),
              anchors={'jar': (0, -0.05, 0.66), 'jarBody': (0, -0.05, 0.35), 'l1': A.matrix_world @ Vector(ha['L']), 'l2': B.matrix_world @ Vector(hb['R']),
                       'recv': A.matrix_world @ Vector(ha['R'])})
