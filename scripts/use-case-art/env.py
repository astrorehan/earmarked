"""Night garden shared by the four scenes, light groups, and the render/export step."""
import json
import os
import time

from gnome import *
from bpy_extras.object_utils import world_to_camera_view  # needs bpy first


def pine(loc, h=2.0, color='#0f3a30', seed=0, layers=7):
    """A craft-shop pine: stacked felt skirts with a zigzag hem."""
    rng = random.Random(seed)
    root = empty('pine', loc, rot_z=rng.uniform(0, TAU))
    root.rotation_euler = (rng.uniform(-0.03, 0.03), rng.uniform(-0.04, 0.04), rng.uniform(0, TAU))
    m = shared(f'pine{color}', lambda: mat(f'pine{color}', color, rough=0.95, sheen=0.5, bump=0.4, bump_scale=30, vary=0.22, vary_scale=2.5, spec=0.1))
    tube('trunk', [(0, 0, -0.1), (0, 0, h * 0.3)], 0.045 * h / 2, leather(), root, smooth=False)
    spikes = 15
    seg = spikes * 4
    for k in range(layers):
        t = k / layers
        z0 = h * (0.12 + 0.78 * t)
        r = h * 0.245 * (1 - t) ** 0.85 + 0.018 * h
        zt = min(h, z0 + h * 0.26)
        off = rng.uniform(0, TAU)
        rings = []
        for i in range(7):
            s = i / 6
            rr = r * (1 - s) ** 1.25
            ring = []
            for j in range(seg):
                a = TAU * j / seg + off
                tooth = abs((j % 4) - 2) / 2  # 1 at a hem point, 0 between
                w = 1 + 0.17 * (tooth - 0.5) * (1 - s) ** 2
                drop = -0.030 * h * tooth * (1 - s) ** 3 * (1 - 0.4 * t)
                ring.append((rr * w * math.cos(a) + 0.0006, rr * w * math.sin(a), z0 + (zt - z0) * s ** 0.82 + drop))
            rings.append(ring)
        rings_ob('skirt', rings, m, parent=root, cap_start=False)
    return root


def bush(loc, r=0.5, color='#14463a', seed=0):
    rng = random.Random(seed)
    m = shared(f'bush{color}', lambda: mat(f'bush{color}', color, rough=0.9, bump=1.0, bump_scale=14, vary=0.35, vary_scale=5, spec=0.15))
    root = empty('bush', loc)
    for k in range(6):
        a = rng.uniform(0, TAU)
        d = rng.uniform(0, 0.55) * r
        s = r * rng.uniform(0.45, 0.8)
        sphere('leaf', (d * math.cos(a), d * math.sin(a), s * 0.6), (s, s, s * 0.85), m, root, seg=24)
    return root


def hill(y, height, color, seed=0, width=40, base=-0.4, freq=0.18, emit=0.0):
    verts, faces = [], []
    n = 120
    for i in range(n + 1):
        x = (i / n - 0.5) * width
        h = base + height * (0.62 + 0.75 * noise.noise((x * freq, seed * 3.1, 0.3)) + 0.12 * noise.noise((x * 0.8, seed, 4)))
        verts += [(x, y, -1.5), (x, y, h), (x, y + 3, h * 0.6)]
    for i in range(n):
        a = i * 3
        faces += [(a, a + 3, a + 4, a + 1), (a + 1, a + 4, a + 5, a + 2)]
    m = mat(f'hill{y}', color, rough=1.0, spec=0.0, emit=color if emit else None, strength=emit)
    return mesh_ob('hill', verts, faces, m)


def stone(loc, r=0.2, color='#3c4a48', seed=0, flat=0.6):
    rng = random.Random(seed)
    me = bpy.data.meshes.new('stone')
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1)
    for v in bm.verts:
        n = noise.noise(v.co * 1.1 + Vector((seed * 3.7, seed, 0)))
        v.co *= 1 + 0.38 * n
    bm.to_mesh(me)
    bm.free()
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    m = shared(f'stone{color}', lambda: mat(f'stone{color}', color, rough=0.75, bump=0.6, bump_scale=10, vary=0.25, vary_scale=2, spec=0.35))
    me.materials.append(m)
    ob = bpy.data.objects.new('stone', me)
    ob.location = loc
    ob.scale = (r * rng.uniform(0.9, 1.3), r * rng.uniform(0.8, 1.1), r * flat)
    ob.rotation_euler = (0, 0, rng.uniform(0, TAU))
    return link(ob)


def fireflies(count, box, color='#ffd98a', strength=60, size=0.010, seed=0, group='sky'):
    """Tiny far lights that the lens turns into bokeh."""
    rng = random.Random(seed)
    e = shared(f'fly{color}{strength}', lambda: emissive(f'fly{color}', color, strength))
    for _ in range(count):
        p = [rng.uniform(*box[i]) for i in range(3)]
        o = sphere('fly', p, size * rng.uniform(0.6, 1.5), e, seg=10)
        o.lightgroup = group
        o.visible_shadow = False


def stump(loc, r=0.42, h=0.3, seed=0):
    root = empty('stump', loc, rot_z=seed)
    bark = shared('bark', lambda: mat('bark', '#4a3325', rough=0.85, bump=1.0, bump_scale=12, vary=0.3))
    wood = shared('wood', lambda: ringwood('wood'))
    seg = 72
    rings = []
    for (k, z) in ((1.22, -0.02), (1.06, 0.06), (1.0, h * 0.6), (1.0, h - 0.015), (0.965, h)):
        rings.append([(r * k * (1 + 0.035 * math.sin(9 * a + seed) + 0.02 * math.sin(17 * a)) * math.cos(a),
                       r * k * (1 + 0.035 * math.sin(9 * a + seed) + 0.02 * math.sin(17 * a)) * math.sin(a), z)
                      for a in (TAU * j / seg for j in range(seg))])
    rings_ob('stump', rings, bark, parent=root)
    lathe('top', [(0, h + 0.004), (r * 0.94, h + 0.004), (r * 0.955, h - 0.01)], wood, seg=72, parent=root, cap_end=False)
    return root


def ringwood(name, light='#b98a5a', dark='#7c5433'):
    m, nt, b = principled(name)
    tc = nt.nodes.new('ShaderNodeTexCoord')
    wv = nt.nodes.new('ShaderNodeTexWave')
    wv.wave_type = 'RINGS'
    wv.rings_direction = 'Z'
    wv.inputs['Scale'].default_value = 9
    wv.inputs['Distortion'].default_value = 1.6
    wv.inputs['Detail'].default_value = 2
    rp = nt.nodes.new('ShaderNodeValToRGB')
    rp.color_ramp.elements[0].color = srgb(dark)
    rp.color_ramp.elements[1].color = srgb(light)
    nt.links.new(tc.outputs['Object'], wv.inputs['Vector'])
    nt.links.new(wv.outputs['Color'], rp.inputs['Fac'])
    nt.links.new(rp.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.6
    return m


def frosted(name, color, rough=0.3, ior=1.32):
    return mat(name, color, rough=rough, trans=1.0, ior=ior, spec=0.6)


def lampshade(name, color, through=0.72, gloss=0.16, inner=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    d = nt.nodes.new('ShaderNodeBsdfDiffuse')
    t = nt.nodes.new('ShaderNodeBsdfTranslucent')
    g = nt.nodes.new('ShaderNodeBsdfGlossy')
    mx, coat, fr = nt.nodes.new('ShaderNodeMixShader'), nt.nodes.new('ShaderNodeMixShader'), nt.nodes.new('ShaderNodeFresnel')
    d.inputs['Color'].default_value = srgb(color)
    t.inputs['Color'].default_value = srgb(inner or color)
    g.inputs['Roughness'].default_value = gloss
    fr.inputs['IOR'].default_value = 1.42
    mx.inputs['Fac'].default_value = through
    nt.links.new(d.outputs[0], mx.inputs[1])
    nt.links.new(t.outputs[0], mx.inputs[2])
    nt.links.new(fr.outputs[0], coat.inputs['Fac'])
    nt.links.new(mx.outputs[0], coat.inputs[1])
    nt.links.new(g.outputs[0], coat.inputs[2])
    nt.links.new(coat.outputs[0], out.inputs[0])
    return m


def set_group(root, group):
    """Put every light and glowing part under root into one light group."""
    stack = [root]
    while stack:
        ob = stack.pop()
        ob.lightgroup = group
        stack.extend(ob.children)


def night(scene, sky=('#0a2340', '#1d6474'), moon=1.0, fill=1.0, strength=0.42, stars=120, seed=3):
    """sky: (zenith, horizon)."""
    w = world(scene, sky[0], sky[1], strength)
    ramp = next(n for n in w.node_tree.nodes if n.type == 'VALTORGB').color_ramp
    ramp.elements[0].position = 0.50
    ramp.elements[0].color = srgb(sky[1])
    ramp.elements[1].position = 0.66
    ramp.elements[1].color = srgb(sky[0])
    w.lightgroup = 'sky'
    m = area_light('moon', (-4.5, 5.0, 5.5), (0, 0, 0.6), 460 * moon, '#a9def5', 2.2)
    m2 = area_light('moon2', (5.5, 4.0, 4.0), (0, 0, 0.6), 230 * moon, '#86d8cf', 2.2)
    f = area_light('fill', (0.5, -6, 4.2), (0, 0, 0.7), 52 * fill, '#9cc6d6', 5)
    for ob in (m, m2, f):
        ob.lightgroup = 'sky'
    rng = random.Random(seed)
    e = shared('star', lambda: emissive('star', '#dff6ff', 9))
    for _ in range(stars):
        o = sphere('star', (rng.uniform(-22, 22), 34, 3.5 + 13.5 * rng.random() ** 0.8), 0.020 * rng.choice((0.5, 0.6, 0.7, 0.8, 1.0, 1.5)), e, seg=6)
        o.lightgroup = 'sky'
        o.visible_shadow = False
        o.visible_diffuse = o.visible_glossy = o.visible_transmission = False
    return m


def eye_points(scene, cam):
    """Where each visible eye lands in the frame (percent) and how big it is, for the live eyes."""
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    res = []
    for name, root, scale in EYES:
        mw = root.matrix_world
        eyes = []
        for s in (-1, 1):
            p = mw @ Vector((EYE_X * s, EYE_Y, EYE_Z))
            o = cam.matrix_world.translation
            d = (p - o)
            hit, loc, *_rest = scene.ray_cast(deps, o, d.normalized(), distance=d.length - 0.03)
            # A hand span beside the eye gives its width on screen.
            side = mw @ Vector((EYE_X * s + 0.1, EYE_Y, EYE_Z))
            up = mw @ Vector((EYE_X * s, EYE_Y, EYE_Z + 0.1))
            a, b, c = (world_to_camera_view(scene, cam, v) for v in (p, side, up))
            eyes.append({'x': round(a.x * 100, 3), 'y': round((1 - a.y) * 100, 3), 'w': round(abs(b.x - a.x) * 1000 * 0.3 / 0.5, 2) / 10,
                         'h': round(abs(c.y - a.y) * 1000 * 0.37 / 0.5, 2) / 10, 'hidden': bool(hit)})
        res.append({'name': name, 'eyes': eyes})
    return res


def anchor(scene, cam, p):
    v = world_to_camera_view(scene, cam, Vector(p))
    return {'x': round(v.x * 100, 3), 'y': round((1 - v.y) * 100, 3)}


def render_groups(scene, cam, groups, out, w, h, samples, scale=100, mist=(5, 16), anchors=None):
    setup_render(scene, w, h, samples, scale)
    vl = scene.view_layers[0]
    for g in groups:
        vl.lightgroups.add(name=g)
    vl.cycles.denoising_store_passes = True
    vl.use_pass_mist = True
    vl.use_pass_combined = True
    if scene.world:
        scene.world.mist_settings.start = mist[0]
        scene.world.mist_settings.depth = mist[1] - mist[0]
        scene.world.mist_settings.falloff = 'LINEAR'
    scene.cycles.use_denoising = False
    im = scene.render.image_settings
    im.media_type = 'MULTI_LAYER_IMAGE'
    im.file_format = 'OPEN_EXR_MULTILAYER'
    im.color_depth = '16'
    im.exr_codec = 'ZIP'
    scene.render.filepath = out
    t = time.time()
    meta = {'eyes': eye_points(scene, cam), 'anchors': {k: anchor(scene, cam, v) for k, v in (anchors or {}).items()}}
    bpy.ops.render.render(write_still=True)
    with open(os.path.splitext(out)[0] + '.json', 'w') as f:
        json.dump(meta, f, indent=1)
    print('RENDER', os.path.basename(out), f'{w}x{h}@{scale}% {samples}spp', round(time.time() - t, 1), 's')
