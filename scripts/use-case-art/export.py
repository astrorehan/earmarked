"""Turn a denoised render into web layers.

The browser stacks them with `mix-blend-mode: screen`. Each light is stored as the exact difference to the state before it,
so every step of the light show matches the tone-mapped render of that step:  screen(previous, layer) == next.
"""
import base64
import io
import json
import os
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from post import *

SCENES = {
    'hackathon': dict(steps=[('base', dict(sky=1.12)), ('lamp-1', dict(l1=1.35)), ('lamp-2', dict(l2=1.35)), ('fund', dict(fund=(2.5, 1.65, 0.72), str=1.0)),
                                      ('month-3', dict(m3=(2.1, 1.35, 0.6))), ('month-6', dict(m6=(2.1, 1.35, 0.6)))], look=dict(haze=0.5)),
    'team': dict(steps=[('base', dict(sky=1.12)), ('lamp-1', dict(l1=1.25)), ('lamp-2', dict(l2=1.25)), ('fund', dict(fund=1.1))], look=dict(haze=0.45)),
    'oss': dict(steps=[('base', dict(sky=1.28)), ('lamp-1', dict(l1=1.3)), ('lamp-2', dict(l2=1.3)), ('fund', dict(fund=1.35))], look=dict(haze=0.8)),
    'dao': dict(steps=[('base', dict(sky=1.0, agent=1.0)), ('lamp-1', dict(l1=1.3)), ('lamp-2', dict(l2=1.3)), ('fund', dict(fund=0.95))], look=dict(haze=0.35)),
}


def png16(path, img):
    """16-bit PNG through ffmpeg, so the 10-bit AVIF keeps the dark gradients smooth."""
    h, w, _ = img.shape
    raw = (np.clip(img, 0, 1) * 65535 + 0.5).astype('<u2').tobytes()
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb48le', '-s', f'{w}x{h}', '-i', '-', path], input=raw, check=True)


def avif(src, dst, crf, speed=3):
    """10-bit 4:2:0: smooth night gradients in the AV1 profile every browser decodes."""
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-color_primaries', 'bt709', '-color_trc', 'iec61966-2-1', '-i', src, '-frames:v', '1', '-c:v', 'libaom-av1', '-still-picture', '1',
                    '-crf', str(crf), '-b:v', '0', '-cpu-used', str(speed), '-vf', 'scale=out_color_matrix=bt709:out_range=full,format=yuv420p10le',
                    '-color_primaries', 'bt709', '-color_trc', 'iec61966-2-1', '-colorspace', 'bt709', '-color_range', 'pc', dst], check=True)


def webp(img, dst, q):
    from PIL import Image
    rng = np.random.default_rng(3)
    a = img * 255 + (rng.random(img.shape[:2])[..., None] - 0.5) * 0.9
    Image.fromarray(np.clip(a, 0, 255).round().astype(np.uint8)).save(dst, quality=q, method=6)


def blur_url(img):
    """A few hundred bytes of the moonlit picture, for the placeholder in components/landing/use-case-scene.tsx."""
    from PIL import Image
    h, w, _ = img.shape
    small = Image.fromarray((img * 255).round().astype(np.uint8)).resize((40, round(40 * h / w)) if w > 1.5 * h else (24, round(24 * h / w)), Image.LANCZOS)
    buf = io.BytesIO()
    small.save(buf, 'WEBP', quality=40, method=6)
    return base64.b64encode(buf.getvalue()).decode()


def faces(path, width, height):
    """Where the live eyes go, on the 1000-wide frame of components/landing/use-case-scene.tsx."""
    with open(path) as f:
        meta = json.load(f)
    frame = 1000 * height / width
    at = lambda p: [round(p['x'] * 10, 1), round(p['y'] * frame / 100, 1)]
    return [[[*at(e), round(e['w'] * 5, 2), round(e['h'] * frame / 200, 2)] for e in g['eyes'] if not e['hidden']] for g in meta['eyes']]


def main(name, src_dir, out_dir, crf=21, q=82):
    cfg = SCENES[name]
    L = load(os.path.join(src_dir, name + '.exr'))
    os.makedirs(out_dir, exist_ok=True)
    weights, prev, total = {}, None, {'avif': 0, 'webp': 0}
    for i, (layer, w) in enumerate(cfg['steps']):
        weights.update(w)
        state = shade(L, weights, **cfg['look'])
        img = state if prev is None else np.clip(1 - (1 - state) / np.maximum(1 - prev, 1e-3), 0, 1)
        tmp = os.path.join(src_dir, f'_{name}-{layer}.png')
        png16(tmp, img)
        a, b = os.path.join(out_dir, f'{name}-{layer}.avif'), os.path.join(out_dir, f'{name}-{layer}.webp')
        avif(tmp, a, crf if i == 0 else crf + 2)
        webp(img, b, q if i == 0 else q - 4)
        os.remove(tmp)
        total['avif'] += os.path.getsize(a)
        total['webp'] += os.path.getsize(b)
        print(f'{name}-{layer}', os.path.getsize(a) // 1024, 'KB avif', os.path.getsize(b) // 1024, 'KB webp')
        if i == 0:
            print(f'{name} blur', blur_url(state))
        prev = state
    save(os.path.join(src_dir, f'{name}-full.png'), prev)
    print(name, 'total', {k: v // 1024 for k, v in total.items()}, 'KB', prev.shape)
    print(name, 'cast', faces(os.path.join(src_dir, name + '.json'), prev.shape[1], prev.shape[0]))


if __name__ == '__main__':
    for n in sys.argv[3:] or SCENES:
        main(n, sys.argv[1], sys.argv[2])
