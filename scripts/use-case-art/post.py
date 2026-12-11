"""Denoise each light group with OIDN, then mix, bloom, fog, tone-map. Pure numpy; no Blender."""
import ctypes
import importlib.util
import os

import numpy as np
import OpenEXR
from scipy.ndimage import gaussian_filter, zoom

# The bpy wheel ships the denoiser; we load it directly so each light group can be cleaned on its own.
LIB = os.path.join(os.path.dirname(importlib.util.find_spec('bpy').origin), 'lib')


class Oidn:
    def __init__(self):
        ctypes.CDLL(os.path.join(LIB, 'libtbb.so.12'), mode=ctypes.RTLD_GLOBAL)
        self.l = ctypes.CDLL(os.path.join(LIB, 'libOpenImageDenoise.so.2'))
        p = ctypes.c_void_p
        z = ctypes.c_size_t
        self.l.oidnNewDevice.restype = p
        self.l.oidnNewDevice.argtypes = [ctypes.c_int]
        self.l.oidnCommitDevice.argtypes = [p]
        self.l.oidnNewFilter.restype = p
        self.l.oidnNewFilter.argtypes = [p, ctypes.c_char_p]
        self.l.oidnSetSharedFilterImage.argtypes = [p, ctypes.c_char_p, p, ctypes.c_int, z, z, z, z, z]
        self.l.oidnSetFilterBool.argtypes = [p, ctypes.c_char_p, ctypes.c_bool]
        self.l.oidnCommitFilter.argtypes = [p]
        self.l.oidnExecuteFilter.argtypes = [p]
        self.l.oidnReleaseFilter.argtypes = [p]
        self.l.oidnGetDeviceError.argtypes = [p, ctypes.POINTER(ctypes.c_char_p)]
        self.l.oidnGetDeviceError.restype = ctypes.c_int
        self.dev = self.l.oidnNewDevice(1)
        self.l.oidnCommitDevice(self.dev)
        self.check()

    def check(self):
        msg = ctypes.c_char_p()
        if self.l.oidnGetDeviceError(self.dev, ctypes.byref(msg)):
            raise RuntimeError(msg.value.decode())

    def run(self, color, albedo=None, normal=None, hdr=True, clean=False):
        h, w, _ = color.shape
        bufs = {b'color': np.ascontiguousarray(color, np.float32)}
        if albedo is not None:
            bufs[b'albedo'] = np.ascontiguousarray(albedo, np.float32)
        if normal is not None:
            bufs[b'normal'] = np.ascontiguousarray(normal, np.float32)
        out = np.zeros((h, w, 3), np.float32)
        f = self.l.oidnNewFilter(self.dev, b'RT')
        for k, v in {**bufs, b'output': out}.items():
            self.l.oidnSetSharedFilterImage(f, k, v.ctypes.data_as(ctypes.c_void_p), 3, w, h, 0, 0, 0)
        self.l.oidnSetFilterBool(f, b'hdr', hdr)
        self.l.oidnSetFilterBool(f, b'cleanAux', clean)
        self.l.oidnCommitFilter(f)
        self.l.oidnExecuteFilter(f)
        self.check()
        self.l.oidnReleaseFilter(f)
        return out

    def aux(self, img, kind):
        """Prefilter an auxiliary image on its own."""
        h, w, _ = img.shape
        src = np.ascontiguousarray(img, np.float32)
        out = np.zeros((h, w, 3), np.float32)
        f = self.l.oidnNewFilter(self.dev, b'RT')
        for k, v in ((kind, src), (b'output', out)):
            self.l.oidnSetSharedFilterImage(f, k, v.ctypes.data_as(ctypes.c_void_p), 3, w, h, 0, 0, 0)
        self.l.oidnCommitFilter(f)
        self.l.oidnExecuteFilter(f)
        self.check()
        self.l.oidnReleaseFilter(f)
        return out


def load(path, cache=True):
    """{'sky': HxWx3, ..., 'mist': HxW}; linear and denoised."""
    npz = os.path.splitext(path)[0] + '.npz'
    if cache and os.path.exists(npz) and os.path.getmtime(npz) > os.path.getmtime(path):
        d = np.load(npz)
        return {k: d[k] for k in d.files}
    with OpenEXR.File(path, separate_channels=True) as f:
        ch = {}
        for part in f.parts:
            for name, c in part.channels.items():
                ch[name] = np.asarray(c.pixels, np.float32)
    layers = {}
    for name, px in ch.items():
        bits = name.split('.')
        layers.setdefault('.'.join(bits[:-1]), {})[bits[-1]] = px
    def rgb(d, keys='RGB'):
        return np.nan_to_num(np.stack([d[k] for k in keys], -1), nan=0, posinf=0, neginf=0)
    strip = {k.split('.', 1)[-1]: v for k, v in layers.items()}
    dn = Oidn()
    alb = next(rgb(v) for k, v in strip.items() if k == 'Denoising Albedo')
    nor = next(rgb(v, 'XYZ') for k, v in strip.items() if k == 'Denoising Normal')
    alb, nor = dn.aux(alb, b'albedo'), dn.aux(nor, b'normal')
    out = {}
    for k, v in strip.items():
        if k.startswith('Combined_'):
            out[k[9:]] = dn.run(rgb(v), alb, nor, clean=True)
    m = next(v for k, v in strip.items() if k == 'Mist')
    out['mist'] = next(iter(m.values()))
    np.savez(npz, **out)
    return out


# ---------- look ----------

AGX_IN = np.array([[0.842479062253094, 0.0784335999999992, 0.0792237451477643],
                   [0.0423282422610123, 0.878468636469772, 0.0791661274605434],
                   [0.0423756549057051, 0.0784336, 0.879142973793104]])
AGX_OUT = np.linalg.inv(AGX_IN)


def agx(x, punch=1.12, sat=1.18):
    """AgX (Troy Sobotka), the short polynomial fit by Benjamin Wrensch, with a little contrast and saturation."""
    v = np.maximum(x, 0) @ AGX_IN.T
    lo, hi = -12.47393, 4.026069
    v = (np.clip(np.log2(np.maximum(v, 1e-10)), lo, hi) - lo) / (hi - lo)
    v2 = v * v
    v4 = v2 * v2
    v = 15.5 * v4 * v2 - 40.14 * v4 * v + 31.96 * v4 - 6.868 * v2 * v + 0.4298 * v2 + 0.1191 * v - 0.00232
    luma = (v * [0.2126, 0.7152, 0.0722]).sum(-1, keepdims=True)
    v = np.maximum(v, 0) ** punch
    v = luma ** punch + sat * (v - luma ** punch)
    v = np.maximum(v, 0) @ AGX_OUT.T
    return np.clip(v, 0, 1)  # already display-encoded


def blur(img, sigma):
    """A wide gaussian through a smaller copy."""
    h, w = img.shape[:2]
    k = max(1, int(sigma / 4))
    if k > 1:
        ph, pw = (-h) % k, (-w) % k
        p = np.pad(img, ((0, ph), (0, pw), (0, 0)), mode='edge')
        small = p.reshape(p.shape[0] // k, k, p.shape[1] // k, k, 3).mean((1, 3))
        small = np.stack([gaussian_filter(small[..., c], sigma / k, mode='constant') for c in range(3)], -1)
        big = np.stack([zoom(small[..., c], k, order=1) for c in range(3)], -1)
        return big[:h, :w]
    return np.stack([gaussian_filter(img[..., c], sigma, mode='constant') for c in range(3)], -1)


def bloom(img, amount=0.10):
    w = img.shape[1]
    src = np.minimum(img, 30)
    glow = 0
    for s, k in ((0.004, 0.34), (0.012, 0.28), (0.035, 0.22), (0.09, 0.16)):
        glow = glow + k * blur(src, s * w)
    return img * (1 - amount) + glow * amount


def shade(layers, weights, fog='#0f3f4c', fog_gain=0.05, haze=0.5, haze_size=0.07, no_haze=('str',), bloom_amount=0.12, exposure=1.0, sat=1.18, punch=1.12, murk=0.6):
    """One lighting state. weights: {group: gain or (r, g, b)}."""
    lin = 0
    lit = 0
    for k, g in weights.items():
        if k not in layers:
            continue
        part = layers[k] * np.asarray(g, np.float32)
        lin = lin + part
        if k != 'sky' and k not in no_haze:
            lit = lit + part
    mist = np.clip(layers['mist'], 0, 1)[..., None] ** 1.2
    h = fog.lstrip('#')
    fc = np.array([(int(h[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4)])
    w = lin.shape[1]
    sky_gain = np.mean(np.asarray(weights.get('sky', 0)))
    air = fc * fog_gain * 20 * sky_gain
    if not np.isscalar(lit):
        # Light hangs in the mist behind its source.
        air = air + haze * blur(np.minimum(lit, 12), haze_size * w)
    lin = lin * (1 - murk * mist) + air * mist * murk
    lin = bloom(lin, bloom_amount) * exposure
    return agx(lin, punch=punch, sat=sat)


def save(path, img, dither=True):
    from PIL import Image
    a = img * 255
    if dither:
        rng = np.random.default_rng(7)
        a = a + (rng.random(a.shape[:2])[..., None] - 0.5) * 1.6
    Image.fromarray(np.clip(a + 0.5 * (not dither), 0, 255).round().astype(np.uint8)).save(path)
