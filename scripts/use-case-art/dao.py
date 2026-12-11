"""Running a DAO or a grant program? The committee lights the treasury hall; an AI agent waits inside its own ring."""
import sys
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from props import *

out, scale, spp = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
scene = reset()
night(scene, sky=('#08203f', '#1b6280'), moon=1.1, seed=12, stars=220)
ground('#1c4838', amp=0.04, flat_radius=2.8)
TY = 1.25
grass(1500, area=(7.5, 6.0), center=(0, 0.4), color='#2a7350', keep_out=[(0, TY, 1.62), (-1.28, -0.35, .42), (1.30, -0.35, .42), (0.44, -0.86, .40), (0, 0.1, 0.5)])

stone_m = mat('marble', '#c9d3d0', rough=0.45, bump=0.22, bump_scale=8, vary=0.12, vary_scale=3, spec=0.5)
hall = empty('hall', (0, TY, 0))
for k, r in enumerate((1.50, 1.34, 1.18)):
    lathe('step', [(0, 0.10 * k - 0.04), (r, 0.10 * k - 0.04), (r, 0.10 * k + 0.082), (r - 0.018, 0.10 * k + 0.10), (0, 0.10 * k + 0.10)], stone_m, seg=96, parent=hall)
N = 8
H0, H1 = 0.30, 1.42
for k in range(N):
    a = TAU * (k + 0.5) / N - math.pi / 2
    x, y = 0.95 * math.cos(a), 0.95 * math.sin(a)
    c = empty('column', (x, y, 0), parent=hall)
    lathe('col', [(0, H0), (0.118, H0), (0.118, H0 + 0.045), (0.100, H0 + 0.075), (0.085, H0 + 0.10), (0.072, H1 - 0.12), (0.080, H1 - 0.085), (0.112, H1 - 0.045), (0.112, H1), (0, H1)],
          stone_m, seg=36, parent=c)
lathe('beam', [(0.80, H1), (1.10, H1), (1.10, H1 + 0.09), (1.16, H1 + 0.115), (1.16, H1 + 0.155), (1.06, H1 + 0.175), (0.80, H1 + 0.175)], stone_m, seg=96, parent=hall, close_v=True, cap_start=False, cap_end=False)
dome_m = lampshade('dome', '#b9cdd4', through=0.70, gloss=0.14, inner='#dff4ff')
zd = H1 + 0.175
prof = [(1.02 * math.cos(t) , zd + 0.66 * math.sin(t)) for t in np.linspace(0, math.pi / 2 * 0.94, 16)]
dome = lathe('dome', [*prof, (0.0, zd + 0.655)], dome_m, seg=96, parent=hall, cap_start=False, cap_end=False)
dome.visible_shadow = False
for k in range(N * 2):  # ribs
    a = TAU * k / (N * 2)
    tube('rib', [(p[0] * math.cos(a) * 1.004, p[0] * math.sin(a) * 1.004, p[1]) for p in prof], 0.013, stone_m, hall)
lathe('lantern-base', [(0, zd + 0.62), (0.13, zd + 0.62), (0.13, zd + 0.68), (0.10, zd + 0.70), (0, zd + 0.70)], stone_m, seg=40, parent=hall)
slouch = slouch_hat(hall, '#2fae7d', height=0.34, base=0.115, bend=(0.07, 0.03), z0=zd + 0.715, seed=4)

# The treasury itself: one big GNOT coin turning in the middle of the hall.
C1 = '#86ccff'
g = gnot((0, TY - 0.02, 0.90), (0, 0, 0.30), r=0.36, glow=1.6)
set_group(g, 'fund')
for nm, loc, e, r in (('core', (0, TY + 0.28, 0.95), 150, 0.10), ('front', (0, TY - 0.36, 0.72), 34, 0.08), ('dome', (0, TY, zd + 0.22), 46, 0.10)):
    li = point_light(f'hall-{nm}', loc, e, C1, r); li.lightgroup = 'fund'

A, ha = figure('r1', (-1.28, -0.35, 0), face=0.50, hat='#4b62e0', robe='#2b3a63', seed=12, bend=(-0.22, 0.12), arms={'L': RAISE['L'], 'R': HOLD['R']})
la = lantern(ha['L'], parent=A, energy=14); set_group(la, 'l1')
B, hb = figure('r2', (1.30, -0.35, 0), face=-0.50, hat='#d94a5c', robe='#54323f', beard='#cfd6de', seed=13, bend=(0.22, 0.12), arms={'R': RAISE['R']}, hat_height=0.82)
lb = lantern(hb['R'], parent=B, energy=14); set_group(lb, 'l2')
R, hr, lights = robot('agent', (0.44, -0.86, 0), face=-0.06, scale=0.68, hat='#1fa3ab', arms={'L': [(-0.30, 0, 0.47), (-0.46, -0.10, 0.50), (-0.50, -0.20, 0.70)]})
ring_e = emissive('cap-ring', '#63f5c4', 7)
ring = tube('cap-ring', [(0.44 + 0.40 * math.cos(TAU * k / 48), -0.86 + 0.40 * math.sin(TAU * k / 48), 0.022) for k in range(48)], 0.013, ring_e, closed=True)
scroll(R, Vector(hr['L']) + Vector((-0.01, -0.05, 0.05)), (0.0, -0.35, 0.15), 1.15)
li = point_light('cap-light', (0.44, -0.86, 0.10), 1.6, '#63f5c4', 0.18)
for ob in (*lights, ring, li):
    ob.lightgroup = 'agent'

mushroom((-1.95, -0.70, 0), 1.0, seed=1); mushroom((1.95, -0.85, 0), 0.9, seed=3)
for i, (x, y, r) in enumerate([(-0.65, -1.05, .10), (0.98, -1.2, .08), (-2.3, 0.4, .22), (2.3, 0.5, .24)]):
    stone((x, y, 0.02), r, seed=i)
for i, (x, y, h) in enumerate([(-3.0, 4.6, 3.3), (-2.0, 6.2, 4.0), (-4.5, 5.6, 3.9), (2.3, 5.8, 3.7), (3.4, 4.7, 3.3), (4.7, 6.0, 4.2), (-3.4, 7.8, 4.8), (3.1, 8.0, 4.9)]):
    pine((x, y, -0.1), h, seed=i + 80, color='#1b5a4d')
hill(14, 3.0, '#164a60', seed=6, width=60)
hill(20, 4.6, '#1d5f7c', seed=2, width=80)
fireflies(22, ((-3.6, 3.6), (3.0, 6.0), (0.25, 2.4)), '#a9ecff', 45, 0.010, seed=25)
fireflies(12, ((-3.6, 3.6), (3.0, 6.0), (0.25, 2.2)), '#ffd98a', 45, 0.010, seed=28)

cam = camera(scene, (0, -7.2, 1.72), (0, 0.4, 1.14), lens=62, fstop=2.0, focus=(0, -0.3, 1.0))
mw = lambda r, p: r.matrix_world @ Vector(p)
render_groups(scene, cam, ['sky', 'l1', 'l2', 'fund', 'agent'], out, 920, 850, spp, scale, mist=(9.0, 22),
              anchors={'coin': (0, TY - 0.02, 0.90), 'l1': mw(A, ha['L']), 'l2': mw(B, hb['R']), 'ring': (0.44, -0.86, 0.02),
                       'visorL': mw(R, (-0.105, -0.282, 0.835)), 'visorR': mw(R, (0.105, -0.282, 0.835)), 'visorTop': mw(R, (0, -0.282, 0.935)), 'visorBottom': mw(R, (0, -0.282, 0.735))})
