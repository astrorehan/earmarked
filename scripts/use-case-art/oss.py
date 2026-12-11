"""Maintaining open source? A tree grown like a branch graph. Two maintainers lift their lanterns and its milestones light up."""
import sys
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from props import *

out, scale, spp = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
scene = reset()
night(scene, sky=('#101d44', '#2a5878'), moon=1.0, seed=8)
ground('#1c4838', amp=0.04, flat_radius=2.6)
TY = 0.42
grass(1500, area=(7.5, 5.5), center=(0, 0.6), color='#2a7350', keep_out=[(0, TY, 0.42), (-1.12, -0.02, .42), (1.12, -0.02, .42)])

bark = mat('bark', '#6a4a3a', rough=0.82, bump=0.9, bump_scale=16, vary=0.28, vary_scale=4)
def P(x, z, y=0.0):
    return (x, TY + y, z)
trunk = [P(-0.02, -0.06), P(0.04, 0.40), P(-0.03, 0.82), P(0.05, 1.28), P(0.0, 1.74), P(0.03, 2.12)]
branch(trunk, 0.125, 0.030, bark)
for a in (0.3, 1.5, 2.6, 3.7, 4.9, 5.8):  # roots
    branch([P(0.06 * math.cos(a), 0.16, 0.06 * math.sin(a)), P(0.20 * math.cos(a), 0.035, 0.20 * math.sin(a)), P(0.40 * math.cos(a), -0.03, 0.40 * math.sin(a))], 0.065, 0.016, bark)
# A branch that leaves, carries two commits, and merges back.
branch([P(0.02, 0.50), P(-0.26, 0.70, -0.04), P(-0.56, 0.92, -0.06), P(-0.68, 1.22, -0.06), P(-0.52, 1.50, -0.04), P(-0.22, 1.66), P(0.01, 1.76)], 0.060, 0.036, bark)
# One that is still open.
branch([P(0.0, 0.86), P(0.30, 0.98, -0.05), P(0.58, 1.16, -0.08), P(0.72, 1.44, -0.08), P(0.64, 1.78, -0.06)], 0.054, 0.024, bark)
branch([P(0.60, 1.18, -0.08), P(0.84, 1.28, -0.10), P(1.02, 1.50, -0.10)], 0.032, 0.015, bark)
branch([P(-0.60, 0.98, -0.06), P(-0.86, 1.10, -0.10), P(-1.04, 1.34, -0.10)], 0.032, 0.015, bark)

V = '#8f6bff'
orbs = [  # x, z, y, radius, energy
    (0.03, 2.23, 0.0, 0.185, 17.0), (0.0, 1.77, -0.06, 0.128, 7.0), (-0.68, 1.27, -0.10, 0.140, 8.4), (0.715, 1.49, -0.12, 0.128, 7.2),
    (0.62, 1.90, -0.08, 0.116, 6.0), (1.05, 1.61, -0.12, 0.094, 4.0), (-1.07, 1.45, -0.12, 0.100, 4.6), (-0.01, 0.88, -0.13, 0.106, 5.0),
]
for x, z, y, r, e in orbs:
    orb(P(x, z, y), r, V, e)
# The tree lights the clearing: soft spill that does not burn out the fruit itself.
for nm, loc, e, r in (('crown', (0.0, TY - 0.55, 2.05), 46, 0.35), ('low', (0.0, TY - 0.62, 0.95), 20, 0.30), ('back', (0.0, TY + 0.9, 1.6), 26, 0.35)):
    li = point_light(f'spill-{nm}', loc, e, '#a88bff', r); li.lightgroup = 'fund'
rng = random.Random(5)
def sprig(x, z, y, r, n, size, droop=0.0):
    for k in range(n):
        a = TAU * k / n + rng.uniform(-0.35, 0.35)
        leaf(P(x + r * 0.55 * math.cos(a), z - r * 0.80 + rng.uniform(-0.02, 0.03), y + r * 0.55 * math.sin(a)),
             (rng.uniform(-.35, .35), rng.uniform(-.45, .10) + droop, a), size=size * rng.uniform(0.8, 1.2), color=rng.choice(['#35b184', '#2a9a70', '#57c99d']))
for x, z, y, r, e in orbs:
    sprig(x, z, y, r, 7 if r > 0.12 else 6, 0.17 + r * 0.62)
# Leaves along the wood between the fruit.
for x, z, y in ((-0.40, 0.80, -0.05), (-0.66, 1.02, -0.06), (-0.60, 1.40, -0.05), (-0.34, 1.62, -0.02), (0.30, 0.98, -0.05), (0.52, 1.12, -0.08), (0.70, 1.66, -0.07),
                (0.04, 1.30, -0.04), (0.02, 1.98, -0.02), (-0.90, 1.16, -0.1), (0.88, 1.34, -0.1), (-0.03, 1.08, -0.06)):
    sprig(x, z + 0.06, y, 0.07, 3, 0.19)
# A ring of stones around the bed.
for k in range(15):
    a = TAU * k / 15 + 0.1
    stone((0.60 * math.cos(a), TY + 0.52 * math.sin(a), 0.03), 0.088 + 0.02 * rng.random(), seed=k + 40, color='#56655f', flat=0.75)

A, ha = figure('m1', (-1.12, -0.02, 0), face=0.50, hat='#2fae7d', robe='#2c4a3d', seed=6, bend=(-0.2, 0.14), arms={'L': RAISE['L'], 'R': HOLD['R']})
la = lantern(ha['L'], parent=A, energy=14); set_group(la, 'l1')
B, hb = figure('m2', (1.12, -0.02, 0), face=-0.50, hat='#e0913a', robe='#5a3d2a', beard='#e8e2d4', seed=7, bend=(0.22, 0.12), arms={'R': RAISE['R'], 'L': HOLD['L']}, hat_height=0.8)
lb = lantern(hb['R'], parent=B, energy=14); set_group(lb, 'l2')

# m1 waters the bed, m2 carries a spanner.
tin = mat('tin', '#8fb7c9', rough=0.32, metal=0.75, bump=0.15, bump_scale=14)
can = empty('can', Vector(ha['R']) + Vector((0.03, -0.05, -0.15)), parent=A, scale=0.92)
can.rotation_euler = (0.25, 0.42, 0.5)
lathe('can', [(0, -0.10), (0.105, -0.10), (0.112, -0.08), (0.100, 0.09), (0.088, 0.098), (0, 0.098)], tin, seg=40, parent=can)
tube('spout', [(0.09, 0, -0.05), (0.19, 0, 0.0), (0.27, 0, 0.11)], [0.032, 0.024, 0.018], tin, can)
sphere('rose', (0.285, 0, 0.128), (0.045, 0.045, 0.022), tin, can, rot=(0, 0.75, 0))
tube('grip', [(-0.085, 0, 0.07), (-0.16, 0, 0.10), (-0.175, 0, 0.0), (-0.10, 0, -0.06)], 0.014, tin, can)
tube('top', [(0.06, 0, 0.09), (0.0, 0, 0.19), (-0.07, 0, 0.09)], 0.014, tin, can)

steel = mat('steel', '#d3dcde', rough=0.22, metal=0.9)
sp = empty('spanner', Vector(hb['L']) + Vector((-0.02, -0.06, 0.02)), parent=B, scale=1.25)
sp.rotation_euler = (-0.10, -0.62, 0.35)
tube('shaft', [(0, 0, -0.16), (0, 0, 0.20)], 0.026, steel, sp, smooth=False)
tube('jaw', [(0.078 * math.sin(t), 0, 0.275 - 0.078 * math.cos(t)) for t in np.linspace(-2.2, 2.2, 15)], [0.020, *[0.034] * 13, 0.020], steel, sp)
tube('ring', [(0.056 * math.cos(TAU * k / 18), 0, -0.205 + 0.056 * math.sin(TAU * k / 18)) for k in range(18)], 0.024, steel, sp, closed=True)

mushroom((-1.85, -0.45, 0), 1.0, cap='#8b5cf6', seed=1); mushroom((-1.66, -0.62, 0), 0.62, cap='#8b5cf6', seed=2)
mushroom((1.80, -0.52, 0), 0.95, cap='#8b5cf6', seed=3)
for i, (x, y, r) in enumerate([(-0.45, -0.95, .08), (0.62, -0.98, .11), (-2.2, 0.5, .2), (2.2, 0.6, .24)]):
    stone((x, y, 0.02), r, seed=i)
for i, (x, y, h) in enumerate([(-3.0, 3.8, 3.2), (-1.9, 5.4, 4.0), (-4.4, 4.8, 3.8), (2.2, 5.0, 3.6), (3.3, 3.9, 3.2), (4.6, 5.2, 4.2), (0.7, 6.8, 4.2), (-0.7, 7.4, 4.0), (-3.3, 7.0, 4.8), (3.0, 7.2, 4.8)]):
    pine((x, y, -0.1), h, seed=i + 60, color='#1b5a4d')
for i, (x, y, r) in enumerate([(-2.5, 2.4, .5), (2.6, 2.5, .55)]):
    bush((x, y, 0), r, seed=i)
hill(13, 3.2, '#1b4a5a', seed=5, width=60)
hill(19, 4.8, '#235c72', seed=3, width=80)
fireflies(24, ((-3.6, 3.6), (2.0, 5.5), (0.25, 2.4)), '#c9b6ff', 45, 0.010, seed=15)
fireflies(14, ((-3.6, 3.6), (2.0, 6.0), (0.25, 2.2)), '#ffd98a', 45, 0.010, seed=18)

cam = camera(scene, (0, -6.7, 1.62), (0, 0.15, 1.16), lens=62, fstop=1.8, focus=(0, 0.0, 1.0))
mw = lambda r, p: r.matrix_world @ Vector(p)
render_groups(scene, cam, ['sky', 'l1', 'l2', 'fund'], out, 920, 850, spp, scale, mist=(7.8, 20),
              anchors={'top': P(0.03, 2.20), 'merge': P(0, 1.755), 'l1': mw(A, ha['L']), 'l2': mw(B, hb['R']),
                       **{f'orb{i}': P(o[0], o[1], o[2]) for i, o in enumerate(orbs)}})
