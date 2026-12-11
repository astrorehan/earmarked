"""The gnome: the app's avatar (tall hat, dot eyes, pink nose, big beard) as a small felt-and-wood figurine."""
from kit import *

# Where the eyes sit on the head (they are drawn live in the browser, so a render can leave them out).
EYE_X, EYE_Y, EYE_Z = 0.112, -0.268, 0.815


def lock(parent, pts, radii, m):
    """One carved lock of beard: a tapered, slightly curved tube."""
    return tube('lock', pts, radii, m, parent, res=5)


def carved_beard(parent, color, seed=0, length=0.5, spread=1.0):
    rng = random.Random(seed * 7 + 1)
    m = beard_mat(color)
    # A soft mass behind the locks keeps the gaps closed.
    sphere('beard-mass', (0, -0.13, 0.555), (0.265 * spread, 0.185, 0.25), m, parent, seg=40)
    sphere('beard-tip', (0.0, -0.215, 0.395), (0.15 * spread, 0.115, 0.20), m, parent, seg=32)
    layers = [
        # (locks, half-angle, top z, tip z, top radius on the jaw, tip pull to the centre, front offset, thickness)
        (9, 1.32, 0.765, 0.36, 0.292, 0.42, 0.000, 0.066),
        (7, 1.02, 0.735, 0.24, 0.285, 0.30, 0.022, 0.066),
        (4, 0.50, 0.675, 0.16, 0.262, 0.22, 0.044, 0.064),
    ]
    for count, half, z0, z1, jaw, pull, front, thick in layers:
        for k in range(count):
            u = 0 if count == 1 else -1 + 2 * k / (count - 1)
            a = u * half
            edge = abs(u)
            x0, y0 = jaw * spread * math.sin(a), -jaw * math.cos(a) * 0.92
            zt = z0 + 0.075 * edge ** 1.6
            zb = z1 + 0.20 * edge ** 1.5 + rng.uniform(-0.02, 0.02)
            zb = z0 - (z0 - zb) * (length / 0.5)
            x1, y1 = x0 * pull, y0 * (0.93 - 0.05 * (1 - edge)) - front
            curl = rng.uniform(-0.035, 0.035) + 0.03 * (1 if u > 0 else -1 if u < 0 else 0)
            bulge = 0.045 + front * 0.6
            pts = [
                (x0, y0 - front * 0.3, zt),
                (x0 * 1.04, y0 - bulge, zt * 0.72 + zb * 0.28),
                (x0 * 0.80 + x1 * 0.20 + curl, (y0 + y1) / 2 - bulge * 1.15, zt * 0.42 + zb * 0.58),
                (x0 * 0.35 + x1 * 0.65 + curl * 0.6, y1 - bulge * 0.75, zt * 0.16 + zb * 0.84),
                (x1 + curl * -0.8, y1 - bulge * 0.25, zb),
            ]
            t = thick * (1 - 0.16 * edge)
            lock(parent, pts, [t * 0.72, t, t * 0.93, t * 0.60, t * 0.10], m)
    # Moustache: two fat commas under the nose.
    for s in (-1, 1):
        lock(parent, [(0.008 * s, -0.315, 0.700), (0.060 * s, -0.345, 0.690), (0.125 * s, -0.335, 0.668), (0.190 * s, -0.290, 0.690), (0.228 * s, -0.245, 0.730)],
             [0.030, 0.047, 0.045, 0.028, 0.006], m)


def brows(parent, color, lift=0.0):
    m = beard_mat(color)
    for s in (-1, 1):
        lock(parent, [(0.060 * s, -0.272, 0.884 + lift), (0.115 * s, -0.276, 0.905 + lift), (0.172 * s, -0.240, 0.888 + lift)],
             [0.016, 0.022, 0.010], m)


def slouch_hat(parent, color, height=0.86, base=0.318, bend=(0.2, 0.05), z0=0.905, seed=0, tilt=(0.0, 0.0), band=None):
    """A tall felt hat that slumps: its axis follows `bend`, with two soft folds and a rolled brim."""
    rng = random.Random(seed * 13 + 5)
    ph = [rng.uniform(0, TAU) for _ in range(5)]
    root = empty('hat-root', (0, 0.015, z0), parent=parent)
    root.rotation_euler = (tilt[0], tilt[1], 0)
    seg, steps = 64, 44
    rings = []
    bl = math.hypot(*bend)
    ba = math.atan2(bend[1], bend[0])
    for i in range(steps + 1):
        t = i / steps
        r = base * (1 - t) ** 0.86 * (1 + 0.085 * math.sin(math.pi * min(1, t * 1.9)))
        if t > 0.93:
            r = max(r, base * 0.07 ** 0.86 * math.sqrt(max(0, 1 - ((t - 0.93) / 0.07) ** 2)))
        c = t ** 2.0
        cx, cy = bend[0] * c, bend[1] * c
        z = height * (t - 0.10 * min(1, bl / 0.3) * t ** 3)
        lean = 1.05 * bl * 2 * t / max(0.2, height)  # the ring tips over as the axis bends
        fold = 0.075 * math.exp(-((t - 0.36) / 0.085) ** 2) + 0.085 * math.exp(-((t - 0.60) / 0.07) ** 2)
        pinch = 1 - 0.055 * math.exp(-((t - 0.36) / 0.035) ** 2) - 0.07 * math.exp(-((t - 0.60) / 0.032) ** 2)
        ring = []
        for j in range(seg):
            a = TAU * j / seg
            side = math.cos(a - ba)
            w = pinch * (1 + fold * 0.55 * math.sin(2 * a + ph[0] + t * 5) + 0.010 * math.sin(7 * a + ph[1]))
            # Cloth gathers on the inside of the bend.
            w *= 1 + 0.05 * side * math.sin(t * 34 + ph[2]) * fold * 6
            rr = r * w
            x, y = rr * math.cos(a), rr * math.sin(a)
            ring.append((cx + x, cy + y, z - lean * rr * side * 0.55))
        rings.append(ring)
    m = felt(color)
    rings_ob('hat', rings, m, cap_start=False, parent=root, subsurf=1)
    k = 48
    brim = [(base * 1.015 * math.cos(TAU * j / k), base * 1.015 * math.sin(TAU * j / k) * 0.985,
             0.010 + 0.007 * math.sin(2 * TAU * j / k + ph[3]) + 0.005 * math.sin(5 * TAU * j / k + ph[4])) for j in range(k)]
    tube('brim', brim, 0.053, m, root, closed=True, res=8)
    if band:
        lathe('band', [(base * 1.035, 0.060), (base * 1.05, 0.066), (base * 1.035, 0.115), (base * 1.018, 0.120)], leather(), seg=64,
              parent=root, cap_start=False, cap_end=False)
        sphere('buckle', (0, -base * 1.04, 0.092), (0.045, 0.012, 0.04), brass(), root)
    return root


REST = {'L': [(-0.27, -0.01, 0.56), (-0.385, -0.05, 0.46), (-0.365, -0.17, 0.375)],
        'R': [(0.27, -0.01, 0.56), (0.385, -0.05, 0.46), (0.365, -0.17, 0.375)]}
# The vote: a lantern held up and a little forward.
RAISE = {'L': [(-0.27, -0.01, 0.56), (-0.43, -0.10, 0.60), (-0.47, -0.22, 0.83)],
         'R': [(0.27, -0.01, 0.56), (0.43, -0.10, 0.60), (0.47, -0.22, 0.83)]}
HOLD = {'L': [(-0.27, -0.01, 0.56), (-0.40, -0.12, 0.45), (-0.33, -0.33, 0.47)],
        'R': [(0.27, -0.01, 0.56), (0.40, -0.12, 0.45), (0.33, -0.33, 0.47)]}

EYES = []  # (gnome name, eye centres in world space, radius) for the live eyes


def figure(name, loc, face=0.0, hat='#c93f6f', robe='#3f5d52', beard='#f7f4ec', scale=1.0, bend=(0.2, 0.05), arms=None,
           seed=0, hat_height=0.86, hat_tilt=(0.0, 0.0), eyes=False, beard_length=0.5, lean=(0.0, 0.0), band=None, mitten='#e9dcc4', brow=True):
    root = empty(name, loc, scale=scale)
    root.rotation_mode = 'XYZ'
    root.rotation_euler = (lean[0], lean[1], face)
    prof = catmull([(0.0, 0.045), (0.25, 0.04), (0.335, 0.07), (0.362, 0.17), (0.352, 0.30), (0.325, 0.42), (0.285, 0.53), (0.225, 0.62),
                    (0.14, 0.67), (0.0, 0.68)], 5)
    lathe('robe', [(max(0, p[0]), p[1]) for p in prof], felt(robe), seg=56, parent=root)
    hem = [(0.343 * math.cos(TAU * j / 40), 0.343 * math.sin(TAU * j / 40), 0.072) for j in range(40)]
    tube('hem', hem, 0.026, felt(robe), root, closed=True)
    lathe('belt', [(0.350, 0.262), (0.366, 0.268), (0.364, 0.326), (0.344, 0.333)], leather(), seg=56, parent=root, cap_start=False, cap_end=False)
    for s in (-1, 1):
        sphere('boot', (0.15 * s, -0.255, 0.066), (0.108, 0.172, 0.082), leather(), root, rot=(0, 0, 0.2 * s))
    sphere('head', (0, 0, 0.80), (0.302, 0.275, 0.235), skin(), root, seg=56)
    for s in (-1, 1):
        sphere('ear', (0.302 * s, 0.01, 0.785), (0.058, 0.04, 0.07), skin(), root)
        sphere('cheek', (0.168 * s, -0.212, 0.745), (0.062, 0.045, 0.05), skin(), root)
    if eyes:
        for s in (-1, 1):
            sphere('eye', (EYE_X * s, EYE_Y + 0.012, EYE_Z), (0.030, 0.022, 0.037), eye_mat(), root)
    sphere('nose', (0, -0.312, 0.752), (0.082, 0.074, 0.070), nose_mat(), root, seg=40)
    carved_beard(root, beard, seed=seed, length=beard_length)
    if brow:
        brows(root, beard)
    slouch_hat(root, hat, height=hat_height, bend=bend, seed=seed, tilt=hat_tilt, band=band)
    pose = {**REST, **(arms or {})}
    hands = {}
    for side, pts in pose.items():
        pts = [Vector(p) for p in pts]
        mid = [pts[0], pts[0].lerp(pts[1], 0.5), pts[1], pts[1].lerp(pts[2], 0.55), pts[2]]
        tube('sleeve', mid, [0.088, 0.092, 0.086, 0.084, 0.092], felt(robe), root, res=8)
        d = (pts[2] - pts[1]).normalized()
        sphere('mitten', pts[2] + d * 0.06, (0.073, 0.073, 0.077), felt(mitten), root)
        hands[side] = pts[2] + d * 0.085
    root['hands'] = 0
    bpy.context.view_layer.update()
    EYES.append((name, root, scale))
    return root, hands
