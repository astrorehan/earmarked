"""The GNOT coin as a sprite: one turn in 24 transparent frames, side by side."""
import sys
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from PIL import Image
from props import *

tmp, out, N, size = sys.argv[1], sys.argv[2], 24, 64
scene = reset()
setup_render(scene, 112, 112, 64)
scene.render.film_transparent = True
scene.render.image_settings.color_mode = 'RGBA'
world(scene, '#bfe9da', '#0c2a22', 0.55)
pivot = empty('pivot', (0, 0, 0))
gnot((0, 0, 0), r=1.0, glow=0.55, parent=pivot)
area_light('key', (-2.4, -3.2, 3.4), (0, 0, 0), 330, '#ffffff', 1.6)
area_light('rim', (2.6, 2.0, 1.6), (0, 0, 0), 190, '#9dffd9', 1.6)
area_light('front', (0.6, -4, -0.6), (0, 0, 0), 60, '#d8fff0', 2.2)
camera(scene, (0, -7.4, 0.9), (0, 0, 0), lens=110)
strip = Image.new('RGBA', (size * N, size))
for k in range(N):
    pivot.rotation_euler = (0.10, 0.16, math.pi * k / N)  # both faces match, so half a turn loops
    scene.render.filepath = f'{tmp}/coin{k:02d}.png'
    bpy.ops.render.render(write_still=True)
    strip.paste(Image.open(scene.render.filepath).resize((size, size), Image.LANCZOS), (k * size, 0))
strip.save(out, quality=80, method=6)
