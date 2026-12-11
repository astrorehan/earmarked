"""Scene props: the GNOT coin with its real mark, the trophy, the branch tree, the treasury hall, the agent robot."""
import re

from env import *

# The Gno.land mark, the same paths as components/coin.tsx.
GNO_HAT = 'M15.5711 14.0394C15.1326 10.4459 13.3358 6.84558 11.5981 4.08732L14.1803 1.55437C14.7649 0.980866 14.3508 0 13.5237 0L7.96265 0C7.53345 0 7.10309 0.185477 6.81309 0.555293C4.85501 3.05525 1.02121 8.55584 0.351893 14.0394C0.291573 14.5389 0.888973 14.845 1.27177 14.5105C2.60809 13.343 4.69261 12.5078 7.96149 12.5078C11.2304 12.5078 13.3137 13.3441 14.6512 14.5105C15.034 14.845 15.6314 14.5378 15.5711 14.0394Z'
GNO_BEARD = 'M15.7782 18.1953C15.5729 17.4557 15.1344 16.8048 14.5394 16.3075C14.3097 16.1152 14.0591 15.9332 13.7854 15.7636C13.5534 15.6191 13.261 15.8319 13.3283 16.0936L13.493 16.7331C13.7018 17.5456 12.8133 18.2044 12.0732 17.7868L10.0838 16.6648C8.77648 15.9275 7.16872 15.9275 5.8614 16.6648L3.872 17.7868C3.13192 18.2044 2.24336 17.5444 2.45216 16.7331L2.62152 16.0754C2.6888 15.8148 2.39764 15.602 2.16564 15.7454C1.86172 15.932 1.58564 16.1346 1.33508 16.3474C0.749278 16.8458 0.342118 17.5149 0.151878 18.2522L0.144918 18.2795C-0.338802 20.1639 0.412879 22.145 2.03456 23.2612L7.05736 26.717C7.6072 27.0948 8.33916 27.0948 8.889 26.717L13.9118 23.2612C15.5578 22.129 16.3072 20.1047 15.7782 18.1965L15.7782 18.1953Z'


def svg_curve(name, d, size, depth, material, parent, center=(7.97, 13.5), bevel=0.0):
    """One closed SVG path (absolute M/L/C/Z) as an extruded shape in the XZ plane facing -Y."""
    toks = re.findall(r'[MLCZ]|-?\d*\.?\d+', d)
    pts, i, cmd, cur = [], 0, None, None
    segs = []
    while i < len(toks):
        if toks[i] in 'MLCZ':
            cmd = toks[i]
            i += 1
            if cmd == 'Z':
                continue
        if cmd == 'M':
            cur = (float(toks[i]), float(toks[i + 1]))
            start = cur
            i += 2
            cmd = 'L'
        elif cmd == 'L':
            p = (float(toks[i]), float(toks[i + 1]))
            i += 2
            segs.append((cur, cur, p, p))
            cur = p
        elif cmd == 'C':
            a = [float(v) for v in toks[i:i + 6]]
            i += 6
            segs.append((cur, (a[0], a[1]), (a[2], a[3]), (a[4], a[5])))
            cur = (a[4], a[5])
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '2D'
    cu.fill_mode = 'BOTH'
    cu.extrude = depth
    cu.bevel_depth = bevel
    cu.resolution_u = 6
    sp = cu.splines.new('BEZIER')
    k = size / 27.0
    conv = lambda p: ((p[0] - center[0]) * k, -(p[1] - center[1]) * k, 0)
    sp.bezier_points.add(len(segs) - 1)
    for n, s in enumerate(segs):
        bp = sp.bezier_points[n]
        prev = segs[n - 1]
        bp.co = conv(s[0])
        bp.handle_right_type = bp.handle_left_type = 'FREE'
        bp.handle_right = conv(s[1])
        bp.handle_left = conv(prev[2])
    sp.use_cyclic_u = True
    cu.materials.append(material)
    ob = bpy.data.objects.new(name, cu)
    ob.rotation_euler = (math.pi / 2, 0, 0)
    return link(ob, parent)


def gnot(loc, rot=(0, 0, 0), r=0.13, parent=None, mark=True, glow=0.0, name='gnot'):
    """A GNOT coin standing on its edge, facing -Y: green enamel, a pale raised rim, the Gno.land mark on both sides."""
    root = empty(name, loc, parent=parent)
    root.rotation_euler = rot
    body = shared(f'coin-body{glow}', lambda: mat(f'coin-body{glow}', '#138a63', rough=0.26, metal=0.55, coat=0.6, emit='#21d695', strength=glow * 0.7))
    rim = shared(f'coin-rim{glow}', lambda: mat(f'coin-rim{glow}', '#b7f5d8', rough=0.22, metal=0.7, coat=0.4, emit='#7dffd0', strength=glow))
    t = r * 0.17
    disc = lathe('disc', [(0.0, -t * 0.62), (r * 0.82, -t * 0.62), (r * 0.82, t * 0.62), (0.0, t * 0.62)], body, seg=64, parent=root)
    ring = lathe('rim', [(r * 0.80, -t * 0.62), (r * 0.83, -t), (r * 0.95, -t), (r, -t * 0.55), (r, t * 0.55), (r * 0.95, t), (r * 0.83, t), (r * 0.80, t * 0.62)],
                 rim, seg=64, parent=root, cap_start=False, cap_end=False)
    for o in (disc, ring):
        o.rotation_euler = (math.pi / 2, 0, 0)
    if mark:
        for s in (-1, 1):
            side = empty('side', (0, s * -1 * t * 0.62, 0), parent=root)
            side.rotation_euler = (0, 0, 0 if s == 1 else math.pi)
            for d in (GNO_HAT, GNO_BEARD):
                svg_curve('mark', d, r * 1.12, t * 0.22, rim, side, bevel=r * 0.012)
    return root


def flutes(ob, n, z0, z1, depth):
    """Press rounded vertical ribs into a lathe between two heights."""
    for v in ob.data.vertices:
        x, y, z = v.co
        if math.hypot(x, y) > 1e-3 and z0 < z < z1:
            t = (z - z0) / (z1 - z0)
            k = 1 + depth * math.sin(math.pi * t) ** 0.6 * (abs(math.cos(n * math.atan2(y, x) / 2)) - 0.55)
            v.co = (x * k, y * k, z)


def numeral(text, at, size, depth, material, parent):
    """A raised figure facing -Y."""
    cu = bpy.data.curves.new('numeral', 'FONT')
    cu.body = text
    cu.align_x, cu.align_y = 'CENTER', 'CENTER'
    cu.size = size
    cu.extrude = depth
    cu.bevel_depth = size * 0.018
    cu.offset = size * 0.012
    cu.materials.append(material)
    ob = bpy.data.objects.new('numeral', cu)
    ob.location = at
    ob.rotation_euler = (math.pi / 2, 0, 0)
    return link(ob, parent)


def trophy(loc, scale=1.0, face=0.0, emblem='gnome', parent=None, name='trophy'):
    """A frosted glass bowl in a polished gold mount. The light sits inside the bowl. Local height is about 1.25."""
    root = empty(name, loc, rot_z=face, scale=scale, parent=parent)
    glass = shared('trophy-glass', lambda: lampshade('trophy-glass', '#5f6d78', through=0.60, gloss=0.12, inner='#c9b59c'))
    gold = shared('trophy-gold', lambda: mat('trophy-gold', '#e8ab45', rough=0.22, metal=1.0, coat=0.35))
    prof = catmull([(0.05, 0.452), (0.16, 0.478), (0.268, 0.56), (0.338, 0.68), (0.374, 0.83), (0.390, 0.99), (0.400, 1.13), (0.392, 1.142),
                    (0.374, 1.11), (0.354, 0.97), (0.327, 0.82), (0.272, 0.69), (0.17, 0.60), (0.04, 0.57)], 6)
    bowl = lathe('bowl', [(max(0, p[0]), p[1]) for p in prof], glass, seg=240, parent=root)
    flutes(bowl, 20, 0.45, 0.80, 0.085)
    bowl.visible_shadow = False
    mount = [lathe('foot', [(max(0, p[0]), p[1]) for p in catmull([(0.0, 0.0), (0.285, 0.0), (0.298, 0.018), (0.290, 0.044), (0.262, 0.052), (0.255, 0.078), (0.17, 0.096), (0.095, 0.130),
                                                                   (0.060, 0.19), (0.056, 0.25), (0.092, 0.285), (0.106, 0.325), (0.092, 0.365), (0.058, 0.395), (0.064, 0.425), (0.128, 0.458),
                                                                   (0.150, 0.478), (0.0, 0.485)], 5)], gold, seg=96, parent=root),
             lathe('rim', [(0.396 + 0.021 * math.cos(TAU * k / 14), 1.146 + 0.017 * math.sin(TAU * k / 14)) for k in range(15)], gold, seg=96, parent=root, cap_start=False, cap_end=False)]
    for s in (-1, 1):
        pts = [(0.392 * s, 0, 1.06), (0.47 * s, 0, 1.135), (0.59 * s, 0, 1.12), (0.655 * s, 0, 0.99), (0.625 * s, 0, 0.84), (0.52 * s, 0, 0.735), (0.42 * s, 0, 0.70), (0.335 * s, 0, 0.685)]
        mount.append(tube('handle', pts, [0.022, 0.032, 0.038, 0.040, 0.038, 0.033, 0.028, 0.022], gold, root, res=10))
    if emblem == 'gnome':
        plate = empty('emblem', (0, -0.374, 0.915), parent=root)
        plate.rotation_euler = (math.radians(6), 0, 0)
        for d in (GNO_HAT, GNO_BEARD):
            svg_curve('mark', d, 0.40, 0.024, gold, plate, bevel=0.007)
    elif emblem:
        numeral(emblem, (0, -0.386, 0.915), 0.44, 0.022, gold, root)
    root['glass'] = [bowl.name]
    return root


def light_only(light, glass, only):
    """Cycles light linking: this light reaches only the glass, or everything except the glass."""
    coll = bpy.data.collections.new(f'{light.name}-link')
    light.light_linking.receiver_collection = coll
    for ob in glass:
        coll.objects.link(ob)
    for item in coll.collection_objects:
        item.light_linking.link_state = 'INCLUDE' if only else 'EXCLUDE'


def plinth(loc, r=0.5, h=0.4, color='#5a6a66', parent=None, steps=1):
    root = empty('plinth', loc, parent=parent)
    m = shared(f'slab{color}', lambda: mat(f'slab{color}', color, rough=0.42, bump=0.35, bump_scale=9, vary=0.22, vary_scale=3, spec=0.5))
    z = 0
    for k in range(steps):
        rr = r * (1 + 0.30 * (steps - 1 - k))
        hh = h / steps
        lathe('slab', [(0, z - 0.02), (rr, z - 0.02), (rr, z + hh - 0.022), (rr - 0.022, z + hh), (0, z + hh)], m, seg=96, parent=root)
        z += hh
    return root


def robot(name, loc, face=0.0, scale=0.8, hat='#16a0a8', arms=None):
    """The AI agent: a small enamel gnome with a visor, an antenna and no beard to pull."""
    root = empty(name, loc, rot_z=face, scale=scale)
    shell = shared('shell', lambda: mat('shell', '#e6efe9', rough=0.28, coat=0.7, spec=0.5))
    joint = shared('joint', lambda: mat('joint', '#2a3531', rough=0.4, metal=0.6))
    visor = shared('visor', lambda: mat('visor', '#06110e', rough=0.08, coat=1.0, spec=0.8))
    trim = shared('trim', lambda: mat('trim', '#49c9a0', rough=0.3, metal=0.4, coat=0.5))
    prof = catmull([(0.0, 0.10), (0.20, 0.10), (0.30, 0.13), (0.345, 0.24), (0.335, 0.40), (0.285, 0.52), (0.18, 0.585), (0.0, 0.60)], 6)
    lathe('barrel', [(max(0, p[0]), p[1]) for p in prof], shell, seg=64, parent=root)
    lathe('seam', [(0.346, 0.262), (0.353, 0.268), (0.353, 0.282), (0.346, 0.288)], joint, seg=64, parent=root, cap_start=False, cap_end=False)
    chest = sphere('chest', (0, -0.318, 0.415), (0.062, 0.022, 0.062), emissive('chest-light', '#63f5c4', 5), root)
    tube('chest-ring', [(0.078 * math.cos(TAU * k / 20), -0.318 - 0.004, 0.415 + 0.078 * math.sin(TAU * k / 20)) for k in range(20)], 0.011, joint, root, closed=True)
    for s in (-1, 1):
        sphere('foot', (0.15 * s, -0.10, 0.062), (0.115, 0.165, 0.07), joint, root)
        sphere('earcap', (0.315 * s, 0, 0.83), (0.045, 0.075, 0.075), trim, root)
    tube('neck', [(0, 0, 0.56), (0, 0, 0.66)], 0.10, joint, root, smooth=False)
    # A soft box of a head.
    head = sphere('head', (0, 0, 0.83), (0.315, 0.265, 0.20), shell, root, seg=56)
    v = sphere('visor', (0, -0.045, 0.825), (0.262, 0.238, 0.142), visor, root, seg=56)
    slouch_hat(root, hat, height=0.70, base=0.275, bend=(0.10, 0.10), z0=0.975, seed=9)
    tip = (0.10, 0.115, 0.975 + 0.70 * 0.985)
    tube('antenna', [tip, (tip[0] + 0.02, tip[1], tip[2] + 0.10)], 0.009, joint, root, smooth=False)
    bulb = sphere('antenna-bulb', (tip[0] + 0.022, tip[1], tip[2] + 0.125), 0.034, emissive('antenna-light', '#63f5c4', 14), root)
    pose = {'L': [(-0.30, 0, 0.47), (-0.42, -0.05, 0.38), (-0.36, -0.22, 0.36)], 'R': [(0.30, 0, 0.47), (0.42, -0.05, 0.38), (0.36, -0.22, 0.36)], **(arms or {})}
    hands = {}
    for side, pts in pose.items():
        pts = [Vector(p) for p in pts]
        sphere('shoulder', pts[0], 0.075, joint, root)
        tube('arm', [pts[0], pts[0].lerp(pts[1], 0.5), pts[1], pts[1].lerp(pts[2], 0.5), pts[2]], 0.045, joint, root)
        d = (pts[2] - pts[1]).normalized()
        sphere('fist', pts[2] + d * 0.035, (0.072, 0.072, 0.072), shell, root)
        hands[side] = pts[2] + d * 0.06
    bpy.context.view_layer.update()
    ROBOT_EYES.append((name, root, scale))
    return root, hands, (chest, bulb)


ROBOT_EYES = []


def scroll(parent, at, rot, scale=1.0):
    root = empty('scroll', at, scale=scale, parent=parent)
    root.rotation_euler = rot
    paper = shared('paper', lambda: mat('paper', '#f6f1e2', rough=0.75, sss=0.1))
    tube('roll', [(-0.15, 0, 0), (0.15, 0, 0)], 0.045, paper, root, smooth=False)
    tube('tie', [(0, 0.047 * math.cos(TAU * k / 14), 0.047 * math.sin(TAU * k / 14)) for k in range(14)], 0.011, shared('ribbon', lambda: mat('ribbon', '#d94a5c', rough=0.5)), root, closed=True)
    return root


def string_lights(points, bulbs=9, color='#ffd08a', strength=26, energy=0.0, group='fund', size=0.034):
    wire = shared('wire', lambda: mat('wire', '#141a18', rough=0.6))
    pts = [np.array(p, float) for p in points]
    tube('wire', [tuple(p) for p in pts], 0.008, wire)
    e = shared(f'bulb{color}{strength}', lambda: emissive(f'bulb{color}', color, strength))
    path = catmull(pts, 12)
    for k in range(bulbs):
        p = path[int((k + 0.5) / bulbs * (len(path) - 1))]
        b = sphere('bulb', (p[0], p[1], p[2] - 0.06), (size, size, size * 1.25), e, seg=14)
        b.lightgroup = group
        b.visible_shadow = False
        tube('cap', [(p[0], p[1], p[2]), (p[0], p[1], p[2] - 0.03)], 0.013, wire, smooth=False)
        if energy:
            li = point_light('bulb-light', (p[0], p[1], p[2] - 0.06), energy, color, 0.04)
            li.lightgroup = group


def bunting(points, flags=14, colors=('#d94a5c', '#e39a35', '#2f9e74', '#4b62e0', '#8b5cf6'), size=0.16):
    pts = [np.array(p, float) for p in points]
    path = catmull(pts, 12)
    tube('cord', [tuple(p) for p in pts], 0.007, shared('cord', lambda: mat('cord', '#d8cdb4', rough=0.8)))
    for k in range(flags):
        a = path[int(k / flags * (len(path) - 1))]
        b = path[int((k + 0.86) / flags * (len(path) - 1))]
        c = (a + b) / 2 - np.array([0, 0, size * 1.25])
        c[1] += 0.03 * math.sin(k * 2.1)
        o = mesh_ob('flag', [a, b, c], [(0, 1, 2)], felt(colors[k % len(colors)]), smooth=False)
        s = o.modifiers.new('s', 'SOLIDIFY')
        s.thickness = 0.008


# ---------- the branch tree ----------

def leaf(loc, rot, size=0.12, color='#2f9e74', parent=None):
    m = shared(f'leaf{color}', lambda: mat(f'leaf{color}', color, rough=0.6, sheen=0.4, sss=0.15, bump=0.3, bump_scale=40))
    n = 10
    verts, faces = [], []
    for i in range(n + 1):
        t = i / n
        w = size * 0.42 * math.sin(math.pi * t ** 0.8) ** 0.9
        z = 0.22 * size * math.sin(math.pi * t)
        verts += [(size * t, -w, z - 0.10 * size), (size * t, 0, z), (size * t, w, z - 0.10 * size)]
    for i in range(n):
        a = i * 3
        faces += [(a, a + 3, a + 4, a + 1), (a + 1, a + 4, a + 5, a + 2)]
    o = mesh_ob('leaf', verts, faces, m, parent=parent)
    o.location = loc
    o.rotation_euler = rot
    s = o.modifiers.new('s', 'SOLIDIFY')
    s.thickness = 0.010
    return o


def orb(loc, r, color, energy, group='fund', shade='#cdbfe6'):
    """A glass fruit with a lamp inside."""
    m = shared(f'orb{shade}', lambda: lampshade(f'orb{shade}', shade, through=0.78, gloss=0.10, inner='#ffffff'))
    o = sphere('orb', loc, r, m, seg=40)
    o.visible_shadow = False
    li = point_light('orb-light', loc, energy, color, r * 0.5)
    li.lightgroup = group
    # A brass cap where it hangs on the branch.
    return o


def branch(points, r0, r1, material):
    pts = catmull(points, 6)
    n = len(pts)
    return tube('branch', [tuple(p) for p in pts], [r0 + (r1 - r0) * (i / (n - 1)) ** 0.8 for i in range(n)], material, res=8)
