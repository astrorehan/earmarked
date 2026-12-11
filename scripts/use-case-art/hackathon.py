"""Running a hackathon? Three judges, a glass trophy their votes light up, and two smaller cups waiting for month 3 and month 6."""
import sys
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from props import *

out, scale, spp = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
crop = [float(v) for v in sys.argv[4].split(',')] if len(sys.argv) > 4 else None
scene = reset()
night(scene, moon=1.15)
ground('#1d4a38', amp=0.04, flat_radius=5.5, size=44, res=220)
CX = 1.64
JUDGES = [(-0.80, 0.22), (-0.05, -0.46), (0.68, 0.16)]
grass(2600, area=(12, 5.5), center=(0, 0.4), color='#2c7a55', keep_out=[(CX, 0.65, 1.35), (2.88, 0.5, .45), (3.66, 0.8, .45), *[(x, y, .42) for x, y in JUDGES]])

plinth((CX, 0.65, 0), 0.86, 0.22, color='#6d7c78', steps=2)
plinth((CX, 0.65, 0.22), 0.40, 0.24, color='#8a9692')
Z = 0.46
def lit_trophy(group, loc, scale, emblem, power):
    """The glass gets its own lights, hot at the bottom of the bowl; one more light carries the glow to the scene."""
    x, y, z = loc
    cup = trophy(loc, scale, face=math.atan2(x + 0.2, -(y + 10.2)) + math.pi, emblem=emblem, name=f'cup-{group}')
    glass = [bpy.data.objects[n] for n in cup['glass']]
    for part, up, energy, color, r, only in (('low', 0.68, 92.0, '#ffb04e', 0.07, True), ('high', 0.96, 30.0, '#ff9838', 0.06, True), ('spill', 0.86, 95.0, '#ffb84d', 0.13, False)):
        li = point_light(f'{group}-{part}', (x, y, z + scale * up), energy * power, color, r * scale / 1.16)
        li.lightgroup = group
        light_only(li, glass, only)
    return cup


def glow(name, loc, energy, color, r):
    li = point_light(name, loc, energy, color, r)
    li.lightgroup = name.split('-')[0]
    return li


lit_trophy('fund', (CX, 0.65, Z), 1.16, 'gnome', 1.0)
glow('fund-top', (CX, 0.65, Z + 1.16 * 1.22), 30, '#ffcf85', 0.10)
glow('fund-front', (CX - 0.1, -0.55, 0.75), 12, '#ffc36b', 0.25)

for k, (x, y, g) in enumerate([(2.88, 0.5, 'm3'), (3.66, 0.8, 'm6')]):
    h = 0.34 + 0.16 * k
    plinth((x, y, 0), 0.33, h, color='#7b8a86')
    lit_trophy(g, (x, y, h), 0.60, str(3 + 3 * k), 0.24)
    glow(f'{g}-front', (x - 0.05, y - 0.75, h + 0.35), 1.6, '#ffc36b', 0.12)

A, ha = figure('j1', (*JUDGES[0], 0), face=0.42, hat='#d94a5c', robe='#5a3442', seed=1, bend=(-0.22, 0.10), arms={'L': RAISE['L']})
la = lantern(ha['L'], parent=A, energy=15); set_group(la, 'l1')
B, hb = figure('j2', (*JUDGES[1], 0), face=0.30, hat='#4b62e0', robe='#2b3a63', beard='#f1c08f', seed=2, bend=(-0.12, 0.2), arms={'L': RAISE['L']}, hat_height=0.8)
lb = lantern(hb['L'], parent=B, energy=15); set_group(lb, 'l2')
C, hc = figure('j3', (*JUDGES[2], 0), face=0.12, hat='#8b5cf6', robe='#42376a', beard='#e4ddd0', seed=4, bend=(0.2, 0.12), arms={'L': HOLD['L']}, hat_height=0.9)
lc = lantern(Vector(hc['L']) + Vector((0, 0, -0.02)), on=False, parent=C)

for k, (x, c, b, h) in enumerate([(-0.75, '#1f6e52', (0.16, 0), .84), (0.28, '#9c6a22', (-0.18, 0), .9), (1.22, '#34449c', (0.2, 0), .8),
                                  (2.12, '#963240', (-0.16, 0), .88), (2.95, '#1f6e52', (0.14, 0), .84)]):
    r = empty('crowd', (x * 0.60 + 0.30, -5.9 - 0.14 * (k % 2), 0.66 + 0.06 * (k % 2)), scale=0.52)
    slouch_hat(r, c, height=h, bend=b, seed=k + 20, z0=0.0)

string_lights([(-5.4, 2.3, 3.0), (-3.0, 2.0, 2.42), (-0.6, 1.9, 2.66), (1.2, 1.9, 2.98), (3.0, 1.9, 2.62), (5.4, 2.2, 2.95)], bulbs=23, energy=2.6, group='str')
bunting([(-5.4, 2.9, 3.42), (-2.6, 2.7, 2.80), (0.2, 2.7, 3.12), (2.8, 2.7, 2.78), (5.4, 2.9, 3.42)], flags=30)

mushroom((-1.75, -0.45, 0), 1.1, seed=1); mushroom((-1.98, -0.32, 0), 0.7, seed=2)
mushroom((-3.3, 0.2, 0), 1.0, seed=5); mushroom((2.42, -0.35, 0), 0.62, seed=3)
for i, (x, y, r) in enumerate([(-2.5, 0.2, .18), (-3.9, -0.3, .24), (2.62, -0.45, .09), (4.6, -0.1, .2), (-1.35, 0.95, .13)]):
    stone((x, y, 0.02), r, seed=i)
for i, (x, y, h) in enumerate([(-6.4, 4.6, 3.7), (-5.2, 5.8, 4.4), (-3.9, 4.8, 3.3), (-2.6, 6.4, 4.6), (-1.5, 5.2, 3.2), (0.1, 6.8, 4.6), (1.5, 5.6, 3.2), (2.9, 6.6, 4.5), (4.0, 5.0, 3.4), (5.3, 5.8, 4.4), (-7.6, 6.2, 4.8), (6.6, 4.8, 3.8)]):
    pine((x, y, -0.1), h, seed=i + 30, color='#1b5a49')
for i, (x, y, r) in enumerate([(-4.6, 2.9, .6), (-2.2, 3.3, .5), (4.9, 2.8, .7), (0.4, 3.5, .5)]):
    bush((x, y, 0), r, seed=i)
hill(13, 3.4, '#14484a', seed=4, width=70)
hill(19, 5.0, '#1a5c60', seed=9, width=90)
fireflies(30, ((-5.5, 5.5), (2.4, 6.0), (0.3, 2.2)), '#ffd98a', 50, 0.010, seed=5)
fireflies(18, ((-5.5, 5.5), (2.4, 6.0), (0.3, 2.2)), '#8dffd2', 40, 0.009, seed=8)

cam = camera(scene, (-0.2, -10.2, 1.85), (-0.2, 0.3, 1.20), lens=45, fstop=1.0, focus=(0.4, 0.1, 0.9))
if crop:
    scene.render.use_border = True
    scene.render.border_min_x, scene.render.border_max_x, scene.render.border_min_y, scene.render.border_max_y = crop
    scene.render.use_crop_to_border = True
mw = lambda r, p: r.matrix_world @ Vector(p)
render_groups(scene, cam, ['sky', 'l1', 'l2', 'fund', 'str', 'm3', 'm6'], out, 1920, 868, spp, scale, mist=(11.5, 24),
              anchors={'cup': (CX, 0.65, Z + 1.16 * 0.86), 'cupTop': (CX, 0.65, Z + 1.16 * 1.17), 'm3': (2.88, 0.5, 0.34 + 0.6 * 1.17), 'm6': (3.66, 0.8, 0.50 + 0.6 * 1.17),
                       'l1': mw(A, ha['L']), 'l2': mw(B, hb['L']), 'l3': mw(C, hc['L'])})
