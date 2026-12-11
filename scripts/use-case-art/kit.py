"""Modelling kit for the use-case dioramas: gnomes, lanterns, coins, glass, ground. Cycles, headless."""
import math
import random

import bpy
import bmesh  # needs bpy first
import numpy as np
from mathutils import Euler, Matrix, Vector, noise

TAU = math.tau


# ---------- scene ----------

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    return scene


def srgb(hex_color):
    h = hex_color.lstrip('#')
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


def setup_render(scene, w, h, samples=64, scale=100, look='AgX - Medium High Contrast', exposure=0.0):
    r = scene.render
    r.resolution_x, r.resolution_y, r.resolution_percentage = w, h, scale
    r.image_settings.file_format = 'PNG'
    r.image_settings.color_mode = 'RGB'
    r.image_settings.color_depth = '8'
    r.film_transparent = False
    c = scene.cycles
    c.device = 'CPU'
    c.samples = samples
    c.use_adaptive_sampling = True
    c.adaptive_threshold = 0.015
    c.use_denoising = True
    c.denoiser = 'OPENIMAGEDENOISE'
    c.denoising_input_passes = 'RGB_ALBEDO_NORMAL'
    c.denoising_prefilter = 'ACCURATE'
    c.max_bounces = 7
    c.diffuse_bounces = 3
    c.glossy_bounces = 3
    c.transmission_bounces = 7
    c.transparent_max_bounces = 12
    c.volume_bounces = 0
    c.caustics_reflective = False
    c.caustics_refractive = False
    c.blur_glossy = 1.0
    c.sample_clamp_indirect = 4.0
    c.sample_clamp_direct = 0.0
    c.use_light_tree = True
    scene.render.use_persistent_data = True
    scene.view_settings.view_transform = 'AgX'
    try:
        scene.view_settings.look = look
    except TypeError:
        pass
    scene.view_settings.exposure = exposure


def world(scene, top='#0b2a2a', bottom='#050a0a', strength=0.35):
    w = bpy.data.worlds.new('World')
    scene.world = w
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputWorld')
    bg = nt.nodes.new('ShaderNodeBackground')
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    coord = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    ramp.color_ramp.elements[0].position = 0.42
    ramp.color_ramp.elements[0].color = srgb(bottom)
    ramp.color_ramp.elements[1].position = 0.9
    ramp.color_ramp.elements[1].color = srgb(top)
    mapr = nt.nodes.new('ShaderNodeMapRange')
    mapr.inputs['From Min'].default_value = -1
    mapr.inputs['From Max'].default_value = 1
    nt.links.new(coord.outputs['Generated'], sep.inputs[0])
    nt.links.new(sep.outputs['Z'], mapr.inputs['Value'])
    nt.links.new(mapr.outputs['Result'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bg.inputs['Color'])
    nt.links.new(bg.outputs[0], out.inputs[0])
    bg.inputs['Strength'].default_value = strength
    return w


def camera(scene, loc, target, lens=50, fstop=None, focus=None):
    cam = bpy.data.cameras.new('Cam')
    ob = bpy.data.objects.new('Cam', cam)
    scene.collection.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    cam.lens = lens
    if fstop:
        cam.dof.use_dof = True
        cam.dof.aperture_fstop = fstop
        cam.dof.focus_distance = (Vector(focus or target) - Vector(loc)).length
    scene.camera = ob
    return ob


# ---------- materials ----------

def principled(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes.get('Principled BSDF')
    return m, nt, b


def mat(name, color, rough=0.6, metal=0.0, sheen=0.0, sss=0.0, coat=0.0, trans=0.0, ior=1.45, emit=None, strength=0.0,
        bump=0.0, bump_scale=60.0, vary=0.0, vary_scale=4.0, spec=0.5):
    m, nt, b = principled(name)
    col = srgb(color) if isinstance(color, str) else color
    b.inputs['Base Color'].default_value = col
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['IOR'].default_value = ior
    b.inputs['Specular IOR Level'].default_value = spec
    b.inputs['Sheen Weight'].default_value = sheen
    b.inputs['Sheen Roughness'].default_value = 0.45
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Coat Roughness'].default_value = 0.08
    b.inputs['Transmission Weight'].default_value = trans
    if sss:
        b.inputs['Subsurface Weight'].default_value = sss
        b.inputs['Subsurface Radius'].default_value = (0.12, 0.05, 0.03)
        b.inputs['Subsurface Scale'].default_value = 0.35
    if emit:
        b.inputs['Emission Color'].default_value = srgb(emit) if isinstance(emit, str) else emit
        b.inputs['Emission Strength'].default_value = strength
    if bump or vary:
        tc = nt.nodes.new('ShaderNodeTexCoord')
        if bump:
            n = nt.nodes.new('ShaderNodeTexNoise')
            n.inputs['Scale'].default_value = bump_scale
            n.inputs['Detail'].default_value = 4
            n.inputs['Roughness'].default_value = 0.65
            bp = nt.nodes.new('ShaderNodeBump')
            bp.inputs['Strength'].default_value = bump
            bp.inputs['Distance'].default_value = 0.02
            nt.links.new(tc.outputs['Object'], n.inputs['Vector'])
            nt.links.new(n.outputs['Fac'], bp.inputs['Height'])
            nt.links.new(bp.outputs['Normal'], b.inputs['Normal'])
        if vary:
            n2 = nt.nodes.new('ShaderNodeTexNoise')
            n2.inputs['Scale'].default_value = vary_scale
            n2.inputs['Detail'].default_value = 3
            hsv = nt.nodes.new('ShaderNodeHueSaturation')
            hsv.inputs['Color'].default_value = col
            mr = nt.nodes.new('ShaderNodeMapRange')
            mr.inputs['To Min'].default_value = 1 - vary
            mr.inputs['To Max'].default_value = 1 + vary
            nt.links.new(tc.outputs['Object'], n2.inputs['Vector'])
            nt.links.new(n2.outputs['Fac'], mr.inputs['Value'])
            nt.links.new(mr.outputs['Result'], hsv.inputs['Value'])
            nt.links.new(hsv.outputs['Color'], b.inputs['Base Color'])
    return m


def emissive(name, color, strength):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    e = nt.nodes.new('ShaderNodeEmission')
    e.inputs['Color'].default_value = srgb(color) if isinstance(color, str) else color
    e.inputs['Strength'].default_value = strength
    nt.links.new(e.outputs[0], out.inputs[0])
    return m


# ---------- meshes ----------

def link(ob, parent=None):
    bpy.context.scene.collection.objects.link(ob)
    if parent:
        ob.parent = parent
    return ob


def mesh_ob(name, verts, faces, material=None, smooth=True, subsurf=0, parent=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.validate()
    me.update()
    if smooth:
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    ob = bpy.data.objects.new(name, me)
    if material:
        me.materials.append(material)
    link(ob, parent)
    if subsurf:
        s = ob.modifiers.new('sub', 'SUBSURF')
        s.levels = s.render_levels = subsurf
    return ob


def rings_ob(name, rings, material=None, close_v=False, cap_start=True, cap_end=True, **kw):
    """rings: list of equal-length lists of points; consecutive rings are bridged."""
    n = len(rings[0])
    verts = [p for ring in rings for p in ring]
    faces = []
    m = len(rings)
    for i in range(m - 1):
        for j in range(n):
            a = i * n + j
            b = i * n + (j + 1) % n
            faces.append((a, b, b + n, a + n))
    if close_v:
        for j in range(n):
            faces.append(((m - 1) * n + j, (m - 1) * n + (j + 1) % n, (j + 1) % n, j))
    else:
        if cap_start:
            faces.append(tuple(reversed(range(n))))
        if cap_end:
            faces.append(tuple((m - 1) * n + j for j in range(n)))
    return mesh_ob(name, verts, faces, material, **kw)


def lathe(name, profile, material=None, seg=64, **kw):
    rings = []
    for r, z in profile:
        r = max(r, 1e-4)
        rings.append([(r * math.cos(TAU * j / seg), r * math.sin(TAU * j / seg), z) for j in range(seg)])
    return rings_ob(name, rings, material, **kw)


def catmull(points, steps=8):
    """Smooth 2D/3D polyline through the points."""
    pts = [np.array(p, float) for p in points]
    pts = [2 * pts[0] - pts[1], *pts, 2 * pts[-1] - pts[-2]]
    out = []
    for i in range(1, len(pts) - 2):
        p0, p1, p2, p3 = pts[i - 1:i + 3]
        for s in range(steps):
            t = s / steps
            out.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                              + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
    out.append(pts[-2])
    return out


def sphere(name, loc, scale, material=None, parent=None, seg=32, rot=None):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=max(8, seg // 2), radius=1)
    bm.to_mesh(me)
    bm.free()
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    ob = bpy.data.objects.new(name, me)
    if material:
        me.materials.append(material)
    ob.location = loc
    ob.scale = (scale, scale, scale) if isinstance(scale, (int, float)) else scale
    if rot:
        ob.rotation_euler = rot
    return link(ob, parent)


def tube(name, points, radius, material=None, parent=None, res=6, closed=False, smooth=True):
    """A round tube through the points. radius: number or list."""
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = 1.0
    cu.bevel_resolution = res
    cu.use_fill_caps = True
    sp = cu.splines.new('NURBS' if smooth else 'POLY')
    sp.points.add(len(points) - 1)
    for i, p in enumerate(points):
        r = radius[i] if isinstance(radius, (list, tuple)) else radius
        sp.points[i].co = (*p, 1)
        sp.points[i].radius = r
    if smooth:
        sp.use_endpoint_u = not closed
        sp.order_u = min(4, len(points))
        sp.resolution_u = 8
    sp.use_cyclic_u = closed
    ob = bpy.data.objects.new(name, cu)
    if material:
        cu.materials.append(material)
    return link(ob, parent)


def empty(name, loc=(0, 0, 0), rot_z=0.0, scale=1.0, parent=None):
    ob = bpy.data.objects.new(name, None)
    ob.location = loc
    ob.rotation_euler = (0, 0, rot_z)
    ob.scale = (scale, scale, scale)
    return link(ob, parent)


def point_light(name, loc, energy, color, radius=0.05, parent=None):
    li = bpy.data.lights.new(name, 'POINT')
    li.energy = energy
    li.color = srgb(color)[:3] if isinstance(color, str) else color
    li.shadow_soft_size = radius
    ob = bpy.data.objects.new(name, li)
    ob.location = loc
    return link(ob, parent)


def area_light(name, loc, target, energy, color, size=2.0, size_y=None):
    li = bpy.data.lights.new(name, 'AREA')
    li.energy = energy
    li.color = srgb(color)[:3] if isinstance(color, str) else color
    li.size = size
    if size_y:
        li.shape = 'RECTANGLE'
        li.size_y = size_y
    ob = bpy.data.objects.new(name, li)
    ob.location = loc
    ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    ob.visible_camera = False
    return link(ob)


# ---------- gnome ----------

MATS = {}


def shared(key, make):
    if key not in MATS:
        MATS[key] = make()
    return MATS[key]


def felt(color):
    return shared(f'felt{color}', lambda: mat(f'felt{color}', color, rough=0.92, sheen=0.55, bump=0.55, bump_scale=34,
                                              vary=0.16, vary_scale=5, spec=0.2))


def skin():
    return shared('skin', lambda: mat('skin', '#f2c6a6', rough=0.5, sss=0.35, spec=0.35))


def nose_mat():
    return shared('nose', lambda: mat('nose', '#e58f7f', rough=0.42, sss=0.4, spec=0.45))


def beard_mat(color):
    return shared(f'beard{color}', lambda: mat(f'beard{color}', color, rough=0.78, sheen=0.35, bump=0.35, bump_scale=70,
                                               spec=0.25))


def eye_mat():
    return shared('eye', lambda: mat('eye', '#0c0f0e', rough=0.12, spec=0.8, coat=1.0))


def leather():
    return shared('leather', lambda: mat('leather', '#3a2418', rough=0.5, bump=0.25, bump_scale=40, coat=0.15))


def brass():
    return shared('brass', lambda: mat('brass', '#c8923a', rough=0.28, metal=1.0))


def hat(parent, color, height=0.92, base=0.315, bend=(0.16, 0.10), z0=0.0, seg=56, steps=26, seed=0):
    rng = random.Random(seed)
    ph = [rng.uniform(0, TAU) for _ in range(4)]
    rings = []
    for i in range(steps + 1):
        t = i / steps
        # A soft cone: a slight bulge low down, then it narrows to a rounded tip.
        r = base * ((1 - t) ** 0.92) * (1 + 0.10 * math.sin(math.pi * min(1, t * 1.6)))
        r = max(r, 0.016 * (1 - max(0, (t - 0.965) / 0.035)) + 0.001)
        cx = bend[0] * t ** 2.1
        cy = bend[1] * t ** 2.1
        z = z0 + height * (t - 0.06 * t ** 3)
        ring = []
        fold = 0.030 * math.exp(-((t - 0.34) / 0.10) ** 2) + 0.024 * math.exp(-((t - 0.60) / 0.08) ** 2)
        for j in range(seg):
            a = TAU * j / seg
            # Cloth folds: shallow dents around the hat where it slumps.
            w = 1 + fold * (math.sin(2 * a + ph[0]) + 0.6 * math.sin(3 * a + ph[1]))
            w += 0.012 * math.sin(5 * a + ph[2] + t * 9)
            ring.append((cx + r * w * math.cos(a), cy + r * w * math.sin(a),
                         z + 0.05 * fold * 8 * r * math.sin(a + ph[3])))
        rings.append(ring)
    m = felt(color)
    ob = rings_ob('hat', rings, m, cap_start=False, parent=parent, subsurf=1)
    # Rolled brim.
    brim = []
    k = 40
    for j in range(k):
        a = TAU * j / k
        brim.append((base * 1.0 * math.cos(a), base * 1.0 * math.sin(a), z0 + 0.012 + 0.006 * math.sin(3 * a + ph[0])))
    tube('brim', brim, 0.047, m, parent, closed=True)
    return ob


def beard(parent, color, length=0.56, width=0.245, seed=0):
    rng = random.Random(seed)
    nu, nv = 60, 34
    verts, faces = [], []
    ph = rng.uniform(0, 9)
    for i in range(nv + 1):
        v = i / nv
        # Width swells under the cheeks, then runs to a soft point.
        w = width * (0.96 + 0.16 * math.sin(math.pi * min(1, v * 1.35))) * (1 - v ** 2.3) ** 0.75 + 0.006
        z = 0.795 - length * v
        out = 0.175 + 0.115 * math.sin(math.pi * min(1, 0.22 + v * 0.75)) - 0.05 * v
        for j in range(nu + 1):
            u = -1 + 2 * j / nu
            a = u * 1.5
            x = w * math.sin(a)
            depth = math.cos(a)
            strands = 0.013 * math.sin(u * 24 + 2.2 * math.sin(v * 4 + ph) + ph) + 0.007 * math.sin(u * 47 + v * 6 + ph * 2)
            strands *= min(1, v * 4 + 0.25) * (1 - 0.5 * v)
            y = -(out * (0.28 + 0.72 * depth)) - strands
            # The upper edge dips around the mouth so the face stays open.
            dip = 0.11 * math.exp(-(u / 0.40) ** 2) * (1 - v) ** 4
            verts.append((x + 0.02 * math.sin(v * 3 + ph) * v, y, z - dip + 0.09 * abs(u) ** 2.2 * (1 - v)))
    for i in range(nv):
        for j in range(nu):
            a = i * (nu + 1) + j
            faces.append((a, a + 1, a + nu + 2, a + nu + 1))
    ob = mesh_ob('beard', verts, faces, beard_mat(color), parent=parent)
    so = ob.modifiers.new('solid', 'SOLIDIFY')
    so.thickness = 0.05
    so.offset = -1
    su = ob.modifiers.new('sub', 'SUBSURF')
    su.levels = su.render_levels = 1
    # Moustache.
    for s in (-1, 1):
        tube('moustache', [(0.005 * s, -0.262, 0.722), (0.06 * s, -0.275, 0.712), (0.125 * s, -0.245, 0.70), (0.175 * s, -0.20, 0.725)],
             [0.034, 0.036, 0.026, 0.006], beard_mat(color), parent)
    return ob


ARM_IDLE = {'L': [(-0.25, 0.0, 0.63), (-0.36, -0.04, 0.52), (-0.37, -0.15, 0.42)],
            'R': [(0.25, 0.0, 0.63), (0.36, -0.04, 0.52), (0.37, -0.15, 0.42)]}


def gnome(loc, face=0.0, hat_color='#c93f6f', robe='#3f5d52', beard_color='#f7f4ec', scale=1.0, bend=(0.14, 0.08),
          arms=None, happy=False, seed=0, hat_height=0.92, lean=0.0, beard_length=0.56):
    """face: rotation around Z in radians; 0 looks toward -Y. arms: {'L': [shoulder, elbow, hand], 'R': ...}."""
    root = empty('gnome', loc, face, scale)
    root.rotation_euler = (0, lean, face)
    body = [(0.0, 0.03), (0.27, 0.03), (0.345, 0.06), (0.365, 0.16), (0.355, 0.30), (0.325, 0.44), (0.28, 0.57), (0.225, 0.68),
            (0.16, 0.74), (0.0, 0.76)]
    prof = [(max(0, p[0]), p[1]) for p in catmull(body, 5)]
    lathe('robe', prof, felt(robe), seg=48, parent=root)
    # Belt with a small buckle.
    lathe('belt', [(0.352, 0.285), (0.366, 0.292), (0.366, 0.352), (0.348, 0.359)], leather(), seg=48, parent=root, cap_start=False,
          cap_end=False)
    # Boots.
    for s in (-1, 1):
        sphere('boot', (0.145 * s, -0.235, 0.062), (0.105, 0.165, 0.075), leather(), root, rot=(0, 0, 0.16 * s))
    # Head, ears, eyes, nose, cheeks.
    sphere('head', (0, 0, 0.845), (0.245, 0.235, 0.225), skin(), root, seg=48)
    for s in (-1, 1):
        sphere('ear', (0.245 * s, 0.0, 0.83), (0.05, 0.035, 0.065), skin(), root)
        if happy:
            tube('smile-eye', [(0.048 * s, -0.232, 0.855), (0.083 * s, -0.238, 0.885), (0.118 * s, -0.222, 0.855)], 0.0105, eye_mat(), root)
        else:
            sphere('eye', (0.084 * s, -0.219, 0.862), (0.026, 0.020, 0.032), eye_mat(), root)
    sphere('nose', (0, -0.262, 0.795), (0.066, 0.062, 0.058), nose_mat(), root)
    beard(root, beard_color, seed=seed, length=beard_length)
    hat(root, hat_color, height=hat_height, bend=bend, z0=0.925, seed=seed)
    # Arms: sleeves with a cuff and a mitten.
    arms = {**ARM_IDLE, **(arms or {})}
    for side, pts in arms.items():
        pts = [Vector(p) for p in pts]
        mid = [pts[0], pts[0].lerp(pts[1], 0.55), pts[1], pts[1].lerp(pts[2], 0.6), pts[2]]
        tube('sleeve', mid, [0.082, 0.085, 0.08, 0.078, 0.082], felt(robe), root)
        d = (pts[2] - pts[1]).normalized()
        sphere('mitten', pts[2] + d * 0.055, (0.068, 0.068, 0.072), felt('#e9dcc4'), root)
    return root


def hand_of(arms_side):
    pts = [Vector(p) for p in arms_side]
    d = (pts[2] - pts[1]).normalized()
    return pts[2] + d * 0.075


# ---------- props ----------

def lantern(loc, on=True, scale=1.0, color='#ffb45c', energy=16, parent=None, handle=True):
    """A little brass lantern. loc is the top of its handle, so it hangs from a hand."""
    root = empty('lantern', loc, scale=scale, parent=parent)
    z = -0.34 if handle else 0.0
    b = shared('iron', lambda: mat('iron', '#2a2622', rough=0.42, metal=0.85))
    lathe('base', [(0.0, z), (0.095, z), (0.1, z + 0.012), (0.082, z + 0.034), (0.0, z + 0.034)], b, seg=32, parent=root)
    lathe('cap', [(0.088, z + 0.2), (0.094, z + 0.212), (0.06, z + 0.252), (0.024, z + 0.272), (0.0, z + 0.276)], b, seg=32, parent=root)
    for k in range(4):
        a = TAU * k / 4 + math.pi / 4
        x, y = 0.079 * math.cos(a), 0.079 * math.sin(a)
        tube('post', [(x, y, z + 0.03), (x, y, z + 0.205)], 0.0065, b, root, smooth=False)
    if handle:
        pts = [(0.07 * math.cos(math.pi * t), 0, z + 0.25 + 0.092 * math.sin(math.pi * t)) for t in np.linspace(0, 1, 9)]
        tube('handle', pts, 0.006, b, root)
    glass = shared('lamp-glass', lambda: mat('lamp-glass', '#fff3df', rough=0.18, trans=1.0, ior=1.3))
    g = lathe('glass', [(0.068, z + 0.034), (0.072, z + 0.11), (0.068, z + 0.2)], glass, seg=32, parent=root, cap_start=False, cap_end=False)
    g.visible_shadow = False
    if on:
        e = shared(f'flame{color}', lambda: emissive(f'flame{color}', color, 34))
        f = sphere('flame', (0, 0, z + 0.105), (0.026, 0.026, 0.048), e, root)
        f.visible_shadow = False
        point_light('lantern-light', (0, 0, z + 0.115), energy, color, 0.035, root)
    else:
        sphere('wick', (0, 0, z + 0.07), (0.008, 0.008, 0.03), b, root)
    return root


def coin(loc, rot=(0, 0, 0), scale=1.0, glow=0.0, parent=None, color='#1f8f68'):
    """The GNOT coin: a green coin with a raised rim and the gnome-hat mark."""
    root = empty('coin', loc, scale=scale, parent=parent)
    root.rotation_euler = rot
    m = shared(f'coin{color}{glow}', lambda: mat(f'coin{color}{glow}', color, rough=0.3, metal=0.75, emit='#35e0a0' if glow else None,
                                                strength=glow, coat=0.4))
    prof = [(0.0, -0.014), (0.098, -0.014), (0.112, -0.02), (0.124, -0.016), (0.128, 0.0), (0.124, 0.016), (0.112, 0.02), (0.098, 0.014), (0.0, 0.014)]
    lathe('coin', prof, m, seg=48, parent=root)
    return root


def ground(color='#16352a', size=30, amp=0.05, res=160, seed=3, flat_radius=2.2, rough=0.95):
    verts, faces = [], []
    for i in range(res + 1):
        for j in range(res + 1):
            x = (i / res - 0.5) * size
            y = (j / res - 0.5) * size
            d = math.hypot(x, y)
            k = min(1, max(0, (d - flat_radius) / 3))
            h = amp * noise.noise((x * 0.9, y * 0.9, seed)) + k * 0.5 * noise.noise((x * 0.22, y * 0.22, seed + 7))
            verts.append((x, y, h - amp * 0.2))
    for i in range(res):
        for j in range(res):
            a = i * (res + 1) + j
            faces.append((a, a + res + 1, a + res + 2, a + 1))
    m = shared(f'ground{color}', lambda: mat(f'ground{color}', color, rough=rough, bump=0.8, bump_scale=16, vary=0.35, vary_scale=2.2, spec=0.15))
    return mesh_ob('ground', verts, faces, m)


def grass(count=1400, area=(6, 5), center=(0, 0), seed=1, color='#1f5a3e', keep_out=None, height=(0.05, 0.14)):
    rng = random.Random(seed)
    verts, faces = [], []
    for _ in range(count):
        x = center[0] + rng.uniform(-0.5, 0.5) * area[0]
        y = center[1] + rng.uniform(-0.5, 0.5) * area[1]
        if keep_out and any(math.hypot(x - kx, y - ky) < kr for kx, ky, kr in keep_out):
            continue
        if noise.noise((x * 1.3, y * 1.3, seed)) < -0.05:
            continue
        for _b in range(rng.randint(3, 6)):
            a = rng.uniform(0, TAU)
            h = rng.uniform(*height)
            bend = rng.uniform(0.02, 0.07)
            w = rng.uniform(0.006, 0.011)
            bx, by = x + rng.uniform(-0.03, 0.03), y + rng.uniform(-0.03, 0.03)
            dx, dy = math.cos(a), math.sin(a)
            px, py = -dy * w, dx * w
            i = len(verts)
            verts += [(bx - px, by - py, -0.01), (bx + px, by + py, -0.01),
                      (bx + dx * bend * 0.4 + px * 0.8, by + dy * bend * 0.4 + py * 0.8, h * 0.6),
                      (bx + dx * bend * 0.4 - px * 0.8, by + dy * bend * 0.4 - py * 0.8, h * 0.6),
                      (bx + dx * bend, by + dy * bend, h)]
            faces += [(i, i + 1, i + 2, i + 3), (i + 3, i + 2, i + 4)]
    m = shared(f'grass{color}', lambda: mat(f'grass{color}', color, rough=0.7, vary=0.35, vary_scale=3, spec=0.25))
    return mesh_ob('grass', verts, faces, m, smooth=False)


def mushroom(loc, scale=1.0, cap='#d9533f', glow=None, strength=0.0, seed=0, tilt=0.0):
    root = empty('mushroom', loc, rot_z=seed, scale=scale)
    root.rotation_euler = (tilt, 0, seed)
    stem = shared('stem', lambda: mat('stem', '#e8dcc6', rough=0.7, sss=0.2))
    lathe('stem', [(0.045, 0.0), (0.034, 0.06), (0.03, 0.14), (0.03, 0.17)], stem, seg=24, parent=root)
    cm = shared(f'cap{cap}{strength}', lambda: mat(f'cap{cap}{strength}', cap, rough=0.35, coat=0.5, emit=glow, strength=strength))
    prof = catmull([(0.0, 0.235), (0.05, 0.228), (0.095, 0.20), (0.118, 0.158), (0.108, 0.146), (0.05, 0.16), (0.0, 0.165)], 4)
    lathe('cap', [(max(0, p[0]), p[1]) for p in prof], cm, seg=32, parent=root)
    return root
